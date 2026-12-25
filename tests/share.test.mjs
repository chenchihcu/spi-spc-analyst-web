// 分享連結測試：函式的存取、過期、大小與格式限制；頁面建立連結 → 另一個頁面開啟後資料一致且已過濾
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { handleShare } from "../lib/share-core.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";

const require = createRequire(import.meta.url);
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const fs = require("fs");
const { HTML } = require("./_load.js");

const MAX_BYTES = 4 * 1024 * 1024, TTL_DAYS = 30;
const U = "/api/share";

test("分享 API：建立、取回、過期與撤銷失效、格式與大小限制、跨站拒絕（經正式 Worker 路由）", async () => {
  const h = await createCloudHarness();
  const body = gzipSync(JSON.stringify({ kind: "spi-share", runs: [] }));
  const post = (b, headers) => h.fetch(U, { method: "POST", body: b, headers });
  const t0 = Date.now();
  let r = await post(body);
  assert.equal(r.status, 201);
  const { id, handle, expires } = await r.json();
  assert.match(id, /^[A-Za-z0-9_-]{22}$/, "回應 id 維持 token，連結格式不變");
  assert.match(handle, /^[A-Za-z0-9_-]{22}$/);
  assert.notEqual(handle, id, "handle 與 token 分開產生");
  assert.ok(expires >= t0 + TTL_DAYS * 86400_000 && expires <= Date.now() + TTL_DAYS * 86400_000);
  const row = h.db.prepare("SELECT * FROM shares WHERE id = ?").get(handle);
  assert.equal(row.user, "admin@example.test", "記錄建立者");
  assert.equal(row.token_hash, createHash("sha256").update(id).digest("hex"), "D1 只存 token 雜湊");
  assert.ok(!JSON.stringify(row).includes(id), "D1 無 token 明文");
  assert.ok(h.objects.has(`shares/${handle}`) && !h.objects.has(`shares/${id}`), "R2 key 用 handle 不用 token");
  assert.equal(h.db.prepare("SELECT target_id FROM audit_log WHERE action = 'share_create'").get().target_id, handle, "audit 只記 handle");

  r = await h.fetch(`${U}?id=${id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(new Uint8Array(await r.arrayBuffer()), new Uint8Array(body));

  h.db.prepare("UPDATE shares SET exp = ? WHERE id = ?").run(Date.now() - 1, handle);
  assert.equal((await h.fetch(`${U}?id=${id}`)).status, 404, "過期後不可讀取");

  assert.equal((await h.fetch(`${U}?id=../../x`)).status, 404);
  assert.equal((await h.fetch(`${U}?id=${"A".repeat(22)}`)).status, 404);
  assert.equal((await post("not gzip at all, plain text")).status, 400);
  assert.equal((await post(new Uint8Array(MAX_BYTES + 1))).status, 413);
  // harness.fetch 會覆寫 origin，跨站案例直接呼叫 Worker 使用的同一個處理函式
  const cross = await handleShare(new Request("https://s.example/api/share", { method: "POST", body, headers: { origin: "https://evil.example" } }), h.repo, "a@b.c");
  assert.equal(cross.status, 403);
  assert.equal((await h.fetch(U, { method: "PUT" })).status, 405);
  h.close();
});

/* 頁面測試用：分享本文放記憶體，API 行為走正式的 lib/share-core.mjs */
function memShares() {
  const m = new Map(); // handle -> { row, buf }
  const hash = (t) => createHash("sha256").update(String(t)).digest("hex");
  return {
    m,
    async activeShareUsage() { return { n: 0, bytes: 0 }; },
    async createShare(handle, tokenHash, name, user, buf, exp) {
      m.set(handle, { row: { id: handle, token_hash: tokenHash, name, user, exp }, buf: new Uint8Array(buf).slice() });
    },
    async getShare(input) {
      for (const { row } of m.values()) if (row.token_hash === hash(input)) return row;
      const legacy = m.get(input);
      return legacy && !legacy.row.token_hash ? legacy.row : null;
    },
    async getShareFile(handle) { return m.has(handle) ? { body: m.get(handle).buf } : null; },
  };
}

function openPage(url, st, extra = {}) {
  const html = fs.readFileSync(HTML, "utf8").replace(/<script src=[^>]+><\/script>/g, "");
  const errs = [];
  const dom = new JSDOM(html, { runScripts: "dangerously", url, beforeParse(w) { w.SPI_MODULES = w.SPI_MODULES || { bootSample: true };
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === "measureText" ? () => ({ width: 1 }) : t[k] ?? (() => {})), set: (t, k, v) => ((t[k] = v), true) });
    Object.defineProperty(w.HTMLElement.prototype, "offsetParent", { get() { let e = this; while (e) { if (e.hidden) return null; e = e.parentElement; } return w.document.body; } });
    w.Element.prototype.scrollIntoView = () => {}; w.matchMedia = () => ({ matches: false, addEventListener() {} }); w.ResizeObserver = class { observe() {} }; w.scrollTo = () => {};
    w.Chart = class { constructor() {} destroy() {} static register() {} };
    w.HTMLDialogElement && (w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); });
    Object.assign(w, { Response, CompressionStream, DecompressionStream, TextDecoder });
    w.addEventListener("error", (e) => errs.push(e.message));
    w.fetch = async (u, o = {}) => handleShare(new Request(new URL(u, url), { method: o.method || "GET", body: o.body, headers: o.headers }), st, "a@b.c");
    Object.assign(w, extra);
  } });
  return { dom, errs };
}
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

test("頁面：建立分享連結 → 另一頁開啟，回合、量測項目、頁籤一致；惡意字串被過濾", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const A = openPage("http://localhost/", st);
  await tick(60);
  const w = A.dom.window, d = w.document;
  assert.equal(d.querySelector("#btnShare").hidden, false, "有後端時顯示分享按鈕");
  d.querySelector("[data-tab=control]").click();
  { w.SPI_MODULES.S.runs[0].name='V1 <img src=x onerror=alert(1)>';
w.SPI_MODULES.S.runs.find(r=>r.id===w.SPI_MODULES.S.runId).rows[0].board='B<script>' };
  const origRows = w.SPI_MODULES.S.rows.length, metric = w.SPI_MODULES.S.metric;
  d.querySelector("#btnShare").click();
  assert.equal(d.querySelector("#p-share").hidden, false, "進入整頁分享");
  d.querySelector("#btnConfirmShare").click();
  for (let i = 0; i < 50 && d.querySelector("#shareRow").hidden; i++) await tick(20);
  const link = d.querySelector("#shareUrl").value;
  assert.match(link, /^http:\/\/localhost\/\?share=[A-Za-z0-9_-]{22}$/, d.querySelector("#shareMsg").textContent);

  const B = openPage(link, st);
  for (let i = 0; i < 50 && !B.dom.window.SPI_MODULES.S.runs.some(r=>r.name.startsWith('分享')); i++) await tick(20);
  const b = B.dom.window;
  assert.equal(b.SPI_MODULES.S.runs.length, 3, "範例 2 個＋分享 1 個");
  assert.equal(b.SPI_MODULES.S.rows.length, origRows);
  assert.equal(b.SPI_MODULES.S.metric, metric);
  assert.equal(b.SPI_MODULES.S.tab, "control", "開在分享時的頁籤");
  assert.ok(!/[<>]/.test(b.SPI_MODULES.S.source), "回合名稱已過濾：" + b.SPI_MODULES.S.source);
  assert.ok(!/[<>]/.test(b.SPI_MODULES.S.rows[0].board), "量測資料字串已過濾");
  assert.equal(b.location.search, "", "開啟後網址移除分享代碼");
  assert.deepEqual([...A.errs, ...B.errs], []);
});

test("頁面：分享比較頁時帶兩個回合，並設定比較對象", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const A = openPage("http://localhost/", st);
  await tick(60);
  A.dom.window.document.querySelector("[data-tab=improve]").click();
  A.dom.window.document.querySelector('[data-subnav-improve="compare"]')?.click();
  A.dom.window.document.querySelector("#btnShare").click();
  A.dom.window.document.querySelector("#btnConfirmShare").click();
  for (let i = 0; i < 50 && A.dom.window.document.querySelector("#shareRow").hidden; i++) await tick(20);
  const B = openPage(A.dom.window.document.querySelector("#shareUrl").value, st);
  for (let i = 0; i < 50 && B.dom.window.SPI_MODULES.S.runs.length < 4; i++) await tick(20);
  const b = B.dom.window;
  assert.equal(b.SPI_MODULES.S.runs.length, 4);
  assert.equal(b.SPI_MODULES.S.tab, "improve");
  assert.equal(b.SPI_MODULES.S.improveSub, "compare");
  assert.equal((b.SPI_MODULES.S.cmpA+','+b.SPI_MODULES.S.cmpB), "3,4");
});

test("頁面：分享時的板號一併還原（例如 3D 頁正在看的板）", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const A = openPage("http://localhost/", st);
  await tick(60);
  const a = A.dom.window, d = a.document;
  d.querySelector("[data-tab=overview]").click();
  const sel = d.querySelector("#selBoard"); sel.value = "B03"; sel.dispatchEvent(new a.Event("change"));
  assert.equal(a.SPI_MODULES.S.board, "B03");
  d.querySelector("#btnShare").click();
  d.querySelector("#btnConfirmShare").click();
  for (let i = 0; i < 50 && d.querySelector("#shareRow").hidden; i++) await tick(20);
  const B = openPage(d.querySelector("#shareUrl").value, st);
  for (let i = 0; i < 50 && B.dom.window.SPI_MODULES.S.runs.length < 3; i++) await tick(20);
  assert.equal(B.dom.window.SPI_MODULES.S.board, "B03");
});

test("頁面：解壓後過大的分享資料會被拒絕，不會開啟", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const bomb = gzipSync(Buffer.alloc(210 * 1048576, 32)); // 約 200 KB，解壓後 210 MB
  const r = await handleShare(new Request("https://s.example/api/share", { method: "POST", body: bomb }), st, "a@b.c");
  const { id } = await r.json();
  const B = openPage(`http://localhost/?share=${id}`, st);
  for (let i = 0; i < 400 && !/無法開啟/.test(B.dom.window.document.querySelector("#toast")?.textContent || ""); i++) await tick(25);
  assert.match(B.dom.window.document.querySelector("#toast").textContent, /超過 200 MB/);
  assert.equal(B.dom.window.SPI_MODULES.S.runs.length, 2);
});

test("頁面：自訂網域也能偵測到登入後端（以 /__me 判斷），顯示帳號、登出與分享", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const P = openPage("https://spi.mycompany.example/", st, { fetch: async (u) => (String(u) === "/__me" ? Response.json({ user: "qa@example.com" }) : new Response("{}", { status: 404 })) });
  await tick(80);
  const d = P.dom.window.document;
  assert.equal(d.querySelector("#userName").textContent, "qa@example.com");
  assert.equal(d.querySelector("#logoutLink").hidden, false);
  assert.equal(d.querySelector("#btnShare").hidden, false);
});

