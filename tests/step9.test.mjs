// 零伺服器寄信稽核（D-02 / R-MAIL）：本系統不寄信、不保存收件人
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

test("D-02 / R-MAIL：零伺服器寄信稽核（無 /api/mail、無 send_email、無 MAIL_* 變數）", async () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

  // 1. 檢查 wrangler.jsonc
  const wranglerJsonc = fs.readFileSync(path.join(ROOT, "wrangler.jsonc"), "utf8");
  assert.equal(wranglerJsonc.includes("send_email"), false, "wrangler.jsonc 不得包含 send_email binding");
  assert.equal(/\bMAIL_[A-Z0-9_]+\b/.test(wranglerJsonc), false, "wrangler.jsonc 不得包含 MAIL_* 變數");

  // 2. 檢查路由表與後端檔案
  const workerCode = fs.readFileSync(path.join(ROOT, "cloudflare", "worker.mjs"), "utf8");
  assert.equal(workerCode.includes('"/api/mail"'), false, "路由表不得提供 /api/mail");

  // 3. 掃描 cloudflare/ 與 lib/ 目錄中的 .mjs 檔案
  const checkDir = (dir) => {
    const files = fs.readdirSync(dir);
    for (const f of files) {
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      if (st.isDirectory()) checkDir(full);
      else if (f.endsWith(".mjs") || f.endsWith(".js")) {
        const c = fs.readFileSync(full, "utf8");
        assert.equal(c.includes('"/api/mail"'), false, `${f} 不得包含 /api/mail`);
        assert.equal(c.includes("send_email"), false, `${f} 不得包含 send_email`);
        // 排除 EMAIL_RE 等前面有字母的情況，只檢查 MAIL_* 前綴變數
        const mailVarMatches = c.match(/\bMAIL_[A-Z0-9_]+\b/g) || [];
        assert.deepEqual(mailVarMatches, [], `${f} 不得包含 MAIL_* 變數`);
      }
    }
  };
  checkDir(path.join(ROOT, "cloudflare"));
  checkDir(path.join(ROOT, "lib"));
});
