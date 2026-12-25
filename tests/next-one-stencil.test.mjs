// 驗收第 5 項：鋼板厚度只有一個來源。製程資料的欄位、「鋼板設定」、計算與報告都是同一個值；
// 以前在製程資料改成 150，計算仍用 90，報告卻印「鋼板 150 µm」。
import { settled } from "./_wait.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderNextHtml } from "./_next-html.mjs";
import { checkTrace, EMPTY_TRACE } from "../src/app/trace.mts";
import { loadEngine } from "./_engine-bundle.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 10000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(20); }
}
const btn = (d, txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
const field = (d, label) => [...d.querySelectorAll(".form .field")].find((l) => l.querySelector("span").textContent.startsWith(label)).querySelector("input");
function setVal(w, input, v, blur = true) {
  input.focus();
  Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(input, v);
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
  if (blur) input.blur();
}
async function openPage(csv) {
  const dom = new JSDOM(await renderNextHtml({ minify: false }), { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, beforeParse(w) { Object.assign(w, { TextDecoder, Response }); } });
  const w = dom.window, d = w.document;
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄"), buf = new TextEncoder().encode(csv);
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "a_TOP.csv", arrayBuffer: async () => buf.buffer.slice(0) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
  return { dom, w, d };
}
function fillRest(w, d) {
  for (const [k, v] of [["產品料號", "P1"], ["版次", "A"], ["面別", "TOP"], ["自訂工單號碼", "W1"]]) setVal(w, field(d, k), v);
}
const thkShown = (d) => d.querySelector("[data-testid=open-stencil]").textContent;
async function reportThk(d) {
  btn(d, "比較與報告").click();
  (await until(() => btn(d, "分析報告"), "分析報告分頁")).click();
  const m = await until(() => /鋼板 (\S+) µm/.exec([...d.querySelectorAll("td")].map((x) => x.textContent).find((t) => /工單.*鋼板/.test(t)) || ""), "報告的鋼板厚度");
  btn(d, "載入資料").click();
  await until(() => d.querySelector("[data-testid=open-stencil]"), "載入頁");
  return m[1];
}

/** 直排、高度是 µm：高度 % 要靠鋼板厚度才算得出來 */
function longCsv() {
  const out = ["Board,Component,Pad,Volume(%),Height(um),Area(%)"];
  for (let b = 1; b <= 10; b++) for (let p = 1; p <= 12; p++) out.push(`B${b},R${1 + ((p - 1) >> 1)},${p},${(100 + Math.sin(b + p)).toFixed(1)},${(90 + 6 * Math.sin(b * 3 + p)).toFixed(1)},99`);
  return out.join("\n") + "\n";
}
function wideCsv() {
  const head = ["Component ID", "PAD ID"], lines = [];
  for (let b = 1; b <= 6; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  lines.push(head.join(","));
  for (let i = 0; i < 8; i++) { const c = [`R${1 + (i >> 1)}_1`, String(1 + (i % 2))]; for (let b = 1; b <= 6; b++) c.push((100 + 5 * Math.sin(i + b)).toFixed(1), "101", "99", "PASS"); lines.push(c.join(",")); }
  return lines.join("\n") + "\n";
}

test("必填檢查：鋼板厚度超出 30–300 µm 或不是數字時不能開始", () => {
  const t = { ...EMPTY_TRACE, part: "P", rev: "A", side: "TOP", workOrder: "W" };
  for (const bad of ["20", "301", "abc", "-90"]) {
    const c = checkTrace({ ...t, stencil: bad }, 5);
    assert.equal(c.ready, false, bad);
    assert.match(c.invalid.join(), /鋼板厚度要在 30–300 µm/);
    assert.equal(c.filled, 4);
  }
  assert.deepEqual(checkTrace({ ...t, stencil: "90" }, 5).invalid, []);
  assert.equal(checkTrace({ ...t, stencil: "90" }, 5).ready, true);
});

test("直排檔：在製程資料填 90 µm，計算、鋼板設定與報告都用 90", async () => {
  const E = await loadEngine();
  const want = E.withStencil(await E.runFromFile("a_TOP.csv", new TextEncoder().encode(longCsv())), 90);
  const ppm = E.computeView(want, { group: "ALL", comp: null, from: 1, to: 0 }).result.defectPpm;
  const { dom, w, d } = await openPage(longCsv());
  try {
    await until(() => d.querySelector(".readout"), "讀取結果");
    assert.equal(field(d, "鋼板厚度").value, "", "檔案沒有厚度，不可自行帶入");
    fillRest(w, d);
    setVal(w, field(d, "鋼板厚度"), "500");
    await settled(w);
    assert.ok(btn(d, "③ 開始分析").disabled);
    assert.match(d.querySelector(".page.load").textContent, /鋼板厚度要在 30–300 µm/);
    setVal(w, field(d, "鋼板厚度"), "90", false);
    await until(() => !btn(d, "③ 開始分析").disabled, "可開始");
    btn(d, "③ 開始分析").click(); // 沒離開欄位就按開始，也要套用
    const head = await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    assert.ok(head.closest(".page, main").textContent.replace(/,/g, "").includes(String(Math.round(ppm))), "不良 PPM 依 90 µm 計算：" + ppm);
    assert.equal(await reportThk(d), "90");
    assert.match(thkShown(d), /90 µm/);
  } finally { dom.window.close(); }
});

test("橫排檔：已回答的厚度自動帶入製程資料；改成 150 會重算，報告與計算相同", async () => {
  const { dom, w, d } = await openPage(wideCsv());
  try {
    const ask = await until(() => d.querySelector("[data-testid=file-ask]"), "問鋼板厚度");
    setVal(w, ask.querySelector("input"), "90");
    const submit = [...ask.querySelectorAll("button")].find((b) => b.type === "submit");
    await until(() => !submit.disabled, "可送出");
    submit.click();
    await until(() => d.querySelector(".readout"), "讀取結果");
    assert.equal(field(d, "鋼板厚度").value, "90", "不必再填一次");
    assert.match(thkShown(d), /90 µm/);
    fillRest(w, d);
    setVal(w, field(d, "鋼板厚度"), "150");
    await until(() => /150 µm/.test(thkShown(d)), "計算用的厚度跟著改");
    btn(d, "③ 開始分析").click();
    await until(() => d.querySelector("[data-testid=headline]"), "第 1 層");
    assert.equal(await reportThk(d), "150");

    // 從「鋼板設定」改，製程資料與報告跟著改
    d.querySelector("[data-testid=open-stencil]").click();
    const modal = await until(() => d.querySelector("[aria-labelledby=h-stencil-modal]"), "鋼板設定");
    setVal(w, modal.querySelector("[data-testid=stencil-thk]"), "110");
    await until(() => !btn(modal, "套用厚度").disabled, "可套用");
    btn(modal, "套用厚度").click();
    await until(() => /110 µm/.test(thkShown(d)), "套用");
    btn(modal, "關閉").click();
    assert.equal(field(d, "鋼板厚度").value, "110");
    assert.equal(await reportThk(d), "110");

    // 清空或填錯：擋下，不能用舊厚度繼續看結果
    setVal(w, field(d, "鋼板厚度"), "");
    await until(() => btn(d, "1 總覽").disabled, "擋下");
    assert.ok(btn(d, "③ 開始分析").disabled);
  } finally { dom.window.close(); }
});
