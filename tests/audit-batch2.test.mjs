// 稽核下一批 10 項回歸測試（B3-08/09、B7、N8、N9、N10、N18、A6、C6、C15）
// Roy 定：AI 全站 20 次/日、$5/月，NVIDIA 不計日次。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { handleAnalyze } from "../cloudflare/ai.mjs";
import { calcLaneyUChart } from "../lib/spi-stats-ext.mjs";
import { parseAOI } from "../src/core/aoi.mjs";
import { densityColor, computeLocalOosDensity } from "../src/core/spatial.mjs";

const require = createRequire(import.meta.url);
const { loadCore, baseState } = require("./_load.js");
const c = loadCore();
const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const st = (rows, extra = {}) => baseState(c, { rows, metrics: ["volume", "height", "area"], metric: "volume", ...extra });

/* ---- AI 配額測試樁（與 tests/ai-model.test.mjs 同語意） ---- */
function createD1Stub() {
  const settings = new Map(), stats = new Map(), admins = new Set();
  return {
    stats, _stats: stats, _admins: admins, _settings: settings,
    prepare(sql) {
      let bound = [];
      const stmt = {
        bind(...args) { bound = args; return stmt; },
        async first() {
          if (sql.includes("FROM admin_roles")) return admins.has(bound[0]) ? { ok: 1 } : null;
          if (sql.includes("FROM system_settings WHERE key = ?")) {
            const v = settings.get(bound[0]); return v !== undefined ? { value: v } : null;
          }
          if (sql.includes("INTO stats") && sql.includes("RETURNING value")) {
            if (sql.includes("SELECT ?, ?, ?")) {
              const [k, amount, , , limit] = bound, cur = stats.get(k) || 0;
              if (amount > limit || cur + amount > limit) return null;
              stats.set(k, cur + amount); return { value: cur + amount };
            }
            const [k, , limit] = bound, cur = stats.get(k);
            if (cur === undefined) { stats.set(k, 1); return { value: 1 }; }
            if (cur < limit) { stats.set(k, cur + 1); return { value: cur + 1 }; }
            return null;
          }
          return null;
        },
        async all() {
          if (sql.includes("FROM stats WHERE key IN")) {
            return { results: bound.filter((k) => stats.has(k)).map((k) => ({ key: k, value: stats.get(k) })) };
          }
          return { results: [] };
        },
        async run() {
          if (sql.includes("INTO system_settings")) settings.set(bound[0], bound[1]);
          else if (sql.includes("INTO stats")) stats.set(bound[0], (stats.get(bound[0]) || 0) + Number(bound[1] || 0));
          else if (sql.includes("UPDATE stats SET value = MAX(value - 1, 0)")) {
            const k = bound[1]; if (stats.has(k)) stats.set(k, Math.max(stats.get(k) - 1, 0));
          }
          return { success: true };
        },
      };
      return stmt;
    },
    async batch(stmts) { for (const s of stmts) await s.run(); return []; },
  };
}
const USER = "batch2@example.com";
const BODY = JSON.stringify({ payload: { 系統偵測問題清單: [{ 問題: "體積偏低", 事實: ["平均 82%"] }] } });
const sse = (model) => [
  { model, choices: [{ index: 0, delta: { content: "分析結果" }, finish_reason: null }] },
  { model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } },
].map((d) => `data: ${JSON.stringify(d)}\n\n`).join("") + "data: [DONE]\n\n";
async function post(env, headers = {}) {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return new Response(sse(JSON.parse(init.body).model), { status: 200, headers: { "content-type": "text/event-stream" } });
  };
  try {
    const res = await handleAnalyze(new Request("https://spi.example/api/analyze", { method: "POST", headers, body: BODY }), env, USER);
    return { res, text: await res.text(), calls };
  } finally { globalThis.fetch = real; }
}
const ENV = () => ({ DB: createD1Stub(), OPENAI_API_KEY: "sk-openai", ANTIGRAVITY_API_KEY: "agy-key", NVIDIA_API_KEY: "nv-key" });

