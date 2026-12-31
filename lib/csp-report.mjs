// lib/csp-report.mjs：CSP 違規的蒐集端點（健檢階段 1-4）；disposition=enforce 表示瀏覽器已擋下
// 瀏覽器把違規 POST 到 /api/csp-report（report-uri 舊格式與 Reporting API 新格式都收）。
// 只把去敏摘要寫進 Worker log（Workers Logs 查「csp-report」），不存 DB、不存使用者資料：
// directive、blocked-uri（去 query）、document 路徑、disposition。
// 端點公開（登入頁違規也要收得到），防濫用：只收 POST、本文上限 16 KB、單次最多記 20 筆、
// 每分鐘最多寫 60 行 log（超過靜默丟棄，仍回 204，不讓攻擊者用來灌 log 或探測）。
import { readBodyLimited } from "./body-limit.mjs";

export const CSP_REPORT_PATH = "/api/csp-report";
export const CSP_REPORT_GROUP = "csp-report";
const MAX_BODY = 16 * 1024;
const MAX_REPORTS = 20;
const MAX_LOG_PER_MIN = 60;
const ACCEPTED_TYPES = ["application/csp-report", "application/reports+json", "application/json"];

const cleanDirective = (v) => {
  const d = String(v || "").trim().toLowerCase().split(/\s+/)[0];
  return /^[a-z][a-z0-9-]{0,63}$/.test(d) ? d : "";
};

/** 路徑段落遮罩：22 碼 base64url（分享 token／handle）、長 hex、UUID 都不進 log */
const maskSegment = (seg) => {
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(seg)) return "[uuid]";
  return seg.split(".").map((part) => {
    if (/^[A-Za-z0-9_-]{22}$/.test(part)) return "[token]";
    if (/^[0-9a-fA-F]{32,}$/.test(part)) return "[hex]";
    return part;
  }).join(".");
};
const maskPath = (pathname) => pathname.split("/").map(maskSegment).join("/");

/**
 * blocked-uri：關鍵字（inline/eval…）原樣；http/https 網址只留 origin＋遮罩後路徑，
 * 去 query/fragment；其他 scheme（data/blob/…）只記 scheme 名，不記內容。
 */
const cleanBlocked = (v) => {
  const s = String(v || "").trim();
  if (!s) return "";
  if (/^[a-z][a-z0-9-]*$/i.test(s)) return s.toLowerCase().slice(0, 32);
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return u.protocol.replace(/:$/, "").slice(0, 32);
    return (u.origin + maskPath(u.pathname)).slice(0, 200);
  } catch {
    return "";
  }
};

/** document-uri：http/https 只留遮罩後路徑（query 可能帶 token，不記錄）；其他 scheme 只記 scheme */
const cleanDocument = (v) => {
  try {
    const u = new URL(String(v || ""));
    if (u.protocol !== "http:" && u.protocol !== "https:") return u.protocol.replace(/:$/, "").slice(0, 32);
    return maskPath(u.pathname).slice(0, 200);
  } catch {
    return "";
  }
};

const summarizeOne = (body) => {
  if (!body || typeof body !== "object") return null;
  const directive = cleanDirective(body["effective-directive"] || body.effectiveDirective || body["violated-directive"]);
  if (!directive) return null;
  return {
    directive,
    blocked: cleanBlocked(body["blocked-uri"] ?? body.blockedURL),
    document: cleanDocument(body["document-uri"] ?? body.documentURL),
    disposition: body.disposition === "enforce" ? "enforce" : "report",
  };
};

/** 解析兩種 payload 格式，回傳去敏摘要陣列（最多 MAX_REPORTS 筆，格式不符回 []） */
export function summarizeCspReports(payload) {
  let bodies = [];
  if (Array.isArray(payload)) {
    // Reporting API：[{ type: "csp-violation", body: {…} }, …]
    bodies = payload.filter((r) => r && r.type === "csp-violation").map((r) => r.body);
  } else if (payload && typeof payload === "object" && payload["csp-report"]) {
    bodies = [payload["csp-report"]]; // report-uri 舊格式
  }
  return bodies.slice(0, MAX_REPORTS).map(summarizeOne).filter(Boolean);
}

let logWindowStart = 0;
let logCount = 0;

/** 測試用：重置 log 限流計數 */
export function resetCspReportRateLimit() {
  logWindowStart = 0;
  logCount = 0;
}

export async function handleCspReport(req, { log = console.warn, now = Date.now() } = {}) {
  if (req.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const type = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!ACCEPTED_TYPES.includes(type)) return new Response(null, { status: 415 });
  const bytes = await readBodyLimited(req, MAX_BODY);
  if (!bytes) return new Response(null, { status: 413 });
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (now - logWindowStart >= 60_000) {
    logWindowStart = now;
    logCount = 0;
  }
  for (const r of summarizeCspReports(payload)) {
    if (logCount >= MAX_LOG_PER_MIN) break;
    logCount += 1;
    log(`csp-report directive=${r.directive} blocked=${r.blocked || "-"} document=${r.document || "-"} disposition=${r.disposition}`);
  }
  return new Response(null, { status: 204 });
}
