// 稽核批次6 第5–8項回歸（B20 快取簽章、B22 morph 門檻、C11 3D PNG 追溯/圖例、D3 3D 軸/比例尺）
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import * as EC from "../src/next/engine-calc.mjs";
import * as core from "../src/core/core.mjs";
import * as simText from "../src/render/sim3d-text.mjs";
import { buildScene, buildTerrain } from "../src/render/sim3d-scene.mjs";

const src = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
const FULL = { group: "ALL", comp: null, from: 1, to: 0 };
const clone = (o) => JSON.parse(JSON.stringify(o));

function rowsOf(n = 30, extra = {}) {
  const rows = [];
  for (let b = 1; b <= 3; b++) for (let i = 0; i < n; i++) rows.push({
    board: "B" + b, pad: "P" + i, comp: "C" + (i >> 1), group: "G",
    volume: 100 + ((i * 7 + b) % 5) - 2, height: 60, area: 100, offx: 0, offy: 0,
    x: (i % 10) * 5, y: Math.floor(i / 10) * 5, ...extra,
  });
  return rows;
}
function runOf(rows, cfgExtra = {}) {
  return {
    name: "R", rows, metrics: ["volume", "height", "area", "offx", "offy"], heightUnit: "um",
    cfg: { specs: clone(core.DEF_SPECS), stencil: 120, htol: { lo: 75, hi: 125 }, step: { on: false, zones: [] }, aperture: { groups: {} }, wipe: 5, sqDir: "Y", specSrc: "sample", ...cfgExtra },
  };
}

test("B20 簽章是內容雜湊：同內容同簽章、原地改 cfg 簽章改變", () => {
  assert.equal(typeof EC.detectSig, "function", "detectSig 應匯出供呼叫端傳遞");
  const a = runOf(rowsOf(3));
  const b = runOf(rowsOf(3)); // 不同物件、相同內容
  assert.equal(EC.detectSig(a), EC.detectSig(b));
  const before = EC.detectSig(a);
  a.cfg.stencil = 60; // 原地修改同一 cfg 物件
  assert.notEqual(EC.detectSig(a), before, "原地改 cfg 後簽章必須改變，不得沿用身分快取");
  a.cfg.specs.volume.lsl = 71; // 深層原地修改也要反映
  assert.notEqual(EC.detectSig(a), EC.detectSig(b));
  // 鍵序不同但內容相同 -> 同簽章
  const c = runOf(rowsOf(3));
  c.cfg = Object.fromEntries(Object.entries(c.cfg).reverse());
  assert.equal(EC.detectSig(c), EC.detectSig(b));
});

test("B20 issuesOf 傳 sig 不靠全域：交錯呼叫不串、原地改 cfg 重算", () => {
  const rows = rowsOf();
  // A：鋼板 120、高度 60 -> hpct 50（低於規格）；B：鋼板 60 -> hpct 100（規格內）
  const runA = runOf(rows, { stencil: 120 });
  const runB = runOf(rows, { stencil: 60 });
  const scopeA = EC.setScope(runA, FULL, {});
  assert.ok(scopeA.sig, "setScope 應回傳 sig");
  const snapA = { ...core.S };
  const FA = EC.issuesOf(scopeA.rows, scopeA.sig, snapA);
  const scopeB = EC.setScope(runB, FULL, {});
  const snapB = { ...core.S };
  const FB = EC.issuesOf(scopeB.rows, scopeB.sig, snapB);
  assert.notEqual(JSON.stringify(FA), JSON.stringify(FB), "兩組設定問題清單應不同（fixture 有效性）");
  // 全域狀態已切到 B，再以 A 的 sig 取快取，必須拿到 A 的結果
  assert.equal(EC.issuesOf(scopeA.rows, scopeA.sig, snapA), FA);
  assert.equal(EC.issuesOf(scopeB.rows, scopeB.sig, snapB), FB);

  // 快取未命中時交錯：先設定 A 記下 sig/快照，切到 B 後才第一次算 A，仍須用 A 的狀態算
  const rows2 = rowsOf();
  const rA2 = runOf(rows2, { stencil: 120 }), rB2 = runOf(rows2, { stencil: 60 });
  const sA2 = EC.setScope(rA2, FULL, {}), snapA2 = { ...core.S };
  const sB2 = EC.setScope(rB2, FULL, {}), snapB2 = { ...core.S };
  const lateA = EC.issuesOf(sA2.rows, sA2.sig, snapA2);
  const lateB = EC.issuesOf(sB2.rows, sB2.sig, snapB2);
  assert.equal(JSON.stringify(lateA), JSON.stringify(FA), "交錯後首次計算 A 不得用 B 的狀態");
  assert.equal(JSON.stringify(lateB), JSON.stringify(FB));

  // 原地改 cfg：同一 run/cfg 物件改鋼板厚度，必須重算而非沿用舊快取
  const run = runOf(rowsOf(), { stencil: 120 });
  const s1 = EC.setScope(run, FULL, {});
  const f1 = EC.issuesOf(s1.rows, s1.sig, { ...core.S });
  run.cfg.stencil = 60;
  const s2 = EC.setScope(run, FULL, {});
  assert.notEqual(s2.sig, s1.sig);
  const f2 = EC.issuesOf(s2.rows, s2.sig, { ...core.S });
  assert.equal(JSON.stringify(f2), JSON.stringify(FB), "原地改 cfg 後應得到新設定的問題清單");

  // 缺 sig 必須 fail-closed，不得靜默用全域簽章
  assert.throws(() => EC.issuesOf(rows), /sig/);
  const eng = src("src/next/engine-calc.mjs");
  assert.doesNotMatch(eng, /CUR_SIG|CFG_SIG/, "不得再有全域 CUR_SIG / 身分 WeakMap 簽章");
});

