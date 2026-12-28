// 稽核批次4 10 項回歸（F04 F05 F06/C10 F08 B15 B16 B23 B3 C14 C16）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { welch, areaRatio, aspectRatio, msaCheck, advAnalyze } from "../src/core/advanced.mjs";
import { anova1 } from "../src/core/runs-compare.mjs";
import { doeAnalyze } from "../src/core/doe.mjs";
import { grrAnalyze } from "../src/core/grr.mjs";
import { aoiCorr } from "../src/core/aoi.mjs";
import { issuesXlsx } from "../src/domain/export.mjs";
import { calcLaneyUChart } from "../lib/spi-stats-ext.mjs";
import { createCloudHarness } from "./_cloud-harness.mjs";
const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

test("F04 計算中舊結果 inert 不可操作", () => {
  const app = src("src/next/App.tsx"), html = src("src/next/index.html");
  assert.match(app, /inert=\{calc\.pending\}/);
  assert.match(html, /\.calc-body\.busy\{[^}]*pointer-events:none/);
});

test("F05 GRR 綁 run.id 不串回合", () => {
  const app = src("src/next/App.tsx");
  assert.match(app, /grrMap/);
  assert.match(app, /grr: grrMap\[run\.id\] \|\| null/);
  assert.doesNotMatch(app, /const \[grr, setGrr\]/);
});

test("F06/C10 AI 結論綁範圍/metric/模型戳記，匯出帶產生時戳記", () => {
  const app = src("src/next/App.tsx"), ai = src("src/next/ai.tsx"), exp = src("src/next/exports.tsx"), eng = src("src/next/engine.mjs");
  assert.match(app, /AiEntry/);
  assert.match(ai, /先前範圍的診斷/);
  assert.match(ai, /scopeKey/);
  assert.match(exp, /aiStamp|產生時/);
  assert.match(eng, /aiEntry|scopeKey/);
});

test("F08 紀錄搜尋/狀態/排序變更清選取，刪除確認列名單", () => {
  const r = src("src/next/records.tsx");
  assert.match(r, /setQ\(e\.target\.value\); setSel\(new Set\(\)\)/);
  assert.match(r, /setLife\(e\.target\.value\); setSel\(new Set\(\)\)/);
  assert.match(r, /setSort\([^)]*\); setSel\(new Set\(\)\)/);
  assert.match(r, /待刪|以下.*筆/);
});

test("B15 零變異 Welch/ANOVA：均值不同 p≈0 揭露、相同 p=1", () => {
  const d = welch([10, 10, 10], [20, 20, 20]);
  assert.equal(d.p, 0); assert.match(d.note || "", /零變異/);
  const s = welch([10, 10], [10, 10, 10]);
  assert.equal(s.p, 1); assert.match(s.note || "", /零變異/);
  const a = anova1([[10, 10], [20, 20], [30, 30]]);
  assert.equal(a.p, 0); assert.match(a.note || "", /零變異/);
  const a2 = anova1([[10, 10], [10, 10]]);
  assert.equal(a2.p, 1);
  // 一般資料不受影響
  const g = welch([10, 11, 12], [20, 21, 19]);
  assert.ok(g.p > 0 && g.p < 0.05 && !g.note);
});

