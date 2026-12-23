// 健檢 Low：只有 1 筆（或 0 筆）量測時 sd() 回 0，舊版把它當成「製程變異為零」；那其實是資料不足，
// 不能讓使用者以為製程完全沒有變異。≥2 筆且全部相同時仍是「製程變異為零」。
import test from "node:test";
import assert from "node:assert/strict";
import { loadCore, baseState } from "./_load.js";

const core = loadCore();
const row = (board, v) => ({ board, pad: "P1", group: "C1", comp: "U1", volume: v, height: 120, area: 100, offx: 0, offy: 0, hpct: 100 });

test("健檢 Low：只有 1 筆量測時不判成「製程變異為零」", () => {
  const A = core.analyze(baseState(core, { rows: [row("B01", 100)], metric: "volume", chart: "xbars" }));
  assert.doesNotMatch(A.chartReason || "", /變異為零/);
  assert.doesNotMatch(A.cap?.reason || "", /變異為零/);
  assert.match(A.cap?.reason || "", /樣本數不足/);
});

test("健檢 Low：2 筆以上且全部相同時仍判成「製程變異為零」", () => {
  const rows = ["B01", "B02", "B03", "B04", "B05"].map((b) => row(b, 100));
  const A = core.analyze(baseState(core, { rows, metric: "volume", chart: "xbars" }));
  assert.match(A.chartReason || "", /製程變異為零/);
  assert.match(A.cap?.reason || "", /製程變異為零/);
});
