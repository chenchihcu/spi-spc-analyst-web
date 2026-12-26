// 驗收第 6 項：匯入時略過、覆蓋或推定的資料都要列出來；高度單位、日期順序分不清時先問，不自行決定；
// 完全沒有量測值的列不算進不良 PPM 的分母。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { loadEngine } from "./_engine-bundle.mjs";
import * as core from "../src/core/core.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const u8 = (s) => new TextEncoder().encode(s);
const load = (csv, opt) => E.runFromFile("a_TOP.csv", u8(csv), opt);
/** nb 片板 × np 個焊墊；cell(b,p) 回一列（不含標題） */
function csv(head, nb, np, cell) {
  const out = [head];
  for (let b = 1; b <= nb; b++) for (let p = 1; p <= np; p++) out.push(cell(b, p));
  return out.join("\n") + "\n";
}
const HEAD = "Board,Component,Pad,Volume(%),Height(um),Area(%)";
const vol = (b, p) => (p === 1 ? 50 : 100 + ((b * 3 + p) % 5));

test("資料完整的檔案沒有任何說明", async () => {
  const r = await load(csv(HEAD, 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)},120,100`));
  assert.deepEqual(r.readNotes, []);
});

test("一半的列是 N/A：說明略過幾筆，不良 PPM 只除以有值的列", async () => {
  const good = csv(HEAD, 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)},120,100`);
  const na = Array.from({ length: 40 }, (_, i) => `B${1 + (i % 4)},U1,${11 + Math.floor(i / 4)},N/A,N/A,N/A`).join("\n") + "\n";
  const a = await load(good), b = await load(good + na);
  assert.equal(E.runFacts(b).pads, 40);
  assert.equal(E.computeView(b, FULL).result.defectPpm, E.computeView(a, FULL).result.defectPpm);
  assert.equal(E.computeView(a, FULL).result.defectPpm, 100000, "每片 10 個焊墊有 1 個少錫");
  assert.ok(b.readNotes.some((n) => /^略過：40 筆沒有任何量測值/.test(n)), b.readNotes.join("\n"));
});

test("部分欄位不是數字：該列保留，說明有幾格沒有讀到與例子", async () => {
  const r = await load(csv(HEAD, 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)},${p === 2 ? "ERR" : 120},100`));
  assert.equal(E.runFacts(r).pads, 40);
  assert.ok(r.readNotes.some((n) => /^略過：4 格不是數字/.test(n) && /Height\(um\)/.test(n) && /ERR/.test(n)), r.readNotes.join("\n"));
});

test("同一片板的同一焊墊重複：說明蓋掉幾筆", async () => {
  const one = csv(HEAD, 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)},120,100`);
  const r = await load(one + "B1,U1,3,101,120,100\nB1,U1,3,102,120,100\n");
  assert.equal(E.runFacts(r).pads, 40);
  assert.ok(r.readNotes.some((n) => /^覆蓋：/.test(n) && /2 筆/.test(n) && /最後一筆/.test(n)), r.readNotes.join("\n"));
});

test("沒有板號欄：說明板數是推定的", async () => {
  const r = await load(csv("Component,Pad,Volume(%),Height(um),Area(%)", 6, 10, (b, p) => `U1,${p},${vol(b, p)},120,100`));
  assert.ok(r.readNotes.some((n) => /^推定：沒有板號欄/.test(n) && /6 片板/.test(n)), r.readNotes.join("\n"));
});

test("沒有焊墊編號：說明同一元件只留最後一筆、少了幾筆", async () => {
  const r = await load(csv("Board,Component,Volume(%),Height(um),Area(%)", 4, 40, (b, p) => `B${b},C${1 + Math.floor((p - 1) / 4)},${100 + (p % 4)},120,100`));
  assert.equal(E.runFacts(r).pads, 40);
  assert.ok(r.readNotes.some((n) => /^覆蓋：沒有焊墊編號/.test(n) && /120 筆/.test(n)), r.readNotes.join("\n"));
});

