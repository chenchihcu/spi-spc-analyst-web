/* 新版面的資料接口：畫面元件只呼叫這裡的函式，不直接碰統計核心的共用狀態 S。
   統計一律交給統計核心，問題數與不良 PPM 取 currentAnalysisResult()，與報告、匯出同一份。
   共用狀態 S 只在這裡設定（setScope）；同步計算以 isolated() 借用後還原（健檢 M9），只有非同步匯出與 3D 保留 S。 */
import { DEF_SPECS, FACT, PART_SPEC_METRICS, PART_SPEC_SCHEMA, S, scopeParts, adVerdict, buildDiagnosticModel, clsOf, crossEvidenceKind, scatterDisplayDisclosure, advAnalyze, analyze, autoMap, buildRows, calcAcfPacf, calcCaCpQuadrant, calcRollingCpkByGroup, compKeyOf, compareRuns, computeSidedPpmBlock, fmtPpm, formatSidedPpmBlock, hotellingT2, inScopeS, invPhi, quant, RESP, aoiCorr, calcPrinterCorrection, dfmTable, doeAnalyze, fmtSpecSpan, grrAnalyze, hasTwoSpec, parseAOI, parseGRR, sampleAOI, sampleGRR, analyzePauseDecay, buildStatsData, calcApertureOrientation, calcBoardProfileXY, calcOffsetEllipse, hasLsl, hasSpatialXY, hasUsl, hasValidSpatialXY, mean, metricUnit, passFailMatrix, realXY, sd, spatialChartUnavailableText, specOfGroup, csvTable, detectIssues, guessOpts, isWide, partSpecBodyCheck, partSpecCanon, partSpecCheck, partSpecToState, sampleData } from "../core/core.mjs";
import { decodeBytes, detectSide, parsePlacement, unpivotWide, xlsxTable } from "../domain/measure-file.mjs";
import { GERBER, LAYOUT_LAYER_NAME, buildPartSpecsG, computePadCoverage, hpctToH, isNumLim, parseGeometryPadListCsv, rescaleHpct, safeId, updatePadCoverageState } from "../core/core.mjs";
import { layoutForRun, layoutShapes, layoutSummary, withLayout as putLayout } from "../domain/layout-apply.mjs";
import { DEF_ZONES, addZone, apertureRows, editZone, zonePadCounts } from "../domain/stencil-view.mjs";
import { currentAnalysisResult } from "../render/issues.mjs";
import { getT2BoardsData } from "../render/advanced.mjs";
import { arGroupVerdict, arPadLevel, relChartData } from "../render/advanced-data.mjs";
import * as XP from "../render/export-data.mjs";
import { LIFECYCLE_TEXT, browserDownload, reportMdFile } from "../next/report-export.mjs";
import { aiAnalyzeStream, aiModelOptions, checkAiModels, saveAiLimitsToServer, apiPayload, aiMdFile, aiSamplePrompt, aiServerInfo, AI_EFFORT_OPTION_TEXT, aiEffortApplies, effectiveModelOf, loadAiCfg, mdLite, saveAiCfg, AI_SERVER_META, AI_CHECK_MODELS_BTN, aiModelSig, aiPricingLabel, fmtAiListTime, loadAiLiveModels, loadAiVerified } from "../ui/ai.mjs";
import { LocalRec, RecDB, adminUsersList, setAdminRole, correctionChoices, layoutQueueError, recCheck as checkMeta, recordView, saveBytes, sha256Hex, upLayInfoText } from "../ui/records-db.mjs";
import { deepClean } from "../next/boot-share.mjs";
import { saveControlledPlacement } from "../ui/data-import.mjs";
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { T as T3, build3D, dispose3D, drawCrossSectionProfile, ensureThree, loadScript, render3D } from "../render/view3d.mjs";
import { generateReportPdfBlob, snap3dFile } from "../render/problem-map.mjs";
import { pdfFileName } from "../render/print.mjs";
import { buildOverview } from "../app/overview.mts";
import { placeCheckOf } from "../app/place-match.mts";
import { binMembers, buildItem } from "../app/item.mts";
import { buildDetail } from "../app/detail.mts";
import { buildRelations } from "../app/relations.mts";
import { buildCompare } from "../app/compare.mts";
import { STENCIL_MAX_UM, STENCIL_MIN_UM } from "../app/trace.mts";
import { orderRows } from "../domain/board-order.mjs";
import { specTgtFallback } from "../domain/scope.mjs";
import { parseNumInput } from "../domain/num-parse.mjs";
import { loadSpiKbRules } from "../infra/kb-rules.mjs";
import DetectWorker from "./detect-worker.mjs?worker&inline";
import { applyHpct } from "./detect-core.mjs";
// 製程知識庫規則由基礎設施層下載（統計核心不做網路讀取，健檢 M12）
loadSpiKbRules();

const clone = (o) => JSON.parse(JSON.stringify(o));
const BASE_METRICS = ["volume", "height", "area", "offx", "offy"];
let nextId = 1;

/** 沒有給規格的回合用內建示範規格；高度 µm 的界限由高度 % 依本回合鋼板厚度換算，與「鋼板設定」改厚度同一個公式 */
function demoSpecs(stencil) {
  const specs = clone(DEF_SPECS);
  specs.height = hpctToH(specs.hpct, stencil);
  return specs;
}
function makeRun(name, rows, metrics, cfg, sample) {
  return { id: nextId++, name, rows, metrics, cfg: { specs: demoSpecs(cfg.stencil || 120), stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5, ...cfg }, sample };
}

/** 內建範例：與現行版「載入範例資料」相同的兩個回合 */
export function sampleRuns() {
  return [
    makeRun("試產 1 · 鋼板 V1", sampleData(), BASE_METRICS, { step: DEF_ZONES() }, true),
    makeRun("試產 2 · V2 BGA 加大＋奈米塗層", sampleData({ variant: "B" }), BASE_METRICS, { aperture: { groups: { "U2 BGA": { red: -8 } } }, wipe: 3, step: DEF_ZONES() }, true),
  ];
}

/** 逗號含糊時使用者選的意思（comma＝小數點、dot＝千分位）；沒選就是 auto，由 buildRows 判斷或丟 code="decimal_sep" */
const decOpt = (d) => (d === "comma" || d === "dot" ? { decimalSep: d } : {});
/** 分享連結最多還原幾個回合（與介面同時開啟的回合上限一致） */
const SHARE_MAX_RUNS = 6;
const thkOk = (t) => Number.isFinite(t) && t >= STENCIL_MIN_UM && t <= STENCIL_MAX_UM;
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

/** 料號規格 → 回合設定。basis：saved＝紀錄存檔時保存的規格，today＝目前預設規格 */
function partSpecCfg(ps, stencil) {
  const st = partSpecToState(ps.spec, stencil);
  return { specSrc: "part", specs: st.specs, htol: st.htol, specsG: st.specsG, partSpec: { id: ps.rec.id, part: ps.rec.part, ver: ps.rec.ver || 0, sha: ps.rec.sha256, isDefault: !!ps.rec.isDefault, user: ps.rec.user || "", created: ps.rec.created || 0, note: ps.spec.note || "", stencilRef: ps.spec.stencilRef, groups: st.groups, basis: ps.basis || "today" } };
}

/** 回合改套另一份料號規格；量測列、鋼板厚度與其他設定不變 */
export function withPartSpec(run, ps) {
  const next = { ...run, cfg: { ...clone(run.cfg), ...clone(partSpecCfg(ps, run.cfg.stencil)) } };
  delete next._slices;
  return next;
}

/**
 * 換座標檔重讀同一本機檔、取代原回合時，保留原回合已編輯的設定：
 * 開孔（cfg.aperture）、階梯鋼板（cfg.step）、幾何焊墊（cfg.geometryPads）與規格
 * （specs／specSrc／partSpec／specsG／htol），以及刮刀方向與擦拭間隔。
 * 這次重讀新補填的開孔（next.cfg.aperture.groups）併入，不被原設定蓋掉。
 * stencilOpt 是這次讀檔實際用的厚度（使用者補填或原回合厚度）；有給且與原厚度不同時，
 * 依新厚度重算高度規格（量測列已用新厚度換算，不再縮放）。沒給就保留原厚度。
 */
export function withPreservedCfg(next, prev, stencilOpt) {
  const cfg = { ...clone(next.cfg) };
  const pc = (prev && prev.cfg) || {};
  for (const k of ["specs", "specSrc", "partSpec", "specsG", "htol", "step", "sqDir", "wipe"]) {
    if (k in pc) cfg[k] = clone(pc[k]); else delete cfg[k];
  }
  const groups = { ...clone((pc.aperture && pc.aperture.groups) || {}), ...clone((next.cfg.aperture && next.cfg.aperture.groups) || {}) };
  cfg.aperture = { ...clone(pc.aperture || {}), groups };
  if (pc.geometryPads != null) cfg.geometryPads = clone(pc.geometryPads);
  else if (next.cfg.geometryPads == null) delete cfg.geometryPads;
  const prevThk = Number(pc.stencil), optThk = Number(stencilOpt);
  cfg.stencil = thkOk(prevThk) ? prevThk : next.cfg.stencil;
  const run = { ...next, cfg };
  delete run._slices;
  return thkOk(optThk) && optThk !== cfg.stencil ? withStencil(run, optThk) : run;
}

/**
 * 量測表格 → 量測列。換算順序與現行版「從資料庫開啟並套用」相同：
 * 加工廠橫排（振順豐 mm、立榮 %）依座標檔與鋼板厚度轉直排，再自動對應欄位、建立量測列。
 * 橫排缺鋼板厚度時拋出 code="stencil"，高度欄沒標單位時拋出 code="height_unit"，日期分不清日與月時拋出 code="date_order"，
 * 由畫面請使用者補填後重試，不自行決定。
 */
