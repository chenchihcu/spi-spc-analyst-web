/* 應用層：第 2 層「項目」用的資料。
   一個量測項目在目前範圍內的管制圖（含判異點）、判異規則、製程能力、分佈與常態檢定、各元件群組比較。
   統計數字全部取自統計核心 analyze() 的同一份輸出，這裡只挑欄位、換成畫面要的形狀；
   唯一自己算的是直方圖分箱與常態曲線的畫圖座標，它們只用來畫圖，不進任何判定。 */
import type { Analysis, Capability, GroupCap, GroupStat } from "../core/analyze.mjs";
import { METRICS, metricUnit } from "../domain/state.mjs";
import type { AnalysisState, Spec } from "../domain/state.mjs";
import { padSpotKey } from "./spot.mts";

/** 第 2 層提供的管制圖（與現行版同名同算法；X̄-R、U′、G 之後再搬） */
export const CHART_KINDS = [
  { key: "xbars", label: "X̄-S（每板平均）" },
  { key: "imr", label: "I-MR（單一焊墊）" },
  { key: "ewma", label: "EWMA" },
  { key: "cusum", label: "CUSUM" },
  { key: "p", label: "P′（每板不良率）" },
] as const;
export type ChartKind = (typeof CHART_KINDS)[number]["key"];
export const isChartKind = (k: string): k is ChartKind => CHART_KINDS.some((c) => c.key === k);

export interface ChartPoint {
  lab: string;
  v: number;
  /** 第二條線（只有 CUSUM 的 C−） */
  v2?: number;
  ucl: number;
  lcl: number;
  /** 每點各自的中心線（只有 S 圖：依每板自由度調整） */
  cl?: number;
  /** 判異點（依所選管制圖適用的規則） */
  flagged: boolean;
  /** 判異點之中，真正超出管制界限的點（主圖＝規則 1，第二張圖＝越過 UCL／LCL）；其餘判異點在界限內，是排列有規律 */
  out: boolean;
}
export interface ChartPanel { title: string; cl: number; unit: string; pts: ChartPoint[]; names?: [string, string] }

export interface RuleHit { id: number; name: string; hint: string; boards: string[]; level: "ng" | "warn" }

export interface CapView {
  cp: number;
  cpk: number;
  ci: [number, number];
  pp: number;
  ppk: number;
  ppmObs: number;
  ppmExp: number;
  n: number;
  boards: number;
  /** 混合多個元件群組時，上面的數字取自哪個群組（最差 Cpk） */
  worst: string | null;
  reason: string | null;
  groups: GroupCap[];
}

export interface DistView {
  n: number;
  mean: number;
  sd: number;
  spec: Spec | null;
  bins: { lo: number; hi: number; count: number }[];
  /** 常態曲線，y 已換算成每箱預期個數 */
  curve: { x: number; y: number }[];
  adA: number;
  adP: number;
  swW: number;
  swP: number;
  skew: number;
  kurt: number;
}

export interface ItemView {
  metric: string;
  label: string;
  unit: string;
  chart: ChartKind;
  main: ChartPanel;
  second: ChartPanel | null;
  rejected: boolean;
  reason: string;
  warning: string;
  rules: RuleHit[];
  /** 這張圖適用幾條判異規則 */
  rulesApplied: number;
  /** 管制狀態一律依 X̄ 圖 8 條規則（與現行版相同）；null 表示無法判定 */
  stable: boolean | null;
  cap: CapView | null;
  dist: DistView;
  groups: GroupStat[];
  eta2: number;
  pads: string[];
  pad: string | null;
  unitMismatch: boolean;
}

/* 健檢 #731：Infinity 與 NaN 一律當無值（NaN），畫面 fmt 顯示「—」，不讓 ∞ 進圖表座標 */
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

function capView(cap: Capability | null): CapView | null {
  if (!cap) return null;
  const ci = cap.ci ?? [NaN, NaN];
  return {
    cp: num(cap.cp),
    cpk: num(cap.cpk),
    ci: [num(ci[0]), num(ci[1])],
    pp: num(cap.pp),
    ppk: num(cap.ppk),
    ppmObs: num(cap.ppmObs),
    ppmExp: num(cap.ppmExp),
    n: num(cap.n),
    boards: num(cap.nb),
    worst: cap.mixed && cap.worst ? cap.worst : null,
    reason: cap.reason ?? null,
    groups: cap.groups ? [...cap.groups] : [],
  };
}

