// 稽核批次10-C（D8、D19、N27）：
// D8 3D 雙指縮放跳動／4px 門檻：捏合基準在第二指落下時建立；一指放開後剩餘手指
//    以目前位置重設拖曳錨點，不得用舊錨點跳轉；跨過 4px 門檻只套用超出部分。
// D19 3D 匯出白底對比／長標題截斷：匯出用列印色票（資料色對白底 ≥3:1、文字 ≥4.5:1，
//    不隨畫面 token），長標題無空白長 token 也要斷行不溢出、不遺失。
// N27 unit 全域狀態污染：metricUnit 與 st-aware 呼叫端只看傳入 st 的 heightUnit，
//    不得被全域 S.heightUnit 污染（兩個方向都驗）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");

test("D8：3D 捏合基準、放開一指不跳轉、4px 門檻只套超出量", async (t) => {
  let JSDOM;
  try { ({ JSDOM } = createRequire(import.meta.url)("jsdom")); } catch { return t.skip("未安裝 jsdom"); }
  const vendorDir = new URL("../vendor/", import.meta.url);
  const [file] = fs.readdirSync(vendorDir).filter((f) => /^three-.*\.js$/.test(f));
  const ctx = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(new URL(file, vendorDir), "utf8"), ctx);
  const THREE = ctx.THREE;
  const { createViewer } = await import("../src/render/sim3d-scene.mjs");

  const dom = new JSDOM('<div id="v"></div>', { pretendToBeVisual: true }), w = dom.window, el = w.document.getElementById("v");
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
  const names = { window: w, document: w.document, requestAnimationFrame: w.requestAnimationFrame.bind(w), cancelAnimationFrame: w.cancelAnimationFrame.bind(w), ResizeObserver: class { observe() {} disconnect() {} }, AbortController: w.AbortController };
  const old = Object.fromEntries(Object.keys(names).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const [k, value] of Object.entries(names)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  t.after(() => { for (const [k, d] of Object.entries(old)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; w.close(); });

  let camPos = null;
  const FakeRenderer = class {
    info = { render: { calls: 1, triangles: 1 } };
    setPixelRatio() {} setSize() {} dispose() {}
    render(scene, cam) { camPos = { x: cam.position.x, z: cam.position.z }; }
  };
  const zooms = [];
  const view = createViewer(Object.create(THREE, { WebGLRenderer: { value: FakeRenderer } }), el, { onView: (v) => zooms.push(v.zoom) });
  const model = { items: [], comps: [], compOf: [], box: { x0: 0, x1: 100, y0: 0, y1: 80 }, has: {} };
  const colors = { board: "#dddddd", copper: "#cc9966", peak: "#555555", odd: "#6a4ce2", bad: "#b3261e", warn: "#8a5a00", select: "#ad4b29", edge: "#141413", aperture: "#2f6690", grid: "#cccccc" };
  view.setModel(model, colors);
  view.view("board");
  const until = async (fn, what) => { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > 2000) assert.fail("逾時等待 " + what); await new Promise((r) => setTimeout(r, 5)); } };
  await until(() => camPos, "首次繪製");
  const theta = () => Math.atan2(camPos.x, camPos.z);
  const ptr = (type, id, x, y) => {
    const e = new w.Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(e, { pointerId: { value: id }, clientX: { value: x }, clientY: { value: y }, pointerType: { value: "touch" }, button: { value: 0 }, shiftKey: { value: false } });
    view.canvas.dispatchEvent(e);
  };

  // 4px 門檻：移動 5px 只應轉超出門檻的 1px（0.008 rad），不是整段 5px（0.04 rad）
  const th0 = theta();
  ptr("pointerdown", 1, 100, 100); ptr("pointermove", 1, 105, 100); await until(() => Math.abs(theta() - th0) > 0.001, "跨門檻轉動");
  const dThresh = Math.abs(theta() - th0);
  assert.ok(dThresh > 0.002 && dThresh < 0.02, `跨門檻轉角 ${dThresh.toFixed(4)} rad，應約 0.008（只套超出 4px 的量）`);
  ptr("pointerup", 1, 105, 100);

  // 捏合基準：第二指落下（距 100px）後拉開到 110px，第一次 move 就應放大約 1.1 倍
  view.view("board"); await until(() => Math.abs(theta() - th0) < 0.001, "回到全板視角");
  const z0 = zooms[zooms.length - 1];
  const nz = zooms.length;
  ptr("pointerdown", 1, 300, 200); ptr("pointerdown", 2, 400, 200); ptr("pointermove", 2, 410, 200); await until(() => zooms.length > nz, "捏合縮放通知");
  const z1 = zooms[zooms.length - 1];
  assert.ok(Math.abs(z1 / z0 - 1.1) < 0.03, `捏合首次 move 放大倍率 ${(z1 / z0).toFixed(3)}，應約 1.1（基準在第二指落下時建立）`);

  // 放開一指後剩餘手指小移 1px：不得用第二指的舊錨點跳轉（舊碼 dx≈-109px → 約 0.87 rad）
  const th1 = theta();
  ptr("pointerup", 2, 410, 200); ptr("pointermove", 1, 301, 200); await until(() => Math.abs(theta() - th1) > 0.001, "放開一指後轉動");
  const dJump = Math.abs(theta() - th1);
  assert.ok(dJump < 0.05, `放開一指後轉角跳動 ${dJump.toFixed(4)} rad，應 <0.05（錨點重設到剩餘手指）`);
  ptr("pointerup", 1, 301, 200);
  view.dispose();
});

