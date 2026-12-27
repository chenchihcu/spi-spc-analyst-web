// 稽核批次7 B（D6 橋接圓三來源圖例、D7 地形最低柱高與正負標記、D14 非圓非矩形焊墊簡化揭露）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import { MORPH_BRIDGE_GAP_MIN, MORPH_BRIDGE_MARGIN_MIN } from "../src/core/core.mjs";
import { simTerrain, simView } from "../src/render/sim3d-view.mjs";
import { buildTerrain } from "../src/render/sim3d-scene.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const A = { boards: ["B1"], worst: { board: "B1" } };
const SPECS = {
  volume: { lsl: 70, usl: 130, tgt: 100 }, height: { lsl: 60, usl: 100, tgt: 80 },
  hpct: { lsl: 75, usl: 125, tgt: 100 }, area: { lsl: 70, usl: 130, tgt: 100 },
  offx: { lsl: -75, usl: 75, tgt: 0 }, offy: { lsl: -75, usl: 75, tgt: 0 },
};
const stOf = (rows, extra = {}) => ({
  rows, stencil: 80, step: { on: false, zones: [] }, aperture: { groups: {} },
  group: "ALL", comp: null, heightUnit: "um", specs: JSON.parse(JSON.stringify(SPECS)), ...extra,
});
const row = (i, extra = {}) => ({
  board: "B1", group: "G", comp: "C" + i, pad: "C" + i + ".1", x: i * 3, y: 0,
  volume: 100, height: 80, area: 100, offx: 0, offy: 0, w: 0.8, d: 0.5, shape: "rect", ...extra,
});

