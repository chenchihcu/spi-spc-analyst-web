// 驗收第 4 項：本機橫排檔（高度是 %）填了鋼板厚度後，高度 µm 的示範規格要用同一個厚度換算；
// 以前固定用 120 µm 的 90–150，填 90 µm 時高度 µm 超規 % 與高度 % 對不上，不良 PPM 約多一倍。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const E = await loadEngine();
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

/** 橫排：20 個焊墊 × 10 片板，高度 % 分佈在 60–140 */
function wideCsv() {
  const nb = 10, head = ["Component ID", "PAD ID"], lines = [];
  for (let b = 1; b <= nb; b++) head.push(`Height(%)${b}`, `Volume(%)${b}`, `Area(%)${b}`, `Result${b}`);
  lines.push(head.join(","));
  for (let i = 0; i < 20; i++) {
    const c = [`R${1 + (i >> 1)}_1`, String(1 + (i % 2))];
    for (let b = 1; b <= nb; b++) c.push((100 + 40 * Math.sin(i * 7 + b * 3)).toFixed(1), (101 + Math.cos(i + b)).toFixed(1), "99.0", "PASS");
    lines.push(c.join(","));
  }
  return new TextEncoder().encode(lines.join("\n") + "\n");
}
const metric = (v, k) => v.overview.metrics.find((m) => m.key === k);

for (const thk of [80, 90, 120, 150]) test(`本機橫排檔、鋼板 ${thk} µm：高度 µm 規格由同一個厚度換算，兩種高度的超規 % 相同`, async () => {
  const run = await E.runFromFile("W_TOP.csv", wideCsv(), { stencil: thk });
  assert.deepEqual(run.cfg.specs.height, { lsl: thk * 0.75, usl: thk * 1.25, tgt: thk });
  const v = E.computeView(run, FULL), h = metric(v, "height"), p = metric(v, "hpct");
  assert.ok(p.outPct > 5, "資料要有高度超規才有意義");
  assert.equal(h.outPct, p.outPct);
});

test("載入時填 90 µm，與載入後在「鋼板設定」改成 90 µm，結果相同", async () => {
  const a = await E.runFromFile("W_TOP.csv", wideCsv(), { stencil: 90 });
  const b = E.withStencil(await E.runFromFile("W_TOP.csv", wideCsv(), { stencil: 120 }), 90);
  assert.deepEqual(a.cfg.specs, b.cfg.specs);
  const va = E.computeView(a, FULL).result, vb = E.computeView(b, FULL).result;
  assert.equal(va.defectPads, vb.defectPads);
  assert.equal(va.defectPpm, vb.defectPpm);
});
