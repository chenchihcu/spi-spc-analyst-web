// 金標測試（M-04、TV-21）：固定的小檔案走實際匯入路徑（engine.runFromFile），核對板號推定、座標對應、敘述統計與拒算原因。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as core from "../src/core/core.mjs";
import { parsePlacement } from "../src/domain/measure-file.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";
import { loadEngine } from "./_engine-bundle.mjs";

const E = await loadEngine();
const file = (name) => fs.readFileSync(new URL(`./fixtures/golden/${name}`, import.meta.url));
const place = () => parsePlacement(core.csvTable(file("placement.csv").toString("utf8")), "mm", "TOP");
const load = (name, opt = {}) => E.runFromFile(name, new Uint8Array(file(name)), { stencil: 120, side: "TOP", ...opt });
const text = (csv, opt = {}) => E.runFromFile("a_TOP.csv", new TextEncoder().encode(csv), { stencil: 120, side: "TOP", ...opt });
const state = (run, over = {}) => ({ ...core.S, ...run.cfg, rows: run.rows, metrics: run.metrics, heightUnit: run.heightUnit, specSrc: "sample", group: "ALL", comp: null, metric: "volume", ...over });
const boards = (run) => new Set(run.rows.map((r) => r.board)).size;
const none = (v) => v === null || Number.isNaN(v);

test("[D-10] no_coords: 空間分布顯示不適用，無空間問題卡", async () => {
  const st = state(await load("normal_baseline.csv")), A = core.analyze(st);
  assert.equal(A.N, 10);
  const xv = A.xv.rows.find((x) => x.k === "空間分布");
  assert.ok(xv, "應有空間分布項目");
  assert.equal(xv.st, "na");
  assert.equal(xv.ev, "不適用（缺座標）");
  assert.equal(core.detectIssues(st).filter((i) => i.cat === "空間分布").length, 0, "無座標時不得出現空間相關的問題卡");
});

test("[D-10] partial_spec: area 無規格時顯示無規格，不為 0 或 NaN", async () => {
  const run = await text(["Board,RefDes,Pad,Volume,Height(um),Area,PartType", "B1,R1,1,102,120,100,0603", "B1,R2,1,102,120,100,0603", "B2,R1,1,99,119,101,0603", "B2,R2,1,99,119,101,0603", "B3,R1,1,99,121,99,0603", "B3,R2,1,100,121,99,0603", "B4,R1,1,100,120,100,0603", "B4,R2,1,100,120,100,0603", "B5,R1,1,100,120,100,0603", "B5,R2,1,100,120,100,0603"].join("\n"));
  run.cfg.specs.area = { lsl: null, usl: null, tgt: null };
  const A = core.analyze(state(run, { metric: "area" }));
  assert.equal(A.hasSpec, false);
  assert.equal(A.cap.reason, "無規格");
  assert.ok(none(A.cap.cp) && none(A.cap.cpk));
  // 新版面單項分析的 Cpk 方塊
  const it = E.computeItem(run, { group: "ALL", comp: null }, { metric: "area", chart: "xbars", pad: null });
  const shown = JSON.stringify(it.cap ?? it);
  assert.doesNotMatch(shown, /NaN/, "不得顯示 NaN");
  const Av = core.analyze(state(run));
  assert.equal(Av.hasSpec, true);
  assert.ok(!none(Av.cap.cp), "體積有規格仍照常計算");
});

test("[M-02] sigma_zero_constant: 能力與管制圖拒算並顯示原因", async () => {
  const st = state(await text(["Board,RefDes,Pad,Volume,PartType", "B1,R1,1,100,0402", "B1,R2,1,100,0603", "B2,R1,1,100,0402", "B2,R2,1,100,0603", "B3,R1,1,100,0402", "B3,R2,1,100,0603", "B4,R1,1,100,0402", "B4,R2,1,100,0603", "B5,R1,1,100,0603", "B5,R2,1,100,0603"].join("\n")));
  const A = core.analyze(st);
  assert.equal(A.overallSd, 0, "整體變異應為 0");
  assert.equal(A.cap.reason, "製程變異為零，Cp/Cpk 無法定義");
  assert.ok(A.xs.rejected, "X̄ 圖應拒絕繪製零寬界限");
  assert.equal(A.xs.reason, "製程變異為零");
  assert.ok(A.xs.pts.every((p) => none(p.ucl) && none(p.lcl)), "界限不得為數值");
  assert.equal(core.detectIssues(st).length, 0, "TV-12: 全同值資料問題偵測不得產生誤報");
});

