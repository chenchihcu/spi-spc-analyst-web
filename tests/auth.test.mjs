// 網站登入測試（正式站路徑 lib/auth-handler.mjs 與 cloudflare/worker.mjs）：
// 憑證簽章與到期、返回路徑檢查、登入流程、cookie 旗標、身分標頭、安全標頭、設定不完整時拒絕。
// 失敗次數鎖定見 tests/auth-lock.test.mjs；登入頁介面行為見 tests/login-personal.test.mjs。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHmac } from "node:crypto";
import { handle, loginPage, configured, users, issueToken, verifyToken, readCookie, safeNext, COOKIE, SESSION_SECONDS } from "../lib/auth-handler.mjs";
import { CSP } from "../lib/security-headers.mjs";
import { APP_VERSION, APP_BUILT } from "../lib/version.mjs";

const PEPPER = "p".repeat(40);
const cred = (d) => `pepper-hmac-sha256$600000$${createHmac("sha256", PEPPER).update(d).digest("hex")}`;
const D = "derived-key-for-tester";
const E = {
  AUTH_USERS: JSON.stringify({ "Tester@Example.com": cred(D), "bad@x": "not-a-hash" }),
  AUTH_PEPPER: PEPPER, AUTH_SECRET: "x".repeat(40), LOGIN_LIMIT: { limit: async () => ({ success: true }) },
};
const ok = () => new Response("PAGE", { status: 200 });
const login = (body, env = E) => handle(new Request("https://s.example/__login", { method: "POST", body: JSON.stringify(body) }), env, ok);

test("帳號設定：只接受格式正確的密碼紀錄，帳號不分大小寫", () => {
  assert.deepEqual([...users(E).keys()], ["tester@example.com"]);
  assert.equal(users({ AUTH_USERS: "{broken" }).size, 0);
  assert.equal(users({ AUTH_USERS: JSON.stringify({ "a@x.com": `pepper-hmac-sha256$1000$${"0".repeat(64)}` }) }).size, 0, "KDF 次數不符即忽略");
});

test("未設定或設定不完整時一律拒絕（fail closed）", async () => {
  assert.equal(configured(E), true);
  for (const bad of [{}, { ...E, AUTH_SECRET: "short" }, { ...E, AUTH_PEPPER: "short" }, { ...E, AUTH_USERS: "{broken" }]) {
    assert.equal(configured(bad), false);
    assert.equal((await handle(new Request("https://s.example/"), bad, ok)).status, 503);
  }
});

test("憑證：可驗證、竄改或過期即失效、換密鑰、改密碼或刪帳號即失效", async () => {
  const now = 1_800_000_000, t = await issueToken(E, "tester@example.com", now);
  assert.equal(await verifyToken(E, t, now + 60), "tester@example.com");
  assert.equal(await verifyToken(E, t.replace(/.$/, (c) => (c === "0" ? "1" : "0")), now), null);
  assert.equal(await verifyToken(E, t, now + SESSION_SECONDS + 1), null);
  assert.equal(await verifyToken({ ...E, AUTH_SECRET: "y".repeat(40) }, t, now), null);
  assert.equal(await verifyToken(E, "garbage", now), null);
  assert.equal(await verifyToken({ ...E, AUTH_USERS: JSON.stringify({ "tester@example.com": cred("changed") }) }, t, now), null, "改密碼後舊登入失效");
  assert.equal(await verifyToken({ ...E, AUTH_USERS: JSON.stringify({ "other@example.com": cred(D) }) }, t, now), null, "刪除帳號後舊登入失效");
  await assert.rejects(issueToken(E, "nobody@example.com", now), /帳號不存在/);
});

test("cookie 讀取與返回路徑安全檢查", () => {
  assert.equal(readCookie(`a=1; ${COOKIE}=abc; b=2`), "abc");
  assert.equal(safeNext("/spi-spc.html#issues"), "/spi-spc.html#issues");
  for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "/__logout"]) assert.equal(safeNext(bad), "/", bad);
});