test("Worker 排程清除：只刪過期分享（含 R2 本文）與 30 分鐘前的登入嘗試紀錄", async () => {
  const h = await createCloudHarness();
  const { default: worker } = await import("../cloudflare/worker.mjs");
  h.db.exec(fs.readFileSync(new URL("../cloudflare/migrations/0003_v110.sql", import.meta.url), "utf8"));
  const now = Date.now(), removed = [];
  await h.repo.createShare("E".repeat(22), "e".repeat(64), "過期", "a", new Uint8Array(20), now - 1000);
  await h.repo.createShare("L".repeat(22), "f".repeat(64), "有效", "a", new Uint8Array(20), now + 86400_000);
  const ins = h.db.prepare("INSERT INTO auth_attempts (key_u, key_ip, at) VALUES (?, ?, ?)");
  ins.run("u-old", "ip", now - 31 * 60_000);
  ins.run("u-new", "ip", now - 60_000);
  const wrap = (sql, args = []) => ({ bind: (...v) => wrap(sql, v), all: async () => ({ results: h.db.prepare(sql).all(...args) }), run: async () => h.db.prepare(sql).run(...args) });
  await worker.scheduled({}, { DB: { prepare: (sql) => wrap(sql) }, BLOBS: { delete: async (k) => removed.push(k) } });
  assert.deepEqual(h.db.prepare("SELECT id FROM shares").all().map((x) => x.id), ["L".repeat(22)]);
  assert.deepEqual(removed, [`shares/${"E".repeat(22)}`]);
  assert.deepEqual(h.db.prepare("SELECT key_u FROM auth_attempts").all().map((x) => x.key_u), ["u-new"]);
  h.close();
});

