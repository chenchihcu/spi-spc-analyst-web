// 健檢階段 2-1：M10 Web Worker 前置基準（盤點結論見 docs/spec-worker-analysis-baseline.md）
// 量測：node tools/worker-baseline.mjs            三種約 4.7 萬筆形狀的耗時（中位數）與傳輸成本
// 快照：node tools/worker-baseline.mjs --snapshot  輸出正確性快照 JSON（供 2-2 移 Worker 後逐位元比對）
// 驗證：node tools/worker-baseline.mjs --check tests/fixtures/worker-baseline.json
// 本工具只在開發機手動執行，不進正式產物、不進 CI（CI 只跑 tests/worker-baseline.test.mjs 的小樣本快照比對）。
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("../tests/_load.js");

/** 與 tools/bench-large.mjs 相同的合成方式：以範例板為底複製成大資料（確定性，無亂數） */
export function bigRows(c, nb, npad) {
  const base = c.sampleData(), L = [...new Set(base.map((r) => r.pad))], byPad = {}, rows = [];
  for (const r of base) (byPad[r.pad] = byPad[r.pad] || []).push(r);
  for (let b = 1; b <= nb; b++) for (let k = 0; k < npad; k++) {
    const src = byPad[L[k % L.length]][(b - 1) % 25], rp = Math.floor(k / L.length);
    rows.push({ ...src, board: "B" + String(b).padStart(4, "0"), pad: src.pad + "#" + rp, x: src.x + (rp % 10) * 60, y: src.y + Math.floor(rp / 10) * 45, volume: src.volume + ((b * 7 + k) % 9) - 4 });
  }
  return rows;
}

export const SHAPES = [[24, 1986], [100, 477], [410, 116]];

/** 序列化：與 tools/gen-baseline.mjs 相同規則（NaN/Infinity/-0/Map/Set 帶標記，函式略過，循環截斷） */
function plain(v, seen = new WeakSet()) {
  if (typeof v === "number") return Number.isNaN(v) ? "#NaN" : v === Infinity ? "#Inf" : v === -Infinity ? "#-Inf" : Object.is(v, -0) ? "#-0" : v;
  if (v === undefined) return "#undef";
  if (v === null || typeof v !== "object") return typeof v === "function" ? undefined : v;
  if (seen.has(v)) return "#cycle";
  seen.add(v);
  let out;
  const tag = Object.prototype.toString.call(v);
  if (tag === "[object Map]") out = { "#Map": [...v].map(([k, x]) => [plain(k, seen), plain(x, seen)]) };
  else if (tag === "[object Set]") out = { "#Set": [...v].map((x) => plain(x, seen)) };
  else if (ArrayBuffer.isView(v)) out = { "#typed": Array.from(v, (x) => plain(x, seen)) };
  else if (Array.isArray(v)) out = Array.from(v, (x) => plain(x, seen));
  else { out = {}; for (const k of Object.keys(v)) { const x = plain(v[k], seen); if (x !== undefined) out[k] = x; } }
  seen.delete(v);
  return out;
}

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** 一份狀態的分析輸出摘要：analyze（不含 rows 參照）＋ detectIssues ＋ buildStatsData，逐位元 hash */
export function digestOf(c, st) {
  const A = c.analyze(st);
  const { rows: _r, ...rest } = A;
  const parts = {
    analyze: sha256(JSON.stringify(plain(rest))),
    detectIssues: sha256(JSON.stringify(plain(c.detectIssues(st)))),
    buildStatsData: sha256(JSON.stringify(plain(c.buildStatsData(st)))),
  };
  return { rows: st.rows.length, ...parts, combined: sha256(JSON.stringify(parts)) };
}

/** 正確性快照：內建範例（CI 小樣本比對）＋三種大形狀（2-2 手動比對） */
export function snapshot() {
  const c = loadCore();
  const out = { schema: "spi-worker-baseline/1", generatedBy: "node tools/worker-baseline.mjs --snapshot", samples: {} };
  out.samples["builtin-sample"] = digestOf(c, baseState(c, { rows: c.sampleData() }));
  for (const [nb, np] of SHAPES) out.samples[`${nb}x${np}`] = digestOf(c, baseState(c, { rows: bigRows(c, nb, np) }));
  return out;
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return +s[Math.floor(s.length / 2)].toFixed(1); };
function bench(fn, reps) {
  const ts = [];
  for (let i = 0; i < reps; i++) { const t = performance.now(); fn(); ts.push(performance.now() - t); }
  return median(ts);
}

function runBench() {
  console.log(`環境：Node ${process.version}／${process.platform} ${process.arch}（瀏覽器實測未驗證）`);
  const out = [];
  for (const [nb, np] of SHAPES) {
    const c = loadCore();
    const rows = bigRows(c, nb, np);
    const st = baseState(c, { rows });
    // 冷 analyze：每輪換新 rows 陣列參照使 WeakMap 快取失效（列物件共用，與切換回合相同）
    const cold = bench(() => c.analyze(baseState(c, { rows: rows.slice() })), 3);
    c.analyze(st);
    const warm = bench(() => c.analyze(st), 5);
    // 切量測項目：每個項目只算第一次（量測層快取未命中），取三個項目的中位數
    const metricSwitch = median(["area", "height", "offx"].map((m) => { const t = performance.now(); c.analyze(baseState(c, { rows, metric: m })); return performance.now() - t; }));
    const detect = bench(() => c.detectIssues(baseState(c, { rows: rows.slice() })), 3);
    const stats = bench(() => c.buildStatsData(baseState(c, { rows: rows.slice() })), 3);
    // Worker 傳輸成本模擬：structuredClone 整份 rows（postMessage 的複製成本下限，不含 Worker 啟動與回傳）
    const cloneMs = bench(() => structuredClone(rows), 3);
    const jsonBytes = JSON.stringify(rows).length;
    out.push({
      形狀: `${nb} 板 × ${np} 焊墊`, 筆數: rows.length,
      "analyze 冷(ms)": cold, "analyze 熱(ms)": warm, "切量測項目(ms)": metricSwitch,
      "detectIssues(ms)": detect, "buildStatsData(ms)": stats,
      "structuredClone rows(ms)": cloneMs, "rows JSON(KB)": Math.round(jsonBytes / 1024),
    });
  }
  console.table(out);
  console.log("computeView 等效阻塞 ≈ analyze 冷 + detectIssues（新版 App.tsx useMemo 同步呼叫，期間主執行緒無法繪製或回應輸入）");
}

if (process.argv[1] && process.argv[1].endsWith("worker-baseline.mjs")) {
  const a = process.argv.slice(2);
  if (a[0] === "--snapshot") console.log(JSON.stringify(snapshot(), null, 2));
  else if (a[0] === "--check") {
    const base = JSON.parse(readFileSync(a[1], "utf8"));
    const cur = snapshot();
    const diffs = Object.keys(base.samples).filter((k) => JSON.stringify(base.samples[k]) !== JSON.stringify(cur.samples[k]));
    if (diffs.length) { console.log("WORKER BASELINE DIFF: " + diffs.join(", ")); process.exit(1); }
    console.log("WORKER BASELINE IDENTICAL");
  } else runBench();
}
