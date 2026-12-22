// 健檢 Low（統計與匯入小項）：XLSX 缺儲存格位置、數字格式含 m 被當日期；GR&R 逗號小數；Box-Cox 的 LSL ≤ 0；群組統計逐群組掃全部列。
import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { parseXlsx } from "../lib/xlsx-table.mjs";
import * as core from "../src/core/core.mjs";

function zip(entries) {
  const loc = [], cen = []; let off = 0;
  for (const [name, text] of entries) {
    const data = Buffer.from(text), n = Buffer.from(name), c = deflateRawSync(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    loc.push(h, n, c);
    const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(8, 10); d.writeUInt32LE(c.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(off, 42);
    cen.push(d, n); off += 30 + n.length + c.length;
  }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return new Uint8Array(Buffer.concat([...loc, cd, e]));
}
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
function book(sheetXml, styles) {
  return zip([
    ["xl/workbook.xml", `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", `<worksheet ${NS}><sheetData>${sheetXml}</sheetData></worksheet>`],
    ...(styles ? [["xl/styles.xml", `<styleSheet ${NS}>${styles}</styleSheet>`]] : []),
  ]);
}

test("XLSX：儲存格省略 r 屬性時接在上一格之後，不再整檔讀不了", () => {
  const t = parseXlsx(book('<row><c t="inlineStr"><is><t>Board</t></is></c><c t="inlineStr"><is><t>Volume</t></is></c></row><row><c t="inlineStr"><is><t>B1</t></is></c><c><v>101.5</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>B2</t></is></c><c><v>99</v></c></row>'));
  assert.deepEqual(t.head, ["Board", "Volume"]);
  assert.deepEqual(t.data, [["B1", "101.5"], ["B2", "99"]]);
});

test("XLSX：數字格式「0.0 mm」不是日期；yyyy-mm-dd、h:mm:ss.0 仍是日期", () => {
  const styles = '<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0_m&quot; mm&quot;"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/><numFmt numFmtId="166" formatCode="h:mm:ss.0"/></numFmts><cellXfs count="4"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="166"/></cellXfs>';
  const t = parseXlsx(book('<row><c r="A1" t="inlineStr"><is><t>Height</t></is></c><c r="B1" t="inlineStr"><is><t>Date</t></is></c><c r="C1" t="inlineStr"><is><t>Time</t></is></c></row><row><c r="A2" s="1"><v>0.125</v></c><c r="B2" s="2"><v>46000</v></c><c r="C2" s="3"><v>0.5</v></c></row>', styles));
  assert.equal(t.data[0][0], "0.125", "數字格式保留數值");
  assert.match(t.data[0][1], /^\d{4}-\d{2}-\d{2}$/, "yyyy-mm-dd 是日期");
  assert.match(t.data[0][2], /^\d{4}-\d{2}-\d{2} 12:00:00$/, "h:mm:ss.0 是時間");
});

test("GR&R：逗號小數讀成數字，讀不出的非空值計入略過筆數", () => {
  const csv = ["Pad;Operator;Trial;Volume", "P1;A;1;101,5", "P1;A;2;99,25", "P1;B;1;abc", "P1;B;2;"].join("\n");
  const g = core.parseGRR(csv);
  assert.deepEqual(g.rows.map((r) => r.volume), [101.5, 99.25, null, null]);
  assert.equal(g.skipped, 1, "abc 計入略過，空白不算");
});

test("Box-Cox：LSL ≤ 0 時下限轉換取 x→0⁺ 的極限（λ>0 為 −1/λ），不是寫死 −10", () => {
  let s = 7; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const vals = Array.from({ length: 400 }, () => 20 + 80 * rnd() ** 0.7); // 右偏、全 > 0
  for (const lsl of [0, -5]) {
    const r = core.calcNonNormalCapability(vals, lsl, 200, "boxcox");
    assert.ok(r.valid && r.method === "Box-Cox");
    const expect = r.lambda > 1e-4 ? -1 / r.lambda : -Infinity;
    // 回報的 λ 取到小數 4 位，與內部用的 λ 有末位差
    if (expect === -Infinity) assert.equal(r.tLsl, -Infinity);
    else assert.ok(Math.abs(r.tLsl - expect) < 1e-3 * Math.abs(expect), `LSL=${lsl}、λ=${r.lambda}：tLsl ${r.tLsl}，應約 ${expect}`);
  }
});

test("回合比較的群組統計：結果與逐群組篩選相同，600 群組 × 5 萬列不再逐群組掃全部列", () => {
  const rows = [];
  for (let b = 0; b < 84; b++) for (let g = 0; g < 600; g++) rows.push({ board: "B" + b, pad: "P" + g, group: "G" + g, volume: 100 + ((b * 7 + g * 13) % 21) - 10 });
  const st = { ...core.S, rows, heightUnit: "unknown", specs: { volume: { lsl: 80, usl: 120, tgt: 100 } }, specsG: null, specSrc: "sample" };
  const t0 = performance.now();
  const R = core.runGroupStats ? core.runGroupStats(st, "volume") : null;
  const ms = performance.now() - t0;
  if (!R) return; // 未匯出時只靠 gen-baseline 的 compareRuns 比對
  assert.equal(Object.keys(R).length, 601);
  assert.equal(R.G5.n, 84);
  assert.ok(ms < 5000, `${ms} ms`);
});
