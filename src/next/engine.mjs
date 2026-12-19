/* 新版面預覽的資料接口（暫時的轉接層）。
   統計一律交給統計核心，問題數與不良 PPM 直接取現行版同一個 currentAnalysisResult()，
   所以新舊畫面的主數字一定相同。現行版的共用狀態 S 只在這裡設定；畫面元件不直接碰 S。
   之後的階段把範圍判定搬進應用層後，這個檔案會拿掉。 */
import { DEF_SPECS, S, analyze, autoMap, buildRows, calcAcfPacf, compareRuns, hotellingT2, csvTable, detectIssues, guessOpts, isWide, parseCSV, partSpecBodyCheck, partSpecToState, sampleData } from "../core/core.mjs";
import { decodeBytes, detectSide, parsePlacement, unpivotWide, xlsxTable } from "../domain/measure-file.mjs";
import { currentAnalysisResult } from "../render/issues.mjs";
import { getT2BoardsData } from "../render/advanced.mjs";
import { buildOverview } from "../app/overview.mts";
import { buildItem } from "../app/item.mts";
import { buildDetail } from "../app/detail.mts";
import { buildRelations } from "../app/relations.mts";
import { buildCompare } from "../app/compare.mts";
import { specTgtFallback } from "../domain/scope.mjs";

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

const thkOk = (t) => Number.isFinite(t) && t >= 30 && t <= 300;
const isXlsx = (name) => /\.xlsx$/i.test(name || "");
const bufOf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length);

/** 原始檔位元組 → 表格（.xlsx 或文字檔），與現行版開啟資料庫紀錄相同 */
export async function tableOf(name, bytes) {
  return isXlsx(name) ? (await xlsxTable(bufOf(bytes))).tab : csvTable(decodeBytes(bytes));
}

/** 受控座標檔紀錄 → 座標解析結果；缺單位或面別時不能用（與現行版 usePlaceRec 相同） */
export async function placeFromRecord(rec, bytes) {
  const unit = rec.unit, side = rec.side;
  if (!unit || !side) throw new Error("歷史座標缺少已驗證的單位或面別");
  return parsePlacement(await tableOf(rec.name, bytes), unit, side);
}

/** 料號規格紀錄 → 規格物件（檔案格式與料號都要對） */
export function specFromRecord(rec, bytes) {
  const sc = partSpecBodyCheck(bytes, { part: rec.part });
  if (sc.error) throw new Error(sc.error);
  return sc.spec;
}

/**
 * 雲端量測紀錄 → 分析回合。換算順序與現行版「從資料庫開啟並套用」相同：
 * 加工廠橫排（振順豐 mm、立榮 %）依當時的座標檔與鋼板厚度轉直排，再自動對應欄位、建立量測列；
 * 有料號預設規格時套用料號規格，沒有時規格未定。
 * opt：{ place（parsePlacement 結果或 null）, spec（{ rec, spec } 或 null）, heightUnit（高度欄沒標單位時使用者選的 um／mm） }
 */
