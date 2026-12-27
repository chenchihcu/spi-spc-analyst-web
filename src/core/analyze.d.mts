/* core/analyze.mjs 的型別說明（只描述 TypeScript 會用到的輸出，不改動統計核心）。 */
import type { AnalysisState, Row, Spec } from "../domain/state.mjs";

export interface GroupCap {
  g: string;
  n: number;
  cpk: number;
  lsl?: number | null;
  usl?: number | null;
  cp?: number;
  pp?: number;
  ppk?: number;
  ci?: [number, number];
  ppmObs?: number;
  ppmExp?: number;
  reason?: string;
}
export interface Capability {
  cpk: number;
  cp?: number;
  pp?: number;
  ppk?: number;
  ci?: [number, number];
  n: number;
  nb?: number;
  mixed?: boolean;
  worst?: string;
  groups?: GroupCap[] | null;
  ppmObs?: number;
  ppmExp?: number;
  ppmObsAll?: number;
  ppmExpAll?: number;
  stable?: boolean | null;
  reason?: string | null;
}
export interface BoardStat { board: string; n: number; mean: number; sd: number; defects?: number; p?: number }

/** 管制圖上的一點：界限可能每點不同（X̄ 依每板焊墊數） */
export interface LimPoint { lab: string; v: number; ucl: number; lcl: number; z: number; raw?: number }
export interface SPoint { lab: string; v: number; cl: number; ucl: number; lcl: number }
export interface ChartNotes { rejected?: boolean; reason?: string; subgroupWarning?: string }
export interface XsChart extends ChartNotes { cl: number; pts: LimPoint[]; s: SPoint[] }
export interface ImrChart extends ChartNotes {
  pad: string;
  cl: number;
  ucl: number;
  lcl: number;
  mrbar: number;
  mrucl: number;
  pts: { lab: string; v: number; z: number }[];
  mr: { lab: string; v: number }[];
}
export interface PChart { cl: number; sigZ: number; pts: LimPoint[] }
export type EwmaChart = LimPoint[] & ChartNotes;
export interface CusumChart extends ChartNotes { h: number; pts: { lab: string; cp: number; cm: number; u: number }[] }
export interface NelsonRule { id: number; name: string; hint: string; idx: number[]; na?: boolean }
export interface Nelson { flag: Set<number>; rules: NelsonRule[] }
export interface GroupStat { g: string; n: number; mean: number; sd: number }

/** analyze(st) 的輸出：目前量測項目（st.metric）在目前範圍內的統計 */
export interface Analysis {
  m: string;
  sp: Spec | null;
  rows: Row[];
  boards: string[];
  byBoard: BoardStat[];
  N: number;
  gMean: number;
  overallSd: number;
  sigmaW?: number;
  sigmaLT?: number;
  mixed?: boolean;
  xs?: XsChart;
  imr?: ImrChart;
  pc?: PChart;
  ewma?: EwmaChart;
  cusum?: CusumChart;
  /** 所選管制圖（st.chart）的判異結果；flag 是該圖點位的序號 */
  nel?: Nelson;
  chartRejected?: boolean;
  chartReason?: string;
  stable?: boolean | null;
  pads?: string[];
  cap: Capability | null;
  hasSpec: boolean;
  unitMismatch?: boolean;
  ad?: { A: number; p: number };
  sw?: { W: number; p: number };
  sk?: { skew: number; kurt: number };
  groups?: GroupStat[];
  eta2?: number;
  pareto: Record<string, number>;
  defRows: Row[];
  /** 交叉驗證：各項結論與其依據（st：ok／warn／ng／na） */
  xv?: { rows: { k: string; src: string; st: string; ev: string }[] };
  [k: string]: unknown;
}

export function analyze(st: AnalysisState): Analysis;
/** UTC+8 日期時間格式化（fmt 用 YYYY/MM/DD HH:mm:ss 佔位） */
export function formatUtc8Date(date: Date | number, fmt?: string): string;
/** 不良分類：回傳一列的不良代碼（例如 INS、EXC），沒有不良時為空陣列；與 analyze() 用同一套分類 */
export function clsOf(st: AnalysisState): (r: Row) => string[];
