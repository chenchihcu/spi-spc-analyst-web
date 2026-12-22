// ESLint 找到的真錯誤：runsFromShare 用了沒有匯入的 METRICS，開啟帶量測項目的分享連結會拋 ReferenceError。
import test from "node:test";
import assert from "node:assert/strict";
import { loadEngine } from "./_engine-bundle.mjs";

test("分享連結內容可還原成回合（量測項目只留新版支援的五項）", async () => {
  const { runsFromShare } = await loadEngine();
  const rows = [{ board: "B01", pad: "P1", group: "C1", comp: "U1", volume: 100, height: 120, area: 100, offx: 0, offy: 0 }];
  const runs = runsFromShare({ runs: [{ name: "甲", rows, metrics: ["volume", "hpct", "area", "bogus"], cfg: {} }] });
  assert.equal(runs.length, 1);
  assert.equal(runs[0].name, "分享 · 甲");
  assert.deepEqual(runs[0].metrics, ["volume", "area"]);
});
