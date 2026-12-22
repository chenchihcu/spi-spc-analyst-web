// 健檢 M11：統計核心的循環匯入。直接匯入 stats-base 原本會拋「Cannot access 'Phi' before initialization」。
// 把座標判斷（core/xy.mjs）與數字格式（core/num-fmt.mjs）抽成不匯入任何模組的葉節點後，
// stats-base、domain/state、domain/import 都脫離循環；每個核心模組都能單獨匯入。
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dirs = ["src/core", "src/domain"];
const files = dirs.flatMap((d) => readdirSync(join(root, d)).filter((f) => f.endsWith(".mjs")).map((f) => `${d}/${f}`));

test("每個統計核心模組都能單獨匯入（沒有暫時性死區錯誤）", async () => {
  for (const f of files) {
    await assert.doesNotReject(import(pathToFileURL(join(root, f)).href), `${f} 可單獨匯入`);
  }
});

test("stats-base、state、import、xy、num-fmt 不在任何循環裡", () => {
  const graph = new Map();
  for (const f of files) {
    const src = readFileSync(join(root, f), "utf8");
    const deps = [...src.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+"(\.[^"]+)"/gm)].map((m) => relative(root, normalize(join(root, dirname(f), m[1]))).replace(/\\/g, "/")).filter((d) => files.includes(d));
    graph.set(f, deps);
  }
  const reach = (from) => { const seen = new Set(); const st = [...graph.get(from)]; while (st.length) { const v = st.pop(); if (seen.has(v)) continue; seen.add(v); st.push(...(graph.get(v) || [])); } return seen; };
  for (const f of ["src/core/stats-base.mjs", "src/domain/state.mjs", "src/domain/import.mjs", "src/core/xy.mjs", "src/core/num-fmt.mjs"]) {
    assert.equal(reach(f).has(f), false, `${f} 不會經由匯入繞回自己`);
  }
  assert.deepEqual(graph.get("src/core/xy.mjs"), [], "xy.mjs 是葉節點");
  assert.deepEqual(graph.get("src/core/num-fmt.mjs"), [], "num-fmt.mjs 是葉節點");
});
