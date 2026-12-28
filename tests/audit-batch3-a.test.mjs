// 稽核批次3 A3/A5/A8/A9（易懂性）：
// A3 Ca×Pp 門檻線要有圖上標示、超限夾邊界要標記；A5 不只靠顏色（形狀/線型/直接標名，超色盤不重色誤導）；
// A8 DOE 主效應與交互共用縱軸範圍、無誤差資訊要揭露；A9 Vectors/Radar/Parallel 語意標示。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");

// charts.tsx 是 JSX，Node 不能直接 import：用 typescript 轉譯後以 renderToStaticMarkup 真渲染斷言（vite build 在此環境會卡住）
let CH = null;
function loadCharts() {
  if (!CH) {
    CH = (async () => {
      const React = (await import("react")).default;
      const { renderToStaticMarkup } = await import("react-dom/server");
      const srcText = fs.readFileSync(join(root, "src/next/charts.tsx"), "utf8");
      const { outputText } = ts.transpileModule(srcText, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
      const dir = join(root, ".build", "audit-batch3-a"); fs.mkdirSync(dir, { recursive: true });
      const file = join(dir, "charts.mjs");
      const fixed = outputText.replace(/from\s+"(\.[^"]+)"/g, (_, q) => `from "${pathToFileURL(join(root, "src/next", q)).href}"`);
      await writeFile(file, fixed);
      const Charts = await import(pathToFileURL(file).href);
      const render = (el) => { const orig = console.error; console.error = () => {}; try { return renderToStaticMarkup(el); } finally { console.error = orig; } };
      return { h: React.createElement, render, Charts };
    })();
  }
  return CH;
}
const texts = (html) => [...html.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test("A3：Ca×Pp 門檻線圖例標示、超限夾邊界有 meta 標記與三角形點", async () => {
  globalThis.document = globalThis.document || { documentElement: {} };
  globalThis.getComputedStyle = globalThis.getComputedStyle || (() => ({ getPropertyValue: () => "" }));
  const { buildCaCpChartCfg } = await import("../src/render/capability.mjs");
  const colors = { ok: "#0a0", warn: "#a80", acc: "#08a", ng: "#a00", s2: "#888", grid: "#ccc", muted: "#666" };
  const cfg = buildCaCpChartCfg({
    softYMax: 3.5,
    pts: [
      { key: "超限組", n: 100, ca: 200, cp: 9, cpk: 0.5, zone: "both", capped: false, zeroVar: false },
      { key: "正常組", n: 50, ca: 5, cp: 1.8, cpk: 1.7, zone: "healthy", capped: false, zeroVar: false },
    ],
  }, colors);
  // 門檻線標示：圖例開啟且四條線都在圖例裡（線旁標字或圖例二選一，本實作取圖例＋副標）
  assert.equal(cfg.options.plugins.legend.display, true, "圖例要顯示，門檻線才有標示");
  const labels = cfg.data.datasets.map((d) => d.label).join(" ");
  for (const t of ["Ppk = 1.33", "Pp = 1.33", "Ca = −25%", "Ca = +25%"]) assert.ok(labels.includes(t), `圖例缺 ${t}`);
  const sub = cfg.options.plugins.subtitle;
  assert.ok(sub && sub.display && /超限/.test(sub.text), "副標要註明超限夾邊界的標記");
  // 夾限點 meta 標記＋形狀區分（不只靠位置猜）
  const d0 = cfg.data.datasets[0];
  assert.equal(d0.data[0].x, cfg.options.scales.x.max, "超限點夾在右邊界");
  assert.equal(d0.data[0].meta.clippedX, true, "meta 標記 clippedX");
  assert.equal(d0.data[0].meta.clippedY, true, "meta 標記 clippedY（Pp 超過軟上限）");
  assert.equal(d0.data[1].meta.clippedX, false);
  assert.equal(d0.data[1].meta.clippedY, false);
  assert.equal(d0.pointStyle[0], "triangle", "夾限點用三角形，與一般圓點區分（圖例 ▲ 說明）");
  assert.equal(d0.pointStyle[1], "circle");
  // tooltip 寫明夾邊界與實際值
  const tip = cfg.options.plugins.tooltip.callbacks.label({ datasetIndex: 0, raw: d0.data[0] });
  assert.match(tip, /超限/);
  assert.match(tip, /200/);
});

test("A5：AR 散佈狀態有形狀冗餘（不只顏色），圖例寫形狀", async () => {
  const { h, render, Charts } = await loadCharts();
  const html = render(h(Charts.Scatter, {
    xs: [0.5, 0.7, 0.9], ys: [80, 95, 100], cls: ["bad", "z-warn", "z-ok"], onPoint: () => {},
    xLabel: "面積比 AR", yLabel: "轉移效率", label: "AR 圖",
  }));
  assert.match(html, /data-shape="triangle"/, "風險點三角形");
  assert.match(html, /data-shape="diamond"/, "注意點菱形");
  assert.match(html, /<circle[^>]*class="hit[ "]/, "形狀點仍保留 circle 命中區（可點/鍵盤）");
  const deep = src("src/next/deep.tsx");
  assert.match(deep, /▲/, "AR 圖例寫形狀符號");
});

