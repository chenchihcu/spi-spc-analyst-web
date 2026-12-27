import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkPrBody, checkRepo, PR_REQUIRED } from "../tools/verify-gate.mjs";

test("verify-gate: repo 閘門文件、模板與入口齊全", () => {
  const r = checkRepo();
  assert.deepEqual(r.problems, []);
  assert.equal(r.ok, true);
});

test("verify-gate: PR 模板本身通過欄位檢查（欄位待填除外）", () => {
  const tpl = readFileSync(new URL("../.github/pull_request_template.md", import.meta.url), "utf8");
  assert.deepEqual(checkPrBody(tpl).missing, []);
});

test("verify-gate: 缺節或欄位留空判定 BLOCKED", () => {
  const body = PR_REQUIRED.join("\n") + "\n- 執行者／工具：\n- Base／Head：main a → head b\n- 環境：Linux\n- 核准：無\n";
  const r = checkPrBody(body);
  assert.equal(r.ok, false);
  assert.deepEqual(r.empty, ["執行者／工具："]);
  assert.equal(checkPrBody("只有結論").ok, false);
  assert.ok(checkPrBody("只有結論").missing.length > 0);
});
