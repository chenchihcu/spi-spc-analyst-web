/* app/analysis-result.mts：分析結果層（應用層）。
   總覽、問題頁、報告、列印與 AI 都從這裡拿「主數字」，不再各自計數，避免各頁問題數不一致。
   主數字＝焦點問題數（依問題領域收斂）；統計證據（個別發現卡）是焦點問題背後的依據。
   只做彙總，不改統計核心；統計核心的輸出型別見 src/core/issues.d.mts。
   只用可直接去掉型別的 TypeScript 寫法（不用 enum、namespace），Node 與 Vite 都能直接執行。 */
import { buildFocusedProblems } from "../core/issues.mjs";
import type { Finding, FocusedProblem, Level } from "../core/issues.mjs";

export interface LevelCounts { ng: number; warn: number; info: number }

export interface Verdict {
  level: string;
  label: string;
  reasons?: string[];
  worstCap?: unknown;
}

export interface AnalysisResultInput {
  /** 範圍內的統計發現（窄範圍時含範圍內元件與全板層級） */
  findings: readonly Finding[];
  /** 目前範圍內的元件群組；全部元件時不傳。焦點問題標題只點名這些群組 */
  scopeGroups?: readonly string[] | null;
  /** 整體判定（由現有的判定函式算好傳入） */
  verdict: Verdict | null;
  /** 範圍內不良焊墊數（全部判定項目） */
  defectPads: number;
  /** 範圍內焊墊量測筆數（不良 PPM 的分母） */
  scopedPads: number;
}

export interface AnalysisResult {
  problems: FocusedProblem[];
  problemCount: number;
  problemLevels: LevelCounts;
  evidenceCount: number;
  evidenceLevels: LevelCounts;
  verdict: Verdict | null;
  defectPads: number;
  scopedPads: number;
  /** 不良 PPM（四捨五入到整數）；分母為 0 時為 null */
  defectPpm: number | null;
  /** 各頁共用的主數字句子 */
  headline: string;
}

const LEVEL_NAMES: Readonly<Record<string, Level>> = { 嚴重: "ng", 警示: "warn", 資訊: "info" };

/** 發現卡的等級：優先用 lv，舊資料只有中文 level 時再對照 */
export function levelOf(x: Pick<Finding, "lv" | "level">): Level {
  if (x.lv === "ng" || x.lv === "warn" || x.lv === "info") return x.lv;
  return (x.level && LEVEL_NAMES[x.level]) || "info";
}

function emptyCounts(): LevelCounts {
  return { ng: 0, warn: 0, info: 0 };
}

export function countLevels(items: readonly { lv?: string; level?: string }[]): LevelCounts {
  const c = emptyCounts();
  for (const x of items) c[levelOf(x as Pick<Finding, "lv" | "level">)]++;
  return c;
}

export function defectPpmOf(defectPads: number, scopedPads: number): number | null {
  return scopedPads > 0 ? Math.round((defectPads / scopedPads) * 1e6) : null;
}

export function headlineOf(r: Pick<AnalysisResult, "problemCount" | "problemLevels" | "evidenceCount" | "evidenceLevels">): string {
  if (!r.problemCount) return "未偵測到統計上顯著的問題";
  const p = r.problemLevels, e = r.evidenceLevels;
  return `${r.problemCount} 個焦點問題：嚴重 ${p.ng}、警示 ${p.warn}、資訊 ${p.info}，依據 ${r.evidenceCount} 項統計證據（其中嚴重 ${e.ng}）`;
}

export function buildAnalysisResult(input: AnalysisResultInput): AnalysisResult {
  const findings = input.findings.filter((x): x is Finding => Boolean(x));
  const problems = buildFocusedProblems(findings, input.scopeGroups);
  const base = {
    problems,
    problemCount: problems.length,
    problemLevels: countLevels(problems),
    evidenceCount: findings.length,
    evidenceLevels: countLevels(findings),
  };
  return {
    ...base,
    verdict: input.verdict,
    defectPads: input.defectPads,
    scopedPads: input.scopedPads,
    defectPpm: defectPpmOf(input.defectPads, input.scopedPads),
    headline: headlineOf(base),
  };
}
