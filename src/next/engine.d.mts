/* src/next/engine.mjs 的型別說明 */
import type { AnalysisResult } from "../app/analysis-result.mts";
import type { Overview } from "../app/overview.mts";
import type { ChartKind, ItemView } from "../app/item.mts";
import type { DetailView } from "../app/detail.mts";
import type { RelationsView } from "../app/relations.mts";
import type { CompareView } from "../app/compare.mts";
import type { Row, Spec } from "../domain/state.mjs";

export interface Run {
  id: number;
  name: string;
  rows: Row[];
  metrics: string[];
  cfg: { specs: Record<string, Spec>; stencil: number; [k: string]: unknown };
  sample: boolean;
  heightUnit?: string;
}
export interface Scope { group: string; comp: string | null; from: number; to: number }
export interface RunFacts { boards: string[]; groups: string[]; comps: number; pads: number }
export interface View { result: AnalysisResult; overview: Overview; boardRange: [number, number]; boardsTotal: number }

export function sampleRuns(): Run[];
export function runFromCsv(name: string, text: string): Run;
export function runFacts(run: Run): RunFacts;
/** parsePlacement 的結果（只在新版面內轉交，不讀內容） */
export type PlaceRes = { items: unknown[]; [k: string]: unknown };
export interface SpecPick { rec: { id: string; part: string; ver: number; sha256: string; isDefault: boolean; user: string; created: number }; spec: { stencilRef?: number; note?: string; [k: string]: unknown } }
export interface RecordInput { name: string; part: string; rev: string; side: string; lot: string; workOrder: string; vendor: string; stencil: number | null }
export function tableOf(name: string, bytes: Uint8Array): Promise<{ head: string[]; data: string[][] }>;
export function placeFromRecord(rec: { name: string; unit: string; side: string }, bytes: Uint8Array): Promise<PlaceRes>;
export function specFromRecord(rec: { part: string }, bytes: Uint8Array): SpecPick["spec"];
export function runFromRecord(rec: RecordInput, bytes: Uint8Array, opt?: { place?: PlaceRes | null; spec?: SpecPick | null; heightUnit?: "um" | "mm" }): Promise<Run>;
export function computeView(run: Run, scope: Scope): View;
export interface ItemPick { metric: string; chart: ChartKind; pad: string | null }
export function computeItem(run: Run, scope: Scope, pick: ItemPick): ItemView;
export interface DetailPick { metric: string; board: string | null; pad: string | null }
export function computeDetail(run: Run, scope: Scope, pick: DetailPick): DetailView;
export function computeRelations(run: Run, scope: Scope, pick: { metric: string }): RelationsView;
export function compsOf(run: Run, group: string): string[];
export function computeCompare(runA: Run, runB: Run, metric: string): CompareView;
export interface AcfResult { insufficient: boolean; reason?: string; n: number; maxLag?: number; ci95?: number; acf: number[]; pacf: number[]; lbQ?: number; lbP?: number; sigLags: number[] }
export interface T2Point { board: string; T2: number; ucl: number; isNew: boolean; ooc: boolean }
export interface T2Result { rejected: boolean; reason: string; p: number; m: number; uclPhase1: number; uclPhase2: number; pts: T2Point[] }
export interface ControlExt { acf: AcfResult; t2: T2Result; dims: string[] }
export function computeControlExt(run: Run, scope: Scope, pick: { metric: string; dims: string[] }): ControlExt;
export interface BoxStat { lab: string; n: number; min: number; max: number; med: number; q1: number; q3: number; out: boolean }
export interface CaCpPoint { key: string; n: number; mean: number; sd: number; ca: number; cp: number | null; cpk: number | null; zone: string; zeroVar: boolean; capped: boolean }
export interface CapExt {
  metric: string;
  qq: { z: number; v: number }[];
  normal: { mixed: boolean; adP: number; adSampled: number; adText: string; swW: number; swP: number; swReason: string; mean: number; sd: number };
  boxBy: string;
  box: BoxStat[];
  padCpk: { total: number; below133: number; top: { pad: string; cpk: number; mean: number; sd: number; group: string }[] };
  sided: { belowLslPpm: string; aboveUslPpm: string; eventDpmo: string; boardDpmo: string; note: string };
  cacp: { insufficient: boolean; reason?: string; pts: CaCpPoint[]; counts: { healthy: number; offCenter: number; highVar: number; both: number; zeroVar?: number }; asymmetricTarget?: boolean; softYMax?: number };
  cacpUnit: string;
  roll: { insufficient: boolean; reason?: string; windowSize: number; downgraded?: boolean; slope: number | null; pts: { lab: string; cp: number | null; cpk: number | null; n: number }[] };
}
export function computeCapExt(run: Run, scope: Scope, pick: { metric: string; boxBy: string; win: number }): CapExt;
export interface FmEvidence { ok: boolean; kind: string; d: string; txt: string; ref: number[] }
export interface FailureMode { name: string; verdict: string; rules: string[]; dims: string[]; cause: string; key: string; need: string; evidence: FmEvidence[]; con: number }
export interface DiagCell { n: number; bad: number; rate: number | null; missing: number; noSpec: number; partial: number }
export interface IssueExt {
  scatter: { ok: [number, number][]; bad: [number, number][]; n: number; rHA: number; derived: boolean; disclosure: string };
  overlap: { both: string[]; xOnly: string[]; pOnly: string[]; metric: string };
  fm: FailureMode[];
  diag: {
    boardsTotal: number; entitiesTotal: number; boards: string[]; matrix: { label: string; cells: (DiagCell | null)[] }[];
    box: { label: string; n: number; boards: number; lo: number; q1: number; med: number; q3: number; hi: number; out: number }[]; boxTotal: number;
    factorLabel: string; factors: { board: string; group: string; x: number; y: number; n: number }[]; factorComparable: boolean;
    missingMetric: number; missingFactor: number; missingStroke: number; missingBox: number; matrixBy: string; boxBy: string; factor: string;
  };
}
export function computeIssueExt(run: Run, scope: Scope, pick: { metric: string; matrixBy: string; boxBy: string; factor: string }): IssueExt;
