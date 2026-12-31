// lib/csp.mjs：正式 CSP（健檢 Low：原本的 CSP 允許 'unsafe-inline'）
// Worker 每個回應都送這一份：script-src 只允許本站檔案與 build 時算出的內嵌 script 雜湊，其他內嵌 script 由瀏覽器擋下。
// 被擋下的違規 POST 到 /api/csp-report（lib/csp-report.mjs），可在 Workers Logs 搜尋 csp-report。
// 行內事件屬性（onclick="…"）與 javascript: 網址也會被擋，畫面一律用 addEventListener 或 React 事件。
// style-src 仍需 'unsafe-inline'：React 以 style 屬性設定樣式，雜湊無法涵蓋屬性。
import { createHash } from "node:crypto";
import { CSP_REPORT_GROUP, CSP_REPORT_PATH } from "./csp-report.mjs";
import { CSP } from "./security-headers.mjs";

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

/** HTML 內每段內嵌 script（無 src）的 'sha256-…'，依出現順序、去重 */
export function inlineScriptHashes(html) {
  const out = [];
  for (const [, attrs, body] of String(html).matchAll(INLINE_SCRIPT)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    // 瀏覽器解析 HTML 時先把 CRLF、CR 換成 LF 再算雜湊；這裡不換，Windows 檢出的原始碼建出來的頁面會整頁被擋
    const text = body.replace(/\r\n?/g, "\n");
    const h = `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

/** 正式 CSP：基底（lib/security-headers.mjs）加上內嵌 script 雜湊與違規回報；沒有雜湊就不放行任何內嵌 script */
export function enforcedCsp(hashes = []) {
  const policy = CSP.replace("script-src 'self'", () => ["script-src 'self'", ...hashes].join(" "));
  return `${policy}; report-uri ${CSP_REPORT_PATH}; report-to ${CSP_REPORT_GROUP}`;
}
