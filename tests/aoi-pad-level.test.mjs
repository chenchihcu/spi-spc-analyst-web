// 驗收第 8 項：AOI 檔有焊墊欄時只算那個焊墊；只有元件位號時才把整顆元件的焊墊算不良，並且要讓使用者知道。
// 以前一個焊墊不良，同一元件的焊墊全部算不良：範例 11 個不良變成 210 個。
import test from "node:test";
import assert from "node:assert/strict";
import * as core from "../src/core/core.mjs";
import { loadEngine } from "./_engine-bundle.mjs";

/** 4 片板 × 5 個元件 × 10 個焊墊 */
const rows = [];
for (let b = 1; b <= 4; b++) for (let c = 1; c <= 5; c++) for (let p = 1; p <= 10; p++) rows.push({ board: `B${b}`, comp: `U${c}`, pad: `U${c}-${p}`, group: "G", volume: 80 + p * 4, height: 120, area: 100 });
const st = { rows, specs: core.DEF_SPECS };
const corr = (csv) => core.aoiCorr(st, core.parseAOI(csv), "volume", 10);

test("有焊墊欄：1 個焊墊不良就是 1 個，同元件其他焊墊仍算良品", () => {
  const r = corr("Board,Pad,Component,Result,Defect\nB1,U1-3,U1,NG,空焊\nB1,U1-4,U1,OK,\nB2,U2-10,U2,NG,連錫\n");
  assert.equal(r.nNG, 2);
  assert.equal(r.compOnlyNG, 0);
  assert.equal(r.ngUnmatched, 0);
  assert.equal(r.ngMean, (92 + 120) / 2);
  assert.deepEqual(r.codes, { 空焊: 1, 連錫: 1 });
});

test("焊墊欄只寫編號、另有元件欄：一樣對到單一焊墊", () => {
  assert.equal(corr("Board,Component,Pad,Result\nB1,U1,03,NG\n").nNG, 1);
});

test("只有元件位號：整顆元件的焊墊都算，並回報有幾筆是這樣算的", () => {
  const r = corr("Board,RefDes,Result\nB1,U1,NG\nB2,U2,OK\n");
  assert.equal(r.nNG, 10);
  assert.equal(r.compOnlyNG, 1);
});

test("同一檔混合：有焊墊的列只算焊墊，沒有焊墊的列才算整顆元件", () => {
  const r = corr("Board,Pad,Component,Result\nB1,U1-3,U1,NG\nB2,,U2,NG\n");
  assert.equal(r.nNG, 11);
  assert.equal(r.compOnlyNG, 1);
});

test("不良的焊墊對不上 SPI：不擴大成整顆元件，回報對不上的筆數", () => {
  const r = corr("Board,Pad,Component,Result\nB1,U1-99,U1,NG\nB1,U1-3,U1,NG\nB9,U1-1,U1,NG\n");
  assert.equal(r.nNG, 1);
  assert.equal(r.ngUnmatched, 1, "B9 不在這個回合，由板號對應另外說明");
});

test("內建範例：回焊不良數等於各不良類型合計", async () => {
  const E = await loadEngine(), run = E.sampleRuns()[0], v = E.computeAoi(run, E.aoiSample(run), "volume", 10);
  const sum = Object.values(v.codes).reduce((a, b) => a + b, 0);
  assert.ok(sum > 0);
  assert.equal(v.nNG, sum);
});