/* 幾何焊墊清單裡帶尺寸的項目（物件）與使用者補填的開孔，整理成 unpivotWide 的 apertures 對照表（鍵：位號或封裝） */
function apertureMapOf(geometryPads, apertures) {
  const out = {};
  if (Array.isArray(geometryPads)) for (const g of geometryPads) {
    if (!g || typeof g !== "object") continue;
    const key = g.pkg || g.package || g.group || g.ref || g.refdes || g.comp || g.pad;
    const L = Number(g.apL ?? g.L ?? g.w), W = Number(g.apW ?? g.W ?? g.d);
    if (key && L > 0 && W > 0) out[String(key)] = { L, W };
  }
  if (apertures && typeof apertures === "object") for (const [k, v] of Object.entries(apertures)) {
    const L = Number(v && (v.L ?? v.apL ?? v.w)), W = Number(v && (v.W ?? v.apW ?? v.d));
    if (L > 0 && W > 0) out[k] = { L, W };
  }
  return out;
}
/* 讀檔時帶入的開孔／幾何設定寫回回合 cfg；使用者補填的開孔併入 cfg.aperture.groups，換座標檔重讀時還能再用 */
function apertureCfgOf(opt) {
  const cfg = {};
  const groups = { ...((opt.aperture && opt.aperture.groups) || {}) };
  for (const [k, v] of Object.entries(apertureMapOf(null, opt.apertures))) groups[k] = { ...(groups[k] || {}), ...v };
  if (opt.aperture || Object.keys(groups).length) cfg.aperture = { ...(opt.aperture || {}), groups: clone(groups) };
  if (Array.isArray(opt.geometryPads)) cfg.geometryPads = clone(opt.geometryPads);
  return cfg;
}
function rowsFromTable(raw, { name, side: sel, vendor, thk, place, heightUnit, decimalSep, dateOrder, aperture, geometryPads, apertures }) {
  const side = sel === "TOP" || sel === "BOT" ? { side: sel, sideSrc: "select" } : (detectSide(name) ? { side: detectSide(name), sideSrc: "file" } : { side: "" });
  const wide = isWide(raw.head), hasMm = wide && raw.head.some((h) => /\(mm\)/i.test(h));
  const zsf = vendor === "zsf" || (wide && hasMm), lirong = !zsf && (vendor === "lirong" || wide);
  let tab = raw, conv = null;
  if (zsf || lirong) {
    if (!thkOk(thk)) throw Object.assign(new Error(`橫排格式要有鋼板厚度才能換算，請輸入鋼板厚度（${STENCIL_MIN_UM}–${STENCIL_MAX_UM} µm）`), { code: "stencil" });
    const res = unpivotWide(raw, { ...side, place, stencil: thk, ...(zsf ? { st: { aperture: aperture || { groups: {} } }, apertures: apertureMapOf(geometryPads, apertures) } : {}) });
    tab = res.tab;
    conv = res.info;
  }
  const map = autoMap(tab.head);
  const opts = { ...guessOpts(tab.head, map), dateFormat: dateOrder === "DMY" || dateOrder === "MDY" ? dateOrder : "auto", dupMode: "last", groupFallback: "comp", side: (conv && conv.side) || side.side || "", place, ...decOpt(decimalSep) };
  if (map.height != null && opts.heightUnit === "unknown") {
    if (heightUnit === "um" || heightUnit === "mm") opts.heightUnit = heightUnit;
    else throw Object.assign(new Error("高度欄沒有標單位，請選 µm 或 mm"), { code: "height_unit" });
  }
  const res = buildRows(tab, map, opts, 5);
  if (!res.rows.length) throw new Error("檔案裡沒有讀到量測資料");
  if (res.info.ambiguousDate) throw Object.assign(new Error(res.read.dateConflict ? `日期格式不一致（同時出現「${res.read.dateConflict.join("」與「")}」），請選日期順序` : `日期「${res.read.ambiguousSample}」分不清哪個是日、哪個是月，請選日期順序`), { code: "date_order" });
  const hu = conv && conv.hPct ? "um" : res.info.heightUnit;
  const metrics = (res.metrics && res.metrics.length ? res.metrics : BASE_METRICS).filter((k) => hu === "um" || (k !== "height" && k !== "hpct"));
  // 有套用座標檔時，記下位號對應結果（載入頁的燈號用）
  const placeCheck = place ? placeCheckOf(res.info && res.info.place, opts.side) : null;
  return { rows: res.rows, metrics, heightUnit: hu, hPct: !!(conv && conv.hPct), placeCheck, readNotes: readNotesOf({ ...res.info, ...res.read }, tab.head) };
}

/** 讀檔時略過、覆蓋或推定了什麼（載入頁與報告都列出）；資料完整時是空陣列 */
function readNotesOf(info, head) {
  const n = (v) => v.toLocaleString("zh-Hant"), out = [], bad = info.unparsed;
  if (info.skippedRows) out.push(`略過：${n(info.skippedRows)} 筆沒有任何量測值（空白或不是數字），沒有讀入，也不算進不良 PPM`);
  if (bad.length) {
    const cols = [...new Set(bad.map((x) => String(x.colName ?? "").trim() || x.col))].slice(0, 3).join("、");
    out.push(`略過：${n(bad.length)} 格不是數字，當作沒有量到（欄位 ${cols}；例：「${String(bad[0].val).trim().slice(0, 20)}」）`);
  }
  // 覆蓋分開歸因：沒有焊墊編號被蓋掉的、同一焊墊重複被蓋掉的，各計各的，不把全部算給沒有編號
  if (info.dupNoPadRows) out.push(`覆蓋：沒有焊墊編號，同一元件的多個焊墊分不開，只留最後一筆，${n(info.dupNoPadRows)} 筆沒有使用`);
  if (info.dupPadRows) out.push(`覆蓋：同一片板的同一焊墊重複，只留最後一筆，${n(info.dupPadRows)} 筆沒有使用`);
  if (info.midnight) out.push("推定：只有時間沒有日期，依最長的停頓判斷跨過午夜，之後的板排在後面");
  if (info.noBoardCol) out.push(`推定：沒有板號欄，依焊墊重複的順序推定為 ${n(info.boards)} 片板，板間比較與趨勢只能參考`);
  if (info.guessedVolume != null) out.push(`推定：找不到體積、高度、面積的欄名，把「${info.guessedVolume}」欄當成體積；共 ${head.length} 欄`);
  return out;
}

/**
 * 雲端量測紀錄 → 分析回合。有料號預設規格時套用料號規格，沒有時規格未定。
 * opt：{ place（parsePlacement 結果或 null）, spec（{ rec, spec } 或 null）, heightUnit（高度欄沒標單位時使用者選的 um／mm）,
 *        stencil（紀錄與料號規格都沒有鋼板厚度時使用者補填的 µm） }
 */
export async function runFromRecord(rec, bytes, opt = {}) {
  const place = opt.place || null, ps = opt.spec || null;
  let thk = Number(rec.stencil);
  if (!thkOk(thk) && ps && thkOk(Number(ps.spec.stencilRef))) thk = Number(ps.spec.stencilRef);
  if (!thkOk(thk) && thkOk(Number(opt.stencil))) thk = Number(opt.stencil);
  const raw = await tableOf(rec.name, bytes);
  const t = rowsFromTable(raw, { name: rec.name, side: rec.side, vendor: rec.vendor, thk, place, heightUnit: opt.heightUnit, decimalSep: opt.decimalSep, dateOrder: opt.dateOrder, aperture: opt.aperture, geometryPads: opt.geometryPads, apertures: opt.apertures });
  const stencil = thkOk(thk) ? thk : 120;
  const cfg = ps ? partSpecCfg(ps, stencil) : { specSrc: "none", partSpec: null, specsG: null };
  const name = [rec.part, rec.rev, rec.side, rec.lot || rec.workOrder].filter(Boolean).join(" ") || String(rec.name || "量測紀錄").replace(/\.(csv|txt|tsv|xlsx)$/i, "");
  const run = makeRun(name, t.rows, t.metrics, { ...cfg, ...apertureCfgOf(opt), stencil }, false);
  run.heightUnit = t.heightUnit;
  if (t.hPct) run.hPctThk = thk;
  if (t.placeCheck) run.placeCheck = t.placeCheck;
  run.readNotes = t.readNotes;
  return run;
}

/**
 * 本機量測檔（CSV／TXT／TSV／XLSX）→ 分析回合，規格先用示範規格。
 * 直排、橫排與 .xlsx 都走與雲端紀錄相同的換算。
 * opt：{ stencil（鋼板厚度 µm，橫排必填）, heightUnit（高度欄沒標單位時的 um／mm）, decimalSep, dateOrder（日期分不清時的 DMY／MDY）, place, side }
 */
export async function runFromFile(name, bytes, opt = {}) {
  const base = String(name || "").replace(/\.[^.]+$/, "") || "量測檔";
  const raw = await tableOf(name, bytes);
  const place = opt.place || null;
  const thk = Number(opt.stencil);
  const t = rowsFromTable(raw, { name, side: opt.side || "", vendor: "", thk, place, heightUnit: opt.heightUnit, decimalSep: opt.decimalSep, dateOrder: opt.dateOrder, aperture: opt.aperture, geometryPads: opt.geometryPads, apertures: opt.apertures });
  const run = makeRun(base, t.rows, t.metrics, { ...apertureCfgOf(opt), ...(thkOk(thk) ? { stencil: thk } : {}) }, false);
  run.heightUnit = t.heightUnit;
  if (t.hPct) run.hPctThk = thk;
  if (t.placeCheck) run.placeCheck = t.placeCheck;
  run.readNotes = t.readNotes;
  return run;
}

/* ---------- 鋼板設定（與現行版「鋼板規格設定」同一套計算） ---------- */

/** 鋼板設定畫面的資料：開孔表每列與現行版 renderAperture 同一份（apertureRows），幾何焊墊覆蓋率同 computePadCoverage */
export function stencilView(run) {
  const st = { ...clone(run.cfg), rows: run.rows };
  const rows = apertureRows(st).map((R) => ({
    g: R.g, noGeo: R.noGeo,
    pad: R.noGeo ? null : { shape: R.r.shape, w: R.r.w, d: R.r.d },
    cfg: { ...R.c },
    ap: R.noGeo ? null : { shape: R.a.shape, L: R.a.L, W: R.a.W, src: R.a.src },
    arMin: R.arMin, arMax: Math.max(...R.ars), asp: R.asp, tmax: R.tmax, thk: R.thk, st: R.st, tip: R.tip,
  }));
  const geo = run.cfg.geometryPads && run.cfg.geometryPads.length ? computePadCoverage(run.cfg.geometryPads, [...new Set(run.rows.map((r) => r.pad))]) : null;
  const step = st.step || { on: false, zones: [] };
  const zc = zonePadCounts({ ...st, step });
  const zones = step.zones.map((z) => ({ ...z, pads: zc.c[z.id] || 0 }));
  const groups = [...new Set(run.rows.map((r) => r.group))];
  return { stencil: run.cfg.stencil, sqDir: run.cfg.sqDir === "X" ? "X" : "Y", hPct: !!run.hPctThk, csvAperture: run.rows.some((r) => r.apL != null), rows, geometry: geo, step: { on: !!step.on, zones, basePads: zc.base }, groups };
}

/** 階梯鋼板：在 cfg.step 上做一次修改（與現行版同一份 addZone／editZone），回傳新回合 */
function withStepEdit(run, fn) {
  const cfg = clone(run.cfg);
  cfg.step = cfg.step || { on: false, zones: [] };
  const st = { ...cfg, rows: run.rows };
  fn(st);
  cfg.step = st.step;
  return { ...run, cfg };
}
export function withStepOn(run, on) { return withStepEdit(run, (st) => { st.step.on = !!on; }); }
export function withZoneAdded(run) { return withStepEdit(run, (st) => { addZone(st); }); }
export function withZoneEdit(run, i, k, value) { return withStepEdit(run, (st) => editZone(st, i, k, value)); }
export function withZoneRemoved(run, i) { return withStepEdit(run, (st) => { st.step.zones.splice(i, 1); }); }

