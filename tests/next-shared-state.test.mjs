// 健檢 M9：共用狀態 S 在畫面 render 期間被改寫。同步計算（computeView、sim3dView 等）改為借用後還原，
// 只有非同步匯出會保留 S；所以匯出設定好的狀態不會被之後的畫面重算換掉。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: null, to: null };

test("健檢 M9：同步計算（含 3D 模擬）不留下共用狀態的改動", async () => {
  const E = await loadEngine();
  const [runA, runB] = E.sampleRuns();
  const before = E.__sharedStateForTest();
  const v = E.sim3dView(runA, FULL, { metric: "height", board: null, color: "height" });
  assert.equal(v.err, undefined);
  assert.ok(v.model.items.length > 0);
  E.computeView(runB, FULL);
  E.computeItem(runB, FULL, { metric: "area", chart: "xbars" });
  E.computeDetail(runB, FULL, { metric: "volume", board: null });
  E.sim3dView(runB, FULL, { metric: "volume", board: v.board, color: "judge" });
  assert.deepEqual(E.__sharedStateForTest(), before, "畫面重算後，共用狀態不變");
});
