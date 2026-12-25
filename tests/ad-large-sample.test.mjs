// 驗收第 3 項：Anderson-Darling 的 p 值近似式含二次項，A²* 約 153 後 p 反轉上升，超過約 306 時 p = 1，
// 明顯偏離常態的大量資料反而顯示「未拒絕常態」。
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core/core.mjs";

/** 雙峰資料：一半在 90、一半在 110 附近（固定種子） */
function bimodal(n, gap = 20) {
  const r = core.rng(20261225);
  return Array.from({ length: n }, (_, i) => 100 + (i % 2 ? gap / 2 : -gap / 2) + core.gauss(r));
}

test("AD：樣本越大、偏離越明顯，p 值不得反轉上升", () => {
  let lastA = 0, lastP = 1;
  for (const n of [40, 200, 1000, 3000, 8000, 20000, 60000]) {
    const { A, p } = core.andersonDarling(bimodal(n));
    assert.ok(A > lastA, `n=${n} A²*=${A}`);
    assert.ok(p <= lastP && p < 0.001 && p > 0, `n=${n} A²*=${A} p=${p}`);
    lastA = A; lastP = p;
  }
  assert.ok(lastA > 306, "必須涵蓋原本會反轉的範圍");
});

test("AD：5% 判定與臨界值 0.752 一致（含大樣本常態資料）", () => {
  const r = core.rng(7);
  for (const n of [30, 500, 20000, 100000]) {
    const v = Array.from({ length: n }, () => 100 + 5 * core.gauss(r)), { A, p } = core.andersonDarling(v);
    assert.equal(p < 0.05, A > 0.752, `n=${n} A²*=${A} p=${p}`);
    assert.ok(p >= 0.05, `常態資料 n=${n} 不應被拒絕（此種子），p=${p}`);
  }
});

test("AD：畫面結論與交叉驗證都判為偏離常態", () => {
  const v = bimodal(20000);
  const rows = v.map((volume, i) => ({ board: `B${1 + Math.floor(i / 1000)}`, pad: `P${i % 1000}`, comp: `C${i % 1000}`, group: "G", volume, height: 120, area: 100 }));
  const S = { ...core.S, rows, metric: "volume", group: "ALL", comp: null, chart: "xbars", specs: { volume: { lsl: 50, tgt: 100, usl: 150 } }, specSrc: "custom" };
  const A = core.analyze(S);
  assert.ok(A.ad.A > 306);
  assert.equal(core.adVerdict(A.ad), "偏離常態");
  assert.equal(A.xv.rows.find((x) => x.k === "常態性").st, "ng");
});
