/* 新版面的計算層：依回合與範圍設定共用狀態 S，呼叫統計核心，整理成畫面要的數字。
   不碰畫面、不讀網路：主執行緒（engine.mjs，2 萬筆以下）與背景執行緒（calc-worker.mjs，超過 2 萬筆）
   執行的是這同一份程式，所以兩邊的結果逐位元相同（健檢 M10，tests/calc-worker.test.mjs）。 */
import { fmtNowUtc8, overallVerdict, scopeBoardLabel, scopeIsNarrow, scopeLabel, FACT, S, scopeParts, adVerdict, buildDiagnosticModel, clsOf, crossEvidenceKind, scatterSample, advAnalyze, analyze, boardSeriesOf, calcAcfPacf, calcCaCpQuadrant, calcNonNormalCapability, calcRollingCpkByGroup, compKeyOf, compareRuns, computeSidedPpmBlock, fmtPpm, formatSidedPpmBlock, hotellingT2, inScopeS, invPhi, minMax, padPosOf, quant, RESP, aoiCorr, calcPrinterCorrection, dfmTable, doeAnalyze, fmtSpecSpan, grrAnalyze, hasTwoSpec, analyzePauseDecay, buildStatsData, calcApertureOrientation, orientationWithinGroups, calcBoardProfileXY, calcOffsetEllipse, hasLsl, hasSpatialXY, hasUsl, hasValidSpatialXY, mean, metricUnit, passFailMatrix, realXY, sd, spatialChartUnavailableText, specOfGroup, detectIssues, updatePadCoverageState, MORPH_BRIDGE_GAP_MIN, MORPH_BRIDGE_MARGIN_MIN, MORPH_PEAKING_MAX } from "../core/core.mjs";
import { currentAnalysisResult, scopedFindings } from "../render/issues.mjs";
import { arGroupVerdict, arPadLevel, getT2BoardsData, relChartData } from "../render/advanced-data.mjs";
import { buildOverview } from "../app/overview.mts";
import { binMembers, buildItem } from "../app/item.mts";
import { buildDetail } from "../app/detail.mts";
import { buildRelations } from "../app/relations.mts";
import { buildCompare } from "../app/compare.mts";
import { tCrit95 } from "../../lib/special-fns.mjs";
import { bridgeSeverity, hasBridge, isBridgeRisk } from "../core/detect-features.mjs";
import { calcCpkVal, specTgtFallback } from "../domain/scope.mjs";
import { compSpotKey, padSpotKey, spotLabel, worstSpotKey } from "../app/spot.mts";

/** 盒鬚圖的排列：Ppk 由低到高（最差的在前），算不出 Ppk 的排最後、保持資料順序 */
const worstFirst = (a) => { const v = (b) => (Number.isFinite(b.ppk) ? b.ppk : Infinity); return [...a].sort((x, y) => { const p = v(x), q = v(y); return p === q ? 0 : p - q; }); };

const clone = (o) => JSON.parse(JSON.stringify(o));

// 回合的板、群組、元件數只由量測列決定：以 rows 參照記住，畫面每次重繪與每次切換範圍不再重掃全部列（健檢 M15）。
// 回傳的陣列凍結，呼叫端不能改到共用的結果。
const FACTS = new WeakMap();
export function runFacts(run) {
  let f = FACTS.get(run.rows);
  if (f) return f;
  const boards = new Set(), groups = new Set(), comps = new Set();
  let subBoards = false, inferred = null; // 板號是推定的：每板幾個焊墊；以前記在全域，換到別的回合仍沿用上一次匯入的結果
  for (const r of run.rows) { boards.add(r.board); groups.add(r.group); if (r.comp) comps.add(r.comp); if (r.figure != null && r.figure !== "") subBoards = true; if (r.boardInferred && !inferred) inferred = r.boardInferredN || 1; }
  f = Object.freeze({ boards: Object.freeze([...boards]), groups: Object.freeze([...groups].sort((a, b) => a.localeCompare(b, "zh-Hant", { numeric: true }))), comps: comps.size, pads: run.rows.length, inferred, subBoards });
  FACTS.set(run.rows, f);
  return f;
}

/** 有沒有連板子板（同名焊墊在不同子板是不同位置） */
export const hasSubBoards = (run) => runFacts(run).subBoards;
/** 散佈點的 [板號, 焊墊]；有子板時第三個是選取鍵，名稱分不出子板 */
const pointId = (r) => { const key = padSpotKey(r); return key !== r.pad ? [String(r.board), String(r.pad), key] : [String(r.board), String(r.pad)]; };
/** 只有焊墊名稱的統計（Ppk 排行、面積比、問題證據）點選時要開哪個位置；見 worstSpotKey */
export const spotOfPad = isolated((run, scope, metric, pad, board) => {
  if (!hasSubBoards(run)) return pad;
  const { rows } = setScope(run, scope, { metric });
  const inS = rows.filter(inScopeS), r = inS.find((x) => x.pad === pad);
  return worstSpotKey(inS, pad, metric, r ? specTgtFallback(specOfGroup(S, r.group, metric), mean(inS.filter((x) => x.pad === pad && Number.isFinite(x[metric])).map((x) => x[metric]))) : NaN, board || null);
});

