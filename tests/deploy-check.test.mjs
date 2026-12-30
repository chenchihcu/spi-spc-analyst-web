// 部署後核對：不在舊版上誤判成功、不因部署較慢或讀取瞬斷誤報；紀錄不含網址。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { findBuild, waitForBuild, waitForVersion } from "../tools/deploy-check.mjs";

const MIN = 60_000;
const cf = (status, conclusion = null, started_at = "2026-12-30T00:00:10Z", completed_at = "2026-12-30T00:01:10Z") =>
  ({ name: "Workers Builds: spi-spc-analyst", app: { slug: "cloudflare-workers-and-pages" }, status, conclusion, started_at, completed_at });
/** 假時鐘：每次等待就前進，不用真的等 */
const clock = () => { let t = 1_000_000; return { now: () => t, wait: async (ms) => { t += ms; }, elapsed: () => t - 1_000_000 }; };
const build = (at) => { const c = clock(); return waitForBuild(async () => at(c.elapsed()), { now: c.now, wait: c.wait }).then((r) => ({ ...r, took: c.elapsed() })); };

test("只認 Cloudflare 對這個 commit 的部署；別的檢查同名也不算，重跑過取最後一次", () => {
  assert.equal(findBuild([{ ...cf("completed", "success"), app: { slug: "github-actions" } }, { name: "test", app: { slug: "cloudflare-workers-and-pages" } }]), null);
  assert.equal(findBuild(undefined), null);
  const again = [cf("completed", "failure"), cf("completed", "success", "2026-12-30T00:05:00Z")];
  assert.equal(findBuild(again).conclusion, "success");
  assert.equal(findBuild([...again].reverse()).conclusion, "success");
});

test("等到部署成功才算；進行中不算成功，也不誤報", async () => {
  const r = await build((ms) => ms < MIN ? [] : ms < 18 * MIN ? [cf("in_progress")] : [cf("completed", "success")]);
  assert.deepEqual([r.ok, r.at], [true, Date.parse("2026-12-30T00:01:10Z")]);
  assert.ok(r.took >= 18 * MIN);
});

test("沒有觸發、部署失敗、逾時都算失敗，訊息分得出來", async () => {
  const none = await build(() => [{ name: "test", app: { slug: "github-actions" }, status: "completed", conclusion: "success" }]);
  assert.equal(none.ok, false);
  assert.match(none.message, /沒有開始部署，正式站還是舊版/);
  assert.equal(none.took, 10 * MIN);
  for (const c of ["failure", "cancelled", "timed_out", "neutral", null]) assert.match((await build(() => [cf("completed", c)])).message, /部署失敗/, String(c));
  const slow = await build((ms) => ms < 5 * MIN ? [] : [cf("in_progress")]);
  assert.match(slow.message, /超過 20 分鐘/);
  assert.equal(slow.took, 25 * MIN);
});

test("GitHub 讀取瞬斷會再試；全程讀不到要說「沒有核對」，不說成沒有部署", async () => {
  assert.equal((await build((ms) => { if (ms < 2 * MIN) throw new Error("x"); return [cf("completed", "success")]; })).ok, true);
  const down = await build(() => { throw new Error("SECRET-HOST"); });
  assert.match(down.message, /讀不到 GitHub 的部署狀態，沒有核對/);
  assert.ok(!down.message.includes("SECRET"));
});

const version = (at) => { const c = clock(), asked = []; return waitForVersion("https://x.test", "10.9.0", { since: 123, now: c.now, wait: c.wait, check: async (_u, o) => { asked.push(o.since); return at(c.elapsed()); } }).then((r) => ({ ...r, took: c.elapsed(), asked })); };
const up = (v) => ({ ok: true, message: `網站正常（${v}）` });

test("版本要完全相符：先看到舊版會重試，一直是舊版就失敗", async () => {
  const r = await version((ms) => up(ms < MIN ? "v10.8.0" : "v10.9.0"));
  assert.deepEqual([r.ok, r.message], [true, "部署成功，網站正常（v10.9.0）"]);
  assert.ok(r.asked.every((s) => s === 123), "伺服器錯誤只從這次部署起算");
  for (const old of ["v10.8.0", "v10.9.01", "v110.9.0", "undefined"]) {
    const bad = await version(() => up(old));
    assert.deepEqual([bad.ok, bad.took], [false, 5 * MIN], old);
    assert.match(bad.message, /網站版本不是 v10\.9\.0/);
  }
});

test("版本對但網站不正常也算失敗，並說出是哪一項", async () => {
  const r = await version(() => ({ ok: false, message: "資料庫無法讀取" }));
  assert.deepEqual([r.ok, r.message], [false, "部署完成，但資料庫無法讀取"]);
});

test("命令列：fork 的 PR 沒有金鑰只警告；合併後讀不到網址要失敗", () => {
  const cli = (HAS_KEY, GITHUB_EVENT_NAME) => spawnSync(process.execPath, ["tools/deploy-check.mjs", "no-such-file"], { encoding: "utf8", env: { ...process.env, HAS_KEY, GITHUB_EVENT_NAME } });
  const fork = cli("false", "pull_request");
  assert.equal(fork.status, 0, fork.stderr);
  assert.match(fork.stdout, /::warning::/);
  for (const [key, event] of [["false", "push"], ["true", "push"], ["true", "pull_request"]]) {
    const r = cli(key, event);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stdout, /::error::讀不到網站網址/);
  }
});

test("排程檔：只有讀取權限、不寫網址；會取消被取代的那次", () => {
  const yml = fs.readFileSync(".github/workflows/deploy-check.yml", "utf8");
  assert.ok(!/:\s*write/.test(yml) && !/pull_request_target/.test(yml) && !/workers\.dev/i.test(yml));
  assert.match(yml, /cancel-in-progress: true/);
});