test("B3-08：日次全站共用（OpenAI 用滿後 Antigravity 也擋），NVIDIA 不計日次", async () => {
  const env = ENV();
  await handleAnalyze(new Request("https://spi.example/api/analyze", {
    method: "PUT", body: JSON.stringify({ provider: "openai", limits: { dailyReqLimit: 2, monthlyTokenLimit: 500000, monthlyUsdLimit: 5 } }),
  }), env, USER);
  assert.equal((await post(env)).res.status, 200);
  assert.equal((await post(env, { "X-AI-Provider": "antigravity" })).res.status, 200, "第 2 次換 provider 仍計入全站");
  const third = await post(env, { "X-AI-Provider": "antigravity" });
  assert.equal(third.res.status, 429, "全站已達 2 次，換 provider 不得再放行");
  assert.equal(JSON.parse(third.text).code, "daily_limit_exceeded");
  const nv = await post(env, { "X-AI-Provider": "nvidia" });
  assert.equal(nv.res.status, 200, "NVIDIA 不計日次，全站日次滿仍可呼叫");
  const data = await (await handleAnalyze(new Request("https://spi.example/api/analyze?provider=antigravity"), env, USER)).json();
  assert.equal(data.usage.dailyRequests, 2, "Antigravity 顯示全站日次（不含 NVIDIA）");
  assert.equal(data.providers.openai.usage.dailyRequests, 2);
  assert.equal(data.providers.nvidia.usage.dailyRequests, 0, "NVIDIA 日次不計");
});

test("B3-08：月費用全站共用（OpenAI 用量計入 Antigravity 的月上限檢查）", async () => {
  const env = ENV();
  const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit" }).format(new Date());
  env.DB._stats.set(`ai:m:${USER}:${month}:ucost`, 5_000_000); // 全站已達 $5
  const r = await post(env, { "X-AI-Provider": "antigravity" });
  assert.equal(r.res.status, 429, "全站月費用達 $5，換 provider 不得繞過");
  assert.equal(JSON.parse(r.text).code, "monthly_usd_limit_exceeded");
  assert.equal(r.calls.length, 0);
});

test("B3-09：OpenAI 缺 key 時不得把 ANTHROPIC_API_KEY 送往 OpenAI", async () => {
  const env = { DB: createD1Stub(), ANTHROPIC_API_KEY: "sk-ant-secret" };
  const r = await post(env);
  assert.equal(r.res.status, 400, "無 OPENAI_API_KEY 應回未設定");
  assert.match(JSON.parse(r.text).error, /OpenAI API Key/);
  assert.equal(r.calls.length, 0, "不得呼叫上游（更不得帶 Anthropic key）");
  const data = await (await handleAnalyze(new Request("https://spi.example/api/analyze"), env, USER)).json();
  assert.equal(data.hasServerKey, false, "只有 ANTHROPIC_API_KEY 時 hasServerKey 應為 false");
});

test("B7：無能力資料（worstCap 為 null）整體判定不得為正常", () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ board: `B${i + 1}`, pad: "P1", comp: "P1", group: "G", volume: 96 + i, height: 120, area: 100 }));
  const issues = c.detectIssues(st(rows));
  assert.equal(issues.meta.verdict.worstCap, null);
  assert.notEqual(issues.meta.verdict.level, "ok", "無能力資料不得判正常");
  assert.match(issues.meta.verdict.reasons.join("；"), /能力.*無法|無法.*能力|無.*能力資料/);
});

test("N8：Cpk 信賴區間為 NaN（單板）時交叉驗證不得判 ok、不得印 NaN", () => {
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ board: "B1", pad: "P" + i, comp: "P" + i, group: "G", volume: 100 + (i % 5) - 2, height: 120, area: 100 });
  const A = c.analyze(st(rows));
  assert.ok(Number.isFinite(A.cap.cpk), "單板 Cpk 本身可估");
  assert.ok(!Number.isFinite(A.cap.ci[0]), "單板有效樣本 1，CI 應為 NaN（前提）");
  const xv = A.xv.rows.find((x) => x.k === "製程能力");
  assert.notEqual(xv.st, "ok", "CI 無法估計不得判 ok");
  assert.doesNotMatch(xv.ev, /NaN/);
  assert.match(xv.ev, /信賴區間無法估計|板數不足/);
});

