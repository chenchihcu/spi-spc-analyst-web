/* lib/spi-stats-ext.mjs 的型別說明（只描述新版面用到的函式與欄位，不改動程式）。 */
import type { Row } from "../src/domain/state.mjs";

export interface VarianceLayer { key: string; label: string; ss: number; pct: number }
export interface VarianceComponents {
  insufficient: boolean;
  reason?: string;
  n?: number;
  layers?: VarianceLayer[];
  dominant?: VarianceLayer | null;
  /** B11：pct 為平方和佔比，非變異成分估計 */
  basis?: string;
}
export function calcVarianceComponents(rows: Row[], metric: string): VarianceComponents;

export interface MultiVariPoint { board: string; n: number; mean: number; p10: number; p90: number }
export interface MultiVari {
  insufficient: boolean;
  reason?: string;
  strataBy?: string;
  subsampled?: boolean;
  totalBoards?: number;
  boards?: string[];
  strata?: { key: string; pts: MultiVariPoint[] }[];
}
export function calcMultiVari(rows: Row[], metric: string, boardOrder: string[], maxBoards?: number): MultiVari;

export interface ProfileAxis { degenerate: boolean; min: number; max: number; span: number; slopePer100mm: number; p: number; r2?: number }
export interface BoardProfile { insufficient: boolean; reason?: string; n?: number; coordLevel?: string; xAxis?: ProfileAxis; yAxis?: ProfileAxis }
export function calcBoardProfileXY(rows: Row[], metric: string, opts?: { bins?: number }): BoardProfile;
export function _extTwoTailTP(tAbs: number, df: number): number;
