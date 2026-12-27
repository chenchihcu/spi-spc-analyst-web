// 稽核批次6 第9–10項（D15、A4）：
// D15 鋼板表代表焊墊要揭露群組內共幾種尺寸與尺寸範圍，顯示的單一尺寸不被誤認代表全群組。
// A4 Lines/Boxes/Parallel 要有摺疊資料表替代（數值與圖一致），Parallel brush 要有數字輸入替代（鍵盤可篩選）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { writeFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { apertureRows } from "../src/domain/stencil-view.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");

test("D15：多尺寸群組揭露尺寸種類數與範圍，單一尺寸群組為 1 種", () => {
  const row = (pad, group, w, d, shape = "rect") => ({ pad, group, w, d, shape, board: "B1" });
  const rows = [
    row("P1", "G多", 0.3, 0.5), row("P2", "G多", 0.3, 0.5), // 同尺寸只算一種
    row("P3", "G多", 0.6, 0.8), row("P4", "G多", 0.4, 0.4, "round"),
    row("P5", "G單", 0.25, 0.25), row("P6", "G單", 0.25, 0.25),
    // 同一焊墊在多片板重複出現不重複計（padReps）
    { ...row("P3", "G多", 0.6, 0.8), board: "B2" },
  ];
  const out = Object.fromEntries(apertureRows({ rows, stencil: 120, aperture: { groups: {} } }).map((R) => [R.g, R]));
  assert.equal(out["G多"].sizeKinds, 3, "0.3×0.5、0.6×0.8、Ø0.4 共 3 種");
  assert.deepEqual(out["G多"].wRange, [0.3, 0.6], "寬範圍");
  assert.deepEqual(out["G多"].dRange, [0.4, 0.8], "深範圍（含圓形 Ø0.4）");
  assert.equal(out["G單"].sizeKinds, 1);
  assert.deepEqual(out["G單"].wRange, [0.25, 0.25]);
  // 顯示層：engine 傳遞、stencil 表格在代表尺寸下揭露種類與範圍
  assert.match(src("src/next/engine.mjs"), /sizeKinds: R\.sizeKinds/, "stencilView 傳遞 sizeKinds");
  const st = src("src/next/stencil.tsx");
  assert.match(st, /代表焊墊/, "表格標明是代表焊墊");
  assert.match(st, /共 \{R\.sizeKinds\} 種尺寸/, "揭露共 k 種尺寸");
  assert.match(st, /wRange/, "揭露尺寸範圍");
});

