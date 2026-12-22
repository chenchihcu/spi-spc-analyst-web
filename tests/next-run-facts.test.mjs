// 健檢 M15（與 M10 的 runFacts 部分）：回合的板、群組、元件數只由量測列決定，以 rows 參照記住，
// 畫面重繪與切換範圍不再每次重掃全部量測列；量測列換了（新 rows）就重算。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

test("runFacts：同一份量測列只算一次、結果凍結；新量測列重算", async () => {
  const E = await loadEngine();
  const run = E.sampleRuns()[0];
  const a = E.runFacts(run);
  assert.equal(E.runFacts({ ...run, name: "改名後" }), a, "同一份 rows 回傳同一個結果");
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.boards) && Object.isFrozen(a.groups), "結果凍結，呼叫端改不到共用的值");
  const fewer = { ...run, rows: run.rows.filter((r) => r.board !== a.boards[0]) };
  const b = E.runFacts(fewer);
  assert.notEqual(b, a);
  assert.equal(b.boards.length, a.boards.length - 1, "新的量測列重算");
  // 計時：第二次起是 O(1)，與列數無關
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) E.runFacts(run);
  assert.ok(performance.now() - t0 < 50, "2000 次呼叫在 50 ms 內（不再每次掃 2900 列）");
});
