/* 新版面的資料接口：畫面元件只呼叫這裡的函式，不直接碰統計核心的共用狀態 S。
   統計一律交給統計核心，問題數與不良 PPM 取 currentAnalysisResult()，與報告、匯出同一份。
   統計計算在 engine-calc.mjs，超過 2 萬筆時由 calc-client.mjs 送背景執行緒。
   共用狀態 S 只由 setScope 設定；同步計算以 isolated() 借用後還原（健檢 M9），只有非同步匯出與 3D 保留 S。 */
import { DEF_SPECS, PART_SPEC_METRICS, PART_SPEC_SCHEMA, S, scopeParts, analyze, compareRuns, dfmTable, parseAOI, parseGRR, sampleAOI, sampleGRR, partSpecBodyCheck, partSpecCanon, partSpecCheck, partSpecToState, sampleData } from "../core/core.mjs";
import { parsePlacement } from "../domain/measure-file.mjs";
import { GERBER, LAYOUT_LAYER_NAME, buildPartSpecsG, computePadCoverage, hpctToH, isNumLim, parseGeometryPadListCsv, rescaleHpct, safeId } from "../core/core.mjs";
import { layoutForRun, layoutShapes, layoutSummary, withLayout as putLayout } from "../domain/layout-apply.mjs";
import { DEF_ZONES, addZone, drawZone, zoneMapOf, apertureRows, editZone, zonePadCounts } from "../domain/stencil-view.mjs";
import * as XP from "../render/export-data.mjs";
import { LIFECYCLE_TEXT, browserDownload, reportMdFile } from "../next/report-export.mjs";
import { aiAnalyzeStream, aiModelOptions, checkAiModels, saveAiLimitsToServer, apiPayload, aiMdFile, aiSamplePrompt, aiServerInfo, AI_EFFORT_OPTION_TEXT, aiEffortApplies, effectiveModelOf, loadAiCfg, mdLite, saveAiCfg, AI_SERVER_META, AI_CHECK_MODELS_BTN, aiModelSig, aiPricingLabel, fmtAiListTime, loadAiLiveModels, loadAiVerified } from "../ui/ai.mjs";
import { LocalRec, RecDB, adminUsersList, setAdminRole, correctionChoices, layoutQueueError, recCheck as checkMeta, recordView, saveBytes, sha256Hex, upLayInfoText } from "../ui/records-db.mjs";
import { deepClean } from "../next/boot-share.mjs";
import { saveControlledPlacement } from "../ui/data-import.mjs";
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { diag3D, ensureThree, loadScript } from "../render/view3d.mjs";
import { createViewer } from "../render/sim3d-scene.mjs";
import { simPart, simTerrain, simView } from "../render/sim3d-view.mjs";
import { generateReportPdfBlob, snap3dFile } from "../render/problem-map.mjs";
import { pdfFileName } from "../render/print.mjs";
import { STENCIL_MAX_UM, STENCIL_MIN_UM } from "../app/trace.mts";
import { orderRows } from "../domain/board-order.mjs";
import { parseNumInput } from "../domain/num-parse.mjs";
import { loadSpiKbRules } from "../infra/kb-rules.mjs";
import { FULL, isolated, issuesOf, setScope } from "./engine-calc.mjs";
import { BASE_METRICS, apertureMapOf, tableOf, thkOk } from "./engine-read.mjs";
import { ensureIssues, readMeasure } from "./calc-client.mjs";
export { boardVsAll, compLabel, compsOf, computeAoi, computeBinRows, computeCapExt, computeCompare, computeControlExt, computeDeepExt, computeDetail, computeDfm, computeDoe, computeGrr, computeIssueExt, computeItem, mailFacts, computeNonNormal, computeRelations, computeStatsList, computeView, hasSubBoards, runFacts, spotOfPad } from "./engine-calc.mjs";
export { columnsOf, tableOf } from "./engine-read.mjs";
export { WORKER_MIN_ROWS, __setCalcWorkerFactoryForTest, calcInBackground, calcKeyOf, isBigRuns, isSlow, prepareIssues, slowError, waitLonger } from "./calc-client.mjs";
// 製程知識庫規則由基礎設施層下載（統計核心不做網路讀取，健檢 M12）
loadSpiKbRules();

const clone = (o) => JSON.parse(JSON.stringify(o));
let nextId = 1;

