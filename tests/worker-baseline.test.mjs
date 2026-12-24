// 健檢階段 2-1：Worker 基準正確性快照（小樣本）。2-2 分析移 Worker 後，同一輸入的輸出 hash 必須不變。
// 大形狀快照（4.7 萬筆）只在 tests/fixtures/worker-baseline.json 以 node tools/worker-baseline.mjs --check 手動比對，不拖慢 CI。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { digestOf } from "../tools/worker-baseline.mjs";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");

test("worker baseline：內建範例分析輸出 hash 與快照一致", () => {
  const fixture = JSON.parse(readFileSync(new URL("./fixtures/worker-baseline.json", import.meta.url), "utf8"));
  const c = loadCore();
  const cur = digestOf(c, baseState(c, { rows: c.sampleData() }));
  assert.deepEqual(cur, fixture.samples["builtin-sample"]);
});