// 問題清單快取：量測列 → { 設定簽章 → 問題清單 }。detectIssues 會讀規格、鋼板厚度、刮刀方向、開孔、階梯區等設定，
// 只認量測列會在改設定後沿用舊問題卡（健檢 H3），所以再以回合設定（run.cfg）與高度單位的簽章區分。
const DETECT = new WeakMap();
/* 簽章是 cfg 內容雜湊（B20）：每次依當下內容重算，cfg 原地修改也會反映；
   不以物件身分快取（原地改後簽章不更新會沿用舊問題卡），也不用全域變數傳簽章
   （跨回合交錯呼叫會取到別組的快取）——sig 由 setScope 回傳、呼叫端明確傳給 issuesOf。 */
function cfgHash(cfg) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57, n = 0;
  const mix = (str) => { n += str.length; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } };
  const seen = new Set();
  const walk = (v) => {
    if (v === null) { mix("null;"); return; }
    const t = typeof v;
    if (t === "string") { mix(`s${v.length}:`); mix(v); mix(";"); return; }
    if (t === "number" || t === "boolean" || t === "bigint") { mix(`${t[0]}${v};`); return; } // NaN/Infinity 與 null 區分
    if (t !== "object") return; // function/undefined/symbol：與 JSON 相同，不進簽章
    if (seen.has(v)) throw new TypeError("cfg 含循環參照，無法計算簽章");
    seen.add(v);
    try {
      if (Array.isArray(v)) { mix(`[${v.length};`); for (const x of v) { if (x === undefined || typeof x === "function" || typeof x === "symbol") mix("null;"); else walk(x); } mix("];"); }
      else { mix("{"); for (const k of Object.keys(v).sort()) { const x = v[k]; if (x === undefined || typeof x === "function" || typeof x === "symbol") continue; mix(`k${k.length}:`); mix(k); mix(":"); walk(x); } mix("};"); }
    } finally { seen.delete(v); }
  };
  walk(cfg);
  const hex = (h) => (h >>> 0).toString(16).padStart(8, "0");
  return `${n}|${hex(h1)}${hex(h2)}`;
}
/** 回合設定的內容簽章（cfg 內容雜湊＋高度單位）；同內容同簽章，原地改 cfg 簽章即改變 */
export function detectSig(run) {
  return `${run.heightUnit || "um"}|${cfgHash(run.cfg || {})}`;
}

/** 依回合與範圍設定現行版的共用狀態 S，回傳範圍內的量測列與板序 */
export function setScope(run, scope, extra) {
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
  Object.assign(S, clone(run.cfg), { rows, metrics: run.metrics, metric: "volume", chart: "xbars", heightUnit: run.heightUnit || "um", group: scope.group || "ALL", comp: scope.comp || null, board: null, pad: null, specSrc: run.cfg.specSrc || "sample", partSpec: run.cfg.partSpec || null, specsG: run.cfg.specsG || null, pendingVerify: false, source: run.name, sqDir: run.cfg.sqDir === "X" ? "X" : "Y", geometryPads: run.cfg.geometryPads || null, padCoverage: null, runPart: "", boardInferred: runFacts(run).inferred, boardFrom: from, boardTo: to, boardsTotal: allBoards.length, rowsTotal: run.rows.length }, extra);
  if (S.geometryPads && S.geometryPads.length) updatePadCoverageState();
  return { rows, from, to, total: allBoards.length, sig: detectSig(run) };
}

/** 依回合與範圍算出第 1 層要的全部數字。scope：{ group, comp, from, to }（板序為 1 起算、含頭尾） */
function computeViewRaw(run, scope) {
  const { rows, from, to, total, sig } = setScope(run, scope, {});
  S.A = analyze(S);
  S.F = issuesOf(rows, sig);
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

/** 第 4 層：相關矩陣、平方和佔比、分層比較、多變異圖與交叉驗證。pick：{ metric } */
function computeRelationsRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  return buildRelations(analyze(S), S);
}

/** 把問題清單放進快取；同一份量測列最多留 8 組設定的結果 */
function keepIssues(rows, F, sig) {
  F.rowsRef = rows;
  let bySig = DETECT.get(rows);
  if (!bySig) { bySig = new Map(); DETECT.set(rows, bySig); }
  if (bySig.size >= 8 && !bySig.has(sig)) bySig.delete(bySig.keys().next().value);
  bySig.set(sig, F);
  return F;
}

/** Email 轉寄用的摘要（與「1 總覽」同一份判定與問題清單）；src：雲端紀錄的料號與批號，本機檔用製程資料的 */
function mailFactsRaw(run, scope, src) {
  const { rows, sig } = setScope(run, scope, {});
  S.A = analyze(S);
  S.F = issuesOf(rows, sig);
  const res = currentAnalysisResult(), F = scopedFindings(), v = res.verdict || overallVerdict(S, F);
  const narrow = scopeIsNarrow(S) || !!scopeBoardLabel(S);
  return {
    part: (src && src.part) || "", lot: (src && src.lot) || "", run: run.name, scope: narrow ? scopeLabel(S) : "",
    verdict: v ? v.label : "—", level: v ? v.level : "", issues: F.map((x) => ({ cat: x.cat, title: x.title, level: x.lv })),
    none: S.A.stable === null ? `製程穩定性無法判定：${(S.A.xs && S.A.xs.reason) || "X̄ 圖界限不可用"}` : "這個範圍沒有偵測到問題", at: fmtNowUtc8(),
  };
}