/** 沒有給規格的回合用內建示範規格；高度 µm 的界限由高度 % 依本回合鋼板厚度換算，與「鋼板設定」改厚度同一個公式 */
function demoSpecs(stencil) {
  const specs = clone(DEF_SPECS);
  specs.height = hpctToH(specs.hpct, stencil);
  return specs;
}
function makeRun(name, rows, metrics, cfg, sample) {
  return { id: nextId++, name, rows, metrics, cfg: { specs: demoSpecs(cfg.stencil || 120), stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5, ...(sample && !cfg.specSrc ? { specSrc: "sample" } : {}), ...cfg }, sample };
}

/** 內建範例：與現行版「載入範例資料」相同的兩個回合 */
export function sampleRuns() {
  return [
    makeRun("試產 1 · 鋼板 V1", sampleData(), BASE_METRICS, { step: DEF_ZONES() }, true),
    makeRun("試產 2 · V2 BGA 加大＋奈米塗層", sampleData({ variant: "B" }), BASE_METRICS, { aperture: { groups: { "U2 BGA": { red: -8 } } }, wipe: 3, step: DEF_ZONES() }, true),
  ];
}

/** 分享連結最多還原幾個回合（與介面同時開啟的回合上限一致） */
const SHARE_MAX_RUNS = 6;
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
  // 板面圖檔（Gerber）的開孔是依舊的量測列與座標對出來的，重讀後要重新套用，不能沿用
  const { file: _file, ...ap } = pc.aperture || {};
  cfg.aperture = { ...clone(ap), groups };
  if (pc.geometryPads != null) cfg.geometryPads = clone(pc.geometryPads);
  else if (next.cfg.geometryPads == null) delete cfg.geometryPads;
  const prevThk = Number(pc.stencil), optThk = Number(stencilOpt);
  cfg.stencil = thkOk(prevThk) ? prevThk : next.cfg.stencil;
  const run = { ...next, cfg };
  delete run._slices;
  return thkOk(optThk) && optThk !== cfg.stencil ? withStencil(run, optThk) : run;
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
  const t = await readMeasure(bytes, { name: rec.name, side: rec.side, vendor: rec.vendor, thk, place, heightUnit: opt.heightUnit, decimalSep: opt.decimalSep, dateOrder: opt.dateOrder, aperture: opt.aperture, geometryPads: opt.geometryPads, apertures: opt.apertures });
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
  const place = opt.place || null;
  const thk = Number(opt.stencil);
  const t = await readMeasure(bytes, { name, side: opt.side || "", vendor: "", thk, place, heightUnit: opt.heightUnit, decimalSep: opt.decimalSep, dateOrder: opt.dateOrder, columns: opt.columns, aperture: opt.aperture, geometryPads: opt.geometryPads, apertures: opt.apertures });
  // specSrc 明確寫入：分享連結與匯出都看這個欄位，缺了會被當成沒有規格
  const run = makeRun(base, t.rows, t.metrics, { specSrc: "sample", ...apertureCfgOf(opt), ...(thkOk(thk) ? { stencil: thk } : {}) }, false);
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
    sizeKinds: R.sizeKinds, wRange: R.wRange, dRange: R.dRange,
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
/** 在板圖上框出的範圍（mm）；i 為 null 時新增一個區域。太小（誤觸）時回原回合 */
export function withZoneDrawn(run, i, rect) { let ok = false; const next = withStepEdit(run, (st) => { ok = drawZone(st, i, rect); }); return ok ? next : run; }
/** 框選用的板圖（位置、範圍、各區域矩形） */
export function zoneMap(run) { return zoneMapOf({ ...run.cfg, rows: run.rows, step: run.cfg.step || { on: false, zones: [] } }); }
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

/** 改一個元件群組的開孔設定（shape：pad／rect／round；red 線性縮減 %；L、W 指定開孔 mm）；空值清除該欄，與現行版開孔表相同。
 *  數值須在畫面宣告範圍內（red -30–60、L/W ≥0.05 mm）：超出拋錯，不寫入負開孔或假成功（批次12-A）。 */
