// 主數字一致（介面重做第 1 步）：問題頁、總覽、Markdown 報告、列印報告與 AI 的問題數與不良 PPM
// 都取自同一份分析結果（src/app/analysis-result.mts），不再各頁各算。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildAnalysisResult, countLevels, defectPpmOf, headlineOf } from "../src/app/analysis-result.mts";
import { refPage } from "./_ref-page.mjs";

const require = createRequire(import.meta.url);
const { loadCore } = require("./_load.js");
const core = loadCore();

/* ---------- 分析結果層本身 ---------- */
test("分析結果層：主數字＝焦點問題數，統計證據＝發現卡數，等級各自計數", () => {
  const F = [
    { id: 1, lv: "ng", title: "a", sig: { t: "drift" } },
    { id: 2, lv: "warn", title: "b", sig: { t: "align" } },
    { id: 3, lv: "ng", title: "c", sig: { t: "drift" } },
    { id: 4, lv: "info", title: "d", sig: { t: "unit" } },
  ];
  const r = buildAnalysisResult({ findings: F, verdict: null, defectPads: 3, scopedPads: 1000 });
  assert.equal(r.problemCount, core.buildFocusedProblems(F).length);
  assert.equal(r.problemCount, 3, "drift 兩張卡收斂成一個焦點問題");
  assert.deepEqual(r.problemLevels, { ng: 1, warn: 1, info: 1 });
  assert.equal(r.evidenceCount, 4);
  assert.deepEqual(r.evidenceLevels, { ng: 2, warn: 1, info: 1 });
  assert.equal(r.defectPpm, 3000);
  assert.equal(r.headline, "3 個焦點問題：嚴重 1、警示 1、資訊 1，依據 4 項統計證據（其中嚴重 2）");
});

test("分析結果層：沒有發現、分母為 0、只有中文等級的舊資料", () => {
  const r = buildAnalysisResult({ findings: [], verdict: null, defectPads: 0, scopedPads: 0 });
  assert.equal(r.problemCount, 0);
  assert.equal(r.defectPpm, null, "沒有量測筆數時不算 PPM");
  assert.equal(r.headline, "未偵測到統計上顯著的問題");
  assert.equal(defectPpmOf(1, 3), 333333);
  assert.deepEqual(countLevels([{ level: "嚴重" }, { level: "警示" }, { level: "其他" }]), { ng: 1, warn: 1, info: 1 });
  assert.equal(headlineOf({ problemCount: 1, problemLevels: { ng: 0, warn: 1, info: 0 }, evidenceCount: 2, evidenceLevels: { ng: 0, warn: 2, info: 0 } }),
    "1 個焦點問題：嚴重 0、警示 1、資訊 0，依據 2 項統計證據（其中嚴重 0）");
});

/* ---------- 報告與 AI 用同一份主數字 ---------- */
function checkAll(H, label) {
  const S = H.S, res = H.currentAnalysisResult(), F = H.scopedFindings(), ctx = (m) => `${label}：${m}`;
  assert.equal(res.evidenceCount, F.length, ctx("統計證據數＝範圍內發現卡數"));
  assert.equal(res.problemCount, H.buildFocusedProblems(F).length, ctx("焦點問題數＝範圍內發現收斂後的數量"));
  assert.ok(res.problemCount > 0, ctx("範例資料應有問題，否則本測試無鑑別力"));
  const pads = S.rows.filter((r) => H.inScopeS(r)).length;
  assert.equal(res.defectPpm, Math.round((S.A.defRows.length / pads) * 1e6), ctx("不良 PPM 分母＝範圍內焊墊筆數"));
  const md = H.reportMd();
  assert.ok(md.includes(`- 問題：${res.headline}｜不良 PPM：${H.fmtPpm(res.defectPpm)}｜`), ctx("報告摘要用同一句主數字與 PPM"));
  assert.ok(md.includes(`焦點問題摘要（共 ${res.problemCount} 項）`), ctx("報告焦點問題摘要數量"));
  assert.ok(md.includes(`## 二、問題偵測清單（共 ${res.evidenceCount} 項）`), ctx("報告問題偵測清單＝統計證據數"));
  assert.ok(!/嚴重異常：\d+ 項/.test(md), ctx("報告不再用發現卡數當問題數"));
  assert.ok(JSON.stringify(H.aiPayload()).includes(`"不良PPM_全部判定項目":${res.defectPpm}`), ctx("AI 資料的不良 PPM"));
}

test("全部範圍與元件範圍：報告與 AI 的主數字和分析結果層一致", () => {
  const H = refPage().window.SPI_MODULES;
  checkAll(H, "全部範圍");
  const u2 = [...H.scopeParts(H.S.rows).byKey.values()].find((p) => p.label === "U2");
  assert.ok(u2, "範例資料應有元件 U2");
  H.S.comp = u2.key; H.refresh();
  assert.ok(H.issueScope(), "已切到元件範圍");
  checkAll(H, "元件 U2");
});
