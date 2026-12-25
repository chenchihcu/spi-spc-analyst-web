// 3D 錫膏模擬的焊墊位置與推估尺寸：標準封裝依據、旋轉、板面圖檔優先順序、不寫回量測列；局部不良密度
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { JSDOM } = (() => { try { return require("jsdom"); } catch { return {}; } })();
const { HTML } = require("./_load.js");
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const tick = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(cond, ms = 5000) {
  const t0 = Date.now();
  for (;;) { const v = cond(); if (v) return v; if (Date.now() - t0 > ms) throw new Error("waitFor 逾時"); await tick(10); }
}

// 3D 繪圖會寫入的元素（與 src/next/sim3d.tsx 相同的 id）
const BODY = '<div id="leg3d"></div><div id="grid3dWarn"><span id="grid3dCount"></span></div><div id="view3d"><div id="hud"></div></div><small id="csPadTitle"></small><canvas id="cProfile" width="460" height="190"></canvas><div id="csLegend"></div><small id="boardDefSub"></small><table id="boardDefTbl"></table>';
const html = () => fs.readFileSync(HTML, "utf8").replace('<div id="root"></div>', () => BODY);

function createPage() {
  const threeCode = fs.readFileSync(path.join(ROOT, "vendor", "three-r188.min.js"), "utf8");
  const dom = new JSDOM(html(), {
    runScripts: "dangerously",
    url: "https://spi.example/",
    beforeParse(w) {
      w.eval(threeCode);
      w.SPI_MODULES = { bootSample: true };
      w.matchMedia = () => ({ matches: false, addEventListener() {} });
      w.ResizeObserver = class { observe() {} };
      w.scrollTo = () => {};
      w.Element.prototype.scrollIntoView = () => {};

      // Mock Canvas 2D
      w.HTMLCanvasElement.prototype.getContext = (type) => {
        if (/webgl/.test(type)) return null;
        return new Proxy({
          measureText: () => ({ width: 8 }),
          fillText: () => {},
          fillRect: () => {},
          strokeRect: () => {},
          clearRect: () => {},
          beginPath: () => {},
          moveTo: () => {},
          lineTo: () => {},
          stroke: () => {},
          fill: () => {},
          arc: () => {},
          setLineDash: () => {},
          save: () => {},
          restore: () => {}
        }, {
          get: (t, k) => t[k] ?? (() => {}),
          set: (t, k, v) => ((t[k] = v), true)
        });
      };
      w.HTMLCanvasElement.prototype.toDataURL = () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    }
  });
  return dom;
}

test("局部不良密度（OOS Density）空間雜湊：計算鄰近區域不良密度並與色階映射一致", { skip: !JSDOM && "未安裝 jsdom" }, async () => {
  const dom = createPage();
  const H = await waitFor(() => dom.window.SPI_MODULES?.computeLocalOosDensity && dom.window.SPI_MODULES);
  const S = H.S;
  const saved = [S.specs, S.htol, S.step, S.specsG, S.heightUnit];
  try {
    S.specs = {
      volume: { lsl: 70, tgt: 100, usl: 130 },
      height: { lsl: 90, tgt: 120, usl: 150 },
      hpct: { lsl: 75, tgt: 100, usl: 125 },
      area: { lsl: 70, tgt: 100, usl: 130 },
      offx: { lsl: -75, tgt: 0, usl: 75 },
      offy: { lsl: -75, tgt: 0, usl: 75 },
    };
    S.htol = { lo: 75, hi: 125 }; S.step = { on: false, zones: [] }; S.specsG = {}; S.heightUnit = "um";
    assert.equal(H.computeLocalOosDensity([], (r) => ({ x: r.x, y: r.y }), (r) => (r.volume < 70 ? ["INS"] : [])).size, 0, "無有效座標回傳空 Map");

    // 4 個相鄰焊墊：只有 1 個 OOS
    const rows = [
      { pad: "P1", x: 10, y: 10, volume: 50 },
      { pad: "P2", x: 11, y: 10, volume: 100 },
      { pad: "P3", x: 10, y: 11, volume: 100 },
      { pad: "P4", x: 11, y: 11, volume: 100 },
      { pad: "Q1", x: 50, y: 50, volume: 50 }, // 遠端孤立不良點
    ];
    const dm = H.computeLocalOosDensity(rows, (r) => ({ x: r.x, y: r.y }), (r) => (r.volume < 70 ? ["INS"] : []));
    assert.ok(Math.abs(dm.get(rows[0]) - 0.25) < 1e-6, "4 鄰點中有 1 個不良，局部密度為 0.25");
    assert.equal(dm.get(rows[4]), 1, "遠端孤立不良點群聚密度為 1.0");
    assert.equal(H.densityColor(0), "#10b981", "密度 0 對應低密度綠");
    assert.equal(H.densityColor(0.25), "#f59e0b", "密度 0.25 對應中密度琥珀");
    assert.equal(H.densityColor(1), "#ef4444", "密度 1 對應極高密度紅");
  } finally {
    [S.specs, S.htol, S.step, S.specsG, S.heightUnit] = saved;
  }
});

