import type { SimDeps } from "../app/sim3d.mts";
import type { AnalysisState, Row } from "../domain/state.mjs";
export function simDeps(rows: Row[], st: AnalysisState, layout?: unknown): SimDeps;
