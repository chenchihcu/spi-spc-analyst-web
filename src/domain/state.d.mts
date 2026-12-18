/* domain/state.mjs 的型別說明（只描述 TypeScript 會用到的匯出，不改動程式）。 */
export interface Spec { lsl?: number | null; usl?: number | null; tgt?: number | null }
export interface MetricInfo { label: string; short: string; unit: string }

/** 一個焊墊在一片板上的量測列（只列介面會用到的欄位） */
export interface Row {
  board: string;
  pad: string;
  comp?: string;
  group: string;
  x?: number;
  y?: number;
  volume?: number | null;
  height?: number | null;
  hpct?: number | null;
  area?: number | null;
  offx?: number | null;
  offy?: number | null;
  [k: string]: unknown;
}

/** 分析狀態：統計核心以此為輸入（其餘欄位沿用 S 的預設值） */
export interface AnalysisState {
  rows: Row[];
  metrics: string[];
  metric: string;
  group: string;
  comp: string | null;
  specs: Record<string, Spec>;
  heightUnit: string;
  stencil: number;
  [k: string]: unknown;
}

export const ALL_GRP: string;
export const METRICS: Record<string, MetricInfo>;
export const DEF_SPECS: Record<string, Spec>;
export const DEFECTS: Record<string, string>;
export const S: AnalysisState;
export function metricUnit(k: string, st?: AnalysisState): string;
export function specOfGroup(st: AnalysisState, g: string, m: string): Spec | null;
