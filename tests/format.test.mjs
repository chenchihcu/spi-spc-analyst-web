// 健檢 AI 冗餘碼：數字、p 值與錯誤訊息的格式集中在 src/app/format.mts，各頁共用同一份
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { errText, fmt, fmtInt, fmtP, fmtPEq, fmtPv } from "../src/app/format.mts";
import { PAGE_FILES } from "./_sources.mjs";

test("format：數字、整數、p 值三種寫法與錯誤訊息", () => {
  assert.equal(fmt(1234.5), "1,234.50");
  assert.equal(fmt(1.25, 1), "1.3");
  assert.equal(fmt(NaN), "—");
  assert.equal(fmt(null), "—");
  assert.equal(fmtInt(12345.6), "12,346");
  assert.equal(fmtInt(Infinity), "—");
  assert.equal(fmtP(0.0004), "< 0.001");
  assert.equal(fmtP(0.0123), "0.012");
  assert.equal(fmtP(NaN), "—");
  assert.equal(fmtPEq(0.0123), "＝0.012");
  assert.equal(fmtPEq(0.0001), "< 0.001");
  assert.equal(fmtPv(0.0123), "p = 0.012");
  assert.equal(fmtPv(null), "");
  assert.equal(errText(new Error("壞了")), "壞了");
  assert.equal(errText("字串"), "字串");
});

test("新版介面不再各自定義格式函式與錯誤訊息轉換", () => {
  for (const f of [...PAGE_FILES, "charts.tsx", "deep.tsx", "improve.tsx", "sim3d.tsx", "records.tsx", "admin-users.tsx", "records-manage.tsx", "stencil.tsx", "cloud.mts"]) {
    const src = readFileSync(new URL(`../src/next/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /^const (fmt|fmtInt|fmtP|fmtPv|fmtPpm|pv|errText) = /m, `${f} 不再自訂格式函式`);
    assert.doesNotMatch(src, /instanceof Error \? \w+\.message : String\(/, `${f} 改用 errText`);
  }
});