test("N9：Laney U′ 零不良界限不得全 0（給 95% 上界 3/n 並標示零不良）", () => {
  const rows = [];
  for (const b of ["B1", "B2"]) for (let i = 0; i < 100; i++) rows.push({ board: b, defs: [] });
  const r = calcLaneyUChart(rows, (x) => x.defs, ["B1", "B2"]);
  assert.equal(r.uBar, 0);
  assert.equal(r.zeroDefects, true);
  for (const p of r.pts) {
    assert.ok(p.ucl > 0, "零不良 UCL 不得為 0");
    assert.ok(Math.abs(p.ucl - 3 / p.n) < 1e-12, `UCL 應為 3/n，實際 ${p.ucl}`);
    assert.equal(p.ooc, false);
  }
});

test("N10：AOI 判定空白不得當 OK（標未知、不計不良也不計合格）", () => {
  const rows = parseAOI("Board,Pad,Result,Defect\nB1,P1,OK,\nB1,P2,,\nB1,P3,NG,空焊\nB1,P4,,偏移");
  assert.equal(rows[0].ng, false);
  assert.equal(rows[1].ng, false, "空白不直接判不良");
  assert.equal(rows[1].unknown, true, "空白判定須標未知，不得當 OK");
  assert.equal(rows[2].ng, true);
  assert.equal(rows[3].ng, true, "判定空白但有不良類型仍是不良");
  assert.notEqual(rows[3].unknown, true);
});

test("N18：空間密度 NaN/無座標不得畫綠（densityColor 灰、無座標不進密度圖）", () => {
  assert.notEqual(densityColor(NaN).toLowerCase(), densityColor(0).toLowerCase(), "NaN 不得與 0 密度同色（綠）");
  assert.notEqual(densityColor(undefined).toLowerCase(), densityColor(0).toLowerCase());
  const rows = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: null, y: null }];
  const dens = computeLocalOosDensity(rows, (r) => (r.x == null ? null : r), () => []);
  assert.equal(dens.has(rows[2]), false, "無座標列不進密度圖，讀取端須能分辨");
  const view = src("src/render/sim3d-view.mjs");
  assert.doesNotMatch(view, /dens\.get\(r\) \|\| 0/, "缺密度不得以 0（附近沒有不良）代替");
});

test("A6：Bars 非有限值畫無資料（斜紋）不畫 0；Vectors 空資料不產 NaN 幾何", () => {
  const charts = src("src/next/charts.tsx");
  assert.match(charts, /isEmpty = !!props\.empty\?\.\[i\] \|\| !Number\.isFinite\(props\.values\[i\]\)/, "Bars 非有限值自動標 empty");
  assert.match(charts, /props\.pts\.length === 0|!props\.pts\.length/, "Vectors 空資料有空狀態");
  assert.match(charts, /無資料/, "空狀態寫明無資料");
});

test("C6：PDF 部分失敗須揭露缺漏章節（missingParts 進匯出 note）", () => {
  const engine = src("src/next/engine.mjs");
  assert.match(engine, /missingParts/, "engine 不得丟棄 missingParts");
  assert.match(engine, /報告缺少|缺少.*章節|未包含/, "note 寫明缺漏");
});

test("C15：下載不假成功、revoke 不只 1 秒、clipboard 有 catch", () => {
  const exportsTsx = src("src/next/exports.tsx");
  assert.doesNotMatch(exportsTsx, /return "已下載 "/, "瀏覽器下載無法確認完成，不得宣稱已下載");
  assert.match(exportsTsx, /已開始下載/, "改述為已開始下載");
  assert.match(exportsTsx, /clipboard\.writeText\(made\.url\)\.then\([\s\S]{0,120}\)\.catch\(/, "複製連結要有 catch");
  const reportExport = src("src/next/report-export.mjs");
  assert.doesNotMatch(reportExport, /revokeObjectURL\(url\),1000\)/, "revoke 1 秒太短（大檔可能未開始下載）");
});