test("B16 幾何異常輸入回 NaN、MSA med≤0 不判定、corr 零變異揭露", () => {
  const st = { stencil: 120, aperture: { groups: {} }, step: { on: false, zones: [] } };
  assert.ok(Number.isNaN(areaRatio({ w: 0.3, d: 0.3, shape: "rect", group: "g" }, { ...st, stencil: -120 })), "負厚度");
  // 厚度 0/NaN 經 padThk 既有語意回退 120（非假值），不在本批改判定基準
  assert.ok(Number.isNaN(areaRatio({ w: -0.3, d: 0.3, shape: "rect", group: "g" }, st)), "負開孔");
  assert.ok(Number.isNaN(aspectRatio({ w: NaN, d: 0.3, shape: "rect", group: "g" }, st)), "NaN開孔");
  assert.ok(areaRatio({ w: 0.3, d: 0.3, shape: "rect", group: "g" }, st) > 0, "正常值不變");
  // MSA：volume 全負 → med<0，不得 derived 判定
  const rows = Array.from({ length: 40 }, (_, i) => ({ group: "G", height: 100 + i % 5, area: 100, volume: -100 }));
  const m = msaCheck(rows, { stencil: 120, step: { on: false, zones: [] } });
  assert.ok(!m || m.derived === false && m.invalid, JSON.stringify(m));
  // corr 零變異欄揭露
  const rel = src("src/next/relations-page.tsx");
  assert.match(rel, /零變異無法計算/);
  const adv = src("src/core/advanced.mjs");
  assert.match(adv, /zeroVar|零變異/);
});

test("B23 DOE 板內因子不一致揭露排除、GRR vGRR=0 退化、AOI bw 閘門", () => {
  // DOE：4 板正常 + 1 板 pressure 板內不一致
  const mk = (board, pressure, vol) => ({ board, pressure, speed: 50, volume: vol, height: 120, area: 100, group: "G", pad: board + "P1" });
  const rows = [];
  [["B1", 5, 90], ["B2", 5, 92], ["B3", 8, 110], ["B4", 8, 112]].forEach(([b, p, v]) => { for (let i = 0; i < 5; i++) rows.push(mk(b, p, v + i * 0.1)); });
  for (let i = 0; i < 5; i++) rows.push(mk("B5", i === 0 ? 5 : 8, 100));
  const st = { rows, heightUnit: "um", stencil: 120, step: { on: false, zones: [] }, specs: { volume: { lsl: 70, usl: 130, tgt: 100 } } };
  const D = doeAnalyze(st, "vol");
  assert.ok(D.inconsistent && D.inconsistent.length >= 1, JSON.stringify(D.inconsistent));
  assert.equal(D.n, 4, "不一致板排除");
  // GRR：每焊墊重複完全相同、焊墊間不同 → vGRR=0
  const gr = [];
  for (const [part, v] of [["P1", 90], ["P2", 100], ["P3", 110]]) for (let t = 1; t <= 3; t++) gr.push({ part, op: "A", trial: t, volume: v });
  const G = grrAnalyze(gr, "volume", 60);
  assert.ok(Number.isFinite(G.ndc), "ndc 不得 Infinity: " + G.ndc);
  assert.ok(Number.isFinite(G.pctTV), "pctTV 不得 NaN");
  assert.match(G.note || "", /零|退化/);
  // 全相同 → vTV=0 亦退化揭露不假成功
  const gr2 = gr.map((r) => ({ ...r, volume: 100 }));
  const G2 = grrAnalyze(gr2, "volume", 60);
  assert.ok(G2.degenerate && G2.note, JSON.stringify(G2)); assert.ok(Number.isFinite(G2.ndc));
  // AOI bw=0/NaN 不掛死回 err
  const aoiRows = Array.from({ length: 40 }, (_, i) => ({ board: "B1", pad: "P" + i, comp: "U1", volume: 90 + i }));
  const aoi = aoiRows.map((r) => ({ board: "B1", pad: r.pad, comp: "U1", ng: false, code: "OK" }));
  const stA = { rows: aoiRows, specs: { volume: { lsl: 70, usl: 130 } } };
  for (const bw of [0, -5, NaN]) {
    const r = aoiCorr(stA, aoi, "volume", bw);
    assert.ok(r.err, "bw=" + bw + " 應回 err");
  }
});

