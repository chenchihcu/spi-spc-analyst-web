// 健檢 H3：問題偵測快取不能只認量測列。
// 在鋼板設定改刮刀方向、鋼板厚度、開孔或階梯區時，量測列（rows）沿用同一個參照；以前快取只以 rows 為鍵，
// 改完設定後問題卡、PPM 與報告的問題段落仍是舊結果。現在每次改設定後的結果都要與「用新的 rows 參照重算」相同。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

test("改刮刀方向、鋼板厚度、階梯區、開孔後，問題清單與不經快取重算的結果相同", async () => {
  const E = await loadEngine();
  const run = E.sampleRuns()[0];
  const problems = (r) => JSON.stringify(E.computeView(r, FULL).result.problems);
  const fresh = (r) => problems({ ...r, rows: r.rows.slice() }); // 新的 rows 參照，一定重算
  const base = problems(run);
  const g = E.stencilView(run).rows[0].g;
  const edits = {
    刮刀方向: E.withSqDir(run, run.cfg.sqDir === "X" ? "Y" : "X"),
    鋼板厚度: E.withStencil(run, 80),
    階梯區: E.withZoneAdded(E.withStepOn(run, true)),
    開孔: E.withAperture(run, g, "red", 30),
  };
  for (const [name, r] of Object.entries(edits)) {
    assert.equal(r.rows, run.rows, `${name}：量測列沿用同一個參照（才會碰到快取）`);
    assert.equal(problems(r), fresh(r), `${name}：改完設定後的問題清單要與重算相同`);
  }
  // 刮刀方向會改變梯度問題的判讀：這份示範資料改方向後問題清單一定不同（修正前會沿用舊結果而相同）
  assert.notEqual(problems(edits.刮刀方向), base);
  // 改回原設定：再算一次與最初相同
  assert.equal(problems(run), base);
});
