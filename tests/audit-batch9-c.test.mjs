// 稽核批次9-C（A12、D13、B10、B24、F07）：
// A12 SVG（畫面）與 Chart.js cfg（PDF）同一圖行為/文案一致：靶心等比、剖面/DOE caption 揭露差異、DOE 誤差棒。
// D13 X2 refdes 對應做幾何驗證（焊墊數、重複腳位、同位號多零件）；3D 實測/Gerber 座標框不重疊時不混用。
// B10 方向效應統一口徑（同群組、焊墊為樣本單位）；剖面揭露樣本單位與 r²，不捏造校準 p。
// B24 同一公式單一來源：t 尾機率、quant、Laney σz、Cpk 進 lib/special-fns.mjs。
// F07 分享連結是快照：建立前揭露更新不反映/舊連結不自動失效；開啟時揭露建立時間（Asia/Taipei）與非即時。
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = (p) => fs.readFileSync(join(root, p), "utf8");
globalThis.document = { documentElement: {} };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
const pal = { s1: "#1", s2: "#2", s3: "#3", warn: "#b5652b", ng: "#b00", acc: "#4", ink: "#000", grid: "#ccc" };

test("A12：靶心 lim 單一來源，SVG 與 cfg 同值；PDF 靶心等比不壓扁", async () => {
  const ext = await import("../lib/spi-stats-ext.mjs");
  assert.equal(typeof ext.bullseyeLim, "function", "bullseyeLim 單一來源");
  const b = {
    specBox: { x0: -30, y0: -25, x1: 30, y1: 25 },
    scatter: [{ x: 10, y: -12 }, { x: -8, y: 9 }],
    overall: { mx: 1, my: 2, ellipse: [{ x: 40, y: 0 }, { x: 0, y: -35 }] },
    strokeSplit: null,
  };
  assert.equal(ext.bullseyeLim(b), Math.ceil(40 * 1.12));
  const { buildOffsetBullseyeCfg } = await import("../src/render/advanced.mjs");
  const cfg = buildOffsetBullseyeCfg({ ...b, overall: { ...b.overall } }, pal);
  assert.equal(cfg.options.scales.x.max, ext.bullseyeLim(b), "cfg x 範圍與 SVG 同 lim");
  assert.equal(cfg.options.scales.y.max, ext.bullseyeLim(b), "cfg y 範圍與 SVG 同 lim");
  assert.match(src("src/next/deep.tsx"), /bullseyeLim\(b\)/, "SVG 用同一 bullseyeLim");
  assert.match(src("src/render/advanced.mjs"), /bullseyeLim\(oRes\)/, "cfg 用同一 bullseyeLim");
  // PDF：靶心渲染與放置皆正方形（aspectRatio 1 不被 1092×348 壓扁）
  const pm = src("src/render/problem-map.mjs");
  const bull = pm.slice(pm.indexOf("buildOffsetBullseyeCfg(offE"), pm.indexOf("buildOffsetBullseyeCfg(offE") + 900);
  assert.doesNotMatch(bull, /1092,348/, "靶心不得以寬幅渲染");
  assert.match(bull, /renderOffscreenChart\(cfg\.type,cfg\.data,cfg\.options,(\d+),\1,/, "靶心渲染寬高相等");
  assert.match(bull, /addImage\(url,imgFmt,[\d.]+,curY,(\d+),\1\)/, "靶心放置寬高相等");
  assert.match(bull, /散點全量/, "PDF caption 揭露散點全量（畫面抽樣另有揭露）");
  assert.match(bull, /backlashUm[\s\S]*p=/, "PDF caption 含背隙 p（與畫面一致）");
});

test("A12：剖面 PDF caption 揭露固定 10 區帶與斜率/p/r²；DOE cfg 含 ±1SE、caption 揭露只顯示一組", async () => {
  const pm = src("src/render/problem-map.mjs");
  const prof = pm.slice(pm.indexOf("calcBoardProfileXY(A.rows"), pm.indexOf("calcBoardProfileXY(A.rows") + 1200);
  assert.match(prof, /10 區帶/, "剖面 caption 揭露 PDF 固定 10 區帶");
  assert.match(prof, /slopePer100mm/, "剖面 caption 含斜率");
  assert.match(prof, /r2|r²/, "剖面 caption 含 r²");
  const doe = pm.slice(pm.indexOf("buildDoeInteractionChartCfg(pick"), pm.indexOf("buildDoeInteractionChartCfg(pick") + 700);
  assert.match(doe, /共 \$\{doeD\.interaction\.pairs\.length\} 組|僅顯示/, "DOE caption 揭露只顯示一組");
  const { buildDoeInteractionChartCfg } = await import("../src/render/compare-lab.mjs");
  const cfg = buildDoeInteractionChartCfg({
    a: "pressure", b: "speed", levelsA: [1, 2],
    series: [{ levelB: 10, means: [100, 104], se: [1.5, 2] }, { levelB: 20, means: [98, null], se: [1, null] }],
  }, "板平均體積 %", pal);
  const labels = cfg.data.datasets.map((d) => d.label);
  assert.ok(labels.some((l) => /±1 ?SE/.test(l)), "DOE cfg 含 ±1SE 誤差線（與畫面誤差棒一致）：" + labels.join(","));
  const seUp = cfg.data.datasets.find((d) => /±1 ?SE/.test(d.label) && d.data[0] === 101.5);
  assert.ok(seUp, "SE 上界 = mean+se");
});

test("D13：X2 refdes 幾何驗證——焊墊數不一致、重複腳位、同位號多零件皆 fail-closed", async () => {
  const { matchLayoutParts } = await import("../lib/gerber-pads.mjs");
  const pads = [
    { x: 0, y: 0, ref: "R1", pin: "1" }, { x: 1, y: 0, ref: "R1", pin: "2" },
    { x: 10, y: 0, ref: "R2", pin: "1" }, { x: 11, y: 0, ref: "R2", pin: "2" }, { x: 12, y: 0, ref: "R2", pin: "3" },
    { x: 20, y: 0, ref: "R3", pin: "1" }, { x: 21, y: 0, ref: "R3", pin: "1" },
  ];
  const parts = [
    { ref: "R1", x: 0.5, y: 0, n: 2, pins: ["1", "2"] },
    { ref: "R2", x: 11, y: 0, n: 2, pins: ["1", "2"] }, // 圖檔 3 焊墊 vs 量測 2
    { ref: "R3", x: 20.5, y: 0, n: 2, pins: ["1", "2"] }, // 腳位 1 重複、缺 2
  ];
  const r = matchLayoutParts(parts, pads);
  assert.ok(r.matched.R1, "正常零件照常對應");
  assert.equal(r.matched.R2, undefined, "焊墊數不一致不得對應");
  assert.match(r.unresolved.find((u) => u.ref === "R2").reason, /焊墊數.*不一致/);
  assert.ok(!r.pinPad.R3 || !("1" in r.pinPad.R3), "重複腳位不得任選一顆綁定");
  // 同位號、不同中心（不同子板）共用同一組 Gerber 焊墊：不得兩顆都對應
  const dup = matchLayoutParts(
    [{ id: "f1-R1", ref: "R1", x: 0.5, y: 0, n: 2, pins: ["1", "2"] }, { id: "f2-R1", ref: "R1", x: 50, y: 0, n: 2, pins: ["1", "2"] }],
    pads.slice(0, 2),
  );
  assert.equal(dup.matched["f1-R1"], undefined, "同位號多零件不得共用焊墊");
  assert.equal(dup.matched["f2-R1"], undefined);
  assert.ok(dup.unresolved.every((u) => /同一位號/.test(u.reason)), JSON.stringify(dup.unresolved));
});

test("D13：3D 實測座標與 Gerber 座標框不重疊時不混用（退回元件中心/網格）", async () => {
  const { pos3D } = await import("../src/render/view3d.mjs");
  const rows = [
    { board: "B1", comp: "R1", pad: "R1-1", x: 10, y: 10, gridPos: false },
    { board: "B1", comp: "R2", pad: "R2-1", componentX: 20, componentY: 10 },
  ];
  // Gerber 焊墊在 x≈500（與實測框完全不重疊，tf 為 null 的 X2 對應）
  const L = {
    level: "pad", tf: null,
    matched: { [JSON.stringify(["", "comp", "R2"])]: [0] },
    pinPad: { [JSON.stringify(["", "comp", "R2"])]: { "1": 0 } },
    geom: { pads: [{ x: 500, y: 500, w: 1, h: 1, s: "r" }], box: [490, 490, 510, 510] },
  };
  const m = pos3D(rows, L);
  const p2 = m.get(rows[1]);
  assert.ok(p2 && Math.abs(p2.x - 500) > 100, `座標框不重疊不得混用 Gerber 座標，得到 ${p2 && p2.x}`);
  assert.ok(!p2.layout, "退回非 Gerber 來源");
  // 座標框重疊時照常用 Gerber
  const L2 = { ...L, geom: { pads: [{ x: 20.5, y: 10, w: 1, h: 1, s: "r" }], box: [0, 0, 30, 20] } };
  const m2 = pos3D(rows, L2);
  assert.equal(m2.get(rows[1]).x, 20.5, "重疊時 Gerber 位置照常");
});

test("B10：方向效應畫面/PDF 與偵測同一口徑（orientationWithinGroups），並揭露樣本單位", () => {
  const ec = src("src/next/engine-calc.mjs");
  assert.match(ec, /orientationWithinGroups\(rows, m\)/, "畫面方向效應先同群組/焊墊平均");
  const pm = src("src/render/problem-map.mjs");
  assert.match(pm, /orientationWithinGroups\(A\.rows,A\.m\)/, "PDF 方向效應同一口徑");
  assert.match(pm, /樣本單位為焊墊/, "PDF 揭露樣本單位");
  const deep = src("src/next/deep.tsx");
  assert.match(deep, /樣本單位為焊墊/, "畫面揭露樣本單位");
  assert.match(deep, /r²|解釋變異/, "剖面畫面顯示 r²（p 偏小時靠影響量判讀）");
  assert.match(deep, /同一焊墊跨板重複|逐列/, "剖面畫面揭露逐列偽重複");
});

test("B10：剖面結果帶樣本單位計數（列/焊墊/板），不捏造校準 p", async () => {
  const { calcBoardProfileXY } = await import("../lib/spi-stats-ext.mjs");
  const rows = [];
  for (let b = 0; b < 5; b++) for (let i = 0; i < 10; i++)
    rows.push({ board: "B" + b, pad: "P" + i, figure: "", x: i * 10, y: (i % 3) * 10, volume: 100 + i + b * 0.1 });
  const r = calcBoardProfileXY(rows, "volume", { bins: 5 });
  assert.equal(r.n, 50);
  assert.equal(r.nPads, 10, "不同焊墊數");
  assert.equal(r.nBoards, 5, "板數");
  assert.match(r.sampleUnit || "", /逐列/, "揭露 p 以逐列計算");
});

test("B24：t 尾/quant/Laney σz/Cpk 單一來源，舊呼叫端委派且邊界語意一致", async () => {
  const sf = await import("../lib/special-fns.mjs");
  for (const fn of ["tTwoTailP", "quantSorted", "laneySigmaZ", "cpkVal"])
    assert.equal(typeof sf[fn], "function", fn + " 在 special-fns");
  assert.ok(Math.abs(sf.tTwoTailP(4.302653, 2) - 0.05) < 1e-6, "t 尾已知值");
  assert.equal(sf.tTwoTailP(0, 10), 1);
  assert.ok(Number.isNaN(sf.tTwoTailP(Infinity, 10)), "非有限 t 回 NaN（fail-closed，不回 1 掩蓋）");
  assert.ok(Number.isNaN(sf.tTwoTailP(2, 0)), "df<=0 回 NaN");
  assert.equal(sf.quantSorted([1, 2, 3, 4], 0.5), 2.5);
  assert.ok(Number.isNaN(sf.quantSorted([], 0.5)), "空陣列 quant 回 NaN");
  assert.equal(sf.laneySigmaZ([0, 0, 0]), 1, "σz 下限 1");
  assert.ok(Math.abs(sf.laneySigmaZ([0, 2.256, 0]) - 2) < 1e-9, "MR̄/1.128");
  assert.equal(sf.laneySigmaZ([1]), 1);
  assert.ok(Math.abs(sf.cpkVal(100, 10, 70, 130) - 1) < 1e-12);
  assert.ok(Math.abs(sf.cpkVal(110, 10, null, 130) - 2 / 3) < 1e-12, "單邊規格");
  assert.ok(Number.isNaN(sf.cpkVal(100, 0, 70, 130)), "σ=0 回 NaN");
  // 舊入口與單一來源同值（含邊界）
  const ext = await import("../lib/spi-stats-ext.mjs");
  assert.ok(Number.isNaN(ext._extTwoTailTP(Infinity, 10)), "_extTwoTailTP 邊界與 tP 一致（NaN）");
  assert.equal(ext._extTwoTailTP(2.228, 10), sf.tTwoTailP(2.228, 10));
  // 漂移點不再內聯公式
  assert.doesNotMatch(src("lib/spi-stats-ext.mjs"), /Math\.min\(\(spec\.usl - mu\)/, "rolling Cpk 不內聯");
  assert.doesNotMatch(src("lib/spi-stats-ext.mjs"), /const quantOf = \(/, "quant 不重寫");
  assert.doesNotMatch(src("src/core/analyze.mjs"), /mean\(pmr\)\/1\.128/, "P′ σz 不內聯");
  assert.doesNotMatch(src("src/core/detect-setup.mjs"), /mean\(pzm\)\/1\.128/, "偵測 σz 不內聯");
  assert.doesNotMatch(src("src/core/stats-base.mjs"), /function quant\(sorted,p\)\{const i=/, "quant 委派單一來源");
});

test("A12：剖面 cfg 缺值區帶斷線（spanGaps:false），與畫面 SVG Lines 一致", async () => {
  const { buildBoardProfileCfg } = await import("../src/render/advanced.mjs");
  const axis = { bins: [
    { center: 5, mean: 100, ciLo: 98, ciHi: 102, fwdMean: 99, revMean: 101 },
    { center: 15, mean: null, ciLo: null, ciHi: null, fwdMean: null, revMean: null },
    { center: 25, mean: 104, ciLo: 102, ciHi: 106, fwdMean: 103, revMean: 105 },
  ] };
  const cfg = buildBoardProfileCfg(axis, "X 座標 (mm)", "%", true, pal);
  assert.ok(cfg.data.datasets.length >= 5);
  for (const d of cfg.data.datasets) assert.equal(d.spanGaps, false, `${d.label} 不得跨缺值區帶連線`);
  assert.deepEqual(cfg.data.datasets.find((d) => d.label === "區帶均值").data, [100, null, 104], "缺值保留 null 不補值");
});

test("F07：建立分享前揭露快照性質（更新不反映、舊連結不自動失效）", async () => {
  const { loadEngine } = await import("./_engine-bundle.mjs");
  const E = await loadEngine();
  const [run] = E.sampleRuns();
  const d = E.shareDisclosureOf(run, null, { group: "ALL", comp: null, from: 1, to: 0 }).join("；");
  assert.match(d, /快照/, "揭露是快照");
  assert.match(d, /更新不會反映/, "揭露之後更新不反映");
  assert.match(d, /重新建立連結/, "揭露要新內容需重新建立");
  assert.match(d, /不會自動失效，需自行撤銷/, "揭露舊連結不自動失效");
});

test("F07：開啟分享連結揭露快照與建立時間（Asia/Taipei），異常時間不照單全收", async () => {
  const { loadEngine } = await import("./_engine-bundle.mjs");
  const E = await loadEngine();
  assert.equal(typeof E.shareSnapshotNoteOf, "function");
  const created = Date.UTC(2026, 11, 27, 16, 30, 0); // Asia/Taipei 2026/12/28 00:30
  const note = E.shareSnapshotNoteOf({ created }, created + 3600_000);
  assert.match(note, /快照內容/);
  assert.match(note, /不是即時資料/);
  assert.match(note, /2026\/12\/28/, "建立時間以 Asia/Taipei 顯示：" + note);
  assert.match(note, /Asia\/Taipei/);
  assert.match(note, /不會反映/);
  for (const bad of [{}, { created: "x" }, { created: -1 }, { created: created + 7 * 86400_000 }]) {
    assert.match(E.shareSnapshotNoteOf(bad, created), /建立時間未記錄/, JSON.stringify(bad));
  }
  // 畫面有綁回合的快照揭露橫幅，開啟分享時設定
  const app = src("src/next/App.tsx");
  assert.match(app, /shareSnapshotNoteOf\(d\)/, "開啟分享時產生快照揭露");
  assert.match(app, /data-testid="share-snapshot-note"/, "快照揭露橫幅");
  assert.match(app, /shareNote\.runId === run\.id/, "揭露只綁分享回合，切回合不誤顯示");
});
