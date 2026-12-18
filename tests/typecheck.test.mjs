// TypeScript 型別檢查：src 內的 .mts（分析結果層與統計核心的型別說明）有型別錯誤時，npm test 直接失敗。
// AI 或人寫錯欄位名稱、傳錯型別，會在這裡被擋下，不必等到畫面出錯。
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TSC = path.join(ROOT, "node_modules", "typescript", "bin", "tsc");

test("型別檢查：tsc 無錯誤", () => {
  assert.ok(existsSync(TSC), "找不到 TypeScript，請先執行 npm ci");
  const r = spawnSync(process.execPath, [TSC, "-p", "tsconfig.json"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, "型別檢查失敗：\n" + r.stdout + r.stderr);
});
