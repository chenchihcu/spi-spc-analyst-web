// 測試專用入口：把所有模組的輸出攤平成 window.SPI_MODULES（測試以模組匯入取代原本的 SPI_MODULES），
// 正式頁面（src/main.mjs）不含這些。
import "./_entry-options.mjs";
import "../src/ui/app.mjs";
import * as core from "../src/core/core.mjs";
import { loadSpiKbRules } from "../src/infra/kb-rules.mjs";
import * as dom from "../src/next/dom.mjs";
import * as shell from "../src/next/shell.mjs";
import * as compScope from "../src/next/comp-scope.mjs";
import * as dataImport from "../src/ui/data-import.mjs";
import * as reportExport from "../src/next/report-export.mjs";
import * as ai from "../src/ui/ai.mjs";
import * as bootShare from "../src/next/boot-share.mjs";
import * as recordsDb from "../src/ui/records-db.mjs";
import * as placeProof from "../src/ui/place-proof.mjs";
import * as boot from "../src/ui/boot.mjs";
import * as issues from "../src/render/issues.mjs";
import * as overview from "../src/render/overview.mjs";
import * as controlCharts from "../src/render/control-charts.mjs";
import * as capability from "../src/render/capability.mjs";
import * as paretoCross from "../src/render/pareto-cross.mjs";
import * as advanced from "../src/render/advanced.mjs";
import * as compareLab from "../src/render/compare-lab.mjs";
import * as view3d from "../src/render/view3d.mjs";
import * as problemMap from "../src/render/problem-map.mjs";
import * as print from "../src/render/print.mjs";

const hook = (window.SPI_MODULES && typeof window.SPI_MODULES === "object") ? window.SPI_MODULES : (window.SPI_MODULES = {});
// 以即時繫結的 getter 攤平；同名時後面的模組不覆蓋前面的（模組間名稱本來就不重複）
for (const ns of [core, dom, shell, compScope, dataImport, reportExport, ai, bootShare, recordsDb, placeProof, boot, issues, overview, controlCharts, capability, paretoCross, advanced, compareLab, view3d, problemMap, print]) {
  for (const k of Object.keys(ns)) {
    if (k.startsWith("__set_") || Object.prototype.hasOwnProperty.call(hook, k)) continue;
    Object.defineProperty(hook, k, { configurable: true, enumerable: true, get() { return ns[k]; }, set(v) { Object.defineProperty(hook, k, { value: v, writable: true, configurable: true, enumerable: true }); } });
  }
}
// 原 SPI_MODULES 中不是單純名稱的項目
Object.assign(hook, {
  loadSpiKbRules: (o) => loadSpiKbRules({ fetchFn: (...a) => window.fetch(...a), ...(o || {}) }),
  getSpiKbRules: () => core.SPI_PROCESS_KB_RULES,
  getSpiKbRulesLoadError: () => core.SPI_KB_RULES_LOAD_ERROR,
  getPlace: () => dataImport.PLACE,
  setPlace: (s) => {
    dataImport.__set_PLACE({ recId: s.recId || null, part: s.part || "", rev: s.rev || "", name: s.name, tab: s.tab, side: s.side, unit: s.unit, res: dataImport.parsePlacement(s.tab, s.unit, s.side) });
    dataImport.placeShow();
  },
});
