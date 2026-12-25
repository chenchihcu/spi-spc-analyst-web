// 健檢 Low：登出要讓憑證失效（記錄登出時間點，之前簽發的憑證作廢）、登出改走同源 POST；
// 所有寫入類請求（/api/*、登入、登出）統一檢查 Origin。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleRequest } from "../cloudflare/worker.mjs";
import { issueToken, COOKIE, crossOrigin } from "../lib/auth-handler.mjs";

const ORIGIN = "https://spi.example.test";
const USER = "a@example.test";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  for (const f of ["0002_free_plan_schema.sql", "0007_controlled_coordinate_import.sql", "0008_shares_token_hash.sql"])
    db.exec(fs.readFileSync(new URL(`../cloudflare/migrations/${f}`, import.meta.url), "utf8"));
  const wrap = (sql, args = []) => ({
    bind(...v) { return wrap(sql, v); },
    first() { return db.prepare(sql).get(...args) || null; },
    all() { return { results: db.prepare(sql).all(...args) }; },
    run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  const DB = { prepare: (sql) => wrap(sql), batch(stmts) { db.exec("BEGIN"); try { const r = stmts.map((s) => s.run()); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } } };
  const objects = new Map();
  const BLOBS = { put: async (k, v) => { objects.set(k, v); }, get: async (k) => (objects.has(k) ? { body: objects.get(k), arrayBuffer: async () => objects.get(k) } : null), delete: async (k) => { objects.delete(k); } };
  return {
    DB, BLOBS, ASSETS: { fetch: async () => new Response("PAGE") },
    AUTH_USERS: JSON.stringify({ [USER]: `pepper-hmac-sha256$600000$${"a".repeat(64)}` }),
    AUTH_PEPPER: "p".repeat(40), AUTH_SECRET: "s".repeat(40), AUTH_KDF_ITER: "600000", INITIAL_ADMIN_USER: USER,
  };
}

test("crossOrigin：只有不同源的寫入類請求算跨站；沒帶 Origin（非瀏覽器）與 GET 不擋", () => {
  const mk = (method, origin) => new Request(ORIGIN + "/api/x", { method, headers: origin ? { origin } : {} });
  assert.equal(crossOrigin(mk("POST", "https://evil.example")), true);
  assert.equal(crossOrigin(mk("DELETE", "https://evil.example")), true);
  assert.equal(crossOrigin(mk("POST", ORIGIN)), false);
  assert.equal(crossOrigin(mk("POST")), false);
  assert.equal(crossOrigin(mk("GET", "https://evil.example")), false);
});

test("健檢 Low：登出後舊憑證失效；登出只接受同源 POST", async () => {
  const env = makeEnv();
  const now = Math.floor(Date.now() / 1000);
  const cookie = `${COOKIE}=${await issueToken(env, USER, now - 60)}`;
  const api = () => handleRequest(new Request(ORIGIN + "/api/records?counts=1", { headers: { cookie } }), env);
  assert.equal((await api()).status, 200, "登入中可讀");

  const getLogout = await handleRequest(new Request(ORIGIN + "/__logout", { headers: { cookie } }), env);
  assert.equal(getLogout.status, 200);
  assert.equal(getLogout.headers.get("set-cookie"), null, "GET 不會登出（避免其他網站用連結或圖片把人登出）");
  assert.equal((await api()).status, 200);

  const evil = await handleRequest(new Request(ORIGIN + "/__logout", { method: "POST", headers: { cookie, origin: "https://evil.example" } }), env);
  assert.equal(evil.status, 403);
  assert.equal((await api()).status, 200, "跨站登出被擋，憑證仍有效");

  const out = await handleRequest(new Request(ORIGIN + "/__logout", { method: "POST", headers: { cookie, origin: ORIGIN } }), env);
  assert.equal(out.status, 303);
  assert.match(out.headers.get("set-cookie"), /Max-Age=0/);
  const after = await api();
  assert.equal(after.status, 401, "登出前簽發的憑證（即使被複製保存）不能再用");

  const fresh = `${COOKIE}=${await issueToken(env, USER, Math.floor(Date.now() / 1000) + 2)}`;
  assert.equal((await handleRequest(new Request(ORIGIN + "/api/records?counts=1", { headers: { cookie: fresh } }), env)).status, 200, "重新登入後的新憑證可用");
});

test("健檢 Low：/api/* 寫入與登入的跨站請求一律 403", async () => {
  const env = makeEnv();
  const cookie = `${COOKIE}=${await issueToken(env, USER)}`;
  const evilHdr = { cookie, origin: "https://evil.example", "content-type": "application/json" };
  for (const [path, method] of [["/api/share", "POST"], ["/api/share?id=x", "DELETE"], ["/api/analyze", "PUT"], ["/api/records", "PATCH"], ["/api/records", "DELETE"]]) {
    const r = await handleRequest(new Request(ORIGIN + path, { method, headers: evilHdr, body: method === "DELETE" ? undefined : "{}" }), env);
    assert.equal(r.status, 403, `${method} ${path}`);
    assert.match((await r.json()).error, /不接受其他網站/);
  }
  const login = await handleRequest(new Request(ORIGIN + "/__login", { method: "POST", headers: { origin: "https://evil.example" }, body: JSON.stringify({ user: USER, d: "x" }) }), env);
  assert.equal(login.status, 403, "跨站登入（login CSRF）被擋");
});
