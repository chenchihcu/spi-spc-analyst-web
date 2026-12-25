// 驗收第 6 項：匯入時略過、覆蓋或推定的資料都要列出來；高度單位、日期順序分不清時先問，不自行決定；
// 完全沒有量測值的列不算進不良 PPM 的分母。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { loadEngine } from "./_engine-bundle.mjs";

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
