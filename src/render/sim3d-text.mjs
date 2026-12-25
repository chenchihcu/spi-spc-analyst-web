/* 匯出圖用的文字斷行 */
/** 依寬度斷行：每行不超過 max，文字不遺失 */
export function wrapText(g, text, max) {
  const out = []; let cur = "";
  for (const t of text.match(/[A-Za-z0-9.,%×()（）\-]+|\s+|./gu) || []) { if (cur && g.measureText(cur + t).width > max) { out.push(cur.trimEnd()); cur = t.trimStart(); } else cur += t; }
  if (cur.trim()) out.push(cur.trimEnd());
  return out;
}
