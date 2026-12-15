/* 統計核心入口：彙整 core/（純統計）與 domain/（匯入、規格、回合）各模組，對外名稱與拆分前相同。 */
/* 求值順序：模組間有函式層級的循環匯入；issues 先進入，使 stats-base 等先完成求值（issues 的頂層常數用到 Phi） */
import "./issues.mjs";
import { SPI_KB_RULES_LOAD_ERROR, SPI_PROCESS_KB_RULES, loadSpiKbRules } from "./stats-base.mjs";
if(typeof window!=="undefined"&&window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{loadSpiKbRules,getSpiKbRules:()=>SPI_PROCESS_KB_RULES,getSpiKbRulesLoadError:()=>SPI_KB_RULES_LOAD_ERROR});
loadSpiKbRules();
export * from "./stats-base.mjs";
export * from "../domain/sample-data.mjs";
export * from "../domain/state.mjs";
export * from "../domain/layout-gerber.mjs";
export * from "./spatial.mjs";
export * from "../domain/scope.mjs";
export * from "./analyze.mjs";
export * from "../domain/import.mjs";
export * from "./advanced.mjs";
export * from "./issues.mjs";
export * from "./failure-modes.mjs";
export * from "./runs-compare.mjs";
export * from "./dfm.mjs";
export * from "./aoi.mjs";
export * from "./doe.mjs";
export * from "./grr.mjs";
export * from "../domain/export.mjs";
export { EVIDENCE_KINDS, PENDING_VERIFY_LABEL, REL_CHART_TYPES, aggregateParetoByVendor, computePadCoverage, computeSidedPpmBlock, crossEvidenceKind, evidenceKindBadge, formatOverviewCpkKpi, formatSidedPpmBlock, gateKpiPendingVerify, hasValidSpatialXY, isTwoSidedSpec, issueCollapsedSummary, issueFactsEvidenceKind, issueInferenceEvidenceKind, issueMetricLabel, normPadKeyForCoverage, overviewCpkSnapshotKey, paretoGroupKey, parseGeometryPadListCsv, relChartAxisKey, relChartCollinearityReject, relChartDuplicateReason, reportSpatialExclusionLines, scatterDisplayDisclosure, spatialChartUnavailableText, validateKbRulesPayload } from "../../lib/windows-parity.mjs";
export { _extStrokeNorm, calcAcfPacf, calcApertureOrientation, calcBoardProfileXY, calcCaCpQuadrant, calcDoeInteraction, calcGChart, calcLaneyUChart, calcMultiVari, calcOffsetEllipse, calcRollingCpk, calcVarianceComponents } from "../../lib/spi-stats-ext.mjs";
export { FIELDS, MEASURE_SIDE_COLS, NUMF, PLACE_COLS, WIDE_KEY_COLS, autoMap, findCol, headerPlaceUnit, isWide, normH, placementSide, safeId, wideCols, wideRole } from "../../lib/import-schema.mjs";
export * as GERBER from "../../lib/gerber-pads.mjs";
