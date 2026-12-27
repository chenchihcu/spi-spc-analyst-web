/* 應用層：某個量測項目的 X̄ 管制狀態（PDF 執行摘要的「管制狀態」表用）。
   每個項目各自跑 analyze()，與畫面選到哪一個項目無關；判定沿用 A.stable，不另定規則。 */
import { analyze } from "../core/analyze.mjs";
import type { Analysis } from "../core/analyze.mjs";
import type { AnalysisState } from "../domain/state.mjs";

export function ctlStatus(st: AnalysisState, metric: string): string {
  const A = analyze({ ...st, metric });
  if (!A.N) return "無資料";
  if (A.stable == null) return "無法判定";
  if (A.stable) return "正常";
  const n = new Set(((A.nelX as Analysis["nel"])?.rules || []).find((r) => r.id === 1)?.idx || []).size;
  return n ? `判異（${n} 點超出界限）` : "判異（排列有規律）";
}
