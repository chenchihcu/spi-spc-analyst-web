// mutation-check 被 SIGTERM／SIGHUP／SIGINT 終止時，必須把 src/ 還原（2026-12-15：pkill 留下被破壞的 src/ui/comp-scope.mjs）
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "lib"))].filter((f) => /\.(mjs|html)$/.test(f));
const snap = () => new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
// 外層 node --test 會設 NODE_TEST_CONTEXT，內層 node --test 看到它就不會真的執行檔案
const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 在 src/ 全部檔案中恰好出現一次的一行（含 lib/），當作破壞的 from
function uniqueLine(orig) {
  const all = [...orig.values()].join("\n");
  for (const t of orig.values()) for (const line of t.split(/\r?\n/)) {
    const s = line.trim();
    if (s.length >= 30 && !s.includes("\\") && all.split(s).length === 2) return s;
  }
  throw new Error("找不到唯一的行");
}

// Windows 沒有 POSIX 信號：kill() 一律強制終止，信號處理器不會執行；該平台的還原由下方 SIGKILL 測試（下次啟動自動還原）涵蓋
const NO_SIGNALS = process.platform === "win32" && "Windows 沒有 POSIX 信號，強制終止後的還原由 SIGKILL 測試涵蓋";
for (const sig of ["SIGTERM", "SIGHUP", "SIGINT"]) {
  test(`mutation-check 收到 ${sig} 時還原 src/`, { skip: NO_SIGNALS }, async () => {
    const orig = snap();
    const dir = mkdtempSync(path.join(tmpdir(), "mut-"));
    const sleeper = path.join(dir, "sleep.test.js");
    const marker = path.join(dir, "started");
    writeFileSync(sleeper, `require("fs").writeFileSync(${JSON.stringify(marker)}, String(process.pid)); setTimeout(() => {}, 60000);\n`);
    const spec = path.join(dir, "spec.json");
    const from = uniqueLine(orig);
    writeFileSync(spec, JSON.stringify({ test: sleeper, mutations: [{ name: "x", from, to: from + " /*MUT*/" }] }));
    const child = spawn(process.execPath, [path.join(ROOT, "tools", "mutation-check.mjs"), spec], { cwd: ROOT, stdio: "ignore", env });
    const exited = new Promise((r) => child.on("exit", (code, s) => r({ code, s })));
    try {
      let mutated = false;
      for (let i = 0; i < 200 && !mutated; i++) { await sleep(50); mutated = files.some((f) => readFileSync(f, "utf8") !== orig.get(f)); }
      assert.ok(mutated, "前提：破壞已套用到 src/");
      for (let i = 0; i < 200 && !existsSync(marker); i++) await sleep(50);
      assert.ok(existsSync(marker), "前提：被破壞後的測試子行程已在執行");
      child.kill(sig);
      const r = await Promise.race([exited, sleep(10000).then(() => "timeout")]);
      assert.notEqual(r, "timeout", "mutation-check 應在收到信號後結束");
      const dirty = files.filter((f) => readFileSync(f, "utf8") !== orig.get(f));
      assert.deepEqual(dirty, [], `src/ 應已還原：${dirty.join(", ")}`);
    } finally {
      child.kill("SIGKILL");
      for (const [f, t] of orig) if (readFileSync(f, "utf8") !== t) writeFileSync(f, t);
      await killSleeper(marker);
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
}
// 送出 SIGKILL 後等到行程真的消失（process.kill(pid, 0) 丟 ESRCH）才回來。
// 測試子行程把自己的 PID 寫進 marker，用 Node 終止它；不用 pkill（Windows 沒有，spawn 的 ENOENT 是非同步事件，try/catch 接不住）
async function killSleeper(marker) {
  const pid = existsSync(marker) ? Number(readFileSync(marker, "utf8")) : 0;
  if (!(pid > 0)) return;
  const alive = (sig) => { try { process.kill(pid, sig); return true; } catch (e) { if (e.code !== "ESRCH") throw e; return false; } };
  for (let i = 0, sig = "SIGKILL"; i < 500 && alive(sig); i++, sig = 0) await sleep(10);
}

// SIGKILL 無法攔截：下一次啟動 mutation-check 時要自動還原上次遺留的破壞
test("mutation-check 被 SIGKILL 殺掉後，下次啟動自動還原 src/", async () => {
  const orig = snap();
  const dir = mkdtempSync(path.join(tmpdir(), "mut-"));
  const marker = path.join(dir, "started");
  const sleeper = path.join(dir, "sleep.test.js");
  writeFileSync(sleeper, `require("fs").writeFileSync(${JSON.stringify(marker)}, String(process.pid)); setTimeout(() => {}, 60000);\n`);
  const from = uniqueLine(orig);
  const spec = path.join(dir, "spec.json");
  writeFileSync(spec, JSON.stringify({ test: sleeper, mutations: [{ name: "x", from, to: from + " /*MUT*/" }] }));
  const empty = path.join(dir, "empty.json");
  writeFileSync(empty, JSON.stringify({ test: sleeper, mutations: [] }));
  const run = (s) => spawn(process.execPath, [path.join(ROOT, "tools", "mutation-check.mjs"), s], { cwd: ROOT, stdio: "ignore", env });
  const dirtyFiles = () => files.filter((f) => readFileSync(f, "utf8") !== orig.get(f));
  const first = run(spec);
  try {
    for (let i = 0; i < 200 && !existsSync(marker); i++) await sleep(50);
    assert.ok(existsSync(marker), "前提：破壞已套用、測試子行程在跑");
    first.kill("SIGKILL");
    await new Promise((r) => first.on("exit", r));
    await killSleeper(marker);
    assert.equal(dirtyFiles().length, 1, "前提：SIGKILL 後 src/ 留下一個被破壞的檔案");
    const second = run(empty);
    const code = await new Promise((r) => second.on("exit", r));
    assert.equal(code, 0);
    assert.deepEqual(dirtyFiles(), [], "第二次啟動後 src/ 應已還原");
  } finally {
    first.kill("SIGKILL");
    for (const [f, t] of orig) if (readFileSync(f, "utf8") !== t) writeFileSync(f, t);
    await killSleeper(marker);
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
