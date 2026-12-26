/* 應用層：以 Email 轉寄報告用的主旨、內文與 mailto 網址（純函式）。本系統不寄信、不保存收件人。 */
export interface MailFacts {
  part: string;
  lot: string;
  run: string;
  /** 分析範圍；全部時為空字串 */
  scope: string;
  verdict: string;
  level: string;
  /** 依嚴重度排序的問題，最多列 3 項 */
  issues: { cat: string; title: string; level: string }[];
  /** 沒有問題時的說明（例如穩定性無法判定的原因） */
  none: string;
  at: string;
}
const LEVEL: Record<string, string> = { ng: "嚴重", warn: "警示", info: "資訊", ok: "正常" };

export function mailSubject(f: MailFacts): string {
  return ["SPI·SPC 分析報告", [f.part, f.lot].filter(Boolean).join(" ") || f.run, f.verdict].filter(Boolean).join("｜");
}
export function mailBody(f: MailFacts, shareUrl = ""): string {
  const L = ["【SPI·SPC 製程分析報告摘要】", `• 試產回合：${f.run || "—"}`];
  if (f.scope) L.push(`• 分析範圍：${f.scope}`);
  L.push(`• 整體判定：${f.verdict}`, `• 產生時間：${f.at}`);
  if (f.issues.length) {
    L.push(`• 主要問題（前 ${Math.min(3, f.issues.length)} 項，共 ${f.issues.length} 項）：`);
    f.issues.slice(0, 3).forEach((x, i) => L.push(`  ${i + 1}. [${x.cat}] ${x.title}（${LEVEL[x.level] || x.level}）`));
  } else L.push(`• ${f.none}`);
  if (shareUrl) L.push(`• 線上分享連結：${shareUrl}（30 天有效，需登入）`);
  L.push("", "完整圖表與數據請見附件 PDF 報告。");
  return L.join("\n");
}

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
export const splitEmails = (s: string): string[] => s.split(/[,;，；\s]+/).filter(Boolean);
/** 空白可以（在郵件軟體再填）；回傳第一個格式不對的地址 */
export const badEmail = (s: string): string => splitEmails(s).find((x) => !EMAIL.test(x)) || "";

/** 郵件軟體對網址長度有上限（Windows 約 2,000 字元），過長時從最後一行開始截短 */
export const MAILTO_LIMIT = 1800;
export function mailtoUrl(to: string, cc: string, subject: string, body: string): { url: string; cut: boolean } {
  const list = (s: string) => splitEmails(s).map(encodeURIComponent).join(",").replace(/%40/g, "@");
  const head = `mailto:${list(to)}?${cc.trim() ? `cc=${list(cc)}&` : ""}subject=${encodeURIComponent(subject)}&body=`;
  const enc = (b: string) => head + encodeURIComponent(b.replace(/\r?\n/g, "\r\n"));
  if (enc(body).length <= MAILTO_LIMIT) return { url: enc(body), cut: false };
  const tail = "\n（內容過長已截短，完整內容見附件 PDF）", lines = body.split("\n");
  while (lines.length > 1) {
    lines.pop();
    const u = enc(lines.join("\n") + tail);
    if (u.length <= MAILTO_LIMIT) return { url: u, cut: true };
  }
  // 只剩一行仍過長：逐字截短；用 Array.from 以免切壞一個字
  const ch = Array.from(lines[0]);
  while (ch.length && enc(ch.join("") + tail).length > MAILTO_LIMIT) ch.length = Math.floor(ch.length * 0.8);
  return { url: enc(ch.join("") + tail), cut: true };
}
