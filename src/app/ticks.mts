/* X 軸刻度標籤的排法：估計 12px 字的寬度（docs/chart-standard.md T1），決定每隔幾個顯示一個，讓相鄰標籤不重疊。新版面所有圖共用。 */
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** 12px 圖表字的估計寬度：中日韓全形字約 12px，其他約 6.8px */
export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 12 : 6.8;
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

/**
 * 第 i 個標籤要不要顯示：每 step 個顯示一個，最後一個一定顯示（docs/chart-standard.md A5）；
 * 最後一個與前一個顯示的標籤不足 step 時，讓出前一個，避免兩者重疊。
 */
export function tickShown(i: number, n: number, step: number): boolean {
  if (i === n - 1) return true;
  return i % step === 0 && n - 1 - i >= step;
}

/**
 * 類別軸標籤的位置（A5、T4）：依 tickPlan 每隔 step 個取一個、最後一個一定取；
 * 每個標籤置中於資料點，超出 [left, right] 時往內推；與前一個標籤間距不足 6px 時略過（最後一個優先保留）。
 * 回傳要畫的標籤：資料序號、置中用的 x、顯示文字與全名（截斷時渲染端以 <title> 揭露全名）。
 */
export function xLabels(xs: number[], labels: string[], left: number, right: number, maxChars = 8): { i: number; x: number; t: string; full: string }[] {
  const n = xs.length;
  if (!n) return [];
  const slot = n > 1 ? Math.abs(xs[n - 1] - xs[0]) / (n - 1) : right - left;
  // 點距寬時不截字（例如 DOE 只有 2 個水準），點距窄時才截到 maxChars
  const { step, txt } = tickPlan(labels, slot, Math.max(maxChars, Math.floor(slot / 8)));
  const box = (i: number) => {
    const w = textWidth(txt[i]);
    const x = Math.min(Math.max(xs[i], left + w / 2), right - w / 2);
    return { i, x, t: txt[i], x0: x - w / 2, x1: x + w / 2 };
  };
  const last = box(n - 1);
  const out: ReturnType<typeof box>[] = [];
  for (let i = 0; i < n - 1; i += step) {
    const b = box(i);
    if (out.length && b.x0 < out[out.length - 1].x1 + 6) continue;
    if (b.x1 + 6 > last.x0) break;
    out.push(b);
  }
  out.push(last);
  return out.map(({ i, x, t }) => ({ i, x, t, full: String(labels[i]) }));
}

/**
 * 散佈圖橫軸刻度（A5、T4）：首尾靠近繪圖區邊緣時改靠邊對齊；依實際對齊方式算外框，
 * 與前一個刻度間距不足 6px 時略過，最後一個優先保留。
 */
export function scatterXTicks(ticks: { x: number; t: string }[], pl: number, pr: number) {
  const n = ticks.length;
  const box = (k: { x: number; t: string }, i: number) => {
    const anchor: "start" | "end" | "middle" = i === 0 && k.x - pl < 20 ? "start" : i === n - 1 && pr - k.x < 20 ? "end" : "middle";
    const tw = textWidth(k.t), x0 = anchor === "start" ? k.x : anchor === "end" ? k.x - tw : k.x - tw / 2;
    return { ...k, anchor, x0, x1: x0 + tw };
  };
  const all = ticks.map(box), out: ReturnType<typeof box>[] = [];
  for (let i = 0; i < n; i++) {
    const b = all[i];
    const clash = () => out.length > 0 && b.x0 < out[out.length - 1].x1 + 6;
    if (i < n - 1) { if (!clash()) out.push(b); continue; }
    while (clash()) out.pop();
    out.push(b);
  }
  return out;
}
