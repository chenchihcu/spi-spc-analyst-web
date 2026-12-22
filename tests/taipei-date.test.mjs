// 量測日期預設值用台北（UTC+8）當天：台北凌晨 0–8 時 UTC 還是昨日，不可預設昨日。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { taipeiToday } from "../src/app/taipei-date.mts";

test("taipeiToday：台北凌晨跨日正確", () => {
  // UTC 2026-12-22 16:30 = 台北 2026-12-23 00:30
  assert.equal(taipeiToday(new Date("2026-12-22T16:30:00Z")), "2026-12-23");
  // UTC 2026-12-22 15:59 = 台北 2026-12-22 23:59
  assert.equal(taipeiToday(new Date("2026-12-22T15:59:00Z")), "2026-12-22");
  // UTC 2026-12-31 20:00 = 台北 2027-01-01 04:00（跨年）
  assert.equal(taipeiToday(new Date("2026-12-31T20:00:00Z")), "2027-01-01");
});

test("上傳量測日期預設走 taipeiToday，不用 UTC 日期", () => {
  const src = readFileSync(new URL("../src/next/records-manage.tsx", import.meta.url), "utf8");
  assert.match(src, /useState\(\(\) => taipeiToday\(\)\)/);
  assert.doesNotMatch(src, /toISOString\(\)\.slice\(0, 10\)/);
});
