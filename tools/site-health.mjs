// 檢查正式站是否正常（.github/workflows/site-health.yml 每小時執行）。異常時以失敗結束，GitHub 會寄信給使用者。
// 網址來自 Actions secret SITE_URL。執行紀錄是公開的：不印網址，也不印連線錯誤的原文（會夾帶主機名稱）。
import { pathToFileURL } from "node:url";

const LABEL = { login: "登入設定不完整", database: "資料庫無法讀取", files: "檔案儲存無法讀取", noRecentErrors: "最近 2 小時內發生過伺服器錯誤" };

/** 回傳 { ok, message }；連不上時間隔重試，避免網路瞬斷就寄信 */
export async function checkSite(siteUrl, { fetchFn = fetch, tries = 3, waitMs = 20_000 } = {}) {
  let url;
  try { url = new URL("/api/health", String(siteUrl).trim()); } catch { return { ok: false, message: "SITE_URL 不是有效的網址（要以 https:// 開頭）" }; }
  let message = "";
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, waitMs));
    let res;
    try { res = await fetchFn(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) }); }
    catch (e) { message = `連不上網站（${e?.name === "TimeoutError" ? "逾時" : e?.cause?.code || "連線失敗"}）`; continue; }
    const body = await res.json().catch(() => null);
    if (!body?.checks) { message = `網站回應不正常（HTTP ${res.status}）`; continue; }
    if (body.ok) return { ok: true, message: `網站正常（${String(body.version).slice(0, 20)}）` };
    const bad = Object.keys(LABEL).filter((k) => body.checks[k] === false);
    message = bad.map((k) => LABEL[k]).join("、") || "網站回報異常";
    if (bad.length === 1 && bad[0] === "noRecentErrors") break; // 已記錄的錯誤，重試不會改變
  }
  return { ok: false, message };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  if (!process.env.SITE_URL) {
    console.log("::warning::尚未設定 SITE_URL，沒有檢查網站（設定方式見 docs/site-health.md）");
  } else {
    const r = await checkSite(process.env.SITE_URL);
    console.log(r.ok ? r.message : `::error::${r.message}（處理方式見 docs/site-health.md）`);
    process.exitCode = r.ok ? 0 : 1;
  }
}
