/* X 軸刻度標籤的排法：估計 11px 字的寬度，決定每隔幾個顯示一個，讓相鄰標籤不重疊。新版面所有圖共用。 */
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** 11px 刻度字的估計寬度：中日韓全形字約 11px，其他約 6.2px */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 11 : 6.2;
  return w;
}

/**
 * 每個標籤最多 maxChars 字，再依最寬的標籤決定每隔幾個顯示一個，保證相鄰標籤至少隔 6px、不會重疊。
 * slot 是相鄰兩個資料點在圖上的距離（viewBox 單位）。完整名稱仍在滑鼠提示裡。
 */
export function tickPlan(labels: string[], slot: number, maxChars = 8): { step: number; txt: string[] } {
  const txt = labels.map((l) => short(String(l), maxChars));
  const wmax = Math.max(0, ...txt.map(textWidth));
  const step = Math.max(1, Math.ceil((wmax + 6) / Math.max(1, slot)));
  return { step, txt };
}
