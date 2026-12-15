// 驗證「測試真的會抓到錯」：對 src/ 原始碼逐一套用一個故意的破壞（mutation），
// 跑指定測試檔，期望變紅；跑完一律還原原檔。任何一項仍是綠燈，代表那個測試沒有鑑別力，需要加強。
// 用法：node tools/mutation-check.mjs [mutations.json]
//   預設使用 tests/fixtures/mutations-component-scope.json
//   檔案格式：{ "test": "tests/xxx.test.mjs", "mutations": [{ "name", "from", "to" }] }，from 必須在原檔中恰好出現一次
// 結束碼：全部變紅 0；有綠燈、樣式不唯一或執行錯誤 1
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const specFile = path.resolve(ROOT, process.argv[2] || "tests/fixtures/mutations-component-scope.json");
const { test, mutations } = JSON.parse(readFileSync(specFile, "utf8"));
// 破壞套用在 src/ 的原始碼（頁面測試用的建置由 tests/_load.js 在來源變動時自動重建）；from 必須在 src/ 全部檔案中恰好出現一次
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "lib"))].filter((f) => /\.(mjs|html)$/.test(f));
// SIGKILL 無法攔截：套用破壞前先把原檔另存到 .build/（已被 git 忽略），下次啟動時若發現遺留就先還原。
// 必須在讀取 origs 之前處理，否則會把遺留的破壞當成原檔。
const BACKUP = path.join(ROOT, ".build", "mutation-backup.json");
if (existsSync(BACKUP)) {
  const b = JSON.parse(readFileSync(BACKUP, "utf8"));
  if (readFileSync(b.file, "utf8") !== b.text) { writeFileSync(b.file, b.text); console.log(`已還原上次被中斷遺留的破壞：${path.relative(ROOT, b.file)}`); }
  rmSync(BACKUP);
}
const origs = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
let bad = 0;

const restore = () => { for (const [f, t] of origs) if (readFileSync(f, "utf8") !== t) writeFileSync(f, t); rmSync(BACKUP, { force: true }); };
// 被中斷（Ctrl-C、pkill 預設的 SIGTERM、終端機關閉的 SIGHUP）時也要還原；finally 在信號終止時不會執行。
// 測試必須用非同步 spawn：spawnSync 會卡住事件迴圈，信號處理器在測試執行期間（正是 src/ 被破壞的時候）跑不到。
let child = null;
for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(sig, () => { if (child) child.kill("SIGKILL"); restore(); process.exit(code); });
const runTest = () => new Promise((resolve) => {
  let stdout = "";
  child = spawn(process.execPath, ["--test", "--test-reporter=tap", test], { cwd: ROOT });
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", () => {});
  child.on("error", (error) => resolve({ error, stdout }));
  child.on("close", () => { child = null; resolve({ stdout }); });
});
try {
  for (const m of mutations) {
    const hitsBy = [...origs].map(([f, t]) => {
      const eol = t.includes("\r\n") ? "\r\n" : "\n";
      const from = eol === "\r\n" ? m.from.replace(/\r?\n/g, "\r\n") : m.from;
      return { f, t, eol, from, n: t.split(from).length - 1 };
    }).filter((x) => x.n > 0);
    const hits = hitsBy.reduce((a, x) => a + x.n, 0);
    if (hits !== 1) { bad++; console.log(`✗ ${m.name}: 樣式出現 ${hits} 次（需恰好 1 次）`); continue; }
    const h = hitsBy[0];
    const to = h.eol === "\r\n" ? m.to.replace(/\r?\n/g, "\r\n") : m.to;
    mkdirSync(path.dirname(BACKUP), { recursive: true });
    writeFileSync(BACKUP, JSON.stringify({ file: h.f, text: h.t }));
    writeFileSync(h.f, h.t.replace(h.from, () => to));
    const r = await runTest();
    writeFileSync(h.f, h.t);
    rmSync(BACKUP, { force: true });
    if (r.error) { bad++; console.log(`✗ ${m.name}: 執行錯誤 ${r.error.message}`); continue; }
    const failed = Number((r.stdout.match(/^(?:#|ℹ) fail (\d+)/m) || [])[1] || 0);
    const which = [...r.stdout.matchAll(/^(?:not ok \d+ - |✖ )(.+)$/gm)].map((x) => x[1]);
    if (failed > 0) console.log(`✓ ${m.name}: 紅燈（${failed}）${which.join(" | ")}`);
    else { bad++; console.log(`✗ ${m.name}: 仍是綠燈，測試沒有抓到`); }
  }
} finally { restore(); }
for (const [f, t] of origs) if (readFileSync(f, "utf8") !== t) { console.error("還原失敗：" + f); process.exit(2); }
console.log(bad ? `\n${bad} 項未通過` : `\n全部 ${mutations.length} 項皆被測試抓到`);
process.exit(bad ? 1 : 0);
