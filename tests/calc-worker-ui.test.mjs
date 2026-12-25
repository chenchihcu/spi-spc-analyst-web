// 健檢 M10：超過 2 萬筆時，畫面在背景計算期間仍可操作，算完換上的內容與同步計算相同。
// jsdom 沒有 Worker，這裡用同一份 calc-host 代替（訊息經 structuredClone）。真的瀏覽器由 tools/ui-responsiveness.mjs 在 CI 量。
import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM, VirtualConsole } from "jsdom";
import { renderNextHtml } from "../tools/build-next.mjs";
import { syntheticCsv } from "../tools/ui-responsiveness.mjs";
import { createCalcHost } from "../src/next/calc-host.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 30000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("等不到：" + what); await sleep(5); }
}
const HTML = await renderNextHtml({ minify: false });
const CSV = new TextEncoder().encode(syntheticCsv(12, 1750)); // 21,000 筆

/** 開頁、載入合成大檔、填好製程資料並開始分析。hold(fn) 為真的計算先扣住，由測試放行 */
async function open(WorkerClass) {
  const errors = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errors.push(String(e)));
  const dom = new JSDOM(HTML, { runScripts: "dangerously", url: "https://preview.test/", pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) {
    Object.assign(w, { TextDecoder, Response, DecompressionStream });
    if (WorkerClass) { w.Worker = WorkerClass; w.URL.createObjectURL = () => "blob:x"; w.URL.revokeObjectURL = () => {}; }
  } });
  const w = dom.window, d = w.document;
  const btn = (txt) => [...d.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith(txt));
  const inp = await until(() => d.querySelector("input[type=file]"), "檔案欄");
  Object.defineProperty(inp, "files", { configurable: true, value: [{ name: "large.csv", arrayBuffer: async () => CSV.buffer.slice(0) }] });
  inp.dispatchEvent(new w.Event("change", { bubbles: true }));
  await until(() => d.querySelector(".readout"), "讀取結果");
  const vals = { 產品料號: "PERF", 版次: "A1", 面別: "TOP", 鋼板厚度: "120", 自訂工單號碼: "W-1", 批號: "L-1", 量測日期: "2026-12-01", 量測時間: "08:30" };
  for (const l of d.querySelectorAll(".form label")) {
    const k = Object.keys(vals).find((x) => l.textContent.trim().startsWith(x)), i = l.querySelector("input");
    if (!k) continue;
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set.call(i, vals[k]);
    i.dispatchEvent(new w.Event("input", { bubbles: true }));
  }
  await until(() => !btn("③ 開始分析").disabled, "必填填完");
  btn("③ 開始分析").click();
  return { dom, d, btn, errors };
}

test("背景計算期間可以換頁；算完的畫面與同步計算相同", async () => {
  const held = [];
  let hold = false;
  class FakeWorker {
    constructor() {
      const handle = createCalcHost((m) => { const data = structuredClone(m); setTimeout(() => this.onmessage && this.onmessage({ data }), 0); });
      this.run = (m) => { const go = () => setTimeout(() => handle(m), 0); if (hold && m.op === "call") held.push(go); else go(); };
    }
    postMessage(m) { this.run(structuredClone(m)); }
    terminate() { this.onmessage = null; }
  }
  const A = await open(FakeWorker);
  const S = await open(null); // 沒有 Worker 的環境：降級同步
  try {
    for (const p of [A, S]) await until(() => p.d.querySelector("[data-testid=headline]"), "1 總覽");
    const same = (what) => assert.equal(A.d.querySelector("main").textContent, S.d.querySelector("main").textContent, what);
    same("1 總覽");

    hold = true;
    A.btn("2 單項分析").click();
    await until(() => /背景計算/.test(A.d.querySelector("main").textContent), "計算中說明");
    assert.ok(A.d.querySelector(".scope select"), "計算中仍可改分析範圍");
    A.btn("載入資料").click();
    await until(() => A.d.querySelector("#h-load"), "計算中換到載入頁");
    A.btn("2 單項分析").click();
    hold = false;
    await until(() => { held.splice(0).forEach((go) => go()); return A.d.querySelector("[data-testid=padcpk]"); }, "2 單項分析");
    S.btn("2 單項分析").click();
    await until(() => S.d.querySelector("[data-testid=padcpk]"), "同步的 2 單項分析");
    same("2 單項分析");

    // 換項目：先留著上一次的結果並標示計算中，算完整組一起換上
    const tab = (p, t) => [...p.d.querySelectorAll("[role=tab]")].find((b) => b.textContent.startsWith(t));
    const before = A.d.querySelector("[data-testid=qq-summary]").textContent;
    hold = true;
    tab(A, "高度").click();
    await until(() => A.d.querySelector(".calc-note"), "計算中標示");
    assert.equal(A.d.querySelector(".calc-body").getAttribute("aria-busy"), "true");
    assert.equal(A.d.querySelector("[data-testid=qq-summary]").textContent, before, "算完前不混入新舊數字");
    hold = false;
    await until(() => { held.splice(0).forEach((go) => go()); return !A.d.querySelector(".calc-note") && tab(A, "高度").getAttribute("aria-selected") === "true"; }, "高度");
    tab(S, "高度").click();
    await until(() => tab(S, "高度").getAttribute("aria-selected") === "true", "同步的高度");
    same("換量測項目");

    for (const [layer, ready] of [["3 板與焊墊細節", "[data-testid=diag-matrix]"], ["4 關聯分析", "[data-testid=variance]"]]) {
      for (const p of [A, S]) { p.btn(layer).click(); await until(() => p.d.querySelector(ready) && !p.d.querySelector(".calc-note") && !/畫圖中/.test(p.d.querySelector("main").textContent), layer); }
      same(layer);
    }
    assert.deepEqual([...A.errors, ...S.errors], []);
  } finally {
    A.dom.window.close();
    S.dom.window.close();
  }
});