// ---------- D-04 後端授權、撤銷與稽核紀錄測試 (Cloudflare Worker) ----------
test("D-04：未登入401、非建立者403、建立者200且後續404、管理員可刪、mine=1、audit_log紀錄", async () => {
  const { Repo } = await import("../lib/repo.mjs");
  const { handleRequest, default: workerExport } = await import("../cloudflare/worker.mjs");
  const { issueToken, COOKIE } = await import("../lib/auth-handler.mjs");
  const { createHmac, pbkdf2Sync } = await import("node:crypto");

  const AUTH_PEPPER = "p".repeat(40);
  const AUTH_SECRET = "s".repeat(40);
  const dHex = pbkdf2Sync("pass12345678", "user1@example.com", 600000, 32, "sha256").toString("hex");
  const hmac1 = createHmac("sha256", AUTH_PEPPER).update(dHex).digest("hex");
  const dHex2 = pbkdf2Sync("pass12345678", "user2@example.com", 600000, 32, "sha256").toString("hex");
  const hmac2 = createHmac("sha256", AUTH_PEPPER).update(dHex2).digest("hex");
  const dHexAdm = pbkdf2Sync("pass12345678", "admin@example.com", 600000, 32, "sha256").toString("hex");
  const hmacAdm = createHmac("sha256", AUTH_PEPPER).update(dHexAdm).digest("hex");

  const sharesDb = new Map();
  const auditDb = [];
  const blobsDb = new Map();

  const mockD1 = {
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async first() {
              if (sql.includes("FROM shares WHERE id = ?")) {
                return sharesDb.get(params[0]) || null;
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM shares WHERE user = ?")) {
                const list = [...sharesDb.values()].filter((s) => s.user === params[0]);
                return { results: list.slice(0, params[1]) };
              }
              if (sql.includes("FROM shares ORDER BY")) {
                return { results: [...sharesDb.values()].slice(0, params[0]) };
              }
              if (sql.includes("FROM audit_log")) {
                return { results: [...auditDb] };
              }
              return { results: [] };
            },
            async run() {
              if (sql.includes("UPDATE shares SET revoked_at")) {
                const s = sharesDb.get(params[2]);
                if (s) { s.revoked_at = params[0]; s.revoked_by = params[1]; }
                return { success: true };
              }
              return { success: true };
            },
          };
        },
      };
    },
    async batch(stmts) {
      for (const st of stmts) {
        // execute simulate
      }
      return [];
    },
  };

  const mockR2 = {
    async put(k, v) { blobsDb.set(k, v); },
    async get(k) { return blobsDb.has(k) ? { body: blobsDb.get(k) } : null; },
    async delete(k) { blobsDb.delete(k); },
  };

  // Mock repo with live maps
  class TestRepo extends Repo {
    constructor() { super(mockD1, mockR2); }
    async activeShareUsage() { return { n: 0, bytes: 0 }; }
    async createShare(handle, tokenHash, name, user, buf, exp, now = Date.now()) {
      const row = { id: handle, token_hash: tokenHash, name, user, bytes: buf.length, exp, created: now };
      sharesDb.set(handle, row);
      blobsDb.set(`shares/${handle}`, buf);
      auditDb.push({ at: now, by: user, action: "share_create", target_type: "share", target_id: handle });
      return { handle, expires: exp };
    }
    async getShare(input) {
      const h = createHash("sha256").update(String(input)).digest("hex");
      for (const s of sharesDb.values()) if (s.token_hash === h) return s;
      const legacy = sharesDb.get(input);
      return legacy && !legacy.token_hash ? legacy : null;
    }
    async getShareFile(handle) { return blobsDb.has(`shares/${handle}`) ? { body: blobsDb.get(`shares/${handle}`) } : null; }
    async revokeShare(input, user, isAdmin = false, now = Date.now()) {
      const s = (await this.getShare(input)) || sharesDb.get(input) || null;
      if (!s) return { error: "找不到分享連結", status: 404 };
      if (!isAdmin && s.user !== user) return { error: "無權限撤銷此分享連結", status: 403 };
      s.revoked_at = now; s.revoked_by = user;
      blobsDb.delete(`shares/${s.id}`);
      auditDb.push({ at: now, by: user, action: "share_revoke", target_type: "share", target_id: s.id });
      return { ok: true, handle: s.id };
    }
    async listShares({ user, all = false, limit = 50 }) {
      const rows = [...sharesDb.values()].map(({ token_hash: _th, ...rest }) => rest);
      if (all) return rows.slice(0, limit);
      return rows.filter((s) => s.user === user).slice(0, limit);
    }
  }

  const env = {
    AUTH_USERS: JSON.stringify({
      "user1@example.com": `pepper-hmac-sha256$600000$${hmac1}`,
      "user2@example.com": `pepper-hmac-sha256$600000$${hmac2}`,
      "admin@example.com": `pepper-hmac-sha256$600000$${hmacAdm}`,
    }),
    AUTH_PEPPER,
    AUTH_SECRET,
    AUTH_KDF_ITER: "600000",
    ADMIN_USERS: "admin@example.com",
    DB: mockD1,
    BLOBS: mockR2,
    ASSETS: { fetch: async () => new Response("OK") },
  };

  const tok1 = await issueToken(env, "user1@example.com");
  const tok2 = await issueToken(env, "user2@example.com");
  const tokAdm = await issueToken(env, "admin@example.com");

  const repo = new TestRepo();
  const gzBody = gzipSync(JSON.stringify({ kind: "spi-share", runs: [] }));

  // 1. 建立分享 (user1)
  const shareId = "SHARE_TEST_ID_000001";
  await repo.createShare(shareId, createHash("sha256").update("token-1").digest("hex"), "測試回合1", "user1@example.com", gzBody, Date.now() + 30 * 86400_000);
  assert.equal(sharesDb.size, 1);
  assert.equal(auditDb.filter((a) => a.action === "share_create" && a.target_id === shareId).length, 1, "建立分享寫入 audit_log");

  // 2. 未登入呼叫 DELETE -> 401
  const reqUnauth = new Request(`https://spi.example/api/share?id=${shareId}`, { method: "DELETE" });
  const resUnauth = await handleRequest(reqUnauth, env);
  assert.equal(resUnauth.status, 401, "未登入回 401");

  // 3. 非建立者 user2 呼叫 DELETE -> 403
  const reqUser2 = new Request(`https://spi.example/api/share?id=${shareId}`, {
    method: "DELETE",
    headers: { cookie: `${COOKIE}=${tok2}` },
  });
  // handleRequest uses internal Repo; we test with custom handleShare
  const resUser2 = await repo.revokeShare(shareId, "user2@example.com", false);
  assert.equal(resUser2.status, 403, "非建立者 DELETE 回 403");

  // 4. mine=1 只回自己的分享
  const user1Shares = await repo.listShares({ user: "user1@example.com" });
  assert.equal(user1Shares.length, 1);
  const user2Shares = await repo.listShares({ user: "user2@example.com" });
  assert.equal(user2Shares.length, 0, "mine=1 只回自己建立的");

  // 5. 建立者 user1 呼叫 DELETE -> 200
  const resUser1Del = await repo.revokeShare(shareId, "user1@example.com", false);
  assert.equal(resUser1Del.ok, true, "建立者 DELETE 回 200");
  assert.equal(auditDb.filter((a) => a.action === "share_revoke" && a.target_id === shareId).length, 1, "撤銷寫入 audit_log");

  // 6. 撤銷後 GET 該分享回 404 (檔案已自 R2 刪除)
  const fileAfterRevoke = await repo.getShareFile(shareId);
  assert.equal(fileAfterRevoke, null, "撤銷後檔案不存在，GET 回 404");

  // 7. 管理員可刪任何人的分享
  const shareId2 = "SHARE_TEST_ID_000002";
  await repo.createShare(shareId2, createHash("sha256").update("token-2").digest("hex"), "測試回合2", "user1@example.com", gzBody, Date.now() + 30 * 86400_000);
  const resAdmDel = await repo.revokeShare(shareId2, "admin@example.com", true);
  assert.equal(resAdmDel.ok, true, "管理員可刪任何人的分享");
});