let compPage = null;
function loadCompModules() {
  const w = (compPage ||= createPage()).window, ctx = w.SPI_MODULES;
  ctx.S.comp3dMode = "off";
  return { resolveComponentSpec: ctx.resolveComponentSpec, calcPadOffsetAndGeom: ctx.calcPadOffsetAndGeom, buildComponent3DObject: ctx.buildComponent3DObject, buildComponentMeshes3D: ctx.buildComponentMeshes3D, pos3D: ctx.pos3D, THREE: w.THREE, ctx };
}

test("參考依據原則：僅標準 EIA 晶片回傳真實依據尺寸，未知封裝不硬猜尺寸", () => {
  const { resolveComponentSpec } = loadCompModules();

  const spec0402 = resolveComponentSpec("R0402", "R1", 2);
  const spec0603 = resolveComponentSpec("R0603", "R2", 2);
  assert.equal(spec0402.grounded, true);
  assert.equal(spec0402.basis, "eia");
  assert.equal(spec0402.bodyL, 1.00);
  assert.equal(spec0402.bodyW, 0.50);
  assert.equal(spec0402.padL, 0.55);
  assert.equal(spec0402.padW, 0.60);

  assert.equal(spec0603.grounded, true);
  assert.equal(spec0603.basis, "eia");
  assert.equal(spec0603.bodyL, 1.60);
  assert.equal(spec0603.bodyW, 0.80);
  assert.ok(spec0603.bodyL > spec0402.bodyL);

  const specCap = resolveComponentSpec("C0805", "C10", 2);
  assert.equal(specCap.grounded, true);
  assert.equal(specCap.basis, "eia");
  assert.equal(specCap.bodyL, 2.00);

  for (const pkg of ["SOD-323", "SOT-23", "BGA64-06-06", "SOIC-8", "CONN-10", ""]) {
    const unk = resolveComponentSpec(pkg, "U1", 4);
    assert.equal(unk.grounded, false, `${pkg || "(空)"} 無實測與 Gerber 依據時 grounded 必須為 false`);
    assert.equal(unk.basis, "none");
  }
});

test("EIA 焊墊角度展開與未知封裝不重疊展平：calcPadOffsetAndGeom 正確處理旋轉與多孔排列", () => {
  const { resolveComponentSpec, calcPadOffsetAndGeom } = loadCompModules();
  const spec = resolveComponentSpec("R0402", "R1", 2);

  const p0_1 = calcPadOffsetAndGeom(spec, 0, 2, 0);
  const p0_2 = calcPadOffsetAndGeom(spec, 1, 2, 0);
  assert.equal(p0_1.x, -0.5);
  assert.equal(p0_1.y, 0);
  assert.equal(p0_1.w, 0.55);
  assert.equal(p0_1.d, 0.60);
  assert.equal(p0_2.x, 0.5);
  assert.equal(p0_2.y, 0);

  const p90_1 = calcPadOffsetAndGeom(spec, 0, 2, 90);
  const p90_2 = calcPadOffsetAndGeom(spec, 1, 2, 90);
  assert.ok(Math.abs(p90_1.x) < 1e-6);
  assert.ok(Math.abs(p90_1.y - (-0.5)) < 1e-6);
  assert.equal(p90_1.w, 0.60);
  assert.equal(p90_1.d, 0.55);
  assert.ok(Math.abs(p90_2.x) < 1e-6);
  assert.ok(Math.abs(p90_2.y - 0.5) < 1e-6);

  const unk = resolveComponentSpec("QFN-16", "U2", 4);
  const u0 = calcPadOffsetAndGeom(unk, 0, 4, 0);
  const u1 = calcPadOffsetAndGeom(unk, 1, 4, 0);
  assert.notDeepEqual([u0.x, u0.y], [u1.x, u1.y], "多腳位無依據零件仍須分開展開以便選取焊墊");
});

