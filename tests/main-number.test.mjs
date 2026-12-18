// 主數字一致（介面重做第 1 步）：問題頁、總覽、Markdown 報告、列印報告與 AI 的問題數與不良 PPM
// 都取自同一份分析結果（src/app/analysis-result.mts），不再各頁各算。
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { buildAnalysisResult, countLevels, defectPpmOf, headlineOf } from "../src/app/analysis-result.mts";

const require = createRequire(import.meta.url);
const { loadCore, HTML, withIdb } = require("./_load.js");
const core = loadCore();

let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = require("jsdom")); } catch { /* 未安裝 jsdom */ }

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

/* ---------- 各頁一致 ---------- */
async function createPage() {
  const SRC = readFileSync(HTML, "utf8");
  const html = SRC.replace(/<script src=[^>]+><\/script>/g, "");
  const errs = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => errs.push(e.message));
  const dom = new JSDOM(html, {
    runScripts: "dangerously", virtualConsole: vc, url: "https://example.test/",
    beforeParse(w) {
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => ((t[k] = v), true) });
      w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
      Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { let e = this; while (e) { if (e.hidden) return null; e = e.parentElement; } return w.document.body; } });
      w.Element.prototype.scrollIntoView = () => {};
      w.matchMedia = () => ({ matches: false, addEventListener() {} });
      w.ResizeObserver = class { observe() {} };
      w.scrollTo = () => {};
      w.Chart = class { constructor(_c, cfg) { if (!cfg || !cfg.data) throw new Error("圖表設定錯誤"); } destroy() {} static register() {} };
      withIdb(w);
      w.SPI_MODULES = { bootSample: true };
    },
  });
  const w = dom.window;
  const t0 = Date.now();
  while (!(w.SPI_MODULES.S && w.SPI_MODULES.S.A && w.SPI_MODULES.S.F && !w.SPI_MODULES.S.F.pending)) {
    if (Date.now() - t0 > 15000) throw new Error("等待範例資料逾時");
    await new Promise((r) => setTimeout(r, 10));
  }
  return { w, d: w.document, H: w.SPI_MODULES, errs };
}

function checkAllPages({ d, H }, label) {
  const $ = (s) => d.querySelector(s);
  const click = (t) => d.querySelector(`.tab[data-tab=${t}]`).click();
  const S = H.S, res = H.currentAnalysisResult(), F = H.scopedFindings();
  const ctx = (m) => `${label}：${m}`;

  // 結果層與範圍內發現同源
  assert.equal(res.evidenceCount, F.length, ctx("統計證據數＝範圍內發現卡數"));
  assert.equal(res.problemCount, H.buildFocusedProblems(F).length, ctx("焦點問題數＝範圍內發現收斂後的數量"));
  assert.ok(res.problemCount > 0, ctx("範例資料應有問題，否則本測試無鑑別力"));
  const pads = S.rows.filter((r) => H.inScopeS(r)).length;
  assert.equal(res.defectPpm, Math.round((S.A.defRows.length / pads) * 1e6), ctx("不良 PPM 分母＝範圍內焊墊筆數"));

  // 問題頁
  click("issues");
  assert.ok($("#issHead").textContent.endsWith(res.headline), ctx("問題頁標題用同一句主數字"));

  // 總覽：判定說明以主數字開頭，不良 PPM 卡片數字相同
  click("overview");
  assert.ok($("#vText").textContent.startsWith(res.headline + "。"), ctx("總覽判定說明以主數字開頭"));
  const ppmKpi = [...d.querySelectorAll("#kpis .kpi")].find((k) => k.querySelector(".k").textContent === "不良 PPM");
  assert.equal(ppmKpi.querySelector(".v").textContent, H.fmtPpm(res.defectPpm), ctx("總覽不良 PPM"));

  // Markdown 報告
  const md = H.reportMd();
  assert.ok(md.includes(`- 問題：${res.headline}｜不良 PPM：${H.fmtPpm(res.defectPpm)}｜`), ctx("報告摘要用同一句主數字與 PPM"));
  assert.ok(md.includes(`焦點問題摘要（共 ${res.problemCount} 項）`), ctx("報告焦點問題摘要數量"));
  assert.ok(md.includes(`## 二、問題偵測清單（共 ${res.evidenceCount} 項）`), ctx("報告問題偵測清單＝統計證據數"));
  assert.ok(!/嚴重異常：\d+ 項/.test(md), ctx("報告不再用發現卡數當問題數"));

  // 列印報告預覽
  click("report");
  const kpis = [...d.querySelectorAll("#reportPreview #repSec2 .kpi")].map((k) => [k.querySelector(".k").textContent, k.querySelector(".v").textContent]);
  const kv = Object.fromEntries(kpis);
  assert.equal(kv["焦點問題"], `${res.problemCount} 個`, ctx("列印報告焦點問題"));
  assert.equal(kv["統計證據"], `${res.evidenceCount} 項`, ctx("列印報告統計證據"));
  assert.equal(kv["不良 PPM"], H.fmtPpm(res.defectPpm), ctx("列印報告不良 PPM"));
  assert.ok(!("嚴重異常" in kv), ctx("列印報告不再用發現卡數當問題數"));
  const focusHead = d.querySelector("#reportPreview #repSec3 h3");
  assert.equal(focusHead && focusHead.textContent, `焦點問題摘要（共 ${res.problemCount} 項）`, ctx("列印報告焦點問題摘要數量"));

  // AI 資料
  const ai = H.aiPayload();
  const cap = JSON.stringify(ai);
  assert.ok(cap.includes(`"不良PPM_全部判定項目":${res.defectPpm}`), ctx("AI 資料的不良 PPM"));
}

test("全部範圍與元件範圍：問題頁、總覽、報告、列印與 AI 的主數字一致", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const page = await createPage();
  const { H, errs } = page;
  checkAllPages(page, "全部範圍");
  // 元件範圍（窄範圍：範圍內元件＋全板層級）
  const u2 = [...H.scopeParts(H.S.rows).byKey.values()].find((p) => p.label === "U2");
  assert.ok(u2, "範例資料應有元件 U2");
  H.setComp(u2.key);
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(H.issueScope(), "已切到元件範圍");
  checkAllPages(page, "元件 U2");
  assert.deepEqual(errs, [], "頁面沒有錯誤");
});
