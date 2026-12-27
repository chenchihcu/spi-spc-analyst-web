// 稽核批次7 前4項回歸（A15 變異堆疊註記、A16 x 軸名/tick 全名/DOE testid、B19 快取鍵與背景門檻、C18 PDF 封面與檔名識別）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildVarianceChartCfg } from "../src/render/advanced.mjs";
import { xLabels } from "../src/app/ticks.mts";
import { pdfFileName } from "../src/render/print.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
const pal = { s1: "#1", s2: "#2", s3: "#3", warn: "#4", ink: "#000", grid: "#ccc" };

test("A15 平方和佔比：合計註記、<0.5% 層圖例加註（PDF 圖與關聯頁）", () => {
  const vc = { layers: [
    { key: "within", label: "板內焊墊殘差（位置／脫模）", pct: 99.15 },
    { key: "board", label: "板間（製程漂移）", pct: 0.35 },
    { key: "figure", label: "子板間（拼板／支撐）", pct: 0.5 },
  ] };
  const cfg = buildVarianceChartCfg(vc, pal);
  const labels = cfg.data.datasets.map((d) => d.label);
  assert.match(labels[1], /0\.3%/, "0.35 顯示一位小數");
  assert.match(labels[1], /未達 0\.5%|< ?0\.5%/, "<0.5% 層圖例要加註：" + labels[1]);
  assert.doesNotMatch(labels[0], /未達 0\.5%|< ?0\.5%/, "大層不加註");
  assert.doesNotMatch(labels[2], /未達 0\.5%|< ?0\.5%/, "剛好 0.5% 不加註");
  const sub = cfg.options.plugins.subtitle;
  assert.ok(sub && sub.display, "PDF 圖要有合計註記（subtitle）");
  assert.match(sub.text, /合計 ?100%，分項經四捨五入/);
  // 關聯頁同一註記與小層加註
  const rel = src("src/next/relations-page.tsx");
  assert.match(rel, /合計 ?100%，分項經四捨五入/);
  assert.match(rel, /pct < 0\.5/, "關聯頁 <0.5% 層要加註");
  assert.match(rel, /未達 0\.5%/);
});

test("A16 xTitle、tick 截斷全名、DOE 交互圖 testid 唯一", () => {
  // xLabels 回傳全名，截斷時渲染端才能放 <title>
  const out = xLabels([0, 50, 100], ["ABCDEFGHIJKLMNOP", "B", "C"], 2, 200, 8);
  assert.equal(out[0].t, "ABCDEFG…");
  assert.equal(out[0].full, "ABCDEFGHIJKLMNOP", "截斷標籤要帶全名");
  assert.equal(out[out.length - 1].full, "C");
  // 截斷 tick 的 <title> 全名：共用 XTicks 與三處自繪 xLabels 都要
  for (const p of ["src/next/charts.tsx", "src/next/control-chart.tsx", "src/next/relations-page.tsx", "src/next/report-page.tsx"])
    assert.match(src(p), /<title>\{l\.full\}<\/title>/, p + " 截斷 tick 要有 <title> 全名");
  // Bars／LineLimit／Lines 有 xTitle prop 並畫出軸名
  const charts = src("src/next/charts.tsx");
  assert.equal((charts.match(/xTitle\?: string/g) || []).length, 3, "Bars/LineLimit/Lines 都要有 xTitle");
  assert.equal((charts.match(/<XTitle[^>]*title=\{props\.xTitle\}/g) || []).length, 3, "三種圖都要畫出 xTitle");
  // 每個呼叫端都傳入適當軸名（單行 JSX 逐行檢查）
  for (const p of ["src/next/control-chart.tsx", "src/next/deep.tsx", "src/next/improve.tsx", "src/next/item-page.tsx", "src/next/sim3d-part.tsx"])
    for (const line of src(p).split(/\r?\n/))
      if (/<(Bars|LineLimit|Lines)\b/.test(line)) assert.match(line, /xTitle=/, p + " 呼叫端缺 xTitle：" + line.trim().slice(0, 80));
  // DOE 交互圖 testid 加 pair 索引，不得重複
  const imp = src("src/next/improve.tsx");
  assert.match(imp, /testid=\{"doe-inter-chart-" \+ i\}/);
  assert.doesNotMatch(imp, /testid="doe-inter-chart"/);
});