/** 直方圖分箱：distView 與 binMembers 共用同一套切法，點選區間列出的筆數才會和長條高度一致 */
function binning(A: Analysis) {
  const vals: number[] = [];
  for (const r of A.rows) {
    const v = r[A.m];
    if (typeof v === "number" && Number.isFinite(v)) vals.push(v);
  }
  const n = vals.length;
  let lo = Infinity, hi = -Infinity;
  for (const v of vals) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const k = n ? Math.min(30, Math.max(8, Math.ceil(Math.log2(n)) + 1)) : 0;
  const w = n && hi > lo ? (hi - lo) / k : 1;
  return { vals, n, lo, hi, k, w, binOf: (v: number) => Math.min(k - 1, Math.floor((v - lo) / w)) };
}

/** key：有子板時的選取鍵（名稱分不出子板） */
export interface BinMember { key?: string; board: string; pad: string; group: string; v: number }
/** 直方圖第 i 個長條裡的量測列（依數值由小到大，最多 limit 筆）與總筆數 */
export function binMembers(A: Analysis, i: number, limit = 50): { total: number; lo: number; hi: number; rows: BinMember[] } {
  const bn = binning(A);
  const rows: BinMember[] = [];
  for (const r of A.rows) {
    const v = r[A.m];
    if (typeof v === "number" && Number.isFinite(v) && bn.binOf(v) === i) {
      const key = padSpotKey(r);
      rows.push({ board: String(r.board), pad: String(r.pad), group: String(r.group ?? ""), v, ...(key !== r.pad ? { key } : {}) });
    }
  }
  rows.sort((a, b) => a.v - b.v || a.board.localeCompare(b.board, undefined, { numeric: true }) || a.pad.localeCompare(b.pad, undefined, { numeric: true }));
  return { total: rows.length, lo: bn.lo + i * bn.w, hi: bn.lo + (i + 1) * bn.w, rows: rows.slice(0, limit) };
}

