#!/usr/bin/env node
// 執行全部測試（npm test 與 release-check 共用）：
// 1. 先把測試共用的打包結果做好，之後每個測試檔直接沿用；
// 2. 互不影響的測試檔同時跑；會改檔案、共用建置產物或量時間的測試檔另外一個一個跑。
// 參數可指定只跑哪些檔案。結尾輸出兩段合計的 # tests／pass／fail／skipped。
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { availableParallelism } from "node:os";
import { basename, join } from "node:path";

/** 不能和其他測試同時跑的檔案與原因；新增會改 src／.build 或斷言耗時的測試時加進來 */
export const SERIAL = {
  "build-info.test.mjs": "改寫 .build/build-info.mjs",
  "csp-report-only.test.mjs": "改寫 .build/build-info.mjs",
  "mutation-restore.test.mjs": "暫時改寫 src/",
  "core.test.js": "斷言 5 萬筆的計算時間",
  "perf-cache.test.mjs": "斷言計算時間",
  "health-low-stats.test.mjs": "斷言計算時間",
  "gerber-pads.test.mjs": "斷言解析時間",
  "layout-match.test.mjs": "斷言對應時間",
};
const cwd = process.cwd(), dir = join(cwd, "tests");

function node(args) {
  return new Promise((resolve) => {
    const c = spawn(process.execPath, args, { cwd, stdio: ["ignore", "pipe", "inherit"], env: process.env });
    const sum = {};
    let tail = "";
    c.stdout.setEncoding("utf8");
    c.stdout.on("data", (t) => {
      const lines = (tail + t).split("\n");
      tail = lines.pop();
      for (const l of lines) {
        const m = /^(?:#|ℹ) (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) ([\d.]+)/.exec(l);
        if (m) sum[m[1]] = Number(m[2]); else process.stdout.write(l + "\n");
      }
    });
    c.on("close", (code) => { if (tail) process.stdout.write(tail + "\n"); resolve({ code: code ?? 1, sum }); });
  });
}

async function main() {
  const picked = process.argv.slice(2).map((f) => basename(f));
  const all = readdirSync(dir).filter((f) => /\.test\.m?js$/.test(f) && (!picked.length || picked.includes(f)));
  const paths = (l) => l.map((f) => join("tests", f));
  const parallel = all.filter((f) => !(f in SERIAL)), serial = all.filter((f) => f in SERIAL);
  if (existsSync(join(dir, "_prepare.mjs"))) {
    const p = await node([join("tests", "_prepare.mjs")]);
    if (p.code) process.exit(p.code);
  }
  const jobs = Math.max(1, Math.min(4, availableParallelism()));
  const out = [];
  if (parallel.length) out.push(await node(["--test", `--test-concurrency=${jobs}`, ...paths(parallel)]));
  if (serial.length) out.push(await node(["--test", "--test-concurrency=1", ...paths(serial)]));
  for (const k of ["tests", "pass", "fail", "cancelled", "skipped", "todo"]) console.log(`# ${k} ${out.reduce((s, r) => s + (r.sum[k] || 0), 0)}`);
  console.log(`# duration_ms ${out.reduce((s, r) => s + (r.sum.duration_ms || 0), 0)}`);
  process.exit(out.find((r) => r.code)?.code || 0);
}
await main();