/** 回合全板的問題清單（同一份量測列＋同一 sig 只算一次）。
 *  sig 必須由呼叫端傳入（setScope 回傳或 detectSig(run)），不讀全域，交錯呼叫不串組；
 *  st 預設目前的 S，交錯時傳 setScope 當下擷取的狀態快照，快取未命中也用該組狀態計算。 */
export function issuesOf(rows, sig, st = S) {
  if (!sig || typeof sig !== "string") throw new Error("issuesOf 需要 sig（setScope 回傳的設定簽章），不得靠全域簽章");
  if (!st || st.rows !== rows) throw new Error("issuesOf 的 st.rows 與 rows 不一致，拒絕以別組狀態計算並寫入快取");
  const bySig = DETECT.get(rows);
  return (bySig && bySig.get(sig)) || keepIssues(rows, detectIssues(st), sig);
}

/* 問題偵測在背景算好後，主執行緒的匯出、3D 與 AI 也要用，所以整份帶回主執行緒的快取。
   detectIssues 會就地改寫每列 hpct；背景改的是複製過去的列，因此把 hpct 一併帶回（無值為 NaN）。 */

/** 背景端：重新偵測並留在背景的快取，回傳可跨執行緒複製的結果 */
export const detectForTransfer = isolated((run, scope, onStage) => {
  const { rows, sig } = setScope(run, scope, {});
  const F = keepIssues(rows, detectIssues(S, onStage), sig);
  const hpct = new Float64Array(rows.length);
  for (let i = 0; i < rows.length; i++) hpct[i] = rows[i].hpct === undefined ? NaN : rows[i].hpct;
  return { F: [...F], meta: F.meta || null, hpct };
});

/** 主執行緒端：這個回合、範圍與設定的問題清單是否已算好 */
export const hasIssues = isolated((run, scope) => {
  const { rows, sig } = setScope(run, scope, {});
  const bySig = DETECT.get(rows);
  return !!(bySig && bySig.has(sig));
});

/** 主執行緒端：收下背景算好的問題清單。hpct 為 NaN 表示同步路徑會刪掉的欄位，一併刪除 */
export const acceptIssues = isolated((run, scope, { F, meta, hpct }) => {
  const { rows, sig } = setScope(run, scope, {});
  for (let i = 0; i < rows.length; i++) {
    if (Number.isNaN(hpct[i])) delete rows[i].hpct;
    else rows[i].hpct = hpct[i];
  }
  F.meta = meta;
  keepIssues(rows, F, sig);
});

/** 比較與報告：B 相對 A 的全板比較（compareRuns＋各自的問題清單），與現行版「試產比較」同一組函式 */
function computeCompareRaw(runA, runB, metric) {
  const full = { group: "ALL", comp: null, from: 1, to: 0 };
  const sigA = setScope(runA, full, {}).sig;
  const sa = { ...S }, FA = issuesOf(sa.rows, sigA, sa);
  const sigB = setScope(runB, full, {}).sig;
  const sb = { ...S }, FB = issuesOf(sb.rows, sigB, sb);
  const m = runA.metrics.includes(metric) && runB.metrics.includes(metric) ? metric : "volume";
  const R = compareRuns(sa, sb, m);
  return buildCompare(R, FA, FB, { nameA: runA.name, nameB: runB.name, metric: m, tgt: specTgtFallback(sa.specs.volume, 100) });
}

/** 第 2 層的多變量與自相關：板序 X̄ 點的 ACF／PACF（隨範圍與項目）、各板平均的 Hotelling T²（dims 為維度，用範圍內全部焊墊）。
 *  與現行版「管制圖 → 多變量／自相關」同一組函式。 */
function computeControlExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S);
  const acf = A.xs && A.xs.pts ? calcAcfPacf(boardSeriesOf(S, A)) : { insufficient: true, reason: "沒有板序資料", n: 0, acf: [], pacf: [], sigLags: [] };
  const dims = pick.dims && pick.dims.length ? pick.dims : ["area", "height"];
  const t2 = hotellingT2(getT2BoardsData(S.rows, dims), { dims });
  return { acf, t2, dims };
}

/** 第 2 層的製程能力延伸：常態機率圖、盒鬚圖、焊墊 Ppk 排行、分側 PPM／DPMO、Ca–Pp 四象限、滑動視窗 Ppk。
 *  各塊與現行版「製程能力」頁同一組函式與分組方式。pick：{ metric, boxBy: board|group|pad, win } */
function computeCapExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S), m = A.m, padPos = padPosOf(S.rows);
  // 常態機率圖：與現行版相同，最多畫約 500 點
  const all = A.rows.map((r) => r[m]).sort((a, b) => a - b), n = all.length, step = Math.max(1, Math.floor(n / 500)), qq = [];
  for (let i = 0; i < n; i += step) qq.push({ z: invPhi((i + 0.5) / n), v: all[i] });
  const mixN = !!(A.mixed && A.eta2 >= 0.06);
  const normal = { mixed: mixN, adP: A.ad ? A.ad.p : NaN, adSampled: A.ad && A.ad.sampled ? A.ad.sampled : 0, adText: A.ad ? adVerdict(A.ad) : "", swW: A.sw && A.sw.valid ? A.sw.w : NaN, swP: A.sw && A.sw.valid ? A.sw.p : NaN, swReason: A.sw && !A.sw.valid ? A.sw.reason || "" : "", mean: A.gMean, sd: A.overallSd };
  // 盒鬚圖
  const five = (lab, vals) => ({ lab, n: vals.length, min: vals.length ? vals[0] : NaN, max: vals.length ? vals[vals.length - 1] : NaN, med: vals.length ? quant(vals, 0.5) : NaN, q1: vals.length ? quant(vals, 0.25) : NaN, q3: vals.length ? quant(vals, 0.75) : NaN, out: false });
  let box, boxTotal = 0;
  if (pick.boxBy === "group") {
    box = worstFirst(A.groups.map((g) => ({ ...five(g.g, A.rows.filter((r) => r.group === g.g).map((r) => r[m]).filter((v) => v != null && isFinite(v)).sort((a, b) => a - b)), ppk: calcCpkVal(g.mean, g.sd, specOfGroup(S, g.g, m)) })));
  } else if (pick.boxBy === "pad") {
    const pm = new Map(), pos = padPos.of;
    for (const r of A.rows) { if (r[m] == null || !isFinite(r[m])) continue; const p = pos(r); let a = pm.get(p); if (!a) pm.set(p, (a = [])); a.push(r[m]); }
    box = [];
    const pg = new Map(A.rows.map((r) => [pos(r), r.group]));
    for (const [p, vals] of pm.entries()) if (vals.length >= 3) { vals.sort((a, b) => a - b); box.push({ lab: p, n: vals.length, min: vals[0], max: vals[vals.length - 1], med: quant(vals, 0.5), q1: quant(vals, 0.25), q3: quant(vals, 0.75), out: false, ppk: calcCpkVal(mean(vals), sd(vals), specOfGroup(S, pg.get(p), m)) }); }
    boxTotal = box.length;
    box = worstFirst(box).slice(0, 30);
  } else box = A.byBoard.map((b) => ({ lab: b.board, n: b.n, min: b.min, max: b.max, med: b.med, q1: b.q1, q3: b.q3, out: A.xOut.has(b.board) }));
  // 焊墊 Ppk 排行（前 15）
  const V = advAnalyze(S, A);
  const padCpk = { merged: padPos.merged, total: V.padCpk.length, below133: V.padCpk.filter((p) => p.cpk < 1.33).length, top: V.padCpk.slice(0, 15).map((p) => ({ pad: p.pad, cpk: p.cpk, mean: p.mean, sd: p.sd, group: p.group })) };
  // 分側 PPM／DPMO：逐列用該群組的規格，與總覽的超規 % 同一個算法
  const specOfRow = (r) => specOfGroup(S, r.group, m), srows = S.rows.filter((r) => inScopeS(r));
  const sided = formatSidedPpmBlock(computeSidedPpmBlock(srows, null, m, { boards: [...new Set(srows.map((r) => r.board))], specFor: specOfRow }), fmtPpm);
  // Ca–Pp 四象限：單一元件時依焊墊、單一群組時依元件、全部時依群組
  const keyFn = S.comp ? (r) => r.pad || r.pin || "焊墊" : S.group && S.group !== "ALL" ? (r) => compKeyOf(r) : (r) => r.group;
  const unit = S.comp ? "焊墊" : S.group && S.group !== "ALL" ? "元件" : "群組";
  const cacp = calcCaCpQuadrant(A.rows, m, A.sp, keyFn, specOfRow);
  // 依元件分組時鍵是內部字串，圖上要顯示位號
  if (unit === "元件") cacp.pts = cacp.pts.map((p) => ({ ...p, label: compLabel(run, p.key) || p.key }));
  // 滑動視窗 Ppk
  const roll = calcRollingCpkByGroup(A.rows, A.boards, m, specOfRow, pick.win || 5);
  return { metric: m, qq, normal, boxBy: pick.boxBy || "board", box, boxTotal: boxTotal || box.length, boxBySpec: box.some((b) => Number.isFinite(b.ppk)), padCpk, sided, cacp, cacpUnit: unit, roll };
}

/** 非常態製程能力（只供對照，不影響其他數字）：母體與「2 單項分析」的製程能力相同。
 *  pick：{ metric, mode }，mode 為 auto／johnson／boxcox／iso；多個元件群組混合時不計算 */
function computeNonNormalRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S), m = A.m, base = { mode: pick.mode, unit: metricUnit(m, S), notes: [] };
  if (A.mixed) return { ...base, valid: false, reason: "範圍內有多個元件群組，請先選單一元件群組" };
  if (!A.hasSpec) return { ...base, valid: false, reason: "這個項目沒有規格界限" };
  const vals = A.rows.map((r) => r[m]), nn = calcNonNormalCapability(vals, A.sp.lsl, A.sp.usl, pick.mode);
  if (!nn.valid) return { ...base, valid: false, reason: nn.reason || "樣本不足" };
  const num = (v) => (Number.isFinite(v) ? v : null), iso = nn.method === "ISO-Percentile", notes = nn.note ? [nn.note] : [];
  if (iso && pick.mode === "boxcox") notes.push(vals.some((v) => v <= 0) ? "資料含 0 或負值，Box-Cox 不適用，已改用百分位數法。" : "Box-Cox 無法套用在這批資料，已改用百分位數法。");
  if (iso && pick.mode === "johnson") notes.push("Johnson 轉換找不到合適的分布，已改用百分位數法。");
  if (iso && vals.length < 1000) notes.push(`百分位數法要看最外側 0.135% 的資料，建議 1000 筆以上；目前 ${vals.length} 筆，結果會受少數極端值影響。`);
  if (!iso && nn.adP < 0.05) notes.push(`轉換後的資料仍偏離常態，這個 Ppk 只能參考${vals.length > 1000 ? "（資料筆數多時，很小的偏差也會被判為偏離）" : ""}；可以再選「百分位數法」對照。`);
  if (!iso && vals.length > 4000) notes.push("資料超過 4000 筆，分布以隨機抽出的 4000 筆估計，Ppk 與 PPM 仍用全部資料計算。");
  // 規格界限落在 Johnson 模型的範圍外時，轉換值固定為 ±8，算出的 Ppk 是下限
  const capped = nn.method === "Johnson" && nn.ppk > 0 && ((nn.tUsl >= 8 && (nn.tUsl - nn.tMu) / nn.tSd / 3 <= nn.ppk + 1e-9) || (nn.tLsl <= -8 && (nn.tMu - nn.tLsl) / nn.tSd / 3 <= nn.ppk + 1e-9));
  return {
    ...base, valid: true, method: nn.method, family: nn.family || "", lambda: num(nn.lambda), adP: iso ? NaN : nn.adP, ppk: num(nn.ppk), normalPpk: A.cap ? num(A.cap.ppk) : null,
    ppmExp: iso ? null : num(nn.ppmExp), ppmObs: num(nn.ppmObs), x00135: num(nn.x00135), x50: num(nn.x50), x99865: num(nn.x99865), n: vals.length, capped, notes,
  };
}

/** 問題偵測的延伸：高度×面積散佈圖、X̄ 與 P′ 越界板對照、失效模式交叉比對、多視角診斷（板×實體不良矩陣、分層分布、製程因素關聯）。
 *  與現行版「問題偵測 → 交叉驗證／多視角診斷」同一組函式。pick：{ metric, matrixBy, boxBy, factor } */