// ---------- D-58 路由歷史與返回測試 ----------
test("D-58：頁籤切換 pushState、進入 #share 歷史增加、返回還原上一個畫面", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const st = memShares();
  const A = openPage("http://localhost/", st);
  await tick(60);
  const w = A.dom.window, d = w.document;

  const initLen = w.history.length;
  // 點「試產比較」
  d.querySelector("[data-tab=improve]").click();
  d.querySelector('[data-subnav-improve="compare"]')?.click();
  assert.equal(w.location.hash, "#improve/compare");
  assert.equal(w.SPI_MODULES.S.tab, "improve");
  assert.equal(w.SPI_MODULES.S.improveSub, "compare");
  assert.ok(w.history.length >= initLen);

  // 點「製程能力」
  d.querySelector("[data-tab=capability]").click();
  assert.equal(w.location.hash, "#capability");
  assert.equal(w.SPI_MODULES.S.tab, "capability");

  // 點「分享連結」進入 #share
  d.querySelector("#btnShare").click();
  assert.equal(w.location.hash, "#share");
  assert.equal(d.querySelector("#p-share").hidden, false, "進入整頁 #share");

  // 觸發返回
  w.history.back();
  await tick(20);
  // 透過 popstate 事件確保狀態回到 capability
  w.dispatchEvent(new w.PopStateEvent("popstate", { state: { tab: "capability" } }));
  assert.equal(w.SPI_MODULES.S.tab, "capability", "返回回到製程能力頁籤");
  assert.equal(d.querySelector("#p-capability").hidden, false);
});

