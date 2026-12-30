/* 應用層：第 3 層「細節」用的資料，回答「哪片板、哪個位置」。
   板面位置圖（各焊墊或元件的量測值與不良）、逐板統計、單一焊墊的 6 項數值與跨板走勢、原始資料表。
   逐板統計直接取 analyze() 的 byBoard，不良判定用統計核心的同一個分類（clsOf）；
   位置圖的配色依現行版「製程跡象」熱圖的同一個算法（目標值與 0.6 倍規格半寬），只用來上色，不進任何判定。 */
import { clsOf } from "../core/analyze.mjs";
import type { Analysis } from "../core/analyze.mjs";
import { compXY, realXY } from "../core/spatial.mjs";
import { hasLsl, hasTwoSpec, hasUsl, isNumLim, specTgtFallback } from "../domain/scope.mjs";
import { DEFECTS, METRICS, metricUnit, specOfGroup } from "../domain/state.mjs";
import type { AnalysisState, Row, Spec } from "../domain/state.mjs";
import { availableMetrics } from "./overview.mts";
import { findSpotRow, spotKeyOf, spotLabel } from "./spot.mts";

export interface MapPoint {
  /** 身分鍵：無子板時是焊墊／元件名稱；連板有子板時是 JSON 複合鍵 [figure, level, name]（D1） */
  key: string;
  /** 顯示名（有子板時含「· 子板 N」） */
  label: string;
  figure: string;
  x: number;
  y: number;
  w: number;
  d: number;
  round: boolean;
  group: string;
  /** 全部板時為各板平均；選了板時為該板的值 */
  v: number;
  /** 上色用：(v − 目標) ÷ (0.6 × 規格半寬)，夾在 −1 到 1 */
  t: number;
  bad: boolean;
  /** 有幾片板在這個位置判為不良（選了板時為 0 或 1） */
  badBoards: number;
  /** 這個位置出現過的失效模式代碼（DEFECTS 的鍵，依代碼排序；選了板時只看該板） */
  codes: string[];
}
/** 位置圖可篩選的失效模式：count＝出現這個模式的位置數 */
export interface MapMode { code: string; label: string; count: number }
export interface BoardRow { board: string; n: number; mean: number; sd: number; defects: number; p: number }
export interface PadValue { key: string; label: string; unit: string; v: number; spec: Spec | null; out: boolean }
export interface PadDetail {
  key: string;
  label: string;
  level: "pad" | "comp";
  group: string;
  comp: string;
  /** 選了板時為該板的值；全部板時為各板平均 */
  values: PadValue[];
  /** 不良代碼的中文名稱（選了板時只看該板；全部板時是出現過的） */
  defects: string[];
  /** 目前量測項目在各板的值 */
  trend: { board: string; v: number }[];
}
/** key：點這一列的焊墊時要選的位置（與位置圖同一種鍵） */
export interface RawRow { key: string; board: string; pad: string; comp: string; group: string; vals: number[]; defects: string[] }

export interface DetailView {
  metric: string;
  label: string;
  unit: string;
  board: string | null;
  boards: BoardRow[];
  map: { level: "pad" | "comp" | "none"; points: MapPoint[]; box: [number, number, number, number]; /** 上色基準：target 是規格目標；mean 是沒有設定目標時改用的範圍內平均，畫面要照實寫 */ basis: "target" | "mean"; tgt: number; span: number; nBoards: number; modes: MapMode[] };
  pad: PadDetail | null;
  rawCols: { key: string; label: string; unit: string }[];
  raw: RawRow[];
  rawTotal: number;
  rawLimit: number;
}

export const RAW_LIMIT = 200;
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN);
const isOut = (v: number, sp: Spec | null) => Number.isFinite(v) && sp != null && ((hasLsl(sp) && v < (sp.lsl as number)) || (hasUsl(sp) && v > (sp.usl as number)));