function computeIssueExtRaw(run, scope, pick) {
  setScope(run, scope, { metric: pick.metric });
  const A = analyze(S);
  // 散佈圖：範圍內有高度與面積的焊墊，約畫 1500 點；正常與不良同一個比例抽樣，紅點多寡才看得出實際不良率
  const hv = S.heightUnit === "unknown" ? [] : S.rows.filter((r) => inScopeS(r) && r.height != null && r.area != null), cl = clsOf(S);
  // okIds／badIds：與 ok／bad 同順序的 [板號, 焊墊]，供提示與點選開到該焊墊
  const sm = scatterSample(hv, (r) => cl(r).length > 0, 1500), xy = (r) => [r.area, r.height], id = pointId;
  const scatter = { ok: sm.ok.map(xy), bad: sm.bad.map(xy), okIds: sm.ok.map(id), badIds: sm.bad.map(id), n: hv.length, rHA: A.msa && !A.msa.derived ? A.rHA : NaN, derived: !!(A.msa && A.msa.derived), disclosure: sm.text };
  const xo = [...A.xOut], overlap = { both: xo.filter((b) => A.pOut.has(b)), xOnly: xo.filter((b) => !A.pOut.has(b)), pOnly: [...A.pOut].filter((b) => !A.xOut.has(b)), metric: A.m };
  // 失效模式交叉比對：全板問題清單的 meta.modes
  const full = setScope(run, { group: "ALL", comp: null, from: scope.from, to: scope.to }, { metric: pick.metric });
  const F = issuesOf(full.rows, full.sig), modes = (F.meta && F.meta.modes) || [];
  const ev = (e, ok) => ({ ok, kind: crossEvidenceKind({ d: e.d, txt: e.txt, st: ok ? "ok" : "na" }), d: e.d, txt: e.txt, ref: (e.ref || []).slice(0, 4) });
  const fm = modes.map((m) => ({ name: m.name, verdict: m.verdict, rules: m.rules || [], dims: m.dims || [], cause: m.cause || "", key: m.key || "", need: m.need || "", evidence: [...(m.sup || []).map((e) => ev(e, true)), ...(m.con || []).map((e) => ev(e, false))], con: (m.con || []).length }));
  // 多視角診斷（回到原本範圍）
  setScope(run, scope, { metric: pick.metric });
  const M = buildDiagnosticModel(S, { metric: pick.metric, matrixBy: pick.matrixBy, boxBy: pick.boxBy, factor: pick.factor });
  // 合計一律涵蓋範圍內全部板與全部分組；列出的部分只影響看得到哪些格，不影響合計。分組依不良焊墊數由多到少（同數保持資料順序）
  const add = (t, c) => { t.bad += c.bad; t.n += c.n; }, rated = (t) => ({ ...t, rate: t.n ? t.bad / t.n : null });
  const total = { bad: 0, n: 0 }, byBoard = new Map(), byEnt = new Map(M.entities.map((e) => [e.key, { bad: 0, n: 0 }]));
  for (const b of M.boards) {
    const t = { bad: 0, n: 0 };
    for (const c of M.cells.get(b).values()) { add(t, c); add(byEnt.get(c.key), c); }
    add(total, t); byBoard.set(b, t);
  }
  const boards = M.boards.slice(0, 100), ents = [...M.entities].sort((a, b) => byEnt.get(b.key).bad - byEnt.get(a.key).bad).slice(0, 25);
  const matrix = ents.map((e) => ({ label: e.label, total: rated(byEnt.get(e.key)), cells: boards.map((b) => { const c = M.cells.get(b) && M.cells.get(b).get(e.key); return c ? { n: c.n, bad: c.bad, rate: c.rate, missing: c.missing, noSpec: c.noSpec, partial: c.partial } : null; }) }));
  const diag = {
    boardsTotal: M.boards.length, entitiesTotal: M.entities.length, boards, matrix, boardTotals: boards.map((b) => rated(byBoard.get(b))), total: rated(total),
    box: worstFirst(M.box).slice(0, 25).map((b) => ({ label: b.label, n: b.n, boards: b.boards, lo: b.lo, q1: b.q1, med: b.med, q3: b.q3, hi: b.hi, out: b.out.length })), boxTotal: M.box.length, boxBySpec: M.box.some((b) => Number.isFinite(b.ppk)),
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
    merged: padPosOf(S.rows).merged,
    pads: arReal.map((p) => ({ group: p.group, pad: p.pad, ar: p.ar, te: p.te, cv: p.cv, thk: p.thk, level: arPadLevel(p, vTgt) })),
    nEst: V.arPads.length - arReal.length,
    srcs: [...new Set(arReal.map((p) => p.ap.src))],
    single: new Set(arReal.map((p) => Math.round(p.ar * 100))).size <= 1,
    lsl: hasLsl(vs) ? vs.lsl : null, usl: hasUsl(vs) ? vs.usl : null, tgt: vTgt,
    groups: V.arGroups.map((g) => ({ g: g.g, n: g.n, nGeo: g.nGeo, allAssumed: !!g.allAssumed, shape: g.shape, apL: g.apL, apW: g.apW, src: g.src, thk: g.thk, ar: g.ar, asp: g.asp, vol: g.vol, te: g.te, cv: g.cv, ...arGroupVerdict(g, vTgt) })),
  };
  // B10：與問題偵測同一口徑——只比較同一群組內兩種方向都有的焊墊、扣除群組水準、每焊墊跨板取平均（樣本單位為焊墊）；逐列合併會偽重複且混雜群組差異，p 偏小
  const orient = calcApertureOrientation(orientationWithinGroups(rows, m).rows, m, S.sqDir === "X" ? "X" : "Y", { stencilUm: S.stencil || 120});
  if (orient.insufficient) orient.reason = "無同一群組內兩種開孔方向都有的焊墊（或缺少開孔長寬尺寸），無法在扣除群組差異後分析方向效應";
  const bull = calcOffsetEllipse(rows, S.specs);
  const bins = Math.max(4, Math.min(20, Number(pick.bins) || 10));
  const prof = calcBoardProfileXY(rows, m, { bins });
  // 刮刀前／後：平均與 95% 信賴區間（與現行版相同算法）
  const sk = V.stroke, ci = (arr) => (arr && arr.length > 1 ? tCrit95(arr.length - 1) * sd(arr) / Math.sqrt(arr.length) : NaN);
  const stroke = sk ? { labels: V.strokeLabel, fromField: !!V.strokeFromField, ma: sk.ma, mb: sk.mb, ea: ci(V.odd), eb: ci(V.even), t: sk.t, df: sk.df, p: sk.p, d: sk.d, why: "" } : { labels: V.strokeLabel || [], fromField: !!V.strokeFromField, why: V.strokeWhy || "", ma: NaN, mb: NaN, ea: NaN, eb: NaN, t: NaN, df: NaN, p: NaN, d: NaN };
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
  // LISA 空間群聚。點名稱含子板（spotLabel），選取鍵取同一個子板
  const lisaPts = (pts, comp) => {
    const at = new Map();
    if (hasSubBoards(run)) for (const r of rows) { const k = spotLabel(r, comp ? r.comp || r.pad : r.pad); if (!at.has(k)) at.set(k, comp ? compSpotKey(r) : padSpotKey(r)); }
    return pts.map((p) => { const pad = String(p.pad ?? ""), key = at.get(pad); return { x: p.x, y: p.y, quad: p.quad, pad, ...(key ? { key } : {}) }; });
  };
  let lisa;
  if (!hasValidSpatialXY(rows, hasSpatialXY)) lisa = { valid: false, reason: spatialChartUnavailableText().long };
  else {
    const sa = A.spatialAutocorr || { valid: false, reason: "有效座標數不足" };
    lisa = sa.valid ? { valid: true, moranI: sa.moranI, zScore: sa.zScore, pPerm: sa.pPerm ?? null, sig: !!sa.isSignificant, comp: sa.coordLevel === "comp", sampled: !!sa.sampled, sampledN: sa.sampledN ?? sa.n ?? (sa.lisa || []).length, totalN: sa.totalN ?? sa.n ?? (sa.lisa || []).length, counts: sa.counts, pts: lisaPts(sa.lisa || [], sa.coordLevel === "comp") } : { valid: false, reason: sa.reason || spatialChartUnavailableText().long };
  }
  // 形貌指標（與現行版相同：範圍內全部量測列）
  const R = S.rows;
  const col = (k) => R.filter((r) => r[k] != null && isFinite(r[k])).map((r) => r[k]);
  const bm = col("bridgemargin"), bg = col("bridgegap"), pk = col("peaking"), cp = col("coplanarity"), cv = col("coverage");
  const morph = {
    has: bm.length + bg.length + pk.length + cp.length + cv.length > 0, nBm: R.filter(hasBridge).length, nPk: pk.length,
    minBm: bm.length ? minMax(bm, (v) => v)[0] : NaN, minGap: bg.length ? minMax(bg, (v) => v)[0] : NaN, maxPk: pk.length ? minMax(pk, (v) => v)[1] : NaN, avgCp: cp.length ? mean(cp) : NaN, avgCv: cv.length ? mean(cv) : NaN,
    thr: { bm: MORPH_BRIDGE_MARGIN_MIN, gap: MORPH_BRIDGE_GAP_MIN, pk: MORPH_PEAKING_MAX },
    bad: R.filter((r) => isBridgeRisk(r) || (r.peaking != null && r.peaking > MORPH_PEAKING_MAX))
      .sort((a, b) => bridgeSeverity(a) - bridgeSeverity(b) || (b.peaking ?? 0) - (a.peaking ?? 0)).slice(0, 15)
      .map((r) => ({ board: r.board, pad: r.pad, group: r.group, bm: r.bridgemargin ?? null, gap: r.bridgegap ?? null, pk: r.peaking ?? null, cp: r.coplanarity ?? null, cv: r.coverage ?? null })),
  };
  // 停線時效
  const pr = A.pauseDecay || analyzePauseDecay(S.rows, S.pauseThreshold || 15);
  const na = !pr || pr.applicable === false || (!pr.hasPause && Boolean(pr.reason));
  const pause = na ? { applicable: false, reason: pr && pr.reason ? pr.reason : "無足夠時間戳記資料", has: false, events: [] } : { applicable: true, has: !!pr.hasPause, drop: pr.avgVolumeDropPct, action: pr.recommendedAction || "", events: (pr.events || []).map((e) => ({ prev: e.prevBoard, post: e.postBoard, min: e.pauseDurationMin })) };
  // 關係圖
  const D = relChartData(S, normalizeRel(pick.rel));
  const rel = D.empty ? { kind: normalizeRel(pick.rel), empty: D.empty } : D.kind === "specScatter"
    ? { kind: D.kind, sub: D.sub, msg: D.msg, ok: D.okPts.map((p) => [p.x, p.y]), bad: D.badPts.map((p) => [p.x, p.y]), okIds: D.okPts.map((p) => pointId(p.r)), badIds: D.badPts.map((p) => pointId(p.r)) }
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

export const FULL = { group: "ALL", comp: null, from: 1, to: 0 };

/** 鋼板開孔修改建議（DFM）與印刷機閉環補償：全板計算，與現行版「改善與實驗 → 開孔建議」同一組函式（dfmTable、calcPrinterCorrection） */
function computeDfmRaw(run) {
  const { rows, sig } = setScope(run, FULL, {});
  const A = analyze(S);
  S.A = A;
  const F = issuesOf(rows, sig);
  S.F = F;
  const D = dfmTable(S);
  const pads = F.filter((x) => x.cat === "焊墊位置").map((x) => ({ title: x.title, facts: [...x.facts] }));
  const pc = A.printerCorr || calcPrinterCorrection(S.rows);
  return {
    stencil: S.stencil, step: !!(S.step && S.step.on),
    rows: D.map((x) => ({ g: x.g, geomAssumed: !!x.geomAssumed, apDim: x.geomAssumed ? "—" : x.ap.shape === "round" ? "Ø" + fmtN(x.ap.L, 3) : fmtN(x.ap.L, 3) + "×" + fmtN(x.ap.W, 3), apSrc: x.geomAssumed ? "未提供尺寸" : x.ap.src, sizeKinds: x.sizeKinds, wRange: x.wRange, dRange: x.dRange, thk: x.thk, ar: x.ar, asp: x.asp, te: x.te, cv: x.cv, cpk: x.cpk, ppm: x.ppm, lvl: x.lvl, score: x.score, sc: { ...x.sc }, acts: x.acts.map((a) => ({ act: a.act, why: a.why, exp: a.exp })) })),
    pads,
    pc: pc && pc.valid ? { valid: true, boards: [...pc.evaluatedBoards], damping: pc.damping, dx: pc.correction.offsetX_um, dy: pc.correction.offsetY_um, dt: pc.correction.offsetTheta_deg, clean: !!pc.stencilCleaning.triggerClean, apply: pc.actionRecommended === "APPLY_ON_NEXT_BOARD" } : { valid: false },
  };
}
const fmtN = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : "—");