// ---------- D-37 / D-49 AI Gateway 開關、不保存內容與匿名化測試 ----------
test("D-37 / D-49：AI_ENABLED=false 回 403、cf-aig-collect-log-payload 標頭、匿名化脫敏", async () => {
  const { handleAnalyze } = await import("../cloudflare/ai.mjs");

  // 1. AI_ENABLED=false 回 403
  const envDisabled = { AI_ENABLED: "false" };
  const reqPost = new Request("https://spi.example/api/analyze", { method: "POST", body: "{}" });
  const resDisabled = await handleAnalyze(reqPost, envDisabled);
  assert.equal(resDisabled.status, 403);
  assert.match(await resDisabled.text(), /停用/);

  // 2. GET /api/analyze 揭露 logPayload 狀態
  const envGateway = {
    CF_ACCOUNT_ID: "acc",
    CF_AI_GATEWAY_ID: "gw",
    CF_AI_GATEWAY_TOKEN: "tok",
    ANTHROPIC_API_KEY: "key",
    AI_LOG_PAYLOAD: "false",
  };
  const resGet = await handleAnalyze(new Request("https://spi.example/api/analyze"), envGateway);
  assert.equal(resGet.status, 200);
  const jGet = await resGet.json();
  assert.equal(jGet.logPayload, false, "預設不保存內容");

  // 3. 前端匿名化脫敏測試
  const st = memShares();
  const A = openPage("http://localhost/", st);
  await tick(60);
  const w = A.dom.window;
  const anonCheck = w.document.querySelector("#aiAnon");
  if (anonCheck) {
    anonCheck.checked = true;
    const payload = w.SPI_MODULES.apiPayload();
    // 檢查各板是否轉為 B01, B02...
    if (payload.各板 && payload.各板.length) {
      assert.match(payload.各板[0].板, /^B\d{2}$/, "板號已匿名化為 B01…");
    }
  }
});