function distView(A: Analysis): DistView {
  const { vals, n, lo, hi, k, w, binOf } = binning(A);
  const bins = Array.from({ length: k }, (_, i) => ({ lo: lo + i * w, hi: lo + (i + 1) * w, count: 0 }));
  for (const v of vals) {
    const b = bins[binOf(v)];
    if (b) b.count++;
  }
  const mu = A.gMean, s = A.overallSd;
  const curve: { x: number; y: number }[] = [];
  if (n && s > 0) {
    for (let i = 0; i <= 60; i++) {
      const x = lo + ((hi - lo) * i) / 60;
      curve.push({ x, y: ((n * w) / (s * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * ((x - mu) / s) ** 2) });
    }
  }
  return {
    n,
    mean: mu,
    sd: s,
    spec: A.sp,
    bins,
    curve,
    adA: num(A.ad?.A),
    adP: num(A.ad?.p),
    swW: num(A.sw?.W),
    swP: num(A.sw?.p),
    skew: num(A.sk?.skew),
    kurt: num(A.sk?.kurt),
  };
}

/** 依所選管制圖取出畫圖用的點位；flag 的序號對應 analyze() 的 series，與這裡的 pts 同序 */
function panels(A: Analysis, chart: ChartKind, unit: string): { main: ChartPanel; second: ChartPanel | null; notes: { rejected?: boolean; reason?: string; subgroupWarning?: string } } {
  const flag = A.nel ? A.nel.flag : new Set<number>();
  const f = (i: number) => flag.has(i);
  const beyond = new Set<number>((A.nel?.rules || []).find((r) => r.id === 1)?.idx || []);
  const mark = (i: number) => ({ flagged: f(i), out: beyond.has(i) });
  const mark2 = (v: number, ucl: number, lcl: number) => { const o = out(v, ucl, lcl); return { flagged: o, out: o }; };
  // 第二張圖（S、MR）沒有判異規則，但點落在管制界限外仍要標紅，否則讀者看不出該板異常
  const out = (v: number, ucl: number, lcl: number) => (Number.isFinite(ucl) && v > ucl) || (Number.isFinite(lcl) && v < lcl);
  if (chart === "imr" && A.imr) {
    const c = A.imr;
    return {
      main: { title: `I 圖（焊墊 ${c.pad} 個別值）`, cl: c.cl, unit, pts: c.pts.map((p, i) => ({ lab: p.lab, v: p.v, ucl: c.ucl, lcl: c.lcl, ...mark(i) })) },
      second: { title: "MR 圖（移動全距）", cl: c.mrbar, unit, pts: c.mr.map((p) => ({ lab: p.lab, v: p.v, ucl: c.mrucl, lcl: NaN, ...mark2(p.v, c.mrucl, NaN) })) },
      notes: c,
    };
  }
  if (chart === "ewma" && A.ewma) {
    const c = A.ewma;
    return { main: { title: "EWMA 圖（λ = 0.2，L = 3）", cl: A.gMean, unit, pts: c.map((p, i) => ({ lab: p.lab, v: p.v, ucl: p.ucl, lcl: p.lcl, ...mark(i) })) }, second: null, notes: c };
  }
  if (chart === "cusum" && A.cusum) {
    const c = A.cusum;
    return {
      main: { title: "CUSUM 圖（k = 0.5σ，h = 5σ）", cl: 0, unit: "σ", names: ["C+", "C−"], pts: c.pts.map((p, i) => ({ lab: p.lab, v: p.cp, v2: p.cm, ucl: c.h, lcl: NaN, ...mark(i) })) },
      second: null,
      notes: c,
    };
  }
  if (chart === "p" && A.pc) {
    const c = A.pc;
    return { main: { title: "P′ 圖（每板不良率，Laney）", cl: c.cl * 100, unit: "%", pts: c.pts.map((p, i) => ({ lab: p.lab, v: p.v * 100, ucl: p.ucl * 100, lcl: p.lcl * 100, ...mark(i) })) }, second: null, notes: {} };
  }
  const c = A.xs;
  if (!c) return { main: { title: "X̄ 圖", cl: NaN, unit, pts: [] }, second: null, notes: {} };
  return {
    main: { title: "X̄ 圖（每板平均）", cl: c.cl, unit, pts: c.pts.map((p, i) => ({ lab: p.lab, v: p.v, ucl: p.ucl, lcl: p.lcl, ...mark(i) })) },
    second: { title: "S 圖（板內標準差）", cl: c.s.length && c.s[0] ? c.s[0].cl : NaN, unit, pts: c.s.map((p) => ({ lab: p.lab, v: p.v, cl: p.cl, ucl: p.ucl, lcl: p.lcl, ...mark2(p.v, p.ucl, p.lcl) })) },
    notes: c,
  };
}

/** 管制圖下方的白話說明：先說超出界限的點，再說界限內但排列有規律的點，避免把後者看成失控。第二張圖（S、MR）有點超出時一起說 */
export function ctlReading(panel: ChartPanel, second?: ChartPanel | null) {
  const out = panel.pts.filter((p) => p.out), pat = panel.pts.filter((p) => p.flagged && !p.out).length;
  const a = out.length ? `${out.length} 點超出管制界限（${boardList(out.map((p) => p.lab))}）` : "沒有點超出管制界限";
  const b = pat ? `；${out.length ? "另有 " : "但有 "}${pat} 點在界限內、排列有規律，原因看下方的判異規則` : "";
  const name = (p: ChartPanel) => p.title.split("（")[0], out2 = second ? second.pts.filter((p) => p.out).length : 0;
  return `${name(panel)}：${a}${b}。${second && out2 ? `${name(second)}：${out2} 點超出管制界限。` : ""}`;
}

export function boardList(b: string[]) {
  return b.length > 10 ? `${b.slice(0, 10).join("、")} 等 ${b.length} 片` : b.join("、");
}

/** 把 analyze(st) 的輸出整理成第 2 層畫面。st 必須是產生 A 的同一份狀態（metric、chart、pad 相同）。 */
export function buildItem(A: Analysis, st: AnalysisState, chart: ChartKind): ItemView {
  const unit = metricUnit(A.m, st);
  const info = METRICS[A.m];
  const { main, second, notes } = panels(A, chart, unit);
  const rules = A.nel ? A.nel.rules : [];
  const labs = main.pts.map((p) => p.lab);
  return {
    metric: A.m,
    label: info ? info.label : A.m,
    unit,
    chart,
    main,
    second,
    rejected: Boolean(A.chartRejected),
    reason: A.chartReason || "",
    warning: notes.subgroupWarning || "",
    rules: rules
      .filter((r) => !r.na && r.idx.length > 0)
      .map((r) => ({ id: r.id, name: r.name, hint: r.hint, boards: [...new Set(r.idx.map((i) => labs[i] ?? String(i)))], level: r.id === 7 ? "warn" : "ng" })),
    rulesApplied: rules.filter((r) => !r.na).length,
    stable: A.stable ?? null,
    cap: capView(A.cap),
    dist: distView(A),
    groups: A.groups ? [...A.groups] : [],
    eta2: num(A.eta2),
    pads: A.pads ? [...A.pads] : [],
    pad: A.imr ? A.imr.pad : null,
    unitMismatch: Boolean(A.unitMismatch),
  };
}