/** SPI × AOI 關聯：全板，與現行版同一個 aoiCorr() */
function computeAoiRaw(run, aoi, metric, bw) {
  setScope(run, FULL, {});
  const ms = run.metrics.filter((k) => k !== "offx" && k !== "offy");
  const m = ms.includes(metric) ? metric : ms.includes("volume") ? "volume" : ms[0];
  const ac = aoiCorr(S, aoi, m, Math.max(1, +bw || 10));
  const boardsA = [...new Set(aoi.map((a) => a.board))].slice(0, 5), boardsS = [...new Set(S.rows.map((x) => x.board))].slice(0, 5);
  return { metric: m, metrics: ms, bw: Math.max(1, +bw || 10), aoiN: aoi.length, spec: fmtSpecSpan(S.specs[m]), sampleA: boardsA, sampleS: boardsS, ...JSON.parse(JSON.stringify({ ...ac, welch: ac.welch ? { p: ac.welch.p, d: ac.welch.d } : null })) };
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
    resp: r, resps, none: false, n: D.n, noVariation: !!D.noVariation, singleLevel: (D.singleLevel || []).map((x) => ({ k: x.k, label: fl(x.k), unit: fu(x.k), value: x.value })), inconsistent: (D.inconsistent || []).map((x) => ({ board: x.board, factor: fl(x.factor), values: [...x.values] })), respLabel: RESP[r].label, facs: D.facs.map((k) => ({ k, label: fl(k), unit: fu(k) })),
    eff: D.eff.map((e) => ({ k: e.k, label: fl(e.k), unit: fu(e.k), lv: [...e.lv], means: [...e.means], se: [...(e.se||[])], effect: e.effect, p: e.p })),
    combos: D.combos.map((c) => ({ fv: D.facs.map((k) => `${fl(k)} ${c.fv[k]} ${fu(k)}`).join("、"), n: c.n, vol: c.vol, cv: c.cv, def: c.def })),
    inter: !D.interaction || D.interaction.insufficient ? { insufficient: true, reason: (D.interaction && D.interaction.reason) || "有效因子不足 2 個，無法繪製雙因子交互作用圖" }
      : { insufficient: false, pairs: D.interaction.pairs.map((p) => ({ a: fl(p.a), ua: fu(p.a), b: fl(p.b), ub: fu(p.b), levelsA: [...p.levelsA], series: p.series.map((s) => ({ levelB: s.levelB, means: [...s.means], se: [...(s.se||[])] })), F: p.F, p: p.p, significant: !!p.significant, noTestReason: p.noTestReason || "" })) },
  };
}
function computeGrrRaw(run, grr, metric) {
  setScope(run, FULL, {});
  const m = grr.metrics.includes(metric) ? metric : grr.metrics[0];
  const sp = S.specs[m], tol = sp && hasTwoSpec(sp) ? sp.usl - sp.lsl : NaN;
  const R = grrAnalyze(grr.rows, m, tol);
  return { metric: m, metrics: [...grr.metrics], tol, ...JSON.parse(JSON.stringify(R)) };
}

