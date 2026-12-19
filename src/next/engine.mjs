/* 新版面預覽的資料接口（暫時的轉接層）。
   統計一律交給統計核心，問題數與不良 PPM 直接取現行版同一個 currentAnalysisResult()，
   所以新舊畫面的主數字一定相同。現行版的共用狀態 S 只在這裡設定；畫面元件不直接碰 S。
   之後的階段把範圍判定搬進應用層後，這個檔案會拿掉。 */
import { DEF_SPECS, S, analyze, detectIssues, parseCSV, sampleData } from "../core/core.mjs";
import { currentAnalysisResult } from "../render/issues.mjs";
import { buildOverview } from "../app/overview.mts";
import { buildItem } from "../app/item.mts";
import { buildDetail } from "../app/detail.mts";
import { buildRelations } from "../app/relations.mts";

const clone = (o) => JSON.parse(JSON.stringify(o));
const BASE_METRICS = ["volume", "height", "area", "offx", "offy"];
let nextId = 1;

function makeRun(name, rows, metrics, cfg, sample) {
  return { id: nextId++, name, rows, metrics, cfg: { specs: clone(DEF_SPECS), stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5, ...cfg }, sample };
}

/** 內建範例：與現行版「載入範例資料」相同的兩個回合 */
export function sampleRuns() {
  return [
    makeRun("試產 1 · 鋼板 V1", sampleData(), BASE_METRICS, {}, true),
    makeRun("試產 2 · V2 BGA 加大＋奈米塗層", sampleData({ variant: "B" }), BASE_METRICS, { aperture: { groups: { "U2 BGA": { red: -8 } } }, wipe: 3 }, true),
  ];
}

/** 讀入 SPI 量測 CSV；規格先用示範規格（預覽版尚未接料號規格） */
export function runFromCsv(name, text) {
  const b = parseCSV(text);
  if (!b || !b.rows || !b.rows.length) throw new Error("檔案裡沒有讀到量測資料");
  return makeRun(name, b.rows, b.metrics && b.metrics.length ? b.metrics : BASE_METRICS, {}, false);
}

export function runFacts(run) {
  const boards = new Set(), groups = new Set(), comps = new Set();
  for (const r of run.rows) { boards.add(r.board); groups.add(r.group); if (r.comp) comps.add(r.comp); }
  return { boards: [...boards], groups: [...groups].sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true })), comps: comps.size, pads: run.rows.length };
}

const DETECT = new WeakMap();

/** 依回合與範圍設定現行版的共用狀態 S，回傳範圍內的量測列與板序 */
function setScope(run, scope, extra) {
  const allBoards = runFacts(run).boards;
  const from = Math.max(1, scope.from || 1), to = Math.min(allBoards.length, scope.to || allBoards.length);
  const keep = new Set(allBoards.slice(from - 1, to));
  let rows = run.rows;
  if (keep.size !== allBoards.length) {
    const key = `${from}-${to}`;
    const cache = run._slices || (run._slices = new Map());
    rows = cache.get(key) || run.rows.filter((r) => keep.has(r.board));
    cache.set(key, rows);
  }
  Object.assign(S, clone(run.cfg), { rows, metrics: run.metrics, metric: "volume", chart: "xbars", heightUnit: "um", group: scope.group || "ALL", comp: scope.comp || null, board: null, pad: null, specSrc: "sample", partSpec: null, specsG: null, pendingVerify: false, source: run.name }, extra);
  return { rows, from, to, total: allBoards.length };
}

/** 依回合與範圍算出第 1 層要的全部數字。scope：{ group, comp, from, to }（板序為 1 起算、含頭尾） */
export function computeView(run, scope) {
  const { rows, from, to, total } = setScope(run, scope, {});
  S.A = analyze(S);
  let F = DETECT.get(rows);
  if (!F) { F = detectIssues(S); F.rowsRef = rows; DETECT.set(rows, F); }
  S.F = F;
  const result = currentAnalysisResult();
  const overview = buildOverview(S);
  return { result, overview, boardRange: [from, to], boardsTotal: total };
}

/** 第 2 層：單一量測項目在範圍內的管制圖、判異、能力、分佈與群組比較。pick：{ metric, chart, pad } */
export function computeItem(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric, chart: pick.chart, pad: pick.pad || null });
  return buildItem(analyze(S), S, pick.chart);
}

/** 第 3 層：板面位置圖、逐板統計、單一焊墊與原始資料。pick：{ metric, board, pad } */
export function computeDetail(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  return buildDetail(analyze(S), S, pick.board || null, pick.pad || null);
}

/** 第 4 層：相關矩陣、變異來源分解、分層比較、多變異圖與交叉驗證。pick：{ metric } */
export function computeRelations(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  return buildRelations(analyze(S), S);
}

/** 範圍內可選的元件（位號），依元件群組篩選 */
export function compsOf(run, group) {
  const set = new Map();
  for (const r of run.rows) if (r.comp && (!group || group === "ALL" || r.group === group)) set.set(r.comp, r.group);
  return [...set.keys()].sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true }));
}
