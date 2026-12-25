// 測試入口：把共用模組的匯出攤平成 window.SPI_MODULES，供 jsdom 測試直接呼叫（正式程式沒有測試掛鉤）。
import * as core from "../src/core/core.mjs";
import { loadSpiKbRules } from "../src/infra/kb-rules.mjs";
import { DEF_ZONES } from "../src/domain/stencil-view.mjs";
import * as measureFile from "../src/domain/measure-file.mjs";
import * as dom from "../src/next/dom.mjs";
import * as shell from "../src/next/shell.mjs";
import * as dataImport from "../src/ui/data-import.mjs";
import * as reportExport from "../src/next/report-export.mjs";
import * as ai from "../src/ui/ai.mjs";
import * as bootShare from "../src/next/boot-share.mjs";
import * as recordsDb from "../src/ui/records-db.mjs";
import * as issues from "../src/render/issues.mjs";
import * as overview from "../src/render/overview.mjs";
import * as capability from "../src/render/capability.mjs";
import * as paretoCross from "../src/render/pareto-cross.mjs";
import * as advanced from "../src/render/advanced.mjs";
import * as advancedData from "../src/render/advanced-data.mjs";
import * as compareLab from "../src/render/compare-lab.mjs";
import * as exportData from "../src/render/export-data.mjs";
import * as view3d from "../src/render/view3d.mjs";
import * as problemMap from "../src/render/problem-map.mjs";
import * as print from "../src/render/print.mjs";

const hook = (window.SPI_MODULES && typeof window.SPI_MODULES === "object") ? window.SPI_MODULES : (window.SPI_MODULES = {});
// 以即時繫結的 getter 攤平；同名時後面的模組不覆蓋前面的
for (const ns of [core, measureFile, dom, shell, dataImport, reportExport, ai, bootShare, recordsDb, issues, overview, capability, paretoCross, advanced, advancedData, compareLab, exportData, view3d, problemMap, print]) {
  for (const k of Object.keys(ns)) {
    if (Object.prototype.hasOwnProperty.call(hook, k)) continue;
    Object.defineProperty(hook, k, { configurable: true, enumerable: true, get() { return ns[k]; }, set(v) { Object.defineProperty(hook, k, { value: v, writable: true, configurable: true, enumerable: true }); } });
  }
}
Object.assign(hook, {
  loadSpiKbRules: (o) => loadSpiKbRules({ fetchFn: (...a) => window.fetch(...a), ...(o || {}) }),
  getSpiKbRules: () => core.SPI_PROCESS_KB_RULES,
  getSpiKbRulesLoadError: () => core.SPI_KB_RULES_LOAD_ERROR,
});

/* ---------- 對照用狀態：把範例資料放進共用狀態 S，直接用統計核心算出參考值 ---------- */
const S = core.S, clone = (o) => JSON.parse(JSON.stringify(o));
const METRICS5 = ["volume", "height", "area", "offx", "offy"];
/** 依目前 S 的設定重算主分析與問題偵測 */
function refresh() {
  S.A = core.analyze(S);
  core.updatePadCoverageState();
  S.F = core.detectIssues(S);
  S.F.rowsRef = S.rows;
  S.pad = S.A.imr.pad;
  if (!S.board || !S.A.boards.includes(S.board)) S.board = S.A.worst ? S.A.worst.board : S.A.boards[0];
}
function useRun(id) {
  const n = S.runs.find((r) => r.id === id);
  Object.assign(S, clone(n.cfg), { runId: id, rows: n.rows, metrics: n.metrics, heightUnit: "um", source: n.name, group: "ALL", comp: null, board: null, pad: null, metric: "volume" });
  refresh();
}
/** 內建範例的兩個回合（設定與新版面 sampleRuns() 相同），目前回合為試產 1 */
function loadSampleState() {
  const cfg = () => ({ specs: clone(core.DEF_SPECS), specSrc: "sample", partSpec: null, specsG: null, sqDir: "Y", stencil: 120, htol: { lo: 75, hi: 125 }, step: DEF_ZONES(), aperture: { groups: {} }, wipe: 5 });
  const run = (id, name, rows, over) => ({ id, name, rows, metrics: METRICS5, sample: true, info: { heightUnit: "um" }, aoi: null, cfg: { ...cfg(), ...over } });
  S.runs = [run(1, "試產 1 · 鋼板 V1", core.sampleData(), {}), run(2, "試產 2 · V2 BGA 加大＋奈米塗層", core.sampleData({ variant: "B" }), { aperture: { groups: { "U2 BGA": { red: -8 } } }, wipe: 3 })];
  S.cmpA = 1; S.cmpB = 2;
  useRun(1);
}
Object.assign(hook, { refresh, useRun, loadSampleState });
if (hook.bootSample === true) loadSampleState();
