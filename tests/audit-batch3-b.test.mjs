// 稽核批次3 B2/B5 回歸：
// B2 面積 LSL 統一採「分類加 LOWA 碼」（能力維持雙邊，不放寬已公布的面積規格下限）。
// B5 非常態 ppk 非有限或 LSL≥USL 一律 valid:false＋reason，不得 valid:true 帶 NaN。
import test from "node:test";
import assert from "node:assert/strict";
import { analyze, classify, diagRowClass, DEFECTS, S } from "../src/core/core.mjs";
import { calcNonNormalCapability, fitIsoPercentile } from "../src/core/nonnormal.mjs";

const SPECS = {
  volume: { lsl: 70, usl: 130, tgt: 100 },
  height: { lsl: 90, usl: 150, tgt: 120 },
  hpct: { lsl: 75, usl: 125, tgt: 100 },
  area: { lsl: 70, usl: 130, tgt: 100 },
  offx: { lsl: -75, usl: 75, tgt: 0 },
  offy: { lsl: -75, usl: 75, tgt: 0 },
};
const row = (extra = {}) => ({ board: "B1", comp: "U1", pad: "P1", group: "G", volume: 100, height: 120, area: 100, offx: 0, offy: 0, ...extra });

test("B2 面積 < LSL 分類報 LOWA（DEFECTS 有說明），> USL 仍 BRG，界內/界上不報", () => {
  assert.deepEqual(classify(row({ area: 50 }), SPECS, null), ["LOWA"]);
  assert.match(DEFECTS.LOWA, /面積.*< LSL/);
  assert.deepEqual(classify(row({ area: 140 }), SPECS, null), ["BRG"]);
  assert.deepEqual(classify(row({ area: 70 }), SPECS, null), [], "等於 LSL 不算超規（與能力 ppm 的 < LSL 一致）");
  assert.deepEqual(classify(row({ area: 130 }), SPECS, null), [], "等於 USL 不算超規");
  assert.deepEqual(classify(row({ area: 100 }), SPECS, null), []);
});

test("B2 面積單邊規格：只有 USL 時低面積不誤報，只有 LSL 時低面積要報", () => {
  const uslOnly = { ...SPECS, area: { lsl: null, usl: 130, tgt: null } };
  assert.deepEqual(classify(row({ area: 30 }), uslOnly, null), []);
  const lslOnly = { ...SPECS, area: { lsl: 70, usl: null, tgt: null } };
  assert.deepEqual(classify(row({ area: 30 }), lslOnly, null), ["LOWA"]);
  assert.deepEqual(classify(row({ area: 300 }), lslOnly, null), []);
});

test("B2 diagRowClass 與 classify 一致：面積只有 LSL 也算可判定且報 LOWA", () => {
  const st = { specs: { ...SPECS, area: { lsl: 70, usl: null, tgt: null } }, specsG: null, specSrc: "sample", heightUnit: "unknown", step: { on: false }, stencil: 120 };
  const r = diagRowClass(row({ volume: null, height: 200, area: 50, offx: null, offy: null }), st);
  assert.equal(r.eligible, true, "只有面積 LSL 規格時該列可判定");
  assert.deepEqual(r.codes, ["LOWA"]);
});

test("B2 analyze 面積能力 ppmObs 與不良分類一致（面積 < LSL 兩邊都算不良）", () => {
  const rows = Array.from({ length: 20 }, (_, i) => row({
    board: `B${1 + Math.floor(i / 4)}`, pad: `P${(i % 4) + 1}`,
    area: i === 0 ? 50 : 98 + (i % 4),
  }));
  const st = { ...S, rows, specs: SPECS, specsG: null, specSrc: "sample", metric: "area", group: "ALL", comp: null, heightUnit: "um", stencil: 120, step: { on: false, zones: [] }, htol: { lo: 75, hi: 125 } };
  const A = analyze(st);
  assert.equal(A.cap.ppmObs, 1 / 20 * 1e6, "能力實測 ppm 計入面積 < LSL");
  assert.equal(A.pareto.LOWA, 1, "柏拉圖計入 LOWA");
  assert.equal(A.defRows.length, 1);
  assert.deepEqual(A.defRows[0].codes, ["LOWA"]);
});

test("B5 ISO 百分位數法：全同值（ppk=NaN）不得 valid:true", () => {
  const r = fitIsoPercentile(Array(50).fill(100), 70, 130);
  assert.equal(r.valid, false);
  assert.match(r.reason, /變異|百分位|Ppk/);
});

test("B5 ISO 百分位數法：中位數貼齊一側百分位（單側 d=0）不得 valid:true", () => {
  // 多數同值使 x50=x99.865，dUpper=0 → ppu=NaN
  const vals = [...Array(49).fill(100), 80];
  const r = fitIsoPercentile(vals, 70, 130);
  assert.equal(r.valid, false);
  assert.ok(r.reason);
});

test("B5 LSL≥USL 入口擋下（iso/auto/boxcox/johnson 與 fitIsoPercentile 直呼）", () => {
  const vals = Array.from({ length: 100 }, (_, i) => 80 + i * 0.4);
  for (const [lsl, usl] of [[130, 70], [100, 100]]) {
    for (const mode of ["iso", "auto", "boxcox", "johnson"]) {
      const r = calcNonNormalCapability(vals, lsl, usl, mode);
      assert.equal(r.valid, false, `${mode} LSL=${lsl} USL=${usl}`);
      assert.match(r.reason, /USL ≤ LSL|LSL.*USL/);
    }
    const iso = fitIsoPercentile(vals, lsl, usl);
    assert.equal(iso.valid, false);
    assert.match(iso.reason, /USL ≤ LSL|LSL.*USL/);
  }
});

test("B5 全同值經 calcNonNormalCapability 各模式皆 invalid＋reason", () => {
  const flat = Array(50).fill(100);
  for (const mode of ["iso", "auto", "boxcox", "johnson"]) {
    const r = calcNonNormalCapability(flat, 70, 130, mode);
    assert.equal(r.valid, false, mode);
    assert.ok(r.reason, mode);
  }
});

test("B5 無規格界限不得 valid:true 帶 NaN ppk", () => {
  for (const mode of ["iso", "auto"]) {
    const r = calcNonNormalCapability(Array.from({ length: 50 }, (_, i) => 90 + i), null, null, mode);
    assert.equal(r.valid, false, mode);
    assert.match(r.reason, /規格/);
  }
});

test("B5 正常資料與單邊規格仍 valid 且 ppk 有限（不誤擋）", () => {
  const vals = Array.from({ length: 200 }, (_, i) => 100 + 12 * Math.sin(i * 2.399963));
  for (const mode of ["iso", "auto", "boxcox", "johnson"]) {
    const r = calcNonNormalCapability(vals, 70, 130, mode);
    assert.equal(r.valid, true, `${mode}: ${r.reason || ""}`);
    assert.ok(Number.isFinite(r.ppk), mode);
  }
  const one = calcNonNormalCapability(vals, 70, null, "iso");
  assert.equal(one.valid, true);
  assert.ok(Number.isFinite(one.ppk));
  const iso = fitIsoPercentile(vals, 70, 130);
  assert.equal(iso.valid, true);
  assert.ok(Number.isFinite(iso.ppk) && Number.isFinite(iso.pp));
});
