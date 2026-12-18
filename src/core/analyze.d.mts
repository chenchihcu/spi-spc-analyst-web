/* core/analyze.mjs 的型別說明（只描述 TypeScript 會用到的輸出，不改動統計核心）。 */
import type { AnalysisState, Row, Spec } from "../domain/state.mjs";

export interface GroupCap { g: string; n: number; cpk: number; ppk?: number; ppmObs?: number; reason?: string }
export interface Capability {
  cpk: number;
  ppk?: number;
  n: number;
  mixed?: boolean;
  worst?: string;
  groups?: GroupCap[] | null;
  ppmObs?: number;
  ppmObsAll?: number;
  reason?: string;
}
export interface BoardStat { board: string; n: number; mean: number; sd: number }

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
  cap: Capability | null;
  hasSpec: boolean;
  pareto: Record<string, number>;
  defRows: Row[];
  [k: string]: unknown;
}

export function analyze(st: AnalysisState): Analysis;
