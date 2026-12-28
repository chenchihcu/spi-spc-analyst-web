// 稽核批次10-B（A11/D10/D11）：
// A11 大量資料點全 DOM 渲染/無節流：點雲圖與板面位置圖要有量化上限＋降採樣揭露，不得默默丟資料。
// D10 缺陷表無虛擬化、逐列 tabIndex：不良焊墊表要視窗化渲染，Tab 停駐點隨顯示列數有界，並揭露顯示/總數。
// D11 3D 無降採樣提示：3D 實例要有上限，降採樣須揭露原始/顯示數量（畫面 notes 與匯出圖同源）。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { CHART_POINT_CAP, DEFECT_PAGE, SIM3D_CAP, downsampleNote, sampleIndices, windowShown } from "../src/app/downsample.mts";
import { simNotes } from "../src/app/sim3d.mts";
import { buildScene, buildTerrain } from "../src/render/sim3d-scene.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const vendorDir = new URL("../vendor/", import.meta.url);
const [file] = fs.readdirSync(vendorDir).filter((f) => /^three-.*\.js$/.test(f));
const ctx = vm.createContext({ console });
vm.runInContext(fs.readFileSync(new URL(file, vendorDir), "utf8"), ctx);
const THREE = ctx.THREE;
const COLORS = { board: "#dddddd", copper: "#cc9966", peak: "#555555", odd: "#6a4ce2", bad: "#b3261e", warn: "#8a5a00", select: "#ad4b29", edge: "#141413", aperture: "#2f6690", grid: "#cccccc" };

test("A11 sampleIndices：上限內全留、超限等距抽到恰上限、優先點（不良/標記）全留且決定性", () => {
  assert.deepEqual(sampleIndices(5, 2000), [0, 1, 2, 3, 4]);
  assert.deepEqual(sampleIndices(0, 2000), []);
  const a = sampleIndices(50000, CHART_POINT_CAP);
  assert.equal(a.length, CHART_POINT_CAP);
  assert.equal(new Set(a).size, CHART_POINT_CAP, "不得重複");
  assert.deepEqual(a, [...a].sort((x, y) => x - y), "維持原順序");
  assert.deepEqual(a, sampleIndices(50000, CHART_POINT_CAP), "同輸入同輸出（決定性）");
  assert.ok(a[0] < 25 && a[a.length - 1] > 49975, "等距覆蓋頭尾，不只取前段");
  // 優先點全留，即使不在等距格點上；總數仍恰上限
  const pri = [1, 12345, 49999];
  const b = sampleIndices(50000, CHART_POINT_CAP, pri);
  assert.equal(b.length, CHART_POINT_CAP);
  for (const i of pri) assert.ok(b.includes(i), `優先點 ${i} 必須保留`);
  // 優先點本身超上限：全留（正確性優先於上限），不默默丟不良點
  const many = Array.from({ length: 3000 }, (_, i) => i * 3);
  assert.deepEqual(sampleIndices(50000, 2000, many), many);
  // 無效優先索引忽略
  assert.equal(sampleIndices(50000, 10, [-1, 50000, NaN, 7]).length, 10);
  assert.ok(sampleIndices(50000, 10, [7]).includes(7));
});

test("A11/D11 downsampleNote：揭露原始/顯示數量與統計仍用全部；未降採樣回空字串", () => {
  assert.equal(downsampleNote(100, 100, "點"), "");
  assert.equal(downsampleNote(100, 120, "點"), "");
  const n = downsampleNote(50000, 2000, "點");
  assert.match(n, /原始 50,000 點/);
  assert.match(n, /顯示 2,000 點/);
  assert.match(n, /降採樣/);
  assert.match(n, /統計與判定仍用全部/);
});

test("A11 點雲圖與板面位置圖接上限＋揭露（Scatter/Parallel/Vectors/BoardMap）", () => {
  const ch = src("src/next/charts.tsx");
  assert.match(ch, /sampleIndices/, "charts 用共用降採樣");
  assert.match(ch, /CHART_POINT_CAP/, "量化門檻常數");
  assert.match(ch, /data-points-total/, "揭露原始點數（DOM 可查）");
  assert.match(ch, /downsampleNote/, "畫面揭露降採樣");
  const dp = src("src/next/detail-page.tsx");
  assert.match(dp, /sampleIndices/, "BoardMap 降採樣");
  assert.match(dp, /BOARD_MAP_CAP/, "BoardMap 量化門檻");
  assert.match(dp, /data-points-total/, "BoardMap 揭露原始點數");
  // 大量點時逐點 tabIndex 有界：只有不良/選取點進 Tab 序（或點數少時全部）
  assert.match(dp, /tabIndex:.*\? 0 : undefined|tabIndex=\{[^}]*\? 0 : undefined\}/, "BoardMap tabIndex 有界");
});