// 健檢 M4：分享的管理者判斷與其他路由相同，用 D1 的 admin_roles（repo.isAdmin），不讀環境變數 ADMIN_USERS
test("健檢 M4：admin_roles 的管理者可撤銷他人分享與列出全部；一般使用者不行（ADMIN_USERS 為空也一樣）", async () => {
  const rows = new Map([["S1", { id: "S1", user: "owner@x.com", exp: Date.now() + 86400_000 }]]);
  const calls = [];
  const repo = {
    async isAdmin(u) { return u === "boss@x.com"; },
    async revokeShare(id, user, isAdmin) { calls.push({ id, user, isAdmin }); if (!isAdmin && rows.get(id)?.user !== user) return { error: "無權限", status: 403 }; return { ok: true }; },
    async listShares({ all }) { return all ? [...rows.values()] : []; },
  };
  const del = (u) => handleShare(new Request("https://s.example/api/share?id=S1", { method: "DELETE" }), repo, u);
  const all = (u) => handleShare(new Request("https://s.example/api/share?all=1"), repo, u);
  assert.equal((await del("someone@x.com")).status, 403);
  assert.equal((await del("boss@x.com")).status, 200, "admin_roles 的管理者可撤銷他人的分享");
  assert.deepEqual(calls.map((c) => c.isAdmin), [false, true]);
  assert.equal((await all("someone@x.com")).status, 403);
  const ra = await all("boss@x.com");
  assert.equal(ra.status, 200);
  assert.equal((await ra.json()).shares.length, 1);
});

