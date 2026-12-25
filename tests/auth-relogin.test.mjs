// 登出時間以秒記錄：同一秒內重新登入要能用，而登出前簽發的憑證（含剛才同一秒重新登入的那一張）登出後仍要失效。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHmac } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { handle, issueToken, COOKIE } from "../lib/auth-handler.mjs";
import { Repo } from "../lib/repo.mjs";

const ORIGIN = "https://spi.example.test";
const USER = "a@example.test";
const PEPPER = "p".repeat(40);
const D = "derived-key-for-tester";
const T = 1_800_000_000; // 固定的秒數；測試內的時刻都由參數傳入，不受執行速度影響

function setup() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["0002_free_plan_schema.sql", "0003_v110.sql", "0007_controlled_coordinate_import.sql", "0008_shares_token_hash.sql"])
    db.exec(fs.readFileSync(new URL(`../cloudflare/migrations/${f}`, import.meta.url), "utf8"));
  const wrap = (sql, args = []) => ({
    bind(...v) { return wrap(sql, v); },
    async first() { return db.prepare(sql).get(...args) || null; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async run() { return { meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
  });
  const repo = new Repo({ prepare: (sql) => wrap(sql) }, {});
  const env = {
    AUTH_USERS: JSON.stringify({ [USER]: `pepper-hmac-sha256$600000$${createHmac("sha256", PEPPER).update(D).digest("hex")}` }),
    AUTH_PEPPER: PEPPER, AUTH_SECRET: "s".repeat(40), LOGIN_LIMIT: { limit: async () => ({ success: true }) },
  };
  const send = (path, init, ms) => handle(new Request(ORIGIN + path, init), env, () => new Response("PAGE"), { now: ms, repo, ip: "203.0.113.1" });
  return {
    env, repo, send,
    login: async (ms) => {
      const r = await send("/__login", { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify({ user: USER, d: D, next: "/" }) }, ms);
      assert.equal(r.status, 200);
      return r.headers.get("set-cookie").split(";")[0];
    },
    logout: async (cookie, ms) => assert.equal((await send("/__logout", { method: "POST", headers: { origin: ORIGIN, cookie } }, ms)).status, 303),
    home: async (cookie, ms) => (await send("/", { headers: { cookie } }, ms)).status,
  };
}

test("登出後同一秒重新登入：新登入可用，登出前的舊登入仍失效", async () => {
  const s = setup(), ms = T * 1000;
  const old = `${COOKIE}=${await issueToken(s.env, USER, T - 60)}`;
  const sameSecond = await s.login(ms + 100); // 與登出同一秒、但在登出之前簽發
  assert.equal(await s.home(old, ms + 150), 200);
  assert.equal(await s.home(sameSecond, ms + 150), 200);
  await s.logout(sameSecond, ms + 200);
  const fresh = await s.login(ms + 300);
  assert.equal(await s.home(fresh, ms + 400), 200, "同一秒重新登入後要能進首頁");
  for (const t of [ms + 400, ms + 5000]) {
    assert.equal(await s.home(old, t), 303, "登出前的舊登入仍失效");
    assert.equal(await s.home(sameSecond, t), 303, "登出前同一秒的登入仍失效");
  }
  assert.equal(await s.home(fresh, ms + 5000), 200, "之後仍有效");
});

test("同一秒內反覆登出、登入：每次登出都讓剛才的登入失效", async () => {
  const s = setup(), ms = T * 1000;
  const revoked = [];
  let cur = await s.login(ms);
  for (let i = 1; i <= 3; i++) {
    await s.logout(cur, ms + i * 100);
    revoked.push(cur);
    for (const c of revoked) assert.equal(await s.home(c, ms + i * 100 + 10), 303, `第 ${i} 次登出後，先前的登入都失效`);
    cur = await s.login(ms + i * 100 + 50);
    assert.equal(await s.home(cur, ms + i * 100 + 60), 200, `第 ${i} 次重新登入可用`);
  }
});

test("較晚才登出：登出時間照實際時間記錄，另一個裝置稍早的登入一併失效", async () => {
  const s = setup(), ms = T * 1000;
  const a = await s.login(ms), b = await s.login(ms + 30_000);
  await s.logout(a, ms + 60_000);
  assert.equal(await s.repo.sessionEpoch(USER), T + 60);
  assert.equal(await s.home(b, ms + 61_000), 303);
  assert.equal(await s.home(await s.login(ms + 61_000), ms + 61_000), 200);
});

test("讀不到登出時間時，登入回 503，不發出可能立刻失效的憑證", async () => {
  const s = setup();
  s.repo.sessionEpoch = async () => { throw new Error("D1 down"); };
  const r = await s.send("/__login", { method: "POST", headers: { origin: ORIGIN }, body: JSON.stringify({ user: USER, d: D, next: "/" }) }, T * 1000);
  assert.equal(r.status, 503);
  assert.equal(r.headers.get("set-cookie"), null);
});