test("pos3D 焊墊展開與 DFM 統計隔離邊界：dimAssumed 嚴格維持 true", () => {
  const { pos3D } = loadCompModules();

  const rows = [
    { board: "B01", pad: "R1.1", comp: "R1", pkg: "R0402", componentX: 10, componentY: 20, componentRot: 0, dimAssumed: true },
    { board: "B01", pad: "R1.2", comp: "R1", pkg: "R0402", componentX: 10, componentY: 20, componentRot: 0, dimAssumed: true },
    { board: "B01", pad: "R2.1", comp: "R2", pkg: "R0603", componentX: 30, componentY: 40, componentRot: 0, dimAssumed: true },
    { board: "B01", pad: "R2.2", comp: "R2", pkg: "R0603", componentX: 30, componentY: 40, componentRot: 0, dimAssumed: true },
  ];

  const P = pos3D(rows);
  assert.equal(P.size, 4);

  // 0402 焊墊長寬比對（存於 3D 位置 Map，嚴禁原地改寫原始量測列 rows）
  assert.equal(P.get(rows[0]).w, 0.55);
  assert.equal(P.get(rows[0]).d, 0.60);
  assert.equal(rows[0].w, undefined, "pos3D 不可原地改寫 rows[0].w 污染統計或 DFM");
  assert.equal(rows[0].d, undefined, "pos3D 不可原地改寫 rows[0].d 污染統計或 DFM");
  assert.equal(rows[0].dimAssumed, true, "0402 焊墊需維持 dimAssumed=true 隔離 DFM 統計");

  // 0603 焊墊長寬比對
  assert.equal(P.get(rows[2]).w, 0.85);
  assert.equal(P.get(rows[2]).d, 0.90);
  assert.equal(rows[2].w, undefined, "pos3D 不可原地改寫 rows[2].w 污染統計或 DFM");
  assert.equal(rows[2].dimAssumed, true, "0603 焊墊需維持 dimAssumed=true 隔離 DFM 統計");

  // 兩者焊墊尺寸確實不同
  assert.ok(P.get(rows[2]).w > P.get(rows[0]).w, "0603 焊墊長度應大於 0402");
  assert.ok(P.get(rows[2]).d > P.get(rows[0]).d, "0603 焊墊寬度應大於 0402");
});

test("Gerber layout 整合 pos3D 與 T.pos 快取失效驗證", () => {
  const { pos3D, ctx } = loadCompModules();

  const rows = [
    { board: "B01", pad: "R1-1", comp: "R1", pkg: "UNKNOWN-2P", figure: "", componentX: 10, componentY: 20, dimAssumed: true },
    { board: "B01", pad: "R1-2", comp: "R1", pkg: "UNKNOWN-2P", figure: "", componentX: 10, componentY: 20, dimAssumed: true },
    { board: "B01", pad: "U1-1", comp: "U1", pkg: "QFN-8", figure: "", dimAssumed: true },
  ];
  const compKeyR1 = JSON.stringify(["", "comp", "R1"]);
  const compKeyU1 = JSON.stringify(["", "comp", "U1"]);
  const layoutPad = {
    level: "pad",
    tf: { o: 0, tx: 0, ty: 0 },
    pinPad: { [compKeyR1]: { "1": 0, "2": 1 }, [compKeyU1]: { "1": 2 } },
    matched: { [compKeyR1]: [0, 1], [compKeyU1]: [2] },
    geom: {
      pads: [
        { x: 12.5, y: 20.0, w: 0.75, h: 0.65, s: "r" },
        { x: 14.0, y: 20.0, w: 0.75, h: 0.65, s: "r" },
        { x: 30.0, y: 40.0, w: 0.50, h: 0.50, s: "c" }
      ],
      outline: [[0, 0, 50, 0]],
      box: [0, 0, 50, 50]
    }
  };

  const Pno = pos3D(rows, null);
  assert.equal(Pno.get(rows[2]), undefined, "無 layout 與座標的未知焊墊略過");

  const Ppad = pos3D(rows, layoutPad);
  assert.equal(Ppad.size, 3);
  assert.equal(Ppad.get(rows[0]).x, 12.5);
  assert.equal(Ppad.get(rows[0]).est, false, "pinPad 逐焊墊精準對應時 est 應為 false");
  assert.equal(Ppad.get(rows[0]).layout, "pad");
  assert.equal(Ppad.get(rows[0]).w, 0.75);
  assert.equal(Ppad.get(rows[2]).x, 30.0);
  assert.equal(Ppad.get(rows[2]).shape, "round");

  const layoutRef = {
    ...layoutPad,
    level: "ref",
    pinPad: {},
    geom: { ...layoutPad.geom, pads: [{ x: 18.0, y: 22.0, w: 0.9, h: 0.9, s: "r" }, layoutPad.geom.pads[1], layoutPad.geom.pads[2]] }
  };
  const Pref = pos3D(rows, layoutRef);
  assert.equal(Pref.get(rows[0]).x, 18.0);
  assert.equal(Pref.get(rows[0]).est, true, "ref 級對應時 est 為 true");
  assert.equal(Pref.get(rows[0]).layout, "ref");
  assert.ok(ctx.T && ctx.T.pos && ctx.T.pos.layout === layoutRef);
});

