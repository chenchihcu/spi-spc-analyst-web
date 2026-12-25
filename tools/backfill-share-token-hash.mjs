// tools/backfill-share-token-hash.mjs：一次性 backfill（v10.142.0）
// 把 legacy 分享列（token_hash=''，shares.id 仍是明文 token）轉成 handle + token_hash：
//   1. 產新 handle，token_hash = SHA-256(舊 id)（舊連結照常可用）
//   2. R2 物件 shares/<舊 id> 複製到 shares/<handle>
//   3. D1 更新 id/token_hash（WHERE token_hash='' 保證冪等、競態安全）
//   4. audit_log 清除明文 token（target_id 與 detail 內的舊 id 換成 handle）
//   5. 刪 R2 舊 key
// 冪等：只處理 token_hash='' 的列，中斷後重跑只處理剩下的；已轉換列不動。
// 用法（部署順序：migration 0008 套用 -> 程式部署 -> 本 script）：
//   node tools/backfill-share-token-hash.mjs           # dry-run，只列筆數
//   node tools/backfill-share-token-hash.mjs --apply   # 實際執行（需 wrangler 已登入）
// log 只印截斷識別碼，不印 token 明文。
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DB = "spi-spc";
const BUCKET = "spi-spc-record";
const APPLY = process.argv.includes("--apply");
const ID_RE = /^[A-Za-z0-9_-]{22}$/;
const short = (v) => `${String(v).slice(0, 6)}…`;

function wrangler(args, { json = false } = {}) {
  const out = execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return json ? JSON.parse(out) : out;
}

function d1(sql) {
  const res = wrangler(["d1", "execute", DB, "--remote", "--json", "--command", sql], { json: true });
  const first = Array.isArray(res) ? res[0] : res;
  return { results: first?.results || [], changes: first?.meta?.changes ?? 0 };
}

// SQL 內插只允許已驗證格式的識別碼（base64url 22 碼／hex 64 碼），其餘一律中止
function lit(v, re) {
  if (!re.test(v)) throw new Error(`識別碼格式不正確，中止：${short(v)}`);
  return `'${v}'`;
}

const legacy = d1("SELECT id, exp, revoked_at FROM shares WHERE token_hash = '' ORDER BY created").results;
console.log(`legacy 分享列：${legacy.length} 筆${APPLY ? "" : "（dry-run，加 --apply 執行）"}`);
if (!APPLY || legacy.length === 0) process.exit(0);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "spi-share-backfill-"));
let done = 0, skipped = 0;
try {
  for (const row of legacy) {
    const oldId = String(row.id);
    if (!ID_RE.test(oldId)) { console.log(`跳過格式異常列 ${short(oldId)}`); skipped += 1; continue; }
    const handle = randomBytes(16).toString("base64url");
    const tokenHash = createHash("sha256").update(oldId).digest("hex");
    const active = !row.revoked_at && Number(row.exp) > Date.now();
    const tmpFile = path.join(tmpDir, handle);

    // 1) R2 複製（已撤銷/過期列本文可能已刪，取不到不擋轉換；有效列取不到就跳過待重跑）
    let copied = false;
    try {
      wrangler(["r2", "object", "get", `${BUCKET}/shares/${oldId}`, "--remote", "--file", tmpFile]);
      wrangler(["r2", "object", "put", `${BUCKET}/shares/${handle}`, "--remote", "--file", tmpFile,
        "--content-type", "application/gzip"]);
      copied = true;
    } catch (e) {
      if (active) { console.log(`跳過 ${short(oldId)}：R2 本文複製失敗（${String(e.message || e).slice(0, 120)}）`); skipped += 1; continue; }
    }

    // 2) D1 轉換（冪等條件：仍是 legacy 才更新；0 列代表已被處理，回收新 key）
    const upd = d1(`UPDATE shares SET id = ${lit(handle, ID_RE)}, token_hash = ${lit(tokenHash, /^[0-9a-f]{64}$/)}`
      + ` WHERE id = ${lit(oldId, ID_RE)} AND token_hash = ''`);
    if (!upd.changes) {
      if (copied) { try { wrangler(["r2", "object", "delete", `${BUCKET}/shares/${handle}`, "--remote"]); } catch { /* 孤兒 handle key 無秘密，留待清理 */ } }
      skipped += 1;
      continue;
    }

    // 3) audit 清除明文 token（target_id 與 detail 內嵌的舊 id）
    d1(`UPDATE audit_log SET target_id = ${lit(handle, ID_RE)} WHERE target_type = 'share' AND target_id = ${lit(oldId, ID_RE)}`);
    d1(`UPDATE audit_log SET detail = replace(detail, ${lit(oldId, ID_RE)}, ${lit(handle, ID_RE)})`
      + ` WHERE instr(detail, ${lit(oldId, ID_RE)}) > 0`);

    // 4) 刪舊 key（key 名本身就是 token）
    try { wrangler(["r2", "object", "delete", `${BUCKET}/shares/${oldId}`, "--remote"]); }
    catch { console.log(`警告 ${short(oldId)}：舊 R2 key 刪除失敗，請手動刪除 shares/${short(oldId)}`); }

    done += 1;
    console.log(`已轉換 ${short(oldId)} -> handle ${short(handle)}${copied ? "" : "（無本文，僅轉換紀錄）"}`);
  }
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
console.log(`完成：轉換 ${done} 筆，跳過 ${skipped} 筆。重跑本 script 應顯示 legacy 0 筆。`);