/** 改本回合鋼板厚度，換算與現行版 applyStencil 相同：高度 % 匯入的量測列依新厚度換算 µm 高度（階梯區域內不換算）；
 *  非料號規格時高度 % 規格取 htol；µm 高度規格由高度 % 規格重算；料號規格的群組覆寫依新厚度重建 */
export function withStencil(run, t) {
  if (!thkOk(t)) throw new Error(`鋼板厚度要在 ${STENCIL_MIN_UM}–${STENCIL_MAX_UM} µm`);
  const cfg = clone(run.cfg);
  let rows = run.rows, hPctThk = run.hPctThk;
  if (hPctThk && hPctThk !== t) {
    rows = run.rows.map((r) => ({ ...r }));
    rescaleHpct(rows, hPctThk, t, { ...cfg, stencil: t });
    hPctThk = t;
  }
  cfg.stencil = t;
  if (cfg.specSrc !== "part") cfg.specs.hpct = { lsl: cfg.htol.lo, usl: cfg.htol.hi, tgt: isNumLim(cfg.specs.hpct && cfg.specs.hpct.tgt) ? cfg.specs.hpct.tgt : 100 };
  cfg.specs.height = hpctToH(cfg.specs.hpct, t);
  if (cfg.specSrc === "part" && cfg.partSpec) cfg.specsG = buildPartSpecsG(cfg.specs, cfg.partSpec.groups, t);
  const next = { ...run, rows, cfg, hPctThk };
  delete next._slices;
  return next;
}

/** 改一個元件群組的開孔設定（shape：pad／rect／round；red 線性縮減 %；L、W 指定開孔 mm）；空值清除該欄，與現行版開孔表相同 */
export function withAperture(run, g, field, value) {
  const cfg = clone(run.cfg);
  cfg.aperture = cfg.aperture || { groups: {} };
  cfg.aperture.groups = cfg.aperture.groups || {};
  const c = (cfg.aperture.groups[g] = cfg.aperture.groups[g] || {});
  if (field === "shape") c.shape = value === "rect" || value === "round" ? value : "pad";
  else {
    const v = parseNumInput(value);
    if (v === null) delete c[field];
    else c[field] = v;
  }
  return { ...run, cfg };
}

/** 刮刀行程方向（Y：沿 PCB Y 方向；X：沿 PCB X 方向），影響梯度問題的判讀 */
export function withSqDir(run, dir) {
  return { ...run, cfg: { ...run.cfg, sqDir: dir === "X" ? "X" : "Y" } };
}

/** 匯入幾何焊墊清單 CSV（用於開孔覆蓋率，不寫入量測 X/Y）；格式錯誤時拋出，訊息與現行版相同 */
export function withGeometry(run, text) {
  const p = parseGeometryPadListCsv(text);
  if (!p.ok) throw new Error("幾何焊墊清單：" + p.error);
  return { ...run, cfg: { ...run.cfg, geometryPads: p.pads } };
}

export function withoutGeometry(run) {
  const cfg = { ...run.cfg };
  delete cfg.geometryPads;
  return { ...run, cfg };
}

/* ---------- 記錄庫（與現行版「記錄庫」同一個 RecDB：列出、下載、改名、刪除、判定、封存、預設座標檔、登錄、稽核） ---------- */

let RECDB_READY = null;
/** 記錄庫連線：第一次呼叫時讀登入身分（/__me，與現行版相同），登入時改用雲端資料庫 */
export function recordsDb() {
  if (!RECDB_READY && typeof window !== "undefined" && window.SPI_OFFLINE) RECDB_READY = RecDB.ready = Promise.resolve(); // 離線版不連雲端
  if (!RECDB_READY) {
    RECDB_READY = RecDB.ready = fetch("/__me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && j.user) {
          RecDB.mode = "cloud";
          RecDB.me = j.user;
        }
      })
      .catch(() => {});
  }
  return RecDB;
}

/** 記錄庫清單一頁（伺服器分頁與篩選）：{ records, next, total（只有第一頁）}；kind：spi／place／layout */
export async function recordsPage({ kind, q = "", lifecycle = "", part = "", rev = "", side = "", placeId = "", sort = "", cursor = "", limit = 50 } = {}) {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud") throw new Error("記錄庫需要登入雲端資料庫");
  const p = new URLSearchParams({ view: "page", kind, limit: String(limit) });
  for (const [k, v] of Object.entries({ q: q.trim(), lifecycle, part, rev, side, place_id: placeId, sort, cursor })) if (v) p.set(k, v);
  const j = await db.jfetch("/api/records?" + p.toString());
  db.me = j.me || db.me;
  db.isAdmin = !!j.isAdmin;
  const records = (Array.isArray(j.records) ? j.records : []).map((r) => ({
    ...deepClean(recordView(r)),
    unmatchedCount: Number(r.unmatched_count) || 0,
    // 量測所用的座標檔（伺服器 LEFT JOIN；座標檔已刪除時 placeGone）；座標檔被幾筆量測使用
    ...(r.kind === "spi" ? { placeLabel: r.place_part == null ? "" : deepClean([r.place_part, r.place_rev, r.place_side === "BOTH" ? "TOP＋BOT" : r.place_side].filter(Boolean).join(" ")), placeLifecycle: r.place_lifecycle == null ? "" : String(r.place_lifecycle), placeGone: Boolean(r.place_id) && r.place_part == null } : {}),
    ...(r.kind === "place" ? { usedBy: Number(r.used_by) || 0 } : {}),
  }));
  return { records, next: j.next ? String(j.next) : "", total: j.total == null ? null : Number(j.total) || 0 };
}

/** 已登錄的料號、版次、面別（量測與座標檔）：上傳與登錄表單的選單；未登入時回空陣列 */
export async function partCatalog() {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud") return [];
  const j = await db.jfetch("/api/records?catalog=1");
  return (Array.isArray(j.parts) ? j.parts : []).map((x) => ({ part: String(x.part || ""), rev: String(x.rev || ""), side: String(x.side || ""), n: Number(x.n) || 0 }));
}

/** 記錄庫各類筆數 */
export async function recordCounts() {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud") throw new Error("記錄庫需要登入雲端資料庫");
  const j = await db.jfetch("/api/records?counts=1");
  db.me = j.me || db.me;
  db.isAdmin = !!j.isAdmin;
  const c = j.counts || {};
  return { spi: Number(c.spi) || 0, place: Number(c.place) || 0, layout: Number(c.layout) || 0 };
}

/** 「修正既有」可選的紀錄：同料號、版次、面別的有效量測（向伺服器查，不靠已載入的那一頁） */
export async function correctionCandidates(rec) {
  const out = [];
  let cursor = "";
  do {
    const pg = await recordsPage({ kind: "spi", lifecycle: "active", part: rec.part, rev: rec.rev, side: rec.side, cursor, limit: 100 });
    out.push(...pg.records);
    cursor = pg.next;
  } while (cursor && out.length < 500);
  return correctionChoices(out, rec);
}

/** 仍引用這個座標檔的量測：{ count, refs（最新 10 筆）}；exclude＝同批一併刪除的量測 id */
export async function placeRefs(id, exclude = []) {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud") throw new Error("需要登入雲端資料庫");
  const ex = exclude.length ? "&exclude=" + encodeURIComponent(exclude.join(",")) : "";
  const j = await db.jfetch("/api/records?place_refs=" + encodeURIComponent(id) + ex);
  const refs = (Array.isArray(j.refs) ? j.refs : []).map((r) => ({ id: String(r.id), part: String(r.part || ""), rev: String(r.rev || ""), side: String(r.side || ""), lot: String(r.lot || ""), workOrder: String(r.work_order || ""), measuredDate: String(r.measured_date || ""), lifecycle: String(r.lifecycle || "legacy"), name: String(r.name || ""), created: Number(r.created) || 0 }));
  return { count: Number(j.count) || 0, refs };
}

/** 已刪除、還救得回的紀錄（只限管理者；伺服器回 403 時拋出原因） */
export async function trashList() {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud") throw new Error("記錄庫需要登入雲端資料庫");
  const j = await db.jfetch("/api/records?trash=1");
  const records = (Array.isArray(j.records) ? j.records : []).map((r) => deepClean({
    id: String(r.id), kind: String(r.kind || ""), name: String(r.name || ""), part: String(r.part || ""), rev: String(r.rev || ""), side: String(r.side || ""), lot: String(r.lot || ""),
    workOrder: String(r.work_order || ""), measuredDate: String(r.measured_date || ""), deletedBy: String(r.deleted_by || ""), deletedAt: Number(r.deleted_at) || 0, restorableUntil: Number(r.restorable_until) || 0,
  }));
  return { records, total: Number(j.total) || 0 };
}

/** 取回原始檔（核對指紋）並下載；回傳指紋是否相符 */
export async function downloadRecord(rec) {
  const g = await recordsDb().get(rec);
  await saveBytes(rec.name, g.bytes);
  return g.ok;
}

/** 解析一個 Gerber 檔（與現行版登錄板面圖檔相同）：預選圖層、面別與說明文字 */
export function parseGerberFile(name, u8) {
  if (u8.length > GERBER.GERBER_LIMITS.maxRawBytes) return { error: `檔案超過 ${GERBER.GERBER_LIMITS.maxRawBytes / 1048576} MB 上限` };
  const p = GERBER.parseGerber(u8, { keepDraws: true });
  if (p.error) return { error: p.error };
  return { parsed: p, layer: p.layerGuess || GERBER.gerberLayerFromName(name) || "", side: p.sideGuess || "", info: upLayInfoText(p) };
}

/** 存入板面圖檔（items：{ file:{name}, bytes, parsed, layer }），檢查與現行版批次存入相同；回傳成功的紀錄與失敗訊息 */
export async function saveLayouts(part, rev, side, items) {
  const ready = items.filter((x) => !x.error && x.parsed && x.layer);
  const e = layoutQueueError(ready);
  if (e) throw new Error(e);
  const saved = [], errs = [];
  for (const it of ready) {
    try {
      saved.push(await recordsDb().create({ kind: "layout", part, rev, side, layer: it.layer, name: safeId(it.file.name) || "板面圖檔.gbr" }, it.bytes));
    } catch (er) {
      errs.push(`${it.file.name}: ${er instanceof Error ? er.message : String(er)}`);
    }
  }
  return { saved, errs };
}

