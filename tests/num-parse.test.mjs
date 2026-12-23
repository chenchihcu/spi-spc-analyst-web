/* 健檢階段 1-3：數值解析統一（parseNumInput）邊界測試。
   規則：空值／非數字／部分解析／十六進位／NaN／Infinity 字串一律 null；
   千分位與單一逗號小數接受；匯入整欄模式（commaDecimal）行為不變。 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseNumInput } from "../src/domain/num-parse.mjs";
import { buildRows, csvTable, autoMap } from "../src/core/core.mjs";

test("parseNumInput：正常數字", () => {
  assert.equal(parseNumInput(12.5), 12.5);
  assert.equal(parseNumInput("12.5"), 12.5);
  assert.equal(parseNumInput(" -3 "), -3);
  assert.equal(parseNumInput(".5"), 0.5);
  assert.equal(parseNumInput("1e3"), 1000);
  assert.equal(parseNumInput("98%"), 98);
  assert.equal(parseNumInput("0"), 0);
});

test("parseNumInput：千分位與逗號小數", () => {
  assert.equal(parseNumInput("1,234"), 1234);
  assert.equal(parseNumInput("1,234.5"), 1234.5);
  assert.equal(parseNumInput("1,234,567"), 1234567);
  assert.equal(parseNumInput("1,5"), 1.5);
  assert.equal(parseNumInput("0,125"), 0.125);
  assert.equal(parseNumInput("-2,75"), -2.75);
});

test("parseNumInput：非法值一律 null，不部分解析", () => {
  for (const v of ["", "  ", "abc", "12abc", "abc12", "NaN", "Infinity", "-Infinity", "0x10", "1.2.3", "1,2,3", "--5", "1 000", null, undefined, true, {}, []]) {
    assert.equal(parseNumInput(v), null, JSON.stringify(v));
  }
  assert.equal(parseNumInput(NaN), null);
  assert.equal(parseNumInput(Infinity), null);
  assert.equal(parseNumInput(-Infinity), null);
});

test("parseNumInput：匯入整欄逗號模式（commaDecimal）", () => {
  assert.equal(parseNumInput("0,125", { commaDecimal: true }), 0.125);
  assert.equal(parseNumInput("1,234", { commaDecimal: true }), 1.234);
  assert.equal(parseNumInput("1,234", { commaDecimal: false }), 1234);
  assert.equal(parseNumInput("1,5", { commaDecimal: false }), null);
});

test("buildRows：十六進位與混合字元列為未解析，不進統計", () => {
  const csv = "Board,Pad,Volume\nB1,U1-1,100\nB1,U1-2,0x10\nB1,U1-3,12abc\nB1,U1-4,Infinity\n";
  const tab = csvTable(csv);
  const { rows } = buildRows(tab, autoMap(tab.head), {}, 5);
  const vols = rows.map((r) => r.volume);
  assert.deepEqual(vols.filter((v) => v != null), [100]);
});
