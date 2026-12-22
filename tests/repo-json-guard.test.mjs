// 健檢 AI 冗餘碼（lib 空 catch）：資料庫 JSON 欄位壞掉時回預設值並留下錯誤紀錄，不再靜默變成 {}。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseDbJson } from "../lib/repo.mjs";

test("parseDbJson：正常解析、空值回預設、壞掉回預設並記錄", () => {
  const logs = [];
  const orig = console.error;
  console.error = (m) => logs.push(String(m));
  try {
    assert.deepEqual(parseDbJson('{"ver":3}', {}, "t"), { ver: 3 });
    assert.deepEqual(parseDbJson("", { a: 1 }, "t"), { a: 1 });
    assert.deepEqual(parseDbJson(null, {}, "t"), {});
    assert.equal(logs.length, 0, "正常與空值不記錄");
    assert.deepEqual(parseDbJson("{壞掉", {}, "records X meta"), {});
    assert.deepEqual(parseDbJson("null", {}, "t"), {}, "非物件也回預設");
    assert.equal(logs.length, 1);
    assert.match(logs[0], /records X meta/);
  } finally {
    console.error = orig;
  }
});

test("lib/repo.mjs 沒有空的 catch 區塊", () => {
  const src = fs.readFileSync(new URL("../lib/repo.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /catch\s*(\(\w*\))?\s*\{\s*\}/);
});