test("流程：未登入導向登入頁、API 回 401；登入後可進入；錯誤密碼不發憑證；登出清除", async () => {
  let r = await handle(new Request("https://s.example/spi-spc.html"), E, ok);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get("location"), "/__login?next=%2Fspi-spc.html");
  r = await handle(new Request("https://s.example/api/analyze", { method: "POST", body: "{}" }), E, ok);
  assert.equal(r.status, 401);
  assert.equal((await r.json()).error, "請先登入");

  r = await login({ user: "tester@example.com", d: "wrong", next: "/" });
  assert.equal(r.status, 401);
  assert.equal(r.headers.get("set-cookie"), null);
  r = await login({ user: "nobody@example.com", d: D, next: "/" });
  assert.equal(r.status, 401, "不存在的帳號");
  assert.equal(r.headers.get("set-cookie"), null);

  r = await login({ user: " TESTER@example.com ", d: D, next: "//evil.example" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).next, "/", "不可導向其他網站");
  const cookie = r.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, new RegExp(`Max-Age=${SESSION_SECONDS}`));

  const sess = cookie.split(";")[0];
  r = await handle(new Request("https://s.example/spi-spc.html", { headers: { cookie: sess } }), E, ok);
  assert.equal(await r.text(), "PAGE");

  r = await handle(new Request("https://s.example/__logout"), E, ok);
  assert.equal(r.status, 200, "GET /__logout 只顯示確認頁");
  assert.equal(r.headers.get("set-cookie"), null);
  assert.match(await r.text(), /<form method="post" action="\/__logout">/);
  r = await handle(new Request("https://s.example/__logout", { method: "POST", headers: { cookie: sess, origin: "https://s.example" } }), E, ok);
  assert.equal(r.status, 303);
  assert.match(r.headers.get("set-cookie"), /Max-Age=0/);
});

test("明文密碼欄位、非 JSON 與缺欄位的登入請求一律回 400", async () => {
  assert.equal((await login({ user: "tester@example.com", pass: "12345678", d: D })).status, 400);
  assert.equal((await login({ user: "tester@example.com" })).status, 400);
  const r = await handle(new Request("https://s.example/__login", { method: "POST", body: "user=a&pass=b" }), E, ok);
  assert.equal(r.status, 400);
});

test("登入後：/__me 回傳帳號；API 請求帶 x-spi-user（覆寫用戶端偽造值）；靜態頁不改動", async () => {
  const sess = `${COOKIE}=${await issueToken(E, "tester@example.com")}`;
  let r = await handle(new Request("https://s.example/__me", { headers: { cookie: sess } }), E, ok);
  assert.deepEqual(await r.json(), { user: "tester@example.com" });
  assert.equal((await handle(new Request("https://s.example/__me"), E, ok)).status, 401);
  let seen = null;
  await handle(new Request("https://s.example/api/analyze", { method: "POST", body: "{}", headers: { cookie: sess, "x-spi-user": "evil@x" } }), E, (q) => { seen = q.headers.get("x-spi-user"); return ok(); });
  assert.equal(seen, "tester@example.com");
  let passed = "unset";
  await handle(new Request("https://s.example/spi-spc.html", { headers: { cookie: sess } }), E, (q) => { passed = q; return ok(); });
  assert.equal(passed, undefined, "靜態頁直接放行");
});

test("登入頁跳脫返回路徑，避免注入", async () => {
  const html = await (await loginPage('/"><script>alert(1)</script>')).text();
  assert.ok(!html.includes("<script>alert(1)"));
});

test("登入頁：品牌區、焊墊識別圖、顯示密碼、版本與主頁一致", async () => {
  const main = fs.readFileSync(new URL("../src/next/index.html", import.meta.url), "utf8");
  assert.equal(main.match(/id="appVer">([^<]+)</)[1], "@APP_VERSION@", "主頁版本於 build 時由 lib/version.mjs 帶入，與登入頁同源");
  assert.equal(main.match(/id="appBuilt">([^<]*)</)[1], APP_BUILT, "登入頁更新時間需與主頁一致");
  const page = await (await handle(new Request("https://s.example/__login"), E, ok)).text();
  assert.match(page, /class="brand"/);
  assert.equal((page.match(/class="pad/g) || []).length, 48, "6 × 8 焊墊陣列");
  assert.equal((page.match(/ bad"/g) || []).length, 1, "恰好一顆異常焊墊");
  assert.match(page, /id="tg"[^>]*aria-pressed="false"/);
  assert.ok(page.includes(APP_VERSION));
});

test("安全標頭：登入頁有 CSP、禁止被嵌入、HSTS；_headers 對全站設定相同標頭", async () => {
  const r = await handle(new Request("https://s.example/__login"), E, ok);
  assert.equal(r.headers.get("content-security-policy"), CSP);
  assert.match(r.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  assert.equal(r.headers.get("x-frame-options"), "DENY");
  assert.match(r.headers.get("strict-transport-security"), /max-age=\d+/);
  const headers = fs.readFileSync(new URL("../_headers", import.meta.url), "utf8");
  for (const h of ["Content-Security-Policy", "X-Frame-Options", "Strict-Transport-Security"]) assert.match(headers, new RegExp(h));
  assert.match(CSP, /worker-src[^;]*blob:/, "背景計算需要 blob: worker");
});