/** 登錄受控座標檔（與現行版同一個 saveControlledPlacement：只收 CSV、管理者、尺寸檢查） */
export async function savePlacement(file, part, rev, side, unit) {
  await recordsDb().ready;
  return (await saveControlledPlacement(file, part, rev, side, unit)).rec;
}

/** 這個料號、版次、面別已登錄的板面圖檔（每個圖層一份）；未登入或資料不齊時回空陣列 */
export async function layoutRecordsFor(part, rev, side) {
  const db = recordsDb();
  await db.ready;
  if (db.mode !== "cloud" || !part || !rev || (side !== "TOP" && side !== "BOT")) return [];
  const seen = new Set();
  return (await db.layoutsFor(part, rev, side)).filter((r) => LAYOUT_LAYER_NAME[r.layer] && !seen.has(r.layer) && seen.add(r.layer));
}

/** 取回已登錄的板面圖檔並解析；指紋與登錄時不同就不用 */
export async function layoutItemsOf(recs) {
  const out = [];
  for (const r of recs) {
    const name = LAYOUT_LAYER_NAME[r.layer], g = await recordsDb().get(r);
    if (!g.ok) throw new Error(`${name}指紋與登錄時不同，未套用`);
    const p = parseGerberFile(r.name, g.bytes);
    if (p.error) throw new Error(`${name}：${p.error}`);
    out.push({ id: r.id, sha256: r.sha256, name: r.name, layer: r.layer, parsed: p.parsed });
  }
  return out;
}

/** 把板面圖檔套用到這次分析：鋼板開孔進面積比，焊墊位置進板面位置圖。不改量測值與雲端紀錄；對不上時拋出原因。
 *  items：[{ layer, parsed, name, id?, sha256? }]；source：lookup（依料號版次）或 file（這次選的檔案） */
export function withGerber(run, items, source) {
  const layers = {}, ids = [];
  for (const it of items) {
    if (!it.parsed || !LAYOUT_LAYER_NAME[it.layer]) continue;
    if (layers[it.layer]) throw new Error(`${LAYOUT_LAYER_NAME[it.layer]}選了兩份，請只留一份`);
    layers[it.layer] = it.parsed;
    ids.push({ id: it.id || "", sha256: it.sha256 || "", layer: it.layer, name: it.name });
  }
  return putLayout(run, layoutForRun(run.rows, layers, ids, source));
}
/** 移除板面圖檔：開孔回到套用前的來源，數值與沒套用時相同 */
export function withoutGerber(run) { return putLayout(run, null); }
export { layoutShapes, layoutSummary };

export { LAYOUT_LAYER_NAME };

/* ---------- 這台瀏覽器的舊資料（IndexedDB「spi-records」，v10.3.0 前本機存的紀錄；與現行版 LocalRec 同一份，只讀） ---------- */

/** 列出舊資料；瀏覽器沒有這個資料庫時回空陣列，不會新建資料庫 */
export async function legacyRecords() {
  try {
    if (typeof indexedDB === "undefined" || typeof indexedDB.databases !== "function") return [];
    const dbs = await indexedDB.databases();
    if (!dbs.some((d) => d.name === "spi-records")) return [];
    const all = await LocalRec.index();
    return all
      .map((r) => ({ id: String(r.id), kind: String(r.kind || ""), name: String(r.name || ""), part: String(r.part || ""), rev: String(r.rev || ""), side: String(r.side || ""), lot: String(r.lot || ""), stencil: Number(r.stencil) || null, created: Number(r.created) || 0, bytes: Number(r.bytes) || 0, sha256: String(r.sha256 || "") }))
      .sort((a, b) => b.created - a.created);
  } catch {
    return [];
  }
}

/** 取回舊資料的原始檔並核對指紋（不符時拋出，與現行版開啟紀錄相同的檢查） */
export async function legacyFile(rec) {
  const u8 = await LocalRec.get(rec.id);
  if (!u8) throw new Error("找不到這筆紀錄的原始檔");
  const bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
  if (rec.sha256 && (await sha256Hex(bytes)) !== rec.sha256) throw new Error("原始檔指紋與存檔時不同，已停止");
  return bytes;
}

/** 回合改名：與現行版「回合管理」相同，名稱經 safeId 清理，清理後為空時保留原名 */
export function renameRun(run, name) {
  const n = safeId(name);
  return n ? { ...run, name: n } : run;
}

// 回合的板、群組、元件數只由量測列決定：以 rows 參照記住，畫面每次重繪與每次切換範圍不再重掃全部列（健檢 M15）。
// 回傳的陣列凍結，呼叫端不能改到共用的結果。
const FACTS = new WeakMap();
export function runFacts(run) {
  let f = FACTS.get(run.rows);
  if (f) return f;
  const boards = new Set(), groups = new Set(), comps = new Set();
  for (const r of run.rows) { boards.add(r.board); groups.add(r.group); if (r.comp) comps.add(r.comp); }
  f = Object.freeze({ boards: Object.freeze([...boards]), groups: Object.freeze([...groups].sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true }))), comps: comps.size, pads: run.rows.length });
  FACTS.set(run.rows, f);
  return f;
}

// 問題清單快取：量測列 → { 設定簽章 → 問題清單 }。detectIssues 會讀規格、鋼板厚度、刮刀方向、開孔、階梯區等設定，
// 只認量測列會在改設定後沿用舊問題卡（健檢 H3），所以再以回合設定（run.cfg）與高度單位的簽章區分。
const DETECT = new WeakMap();
const CFG_SIG = new WeakMap();
let CUR_SIG = "";
function detectSig(run) {
  let s = CFG_SIG.get(run.cfg);
  if (s == null) { s = JSON.stringify(run.cfg); CFG_SIG.set(run.cfg, s); }
  return `${run.heightUnit || "um"}|${s}`;
}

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
  Object.assign(S, clone(run.cfg), { rows, metrics: run.metrics, metric: "volume", chart: "xbars", heightUnit: run.heightUnit || "um", group: scope.group || "ALL", comp: scope.comp || null, board: null, pad: null, specSrc: run.cfg.specSrc || "sample", partSpec: run.cfg.partSpec || null, specsG: run.cfg.specsG || null, pendingVerify: false, source: run.name, sqDir: run.cfg.sqDir === "X" ? "X" : "Y", geometryPads: run.cfg.geometryPads || null, padCoverage: null }, extra);
  if (S.geometryPads && S.geometryPads.length) updatePadCoverageState();
  CUR_SIG = detectSig(run);
  return { rows, from, to, total: allBoards.length };
}

/** 依回合與範圍算出第 1 層要的全部數字。scope：{ group, comp, from, to }（板序為 1 起算、含頭尾） */
function computeViewRaw(run, scope) {
  const { rows, from, to, total } = setScope(run, scope, {});
  S.A = analyze(S);
  S.F = issuesOf(rows);
  const result = currentAnalysisResult();
  const overview = buildOverview(S);
  return { result, overview, boardRange: [from, to], boardsTotal: total };
}

/** 第 2 層：單一量測項目在範圍內的管制圖、判異、能力、分佈與群組比較。pick：{ metric, chart, pad } */
function computeItemRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric, chart: pick.chart, pad: pick.pad || null });
  return buildItem(analyze(S), S, pick.chart);
}

/** 第 2 層直方圖：點選第 i 個長條時，列出落在這個區間的量測列（同一套分箱，最多 limit 筆） */
function computeBinRowsRaw(run, scope, pick, i, limit = 50) {
  setScope(run, scope, { metric: pick.metric, chart: pick.chart, pad: pick.pad || null });
  return binMembers(analyze(S), i, limit);
}

/** 第 3 層：板面位置圖、逐板統計、單一焊墊與原始資料。pick：{ metric, board, pad } */
function computeDetailRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  return buildDetail(analyze(S), S, pick.board || null, pick.pad || null);
}

/** 第 4 層：相關矩陣、變異來源分解、分層比較、多變異圖與交叉驗證。pick：{ metric } */
function computeRelationsRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  return buildRelations(analyze(S), S);
}

/* ---------- 問題偵測移背景執行緒（健檢階段 2-2，M10） ----------
 * detectIssues 佔冷算阻塞約八成（docs/spec-worker-analysis-baseline.md）。範圍內超過 2 萬筆時，
 * 先由 prepareIssues 把問題清單在 Worker 算好放進上面的 DETECT 快取，computeView 等同步路徑
 * 直接命中快取，不再凍結畫面；2 萬筆以下維持同步。rows 只在 load 時傳一次留在 Worker，
 * 之後只傳設定；世代編號（rows 參照）＋序號丟棄過期結果；Worker 不可用或失敗降級同步計算，
 * 功能不壞。Worker 回傳的 hpct 套回主執行緒的列，與同步路徑就地改寫的值一致。 */
export const WORKER_MIN_ROWS = 20000;
let detWorker = null; // Worker 實例；false＝不可用，之後都走同步
let detSeq = 0;
let detLoadedGen = 0;
const detGenOf = new WeakMap();
let detGenN = 0;
const detPending = new Map(); // seq → { resolve, rows, sig, onStage }
let detWorkerFactory = null; // 測試注入假 Worker
let detTimeoutMs = 30000; // 無進度逾時（清單外高 #7）：階段訊息會重置計時，卡死才觸發
function killDetWorker() {
  const w = detWorker;
  detWorker = null;
  detLoadedGen = 0;
  if (w && typeof w.terminate === "function") { try { w.terminate(); } catch { /* 已終止 */ } }
}
function armDetTimeout(seq) {
  const job = detPending.get(seq);
  if (!job) return;
  clearTimeout(job.timer);
  job.timer = setTimeout(() => {
    if (!detPending.has(seq)) return;
    detPending.delete(seq);
    killDetWorker(); // 卡死的 Worker 不留，下次請求重建
    job.resolve("fallback");
  }, detTimeoutMs);
}

function genOfRows(rows) {
  let g = detGenOf.get(rows);
  if (!g) { g = ++detGenN; detGenOf.set(rows, g); }
  return g;
}

function getDetWorker() {
  if (detWorker !== null) return detWorker;
  try {
    detWorker = detWorkerFactory ? detWorkerFactory() : new DetectWorker();
    detWorker.onmessage = (e) => {
      const d = e.data || {};
      const job = detPending.get(d.seq);
      if (!job) return; // 過期或已取消的結果直接丟棄
      if (d.op === "stage") { armDetTimeout(d.seq); if (job.onStage) job.onStage(d.i, d.n, d.t); return; }
      clearTimeout(job.timer);
      detPending.delete(d.seq);
      if (d.op === "err" || d.gen !== job.gen) { job.resolve("fallback"); return; }
      const F = d.F;
      F.meta = d.meta;
      F.rowsRef = job.rows;
      applyHpct(job.rows, d.hpct);
      let bySig = DETECT.get(job.rows);
      if (!bySig) { bySig = new Map(); DETECT.set(job.rows, bySig); }
      if (bySig.size >= 8 && !bySig.has(job.sig)) bySig.delete(bySig.keys().next().value);
      bySig.set(job.sig, F);
      job.resolve("worker");
    };
    const onWorkerError = () => {
      detWorker = false;
      detLoadedGen = 0;
      for (const job of detPending.values()) { clearTimeout(job.timer); job.resolve("fallback"); }
      detPending.clear();
    };
    detWorker.onerror = onWorkerError;
    detWorker.onmessageerror = onWorkerError; // 訊息反序列化失敗同樣降級，不讓進度卡永久等待
  } catch {
    detWorker = false;
  }
  return detWorker;
}