test("[M-02] sample_lt_10: 樣本數不足 10 顯示原因不輸出數值", async () => {
  const A = core.analyze(state(await load("normal_baseline.csv", { place: place() })));
  assert.equal(A.N, 10);
  assert.ok(A.cap.groups.every((g) => g.reason && g.reason.startsWith("樣本數不足（需 ≥10") && none(g.cp) && none(g.cpk)));
  assert.ok(A.cap.reason.includes("樣本數不足"));
  assert.equal(A.xs.rejected, true, "5 板雖達最低板數，但每板×群組只有一筆，沒有可估的組內自由度");
  assert.equal(A.stable, null, "沒有組內自由度時穩定性應為無法判定");
  assert.match(A.xs.reason, /組內變異為零/);
});

test("normal_baseline: 5 板 × 2 焊墊，Volume 敘述統計與座標對應 2 個位號", async () => {
  const run = await load("normal_baseline.csv", { place: place() });
  assert.deepEqual([run.rows.length, boards(run), new Set(run.rows.map((r) => r.pad)).size], [10, 5, 2]);
  assert.deepEqual([run.placeCheck.matched, run.placeCheck.unmatched], [2, 0]);
  const A = core.analyze(state(run));
  assert.ok(Math.abs(A.gMean - 100.1) < 1e-6, `平均應為 100.1，實測 ${A.gMean}`);
  assert.ok(Math.abs(A.overallSd - 1.1005049346) < 1e-6, `整體標準差應為 1.1005049346，實測 ${A.overallSd}`);
  assert.equal(A.xs.subgroupWarning, "子群組少於 20，界限僅供參考");
});

test("[D-42] duplicate_refdes_coords: 同面重複位號拒絕受控登錄且不建立紀錄", async () => {
  const cloud = await createCloudHarness();
  try {
    const res = await cloud.post({ kind: "place", part: "GOLDEN", rev: "V1", side: "TOP", unit: "mm", name: "duplicate_refdes_coords.placement.csv" }, file("duplicate_refdes_coords.placement.csv"));
    assert.equal(res.ok, false);
    assert.match((await res.json()).error, /上傳失敗：重複位號/);
    assert.equal((await (await cloud.fetch("/api/records?kind=place")).json()).records.length, 0, "失敗檔不得佔用受控版次");
  } finally { cloud.close(); }
});

test("[D-42] refdes_suffix_strip_join: 通用位號保留 _N 後綴，不借用座標並標示未對應", async () => {
  const run = await load("refdes_suffix_strip_join.csv", { place: place() });
  assert.equal(run.rows.length, 10);
  assert.ok(run.rows.every((r) => r.comp.endsWith("_1") && r.componentX == null && r.componentY == null), "通用格式不得剝除 _N 來借用座標");
  assert.deepEqual([run.placeCheck.matched, run.placeCheck.unmatched], [0, 2]);
  assert.match(JSON.stringify(run.placeCheck), /R1_1/);
});

test("[D-25] partial_coord_match: 同板同位號同焊墊重測即使封裝不同也拒絕正式匯入", async () => {
  const cloud = await createCloudHarness();
  try {
    const p = await cloud.upload({ kind: "place", part: "GOLDEN", rev: "V1", side: "TOP", unit: "mm", name: "placement.csv" }, file("placement.csv"));
    const res = await cloud.post({ kind: "spi", part: "GOLDEN", rev: "V1", side: "TOP", placeId: p.id, workOrder: "WO", lot: "L", name: "partial_TOP.csv", vendor: "generic", stencil: 120 }, file("partial_coord_match.csv"));
    assert.equal(res.ok, false);
    assert.match((await res.json()).error, /量測點重複/);
    assert.equal((await (await cloud.fetch("/api/records?kind=spi")).json()).records.length, 0, "重複點不得保存正式量測");
  } finally { cloud.close(); }
});

test("[D-43] panel_id_instead_of_board: PanelId 自動對應為板號", async () => {
  const run = await load("panel_id_instead_of_board.csv"), A = core.analyze(state(run));
  assert.deepEqual([boards(run), A.N], [5, 10]);
  assert.ok(Math.abs(A.gMean - 100.1) < 1e-6 && Math.abs(A.overallSd - 1.1005049346) < 1e-6);
});

for (const [name, what] of [["time_only_measurements.csv", "純時間序推定板號"], ["timestamp_alias_measurements.csv", "Timestamp 欄位別名"], ["timestamp_lowercase_measurements.csv", "timestamp 小寫別名"], ["datetime_alias_measurements.csv", "DateTime 欄位別名"]]) {
  test(`[D-43] ${name}: ${what}，並說明板號是推定的`, async () => {
    const run = await load(name);
    assert.deepEqual([boards(run), run.rows.length], [5, 10], "推定板數應為 5");
    assert.ok(Math.abs(core.analyze(state(run)).gMean - 100.1) < 1e-6);
    assert.ok(run.readNotes.some((n) => /推定/.test(n)), run.readNotes.join("\n"));
  });
}
