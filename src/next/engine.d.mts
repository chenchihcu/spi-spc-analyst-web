/* src/next/engine.mjs 的型別說明 */
import type { AnalysisResult } from "../app/analysis-result.mts";
import type { Overview } from "../app/overview.mts";
import type { ChartKind, ItemView } from "../app/item.mts";
import type { DetailView } from "../app/detail.mts";
import type { RelationsView } from "../app/relations.mts";
import type { Row, Spec } from "../domain/state.mjs";

export interface Run {
  id: number;
  name: string;
  rows: Row[];
  metrics: string[];
  cfg: { specs: Record<string, Spec>; stencil: number; [k: string]: unknown };
  sample: boolean;
}
export interface Scope { group: string; comp: string | null; from: number; to: number }
export interface RunFacts { boards: string[]; groups: string[]; comps: number; pads: number }
export interface View { result: AnalysisResult; overview: Overview; boardRange: [number, number]; boardsTotal: number }

export function sampleRuns(): Run[];
export function runFromCsv(name: string, text: string): Run;
export function runFacts(run: Run): RunFacts;
export function computeView(run: Run, scope: Scope): View;
export interface ItemPick { metric: string; chart: ChartKind; pad: string | null }
export function computeItem(run: Run, scope: Scope, pick: ItemPick): ItemView;
export interface DetailPick { metric: string; board: string | null; pad: string | null }
export function computeDetail(run: Run, scope: Scope, pick: DetailPick): DetailView;
export function computeRelations(run: Run, scope: Scope, pick: { metric: string }): RelationsView;
export function compsOf(run: Run, group: string): string[];