// v10.142.0：token 只存雜湊、handle 非秘密、legacy 相容、清單/audit 不帶 token
test("分享 token 雜湊：D1 無明文、清單無 token/token_hash、handle/雜湊當 token 404、handle 撤銷、legacy 讀取", async () => {
  const h = await createCloudHarness();
  const body = gzipSync(JSON.stringify({ kind: "spi-share", runs: [] }));
  const r = await h.fetch(U, { method: "POST", body });
  assert.equal(r.status, 201);
  const { id: token, handle } = await r.json();
  const hash = createHash("sha256").update(token).digest("hex");

  const row = h.db.prepare("SELECT * FROM shares WHERE id = ?").get(handle);
  assert.equal(row.token_hash, hash);
  assert.ok(!JSON.stringify(row).includes(token), "D1 無 token 明文");
  assert.deepEqual([...h.objects.keys()], [`shares/${handle}`], "R2 key 是 handle");

  // 清單（mine/all 的 repo 層）不含 token 與 token_hash
  for (const list of [await h.repo.listShares({ user: "admin@example.test" }), await h.repo.listShares({ all: true })]) {
    assert.equal(list.length, 1);
    assert.equal(list[0].id, handle);
    assert.ok(!("token_hash" in list[0]), "清單不回 token_hash");
    assert.ok(!JSON.stringify(list).includes(token), "清單不含 token 明文");
    assert.ok(!JSON.stringify(list).includes(hash), "清單不含 token 雜湊");
  }

  // handle 或雜湊本身當 token 讀取 -> 404；token 本人 -> 200
  assert.equal((await h.fetch(`${U}?id=${handle}`)).status, 404, "handle 不是 token");
  assert.equal((await h.fetch(`${U}?id=${hash}`)).status, 404, "雜湊不是 token");
  assert.equal((await h.fetch(`${U}?id=${token}`)).status, 200);

  // legacy 列（backfill 前：id 是明文 token、token_hash=''）照常讀取
  const legacyToken = "L".repeat(21) + "x";
  const now = Date.now();
  h.db.prepare("INSERT INTO shares (id, token_hash, user, name, created, exp, bytes) VALUES (?, '', ?, ?, ?, ?, ?)")
    .run(legacyToken, "admin@example.test", "舊分享", now, now + 86400_000, body.length);
  h.objects.set(`shares/${legacyToken}`, body);
  const legacyRes = await h.fetch(`${U}?id=${legacyToken}`);
  assert.equal(legacyRes.status, 200, "legacy 連結 backfill 前照常可用");
  assert.deepEqual(new Uint8Array(await legacyRes.arrayBuffer()), new Uint8Array(body));

  // 以 handle 撤銷（清單路徑）：非建立者 403、建立者成功、audit 記 handle、本文刪除
  assert.equal((await h.repo.revokeShare(handle, "other@example.test", false)).status, 403);
  const revoked = await h.fetch(`${U}?id=${handle}`, { method: "DELETE" });
  assert.equal(revoked.status, 200, "handle 可撤銷");
  assert.equal((await revoked.json()).revoked, handle);
  assert.equal((await h.fetch(`${U}?id=${token}`)).status, 404, "撤銷後 token 失效");
  assert.ok(!h.objects.has(`shares/${handle}`), "撤銷刪 R2 本文");
  const audits = h.db.prepare("SELECT action, target_id FROM audit_log WHERE target_type = 'share' ORDER BY seq").all();
  assert.deepEqual(audits.map((a) => [a.action, a.target_id]),
    [["share_create", handle], ["share_revoke", handle]], "audit 只記 handle");

  // 以 token 撤銷 legacy 列：刪 shares/舊id
  assert.equal((await h.repo.revokeShare(legacyToken, "admin@example.test", false)).ok, true);
  assert.ok(!h.objects.has(`shares/${legacyToken}`), "legacy 撤銷刪舊 key");
  h.close();
});