test("B19 快取鍵區分 NaN/Infinity/undefined/-0，背景門檻看總列數", async () => {
  const cc = await import("../src/next/calc-client.mjs");
  assert.equal(typeof cc.calcKeyOf, "function", "calc-client 要匯出 calcKeyOf");
  assert.equal(typeof cc.isBigRuns, "function", "calc-client 要匯出 isBigRuns");
  const ids = new WeakMap(); let n = 0;
  const idOf = (o) => { if (!ids.has(o)) ids.set(o, ++n); return ids.get(o); };
  const k = (a) => cc.calcKeyOf(a, idOf);
  const distinct = [[NaN], [null], [Infinity], [-Infinity], [undefined], [-0], [0], ["NaN"], [false]];
  assert.equal(new Set(distinct.map(k)).size, distinct.length, "非有限/undefined/-0 不得碰撞");
  assert.notEqual(k([{ a: undefined }]), k([{}]), "undefined 欄位不得丟棄");
  assert.notEqual(k([{ a: [NaN] }]), k([{ a: [null] }]), "巢狀 NaN 不得變 null");
  assert.notEqual(k([{ a: -0 }]), k([{ a: 0 }]));
  assert.equal(k([{ a: 1, b: undefined, c: [NaN, -0] }]), k([{ a: 1, b: undefined, c: [NaN, -0] }]), "同值同鍵");
  assert.notEqual(k(["a|b"]), k(["a", "b"]), "分隔符不得碰撞");
  const arr = [1, 2];
  assert.equal(k([arr]), k([arr]), "陣列參數以識別碼代表");
  assert.notEqual(k([arr]), k([[1, 2]]), "不同陣列不同鍵");
  // big 看總列數：雙 run 各 15k 也要進背景
  const run = (len) => ({ rows: { length: len } });
  assert.equal(cc.isBigRuns([run(15000), run(15000)]), true);
  assert.equal(cc.isBigRuns([run(10000), run(10000)]), false);
  assert.equal(cc.isBigRuns([run(20000)]), false);
  assert.equal(cc.isBigRuns([run(20001)]), true);
  assert.equal(cc.isBigRuns([]), false);
  const uc = src("src/next/use-calc.tsx");
  assert.match(uc, /calcKeyOf\(args, idOf\)/);
  assert.match(uc, /isBigRuns\(runs\)/);
  assert.doesNotMatch(uc, /runs\.some\(.*WORKER_MIN_ROWS/);
});

test("C18 PDF 封面與檔名共用識別解析，SHA 前24碼標明、缺值不加…", async () => {
  const ri = await import("../src/render/report-identity.mjs");
  assert.deepEqual(ri.resolveReportIdentity({ part: " P1 ", lot: "L1" }, { part: "SP", lot: "SL", source: "SRC" }), { part: "P1", lot: "L1" });
  assert.deepEqual(ri.resolveReportIdentity({}, { part: "SP", lot: "SL", source: "SRC" }), { part: "SP", lot: "SL" }, "封面與檔名同一 fallback 鏈");
  assert.deepEqual(ri.resolveReportIdentity(null, { source: "SRC" }), { part: null, lot: "SRC" });
  assert.deepEqual(ri.resolveReportIdentity({ part: "  ", lot: "" }, {}), { part: null, lot: null }, "空白視為缺值");
  assert.deepEqual(ri.resolveReportIdentity(null, null), { part: null, lot: null });
  // SHA
  for (const miss of ["", null, undefined, "—", "  "]) {
    const s = ri.shaCover(miss);
    assert.equal(s.text, "—", "缺值顯示 —，不加 …");
    assert.doesNotMatch(s.label, /前 ?24 ?碼/);
  }
  const sha = "a".repeat(64);
  const long = ri.shaCover(sha);
  assert.match(long.label, /前 ?24 ?碼/, "截斷要標明前24碼");
  assert.equal(long.text, "a".repeat(24) + "…");
  assert.deepEqual(ri.shaCover("abc123"), { label: "資料指紋", text: "abc123" }, "短 SHA 全文、不加 …");
  assert.equal(ri.shaCover("b".repeat(24)).text, "b".repeat(24), "剛好 24 碼不加 …");
  // 封面與檔名都走共用解析；舊的不一致 fallback 移除
  const pm = src("src/render/problem-map.mjs"), pr = src("src/render/print.mjs");
  assert.match(pm, /resolveReportIdentity\(src, S\)/);
  assert.match(pm, /shaCover\(/);
  assert.doesNotMatch(pm, /slice\(0, ?24\) ?\+ ?"…"/);
  assert.match(pr, /resolveReportIdentity\(src, S\)/);
  assert.doesNotMatch(pr, /SAMPLE|"LOT"/);
  // 檔名行為：缺料號為 NA（不再 SAMPLE），有值照常清理
  assert.match(pdfFileName(null), /^SPI-SPC_NA_/);
  assert.doesNotMatch(pdfFileName(null), /SAMPLE/);
  assert.match(pdfFileName({ part: "P/1", lot: "L 1" }), /^SPI-SPC_P_1_L_1_\d{8}-\d{4}\.pdf$/);
});