/** 傳給 Worker 的狀態快照：設定深複製＋rows 參照（postMessage 時結構化複製）；與 setScope 寫入 S 的內容一致 */
function detectState(run, scope) {
  const saved = { ...S };
  try {
    const { rows } = setScope(run, scope, {});
    const st = {};
    for (const k of Object.keys(S)) {
      if (k === "A" || k === "F") continue;
      const v = S[k];
      if (typeof v !== "function") st[k] = v;
    }
    st.rows = rows;
    return { rows, st, sig: CUR_SIG };
  } finally {
    for (const k of Object.keys(S)) if (!(k in saved)) delete S[k];
    Object.assign(S, saved);
  }
}

/**
 * 大量資料時先在背景執行緒算好問題清單（結果進 DETECT 快取，computeView 直接取用）。
 * 回傳 "cache"（已有結果）／"sync"（2 萬筆以下，同步路徑）／"worker"（背景算好）／
 * "fallback"（Worker 不可用或失敗，改同步計算）／"stale"（已被更新的請求取代）。
 * onStage(i, n, 名稱) 收到 11 階段進度。
 */
export function prepareIssues(run, scope, onStage) {
  const { rows, st, sig } = detectState(run, scope);
  const bySig = DETECT.get(rows);
  if (bySig && bySig.has(sig)) return Promise.resolve("cache");
  if (rows.length <= WORKER_MIN_ROWS) return Promise.resolve("sync");
  // 同一時間只留最新請求（清單外高 #8）：舊 job 還在算就 terminate 重建，不讓它堵住新結果
  if (detPending.size) {
    for (const [oldSeq, job] of detPending) { clearTimeout(job.timer); detPending.delete(oldSeq); job.resolve("stale"); }
    killDetWorker();
  }
  const w = getDetWorker();
  if (!w) return Promise.resolve("fallback");
  const gen = genOfRows(rows);
  const seq = ++detSeq;
  return new Promise((resolve) => {
    detPending.set(seq, { resolve, rows, sig, gen, onStage, timer: null });
    armDetTimeout(seq);
    try {
      if (detLoadedGen !== gen) {
        w.postMessage({ op: "load", gen, st }); // rows 只傳這一次，留在 Worker
        detLoadedGen = gen;
      }
      const { rows: _rows, ...set } = st;
      w.postMessage({ op: "detect", seq, gen, set }); // 之後只傳設定
    } catch {
      const job = detPending.get(seq);
      if (job) clearTimeout(job.timer);
      detPending.delete(seq);
      detWorker = false;
      detLoadedGen = 0;
      resolve("fallback");
    }
  });
}

/** 測試注入假 Worker 工廠（傳 null 還原）；正式路徑不呼叫 */
export function __setDetectWorkerFactoryForTest(factory, timeoutMs) {
  detWorkerFactory = factory;
  detTimeoutMs = timeoutMs || 30000;
  killDetWorker();
  for (const job of detPending.values()) clearTimeout(job.timer);
  detPending.clear();
}

/** 回合全板的問題清單（同一份量測列只算一次） */
function issuesOf(rows) {
  let bySig = DETECT.get(rows);
  if (!bySig) { bySig = new Map(); DETECT.set(rows, bySig); }
  let F = bySig.get(CUR_SIG);
  if (!F) {
    F = detectIssues(S);
    F.rowsRef = rows;
    if (bySig.size >= 8) bySig.delete(bySig.keys().next().value); // 同一份量測列最多留 8 組設定的結果
    bySig.set(CUR_SIG, F);
  }
  return F;
}

/** 比較與報告：B 相對 A 的全板比較（compareRuns＋各自的問題清單），與現行版「試產比較」同一組函式 */
function computeCompareRaw(runA, runB, metric) {
  const full = { group: "ALL", comp: null, from: 1, to: 0 };
  setScope(runA, full, {});
  const sa = { ...S }, FA = issuesOf(sa.rows);
  setScope(runB, full, {});
  const sb = { ...S }, FB = issuesOf(sb.rows);
  const m = runA.metrics.includes(metric) && runB.metrics.includes(metric) ? metric : "volume";
  const R = compareRuns(sa, sb, m);
  return buildCompare(R, FA, FB, { nameA: runA.name, nameB: runB.name, metric: m, tgt: specTgtFallback(sa.specs.volume, 100) });
}

/** 回合比較的 Markdown（與現行版「試產回合比較報告」同一份內容） */
function compareMd(runA, runB, metric) {
  const full = { group: "ALL", comp: null, from: 1, to: 0 };
  setScope(runA, full, {});
  const sa = { ...S }, FA = issuesOf(sa.rows);
  setScope(runB, full, {});
  const sb = { ...S }, FB = issuesOf(sb.rows);
  const m = runA.metrics.includes(metric) && runB.metrics.includes(metric) ? metric : "volume";
  return XP.compareMdFile({ ra: runA, rb: runB, R: compareRuns(sa, sb, m), FA, FB }, m);
}

/** 第 2 層的多變量與自相關：板序 X̄ 點的 ACF／PACF（隨範圍與項目）、各板平均的 Hotelling T²（dims 為維度，用範圍內全部焊墊）。
 *  與現行版「管制圖 → 多變量／自相關」同一組函式。 */
function computeControlExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S);
  const acf = A.xs && A.xs.pts ? calcAcfPacf(A.xs.pts.map((p) => p.v)) : { insufficient: true, reason: "沒有板序資料", n: 0, acf: [], pacf: [], sigLags: [] };
  const dims = pick.dims && pick.dims.length ? pick.dims : ["area", "height"];
  const t2 = hotellingT2(getT2BoardsData(S.rows, dims), { dims });
  return { acf, t2, dims };
}

/** 第 2 層的製程能力延伸：常態機率圖、盒鬚圖、焊墊 Ppk 排行、分側 PPM／DPMO、Ca–Pp 四象限、滑動視窗 Ppk。
 *  各塊與現行版「製程能力」頁同一組函式與分組方式。pick：{ metric, boxBy: board|group|pad, win } */
function computeCapExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S), m = A.m;
  // 常態機率圖：與現行版相同，最多畫約 500 點
  const all = A.rows.map((r) => r[m]).sort((a, b) => a - b), n = all.length, step = Math.max(1, Math.floor(n / 500)), qq = [];
  for (let i = 0; i < n; i += step) qq.push({ z: invPhi((i + 0.5) / n), v: all[i] });
  const mixN = !!(A.mixed && A.eta2 >= 0.06);
  const normal = { mixed: mixN, adP: A.ad ? A.ad.p : NaN, adSampled: A.ad && A.ad.sampled ? A.ad.sampled : 0, adText: A.ad ? adVerdict(A.ad) : "", swW: A.sw && A.sw.valid ? A.sw.w : NaN, swP: A.sw && A.sw.valid ? A.sw.p : NaN, swReason: A.sw && !A.sw.valid ? A.sw.reason || "" : "", mean: A.gMean, sd: A.overallSd };
  // 盒鬚圖
  const five = (lab, vals) => ({ lab, n: vals.length, min: vals[0] || 0, max: vals[vals.length - 1] || 0, med: quant(vals, 0.5) || 0, q1: quant(vals, 0.25) || 0, q3: quant(vals, 0.75) || 0, out: false });
  let box;
  if (pick.boxBy === "group") {
    box = A.groups.map((g) => five(g.g, A.rows.filter((r) => r.group === g.g).map((r) => r[m]).filter((v) => v != null && isFinite(v)).sort((a, b) => a - b)));
  } else if (pick.boxBy === "pad") {
    const pm = new Map();
    for (const r of A.rows) { if (r[m] == null || !isFinite(r[m])) continue; let a = pm.get(r.pad); if (!a) pm.set(r.pad, (a = [])); a.push(r[m]); }
    box = [];
    for (const [p, vals] of pm.entries()) if (vals.length >= 3) { vals.sort((a, b) => a - b); box.push({ lab: p, n: vals.length, min: vals[0], max: vals[vals.length - 1], med: quant(vals, 0.5), q1: quant(vals, 0.25), q3: quant(vals, 0.75), out: false }); }
    box = box.slice(0, 30);
  } else box = A.byBoard.map((b) => ({ lab: b.board, n: b.n, min: b.min, max: b.max, med: b.med, q1: b.q1, q3: b.q3, out: A.xOut.has(b.board) }));
  // 焊墊 Ppk 排行（前 15）
  const V = advAnalyze(S, A);
  const padCpk = { total: V.padCpk.length, below133: V.padCpk.filter((p) => p.cpk < 1.33).length, top: V.padCpk.slice(0, 15).map((p) => ({ pad: p.pad, cpk: p.cpk, mean: p.mean, sd: p.sd, group: p.group })) };
  // 分側 PPM／DPMO：逐列用該群組的規格，與總覽的超規 % 同一個算法
  const specOfRow = (r) => specOfGroup(S, r.group, m), srows = S.rows.filter((r) => inScopeS(r));
  const sided = formatSidedPpmBlock(computeSidedPpmBlock(srows, null, m, { boards: [...new Set(srows.map((r) => r.board))], specFor: specOfRow }), fmtPpm);
  // Ca–Pp 四象限：單一元件時依焊墊、單一群組時依元件、全部時依群組
  const keyFn = S.comp ? (r) => r.pad || r.pin || "焊墊" : S.group && S.group !== "ALL" ? (r) => compKeyOf(r) : (r) => r.group;
  const unit = S.comp ? "焊墊" : S.group && S.group !== "ALL" ? "元件" : "群組";
  const cacp = calcCaCpQuadrant(A.rows, m, A.sp, keyFn, specOfRow);
  // 滑動視窗 Ppk
  const roll = calcRollingCpkByGroup(A.rows, A.boards, m, specOfRow, pick.win || 5);
  return { metric: m, qq, normal, boxBy: pick.boxBy || "board", box, padCpk, sided, cacp, cacpUnit: unit, roll };
}

