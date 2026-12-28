// 稽核批次11 B路：BE1 登入本文大小上限＋限流前置、BE2 session epoch 讀取失敗 fail-closed、
// BE3 預設規格版本清單超過 200 版時不得誤判無預設。全部使用合成資料。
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
const T = 1_800_000_000;

function setup(limiter = { limit: async () => ({ success: true }) }) {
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
    AUTH_PEPPER: PEPPER, AUTH_SECRET: "s".repeat(40), LOGIN_LIMIT: limiter,
  };
  const send = (path, init, ms = T * 1000) =>
    handle(new Request(ORIGIN + path, init), env, () => new Response("PAGE"), { now: ms, repo, ip: "203.0.113.1" });
  const loginPost = (body) => send("/__login", { method: "POST", headers: { origin: ORIGIN }, body });
  return { db, env, repo, send, loginPost };
}

test("BE1：登入本文超過上限回 413，不解析、不發 cookie；正常大小仍可登入", async () => {
  const s = setup();
  const big = JSON.stringify({ user: USER, d: D, next: "/", pad: "x".repeat(64 * 1024) });
  const r = await s.loginPost(big);
  assert.equal(r.status, 413, "超大登入本文必須在解析前被大小上限擋下");
  assert.equal(r.headers.get("set-cookie"), null);
  const ok = await s.loginPost(JSON.stringify({ user: USER, d: D, next: "/" }));
  assert.equal(ok.status, 200, "正常大小登入不受影響");
});

test("BE1：限流檢查在讀取/解析本文之前（被限流時不解析無效本文）", async () => {
  let calls = 0;
  const s = setup({ limit: async () => { calls++; return { success: false }; } });
  const r = await s.loginPost("not-json{".repeat(8192));
  assert.equal(r.status, 429, "限流必須先於本文解析，否則無效/超大本文可繞過限流耗資源");
  assert.equal((await r.json()).error, "rate_limited");
  assert.equal(calls, 1);
});

test("BE2：session epoch 讀取失敗時 fail-closed（頁面導登入、API 401），讀取正常時放行", async () => {
  const s = setup();
  const cookie = `${COOKIE}=${await issueToken(s.env, USER, T - 60)}`;
  assert.equal((await s.send("/", { headers: { cookie } })).status, 200, "epoch 讀取正常時放行");
  s.repo.sessionEpoch = async () => { throw new Error("D1 down"); };
  const page = await s.send("/", { headers: { cookie } });
  assert.equal(page.status, 303, "epoch 讀不到時不得放行已登入頁面（登出失效檢查不可 fail-open）");
  assert.match(page.headers.get("location") || "", /^\/__login/);
  const api = await s.send("/api/records", { headers: { cookie } });
  assert.equal(api.status, 401, "epoch 讀不到時 API 必須拒絕");
});

test("BE3：規格版本超過 200 版且預設是舊版時，清單仍含預設版（不誤判無預設）", async () => {
  const s = setup();
  const part = "P-BE3";
  const ins = s.db.prepare(
    "INSERT INTO records (id, kind, part, name, user, created, bytes, sha256, meta) VALUES (?, 'spec', ?, '料號規格.json', ?, ?, 1, ?, ?)"
  );
  for (let ver = 1; ver <= 205; ver++) {
    ins.run(`spec${String(ver).padStart(18, "0")}`, part, USER, ver, `sha${ver}`,
      JSON.stringify({ ver, isDefault: ver === 1, note: "", basedOn: "" }));
  }
  const list = await s.repo.getSpecsForPart(part);
  const def = list.find((x) => x.isDefault);
  assert.ok(def, "預設版在 200 版清單之外時仍必須找得到，否則 captureDefaultSpec 誤判無預設");
  assert.equal(def.ver, 1);
  assert.equal(list[0].ver, 205, "清單仍以新版在前");
  assert.ok(list.length <= 201, "清單維持上限量級（200 + 預設版）");
});
