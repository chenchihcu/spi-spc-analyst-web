// 稽核批次12 B路：料號快取、管理者清單錯誤、分享配額競態。全部使用合成資料。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createCloudHarness } from "./_cloud-harness.mjs";
import { RecDB, adminUsersList } from "../src/ui/records-db.mjs";

const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");

test("B路1 料號快取：載入失敗不快取成假空清單，下次重查；refresh 通知已掛載者重查", async () => {
  const { createPartCatalogCache } = await import("../src/next/part-catalog-cache.mjs");
  let calls = 0;
  const cache = createPartCatalogCache(async () => {
    calls++;
    if (calls === 1) throw new Error("暫時失敗");
    return [{ part: "P" + calls, rev: "A1", side: "TOP", n: 1 }];
  });
  assert.deepEqual(await cache.get(), [], "失敗當次回空清單不丟錯給畫面");
  assert.deepEqual((await cache.get()).map((x) => x.part), ["P2"], "失敗不得被快取，下次必須重查");
  assert.equal(calls, 2);
  assert.deepEqual((await cache.get()).map((x) => x.part), ["P2"], "成功結果才快取");
  assert.equal(calls, 2, "成功後同頁不重查");
  let notified = 0;
  const off = cache.subscribe(() => { notified++; });
  cache.refresh();
  assert.equal(notified, 1, "refresh 必須通知已掛載元件，否則畫面留舊清單");
  assert.deepEqual((await cache.get()).map((x) => x.part), ["P3"], "refresh 後重查新料號");
  off();
  cache.refresh();
  assert.equal(notified, 1, "取消訂閱後不再通知");
  // 畫面接線：hook 訂閱 refresh、partCatalog 格式錯誤不得假裝空清單
  const pick = read("src/next/part-pick.tsx");
  assert.match(pick, /createPartCatalogCache\(partCatalog\)/);
  assert.match(pick, /\.subscribe\(/);
  assert.doesNotMatch(pick, /\.catch\(\(\) => \[\]\)/, "不得再把失敗快取成空清單");
  assert.match(read("src/next/engine.mjs"), /if \(!Array\.isArray\(j\.parts\)\) throw/, "catalog 格式錯誤要丟錯，不回假空清單");
});

test("B路2 管理者清單：格式錯誤丟錯不回假空清單；非 403 載入錯誤要顯示不吞掉", async () => {
  const orig = RecDB.jfetch;
  try {
    RecDB.jfetch = async () => ({});
    await assert.rejects(() => adminUsersList(), /管理者清單/, "缺 users 欄位不得假裝空清單");
    RecDB.jfetch = async () => ({ users: "nope" });
    await assert.rejects(() => adminUsersList(), /管理者清單/);
    RecDB.jfetch = async () => ({ users: [{ user: "a@example.test", isAdmin: true }] });
    assert.deepEqual(await adminUsersList(), [{ user: "a@example.test", isAdmin: true }], "正常清單照常回傳");
    RecDB.jfetch = async () => { throw Object.assign(new Error("伺服器錯誤"), { status: 500 }); };
    await assert.rejects(() => adminUsersList(), /伺服器錯誤/, "載入錯誤往外丟，由畫面顯示");
  } finally {
    RecDB.jfetch = orig;
  }
  const ui = read("src/next/admin-users.tsx");
  assert.match(ui, /statusOf\(ex\) === 403\) setAllowed\(false\)/, "403 非管理者仍整區不顯示");
  assert.match(ui, /else \{ setAllowed\(true\); setErr\(/, "非 403 錯誤必須顯示錯誤區，不得因 allowed=false 被吞掉");
});

test("B路4 分享配額競態：併發建立不得繞過每人上限，超額回 429 且不留列／檔／稽核", async () => {
  const h = await createCloudHarness();
  try {
    const now = Date.now();
    const ins = h.db.prepare("INSERT INTO shares (id, token_hash, user, name, created, exp, bytes) VALUES (?, ?, 'admin@example.test', '既有', ?, ?, 20)");
    for (let i = 0; i < 99; i++) ins.run("S" + String(i).padStart(21, "0"), "h" + i, now, now + 86400_000);
    const body = gzipSync(JSON.stringify({ kind: "spi-share", runs: [] }));
    // 模擬 D1 網路往返延遲：用量檢查與建立之間有空窗，併發請求會同時通過檢查
    const { handleShare } = await import("../lib/share-core.mjs");
    const origUsage = h.repo.activeShareUsage.bind(h.repo);
    h.repo.activeShareUsage = async (...a) => { const u = await origUsage(...a); await new Promise((r) => setTimeout(r, 20)); return u; };
    const post = () => handleShare(new Request("https://example.test/api/share", { method: "POST", body, headers: { origin: "https://example.test" } }), h.repo, "admin@example.test");
    const rs = await Promise.all(Array.from({ length: 5 }, post));
    const statuses = rs.map((r) => r.status).sort();
    assert.deepEqual(statuses, [201, 429, 429, 429, 429], "99 筆既有＋5 併發只能成功 1 筆");
    assert.equal(h.db.prepare("SELECT COUNT(*) AS n FROM shares WHERE user = 'admin@example.test' AND revoked_at = 0 AND exp > ?").get(now).n, 100, "有效分享不得超過上限 100");
    assert.equal(h.objects.size, 1, "超額被擋的分享不得留 R2 孤兒檔");
    assert.equal(h.db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'share_create'").get().n, 1, "超額被擋不得留 share_create 稽核");
  } finally {
    h.close();
  }
});
