// 座標檔 × 量測紀錄自動比對的燈號文字（使用者 2026-12-22 要求：對得上綠燈、對不上紅燈，加簡短說明）。
import test from "node:test";
import assert from "node:assert/strict";
import { placeCheckOf, placeLight } from "../src/app/place-match.mts";

test("沒套用座標檔：不顯示燈號", () => {
  assert.equal(placeCheckOf(null, "TOP"), null);
  assert.equal(placeLight(null), null);
});

test("全部位號對得上：綠燈", () => {
  const l = placeLight(placeCheckOf({ matched: 12, unmatched: 0, missing: [], other: [] }, "TOP"));
  assert.deepEqual(l, { ok: true, text: "座標檔已對應（12 個位號）", detail: "TOP 面 12 個位號都在座標檔找得到" });
});

test("部分對不上：紅燈，說明幾個對不上；另一面有的提示面別", () => {
  const l = placeLight(placeCheckOf({ matched: 10, unmatched: 2, missing: ["R9", "U7"], other: ["U7"] }, "TOP"));
  assert.equal(l.ok, false);
  assert.equal(l.text, "2／12 個位號對不上座標檔");
  assert.equal(l.detail, "找不到：R9、U7；其中 1 個在座標檔另一面，可能面別選錯");
});

test("完全對不上、面別未定：紅燈", () => {
  assert.equal(placeLight(placeCheckOf({ matched: 0, unmatched: 3, missing: ["A", "B", "C"], other: [] }, "BOT")).text, "座標檔對不上");
  assert.equal(placeLight(placeCheckOf({ matched: 0, unmatched: 3, missing: ["A", "B", "C"], other: [] }, "")).text, "面別未定，無法對應座標檔");
});

test("超過 10 個對不上時說明只列前 10 個，比對結果最多留 50 個位號", () => {
  const missing = Array.from({ length: 80 }, (_, i) => "R" + i);
  const pc = placeCheckOf({ matched: 1, unmatched: 80, missing, other: [] }, "TOP");
  assert.equal(pc.missing.length, 50);
  assert.match(placeLight(pc).detail, /R9…等 80 個$/);
});