test("B22 morph 門檻單一來源常數，判定與深挖邊界一致（<25 / >35）", () => {
  assert.equal(core.MORPH_BRIDGE_MARGIN_MIN, 25);
  assert.equal(core.MORPH_PEAKING_MAX, 35);
  assert.equal(core.MORPH_BRIDGE_GAP_MIN, 40);
  // 深挖風險清單：邊界值 25 / 35 本身不列，30 / 30（舊深挖門檻會列）不列
  const mk = (pad, bm, pk) => ({ board: "B1", pad, comp: pad, group: "G", volume: 100, height: 120, area: 100, offx: 0, offy: 0, x: 0, y: 0, bridgemargin: bm, peaking: pk });
  const rows = [mk("BM_BAD", 24.9, 10), mk("BM_EDGE", 25, 10), mk("BM_MID", 30, 10), mk("PK_BAD", 60, 35.1), mk("PK_EDGE", 60, 35), mk("PK_MID", 60, 30),
    ...rowsOf(24).map((r, i) => ({ ...r, board: "B1", pad: "Q" + i, bridgemargin: 60, peaking: 10 }))];
  const deep = EC.computeDeepExt(runOf(rows, { stencil: 120 }), FULL, { metric: "volume", bins: 10, alignBoard: null, rel: "specScatter" });
  assert.deepEqual(deep.morph.bad.map((r) => r.pad).sort(), ["BM_BAD", "PK_BAD"]);
  assert.deepEqual(deep.morph.thr, { bm: 25, gap: 40, pk: 35 }, "深挖應帶出共用門檻給畫面");
  // 原碼不得再散落互換門檻
  for (const p of ["src/next/engine-calc.mjs", "src/next/deep.tsx", "src/render/sim3d-view.mjs"]) {
    assert.doesNotMatch(src(p), /bridgemargin\s*(?:!= null && [^)]*)?<\s*35|peaking\s*(?:!= null && [^)]*)?>\s*25/, p + " 不得用互換門檻");
  }
  assert.match(src("src/core/detect-features.mjs"), /MORPH_BRIDGE_MARGIN_MIN/);
  assert.match(src("src/next/engine-calc.mjs"), /MORPH_BRIDGE_MARGIN_MIN/);
  assert.match(src("src/next/engine-calc.mjs"), /MORPH_PEAKING_MAX/);
});

test("B22 morph facts 加分母：x / 共 N 處（%）", () => {
  const rows = [];
  for (let i = 0; i < 10; i++) rows.push({
    board: "B" + (1 + (i % 3)), pad: "P" + i, comp: "C" + i, group: "G",
    volume: 100, height: 120, area: 100,
    bridgemargin: i < 4 ? 20 : 60, // 4/10
    peaking: i < 3 ? 40 : 10, // 3/10
  });
  const st = { ...clone(core.S), rows, specs: clone(core.DEF_SPECS), stencil: 120, heightUnit: "um", step: { on: false, zones: [] }, sqDir: "Y", group: "ALL", comp: null };
  const F = core.detectIssues(st);
  const bridge = F.find((x) => x.rule_id === "形貌缺陷 橋接餘裕");
  const peak = F.find((x) => x.rule_id === "形貌缺陷 脫模拉尖");
  assert.ok(bridge && peak, "fixture 應產生兩張 morph 卡");
  assert.match(bridge.facts.join(" "), /4\s*\/\s*共\s*10\s*處（40\.0%）/);
  assert.match(peak.facts.join(" "), /3\s*\/\s*共\s*10\s*處（30\.0%）/);
});

