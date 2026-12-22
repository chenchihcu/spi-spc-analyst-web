// 健檢 Low：CI 只給讀取權限、第三方 actions 以 commit SHA 固定；本機機密檔不會被提交。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { execSync } from "node:child_process";

const root = new URL("..", import.meta.url);
test("CI：permissions 只有 contents: read，uses 全部以 40 碼 SHA 固定", () => {
  for (const f of fs.readdirSync(new URL(".github/workflows/", root))) {
    const y = fs.readFileSync(new URL(`.github/workflows/${f}`, root), "utf8");
    assert.match(y, /^permissions:\s*\n\s+contents:\s*read\s*$/m, `${f} 要有 permissions: contents: read`);
    const uses = [...y.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)].map((m) => m[1]);
    assert.ok(uses.length, `${f} 有 uses`);
    for (const u of uses) assert.match(u, /@[0-9a-f]{40}$/, `${f}：${u} 要以 commit SHA 固定`);
  }
});

test(".gitignore 擋下 .dev.vars、.env、私鑰", () => {
  for (const p of [".dev.vars", ".env", ".env.local", "secrets/prod.pem", "tls.key"]) {
    const out = execSync(`git check-ignore --no-index -q "${p}" && echo ignored || echo tracked`, { cwd: new URL(".", root), encoding: "utf8" }).trim();
    assert.equal(out, "ignored", `${p} 應被忽略`);
  }
});