export async function runFromRecord(rec, bytes, opt = {}) {
  const place = opt.place || null, ps = opt.spec || null;
  let thk = Number(rec.stencil);
  if (!thkOk(thk) && ps && thkOk(Number(ps.spec.stencilRef))) thk = Number(ps.spec.stencilRef);
  const raw = await tableOf(rec.name, bytes);
  const side = rec.side === "TOP" || rec.side === "BOT" ? { side: rec.side, sideSrc: "select" } : (detectSide(rec.name) ? { side: detectSide(rec.name), sideSrc: "file" } : { side: "" });
  const wide = isWide(raw.head), hasMm = wide && raw.head.some((h) => /\(mm\)/i.test(h));
  const zsf = rec.vendor === "zsf" || (wide && hasMm), lirong = !zsf && (rec.vendor === "lirong" || wide);
  let tab = raw, conv = null;
  if (zsf || lirong) {
    if (!thkOk(thk)) throw new Error("這筆紀錄沒有鋼板厚度，橫排格式無法換算；請在舊版畫面開啟");
    const res = unpivotWide(raw, { ...side, place, stencil: thk, ...(zsf ? { st: { aperture: { groups: {} } } } : {}) });
    tab = res.tab;
    conv = res.info;
  }
  const map = autoMap(tab.head);
  const opts = { ...guessOpts(tab.head, map), dateFormat: "auto", dupMode: "last", groupFallback: "comp", side: (conv && conv.side) || side.side || "", place };
  if (map.height != null && opts.heightUnit === "unknown") {
    if (opt.heightUnit === "um" || opt.heightUnit === "mm") opts.heightUnit = opt.heightUnit;
    else throw Object.assign(new Error("這筆紀錄的高度欄沒有標單位，請選 µm 或 mm"), { code: "height_unit" });
  }
  const res = buildRows(tab, map, opts, 5);
  if (!res.rows.length) throw new Error("檔案裡沒有讀到量測資料");
  const stencil = thkOk(thk) ? thk : 120;
  let cfg;
  if (ps) {
    const st = partSpecToState(ps.spec, stencil);
    cfg = { specSrc: "part", specs: st.specs, htol: st.htol, specsG: st.specsG, partSpec: { id: ps.rec.id, part: ps.rec.part, ver: ps.rec.ver || 0, sha: ps.rec.sha256, isDefault: !!ps.rec.isDefault, user: ps.rec.user || "", created: ps.rec.created || 0, note: ps.spec.note || "", stencilRef: ps.spec.stencilRef, groups: st.groups } };
  } else cfg = { specSrc: "none", partSpec: null, specsG: null };
  const name = [rec.part, rec.rev, rec.side, rec.lot || rec.workOrder].filter(Boolean).join(" ") || String(rec.name || "量測紀錄").replace(/\.(csv|txt|tsv|xlsx)$/i, "");
  const heightUnit = conv && conv.hPct ? "um" : res.info.heightUnit;
  const metrics = (res.metrics && res.metrics.length ? res.metrics : BASE_METRICS).filter((k) => heightUnit === "um" || (k !== "height" && k !== "hpct"));
  const run = makeRun(name, res.rows, metrics, { ...cfg, stencil }, false);
  run.heightUnit = heightUnit;
  return run;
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
  Object.assign(S, clone(run.cfg), { rows, metrics: run.metrics, metric: "volume", chart: "xbars", heightUnit: run.heightUnit || "um", group: scope.group || "ALL", comp: scope.comp || null, board: null, pad: null, specSrc: run.cfg.specSrc || "sample", partSpec: run.cfg.partSpec || null, specsG: run.cfg.specsG || null, pendingVerify: false, source: run.name }, extra);
  return { rows, from, to, total: allBoards.length };
}

/** 依回合與範圍算出第 1 層要的全部數字。scope：{ group, comp, from, to }（板序為 1 起算、含頭尾） */
export function computeView(run, scope) {
  const { rows, from, to, total } = setScope(run, scope, {});
  S.A = analyze(S);
  S.F = issuesOf(rows);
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

/** 回合全板的問題清單（同一份量測列只算一次） */
function issuesOf(rows) {
  let F = DETECT.get(rows);
  if (!F) { F = detectIssues(S); F.rowsRef = rows; DETECT.set(rows, F); }
  return F;
}

/** 比較與報告：B 相對 A 的全板比較（compareRuns＋各自的問題清單），與現行版「試產比較」同一組函式 */
export function computeCompare(runA, runB, metric) {
  const full = { group: "ALL", comp: null, from: 1, to: 0 };
  setScope(runA, full, {});
  const sa = { ...S }, FA = issuesOf(sa.rows);
  setScope(runB, full, {});
  const sb = { ...S }, FB = issuesOf(sb.rows);
  const m = runA.metrics.includes(metric) && runB.metrics.includes(metric) ? metric : "volume";
  const R = compareRuns(sa, sb, m);
  return buildCompare(R, FA, FB, { nameA: runA.name, nameB: runB.name, metric: m, tgt: specTgtFallback(sa.specs.volume, 100) });
}

/** 第 2 層的多變量與自相關：板序 X̄ 點的 ACF／PACF（隨範圍與項目）、各板平均的 Hotelling T²（dims 為維度，用範圍內全部焊墊）。
 *  與現行版「管制圖 → 多變量／自相關」同一組函式。 */
export function computeControlExt(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S);
  const acf = A.xs && A.xs.pts ? calcAcfPacf(A.xs.pts.map((p) => p.v)) : { insufficient: true, reason: "沒有板序資料", n: 0, acf: [], pacf: [], sigLags: [] };
  const dims = pick.dims && pick.dims.length ? pick.dims : ["area", "height"];
  const t2 = hotellingT2(getT2BoardsData(S.rows, dims), { dims });
  return { acf, t2, dims };
}

/** 範圍內可選的元件（位號），依元件群組篩選 */
export function compsOf(run, group) {
  const set = new Map();
  for (const r of run.rows) if (r.comp && (!group || group === "ALL" || r.group === group)) set.set(r.comp, r.group);
  return [...set.keys()].sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true }));
}