test("C11 3D PNG 標題追溯 scope/版本/時間，圖例換行不溢出", () => {
  assert.equal(typeof simText.simImageHeadLines, "function");
  assert.equal(typeof simText.legendLayout, "function");
  const lines = simText.simImageHeadLines({ run: "試產1", board: "B3", scope: "元件群組 G，第 2–4 片", version: "v10.196.0", at: "2026-12-27 17:44:17 UTC+8", exag: 20, stamp: "依量測值模擬，非掃描影像" });
  const joined = lines.join("\n");
  for (const t of ["試產1", "B3", "元件群組 G，第 2–4 片", "v10.196.0", "2026-12-27 17:44:17 UTC+8", "高度放大 20 倍", "依量測值模擬，非掃描影像"]) assert.ok(joined.includes(t), "標題缺 " + t);

  const measure = (t) => [...t].length * 15; // 每字 15px 的假量測
  const legend = [["#111", "規格內"], ["#222", "高度或偏移超出規格"], ["#333", "少錫、多錫、面積不足或過大（連錫風險）"], ["#444", "無量測值（12）"]];
  const placed = simText.legendLayout(legend, measure, 320);
  assert.ok(Math.max(...placed.map((p) => p.row)) >= 1, "長圖例應換行");
  for (const p of placed) assert.ok(p.x + p.width <= 320, `圖例溢出：${p.t} x=${p.x} w=${p.width}`);
  // 單一圖例本身比畫布寬也要斷行，不溢出、不遺失文字
  const long = simText.legendLayout([["#111", "密度 1（附近全是不良；0–1 為半徑 3–12 mm 內不良比例，半徑依焊墊間距自動取）"]], measure, 200);
  for (const p of long) assert.ok(p.x + p.width <= 200, `單一長圖例溢出：${p.t}`);
  assert.equal(long.map((p) => p.t).join(""), "密度 1（附近全是不良；0–1 為半徑 3–12 mm 內不良比例，半徑依焊墊間距自動取）");

  const view = src("src/render/sim3d-view.mjs");
  assert.match(view, /simImageHeadLines/);
  assert.match(view, /legendLayout/);
  assert.match(view, /APP_VERSION/);
  assert.match(view, /fmtNowUtc8/);
  assert.match(view, /scope:\s*v\.scope/);
});

test("D3 3D 場景含原點、X/Y 箭頭與比例尺節點，方向與長度正確", () => {
  const model = { items: [], comps: [], compOf: [], box: { x0: 0, x1: 100, y0: 0, y1: 80 }, has: {} };
  const colors = { board: "#dddddd", copper: "#cc9966", peak: "#555555", odd: "#6a4ce2", bad: "#b3261e", warn: "#8a5a00", select: "#ad4b29", edge: "#141413", aperture: "#2f6690", grid: "#cccccc" };
  const sc = buildScene(THREE, model, colors);
  const byName = Object.fromEntries(sc.root.children.map((o) => [o.name, o]));
  for (const n of ["origin", "axes", "scaleBar"]) assert.ok(byName[n], "缺節點 " + n);
  const pos = (o) => { const a = o.geometry.attributes.position.array, out = []; for (let i = 0; i < a.length; i += 6) out.push([[a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]]]); return out; };
  // 原點在模型 (x0,y0) 角落附近：scene x 最小側、z 最大側（模型 +y = scene -z）
  assert.equal(byName.origin.userData.x, model.box.x0 + byName.origin.userData.inset);
  assert.equal(byName.origin.userData.y, model.box.y0 + byName.origin.userData.inset);
  const ax = byName.axes.userData;
  assert.deepEqual(ax.xDir, [1, 0]); assert.deepEqual(ax.yDir, [0, 1]);
  const segs = pos(byName.axes);
  const ox = byName.origin.userData.x - 50, oz = 40 - byName.origin.userData.y; // scene 座標（cx=50, cy=40）
  assert.ok(segs.some(([[x1, , z1], [x2, , z2]]) => Math.abs(x1 - ox) < 1e-6 && Math.abs(z1 - oz) < 1e-6 && x2 > x1 + 1 && Math.abs(z2 - z1) < 1e-6), "X 箭頭應由原點朝 +x");
  assert.ok(segs.some(([[x1, , z1], [x2, , z2]]) => Math.abs(x1 - ox) < 1e-6 && Math.abs(z1 - oz) < 1e-6 && z2 < z1 - 1 && Math.abs(x2 - x1) < 1e-6), "Y 箭頭應由原點朝模型 +y（scene -z）");
  // 比例尺：標示 mm 與實際線段長度一致（scene 單位 mm）
  const mm = byName.scaleBar.userData.mm;
  assert.ok(mm > 0 && mm <= 20, "比例尺長度合理：" + mm);
  const barSegs = pos(byName.scaleBar);
  assert.ok(barSegs.some(([[x1, , z1], [x2, , z2]]) => Math.abs(Math.hypot(x2 - x1, z2 - z1) - mm) < 1e-6), "比例尺主線長應等於標示 mm");
  for (const o of [byName.origin, byName.axes, byName.scaleBar]) for (const [[x, , z], [x2, , z2]] of pos(o)) {
    assert.ok(Math.abs(x) <= 50.01 && Math.abs(z) <= 40.01 && Math.abs(x2) <= 50.01 && Math.abs(z2) <= 40.01, o.name + " 不得超出板面");
  }
  // 地形場景同樣有軸與比例尺
  const terr = buildTerrain(THREE, { comps: [], sides: [], box: model.box }, colors);
  const tn = terr.root.children.map((o) => o.name);
  for (const n of ["origin", "axes", "scaleBar"]) assert.ok(tn.includes(n), "地形缺節點 " + n);
});