test("A5：DOE 交互 >3 組線型相異＋直接標名，圖例不寫死顏色名", async () => {
  const { h, render, Charts } = await loadCharts();
  assert.equal(typeof Charts.seriesStyle, "function", "charts 提供 seriesStyle 統一線型");
  const styles = [0, 1, 2, 3, 4].map((k) => Charts.seriesStyle(k));
  assert.equal(new Set(styles.map((s) => s.dash)).size, 5, "5 組 dash 互不相同（第 4 組不再重複第 1 組）");
  const series = styles.map((s, k) => ({ name: `水準${k + 1}`, values: [90 + k, 95 + k], cls: s.cls, dash: s.dash }));
  const html = render(h(Charts.Lines, { labels: ["低", "高"], series, label: "交互圖", directLabels: true }));
  for (const s of series) assert.ok(texts(html).some((t) => t.includes(s.name)), `直接標名 ${s.name}`);
  const dashes = [...html.matchAll(/stroke-dasharray="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(new Set(dashes).size >= 4, `渲染出的 dash 相異：${dashes.join("|")}`);
  const improve = src("src/next/improve.tsx");
  assert.doesNotMatch(improve, /\["藍", "橘", "青"\]/, "圖例不得寫死顏色名");
  assert.doesNotMatch(improve, /\["s1", "s2", "s3"\]\[k % 3\]/, "DOE 不再 k%3 重色");
  assert.match(improve, /directLabels/, "DOE 交互圖直接標名");
});

test("A5/A9：Radar >7 條線型相異＋直接標名，50% 環有標", async () => {
  const { h, render, Charts } = await loadCharts();
  const series = Array.from({ length: 9 }, (_, k) => ({ label: `板${k + 1}`, data: [90 + k, 100, 110 - k] }));
  const html = render(h(Charts.Radar, { axes: ["體積", "面積", "高度"], series, label: "雷達圖" }));
  const t = texts(html);
  assert.ok(t.includes("50%"), "50% 環要有標");
  assert.ok(t.includes("100%"), "100% 環維持標示");
  for (const s of series) assert.ok(t.some((x) => x.includes(s.label)), `直接標名 ${s.label}`);
  const polys = [...html.matchAll(/<polygon[^>]*class="rs [^"]*"[^>]*>/g)].map((m) => m[0]);
  assert.equal(polys.length, 9);
  const dashOf = (p) => (p.match(/stroke-dasharray="([^"]*)"/) || [])[1] || "";
  assert.notEqual(dashOf(polys[0]), dashOf(polys[7]), "第 8 條與第 1 條同色時線型必須不同");
  assert.notEqual(dashOf(polys[1]), dashOf(polys[8]), "第 9 條與第 2 條同色時線型必須不同");
});

test("A8：Lines/LineLimit 共用 yRange 時刻度一致，誤差棒可畫", async () => {
  const { h, render, Charts } = await loadCharts();
  const yRange = [80, 120];
  const a = render(h(Charts.LineLimit, { labels: ["低", "高"], values: [95, 105], label: "主效應", yRange, err: [3, 4] }));
  const b = render(h(Charts.Lines, {
    labels: ["低", "高"], label: "交互", yRange,
    series: [{ name: "S1", values: [88, 112], cls: "s1", err: [2, 2] }],
  }));
  const ticks = (html) => [...html.matchAll(/class="tick"[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
  assert.deepEqual(ticks(a), ticks(b), "共用範圍的兩圖 y 刻度一致（跨圖可比）");
  assert.match(a, /class="errbar"/, "LineLimit 誤差棒");
  assert.match(b, /class="errbar"/, "Lines 誤差棒");
  const improve = src("src/next/improve.tsx");
  assert.equal((improve.match(/yRange=\{doeYRange\}/g) || []).length, 2, "DOE 主效應與交互都傳共用範圍");
  assert.match(improve, /誤差棒＝±1 SE/, "DOE 誤差棒標明 ±1 SE");
  assert.match(improve, /無誤差資訊|未附/, "DOE 無 SE 時揭露不畫誤差棒");
});

test("A9：Vectors 軸名/單位/方位/放大倍率、Parallel 100% 基準說明", async () => {
  const { h, render, Charts } = await loadCharts();
  const v = render(h(Charts.Vectors, {
    pts: [{ x: 0, y: 0, dx: 10, dy: 5, bad: false }, { x: 50, y: 30, dx: -8, dy: 3, bad: true }],
    k: 0.04, label: "偏移向量圖",
  }));
  const vt = texts(v).join(" ");
  assert.match(vt, /X \(mm\)/, "Vectors X 軸名＋單位");
  assert.match(vt, /Y \(mm\)/, "Vectors Y 軸名＋單位");
  assert.match(vt, /\+Y/, "Vectors 方位（上為 +Y）");
  assert.match(vt, /×\s?40/, "Vectors 放大倍率 k 註記");
  const p = render(h(Charts.Parallel, {
    axes: ["體積", "面積"], label: "平行座標",
    series: [{ label: "P1", data: [95, 105], bad: false }],
  }));
  assert.match(p, /100%＝基準|100% = 基準|100%為基準/, "Parallel 註明 100% 基準");
});
