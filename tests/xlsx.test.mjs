// Excel（.xlsx）匯入測試：以 openpyxl 產生的檔案（tests/fixtures/spi-sample.xlsx）走實際的讀檔與換算
// 檔案內容：第一個工作表是 3 列說明文字（標題列對不到量測欄位，應略過），第二個工作表「SPI資料」12 片板 × 20 焊墊，含日期時間欄與一格惡意字串
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { deflateRawSync } from "node:zlib";
import { browserStubs, refPage } from "./_ref-page.mjs";

const FIX = new URL("./fixtures/spi-sample.xlsx", import.meta.url);
/** 對照頁；limits：測試用較小的解壓上限 */
function hookOf(limits) {
  const dom = refPage({ sample: false, stubs: (w) => { browserStubs(w); Object.assign(w, { Response, DecompressionStream, TextDecoder }); if (limits) w.SPI_TEST_LIMITS = limits; } });
  return dom.window.SPI_MODULES;
}
const bufOf = (b) => new Uint8Array(b).buffer;

test("xlsx：略過說明頁、讀到資料頁、欄位自動對應、日期轉成文字、惡意字串過濾，讀入後可偵測問題", async () => {
  const H = hookOf();
  const { tab, note } = await H.xlsxTable(bufOf(fs.readFileSync(FIX)));
  assert.match(note, /SPI資料.*共 2 個工作表/);
  const map = H.autoMap(tab.head);
  const res = H.buildRows(tab, map, { ...H.guessOpts(tab.head, map), heightUnit: "um", dateFormat: "auto", dupMode: "last", groupFallback: "comp", side: "TOP" }, 5);
  assert.equal(res.rows.length, 240);
  assert.equal(new Set(res.rows.map((r) => r.board)).size, 12);
  const col = tab.head.findIndex((h) => /date|time|日期|時間/i.test(h));
  assert.ok(col >= 0 && tab.data.every((r) => /^\d{4}-\d{2}-\d{2}/.test(r[col])), "Excel 日期時間欄轉成文字日期");
  assert.ok(!res.rows.some((r) => /[<>]/.test(r.pad)), "焊墊名稱已過濾");
  const st = { ...H.S, rows: res.rows, metrics: ["volume", "height", "area", "offx", "offy"].filter((m) => res.rows.some((r) => r[m] != null)), specs: JSON.parse(JSON.stringify(H.DEF_SPECS)), specSrc: "sample", stencil: 120, heightUnit: "um", metric: "volume" };
  assert.ok(H.detectIssues(st).length > 0, "應偵測到 C 0402 後段體積偏高");
});

test("xlsx：損毀檔給出清楚訊息", async () => {
  await assert.rejects(hookOf().xlsxTable(bufOf(Buffer.from("this is not a zip file at all, just text"))), /不是有效的 \.xlsx/);
});

test("xlsx：第一個工作表用廠商自訂欄名時，不會被只有一個通用欄名的摘要頁取代", async () => {
  const { tab } = await hookOf().xlsxTable(bufOf(fs.readFileSync(new URL("./fixtures/vendor-first-sheet.xlsx", import.meta.url))));
  assert.ok(tab.head.includes("VolPct_Vendor"), "應讀到第一個工作表（Raw）：" + tab.head.join(","));
});

// 自行組出最小 zip（deflate），用來產生「解壓後過大」的惡意 .xlsx
function zip(entries, stored = false) {
  const loc = [], cen = []; let off = 0;
  for (const [name, data] of entries) {
    const n = Buffer.from(name), c = stored ? data : deflateRawSync(data, { level: 9 }), meth = stored ? 0 : 8;
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(meth, 8); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(data.length >>> 0, 22); h.writeUInt16LE(n.length, 26);
    loc.push(h, n, c);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(meth, 10); d.writeUInt32LE(c.length, 20); d.writeUInt32LE(data.length >>> 0, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(off, 42);
    cen.push(d, n); off += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...loc, cd, e]);
}

// 測試用較小的上限（1 MB），避免測試本身占用大量記憶體；正式環境為 150 MB
const SMALL = { xlsxEntry: 1048576, xlsxTotal: 2 * 1048576 };
const wb = '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>';
const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
const book = (bytes, stored) => zip([["xl/workbook.xml", Buffer.from(wb)], ["xl/_rels/workbook.xml.rels", Buffer.from(rels)], ["xl/worksheets/sheet1.xml", Buffer.alloc(bytes, 32)]], stored);

test("xlsx：解壓後過大的惡意檔案會被拒絕，不會讓分頁當掉", async () => {
  const bomb = book(3 * 1048576, false);
  assert.ok(bomb.length < 100_000, `惡意檔大小 ${bomb.length}`);
  await assert.rejects(hookOf(SMALL).xlsxTable(bufOf(bomb)), /解壓後過大/);
});

test("xlsx：未壓縮（stored）但過大的工作表同樣會被拒絕", async () => {
  await assert.rejects(hookOf(SMALL).xlsxTable(bufOf(book(1.5 * 1048576, true))), /解壓後過大/);
});
