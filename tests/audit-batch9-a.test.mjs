// 稽核批次9-A 回歸（N19 XLSX 工作表選擇說明、N21 G 圖叢發計數、N22 無效 p 值不得回傳 1）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { browserStubs, refPage } from "./_ref-page.mjs";
import { _extTwoTailTP, calcApertureOrientation, calcBoardProfileXY, calcGChart } from "../lib/spi-stats-ext.mjs";

test("N19 XLSX：說明須寫依可辨識欄位選表，不得宣稱讀的是第一個有資料的工作表", async () => {
  // fixture：第一個工作表是說明文字，第二個「SPI資料」才是被選中的資料頁
  const dom = refPage({ sample: false, stubs: (w) => { browserStubs(w); Object.assign(w, { Response, DecompressionStream, TextDecoder }); } });
  const buf = new Uint8Array(fs.readFileSync(new URL("./fixtures/spi-sample.xlsx", import.meta.url))).buffer;
  const { note } = await dom.window.SPI_MODULES.xlsxTable(buf);
  assert.match(note, /SPI資料/, "說明要寫實際選中的工作表名：" + note);
  assert.match(note, /共 2 個工作表/);
  assert.doesNotMatch(note, /第一個/, "選表依可辨識欄位數計分，不是取第一個有資料者：" + note);
  assert.match(note, /可辨識欄位/, "說明要寫選表依據：" + note);
});

test("N21 G 圖：burstCount 計叢發段數（次），burstIndices 為各段起始點", () => {
  const boards = Array.from({ length: 20 }, (_, i) => "B" + (i + 1));
  const mk = (badIdx) => Array.from({ length: 2000 }, (_, i) => ({ board: "B" + (Math.floor(i / 100) + 1), bad: badIdx.includes(i) }));
  const cls = (r) => (r.bad ? ["INS"] : []);
  // 一段 4 連續不良（3 個 g=0）＋一段 3 連續不良（2 個 g=0）＝ 2 次叢發，不是 3 或 5
  const two = calcGChart(mk([200, 201, 202, 203, 500, 501, 502, 900]), cls, boards);
  assert.equal(two.lcl, 0);
  assert.equal(two.burstCount, 2, "叢發段數應為 2，實得 " + two.burstCount);
  assert.equal(two.burstIndices.length, 2);
  for (const i of two.burstIndices) assert.equal(two.pts[i].burst, true, "burstIndices 要指向 burst 點");
  // 單一段拉長仍是 1 次
  const one = calcGChart(mk([200, 201, 202, 203, 204, 900]), cls, boards);
  assert.equal(one.burstCount, 1, "單一段叢發應為 1 次，實得 " + one.burstCount);
  assert.deepEqual(one.burstIndices, [0]);
  assert.equal(one.pts.filter((p) => p.burst).length, 4, "段內每個間隔點仍標 burst");
});

test("N22 無效 p 值回 NaN（無法判定），不得回 1 冒充不顯著", () => {
  assert.ok(Number.isNaN(_extTwoTailTP(NaN, 5)), "t=NaN 應為 NaN");
  assert.ok(Number.isNaN(_extTwoTailTP(2, 0)), "df=0 應為 NaN");
  assert.ok(Number.isNaN(_extTwoTailTP(Infinity, 5)), "t=Infinity 應為 NaN");
  assert.ok(Number.isNaN(_extTwoTailTP(2, NaN)), "df=NaN 應為 NaN");
  assert.equal(_extTwoTailTP(0, 5), 1, "t=0 是有效輸入，p=1 保留");
});

test("N22 開孔方向：兩組零變異比照 B15——均值不同 p 為 0（不被 p=1 掩蓋），均值相同 p 為 1", () => {
  const rows = [];
  for (let i = 0; i < 4; i++) rows.push({ volume: 100, apL: 2, apW: 1 }); // 長邊 X
  for (let i = 0; i < 4; i++) rows.push({ volume: 100, apL: 1, apW: 2 }); // 長邊 Y
  const same = calcApertureOrientation(rows, "volume", "X", { stencilUm: 120 });
  assert.equal(same.insufficient, false);
  assert.equal(same.p, 1, "零變異同均值依 B15 慣例 p=1，實得 " + same.p);
  const diffRows = rows.map((r, i) => (i < 4 ? r : { ...r, volume: 110 }));
  const diff = calcApertureOrientation(diffRows, "volume", "X", { stencilUm: 120 });
  assert.equal(diff.p, 0, "零變異且均值不同是完全分離，p 應為 0，實得 " + diff.p);
});

test("N22 板面梯度：完美線性（殘差零）且斜率非零 p 為 0，常數依 B15 p 為 1", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: (i % 3) * 10, volume: 100 + i }));
  const prof = calcBoardProfileXY(rows, "volume", { bins: 4 });
  assert.equal(prof.insufficient, false);
  assert.equal(prof.xAxis.p, 0, "完美線性斜率非零 p 應為 0，實得 " + prof.xAxis.p);
  const flat = calcBoardProfileXY(rows.map((r) => ({ ...r, volume: 100 })), "volume", { bins: 4 });
  assert.equal(flat.xAxis.p, 1, "常數零斜率依 B15 慣例 p=1，實得 " + flat.xAxis.p);
});