/** 問題偵測的延伸：高度×面積散佈圖、X̄ 與 P′ 越界板對照、失效模式交叉比對、多視角診斷（板×實體不良矩陣、分層分布、製程因素關聯）。
 *  與現行版「問題偵測 → 交叉驗證／多視角診斷」同一組函式。pick：{ metric, matrixBy, boxBy, factor } */
function computeIssueExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S);
  // 散佈圖：範圍內有高度與面積的焊墊；正常點最多約 1500 點，不良點全畫（與現行版相同）
  const hv = S.heightUnit === "unknown" ? [] : S.rows.filter((r) => inScopeS(r) && r.height != null && r.area != null), step = Math.max(1, Math.floor(hv.length / 1500));
  // okIds／badIds：與 ok／bad 同順序的 [板號, 焊墊]，供提示與點選開到該焊墊
  const ok = [], bad = [], okIds = [], badIds = [], cl = clsOf(S);
  hv.forEach((r, i) => { if (i % step && !cl(r).length) return; const b = cl(r).length; (b ? bad : ok).push([r.area, r.height]); (b ? badIds : okIds).push([String(r.board), String(r.pad)]); });
  const disc = scatterDisplayDisclosure(hv.length, ok.length + bad.length);
  const scatter = { ok, bad, okIds, badIds, n: hv.length, rHA: A.msa && !A.msa.derived ? A.rHA : NaN, derived: !!(A.msa && A.msa.derived), disclosure: disc ? disc.text : "" };
  const xo = [...A.xOut], overlap = { both: xo.filter((b) => A.pOut.has(b)), xOnly: xo.filter((b) => !A.pOut.has(b)), pOnly: [...A.pOut].filter((b) => !A.xOut.has(b)), metric: A.m };
  // 失效模式交叉比對：全板問題清單的 meta.modes
  const full = setScope(run, { group: "ALL", comp: null, from: scope.from, to: scope.to }, { metric: pick.metric });
  const F = issuesOf(full.rows), modes = (F.meta && F.meta.modes) || [];
  const ev = (e, ok) => ({ ok, kind: crossEvidenceKind({ d: e.d, txt: e.txt, st: ok ? "ok" : "na" }), d: e.d, txt: e.txt, ref: (e.ref || []).slice(0, 4) });
  const fm = modes.map((m) => ({ name: m.name, verdict: m.verdict, rules: m.rules || [], dims: m.dims || [], cause: m.cause || "", key: m.key || "", need: m.need || "", evidence: [...(m.sup || []).map((e) => ev(e, true)), ...(m.con || []).map((e) => ev(e, false))], con: (m.con || []).length }));
  // 多視角診斷（回到原本範圍）
  setScope(run, scope, { metric: pick.metric });
  const M = buildDiagnosticModel(S, { metric: pick.metric, matrixBy: pick.matrixBy, boxBy: pick.boxBy, factor: pick.factor });
  const boards = M.boards.slice(0, 40), ents = M.entities.slice(0, 25);
  const matrix = ents.map((e) => ({ label: e.label, cells: boards.map((b) => { const c = M.cells.get(b) && M.cells.get(b).get(e.key); return c ? { n: c.n, bad: c.bad, rate: c.rate, missing: c.missing, noSpec: c.noSpec, partial: c.partial } : null; }) }));
  const diag = {
    boardsTotal: M.boards.length, entitiesTotal: M.entities.length, boards, matrix,
    box: M.box.slice(0, 25).map((b) => ({ label: b.label, n: b.n, boards: b.boards, lo: b.lo, q1: b.q1, med: b.med, q3: b.q3, hi: b.hi, out: b.out.length })), boxTotal: M.box.length,
    factorLabel: FACT[M.factor] ? FACT[M.factor].label : M.factor, factors: M.factors.map((p) => ({ board: p.board, group: p.group, x: p.x, y: p.y, n: p.n })), factorComparable: M.factorComparable,
    missingMetric: M.missingMetric, missingFactor: M.missingFactor, missingStroke: M.missingStroke, missingBox: M.missingBox, matrixBy: M.by, boxBy: M.boxBy, factor: M.factor,
  };
  return { scatter, overlap, fm, diag };
}

/** 範圍內可選的元件（位號），依元件群組篩選 */
export function compsOf(run, group) {
  return scopeParts(run.rows).list.filter((p) => !group || group === "ALL" || p.groups.includes(group)).map((p) => ({ key: p.key, label: p.label }));
}
/** 單一元件範圍的顯示名稱（位號，多子板時附子板） */
export function compLabel(run, key) {
  const p = key ? scopeParts(run.rows).byKey.get(key) : null;
  return p ? p.label : "";
}

/** 製程跡象：面積比×轉移效率、開孔方向、二維偏移靶心、板面 X／Y 剖面、刮刀前後、擦拭週期、對位分解、LISA、形貌、停線時效、關係圖。
 *  與現行版「製程跡象」頁同一組函式（advAnalyze、calc*、relChartData）。pick：{ metric, bins, alignBoard, rel } */
function computeDeepExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric, relChart: pick.rel || "specScatter" });
  const A = analyze(S);
  S.A = A;
  const V = advAnalyze(S, A), m = A.m, rows = A.rows;
  // 面積比 × 轉移效率：只畫開孔幾何為真實值的焊墊
  const vs = S.specs.volume, vTgt = specTgtFallback(vs, 100);
  const arReal = V.arPads.filter((p) => !p.assumed);
  const ar = {
    pads: arReal.map((p) => ({ group: p.group, pad: p.pad, ar: p.ar, te: p.te, cv: p.cv, thk: p.thk, level: arPadLevel(p, vTgt) })),
    nEst: V.arPads.length - arReal.length,
    srcs: [...new Set(arReal.map((p) => p.ap.src))],
    single: new Set(arReal.map((p) => Math.round(p.ar * 100))).size <= 1,
    lsl: hasLsl(vs) ? vs.lsl : null, usl: hasUsl(vs) ? vs.usl : null, tgt: vTgt,
    groups: V.arGroups.map((g) => ({ g: g.g, n: g.n, nGeo: g.nGeo, allAssumed: !!g.allAssumed, shape: g.shape, apL: g.apL, apW: g.apW, src: g.src, thk: g.thk, ar: g.ar, asp: g.asp, vol: g.vol, te: g.te, cv: g.cv, ...arGroupVerdict(g, vTgt) })),
  };
  const orient = calcApertureOrientation(rows, m, S.sqDir === "X" ? "X" : "Y", { stencilUm: S.stencil || 120});
  const bull = calcOffsetEllipse(rows, S.specs);
  const bins = Math.max(4, Math.min(20, Number(pick.bins) || 10));
  const prof = calcBoardProfileXY(rows, m, { bins });
  // 刮刀前／後：平均與 95% 信賴區間（與現行版相同算法）
  const sk = V.stroke, ci = (arr) => (arr && arr.length ? 1.96 * sd(arr) / Math.sqrt(arr.length) : NaN);
  const stroke = sk ? { labels: V.strokeLabel, fromField: !!V.strokeFromField, ma: sk.ma, mb: sk.mb, ea: ci(V.odd), eb: ci(V.even), t: sk.t, df: sk.df, p: sk.p, why: "" } : { labels: V.strokeLabel || [], fromField: !!V.strokeFromField, why: V.strokeWhy || "", ma: NaN, mb: NaN, ea: NaN, eb: NaN, t: NaN, df: NaN, p: NaN };
  const W = V.wipe;
  const wipe = { N: W.N, p: W.p, first: W.first, rows: W.rows.map((w) => ({ k: w.k, mean: w.mean, p: w.p })) };
  // 對位分解：每板平移、旋轉、伸縮；選定板的偏移向量
  const flagA = (a) => [Math.max(Math.abs(a.tx), Math.abs(a.ty)) > 25 ? "平移" : "", a.rotEdge > 20 ? "旋轉" : "", a.strEdge > 20 ? "伸縮" : ""].filter(Boolean);
  const alignRows = V.align.map((a) => ({ board: a.board, tx: a.tx, ty: a.ty, thDeg: a.thDeg, ex: a.ex, ey: a.ey, resid: a.resid, noCoords: !!a.noCoords, xc: a.xc, yc: a.yc, tags: flagA(a) }));
  const ab = alignRows.find((a) => a.board === pick.alignBoard) || alignRows.find((a) => a.tags.length) || alignRows[0] || null;
  const lim = (sp) => (sp ? (hasUsl(sp) ? Math.abs(sp.usl) : hasLsl(sp) ? Math.abs(sp.lsl) : Infinity) : Infinity);
  const offLim = Math.min(lim(S.specs.offx), lim(S.specs.offy));
  const vec = ab && !ab.noCoords ? S.rows.filter((r) => r.board === ab.board && inScopeS(r) && r.offx != null && r.offy != null && realXY(r)).map((r) => ({ x: r.x, y: r.y, dx: r.offx, dy: r.offy, bad: Math.hypot(r.offx, r.offy) > offLim })) : [];
  const align = { rows: alignRows, board: ab ? ab.board : null, vec };
  // LISA 空間群聚
  let lisa;
  if (!hasValidSpatialXY(rows, hasSpatialXY)) lisa = { valid: false, reason: spatialChartUnavailableText().long };
  else {
    const sa = A.spatialAutocorr || { valid: false, reason: "有效座標數不足" };
    lisa = sa.valid ? { valid: true, moranI: sa.moranI, zScore: sa.zScore, pPerm: sa.pPerm ?? null, sig: !!sa.isSignificant, comp: sa.coordLevel === "comp", counts: sa.counts, pts: (sa.lisa || []).map((p) => ({ x: p.x, y: p.y, quad: p.quad, pad: String(p.pad ?? "") })) } : { valid: false, reason: sa.reason || spatialChartUnavailableText().long };
  }
  // 形貌指標（與現行版相同：範圍內全部量測列）
  const R = S.rows;
  const col = (k) => R.filter((r) => r[k] != null && isFinite(r[k])).map((r) => r[k]);
  const bm = col("bridgemargin"), pk = col("peaking"), cp = col("coplanarity"), cv = col("coverage");
  const morph = {
    has: bm.length + pk.length + cp.length + cv.length > 0, nBm: bm.length, nPk: pk.length,
    minBm: bm.length ? Math.min(...bm) : NaN, maxPk: pk.length ? Math.max(...pk) : NaN, avgCp: cp.length ? mean(cp) : NaN, avgCv: cv.length ? mean(cv) : NaN,
    bad: R.filter((r) => (r.bridgemargin != null && r.bridgemargin < 35) || (r.peaking != null && r.peaking > 25))
      .sort((a, b) => (a.bridgemargin ?? 100) - (b.bridgemargin ?? 100) || (b.peaking ?? 0) - (a.peaking ?? 0)).slice(0, 15)
      .map((r) => ({ board: r.board, pad: r.pad, group: r.group, bm: r.bridgemargin ?? null, pk: r.peaking ?? null, cp: r.coplanarity ?? null, cv: r.coverage ?? null })),
  };
  // 停線時效
  const pr = A.pauseDecay || analyzePauseDecay(S.rows, S.pauseThreshold || 15);
  const na = !pr || pr.applicable === false || (!pr.hasPause && Boolean(pr.reason));
  const pause = na ? { applicable: false, reason: pr && pr.reason ? pr.reason : "無足夠時間戳記資料", has: false, events: [] } : { applicable: true, has: !!pr.hasPause, drop: pr.avgVolumeDropPct, safe: pr.safeDwellLimitMin, action: pr.recommendedAction || "", events: (pr.events || []).map((e) => ({ prev: e.prevBoard, post: e.postBoard, min: e.pauseDurationMin })) };
  // 關係圖
  const D = relChartData(S, normalizeRel(pick.rel));
  const rel = D.empty ? { kind: normalizeRel(pick.rel), empty: D.empty } : D.kind === "specScatter"
    ? { kind: D.kind, sub: D.sub, msg: D.msg, ok: D.okPts.map((p) => [p.x, p.y]), bad: D.badPts.map((p) => [p.x, p.y]), okIds: D.okPts.map((p) => [String(p.r.board), String(p.r.pad)]), badIds: D.badPts.map((p) => [String(p.r.board), String(p.r.pad)]) }
    : { kind: D.kind, sub: D.sub, msg: D.msg, dims: D.dims, dimLabels: D.dimLabels, series: D.series.map((e) => ({ label: e.label, bad: !!e.bad, raw: e.raw, data: e.data })) };
  return { metric: m, unit: metricUnit(m, S), ar, orient, bull, prof, bins, stroke, wipe, align, lisa, morph, pause, rel };
}
const normalizeRel = (k) => (k === "parallel" || k === "radar" ? k : "specScatter");

