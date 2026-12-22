// 健檢 Low：本文邊讀邊檢查大小、每人分享上限、記錄庫 offset 分頁上限。
import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { readBodyLimited } from "../lib/body-limit.mjs";
import { handleShare, MAX_SHARES_PER_USER } from "../lib/share-core.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";

/** 沒有 Content-Length、分段送來的本文；記下實際被讀了多少 */
function chunked(total, chunk = 64 * 1024) {
  let sent = 0;
  const stream = new ReadableStream({
    pull(c) {
      if (sent >= total) { c.close(); return; }
      const n = Math.min(chunk, total - sent);
      sent += n;
      c.enqueue(new Uint8Array(n));
    },
  });
  return { req: new Request("https://s.example/api/share", { method: "POST", body: stream, duplex: "half" }), read: () => sent };
}

test("readBodyLimited：沒有 Content-Length 的大本文讀到上限就停，不會整個讀進記憶體", async () => {
  const big = chunked(50 * 1024 * 1024);
  assert.equal(await readBodyLimited(big.req, 4 * 1024 * 1024), null);
  assert.ok(big.read() < 6 * 1024 * 1024, `只讀了 ${big.read()} bytes`);
  const small = chunked(1000);
  assert.equal((await readBodyLimited(small.req, 4 * 1024 * 1024)).length, 1000);
  const declared = new Request("https://s.example/x", { method: "POST", body: "x", headers: { "content-length": String(5 * 1024 * 1024) } });
  assert.equal(await readBodyLimited(declared, 4 * 1024 * 1024), null, "宣告的長度已超過就不讀");
});

test("健檢 Low：每人有效分享數達上限時回 429；撤銷或到期的不計", async () => {
  const h = await createCloudHarness();
  try {
    const now = Date.now();
    const ins = h.db.prepare("INSERT INTO shares (id, user, name, created, exp, bytes, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (let i = 0; i < MAX_SHARES_PER_USER; i++) ins.run(`s${i}`, "a@b.c", "x", now, now + 86400000, 100, 0);
    ins.run("old", "a@b.c", "x", now, now - 1, 100, 0);
    const body = gzipSync(Buffer.from(JSON.stringify({ runs: [] }).padEnd(200, " ")));
    const post = () => handleShare(new Request("https://s.example/api/share", { method: "POST", body }), h.repo, "a@b.c");
    const full = await post();
    assert.equal(full.status, 429);
    assert.match((await full.json()).error, /有效分享已達上限/);
    assert.equal((await handleShare(new Request("https://s.example/api/share", { method: "POST", body }), h.repo, "other@b.c")).status, 201, "別人不受影響");
    h.db.prepare("UPDATE shares SET revoked_at = ? WHERE id = 's0'").run(now);
    assert.equal((await post()).status, 201, "撤銷一筆後可再分享");
  } finally { h.close(); }
});

test("健檢 Low：記錄庫以 offset 分頁時，超過 5000 筆深度回 400", async () => {
  const h = await createCloudHarness();
  try {
    const deep = await h.fetch("/api/records?view=page&kind=spi&sort=measured&cursor=o:5050");
    assert.equal(deep.status, 400);
    assert.match((await deep.json()).error, /縮小範圍/);
    assert.equal((await h.fetch("/api/records?view=page&kind=spi&sort=measured&cursor=o:50")).status, 200);
  } finally { h.close(); }
});
