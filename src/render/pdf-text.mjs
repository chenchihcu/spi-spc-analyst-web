/* render/pdf-text.mjs：PDF 文字換行（C7）。jsPDF doc.text 不自動換行，長文會衝出頁面；
   表格儲存格以前截斷加省略號，內容遺失。這裡依量測寬度逐字貪婪換行：
   中文無空白可逐字斷，長英文詞也逐字斷，換行不丟字、不加省略號。
   measure(text) 回傳該字串在目前字型下的寬度（mm），由呼叫端提供（doc.getTextWidth）。 */
export function wrapPdfText(text, maxWidth, measure) {
  const out = [];
  for (const para of String(text ?? "").split("\n")) {
    if (!para) { out.push(""); continue; }
    let line = "";
    for (const ch of para) {
      if (line && measure(line + ch) > maxWidth) { out.push(line); line = ch; }
      else line += ch;
    }
    out.push(line);
  }
  return out.length ? out : [""];
}