/** 範圍內的統計異常點清單（前 100 筆）與板號×元件群組不良矩陣，與現行版「統計異常點」頁同一組函式 */
function computeStatsListRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  S.A = analyze(S);
  const data = buildStatsData(S), pfm = passFailMatrix(S);
  return {
    total: data.length,
    list: data.slice(0, 100).map((d) => ({ board: d.board, refdes: d.refdes, pad: d.pad, group: d.group, metric: d.metric, value: d.value, mean: d.mean, sd: d.sd, z: d.z, rule: d.rule })),
    pfm: { groups: pfm.groups, totalN: pfm.totalN, totalD: pfm.totalD, rate: pfm.overallRate, boards: pfm.matrix.map((b) => ({ board: b.board, total: b.total, defects: b.defects, rate: b.rate, cells: pfm.groups.map((g) => ({ d: b.groups[g].d, n: b.groups[g].n })) })), groupTotals: pfm.groups.map((g) => ({ d: pfm.groupTotals[g].d, n: pfm.groupTotals[g].n, rate: pfm.groupTotals[g].rate })) },
  };
}

const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

/** 鋼板開孔修改建議（DFM）與印刷機閉環補償：全板計算，與現行版「改善與實驗 → 開孔建議」同一組函式（dfmTable、calcPrinterCorrection） */
function computeDfmRaw(run) {
  const { rows } = setScope(run, FULL, {});
  const A = analyze(S);
  S.A = A;
  const F = issuesOf(rows);
  S.F = F;
  const D = dfmTable(S);
  const pads = F.filter((x) => x.cat === "焊墊位置").map((x) => ({ title: x.title, facts: [...x.facts] }));
  const pc = A.printerCorr || calcPrinterCorrection(S.rows);
  return {
    stencil: S.stencil, step: !!(S.step && S.step.on),
    rows: D.map((x) => ({ g: x.g, geomAssumed: !!x.geomAssumed, apDim: x.geomAssumed ? "—" : x.ap.shape === "round" ? "Ø" + fmtN(x.ap.L, 3) : fmtN(x.ap.L, 3) + "×" + fmtN(x.ap.W, 3), apSrc: x.geomAssumed ? "未提供尺寸" : x.ap.src, thk: x.thk, ar: x.ar, asp: x.asp, te: x.te, cv: x.cv, cpk: x.cpk, ppm: x.ppm, lvl: x.lvl, score: x.score, sc: { ...x.sc }, acts: x.acts.map((a) => ({ act: a.act, why: a.why, exp: a.exp })) })),
    pads,
    pc: pc && pc.valid ? { valid: true, boards: [...pc.evaluatedBoards], damping: pc.damping, dx: pc.correction.offsetX_um, dy: pc.correction.offsetY_um, dt: pc.correction.offsetTheta_deg, clean: !!pc.stencilCleaning.triggerClean, apply: pc.actionRecommended === "APPLY_ON_NEXT_BOARD" } : { valid: false },
  };
}
const fmtN = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "—");

/** 讀入回焊後檢查（AOI）結果；格式與現行版相同 */
export function aoiFromText(text) { return parseAOI(text); }
/** 示範用 AOI 結果（與現行版「載入範例」相同） */
function aoiSampleRaw(run) { setScope(run, FULL, {}); return parseAOI(sampleAOI(S)); }
/** SPI × AOI 關聯：全板，與現行版同一個 aoiCorr() */
function computeAoiRaw(run, aoi, metric, bw) {
  setScope(run, FULL, {});
  const ms = run.metrics.filter((k) => k !== "offx" && k !== "offy");
  const m = ms.includes(metric) ? metric : ms.includes("volume") ? "volume" : ms[0];
  const ac = aoiCorr(S, aoi, m, Math.max(1, +bw || 10));
  const boardsA = [...new Set(aoi.map((a) => a.board))].slice(0, 5), boardsS = [...new Set(S.rows.map((x) => x.board))].slice(0, 5);
  return { metric: m, metrics: ms, bw: Math.max(1, +bw || 10), aoiN: aoi.length, spec: fmtSpecSpan(S.specs[m]), sampleA: boardsA, sampleS: boardsS, ...JSON.parse(JSON.stringify({ ...ac, welch: ac.welch ? { p: ac.welch.p } : null })) };
}

/** 印刷參數實驗（DOE）：各因子主效應、參數組合排序與雙因子交互作用，與現行版同一個 doeAnalyze() */
function computeDoeRaw(run, resp) {
  setScope(run, FULL, {});
  const r = RESP[resp] ? resp : "vol";
  const D = doeAnalyze(S, r);
  const resps = Object.entries(RESP).map(([k, v]) => [k, v.label]);
  if (!D) return { resp: r, resps, none: true };
  const fl = (k) => (FACT[k] ? FACT[k].label : k), fu = (k) => (FACT[k] ? FACT[k].unit : "");
  return {
    resp: r, resps, none: false, n: D.n, respLabel: RESP[r].label, facs: D.facs.map((k) => ({ k, label: fl(k), unit: fu(k) })),
    eff: D.eff.map((e) => ({ k: e.k, label: fl(e.k), unit: fu(e.k), lv: [...e.lv], means: [...e.means], effect: e.effect, p: e.p })),
    combos: D.combos.map((c) => ({ fv: D.facs.map((k) => `${fl(k)} ${c.fv[k]} ${fu(k)}`).join("、"), n: c.n, vol: c.vol, cv: c.cv, def: c.def })),
    inter: !D.interaction || D.interaction.insufficient ? { insufficient: true, reason: (D.interaction && D.interaction.reason) || "有效因子不足 2 個，無法繪製雙因子交互作用圖" }
      : { insufficient: false, pairs: D.interaction.pairs.map((p) => ({ a: fl(p.a), ua: fu(p.a), b: fl(p.b), ub: fu(p.b), levelsA: [...p.levelsA], series: p.series.map((s) => ({ levelB: s.levelB, means: [...s.means] })), F: p.F, p: p.p, significant: !!p.significant, noTestReason: p.noTestReason || "" })) },
  };
}
/** DOE 示範回合（與現行版「載入 DOE 範例回合」相同的資料） */
export function doeSampleRun() { return makeRun("DOE · 印刷參數 2³ 全因子", sampleData({ variant: "DOE" }), BASE_METRICS, {}, true); }

/** 量測系統分析（GR&R）：重複量測檔，與現行版同一個 grrAnalyze()；公差取目前回合的規格 */
export function grrFromText(text) { return parseGRR(text); }
function grrSampleRaw(run) { setScope(run, FULL, {}); return parseGRR(sampleGRR(S)); }
function computeGrrRaw(run, grr, metric) {
  setScope(run, FULL, {});
  const m = grr.metrics.includes(metric) ? metric : grr.metrics[0];
  const sp = S.specs[m], tol = sp && hasTwoSpec(sp) ? sp.usl - sp.lsl : NaN;
  const R = grrAnalyze(grr.rows, m, tol);
  return { metric: m, metrics: [...grr.metrics], tol, ...JSON.parse(JSON.stringify(R)) };
}

/** 匯出檔：與現行版各匯出按鈕同一份內容（render/export-data.mjs、reportMdFile）。
 *  kind：iss-md／iss-csv／iss-xlsx／stats-csv／board-csv／def-csv／rep-md 隨分析範圍；dfm-csv／dfm-md／correction-json 為全板；cmp-md 用 opts.cmp 的兩個回合（全板）。
 *  opts：{ metric, src（來源紀錄的工單）, place（已套用的座標檔 {part, rev}）, runName, cmp: {a, b, metric} } */