test("找不到量測欄名：說明把哪一欄當成體積", async () => {
  const r = await load(csv("Board,Component,Pad,Reading", 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)}`));
  assert.ok(r.readNotes.some((n) => /^推定：/.test(n) && /Reading/.test(n) && /體積/.test(n)), r.readNotes.join("\n"));
});

test("高度沒寫單位：先問，選 mm 後換算成 µm", async () => {
  const text = csv("Board,Component,Pad,Volume(%),Height,Area(%)", 4, 10, (b, p) => `B${b},U1,${p},${vol(b, p)},0.120,100`);
  await assert.rejects(load(text), (e) => e.code === "height_unit");
  const r = await load(text, { heightUnit: "mm" });
  assert.equal(r.rows[0].height, 120);
  assert.equal(E.computeView(r, FULL).result.defectPpm, 100000);
});

test("日期分不清日與月：先問，依選的順序排板", async () => {
  // B1 = 2026-04-05、B2 = 2026-05-04（日/月）；月/日時順序相反
  const text = csv("Date," + HEAD, 2, 10, (b, p) => `${b === 1 ? "05/04/2026" : "04/05/2026"},B${b},U1,${p},${vol(b, p)},120,100`);
  await assert.rejects(load(text), (e) => e.code === "date_order" && /05\/04\/2026/.test(e.message));
  assert.deepEqual(E.runFacts(await load(text, { dateOrder: "DMY" })).boards, ["B1", "B2"]);
  assert.deepEqual(E.runFacts(await load(text, { dateOrder: "MDY" })).boards, ["B2", "B1"]);
  // 只要有一筆看得出來（日大於 12），就不必問；即使它在 200 列以後
  const long = csv("Date," + HEAD, 30, 10, (b, p) => `${String(b).padStart(2, "0")}/04/2026,B${b},U1,${p},${vol(b, p)},120,100`);
  assert.equal(E.runFacts(await load(long)).boards.length, 30);
});

test("全空列只計一次：略過的列不另外計入不是數字的格數", async () => {
  const text = csv(HEAD, 2, 5, (b, p) => `B${b},U1,${p},100,120,100`)
    + "B1,U1,11,N/A,N/A,N/A\nB1,U1,12,N/A,N/A,N/A\nB1,U1,99,100,ERR,100\n";
  const b = core.parseCSV(text);
  assert.equal(b.read.skippedRows, 2);
  assert.equal(b.info.unparsed.length, 1, "只有保留列的 ERR 算一格，全空列已在略過筆數裡");
  const r = await load(text);
  assert.ok(r.readNotes.some((n) => /^略過：2 筆沒有任何量測值/.test(n)), r.readNotes.join("\n"));
  assert.ok(r.readNotes.some((n) => /^略過：1 格不是數字/.test(n)), r.readNotes.join("\n"));
  assert.ok(!r.readNotes.some((n) => /7 格/.test(n)), r.readNotes.join("\n"));
});

test("覆蓋歸因分開計：沒有焊墊編號與同一焊墊重複各算各的", async () => {
  const head = HEAD + "\n";
  // 有編號重複蓋掉 2 筆（B1/U1/1 出現 3 次）；沒有編號蓋掉 1 筆（B1/C1 兩列分不開）
  const mixed = head
    + "B1,U1,1,100,120,100\nB1,U1,1,101,120,100\nB1,U1,1,102,120,100\nB1,U1,2,100,120,100\n"
    + "B1,C1,,100,120,100\nB1,C1,,101,120,100\nB2,U1,1,100,120,100\nB2,C1,,100,120,100\n";
  const r = await load(mixed);
  assert.ok(r.readNotes.some((n) => /^覆蓋：沒有焊墊編號/.test(n) && /1 筆沒有使用/.test(n)), r.readNotes.join("\n"));
  assert.ok(r.readNotes.some((n) => /^覆蓋：同一片板的同一焊墊重複/.test(n) && /2 筆沒有使用/.test(n)), r.readNotes.join("\n"));
  assert.ok(!r.readNotes.some((n) => /沒有焊墊編號/.test(n) && /3 筆/.test(n)), r.readNotes.join("\n"));
  // 有沒有編號的列、但覆蓋全來自有編號的重複：不可歸因給沒有編號
  const onlyPadDup = head
    + "B1,U1,1,100,120,100\nB1,U1,1,101,120,100\nB1,C1,,100,120,100\nB2,C1,,100,120,100\n";
  const r2 = await load(onlyPadDup);
  assert.ok(r2.readNotes.some((n) => /^覆蓋：同一片板的同一焊墊重複/.test(n) && /1 筆沒有使用/.test(n)), r2.readNotes.join("\n"));
  assert.ok(!r2.readNotes.some((n) => /沒有焊墊編號/.test(n)), r2.readNotes.join("\n"));
});

test("日期格式衝突：同時出現兩種順序就先問，不靜默選一種", async () => {
  const mk = (dates) => "Date," + HEAD + "\n" + dates.map((d, i) => `${d},B${i + 1},U1,1,100,120,100`).join("\n") + "\n";
  // 日/月 與 月/日 同時有證據（13 只能是日）
  assert.equal(core.parseCSV(mk(["13/04/2026", "04/13/2026"])).info.ambiguousDate, true);
  await assert.rejects(load(mk(["13/04/2026", "04/13/2026"])),
    (e) => e.code === "date_order" && /13\/04\/2026/.test(e.message) && /04\/13\/2026/.test(e.message));
  // 年/月/日 與 日/月/年 混在一起
  assert.equal(core.parseCSV(mk(["2026/04/13", "13/04/2026"])).info.ambiguousDate, true);
  await assert.rejects(load(mk(["2026/04/13", "13/04/2026"])), (e) => e.code === "date_order");
  // 年/月/日 加上分不清日月的年尾寫法：年尾那列的順序仍未定
  assert.equal(core.parseCSV(mk(["2026/04/13", "03/04/2026"])).info.ambiguousDate, true);
  // 衝突出現在 200 列之後也要發現
  const many = Array.from({ length: 250 }, (_, i) => `13/04/2026,B${1 + Math.floor(i / 10)},U1,${1 + (i % 10)},100,120,100`);
  assert.equal(core.parseCSV("Date," + HEAD + "\n" + many.join("\n") + "\n04/13/2026,B99,U1,1,100,120,100\n").info.ambiguousDate, true);
  // 只有一種順序有證據、分不清的列跟著它：不問
  assert.equal(core.parseCSV(mk(["13/04/2026", "03/04/2026"])).info.ambiguousDate, false);
  assert.equal(core.parseCSV(mk(["2026/04/13", "2026/04/14"])).info.ambiguousDate, false);
  // 使用者選了日/月/年後：年尾列照選的讀，年在前的列仍照年月日讀
  const r = await load(mk(["2026/04/13", "14/04/2026"]), { dateOrder: "DMY" });
  const ts = Object.fromEntries(r.rows.map((x) => [x.board, new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei" }).format(x.ts)]));
  assert.deepEqual(ts, { B1: "2026-04-13", B2: "2026-04-14" });
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));

test("畫面：逐項詢問後，讀取結果用 △ 列出略過與覆蓋", async () => {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder, Response }); } });
  const w = dom.window, d = w.document;
  try {
    const text = csv("Date,Board,Component,Pad,Volume(%),Height,Area(%)", 2, 10, (b, p) => `${b === 1 ? "05/04/2026" : "04/05/2026"},B${b},U1,${p},${p === 5 ? "N/A,N/A,N/A" : `${vol(b, p)},0.12,100`}`) + "05/04/2026,B1,U1,3,101,0.12,100\n";
    const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄"), buf = u8(text);
    Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "a_TOP.csv", arrayBuffer: async () => buf.buffer.slice(0) }] });
    inp.dispatchEvent(new w.Event("change", { bubbles: true }));
    btn(await until(() => d.querySelector("[data-testid=file-ask][aria-label=高度單位]"), "問單位"), "mm").click();
    btn(await until(() => d.querySelector("[data-testid=file-ask][aria-label=日期順序]"), "問日期"), "日／月／年").click();
    const li = await until(() => { const x = [...d.querySelectorAll(".readout li")].map((n) => n.textContent); return x.length && x; }, "讀取結果");
    assert.ok(li.some((t) => /^△ 略過：2 筆/.test(t)), li.join("\n"));
    assert.ok(li.some((t) => /^△ 覆蓋：/.test(t)), li.join("\n"));
  } finally { dom.window.close(); }
});
