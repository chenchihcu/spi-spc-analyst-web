// 網站異常通知：公開的 /api/health 只回正常或異常；排程檢查（tools/site-health.mjs）異常時失敗、且不把網址印進公開紀錄。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import worker, { handleRequest } from "../cloudflare/worker.mjs";
import { handleHealth, markServerError } from "../lib/health.mjs";
import { checkSite, previousCheck } from "../tools/site-health.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";

const HOUR = 3600_000;
const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };
/** 每次換一個 DB 包裝，避開 30 秒快取 */
const fresh = (env, over = {}) => ({ ...env, DB: { prepare: (q) => env.DB.prepare(q), batch: (s) => env.DB.batch(s) }, ...over });
const health = async (env, now, q = "") => { const r = await handleHealth(new Request("https://x.test/api/health" + q), env, "v1", now); return { status: r.status, body: await r.json() }; };

test("不必登入就能讀；正常回 200，內容只有是否正常與版本", async () => {
  const h = await createCloudHarness();
  const r = await handleRequest(new Request("https://x.test/api/health"), h.env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const body = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ["checks", "ok", "version"]);
  assert.deepEqual(body.checks, { login: true, database: true, files: true, noRecentErrors: true });
  assert.equal((await handleRequest(new Request("https://x.test/api/health", { method: "POST" }), h.env)).status, 405);
  h.close();
});

test("資料庫、檔案儲存或登入設定異常時回 503，並指出是哪一項，不夾帶錯誤原文", async () => {
  const h = await createCloudHarness();
  const cases = [
    ["database", { DB: { prepare: () => { throw new Error("SECRET-DETAIL"); } } }],
    ["files", { BLOBS: { head: async () => { throw new Error("SECRET-DETAIL"); } } }],
    ["login", { AUTH_USERS: "" }],
  ];
  for (const [key, over] of cases) {
    const r = await quiet(() => health(fresh(h.env, over)));
    assert.equal(r.status, 503, key);
    assert.equal(r.body.checks[key], false, key);
    assert.ok(!JSON.stringify(r.body).includes("SECRET"));
  }
  h.close();
});

test("伺服器錯誤後 2 小時內回報異常，之後恢復；4xx 不算；連續出錯一分鐘最多寫一次", async () => {
  const h = await createCloudHarness();
  assert.equal((await h.fetch("/api/nope")).status, 404);
  assert.equal(h.db.prepare("SELECT COUNT(*) AS n FROM stats").get().n, 0);

  const id = "x".repeat(22), batch = h.env.DB.batch;
  h.db.prepare("INSERT INTO records (id, kind, name) VALUES (?, 'spi', 'a.csv')").run(id);
  h.env.DB.batch = (s) => { if (s.length > 2) throw new Error("D1 down"); return batch(s); };
  await quiet(async () => { for (let i = 0; i < 3; i++) assert.equal((await h.fetch(`/api/records?id=${id}`, { method: "DELETE" })).status, 503); });
  assert.equal(h.db.prepare("SELECT value FROM stats WHERE key = 'server_error'").get().value, 1);

  const now = Date.now();
  assert.equal((await health(fresh(h.env), now)).body.checks.noRecentErrors, false);
  assert.equal((await health(fresh(h.env), now + 2 * HOUR + 1000)).status, 200);

  // 排程隔 7 小時才執行：帶上次檢查的時間，中間的錯誤不會漏掉；之後那次就不再重複
  const later = now + 7 * HOUR, seen = (since) => health(fresh(h.env), later, `?since=${since}`);
  assert.equal((await seen(now - HOUR)).body.checks.noRecentErrors, false);
  assert.equal((await seen(now + HOUR)).status, 200);
  const at = h.db.prepare("SELECT updated FROM stats WHERE key = 'server_error'").get().updated;
  assert.equal((await seen(at)).status, 503, "與上次檢查同一毫秒的錯誤也算");
  for (const bad of ["abc", "-1", "1e13", "", "99999999999999"]) assert.equal((await seen(bad)).status, 200, `不正確的時間「${bad}」用預設的 2 小時`);
  h.close();
});

test("排程清理失敗也會觸發通知；記錄錯誤本身失敗不影響網站", async () => {
  const h = await createCloudHarness();
  const env = fresh(h.env);
  env.DB.prepare = (q) => { if (/FROM shares/.test(q)) throw new Error("cron fail"); return h.env.DB.prepare(q); };
  await assert.rejects(worker.scheduled({}, env), /cron fail/);
  assert.equal(h.db.prepare("SELECT value FROM stats WHERE key = 'server_error'").get().value, 1);
  await quiet(() => markServerError({ prepare: () => { throw new Error("down"); } }));
  h.close();
});

test("30 秒內重複呼叫不再查資料庫", async () => {
  const h = await createCloudHarness();
  let n = 0;
  const env = fresh(h.env);
  env.DB.prepare = (q) => { n++; return h.env.DB.prepare(q); };
  const now = Date.now();
  for (const t of [0, 1000, 29_000]) await health(env, now + t);
  assert.equal(n, 1);
  await health(env, now + 31_000);
  assert.equal(n, 2);
  h.close();
});