export async function exportFile(run, scope, kind, opts = {}) {
  S.ai = opts.ai || ""; // 報告的 AI 段落與 AI 診斷報告用這個回合在新版面得到的 AI 結果
  if (kind === "cmp-md") return opts.cmp ? compareMd(opts.cmp.a, opts.cmp.b, opts.cmp.metric) : null;
  const board = kind === "dfm-csv" || kind === "dfm-md" || kind === "correction-json";
  const { rows } = setScope(run, board ? FULL : scope, { metric: opts.metric || "volume" });
  S.A = analyze(S);
  S.F = issuesOf(rows);
  // 現行版一定有目前的板（預設最差板）：PDF 的 3D 快照與 3D 快照檔都畫這一片
  const bs = S.A.boards || [];
  S.board = opts.board && bs.includes(opts.board) ? opts.board : S.A.worst ? S.A.worst.board : bs[0] || null;
  if (kind === "rep-pdf" || kind === "rep-pdf-lite") {
    // PDF 的圖表用 Chart.js 畫在畫面外；新版面平常不載入它，第一次匯出 PDF 時才載
    if (typeof window !== "undefined" && !window.Chart) {
      try { await loadScript("vendor/chart-4.4.1.umd.min.js"); } catch { await loadScript("https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js"); }
    }
    const src = opts.src || null;
    const res = await generateReportPdfBlob({ ...(kind === "rep-pdf-lite" ? { lite: true } : {}), ctx: { src, place: opts.place || null, sha: src && src.sha256 } });
    const base = pdfFileName(src);
    return { filename: kind === "rep-pdf-lite" ? base.replace(/\.pdf$/i, "_lite.pdf") : base, data: res.blob };
  }
  if (kind === "snap-3d") {
    const res = await snap3dFile(run.name);
    if (!res.ok) throw new Error("無法匯出 3D 快照：" + (res.reason || "未知錯誤"));
    const bin = atob(res.dataUrl.split(",")[1] || "");
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { filename: res.filename, data: new Blob([u8], { type: "image/png" }) };
  }
  switch (kind) {
    case "iss-md": return XP.issuesMdFile();
    case "iss-csv": return XP.issuesCsvFile();
    case "iss-xlsx": return XP.issuesXlsxFile();
    case "stats-csv": return XP.statsCsvFile();
    case "board-csv": return XP.boardStatsCsvFile(opts.src || null);
    case "def-csv": return XP.defectPadsCsvFile();
    case "dfm-csv": return XP.dfmCsvFile(dfmTable(S));
    case "dfm-md": return XP.dfmMdFile(opts.runName || run.name, dfmTable(S));
    case "correction-json": return XP.correctionJsonFile();
    case "rep-md": return reportMdFile(opts.place || null, run.name);
    case "ai-md": return aiMdFile(run.name);
    default: throw new Error("未知匯出項目：" + kind);
  }
}
export { LIFECYCLE_TEXT, browserDownload };

/** 分享資料：格式與現行版 sharePack 相同（kind spi-share v1），現行版開啟分享連結時直接讀取。
 *  鋼板檔開孔（cfg.aperture.file）不隨分享外流；新版面的回合沒有板面圖檔與來源紀錄，info 為 null。 */
export function sharePackOf(run, aoi, view) {
  const cfg = run.cfg && run.cfg.aperture && run.cfg.aperture.file ? { ...run.cfg, aperture: (({ file, ...rest }) => rest)(run.cfg.aperture) } : run.cfg;
  const el = typeof document !== "undefined" ? document.querySelector("#appVer") : null;
  return { kind: "spi-share", v: 1, created: Date.now(), app: el ? el.textContent : "", runs: [{ name: run.name, rows: run.rows, metrics: run.metrics, cfg, info: null, aoi: aoi || null }], view: { metric: view.metric, group: view.group, comp: view.comp || null, board: null, cur: 0, cmp: false } };
}

/* ---------- 3D 錫膏模擬：繪圖與側欄沿用現行版 render/view3d.mjs（同一份程式），這裡只設定狀態與板序 ---------- */
const SIM_KEYS = ["colorMode", "sim3dMode", "comp3dMode", "exag", "ghost", "bridgeWarn", "csAxis"];
function prep3d(run, scope, o) {
  const { rows } = setScope(run, scope, { metric: o.metric || "volume" });
  S.A = analyze(S);
  S.F = issuesOf(rows);
  for (const k of SIM_KEYS) if (o[k] !== undefined) S[k] = o[k];
  S.tab = "sim3d";
  const boards = S.A.boards || [];
  S.board = o.board && boards.includes(o.board) ? o.board : S.A.worst ? S.A.worst.board : boards[0] || null;
  if (S.selectedPad && S.selectedPad.board !== S.board) S.selectedPad = null;
  return { board: S.board, boards: [...boards], worst: S.A.worst ? S.A.worst.board : null };
}
/** 第一次顯示：載入 three.js、建立場景並畫出目前板（與現行版切到「3D 模擬」頁相同） */
export async function show3d(run, scope, o) {
  try { await ensureThree(); } catch { /* 載不到時由 render3D 顯示原因 */ }
  const r = prep3d(run, scope, o); // 載入期間其他畫面可能改過共用狀態，載完再設一次
  await render3D();
  return { ...r, ok: Boolean(T3.ok) };
}
/** 換板、著色、外觀等設定改變：只重建場景 */
export function rebuild3d(run, scope, o) {
  const r = prep3d(run, scope, o);
  if (T3.ok) build3D();
  return { ...r, ok: Boolean(T3.ok) };
}
/** 剖面切換 X／Y 軸：只重畫剖面圖 */
export function redrawProfile(axis) {
  S.csAxis = axis;
  drawCrossSectionProfile(S.selectedPad);
}
/** 離開畫面時釋放 WebGL；下次進來重新掛上滑鼠與觸控操作 */
export function dispose3d() {
  dispose3D();
  T3._eventsBound = false;
}
/** 本板 vs 全體：各元件群組在全部板與本板的平均（與現行版「本板 vs 全體」圖同一算法） */
function boardVsAllRaw(run, scope, metric, board) {
  const { rows } = setScope(run, scope, { metric });
  const A = analyze(S), m = A.m;
  const groups = [...new Set(rows.map((r) => r.group))];
  const avg = (f) => { const v = rows.filter((r) => f(r) && r[m] != null).map((r) => r[m]); return v.length ? mean(v) : null; };
  return { metric: m, groups, all: groups.map((g) => avg((r) => r.group === g)), board: groups.map((g) => avg((r) => r.group === g && r.board === board)) };
}

/* ---------- AI 診斷：請求、串流與去識別化沿用現行版 ui/ai.mjs（aiAnalyzeStream，同一份程式） ---------- */
function prepAi(run, scope, metric) {
  const { rows } = setScope(run, scope, { metric });
  S.A = analyze(S);
  S.F = issuesOf(rows);
}
/** 目前的 AI 設定（服務商與模型，存在瀏覽器，與現行版共用） */
export function aiSetup() {
  const cfg = loadAiCfg(), act = cfg.activeProvider, meta = AI_PROVIDERS_META[act] || AI_PROVIDERS_META.openai;
  return { provider: act, label: meta.label, model: effectiveModelOf(cfg.providers[act], act) };
}
/** 經網站的 AI 服務分析：送出範圍內的統計摘要（不含原始量測值），串流回傳 */
export function runAi(run, scope, o) {
  prepAi(run, scope, o.metric);
  return aiAnalyzeStream({ anon: o.anon, runName: run.name, signal: o.signal, onStatus: o.onStatus, onText: o.onText });
}
/** 在 claude.ai 頁面內請 Claude 分析時的提示詞（與現行版相同） */
function aiPromptOfRaw(run, scope, metric) {
  prepAi(run, scope, metric);
  return aiSamplePrompt(run.name);
}
/** 送出內容預覽（與實際送出的統計摘要相同） */
function aiPreviewRaw(run, scope, metric, anon) {
  prepAi(run, scope, metric);
  return JSON.stringify(apiPayload(anon, run.name), null, 2);
}
/** 分享連結內容記錄的檢視（項目、群組、元件）：只回傳第一個回合資料裡確實有的值 */
export function viewFromShare(d, run) {
  const v = d && d.view && typeof d.view === "object" ? d.view : {};
  const has = (fn) => Boolean(run) && run.rows.some(fn);
  const group = typeof v.group === "string" && v.group !== "ALL" && has((r) => r.group === v.group) ? v.group : "ALL";
  // v10.133 以前的新版面只存位號，不是元件鍵：以位號找第一個符合的元件
  const part = run && typeof v.comp === "string" && v.comp ? scopeParts(run.rows).list.find((p) => (p.key === v.comp || String(p.comp) === v.comp) && (group === "ALL" || p.groups.includes(group))) : null;
  const comp = part ? part.key : null;
  return { metric: run && run.metrics.includes(v.metric) ? v.metric : null, group, comp };
}
/** 分享連結內容 → Run 陣列 */
export function runsFromShare(d) {
  return (d.runs || []).slice(0, SHARE_MAX_RUNS).map((r0) => {
    const mets = (Array.isArray(r0.metrics) ? r0.metrics : []).filter((m) => BASE_METRICS.includes(m));
    // 舊連結的量測列可能是修正前的板序
    const rows = orderRows(Array.isArray(r0.rows) ? r0.rows : [], mets);
    const cfg = r0.cfg && typeof r0.cfg === "object" ? r0.cfg : {};
    return makeRun("分享 · " + (r0.name || "回合"), rows, mets.length ? mets : ["volume"], cfg, Boolean(cfg.specSrc === "sample"));
  });
}

export { adminUsersList, setAdminRole, partSpecBodyCheck, aiModelOptions, checkAiModels, saveAiLimitsToServer, aiServerInfo, mdLite, checkMeta, partSpecCheck, partSpecCanon, PART_SPEC_SCHEMA, PART_SPEC_METRICS, DEF_SPECS, loadAiCfg, saveAiCfg, AI_PROVIDERS_META, effectiveModelOf, aiEffortApplies, AI_EFFORT_OPTION_TEXT, AI_SERVER_META, AI_CHECK_MODELS_BTN, aiModelSig, aiPricingLabel, fmtAiListTime, loadAiLiveModels, loadAiVerified };

/* ---------- 共用狀態 S 的隔離（健檢 M9） ----------
 * 同步的計算函式（畫面 render 期間呼叫）借用 S 算完就還原，不留下改動；
 * 只有非同步匯出與 3D 檢視會刻意保留 S。這樣匯出 PDF 等待載入的空檔裡，畫面重算不會把匯出用的狀態換掉。 */
function isolated(fn) {
  return (...args) => {
    const saved = { ...S };
    try {
      return fn(...args);
    } finally {
      for (const k of Object.keys(S)) if (!(k in saved)) delete S[k];
      Object.assign(S, saved);
    }
  };
}
export const computeView = isolated(computeViewRaw);
export const computeItem = isolated(computeItemRaw);
export const computeBinRows = isolated(computeBinRowsRaw);
export const computeDetail = isolated(computeDetailRaw);
export const computeRelations = isolated(computeRelationsRaw);
export const computeCompare = isolated(computeCompareRaw);
export const computeControlExt = isolated(computeControlExtRaw);
export const computeCapExt = isolated(computeCapExtRaw);
export const computeIssueExt = isolated(computeIssueExtRaw);
export const computeDeepExt = isolated(computeDeepExtRaw);
export const computeStatsList = isolated(computeStatsListRaw);
export const computeDfm = isolated(computeDfmRaw);
export const aoiSample = isolated(aoiSampleRaw);
export const computeAoi = isolated(computeAoiRaw);
export const computeDoe = isolated(computeDoeRaw);
export const grrSample = isolated(grrSampleRaw);
export const computeGrr = isolated(computeGrrRaw);
export const boardVsAll = isolated(boardVsAllRaw);
export const aiPromptOf = isolated(aiPromptOfRaw);
export const aiPreview = isolated(aiPreviewRaw);
/** 測試用：目前共用狀態是哪個回合、哪個量測項目（驗證同步計算不會留下改動） */
export const __sharedStateForTest = () => ({ source: S.source, metric: S.metric });
