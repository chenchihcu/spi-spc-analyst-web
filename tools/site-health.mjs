// 檢查正式站是否正常（.github/workflows/site-health.yml 定時執行）。異常時以失敗結束，GitHub 會寄信給使用者。
// 用法：node tools/site-health.mjs <存放網址的檔案>（檔案來自私人 repo）。執行紀錄是公開的：不印網址，也不印連線錯誤的原文（會夾帶主機名稱）。
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const LABEL = { login: "登入設定不完整", database: "資料庫無法讀取", files: "檔案儲存無法讀取", noRecentErrors: "上次檢查之後發生過伺服器錯誤" };

const RUNS = "https://api.github.com/repos/chenchihcu/spi-spc-analyst-web/actions/workflows/site-health.yml/runs?event=schedule&per_page=20";
const FALLBACK_MS = 24 * 3600_000;

/** 上一次排程檢查開始的時間（毫秒）：從那時起的伺服器錯誤都要通知。GitHub 常隔好幾小時才執行，不能用固定時間。
 *  第一次執行或查不到時往前看 24 小時：寧可重複通知，不漏掉 */
export async function previousCheck({ token = "", runId = "", fetchFn = fetch, now = Date.now() } = {}) {
  try {
    const res = await fetchFn(RUNS, { headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal: AbortSignal.timeout(20_000) });
    const runs = (await res.json()).workflow_runs || [];
    const times = runs.filter((r) => String(r.id) !== String(runId) && ["success", "failure"].includes(r.conclusion)).map((r) => Date.parse(r.created_at)).filter((t) => t < now);
    if (times.length) return Math.max(...times);
  } catch (e) { console.log(`::warning::查不到上次檢查的時間，改看最近 24 小時（${e?.name || "錯誤"}）`); }
  return now - FALLBACK_MS;
}

/** 回傳 { ok, message }；連不上時間隔重試，避免網路瞬斷就寄信 */
export async function checkSite(siteUrl, { since = 0, fetchFn = fetch, tries = 3, waitMs = 20_000 } = {}) {
  let url;
  try { url = new URL("/api/health", String(siteUrl).trim()); } catch { return { ok: false, message: "site-url.txt 不是有效的網址（要以 https:// 開頭）" }; }
  if (since) url.searchParams.set("since", String(since));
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
  const file = process.argv[2] || "";
  if (process.env.HAS_KEY === "false" && process.env.GITHUB_EVENT_NAME === "pull_request") {
    // fork 的 PR 拿不到金鑰，只警告；排程或手動執行沒有金鑰代表金鑰被刪或改名，要失敗寄信，不能靜默停檢
    console.log("::warning::沒有讀取網址的金鑰，沒有檢查網站（見 docs/site-health.md）");
  } else if (process.env.HAS_KEY === "false") {
    console.log("::error::沒有讀取網址的金鑰，網站檢查沒有執行（金鑰可能被刪或改名，見 docs/site-health.md）");
    process.exitCode = 1;
  } else {
    const site = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
    // 遮住整個網址與主機名稱：其他工具若意外印出，公開紀錄也只會顯示 ***
    for (const m of [site, URL.canParse(site) ? new URL(site).hostname : ""]) if (m) console.log(`::add-mask::${m}`);
    const r = await checkSite(site, { since: await previousCheck({ token: process.env.GH_TOKEN, runId: process.env.GITHUB_RUN_ID }) });
    console.log(r.ok ? r.message : `::error::${r.message}（處理方式見 docs/site-health.md）`);
    process.exitCode = r.ok ? 0 : 1;
  }
}