export function withAperture(run, g, field, value) {
  if (!["shape", "red", "L", "W"].includes(field)) throw new Error(`不支援的開孔欄位：${field}`);
  const cfg = clone(run.cfg);
  cfg.aperture = cfg.aperture || { groups: {} };
  cfg.aperture.groups = cfg.aperture.groups || {};
  const c = (cfg.aperture.groups[g] = cfg.aperture.groups[g] || {});
  if (field === "shape") c.shape = value === "rect" || value === "round" ? value : "pad";
  else {
    const v = parseNumInput(value);
    if (v === null) {
      if (String(value ?? "").trim() !== "") throw new Error(field === "red" ? "線性縮減 % 要填 -30–60 的數值" : "指定開孔 L／W 要填 ≥0.05 mm 的數值");
      delete c[field];
    } else if (field === "red" && (v < -30 || v > 60)) throw new Error("線性縮減 % 要在 -30–60 之間");
    else if (field !== "red" && v < 0.05) throw new Error("指定開孔 L／W 要 ≥0.05 mm");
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
  if (!Array.isArray(j.parts)) throw new Error("料號清單格式不正確");
  return j.parts.map((x) => ({ part: String(x.part || ""), rev: String(x.rev || ""), side: String(x.side || ""), n: Number(x.n) || 0 }));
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
  return { parsed: p, layer: p.layerGuess || GERBER.gerberLayerFromName(name) || "", side: p.sideGuess || "", info: upLayInfoText(p), warnings: p.warnings || [] };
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

/** 回合比較的 Markdown（與現行版「試產回合比較報告」同一份內容） */
function compareMd(runA, runB, metric) {
  const full = { group: "ALL", comp: null, from: 1, to: 0 };
  const sigA = setScope(runA, full, {}).sig;
  const sa = { ...S }, FA = issuesOf(sa.rows, sigA, sa);
  const sigB = setScope(runB, full, {}).sig;
  const sb = { ...S }, FB = issuesOf(sb.rows, sigB, sb);
  const m = runA.metrics.includes(metric) && runB.metrics.includes(metric) ? metric : "volume";
  return XP.compareMdFile({ ra: runA, rb: runB, R: compareRuns(sa, sb, m), FA, FB }, m);
}

/** 讀入回焊後檢查（AOI）結果；格式與現行版相同 */
export function aoiFromText(text) { return parseAOI(text); }
/** 示範用 AOI 結果（與現行版「載入範例」相同） */
function aoiSampleRaw(run) { setScope(run, FULL, {}); return parseAOI(sampleAOI(S)); }
/** DOE 示範回合（與現行版「載入 DOE 範例回合」相同的資料） */
export function doeSampleRun() { return makeRun("DOE · 印刷參數 2³ 全因子", sampleData({ variant: "DOE" }), BASE_METRICS, {}, true); }

/** 量測系統分析（GR&R）：重複量測檔，與現行版同一個 grrAnalyze()；公差取目前回合的規格 */
export function grrFromText(text) { return parseGRR(text); }
function grrSampleRaw(run) { setScope(run, FULL, {}); return parseGRR(sampleGRR(S)); }
/** 匯出檔：與現行版各匯出按鈕同一份內容（render/export-data.mjs、reportMdFile）。
 *  kind：iss-md／iss-csv／iss-xlsx／stats-csv／board-csv／def-csv／rep-md 隨分析範圍；dfm-csv／dfm-md／correction-json 為全板；cmp-md 用 opts.cmp 的兩個回合（全板）。
 *  opts：{ metric, src（來源紀錄的工單）, place（已套用的座標檔 {part, rev}）, runName, cmp: {a, b, metric} } */
export async function exportFile(run, scope, kind, opts = {}) {
  const board = kind === "dfm-csv" || kind === "dfm-md" || kind === "correction-json";
  // B18：大量資料的問題清單先在背景算好；要在寫入共用狀態 S 之前等完，等待期間畫面會借用 S
  if (kind === "cmp-md") { if (opts.cmp) for (const r of [opts.cmp.a, opts.cmp.b]) await ensureIssues(r, FULL); }
  else await ensureIssues(run, board ? FULL : scope);
  // F06/C10：AI 結論帶產生時 scopeKey/範圍/metric/模型/時間戳記進報告與匯出，不用匯出當下設定冒充
  const aiEntry = opts.ai && typeof opts.ai === "object" && opts.ai.text ? opts.ai : null;
  const aiStamp = aiEntry ? `（產生時範圍：${aiEntry.scopeLabel || aiEntry.scopeKey}；項目：${aiEntry.metric}；模型：${aiEntry.model}；產生時間：${new Date(aiEntry.at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })}）` : "";
  S.ai = aiEntry ? `${aiStamp}\n\n${aiEntry.text}` : (typeof opts.ai === "string" ? opts.ai : "");
  if (kind === "cmp-md") return opts.cmp ? compareMd(opts.cmp.a, opts.cmp.b, opts.cmp.metric) : null;
  const { rows, sig } = setScope(run, board ? FULL : scope, { metric: opts.metric || "volume" });
  S.runPart = (opts.src && opts.src.part) || ""; // 規格料號與這筆紀錄的料號不同時，匯出檔要寫明
  S.A = analyze(S);
  S.F = issuesOf(rows, sig);
  // 現行版一定有目前的板（預設最差板）：PDF 的 3D 快照與 3D 快照檔都畫這一片
  const bs = S.A.boards || [];
  S.board = opts.board && bs.includes(opts.board) ? opts.board : S.A.worst ? S.A.worst.board : bs[0] || null;
  if (kind === "rep-pdf" || kind === "rep-pdf-lite") {
    // PDF 的圖表用 Chart.js 畫在畫面外；新版面平常不載入它，第一次匯出 PDF 時才載
    if (typeof window !== "undefined" && !window.Chart) {
      try { await loadScript("vendor/chart-4.4.1.umd.min.js"); } catch { await loadScript("https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js", 2500, "sha512-CQBWl4fJHWbryGE+Pc7UAxWMUMNMWzWxF4SQo9CgkJIN1kx6djDQZjh3Y8SZ1d+6I+1zze6Z7kHXO7q3UyZAWw=="); }
    }
    const src = opts.src || null;
    const res = await generateReportPdfBlob({ ...(kind === "rep-pdf-lite" ? { lite: true } : {}), ctx: { src, place: opts.place || null, sha: src && src.sha256, readNotes: run.readNotes } });
    const base = pdfFileName(src);
    const out = { filename: kind === "rep-pdf-lite" ? base.replace(/\.pdf$/i, "_lite.pdf") : base, data: res.blob };
    // C6：部分章節產生失敗不得包裝成完整成功——缺漏清單進 note，匯出訊息會顯示
    const notes = [];
    if (res.missingParts && res.missingParts.length) notes.push(`報告缺少 ${res.missingParts.length} 個部分（${res.missingParts.join("、")}），未包含在 PDF 內`);
    if (res.missingGlyphs && res.missingGlyphs.length) notes.push(`有 ${res.missingGlyphs.length} 個字元以圖片補上`);
    // 精簡版實際大小照實回報；超過 5 MB 明說，不保證小於 5MB
    if (kind === "rep-pdf-lite") notes.push(`精簡版 PDF ${(res.blob.size / 1048576).toFixed(1)} MB${res.lite && res.lite.overLimit ? "，超過 5 MB，有些信箱可能收不到" : ""}`);
    if (notes.length) out.note = notes.join("；");
    return out;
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
    case "rep-md": return reportMdFile(opts.place || null, run.name, opts.src || null);
    case "ai-md": return aiMdFile(run.name, aiEntry);
    default: throw new Error("未知匯出項目：" + kind);
  }
}
export { LIFECYCLE_TEXT, browserDownload };

/** 分享資料：格式與現行版 sharePack 相同（kind spi-share v1），現行版開啟分享連結時直接讀取。
 *  只有鋼板檔本身（cfg.aperture.file）不隨分享外流，其餘 cfg（幾何焊墊、開孔群組、料號規格
 *  資訊含備註、逐群組規格、階梯區域等）與全部量測列、AOI 都在連結裡，揭露文案見 shareDisclosureOf。
 *  板序範圍以 view.from／to 新增欄位帶入：舊連結沒有這兩個欄位（開啟為全部板），
 *  舊版開啟新連結會忽略它們（全部列本來就在連結裡），不改變既有連結相容。
 *  新版面的回合沒有板面圖檔與來源紀錄，info 為 null。 */
export function sharePackOf(run, aoi, view) {
  // B1：無規格（或料號規格缺 id）不得建立分享包，接收端會以示範規格誤判；中央閘門在此 fail-closed
  const src = run && run.cfg && run.cfg.specSrc;
  if (src === "none" || (src === "part" && !(run.cfg.partSpec && run.cfg.partSpec.id))) throw new Error("此回合尚未套用規格，不能建立分享連結；請先套用料號規格");
  const cfg = run.cfg && run.cfg.aperture && run.cfg.aperture.file ? { ...run.cfg, aperture: (({ file, ...rest }) => rest)(run.cfg.aperture) } : run.cfg;
  const el = typeof document !== "undefined" ? document.querySelector("#appVer") : null;
  const from = Number.isInteger(view && view.from) && view.from > 1 ? view.from : 1;
  const to = Number.isInteger(view && view.to) && view.to > 0 ? view.to : 0;
  return { kind: "spi-share", v: 1, created: Date.now(), app: el ? el.textContent : "", runs: [{ name: run.name, rows: run.rows, metrics: run.metrics, cfg, info: null, aoi: aoi || null }], view: { metric: view.metric, group: view.group, comp: view.comp || null, from, to, board: null, cur: 0, cmp: false } };
}

/** 分享連結實際含的內容（與 sharePackOf 同一份判斷，畫面揭露用）：只列真的會隨連結出去的欄位，
 *  沒有的不宣稱有；未列名的 cfg 欄位以欄位名一併揭露，新增設定不會默默外流。scope 有板序切片時加註。 */
export function shareDisclosureOf(run, aoi, scope) {
  const cfg = (run && run.cfg) || {};
  const out = [`全部 ${(run && run.rows ? run.rows.length : 0).toLocaleString("zh-Hant")} 筆量測列`];
  if (cfg.specs || cfg.stencil != null || cfg.htol) out.push("規格與鋼板設定");
  if (Array.isArray(cfg.geometryPads) && cfg.geometryPads.length) out.push(`幾何焊墊清單 ${cfg.geometryPads.length.toLocaleString("zh-Hant")} 筆`);
  const apGroups = cfg.aperture && cfg.aperture.groups ? Object.keys(cfg.aperture.groups).length : 0;
  if (apGroups) out.push(`開孔群組設定 ${apGroups} 組`);
  const apOther = cfg.aperture ? Object.keys(cfg.aperture).filter((k) => k !== "file" && k !== "groups") : [];
  if (apOther.length) out.push(`其他開孔設定（${apOther.join("、")}）`);
  if (cfg.partSpec) { const extra=[cfg.partSpec.note?"規格備註":null,cfg.partSpec.user?"建立者":null].filter(Boolean); out.push(extra.length?`料號規格資訊（含${extra.join("與")}）`:"料號規格資訊"); }
  const specsG = cfg.specsG ? Object.keys(cfg.specsG).length : 0;
  if (specsG) out.push(`逐群組規格 ${specsG} 組`);
  const zones = cfg.step && Array.isArray(cfg.step.zones) ? cfg.step.zones.length : 0;
  if (zones) out.push(`階梯鋼板區域 ${zones} 個`);
  const covered = new Set(["specs", "stencil", "htol", "wipe", "sqDir", "specSrc", "geometryPads", "aperture", "partSpec", "specsG", "step"]);
  const other = Object.keys(cfg).filter((k) => !covered.has(k));
  if (other.length) out.push(`其他回合設定（${other.join("、")}）`);
  if (Array.isArray(aoi) && aoi.length) out.push(`AOI 結果 ${aoi.length.toLocaleString("zh-Hant")} 筆`);
  const boards = run && run.rows ? new Set(run.rows.map((r) => r.board)).size : 0;
  const from = scope && Number.isInteger(scope.from) ? Math.max(1, scope.from) : 1;
  const to = scope && Number.isInteger(scope.to) && scope.to > 0 ? Math.min(boards, scope.to) : boards;
  if (boards && (from > 1 || to < boards)) out.push(`開啟時還原目前範圍（第 ${from}–${to} 片板，共 ${boards} 片），連結仍含全部列`);
  // scope.comp 是元件鍵（JSON），畫面寫位號（有子板時含子板）；認不出時不印原始代碼
  const part = scope && scope.comp && run && run.rows ? scopeParts(run.rows).byKey.get(scope.comp) : null;
  if (scope && scope.comp) out.push(`目前選了元件${part ? ` ${part.label}` : ""}，連結仍含全部 ${(run && run.rows ? run.rows.length : 0).toLocaleString("zh-Hant")} 筆列`);
  else if (scope && scope.group && scope.group !== "ALL") out.push(`目前選了群組 ${scope.group}，連結仍含全部 ${(run && run.rows ? run.rows.length : 0).toLocaleString("zh-Hant")} 筆列`);
  out.push("鋼板檔本身不隨連結分享");
  // F07：分享是建立當下的快照，不是即時連結；之後更新不反映、舊連結不自動失效，建立前先揭露
  out.push("連結是建立當下的快照，之後資料或規格更新不會反映到此連結；要分享新內容需重新建立連結，舊連結不會自動失效，需自行撤銷");
  return out;
}

/** 開啟分享連結時的快照揭露（F07）：內容是建立當下的副本，不是即時資料。
 *  created 來自分享內容（別人給的）：不合理的值（非有限、過舊、未來）一律寫建立時間未記錄，不照單全收。 */
export function shareSnapshotNoteOf(d, now = Date.now()) {
  const created = d && typeof d === "object" ? Number(d.created) : NaN;
  const ok = Number.isFinite(created) && created > Date.UTC(2000, 0, 1) && created <= now + 86400_000;
  const when = ok ? `建立於 ${new Date(created).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })}（Asia/Taipei）` : "建立時間未記錄";
  return `這是分享連結的快照內容（${when}），不是即時資料：分享後來源資料或規格若有更新，不會反映在這裡；需要最新內容請向分享者索取新連結。`;
}

/* ---------- 3D 錫膏模擬：資料由 render/sim3d-view.mjs 產生（互動檢視、快照與 PDF 同一份），畫面在 sim3d.tsx ---------- */
/** 一片板的 3D 資料。o：{ metric（板面位置圖目前的項目，決定最差板）, board, color } */
function sim3dViewRaw(run, scope, o) {
  setScope(run, scope, { metric: o.metric || "volume" });
  return simView(S, analyze(S), o.boards || o.board, o.color);
}
/** 全板地形。o：{ boards: 板名陣列或 null（全部）, metric: volume｜height｜area, base: peer｜target } */
function sim3dTerrainRaw(run, scope, o) {
  setScope(run, scope, { metric: o.metric });
  const A = analyze(S);
  return simTerrain(S, A, o.boards || A.boards, { metric: o.metric, base: o.base });
}
/** 零件特寫。o：{ boards, comp: 零件在模型裡的位置, metric } */
function sim3dPartRaw(run, scope, o) {
  setScope(run, scope, { metric: o.metric });
  const A = analyze(S);
  return simPart(S, A, o.boards || A.boards, o.comp, o.metric);
}
/** 載入 three.js 並回傳；失敗時丟出例外，由畫面顯示原因與重試 */
export async function loadThree() {
  if (!window.THREE) await ensureThree();
  if (!window.THREE) throw new Error("3D 元件載入失敗");
  return window.THREE;
}
export { createViewer, diag3D };
/* ---------- AI 診斷：請求、串流與去識別化沿用現行版 ui/ai.mjs（aiAnalyzeStream，同一份程式） ---------- */
function prepAi(run, scope, metric) {
  const { rows, sig } = setScope(run, scope, { metric });
  S.A = analyze(S);
  S.F = issuesOf(rows, sig);
}
/** 目前的 AI 設定（服務商與模型，存在瀏覽器，與現行版共用） */
export function aiSetup() {
  const cfg = loadAiCfg(), act = cfg.activeProvider, meta = AI_PROVIDERS_META[act] || AI_PROVIDERS_META.openai;
  return { provider: act, label: meta.label, model: effectiveModelOf(cfg.providers[act], act) };
}
/** 經網站的 AI 服務分析：送出範圍內的統計摘要（不含原始量測值），串流回傳 */
export async function runAi(run, scope, o) {
  await ensureIssues(run, scope);
  prepAi(run, scope, o.metric);
  const r = await aiAnalyzeStream({ anon: o.anon, runName: run.name, signal: o.signal, onStatus: o.onStatus, onText: o.onText });
  // F06/C10：回傳實際使用的模型（備援切換後以 S.aiModel 為準），供產生時戳記
  return { ...r, model: S.aiModel || "" };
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
/** 分享連結內容記錄的檢視（項目、群組、元件、板序）：只回傳第一個回合資料裡確實有的值。
 *  舊連結沒有板序（from／to）時為全部板（1／0）；異常板序夾回板數內，起訖顛倒或非整數不套用。 */
export function viewFromShare(d, run) {
  const v = d && d.view && typeof d.view === "object" ? d.view : {};
  const has = (fn) => Boolean(run) && run.rows.some(fn);
  const group = typeof v.group === "string" && v.group !== "ALL" && has((r) => r.group === v.group) ? v.group : "ALL";
  // v10.133 以前的新版面只存位號，不是元件鍵：以位號找第一個符合的元件
  const part = run && typeof v.comp === "string" && v.comp ? scopeParts(run.rows).list.find((p) => (p.key === v.comp || String(p.comp) === v.comp) && (group === "ALL" || p.groups.includes(group))) : null;
  const comp = part ? part.key : null;
  const boards = run ? new Set(run.rows.map((r) => r.board)).size : 0;
  let from = 1, to = 0;
  if (boards && Number.isInteger(v.from) && Number.isInteger(v.to)) {
    const f = Math.min(boards, Math.max(1, v.from)), t = v.to === 0 ? boards : Math.min(boards, Math.max(1, v.to));
    if (f <= t) { from = f; to = t === boards && f === 1 ? 0 : t; }
  }
  return { metric: run && run.metrics.includes(v.metric) ? v.metric : null, group, comp, from, to };
}
/** 分享連結內容 → Run 陣列。內容來自別人：文字與欄位名稱先過濾（和匯入檔案同一個 safeId），數值必須有限 */
export function runsFromShare(d) {
  return (d.runs || []).slice(0, SHARE_MAX_RUNS).map((raw) => {
    const r0 = deepClean(raw) || {};
    const mets = (Array.isArray(r0.metrics) ? r0.metrics : []).filter((m) => BASE_METRICS.includes(m));
    // 舊連結的量測列可能是修正前的板序
    const rows = orderRows(Array.isArray(r0.rows) ? r0.rows : [], mets);
    const cfg = r0.cfg && typeof r0.cfg === "object" ? r0.cfg : {};
    // B1：分享內容來自別人，規格來源只認 sample 或 part+規格 id；未知／part 無 id 一律無規格（fail-closed）。
    // 舊連結沒有這個欄位：以前的本機檔案與範例回合都不寫 specSrc，用的是示範規格，規格值在連結裡；
    // 有帶規格值、又沒有料號規格資訊時照用並標示為示範規格，連規格值都沒有才算無規格
    if (cfg.specSrc == null && !cfg.partSpec && !cfg.specsG && cfg.specs && typeof cfg.specs === "object" && Object.keys(cfg.specs).length) cfg.specSrc = "sample";
    if (!(cfg.specSrc === "sample" || (cfg.specSrc === "part" && cfg.partSpec && cfg.partSpec.id))) { cfg.specSrc = "none"; cfg.partSpec = null; cfg.specsG = null; }
    return makeRun("分享 · " + (r0.name || "回合"), rows, mets.length ? mets : ["volume"], cfg, false); // 分享回合不是內建範例：載入別的檔案時不能跟著範例一起被移除
  });
}

export { adminUsersList, setAdminRole, partSpecBodyCheck, aiModelOptions, checkAiModels, saveAiLimitsToServer, aiServerInfo, mdLite, checkMeta, partSpecCheck, partSpecCanon, PART_SPEC_SCHEMA, PART_SPEC_METRICS, DEF_SPECS, loadAiCfg, saveAiCfg, AI_PROVIDERS_META, effectiveModelOf, aiEffortApplies, AI_EFFORT_OPTION_TEXT, AI_SERVER_META, AI_CHECK_MODELS_BTN, aiModelSig, aiPricingLabel, fmtAiListTime, loadAiLiveModels, loadAiVerified };

export const aoiSample = isolated(aoiSampleRaw);
export const grrSample = isolated(grrSampleRaw);
export const sim3dView = isolated(sim3dViewRaw);
export const sim3dTerrain = isolated(sim3dTerrainRaw);
export const sim3dPart = isolated(sim3dPartRaw);
export const aiPromptOf = isolated(aiPromptOfRaw);
export const aiPreview = isolated(aiPreviewRaw);
/** 測試用：目前共用狀態是哪個回合、哪個量測項目（驗證同步計算不會留下改動） */
export const __sharedStateForTest = () => ({ source: S.source, metric: S.metric });
