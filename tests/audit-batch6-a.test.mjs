// 稽核批次6 前4項回歸（B9 空間抽樣揭露、B11 平方和佔比、B13 ACF 缺板/G 圖刪失、B12 預測橢圓）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { calcAcfPacf, calcGChart, calcOffsetEllipse, calcVarianceComponents } from "../lib/spi-stats-ext.mjs";
import { buildSpatialPoints } from "../src/core/spatial.mjs";
import { calcMoranAndLISA } from "../src/core/process-signs.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("B9 buildSpatialPoints >500 點揭露 sampled/sampledN/totalN，n 與抽樣後一致", () => {
  const rows = Array.from({ length: 1200 }, (_, i) => ({
    pad: "P" + i, comp: "U" + i, group: "0402", volume: 100 + (i % 7),
    x: i % 40, y: Math.floor(i / 40),
  }));
  const sp = buildSpatialPoints(rows, "volume");
  assert.equal(sp.totalN, 1200);
  assert.equal(sp.sampled, true);
  assert.equal(sp.sampledN, sp.pts.length);
  assert.ok(sp.sampledN <= 500 && sp.sampledN < sp.totalN);
  // Moran 直接吃 >500 點時同樣揭露，n 為實際計算點數
  const pts = rows.map((r, i) => ({ pad: r.pad, x: r.x, y: r.y, val: (i % 9) - 4 }));
  const sa = calcMoranAndLISA(pts, 6);
  assert.equal(sa.valid, true);
  assert.equal(sa.totalN, 1200);
  assert.equal(sa.sampled, true);
  assert.equal(sa.sampledN, sa.n);
  assert.ok(sa.n <= 500);
  // 未抽樣時 sampled=false、sampledN=totalN
  const small = buildSpatialPoints(rows.slice(0, 30), "volume");
  assert.equal(small.sampled, false);
  assert.equal(small.sampledN, 30);
  assert.equal(small.totalN, 30);
  // UI 卡片與問題卡揭露抽樣
  assert.match(src("src/next/deep.tsx"), /抽樣 \$\{l\.sampledN\} \/ 共 \$\{l\.totalN\} 點/);
  assert.match(src("src/next/engine-calc.mjs"), /sampledN: sa\.sampledN/);
  assert.match(src("src/core/analyze.mjs"), /spatialAutocorr\.totalN\s*=\s*totalN/);
  assert.match(src("src/core/detect-features.mjs"), /抽樣 \$\{spVol\.sampledN\} \/ 共 \$\{spVol\.totalN\} 點/);
});

test("B11 變異分解改名平方和佔比並註明非變異成分（數值不變）", () => {
  const rows = [];
  for (let b = 0; b < 4; b++) for (let i = 0; i < 10; i++)
    rows.push({ board: "B" + b, group: i < 2 ? "大群" : "小群", volume: 100 + (i < 2 ? 20 : 0) + b + (i % 3) });
  const vc = calcVarianceComponents(rows, "volume");
  assert.equal(vc.insufficient, false);
  assert.match(vc.basis, /平方和佔比/);
  assert.match(vc.basis, /非變異成分/);
  assert.ok(Math.abs(vc.layers.reduce((s, l) => s + l.pct, 0) - 100) < 1e-9);
  for (const p of ["src/next/relations-page.tsx", "src/render/problem-map.mjs", "src/render/advanced.mjs", "src/ui/ai.mjs"]) {
    assert.match(src(p), /平方和佔比/, p);
    assert.doesNotMatch(src(p), /變異來源分解|變異數分解|變異佔比|變異來源佔比|占總變異/, p);
  }
  assert.match(src("src/next/relations-page.tsx"), /非變異成分/);
});

test("B13 ACF 保留缺板位置：lag 以板序距離計並揭露缺板數", () => {
  const withGap = [5, 5, 5, 5, NaN, -5, -5, -5, -5, 5, 5, 5];
  const compressed = withGap.filter(Number.isFinite);
  const a = calcAcfPacf(withGap, 3);
  const c = calcAcfPacf(compressed, 3);
  assert.equal(a.insufficient, false);
  assert.equal(a.missingN, 1);
  assert.equal(a.totalN, 12);
  assert.equal(a.n, 11);
  assert.equal(a.pairCounts[0], 9); // 11 個相鄰位置扣掉跨缺板的 2 對
  assert.ok(a.acf[0] > c.acf[0] + 0.05, `保留位置 lag1=${a.acf[0]} 應高於壓縮版 ${c.acf[0]}`);
  // 無缺板時與原算法一致、missingN=0
  const full = calcAcfPacf(compressed, 3);
  assert.equal(full.missingN, 0);
  assert.equal(full.totalN, 11);
  assert.deepEqual(full.pairCounts, [10, 9, 8]);
  // UI 與問題卡揭露缺板
  assert.match(src("src/next/control-chart.tsx"), /missingN/);
  assert.match(src("src/core/detect-features.mjs"), /缺板/);
});

test("B13 G 圖 pHat 以全量校正（含首尾刪失）並揭露刪失間隔", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    board: "B" + (Math.floor(i / 100) + 1),
    bad: i === 200 || i === 201 || i === 202 || i === 800,
  }));
  const boards = Array.from({ length: 10 }, (_, i) => "B" + (i + 1));
  const gc = calcGChart(rows, (r) => (r.bad ? ["INS"] : []), boards);
  assert.equal(gc.insufficient, false);
  assert.equal(gc.censoredHead, 200);
  assert.equal(gc.censoredTail, 199);
  assert.equal(gc.pHat, 4 / 1000);
  assert.ok(gc.pHat < 1 / (gc.gMean + 1), "校正後 pHat 應低於只用完整間隔的估計");
  assert.match(gc.censorNote, /刪失/);
  // 消費端揭露
  assert.match(src("src/core/detect-features.mjs"), /censoredHead/);
  assert.match(src("src/ui/ai.mjs"), /刪失/);
});

test("B12 橢圓改名 95% 預測橢圓三處一致，奇異時揭露共線原因", () => {
  for (const p of ["src/next/deep.tsx", "src/render/advanced.mjs", "src/render/problem-map.mjs", "lib/spi-stats-ext.mjs"]) {
    assert.match(src(p), /95% 預測橢圓/, p);
    assert.doesNotMatch(src(p), /信賴橢圓/, p);
  }
  assert.match(src("src/next/deep.tsx"), /約涵蓋 95% 焊墊/);
  assert.match(src("src/next/deep.tsx"), /偏移共線，橢圓無法繪製/);
  const collin = Array.from({ length: 20 }, (_, i) => ({ offx: i - 10, offy: i - 10 }));
  const res = calcOffsetEllipse(collin, {});
  assert.equal(res.overall.singular, true);
  assert.deepEqual(res.overall.ellipse, []);
  assert.match(res.overall.singularReason, /共線/);
  const ok = calcOffsetEllipse(
    Array.from({ length: 40 }, (_, i) => ({ offx: Math.sin(i) * 10, offy: Math.cos(i * 1.7) * 8 })), {});
  assert.equal(ok.overall.singular, false);
  assert.ok(ok.overall.ellipse.length > 0);
  assert.equal(ok.overall.singularReason, null);
});