test("D6 橋接圓三來源 OR（餘裕／間距／BRG 判定，邊界不算）且圖例寫明三來源、常數單一來源", () => {
  const rows = [
    row(0, { bridgemargin: MORPH_BRIDGE_MARGIN_MIN - 0.1, bridgegap: 100 }),
    row(1, { bridgemargin: MORPH_BRIDGE_MARGIN_MIN, bridgegap: MORPH_BRIDGE_GAP_MIN }),
    row(2, { bridgemargin: 100, bridgegap: MORPH_BRIDGE_GAP_MIN - 0.1 }),
    row(3, { bridgemargin: 100, bridgegap: 100, area: 131 }), // BRG：面積 > USL
    row(4, {}), // 無形貌欄位、無 BRG
    row(5, { bridgemargin: 100, bridgegap: 100, area: 130 }), // 面積 = USL，不判 BRG
  ];
  const v = simView(stOf(rows), A, null, "judge");
  assert.equal(v.err, undefined);
  assert.deepEqual(v.bridge, [true, false, true, true, false, false]);
  assert.equal(v.bridgeLegend, `連錫風險（餘裕<${MORPH_BRIDGE_MARGIN_MIN}%或間距<${MORPH_BRIDGE_GAP_MIN}µm或連錫判定）`);
  // 圖例文字由 sim3d-view 以共用常數組出，畫面只引用，不另硬編一份數字
  assert.match(src("src/render/sim3d-view.mjs"), /bridgeLegend\s*=\s*`[^`]*\$\{MORPH_BRIDGE_MARGIN_MIN\}[^`]*\$\{MORPH_BRIDGE_GAP_MIN\}/);
  const tsx = src("src/next/sim3d.tsx");
  assert.match(tsx, /v\.bridgeLegend/);
  assert.doesNotMatch(tsx, /餘裕\s*<\s*25|間距\s*<\s*40/);
  // 匯出 PNG 也畫橋接圓，圖例須一併帶 bridgeLegend，離開網站也判讀得出
  assert.match(src("src/render/sim3d-view.mjs"), /legendLayout\(\[\.\.\.v\.legend[^\]]*v\.bridgeLegend/);
});

test("D7 地形圖例有正負標記（▲／+ 與 ▼／−），且揭露最低柱高為示意、差 0 亦同高", () => {
  const rows = [row(0, { volume: 90 }), row(1, { volume: 100 }), row(2, { volume: 110 })];
  const t = simTerrain(stOf(rows), A, ["B1"], { metric: "volume", base: "target" });
  assert.equal(t.err, undefined);
  const labels = t.legend.map(([, s]) => s);
  assert.ok(labels.some((s) => /▼/.test(s) && /低於/.test(s) && /[−-]/.test(s)), "低於要有 ▼／− 標記：" + labels.join("｜"));
  assert.ok(labels.some((s) => /▲/.test(s) && /高於/.test(s) && /\+/.test(s)), "高於要有 ▲／+ 標記：" + labels.join("｜"));
  assert.match(src("src/next/sim3d.tsx"), /最低柱高為示意，差0亦同高/);
  // 前提驗證：差 0 與小差的柱高同為下限 0.3，大差才更高
  const comps = [0, 10, 20].map((x, i) => ({ comp: "C" + i, group: "G", x, y: 0, pads: 1, items: [i], odd: false, thk: 80 }));
  const map = { comps, sides: [2, 2, 2], box: { x0: -5, x1: 25, y0: -10, y1: 10 } };
  const colors = { board: "#dddddd", copper: "#cc9966", peak: "#555555", odd: "#6a4ce2", bad: "#b3261e", warn: "#8a5a00", select: "#ad4b29", edge: "#141413", aperture: "#2f6690", grid: "#cccccc" };
  const sc = buildTerrain(THREE, map, colors);
  const cols = [0, 1, 5].map((rel) => ({ rel, stats: { volume: { mean: 100 + rel } } }));
  sc.set({ cols, metric: "volume", colors: cols.map(() => "#888888") }, { gain: 1 });
  const bars = sc.pickables[0], M = new THREE.Object3D().matrix.clone(), hs = cols.map((_, i) => { bars.getMatrixAt(i, M); return M.elements[5]; });
  assert.ok(Math.abs(hs[0] - 0.3) < 1e-6 && Math.abs(hs[1] - 0.3) < 1e-6, "差 0 與小差同為最低柱高：" + hs.join(","));
  assert.ok(hs[2] > hs[0], "大差柱更高：" + hs.join(","));
});

test("D14 Gerber 非圓非矩形（o／p／m）以矩形示意要計數並寫入 notes，圓／矩形不計", () => {
  const shapes = ["o", "p", "m", "r", "c", "o"];
  const rows = shapes.map((s, i) => ({
    board: "B1", group: "G", comp: "U" + i, pad: "U" + i + "-1", figure: "",
    volume: 100, height: 80, area: 100, offx: 0, offy: 0,
    // 最後一個已有量測尺寸（不取 Gerber 尺寸），形狀仍是橢圓、畫面仍畫矩形，一樣要揭露
    ...(i === 5 ? { w: 0.8, d: 0.5, shape: "rect" } : { dimAssumed: true }),
  }));
  const pinPad = {}, matched = {};
  rows.forEach((r, i) => { const k = JSON.stringify(["", "comp", r.comp]); pinPad[k] = { 1: i }; matched[k] = [i]; });
  const layout = {
    level: "pad", tf: { o: 0, tx: 0, ty: 0 }, pinPad, matched,
    geom: { pads: shapes.map((s, i) => ({ x: i * 3, y: 0, w: 0.8, h: s === "c" ? 0.8 : 0.5, s })), outline: [], box: [0, 0, 20, 5] },
  };
  const v = simView(stOf(rows), A, null, "judge", layout);
  assert.equal(v.err, undefined);
  assert.equal(v.model.count.shapeSimplified, 4, "o／p／m／o 共 4 個");
  assert.ok(v.notes.includes("4 個非圓非矩形焊墊以矩形示意"), "notes：" + v.notes.join("｜"));
  assert.deepEqual(v.model.items.map((it) => it.padRound), [false, false, false, false, true, false]);
  assert.equal(rows[0].shape, undefined, "不得原地改寫量測列");
});

test("D14 鋼板檔開孔形狀碼非圓非矩形也要計數；與 Gerber 焊墊同顆不重複計；無簡化不揭露", () => {
  const key = (c) => JSON.stringify(["", "comp", c]);
  const rows = [row(0), row(1), row(2), row(3)];
  const file = {
    [key("C0")]: [0.8, 0.5, "o", 0.37, 2.1],
    [key("C1")]: [0.8, 0.5, "r", 0.4, 2.6],
    [key("C2")]: [0.5, 0.5, "c", 0.196, 1.57],
    [key("C3")]: [0.8, 0.5, "p", 0.3, 2.4],
  };
  const v = simView(stOf(rows, { aperture: { groups: {}, file } }), A, null, "judge");
  assert.equal(v.err, undefined);
  assert.equal(v.model.count.shapeSimplified, 2, "o／p 共 2 個");
  assert.ok(v.notes.includes("2 個非圓非矩形焊墊以矩形示意"), "notes：" + v.notes.join("｜"));

  // 同一焊墊 Gerber 形狀與鋼板檔開孔都是橢圓：只計 1 個焊墊
  const both = [{ board: "B1", group: "G", comp: "U0", pad: "U0-1", figure: "", volume: 100, height: 80, area: 100, offx: 0, offy: 0, dimAssumed: true }];
  const layout = {
    level: "pad", tf: { o: 0, tx: 0, ty: 0 },
    pinPad: { [key("U0")]: { 1: 0 } }, matched: { [key("U0")]: [0] },
    geom: { pads: [{ x: 0, y: 0, w: 0.8, h: 0.5, s: "o" }], outline: [], box: [0, 0, 5, 5] },
  };
  const vb = simView(stOf(both, { aperture: { groups: {}, file: { [key("U0")]: [0.8, 0.5, "o", 0.37, 2.1] } } }), A, null, "judge", layout);
  assert.equal(vb.model.count.shapeSimplified, 1);
  assert.ok(vb.notes.includes("1 個非圓非矩形焊墊以矩形示意"));

  const plain = simView(stOf([row(0), row(1, { shape: "round", w: 0.5, d: 0.5 })]), A, null, "judge");
  assert.equal(plain.model.count.shapeSimplified, 0);
  assert.ok(!plain.notes.some((n) => n.includes("非圓非矩形")), "無簡化不得揭露：" + plain.notes.join("｜"));
});
