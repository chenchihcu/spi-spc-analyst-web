// P1-2 改前／改後行為基準：對固定樣本跑統計核心並輸出 JSON（數值以 JSON 往返，雙精度逐位元保留）
// 產生基準：node tools/gen-baseline.mjs --out tests/fixtures/baseline-p1-2.json.gz.b64
// 驗證新版：node tools/gen-baseline.mjs --check tests/fixtures/baseline-p1-2.json.gz.b64 （與基準逐項比對，有差異即非零退出）
// .gz.b64 為 gzip+base64 文字封裝（原 JSON 4.7MB 超過推送上限，壓縮後約 0.8MB）；內容逐位元不變，plain .json 仍可讀寫
// 核心取得方式由 tests/_load.js 的 loadCore() 決定（拆分後改為模組匯入，此腳本與樣本不變）
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const { loadCore, baseState } = require(join(root, "tests", "_load.js"));

// 序列化（以 toString 標籤辨識 Map／Set，避免舊版 vm 沙箱的跨 realm instanceof 失效）：NaN／±Infinity／-0／Map／Set 轉成帶標記的字串，函式略過，循環參照截斷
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
  else if (Array.isArray(v) || typeof v.length === "number" && v.constructor && v.constructor.name === "Array") out = Array.from(v, (x) => plain(x, seen));
  else { out = {}; for (const k of Object.keys(v)) { const x = plain(v[k], seen); if (x !== undefined) out[k] = x; } }
  seen.delete(v);
  return out;
}

const METRICS = ["volume", "height", "hpct", "area", "offx", "offy"];
const CSVS = ["stable-25.csv", "golden/normal_baseline.csv", "golden/panel_id_instead_of_board.csv", "golden/partial_coord_match.csv", "golden/datetime_alias_measurements.csv"];
const clone = (o) => JSON.parse(JSON.stringify(o));

function t2Boards(rows, dims) {
  const m = new Map();
  for (const r of rows) {
    let e = m.get(r.board); if (!e) { e = { board: r.board, c: {}, s: {} }; for (const d of dims) { e.c[d] = 0; e.s[d] = 0; } m.set(r.board, e); }
    for (const d of dims) if (r[d] != null && isFinite(r[d])) { e.c[d]++; e.s[d] += r[d]; }
  }
  const out = [];
  for (const [board, e] of m) { const o = { board, lab: board }; let ok = true; for (const d of dims) { if (!e.c[d]) { ok = false; break; } o[d] = e.s[d] / e.c[d]; } if (ok) out.push(o); }
  return out;
}

function runSample(c, name, rows, metricsInfo) {
  const res = { rows: rows.length, metrics: {}, issues: null, dfm: null };
  for (const m of METRICS) {
    const st = baseState(c, { rows: clone(rows), metric: m, ...(metricsInfo ? { metrics: metricsInfo } : {}) });
    let A; try { A = c.analyze(st); } catch (e) { res.metrics[m] = { error: String(e.message) }; continue; }
    const { rows: _r, ...rest } = A;
    res.metrics[m] = { analyze: plain(rest), xbarS: plain(A.xs), xbarR: plain(A.xr), imr: plain(A.imr), cpk: plain(A.cap) };
    try { res.metrics[m].computeXbarR = plain(c.computeXbarR ? c.computeXbarR(st.rows, m) : null); } catch (e) { res.metrics[m].computeXbarR = { error: String(e.message) }; }
  }
  const st = baseState(c, { rows: clone(rows), ...(metricsInfo ? { metrics: metricsInfo } : {}) });
  try { res.issues = plain(c.detectIssues(st)); } catch (e) { res.issues = { error: String(e.message) }; }
  try { res.verdict = plain(c.overallVerdict ? c.overallVerdict(c.detectIssues(baseState(c, { rows: clone(rows), ...(metricsInfo ? { metrics: metricsInfo } : {}) }))) : null); } catch (e) { res.verdict = { error: String(e.message) }; }
  try { res.dfm = plain(c.dfmTable(baseState(c, { rows: clone(rows), ...(metricsInfo ? { metrics: metricsInfo } : {}) }))); } catch (e) { res.dfm = { error: String(e.message) }; }
  res.t2 = {};
  for (const dims of [["area", "height"], ["volume", "height", "area"]]) {
    try { res.t2[dims.join(",")] = plain(c.hotellingT2(t2Boards(rows, dims), { dims })); } catch (e) { res.t2[dims.join(",")] = { error: String(e.message) }; }
  }
  return res;
}

export function generate() {
  const c = loadCore();
  const out = { schema: "spi-baseline/1", samples: {}, compareRuns: {} };
  const sets = { "builtin-sample": c.sampleData() }, metricsOf = {};
  for (const f of CSVS) {
    const txt = readFileSync(join(root, "tests", "fixtures", f), "utf8");
    const b = c.parseCSV(txt);
    out.samples["csv:" + f + ":import"] = plain({ metrics: b.metrics, info: b.info, n: b.rows.length });
    sets["csv:" + f] = b.rows;
    metricsOf["csv:" + f] = b.metrics;
  }
  for (const [k, rows] of Object.entries(sets)) out.samples[k] = runSample(c, k, rows, metricsOf[k]);
  // compareRuns：內建範例前 12 板 vs 後 13 板；stable-25 前後半
  const split = (rows, n) => { const bs = [...new Set(rows.map((r) => r.board))]; const A = new Set(bs.slice(0, n)); return [rows.filter((r) => A.has(r.board)), rows.filter((r) => !A.has(r.board))]; };
  for (const k of ["builtin-sample", "csv:stable-25.csv"]) {
    const [ra, rb] = split(sets[k], 12);
    for (const m of ["volume", "height", "area"]) {
      const sa = baseState(c, { rows: clone(ra), ...(metricsOf[k] ? { metrics: metricsOf[k] } : {}) }), sb = baseState(c, { rows: clone(rb), ...(metricsOf[k] ? { metrics: metricsOf[k] } : {}) });
      try { out.compareRuns[k + "|" + m] = plain(c.compareRuns(sa, sb, m)); } catch (e) { out.compareRuns[k + "|" + m] = { error: String(e.message) }; }
    }
  }
  return out;
}

if (process.argv[1] && process.argv[1].endsWith("gen-baseline.mjs")) {
  const a = process.argv.slice(2);
  const cur = JSON.stringify(generate());
  const packed = (f) => f.endsWith(".gz.b64");
  if (a[0] === "--out") { const data = packed(a[1]) ? gzipSync(cur, { level: 9 }).toString("base64") : cur; writeFileSync(a[1], data); console.log(`baseline written: ${a[1]} (${data.length} bytes)`); }
  else if (a[0] === "--check") {
    const raw = readFileSync(a[1], "utf8");
    const base = packed(a[1]) ? gunzipSync(Buffer.from(raw.trim(), "base64")).toString("utf8") : raw;
    if (base === cur) { console.log("BASELINE IDENTICAL"); }
    else {
      const A = JSON.parse(base), B = JSON.parse(cur), diffs = [];
      const walk = (x, y, p) => { if (diffs.length > 20) return; if (JSON.stringify(x) === JSON.stringify(y)) return; if (x && y && typeof x === "object" && typeof y === "object") { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], p + "/" + k); } else diffs.push(p); };
      walk(A, B, ""); console.log("BASELINE DIFF at:\n" + diffs.join("\n")); process.exit(1);
    }
  } else { console.log("usage: --out <file> | --check <file>"); process.exit(2); }
}
