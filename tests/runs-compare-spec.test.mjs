import test from "node:test";
import assert from "node:assert/strict";
import { compareRuns } from "../src/core/runs-compare.mjs";
import { buildCompare } from "../src/app/compare.mts";

const specs = (lsl = 90, usl = 110, tgt = 100) => ({
  volume: { lsl, usl, tgt }, area: { lsl: 70, usl: 130, tgt: 100 },
  height: { lsl: 90, usl: 150, tgt: 120 }, hpct: { lsl: 75, usl: 125, tgt: 100 },
});
function run(volumeSpec = specs(), opts = {}) {
  const rows = Array.from({ length: 30 }, (_, i) => [75 + i % 5, 94 + i % 7, 104 + i % 9, 119 + i % 7]
    .map((volume, j) => ({ board: i + 1, pad: j, group: "G1", volume, height: 120 + i % 5 }))).flat();
  return { specs: volumeSpec, rows, metrics: ["volume", "height", "hpct"], specSrc: "part",
    specsG: null, heightUnit: "um", stencil: 120, htol: { lo: 75, hi: 125 },
    step: { on: false, zones: [] }, aperture: { groups: {} }, ...opts };
}
const verdict = (a, b, m = "volume") => compareRuns(a, b, m)[0].verdict;

test("相同量測只改規格：保留 Ppk、PPM 和 A/B 規格，不判改善或惡化", () => {
  const a = run(), b = run(specs(70, 130));
  const rows = compareRuns(a, b, "volume");
  for (const x of rows) {
    assert.equal(x.verdict, "不可直接比較");
    assert.deepEqual([x.a.rate * 1e6, x.b.rate * 1e6], [550000, 0]);
    assert.ok(x.b.ppk > x.a.ppk);
    assert.equal(x.pD, null);
    assert.equal(x.sigC, false);
    assert.deepEqual(x.better, []);
    assert.deepEqual(x.worse, []);
  }
  assert.equal(verdict(b, a), "不可直接比較");
  const view = buildCompare(rows, [], [], { nameA: "A", nameB: "B", metric: "volume", tgt: 100 });
  assert.equal(view.verdict, "不可直接比較");
  assert.equal(view.lines[0].ppkTrend, null);
  assert.equal(view.lines[0].ppmTrend, null);
  assert.match(view.specA.join(" "), /90–110/);
  assert.match(view.specB.join(" "), /70–130/);
});


test("同規格仍可得出無顯著差異或真實的改善", () => {
  assert.equal(verdict(run(), run()), "無顯著差異");
  const improved = run();
  for (const r of improved.rows) r.volume = 100 + (r.volume - 100) / 4;
  assert.equal(verdict(run(), improved), "改善");
  assert.equal(verdict(improved, run()), "惡化");
});

test("群組覆寫與所有不良判定項目都要比對；不同目標也不得下結論", () => {
  const a = run(), b = run();
  a.rows.forEach((r, i) => { if (i % 2) r.group = "G2"; });
  b.rows.forEach((r, i) => { if (i % 2) r.group = "G2"; });
  b.specsG = { G2: { ...specs(), height: { lsl: 135, usl: 175, tgt: 155 } } };
  assert.deepEqual(compareRuns(a, b, "volume").map(({ verdict }) => verdict), ["不可直接比較", "無顯著差異", "不可直接比較"]);
  assert.equal(verdict(run(), run(specs(90, 110, 105))), "不可直接比較");
});

test("未提供規格、量測單位不明、群組不同與階梯高度口徑不同不可直接比較", () => {
  assert.equal(verdict(run(), run(specs(), { specSrc: "none" })), "不可直接比較");
  assert.equal(verdict(run(), run({ ...specs(), volume: {} })), "不可直接比較");
  assert.equal(verdict(run(), run(specs(), { heightUnit: "unknown" })), "不可直接比較");
  const named = run();
  named.rows[0].group = "G2";
  assert.equal(verdict(run(), named), "不可直接比較");
  const step = { on: true, zones: [{ mode: "group", group: "G1", t: 100 }] };
  assert.equal(verdict(run(), run(specs(), { step })), "不可直接比較");
  assert.equal(verdict(run(), run(specs(), { stencil: 150 }), "hpct"), "不可直接比較");
});


test("單邊規格與數值相同但來源不同仍能比較；面積下限不是不良判定條件", () => {
  const a = run(specs(null, 110)), b = run(specs(undefined, 110));
  delete b.specs.volume.lsl;
  b.partSpec = { part: "B", ver: 2 };
  a.partSpec = { part: "A", ver: 1 };
  b.specs.area.lsl = 75;
  assert.equal(verdict(a, b), "無顯著差異");
});

test("階梯高度界限範圍相同但套用到不同焊墊，不視為同一基準", () => {
  const step = (x) => ({ on: true, zones: [{ mode: "xy", x0: x, x1: x, y0: 1, y1: 1, t: 100 }] });
  const a = run(specs(), { step: step(1) }), b = run(specs(), { step: step(2) });
  for (const r of [...a.rows, ...b.rows]) Object.assign(r, { x: r.pad + 1, y: 1 });
  assert.equal(verdict(a, b), "不可直接比較");
  b.step = step(1);
  assert.equal(verdict(a, b), "無顯著差異");
});
