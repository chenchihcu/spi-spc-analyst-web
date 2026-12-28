/* 匯出圖用的文字斷行與版面（純函式，Node 可測；畫布繪製在 sim3d-view.mjs） */
/** 依寬度斷行：每行不超過 max，文字不遺失 */
export function wrapText(g, text, max) {
  const out = []; let cur = "";
  const pushTok = (t) => {
    // D19：無空白長 token（長批號／板號）本身比整行寬時逐字斷行，不得溢出畫布被截斷
    if (g.measureText(t).width > max) {
      for (const ch of t) { if (cur && g.measureText(cur + ch).width > max) { out.push(cur.trimEnd()); cur = ch; } else cur += ch; }
      return;
    }
    if (cur && g.measureText(cur + t).width > max) { out.push(cur.trimEnd()); cur = t.trimStart(); } else cur += t;
  };
  for (const t of text.match(/[A-Za-z0-9.,%×()（）\-]+|\s+|./gu) || []) pushTok(t);
  if (cur.trim()) out.push(cur.trimEnd());
  return out;
}

/** 匯出圖列印色票（D19）：匯出固定白底，資料色對白底 ≥3:1、文字 ≥4.5:1，
 *  不隨畫面 token（淺色 paste/mid/none/warn 在白底上對比只有 1.5–2.6:1）。
 *  board/grid 為背景與參考線，維持淡色但加深到可辨識板界；ink/mute 為匯出文字色。 */
export function simPrintPalette(base = {}) {
  return {
    ...base,
    board: "#c9d6c8", copper: "#a96f3f", paste: "#76746a", mid: "#8f8a7a",
    warn: "#8a5a00", none: "#77816f", grid: "#7d947f", ink: "#141413", mute: "#44423d",
  };
}

/** 3D PNG 標題列（追溯用，C11）：回合·板、範圍、版本、產生時間、放大倍率與非掃描標示，離開網站也看得出這張圖的來源 */
export function simImageHeadLines({ run = "", board = "", scope = "", version = "", at = "", exag = 20, stamp = "" } = {}) {
  const lines = [`${run ? run + " · " : ""}${board || ""}`.trim()];
  if (scope) lines.push(`範圍：${scope}`);
  const trace = [version ? `版本 ${version}` : "", at ? `產生時間 ${at}` : ""].filter(Boolean).join(" · ");
  if (trace) lines.push(trace);
  lines.push(`${stamp ? stamp + " · " : ""}高度放大 ${exag} 倍`);
  return lines.filter(Boolean);
}

/** 圖例排版（C11）：依量測寬度換行，任何一項都不超出 maxWidth。
 *  legend：[[色, 文字], …]；measure：(文字) => px 寬。回傳 [{ c, t, x, row, width, swatch }]，
 *  x/width 以圖例區左緣為 0、含色塊（20px）與項距；單一圖例比整行寬時把文字斷成多段（續段不畫色塊）。 */
export function legendLayout(legend, measure, maxWidth) {
  const SW = 20, GAP = 20, out = [];
  let x = 0, row = 0;
  const place = (c, t, swatch) => {
    const width = SW + measure(t); // 續段也留色塊寬度，文字對齊
    if (x > 0 && x + width > maxWidth) { row++; x = 0; }
    out.push({ c, t, x, row, width, swatch });
    x += width + GAP;
  };
  for (const [c, t] of legend) {
    if (SW + measure(t) <= maxWidth) { place(c, t, true); continue; }
    // 單項過長：先換到新行，再依可用寬度斷字（不遺失文字）
    if (x > 0) { row++; x = 0; }
    const avail = Math.max(1, maxWidth - SW), segs = [];
    let cur = "";
    for (const ch of t) { if (cur && measure(cur + ch) > avail) { segs.push(cur); cur = ch; } else cur += ch; }
    if (cur) segs.push(cur);
    segs.forEach((seg, i) => place(c, seg, i === 0));
  }
  return out;
}
