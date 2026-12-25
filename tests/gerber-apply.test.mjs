// 板面圖檔（Gerber）套用到分析：面積比要等於用圖檔尺寸另外算的值；沒套用、移除後數值與原本完全相同。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";
import { layoutTransform } from "../lib/gerber-pads.mjs";
import { layoutInverse } from "../src/domain/layout-apply.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
/* 三種零件：R＝矩形開孔 0.50×0.60、B＝圓形 Ø0.40、Q＝四個小開孔加一個大開孔（尺寸不一） */
const FOOT = {
  R: [[-0.5, 0, "R"], [0.5, 0, "R"]],
  B: [[-0.4, -0.4, "C"], [0.4, -0.4, "C"], [-0.4, 0.4, "C"], [0.4, 0.4, "C"]],
  Q: [[-1.4, 0, "R"], [1.4, 0, "R"], [0, -1.4, "R"], [0, 1.4, "R"], [0, 0, "T"]],
};
const PARTS = [];
for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) PARTS.push({ ref: "RBQ"[(i + j) % 3] + (PARTS.length + 1), kind: "RBQ"[(i + j) % 3], x: 6 + i * 7.3 + j * 0.4, y: 5 + j * 6.1 });

/** 合成錫膏層；tf 是座標檔 → 圖檔的轉換；x2 時帶位號（TO.C） */
function gerber(tf, { x2 = false } = {}) {
  const n = (v) => String(Math.round(v * 1e6));
  const D = { R: "D10", C: "D11", T: "D12" };
  const L = ["%TF.FileFunction,Paste,Top*%", "%FSLAX46Y46*%", "%MOMM*%", "%ADD10R,0.5X0.6*%", "%ADD11C,0.4*%", "%ADD12R,1.2X1.2*%", "G01*"];
  // 轉 90° 時矩形開孔的長寬對調
  if (tf && tf.o % 2) L[3] = "%ADD10R,0.6X0.5*%";
  for (const p of PARTS) {
    if (x2) L.push(`%TO.C,${p.ref}*%`);
    for (const [dx, dy, a] of FOOT[p.kind]) { const [x, y] = layoutTransform(tf, p.x + dx, p.y + dy); L.push(D[a] + "*", `X${n(x)}Y${n(y)}D03*`); }
  }
  return new TextEncoder().encode(L.concat("M02*").join("\n"));
}
async function run() {
  const L = ["Board,Component,PAD ID,Volume(%),Height(um),Area(%)"];
  for (let b = 1; b <= 6; b++) for (const p of PARTS) FOOT[p.kind].forEach((_, k) => L.push(`B${b},${p.ref},${p.ref}-${k + 1},${(100 + 8 * Math.sin(b * 3 + k * 5 + p.x)).toFixed(2)},120,99`));
  const r = await E.runFromFile("L.csv", new TextEncoder().encode(L.join("\n")), { stencil: 120 });
  const at = new Map(PARTS.map((p) => [p.ref, p]));
  for (const row of r.rows) { const p = at.get(row.comp); row.componentX = p.x; row.componentY = p.y; row.group = p.kind; }
  return r;
}
const items = (u8, name = "board.gtp") => { const p = E.parseGerberFile(name, u8); assert.ok(!p.error, p.error); return [{ name, layer: p.layer, parsed: p.parsed }]; };
const table = (r) => Object.fromEntries(E.stencilView(r).rows.map((x) => [x.g, x]));
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}：${a}，應為 ${b}`);
const ident = (r) => JSON.stringify([E.stencilView(r).rows, E.computeView(r, FULL), E.computeDeepExt(r, FULL, { metric: "volume", bins: 10, alignBoard: null, rel: "specScatter" })]);

test("面積比改用鋼板檔開孔，等於以圖檔尺寸另外計算的值；尺寸不一的零件不套用", async () => {
  const base = await run(), r = E.withGerber(base, items(gerber({ o: 0, tx: 0, ty: 0 })), "file"), t = table(r), T = 0.12;
  assert.equal(t.R.ap.src, "鋼板檔");
  near(t.R.arMin, (0.5 * 0.6) / (2 * (0.5 + 0.6) * T), 1e-3, "矩形面積比");
  near(t.B.arMin, 0.4 / (4 * T), 5e-3, "圓形面積比");
  near(t.B.asp, 0.4 / T, 5e-3, "圓形寬厚比");
  assert.notEqual(t.Q.ap && t.Q.ap.src, "鋼板檔", "大小開孔混用的零件維持原本來源");
  const s = E.layoutSummary(r.layout), of = (k) => PARTS.filter((p) => p.kind === k).length;
  assert.equal(s.apertures, of("R") + of("B"));
  assert.equal(s.mixed.length, of("Q"));
  assert.equal(s.unresolved.length, 0);
  // 換鋼板厚度後仍以圖檔開孔重算
  near(table(E.withStencil(r, 100)).B.arMin, 0.4 / (4 * 0.1), 6e-3, "100 µm 圓形面積比");
});

test("沒套用、移除後：量測列不變，所有數值與原本完全相同", async () => {
  const base = await run(), before = ident(base), rows = JSON.stringify(base.rows);
  const on = E.withGerber(base, items(gerber(null)), "file");
  assert.notEqual(ident(on), before, "套用後面積比相關結果要不同");
  assert.equal(JSON.stringify(base.rows), rows);
  assert.equal(on.rows, base.rows, "量測列原封不動");
  assert.equal(ident(base), before);
  const off = E.withoutGerber(on);
  assert.equal(ident(off), before);
  assert.equal(off.layout, undefined);
});

test("鏡像、旋轉、平移的圖檔：焊墊換回座標檔的位置，誤差小於 0.01 mm", async () => {
  const base = await run();
  for (const tf of [{ o: 0, tx: 0, ty: 0 }, { o: 4, tx: 90, ty: -3 }, { o: 1, tx: 40, ty: 7.25 }, { o: 6, tx: -20, ty: 30 }])
    for (const x2 of [false, true]) {
      const r = E.withGerber(base, items(gerber(tf, { x2 })), "file"), g = E.layoutShapes(r.layout), what = JSON.stringify({ tf, x2 });
      assert.ok(g, what + " 要能換回座標");
      for (const p of PARTS) {
        const got = g.refs[p.ref].map((i) => g.pads[i]).map((s) => (s.c ? [s.c[0], s.c[1]] : [s.q.reduce((a, q) => a + q[0], 0) / s.q.length, s.q.reduce((a, q) => a + q[1], 0) / s.q.length]));
        for (const [dx, dy] of FOOT[p.kind]) assert.ok(got.some(([x, y]) => Math.hypot(x - p.x - dx, y - p.y - dy) < 0.01), `${what} ${p.ref} 少了焊墊 ${dx},${dy}`);
      }
      const q = g.pads[g.refs.R1[0]].q, w = Math.max(...q.map((a) => a[0])) - Math.min(...q.map((a) => a[0]));
      near(w, 0.5, 0.002, what + " 矩形寬度");
    }
});

test("座標換算與反算互為相反（8 種方位）", () => {
  for (let o = 0; o < 8; o++) { const tf = { o, tx: 12.5, ty: -3 }, [a, b] = layoutInverse(tf, ...layoutTransform(tf, 7.1, -2.4)); near(a, 7.1, 1e-9, "x " + o); near(b, -2.4, 1e-9, "y " + o); }
});

test("對不上、缺圖層、重複圖層：說明原因，不套用", async () => {
  const base = await run();
  const junk = new TextEncoder().encode(["%TF.FileFunction,Paste,Top*%", "%FSLAX46Y46*%", "%MOMM*%", "%ADD10C,0.3*%", "D10*", ...Array.from({ length: 80 }, (_, i) => `X${(i * 7919) % 90000000}Y${(i * 104729 * 37) % 60000000}D03*`), "M02*"].join("\n"));
  assert.throws(() => E.withGerber(base, items(junk), "file"), /對不上/);
  const one = items(gerber(null));
  assert.throws(() => E.withGerber(base, [{ ...one[0], layer: "outline" }], "file"), /需要錫膏層或銅箔層/);
  assert.throws(() => E.withGerber(base, [...one, ...one], "file"), /選了兩份/);
});

test("分享連結不帶鋼板檔開孔與圖檔內容", async () => {
  const r = E.withGerber(await run(), items(gerber(null)), "file"), pack = E.sharePackOf(r, null, { metric: "volume", group: "ALL" });
  assert.equal(pack.runs[0].cfg.aperture.file, undefined);
  assert.ok(!JSON.stringify(pack).includes("geom"));
});

test("換座標檔重讀同一個檔案：圖檔開孔不沿用（要重新對應），使用者自己填的開孔保留", async () => {
  const E = await loadEngine();
  const prev = E.sampleRuns()[0], next = E.sampleRuns()[0];
  const kept = E.withPreservedCfg(next, { ...prev, cfg: { ...prev.cfg, aperture: { groups: { G1: { red: -5 } }, file: { "k": { L: 1, W: 1 } } } }, layout: {} }, 120);
  assert.equal(kept.cfg.aperture.file, undefined);
  assert.deepEqual(kept.cfg.aperture.groups.G1, { red: -5 });
  assert.equal(kept.layout, undefined);
});
