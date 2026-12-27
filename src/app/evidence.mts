/* 應用層：統計證據（發現卡）對應到畫面上哪一頁、哪個項目、哪片板或哪個焊墊。
   目的地取自發現卡自己的 go（統計核心在產生發現時就寫好），這裡只把舊頁籤名稱換成現在的頁面。 */
import type { Finding } from "../core/issues.mjs";

export type EvidenceLayer = "load" | "l2" | "l3" | "l4";
export interface EvidenceTarget { layer: EvidenceLayer; metric: string | null; group: string | null; chart: string | null; board: string | null; pad: string | null }
export const EVIDENCE_LAYER_NAME: Readonly<Record<EvidenceLayer, string>> = { load: "載入資料", l2: "2 單項分析", l3: "3 板與焊墊細節", l4: "4 關聯分析" };

export function evidenceTarget(f: Finding): EvidenceTarget {
  const go = (f.go || {}) as { tab?: string; metric?: string; group?: string; chart?: string; board?: string; pad?: string }, tab = go.tab || "";
  const s = (v: unknown) => (typeof v === "string" && v ? v : null);
  const pad = s(go.pad), board = s(go.board);
  const layer: EvidenceLayer = tab === "data" ? "load"
    : tab === "sim3d" || tab === "issues" || tab === "multi" ? "l3"
      : tab === "capability" || tab.startsWith("control") ? "l2" : "l4";
  // 叢發看每板不良率圖（目前提供的管制圖沒有 G 圖）
  const chart = f.sig && f.sig.t === "gburst" ? "p" : s(go.chart);
  return { layer, metric: s(go.metric), group: go.group && go.group !== "ALL" ? go.group : null, chart, board, pad };
}