// charts.tsx 是 JSX，Node 不能直接 import：typescript 轉譯後真渲染（同 audit-batch3-a 做法）
let CH = null;
function loadCharts() {
  if (!CH) {
    CH = (async () => {
      const React = (await import("react")).default;
      const { renderToStaticMarkup } = await import("react-dom/server");
      const srcText = fs.readFileSync(join(root, "src/next/charts.tsx"), "utf8");
      const { outputText } = ts.transpileModule(srcText, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
      const dir = join(root, ".build", "audit-batch6-c"); fs.mkdirSync(dir, { recursive: true });
      const file = join(dir, "charts.mjs");
      const fixed = outputText.replace(/from\s+"(\.[^"]+)"/g, (_, q) => `from "${pathToFileURL(join(root, "src/next", q)).href}"`);
      await writeFile(file, fixed);
      const Charts = await import(pathToFileURL(file).href);
      const render = (el) => { const orig = console.error; console.error = () => {}; try { return renderToStaticMarkup(el); } finally { console.error = orig; } };
      return { React, h: React.createElement, render, Charts };
    })();
  }
  return CH;
}
const cells = (html) => [...html.matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((m) => m[1]);

test("A4：Lines 有摺疊資料表，數值與圖一致、缺值寫無資料", async () => {
  const { h, render, Charts } = await loadCharts();
  const html = render(h(Charts.Lines, {
    labels: ["B1", "B2", "B3"], label: "趨勢圖", testid: "ln", digits: 1,
    series: [{ name: "體積", values: [98.5, null, 101.25], cls: "p1" }, { name: "面積", values: [99, 100, 100.5], cls: "p2", err: [1.5, 2, null] }],
  }));
  assert.match(html, /<details[^>]*data-testid="ln-table"/, "摺疊資料表");
  assert.match(html, /<summary>圖表資料表<\/summary>/, "摺疊標題");
  const c = cells(html);
  for (const want of ["體積", "面積", "B1", "98.5", "無資料", "101.3", "100.0 ± 2.0"]) assert.ok(c.includes(want), `資料表缺 ${want}：${c.join("|")}`);
});

test("A4：Boxes 有摺疊資料表，五數與圖一致；自訂表頭不誤標信賴區間圖", async () => {
  const { h, render, Charts } = await loadCharts();
  const html = render(h(Charts.Boxes, { labels: ["甲", "乙"], q: [[80, 90, 100, 110, 120], [85, 95, 105, 115, 125]], label: "盒鬚圖", testid: "bx" }));
  assert.match(html, /<details[^>]*data-testid="bx-table"/);
  const c = cells(html);
  for (const want of ["甲", "最小", "Q1", "中位", "Q3", "最大", "80.0", "100.0", "120.0", "125.0"]) assert.ok(c.includes(want), `資料表缺 ${want}：${c.join("|")}`);
  // 信賴區間借用 Boxes 的呼叫端要能換表頭，平均/區間不被標成中位/四分位
  const ci = render(h(Charts.Boxes, {
    labels: ["前", "後"], q: [[90, 90, 100, 110, 110], [92, 92, 102, 112, 112]], label: "平均與信賴區間", testid: "ci",
    table: { head: ["", "平均", "95% 信賴區間"], rows: [["前", "100.00", "90.00–110.00"], ["後", "102.00", "92.00–112.00"]] },
  }));
  const cc = cells(ci);
  for (const want of ["平均", "95% 信賴區間", "90.00–110.00"]) assert.ok(cc.includes(want), `CI 資料表缺 ${want}`);
  assert.ok(!cc.includes("中位"), "CI 圖資料表不得標中位");
  const deep = src("src/next/deep.tsx");
  assert.equal((deep.match(/table=\{\{ head: \["", "平均", "95% 信賴區間"\]/g) || []).length, 2, "deep 兩處信賴區間 Boxes 都傳自訂表頭");
});

test("A4：Parallel 有摺疊資料表與數字篩選輸入，鍵盤輸入可篩選", async () => {
  const { React, h, render, Charts } = await loadCharts();
  const props = {
    axes: ["體積", "面積"], label: "平行座標圖", testid: "par",
    series: [{ label: "S1", data: [95, 105], bad: false }, { label: "S2", data: [60, 70], bad: true }, { label: "S3", data: [NaN, 100], bad: false }],
  };
  const html = render(h(Charts.Parallel, props));
  assert.match(html, /<details[^>]*data-testid="par-table"/, "摺疊資料表");
  const c = cells(html);
  for (const want of ["S1", "95.0%", "105.0%", "S2", "60.0%", "無資料"]) assert.ok(c.includes(want), `資料表缺 ${want}：${c.join("|")}`);
  assert.match(html, /aria-label="體積 篩選下限 %"/, "數字輸入下限有名稱");
  assert.match(html, /aria-label="體積 篩選上限 %"/, "數字輸入上限有名稱");
  assert.match(html, /type="number"/, "數字輸入欄");

  // 真互動：jsdom 掛載，鍵盤輸入體積 80–100 後只剩 S1 符合
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><body><div id=root></div>", { url: "https://chart.test/", pretendToBeVisual: true });
  const keep = {};
  for (const k of ["window", "document", "HTMLElement", "Node", "Event", "KeyboardEvent", "MouseEvent", "getComputedStyle", "requestAnimationFrame", "ResizeObserver"]) {
    keep[k] = globalThis[k];
    if (dom.window[k] !== undefined) { try { globalThis[k] = dom.window[k]; } catch { Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }); } }
  }
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    const { createRoot } = await import("react-dom/client");
    const { act } = React;
    const rootEl = dom.window.document.getElementById("root");
    const r = createRoot(rootEl);
    await act(async () => { r.render(h(Charts.Parallel, props)); });
    const setVal = async (label, v) => {
      const input = rootEl.querySelector(`[aria-label="${label}"]`);
      assert.ok(input, `找不到 ${label}`);
      const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set;
      await act(async () => { setter.call(input, v); input.dispatchEvent(new dom.window.Event("input", { bubbles: true })); });
      await act(async () => { input.dispatchEvent(new dom.window.FocusEvent("focusout", { bubbles: true })); });
    };
    await setVal("體積 篩選下限 %", "80");
    await setVal("體積 篩選上限 %", "100");
    const svg = rootEl.querySelector("[data-testid=par]");
    assert.equal(svg.getAttribute("data-pass"), "1", "數字篩選後符合 1 條（S1）");
    assert.match(rootEl.textContent, /符合 1 \/ 3 條/, "篩選結果有文字揭露");
    await act(async () => { r.unmount(); });
  } finally {
    for (const k of Object.keys(keep)) { if (keep[k] === undefined) delete globalThis[k]; else globalThis[k] = keep[k]; }
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
    dom.window.close();
  }
});