const lum = (h) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratioWhite = (h) => 1.05 / (lum(h) + 0.05);

test("D19：3D 匯出白底列印色票對比足夠、長標題斷行不截斷", async () => {
  const { wrapText, simPrintPalette } = await import("../src/render/sim3d-text.mjs");
  assert.equal(typeof simPrintPalette, "function", "匯出列印色票單一來源");
  const base = { board: "#dfe6de", copper: "#c98f63", paste: "#a5a39b", mid: "#d8d5ca", lo: "rgb(61,110,143)", hi: "rgb(200,90,40)", bad: "#c62f25", warn: "#d99400", odd: "#6a4ce2", edge: "#141413", aperture: "#2f6690", select: "#ad4b29", peak: "#5e5d59", none: "#a9b0a7", grid: "#c3cfc4" };
  const P = simPrintPalette(base);
  for (const k of ["copper", "paste", "mid", "bad", "warn", "none"]) {
    assert.ok(ratioWhite(P[k]) >= 3, `列印色 ${k}=${P[k]} 對白底對比 ${ratioWhite(P[k]).toFixed(2)} < 3`);
  }
  for (const k of ["ink", "mute"]) {
    assert.ok(ratioWhite(P[k]) >= 4.5, `匯出文字色 ${k}=${P[k]} 對白底對比 ${ratioWhite(P[k]).toFixed(2)} < 4.5`);
  }
  // 匯出路徑真的用列印色票與固定文字色，不讀畫面 token（白底上不得出現淺色 token）
  const view = src("src/render/sim3d-view.mjs");
  const img = view.slice(view.indexOf("export async function simImage"));
  assert.match(img, /simPrintPalette/, "simImage 用列印色票");
  assert.doesNotMatch(img, /tok\("--ink"|tok\("--mute"/, "simImage 文字色不得讀畫面 token");

  // 長標題：無空白長 token（長批號／板號）也要斷行，每行不超過寬度、文字不遺失
  const g = { measureText: (t) => ({ width: [...t].length * 10 }) };
  const title = "LOT20261228ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 · B3";
  const lines = wrapText(g, title, 200);
  assert.ok(lines.length >= 3, `長標題應斷成多行，實際 ${lines.length} 行`);
  for (const l of lines) assert.ok(g.measureText(l).width <= 200, `標題行溢出：${l}（${g.measureText(l).width}px > 200）`);
  assert.equal(lines.join("").replace(/\s/g, ""), title.replace(/\s/g, ""), "斷行不遺失文字");
});

test("N27：unit 只看傳入 st，不被全域 S.heightUnit 污染", async () => {
  const { S, metricUnit } = await import("../src/domain/state.mjs");
  const prev = S.heightUnit;
  try {
    S.heightUnit = "unknown";
    assert.equal(metricUnit("height", { heightUnit: "um" }), "µm", "st 已知單位時不得被全域 unknown 污染");
    S.heightUnit = "um";
    assert.equal(metricUnit("height", { heightUnit: "unknown" }), "單位未知", "st 未知單位時不得被全域 um 污染");
    assert.equal(metricUnit("volume", { heightUnit: "unknown" }), "%");

    // st-aware 呼叫端：relChartData 的 dimLabels 用 st 的單位
    const { relChartData } = await import("../src/render/advanced-data.mjs");
    const rows = Array.from({ length: 12 }, (_, i) => ({ board: "B" + (i % 3), pad: "P" + i, group: "G", volume: 90 + ((i * 37) % 23), area: 85 + ((i * 53) % 29), height: 100 + ((i * 29) % 31) }));
    const st = { rows, heightUnit: "um", specs: { volume: { lsl: 70, usl: 130, tgt: 100 }, area: { lsl: 70, usl: 130, tgt: 100 }, height: { lsl: 90, usl: 150, tgt: 120 } }, group: "ALL", comp: null };
    S.heightUnit = "unknown"; S.group = "ALL"; S.comp = null;
    const d = relChartData(st, "radar");
    assert.ok(d.dimLabels, "radar 應有 dimLabels");
    assert.match(d.dimLabels[2], /µm/, `高度軸標籤應依 st 顯示 µm，實際 ${d.dimLabels[2]}`);
    assert.doesNotMatch(d.dimLabels[2], /單位未知/, "不得被全域 unknown 污染");
  } finally { S.heightUnit = prev; }

  // detect-features 證據單位走 metricUnit(k, st)，不直接讀 METRICS[k].unit（全域 getter）
  const df = src("src/core/detect-features.mjs");
  assert.doesNotMatch(df, /unit:METRICS\[k\]\?METRICS\[k\]\.unit/, "detect-features 不得直接讀全域 unit getter");
  assert.match(df, /metricUnit\(k,st\)/, "detect-features 用 metricUnit(k, st)");
});
