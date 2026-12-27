/* core/advanced.mjs 的型別說明（只描述 TypeScript 會用到的輸出，不改動統計核心）。 */
import type { Analysis } from "./analyze.mjs";
import type { AnalysisState } from "../domain/state.mjs";

export interface WelchResult { ma: number; mb: number; t: number; df: number; p: number; /** Cohen's d 效應量（合併標準差）；零變異均值不同為 ±Infinity */ d: number }
export interface WipeRow { k: number; n: number; mean: number; sd: number; p: number }
export interface Advanced {
  /** 刮刀方向比較（Welch t）；資料不足時為 null，原因在 strokeWhy */
  stroke: WelchResult | null;
  strokeLabel: [string, string];
  strokeFromField: boolean;
  strokeWhy: string | null;
  /** 擦拭週期：各週期位置的板平均 */
  wipe: { N: number; rows: WipeRow[]; r: number; p: number; slope: number; ph: number; first: string | null };
  /** 量測項目相關矩陣（只用所有項目都有值的焊墊列） */
  corr: { ms: string[]; m: number[][]; n: number; zeroVar?: string[] };
  [k: string]: unknown;
}
export function advAnalyze(st: AnalysisState, A: Analysis): Advanced;
