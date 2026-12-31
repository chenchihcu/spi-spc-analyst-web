// lib/csp.mjs：CSP 改用雜湊前的「只回報」版本（健檢 Low：CSP 允許 'unsafe-inline'）
// 正式擋的 CSP（lib/security-headers.mjs 的 CSP）暫時保留 'unsafe-inline'；
// Worker 另送 Content-Security-Policy-Report-Only，script-src 只允許本站檔案與 build 時算出的內嵌 script 雜湊。
// 瀏覽器不擋、只把違規 POST 到 /api/csp-report 蒐集（lib/csp-report.mjs，階段 1-4）。
// 觀察期內 Workers Logs 查不到 csp-report 違規，才把這組 script-src 換進正式 CSP。
// style-src 仍需 'unsafe-inline'：React 以 style 屬性設定樣式，雜湊無法涵蓋屬性。
import { createHash } from "node:crypto";
import { CSP_REPORT_GROUP, CSP_REPORT_PATH } from "./csp-report.mjs";

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

/** HTML 內每段內嵌 script（無 src）的 'sha256-…'，依出現順序、去重 */
export function inlineScriptHashes(html) {
  const out = [];
  for (const [, attrs, body] of String(html).matchAll(INLINE_SCRIPT)) {
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const h = `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
    if (!out.includes(h)) out.push(h);
  }
  return out;
}

/** 只回報用的 CSP：與正式 CSP 相同，但 script-src 不含 'unsafe-inline'，改列雜湊 */
export function reportOnlyCsp(hashes = []) {
  return [
    "default-src 'self'",
    `script-src 'self'${hashes.length ? " " + hashes.join(" ") : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "frame-src blob:",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
    `report-uri ${CSP_REPORT_PATH}`,
    `report-to ${CSP_REPORT_GROUP}`,
  ].join("; ");
}

// 暫時別名：只為了讓修正前的測試因行為失敗，而不是因為匯入失敗；下一個 commit 換成實作
export const enforcedCsp = reportOnlyCsp;