/** 位置圖上出現的失效模式，依位置數由多到少 */
function mapModes(points: MapPoint[]): MapMode[] {
  const n = new Map<string, number>();
  for (const p of points) for (const c of p.codes) n.set(c, (n.get(c) ?? 0) + 1);
  return [...n].map(([code, count]) => ({ code, label: (DEFECTS as Record<string, string>)[code] ?? code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
}

/** 把 analyze(st) 的輸出整理成第 3 層畫面。st 必須是產生 A 的同一份狀態。board 為 null 表示全部板，pad 為位置圖上的 key。 */
export function buildDetail(A: Analysis, st: AnalysisState, board: string | null, padIn: string | null): DetailView {
  const m = A.m;
  const info = METRICS[m];
  const cls = clsOf(st);
  const metrics = availableMetrics(st);
  const boardOk = board != null && A.boards.includes(board) ? board : null;

  // 位置圖：與現行版相同，有焊墊座標就用焊墊，否則用元件中心
  const hasPad = A.rows.some(realXY);
  const level: "pad" | "comp" | "none" = hasPad ? "pad" : A.rows.some(compXY) ? "comp" : "none";
  const figOf = (r: Row) => (r.figure == null ? "" : String(r.figure));
  const mapLevel = level === "comp" ? "comp" : "pad";
  // D1：連板同名焊墊／元件在不同子板是不同身分，鍵含 figure；無子板維持原名稱鍵（相容既有呼叫端）
  const keyOf = (r: Row) => spotKeyOf(r, mapLevel);
  const labelOf = (r: Row) => spotLabel(r, mapLevel === "comp" ? r.comp || r.pad : r.pad);
  // 直方圖清單、散佈點與 3D 選的是焊墊；不是位置圖的鍵時（只有元件座標），換成該列在位置圖上的鍵，
  // 位置圖才標得到、單一焊墊區才開得出來（健檢 M8、D1）
  let pad = padIn;
  if (padIn != null && !A.rows.some((r) => keyOf(r) === padIn)) {
    const hit = findSpotRow(A.rows, padIn, board);
    if (hit) pad = keyOf(hit);
  }
  const xyOf = (r: Row) => (level === "comp" ? { x: num(r.componentX), y: num(r.componentY) } : { x: num(r.x), y: num(r.y) });
  const mapRows = level === "none" ? [] : A.rows.filter((r) => (level === "pad" ? realXY(r) : compXY(r)));
  const tgt = A.hasSpec ? specTgtFallback(A.sp, A.gMean) : A.gMean;
  const basis = A.hasSpec && A.sp && isNumLim(A.sp.tgt) ? "target" : "mean";
  const sp = A.sp;
  const span = A.hasSpec && sp
    ? hasTwoSpec(sp)
      ? Math.max(Math.abs((sp.usl as number) - tgt), Math.abs(tgt - (sp.lsl as number)))
      : hasLsl(sp)
        ? Math.max(1, Math.abs(tgt - (sp.lsl as number)))
        : hasUsl(sp)
          ? Math.max(1, Math.abs((sp.usl as number) - tgt))
          : 3 * A.overallSd
    : 3 * A.overallSd;
  // 不良外框：與現行版相同，取 analyze() 的不良列（選了板時只看該板）
  const badKeys = new Set<string>();
  const badBoards = new Map<string, Set<string>>();
  const codesAt = new Map<string, Set<string>>();
  for (const d of A.defRows) {
    if (boardOk && d.board !== boardOk) continue;
    const k = keyOf(d);
    badKeys.add(k);
    let s = badBoards.get(k);
    if (!s) badBoards.set(k, (s = new Set()));
    s.add(d.board);
    const cs = (d as Row & { codes?: string[] }).codes;
    if (cs && cs.length) {
      let c = codesAt.get(k);
      if (!c) codesAt.set(k, (c = new Set()));
      for (const code of cs) c.add(code);
    }
  }
  const by = new Map<string, { r: Row; v: number[] }>();
  for (const r of mapRows) {
    if (boardOk && r.board !== boardOk) continue;
    const k = keyOf(r);
    let e = by.get(k);
    if (!e) by.set(k, (e = { r, v: [] }));
    e.v.push(num(r[m]));
  }
  const points: MapPoint[] = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [k, e] of by) {
    const { x, y } = xyOf(e.r);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const v = avg(e.v.filter(Number.isFinite));
    const t = Math.max(-1, Math.min(1, (v - tgt) / ((span || 1) * 0.6)));
    points.push({ key: k, label: labelOf(e.r), figure: figOf(e.r), x, y, w: num(e.r.w) || 0.7, d: num(e.r.d) || 0.7, round: e.r.shape === "round", group: e.r.group, v, t: Number.isFinite(t) ? t : 0, bad: badKeys.has(k), badBoards: badBoards.get(k)?.size ?? 0, codes: [...(codesAt.get(k) ?? [])].sort() });
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }

  // 逐板統計：直接取 analyze() 的 byBoard
  const boards: BoardRow[] = A.byBoard.map((b) => ({ board: b.board, n: b.n, mean: b.mean, sd: b.sd, defects: num(b.defects), p: num(b.p) }));

  // 單一焊墊：6 項數值、不良、跨板走勢（範圍內、目前項目有值的列）
  let padView: PadDetail | null = null;
  const inScope = A.rows;
  const scopeRows = pad ? inScope.filter((r) => keyOf(r) === pad) : [];
  if (pad && scopeRows.length) {
    const sel = boardOk ? scopeRows.filter((r) => r.board === boardOk) : scopeRows;
    const first = scopeRows[0] as Row;
    const values = metrics.map((k) => {
      const v = avg(sel.map((r) => num(r[k])).filter(Number.isFinite));
      const spec = specOfGroup(st, first.group, k);
      const mi = METRICS[k];
      return { key: k, label: mi ? mi.label : k, unit: metricUnit(k, st), v, spec, out: boardOk ? isOut(v, spec) : sel.some((r) => isOut(num(r[k]), spec)) };
    });
    const codes = new Set<string>();
    for (const r of sel) for (const c of cls(r)) codes.add(c);
    const trendMap = new Map<string, number[]>();
    for (const r of scopeRows) {
      const v = num(r[m]);
      if (!Number.isFinite(v)) continue;
      const a = trendMap.get(r.board);
      if (a) a.push(v); else trendMap.set(r.board, [v]);
    }
    padView = {
      key: pad,
      label: labelOf(first),
      level: level === "comp" ? "comp" : "pad",
      group: first.group,
      comp: first.comp || "",
      values,
      defects: [...codes].map((c) => DEFECTS[c] ?? c),
      trend: A.boards.filter((b) => trendMap.has(b)).map((b) => ({ board: b, v: avg(trendMap.get(b) as number[]) })),
    };
  }

  // 原始資料：選了焊墊看它各板的列；否則選了板看該板；都沒選看範圍內全部
  const rawSrc = padView ? scopeRows : boardOk ? inScope.filter((r) => r.board === boardOk) : inScope;
  const raw = rawSrc.slice(0, RAW_LIMIT).map((r) => ({
    key: keyOf(r),
    board: r.board,
    pad: r.pad,
    comp: r.comp || "",
    group: r.group,
    vals: metrics.map((k) => num(r[k])),
    defects: cls(r).map((c) => DEFECTS[c] ?? c),
  }));

  return {
    metric: m,
    label: info ? info.label : m,
    unit: metricUnit(m, st),
    board: boardOk,
    boards,
    map: { level, points, box: points.length ? [x0, y0, x1, y1] : [0, 0, 1, 1], basis, tgt, span, nBoards: boardOk ? 1 : A.boards.length, modes: mapModes(points) },
    pad: padView,
    rawCols: metrics.map((k) => ({ key: k, label: METRICS[k] ? (METRICS[k] as { label: string }).label : k, unit: metricUnit(k, st) })),
    raw,
    rawTotal: rawSrc.length,
    rawLimit: RAW_LIMIT,
  };
}

/** 板面位置圖的填色：t < 0（比中心低）往低色、t > 0（比中心高）往高色，離中心越遠越深 */
export function mapFill(t: number): string {
  return `color-mix(in srgb, var(${t < 0 ? "--lo" : "--hi"}) ${Math.round(Math.abs(t) * 100)}%, var(--panel))`;
}
