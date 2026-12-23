// 健檢 M9：共用狀態 S 在畫面 render 期間被改寫。同步計算（computeView 等）改為借用後還原，
// 只有非同步匯出與 3D 檢視會保留 S；所以 3D／匯出設定好的狀態不會被之後的畫面重算換掉。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: null, to: null };

test("健檢 M9：同步計算不留下共用狀態的改動；3D 設定的狀態保留", async () => {
  const E = await loadEngine();
  const [runA, runB] = E.sampleRuns();
  E.rebuild3d(runA, FULL, { metric: "height" });
  assert.deepEqual(E.__sharedStateForTest(), { source: runA.name, metric: "height" });
  E.computeView(runB, FULL);
  E.computeItem(runB, FULL, { metric: "area", chart: "xbars" });
  E.computeDetail(runB, FULL, { metric: "volume", board: null });
  assert.deepEqual(E.__sharedStateForTest(), { source: runA.name, metric: "height" }, "畫面重算後，3D／匯出用的狀態不變");
});
