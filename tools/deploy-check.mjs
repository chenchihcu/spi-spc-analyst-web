// 部署後核對：合併到 main 後，確認「這次合併」真的部署成功，而且正式站正常、版本相符（.github/workflows/deploy-check.yml）。
// 用法：node tools/deploy-check.mjs <存放網址的檔案>（檔案來自私人 repo）
// 執行紀錄是公開的：不印網址、不印錯誤原文。網站是否正常沿用 site-health 的 checkSite。
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { checkSite } from "./site-health.mjs";

const REPO = "chenchihcu/spi-spc-analyst-web";
const BUILD_APP = "cloudflare-workers-and-pages";
const MIN = 60_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 從一個 commit 的 checks 找 Cloudflare 的部署結果；還沒出現回 null，重跑過取最後開始的那次 */
export function findBuild(checkRuns) {
  const mine = (checkRuns || []).filter((c) => c.app?.slug === BUILD_APP && String(c.name).startsWith("Workers Builds"));
  return mine.sort((a, b) => Date.parse(b.started_at || 0) - Date.parse(a.started_at || 0))[0] || null;
}

/** 等 Cloudflare 部署完這個 commit。版本相同（只改文件）時，光看網站分不出新舊，所以一定要看這個 commit 自己的部署結果。
 *  startMs：多久沒開始算沒觸發（2026-12-18 #245 發生過）；buildMs：開始後多久沒完成算逾時 */
export async function waitForBuild(listChecks, { startMs = 10 * MIN, buildMs = 20 * MIN, everyMs = 15_000, now = Date.now, wait = sleep } = {}) {
  const t0 = now();
  let seenAt = 0, read = false;
  for (;;) {
    let build = null;
    try { build = findBuild(await listChecks()); read = true; } catch { /* GitHub 暫時讀不到：下一輪再試，全程讀不到才回報 */ }
    if (build?.status === "completed") {
      if (build.conclusion === "success") return { ok: true, at: Date.parse(build.completed_at) || now() };
      return { ok: false, message: "Cloudflare 部署失敗，正式站還是舊版" };
    }
    if (build && !seenAt) seenAt = now();
    if (seenAt && now() - seenAt >= buildMs) return { ok: false, message: `Cloudflare 部署超過 ${Math.round(buildMs / MIN)} 分鐘還沒完成` };
    if (!seenAt && now() - t0 >= startMs)
      return { ok: false, message: read ? `合併後 ${Math.round(startMs / MIN)} 分鐘內 Cloudflare 沒有開始部署，正式站還是舊版` : "讀不到 GitHub 的部署狀態，沒有核對" };
    await wait(everyMs);
  }
}

/** 部署完成後，等正式站回報正常且版本相符。新版要一點時間才傳到各地，所以版本不符先重試，時間到才算失敗 */
export async function waitForVersion(siteUrl, version, { since, totalMs = 5 * MIN, everyMs = 15_000, now = Date.now, wait = sleep, check = checkSite } = {}) {
  const t0 = now(), want = `v${version}`;
  for (;;) {
    const r = await check(siteUrl, { since });
    if (r.ok && r.message === `網站正常（${want}）`) return { ok: true, message: `部署成功，網站正常（${want}）` };
    if (now() - t0 >= totalMs) return { ok: false, message: r.ok ? `部署完成，但網站版本不是 ${want}：${r.message}` : `部署完成，但${r.message}` };
    await wait(everyMs);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const trial = process.env.GITHUB_EVENT_NAME === "pull_request";
  const fail = (m) => { console.log(`::error::${m}（處理方式見 docs/site-health.md）`); process.exitCode = 1; };
  const file = process.argv[2] || "";
  const site = fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : "";
  for (const m of [site, URL.canParse(site) ? new URL(site).hostname : ""]) if (m) console.log(`::add-mask::${m}`);
  if (process.env.HAS_KEY === "false" && trial) console.log("::warning::沒有讀取網址的金鑰，沒有核對部署（見 docs/site-health.md）");
  else if (!URL.canParse(site)) fail("讀不到網站網址，沒有核對部署（金鑰可能到期、被刪或改名）");
  else {
    // PR 試跑時還沒有新部署：改核對 PR 所依據的 main（合併 commit 的第一個上一代），確認整條路徑走得通
    const git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
    const sha = git("rev-parse", trial ? "HEAD^1" : "HEAD");
    const { version } = JSON.parse(git("show", `${sha}:package.json`));
    const listChecks = async () => {
      const res = await fetch(`https://api.github.com/repos/${REPO}/commits/${sha}/check-runs?per_page=100`, {
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${process.env.GH_TOKEN}` }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()).check_runs;
    };
    console.log(`核對 commit ${sha.slice(0, 7)}（v${version}）${trial ? "：PR 試跑，對象是目前的 main" : ""}`);
    const build = await waitForBuild(listChecks);
    if (!build.ok) fail(build.message);
    else {
      // 只看這次部署之後的伺服器錯誤；更早的由 site-health 通知，不重複寄信
      const r = await waitForVersion(site, version, { since: trial || process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ? Date.now() : build.at });
      if (r.ok) console.log(r.message); else fail(r.message);
    }
  }
}
