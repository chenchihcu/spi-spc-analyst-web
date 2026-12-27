/* core/issues.mjs 的型別說明（只描述輸出，不改動統計核心）。
   分析結果層（src/app/）用它做型別檢查；欄位名稱打錯時 npm test 的型別檢查會失敗。 */
export type Level = "ng" | "warn" | "info";

/** detectIssues 產生的一張統計發現卡（只列分析結果層會用到的欄位） */
export interface Finding {
  id: number;
  no?: number;
  lv: Level;
  level?: string;
  title: string;
  cat?: string;
  category?: string;
  metric?: string;
  group?: string;
  boards?: string;
  action?: string;
  facts?: string[];
  sig?: { t?: string; [k: string]: unknown };
  [k: string]: unknown;
}

/** buildFocusedProblems 的輸出：同一問題領域的發現收斂成一個焦點問題 */
export interface FocusedProblem {
  key: string;
  name: string;
  title: string;
  lv: Level;
  members: Finding[];
  count: number;
  ids: number[];
  groups: string[];
  moreGroups: number;
  boards: string[];
  moreBoards: number;
  metrics: string[];
  highlights: string[];
  actions: string[];
}

export function buildFocusedProblems(F: readonly Finding[] | null | undefined, scopeGroups?: readonly string[] | null): FocusedProblem[];

export interface Verdict { level: string; label: string; reasons?: string[]; [k: string]: unknown }
export function detectIssues(st: import("../domain/state.mjs").AnalysisState): Finding[];