const site = "https://private-name.example.test";
const run = (responses) => {
  let calls = 0;
  const fetchFn = async () => { const r = responses[Math.min(calls++, responses.length - 1)]; if (r instanceof Error) throw r; return r(); };
  return checkSite(site, { fetchFn, waitMs: 0 }).then((r) => ({ ...r, calls }));
};
const reply = (body, status = 200) => () => Response.json(body, { status });

test("排程檢查：正常、瞬斷後恢復算正常；連不上、非預期內容與各項異常都算失敗且訊息不含網址", async () => {
  const good = reply({ ok: true, version: "v1", checks: { database: true } });
  const refused = Object.assign(new Error(`connect ${site}`), { cause: { code: "ECONNREFUSED" } });
  assert.equal((await run([good])).ok, true);
  assert.deepEqual([(await run([refused, good])).ok, (await run([refused, good])).calls], [true, 2]);
  const down = await run([refused]);
  assert.deepEqual([down.ok, down.calls], [false, 3]);
  assert.match(down.message, /連不上網站（ECONNREFUSED）/);
  assert.match((await run([() => new Response("<h1>x</h1>", { status: 500 })])).message, /HTTP 500/);
  const bad = await run([reply({ ok: false, checks: { database: false, files: true, noRecentErrors: false } }, 503)]);
  assert.match(bad.message, /資料庫無法讀取、上次檢查之後發生過伺服器錯誤/);
  const past = await run([reply({ ok: false, checks: { database: true, files: true, noRecentErrors: false } }, 503)]);
  assert.deepEqual([past.ok, past.calls], [false, 1]);
  for (const r of [down, bad, past]) assert.ok(!r.message.includes("private-name"));
  assert.match((await checkSite("not a url")).message, /不是有效的網址/);
});

test("上次檢查的時間：取最近一次有結果的排程，不算這一次與取消的；查不到時往前看 24 小時", async () => {
  const now = Date.parse("2026-12-26T00:00:00Z");
  const list = [["9", null, "2026-12-26T00:00:00Z"], ["8", "cancelled", "2026-12-25T23:00:00Z"], ["7", "failure", "2026-12-25T17:00:00Z"], ["6", "success", "2026-12-25T10:00:00Z"]]
    .map(([id, conclusion, created_at]) => ({ id: Number(id), conclusion, created_at }));
  const ask = (fetchFn) => previousCheck({ runId: "9", token: "t", fetchFn, now });
  let auth = "";
  assert.equal(await ask(async (_u, o) => { auth = o.headers.Authorization; return Response.json({ workflow_runs: list }); }), Date.parse("2026-12-25T17:00:00Z"));
  assert.equal(auth, "Bearer t");
  assert.equal(await ask(async () => Response.json({ workflow_runs: [] })), now - 24 * HOUR);
  const log = console.log; console.log = () => {};
  try { assert.equal(await ask(async () => { throw new Error("x"); }), now - 24 * HOUR); } finally { console.log = log; }

  let asked = "";
  await checkSite(site, { since: 1234567890123, waitMs: 0, fetchFn: async (u) => { asked = String(u); return Response.json({ ok: true, version: "v1", checks: {} }); } });
  assert.equal(new URL(asked).searchParams.get("since"), "1234567890123");
});

test("命令列：沒有金鑰（fork 的 PR）只警告；有金鑰卻讀不到網址要失敗；排程只有讀取權限", () => {
  const cli = (HAS_KEY, GITHUB_EVENT_NAME) => spawnSync(process.execPath, ["tools/site-health.mjs", "no-such-file"], { encoding: "utf8", env: { ...process.env, HAS_KEY, GITHUB_EVENT_NAME } });
  const fork = cli("false", "pull_request");
  assert.equal(fork.status, 0, fork.stderr);
  assert.match(fork.stdout, /::warning::/);
  const noKey = cli("false", "schedule");
  assert.equal(noKey.status, 1, noKey.stderr);
  assert.match(noKey.stdout, /::error::沒有讀取網址的金鑰/);
  const lost = cli("true");
  assert.equal(lost.status, 1);
  assert.match(lost.stdout, /::error::site-url\.txt 不是有效的網址/);
  const yml = fs.readFileSync(".github/workflows/site-health.yml", "utf8");
  assert.ok(/secrets\.GOLDEN_DATA_TOKEN/.test(yml) && /contents: read/.test(yml) && !/: write/.test(yml));
});

test("公開文件與排程檔不寫出網站網址（網址含個人名稱）", () => {
  const files = [".github/workflows/site-health.yml", "README.md", "CHANGELOG.md", ...fs.readdirSync("docs").filter((x) => x.endsWith(".md")).map((x) => `docs/${x}`)];
  for (const f of files) assert.ok(!/https?:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/i.test(fs.readFileSync(f, "utf8")), `${f} 不可寫出網站網址`);
});