/** 本板 vs 全體：各元件群組在全部板與本板的平均（與現行版「本板 vs 全體」圖同一算法） */
function boardVsAllRaw(run, scope, metric, board) {
  const { rows } = setScope(run, scope, { metric });
  const A = analyze(S), m = A.m;
  // 一次走完所有列：群組多、板數多時（十萬筆以上）逐群組重掃會讓換板變慢
  const at = new Map();
  for (const r of rows) {
    let e = at.get(r.group);
    if (!e) at.set(r.group, (e = { all: [], board: [] }));
    if (r[m] == null) continue;
    e.all.push(r[m]);
    if (r.board === board) e.board.push(r[m]);
  }
  const g = [...at.values()], avg = (v) => (v.length ? mean(v) : null);
  return { metric: m, groups: [...at.keys()], all: g.map((e) => avg(e.all)), board: g.map((e) => avg(e.board)) };
}

/* ---------- 共用狀態 S 的隔離（健檢 M9） ----------
 * 同步的計算函式（畫面 render 期間呼叫）借用 S 算完就還原，不留下改動；
 * 只有非同步匯出與 3D 檢視會刻意保留 S。這樣匯出 PDF 等待載入的空檔裡，畫面重算不會把匯出用的狀態換掉。 */
export function isolated(fn) {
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
export const mailFacts = isolated(mailFactsRaw);
export const computeItem = isolated(computeItemRaw);
export const computeBinRows = isolated(computeBinRowsRaw);
export const computeDetail = isolated(computeDetailRaw);
export const computeRelations = isolated(computeRelationsRaw);
export const computeCompare = isolated(computeCompareRaw);
export const computeControlExt = isolated(computeControlExtRaw);
export const computeCapExt = isolated(computeCapExtRaw);
export const computeNonNormal = isolated(computeNonNormalRaw);
export const computeIssueExt = isolated(computeIssueExtRaw);
export const computeDeepExt = isolated(computeDeepExtRaw);
export const computeStatsList = isolated(computeStatsListRaw);
export const computeDfm = isolated(computeDfmRaw);
export const computeAoi = isolated(computeAoiRaw);
export const computeDoe = isolated(computeDoeRaw);
export const computeGrr = isolated(computeGrrRaw);
export const boardVsAll = isolated(boardVsAllRaw);