test("D10 缺陷表視窗化：只渲染顯示列、顯示更多、揭露顯示/總數", () => {
  assert.equal(DEFECT_PAGE, 100);
  assert.equal(windowShown(250, 100), 200);
  assert.equal(windowShown(250, 200), 250, "不超過總數");
  assert.equal(windowShown(0, 100), 0);
  const sp = src("src/next/sim3d-part.tsx");
  assert.match(sp, /DEFECT_PAGE/, "視窗大小常數");
  assert.match(sp, /v\.defects\.slice\(0,/, "只渲染視窗內列（Tab 停駐有界）");
  assert.match(sp, /顯示更多/, "可逐步展開，不默默截斷");
  assert.match(sp, /data-total/, "揭露總列數");
  assert.doesNotMatch(sp, /\{v\.defects\.map\(/, "不得全列渲染");
});

const bigModel = (n) => ({
  items: Array.from({ length: n }, (_, i) => ({ kind: "pad", key: "P" + i, comp: "C" + i, group: "G", x: (i % 200) * 2, y: Math.floor(i / 200) * 2, rot: 0, L: 0.8, W: 0.5, round: false, apArea: 0.4, padL: 0.8, padW: 0.5, padRound: false, thk: 120, pos: "measured", size: "file", odd: null })),
  comps: Array.from({ length: n }, (_, i) => ({ comp: "C" + i, group: "G", x: (i % 200) * 2, y: Math.floor(i / 200) * 2, pads: 1, items: [i], odd: false, steady: true, thk: 120 })),
  compOf: Array.from({ length: n }, (_, i) => i),
  box: { x0: 0, x1: 400, y0: 0, y1: Math.ceil(n / 200) * 2 },
  count: { pads: n, measured: n, gerber: 0, gerberPart: 0, chip: 0, grid: 0, blocks: 0, blockPads: 0, noPos: 0, sizeAssumed: 0, sizeChip: 0, odd: 0, oddComps: 0, shapeSimplified: 0 },
  has: { offset: false, peak: false, bridge: false },
});

test("D11 3D 實例上限＋揭露：超限降採樣、sample 報原始/顯示、simNotes 揭露", () => {
  const n = SIM3D_CAP + 5000;
  const m = bigModel(n);
  const sc = buildScene(THREE, m, COLORS);
  const pasteN = sc.pickables.reduce((s, im) => s + im.count, 0);
  assert.ok(pasteN <= SIM3D_CAP, `錫膏實例 ${pasteN} 應 ≤ ${SIM3D_CAP}`);
  assert.deepEqual(sc.sample, { total: n, shown: pasteN });
  const notes = simNotes(m, 0);
  assert.ok(notes.some((t) => /降採樣/.test(t) && t.includes(n.toLocaleString("zh-Hant")) && t.includes(pasteN.toLocaleString("zh-Hant"))), `notes 揭露原始/顯示：${notes.join("；")}`);
  // 上限內不降採樣、不揭露
  const small = bigModel(100);
  const sc2 = buildScene(THREE, small, COLORS);
  assert.deepEqual(sc2.sample, { total: 100, shown: 100 });
  assert.ok(!simNotes(small, 0).some((t) => /降採樣/.test(t)));
  // 地形柱同上限
  const terr = buildTerrain(THREE, { comps: m.comps, sides: m.comps.map(() => 1), box: m.box }, COLORS);
  assert.ok(terr.pickables[0].count <= SIM3D_CAP, `地形柱 ${terr.pickables[0].count} 應 ≤ ${SIM3D_CAP}`);
  assert.equal(terr.sample.total, n);
  assert.equal(terr.sample.shown, terr.pickables[0].count);
  // 地形揭露進 notes（sim3d-view）
  assert.match(src("src/render/sim3d-view.mjs"), /降採樣/, "地形降採樣揭露");
});