test("B3 Laney σz 下限 1：P′/U′ 界限不窄於二項式/Poisson", () => {
  const an = src("src/core/analyze.mjs"), ds = src("src/core/detect-setup.mjs");
  assert.match(ds, /laneySigmaZ\(pzs\)/, "detect-setup P′ 用 B24 單一來源 laneySigmaZ（內含 σz 下限 1）");
  assert.match(an, /laneySigmaZ\(pz\)/, 'analyze P′ 同樣用單一來源 laneySigmaZ（下限 1）');
  // U′：每板不良數完全相同 → σz 原始 <1，eff 應夾 1
  const rows = [];
  for (let b = 0; b < 10; b++) for (let i = 0; i < 200; i++) rows.push({ board: "B" + b, bad: i === 0 });
  const u = calcLaneyUChart(rows, (r) => (r.bad ? ["X"] : []));
  assert.ok(u.sigZ >= 1, "U′ sigZ=" + u.sigZ);
  const uBar = 0.005, sg = Math.sqrt(uBar / 200);
  assert.ok(u.pts[0].ucl >= uBar + 3 * sg - 1e-12, "UCL 不窄於 Poisson");
});

test("C14 分享持連結可讀明說、清單分頁可撤銷最舊、legacy 揭露", async () => {
  const exp = src("src/next/exports.tsx");
  assert.match(exp, /任何取得連結者.*免登入可讀|持連結.*免登入/);
  assert.match(exp, /載入更舊|更舊的分享/);
  const h = await createCloudHarness();
  const now = Date.now();
  for (let i = 0; i < 55; i++) {
    const id = ("S" + String(i).padStart(21, "0")).slice(0, 22);
    h.db.prepare("INSERT INTO shares (id, token_hash, user, name, created, exp, bytes) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(id, "h" + i, "admin@example.test", "分享" + i, now - (55 - i) * 1000, now + 86400_000, 100);
  }
  const page1 = await (await h.fetch("/api/share?mine=1")).json();
  assert.equal(page1.shares.length, 50);
  assert.ok(page1.nextCursor, "有下一頁游標");
  const page2 = await (await h.fetch("/api/share?mine=1&cursor=" + encodeURIComponent(page1.nextCursor))).json();
  assert.equal(page2.shares.length, 5);
  assert.ok(page2.shares.some((s) => s.name === "分享0"), "最舊一筆可達");
  assert.ok(!JSON.stringify(page2).includes("token_hash"));
  h.close();
});

test("C16 XLSX 控制字元清除、文字%不轉型、欄寬凍結窗格", () => {
  const F = [{ no: 1, level: "高", category: "c", title: "標籤50%", rule_id: "R1", boards: "B\u00011", group: "G", refdes: "U\u00011", pads: "50%", observed: "50%", limit: "x", z: 1, p: 0.01, facts: "f", inference: "i", confidence: "高", action: "a" }];
  const bytes = issuesXlsx(F);
  const text = new TextDecoder().decode(bytes);
  // 解壓 stored zip 取 sheet1.xml
  const buf = Buffer.from(bytes);
  let sheet = "";
  for (let i = 0; i + 30 < buf.length; i++) {
    if (buf.readUInt32LE(i) === 0x04034b50) {
      const nlen = buf.readUInt16LE(i + 26), elen = buf.readUInt16LE(i + 28), size = buf.readUInt32LE(i + 18);
      const name = buf.toString("utf8", i + 30, i + 30 + nlen);
      if (name.endsWith("sheet1.xml")) sheet = buf.toString("utf8", i + 30 + nlen + elen, i + 30 + nlen + elen + size);
      i += 30 + nlen + elen + size - 1;
    }
  }
  assert.ok(sheet, "找到 sheet1.xml");
  assert.ok(!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(sheet), "XML 無非法控制字元: " + JSON.stringify(sheet.slice(0, 200)));
  assert.match(sheet, /<t>標籤50%<\/t>|標籤50%/);
  assert.match(sheet, /<t>標籤50%<\/t>/, "文字欄 50% 保留文字不轉型");
  assert.match(sheet, /<t>50%<\/t>/, "非數值欄純 50% 保留文字不轉型");
  assert.equal((sheet.match(/s="1"><v>0\.5<\/v>/g) || []).length, 1, "只有 observed 已知數值欄轉百分比");
  assert.match(sheet, /<cols>/);
  assert.match(sheet, /<pane[^>]*state="frozen"/);
});
