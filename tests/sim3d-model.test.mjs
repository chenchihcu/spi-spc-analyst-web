// 3D 錫膏模擬：畫出來的體積恆等於 面積 × 高度、推估的位置標明、沒有腳位的零件整顆一塊、體積對不上的焊墊標記、繪製次數固定。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { ODD_TOL, PEER_MIN, barSides, boardValues, buildSimModel, devOf, partView, pasteShape, simNotes, terrain } from "../src/app/sim3d.mts";
import { ROUND_FIX, SCALE_PCT, boardAngle, buildScene, buildTerrain, createViewer, frameBoard, mmPerPct } from "../src/render/sim3d-scene.mjs";

const vendorDir = new URL("../vendor/", import.meta.url);
const [file] = readdirSync(vendorDir).filter((f) => /^three-.*\.js$/.test(f));
const ctx = vm.createContext({ console });
vm.runInContext(readFileSync(new URL(file, vendorDir), "utf8"), ctx);
const THREE = ctx.THREE;
const COLORS = { board: "#dddddd", copper: "#cc9966", peak: "#555555", odd: "#6a4ce2", bad: "#b3261e", warn: "#8a5a00", select: "#ad4b29", edge: "#141413", aperture: "#2f6690" };
const THK = 80;

/** 每片板：40 個矩形、10 個圓形焊墊，加 2 顆只有零件中心的 IC（各 30 腳）；U2 的體積固定是 面積 × 高度 的 1.2 倍 */
function rowsOf(boards = 3) {
  const out = [];
  for (let b = 1; b <= boards; b++) {
    const put = (o, k) => {
      const height = 70 + ((k * 7 + b * 3) % 25), area = 85 + ((k * 5 + b) % 30), over = o.comp === "U2" ? 1.2 : 1;
      out.push({ board: "B" + b, group: o.comp[0], height, area, hpct: (height / THK) * 100, volume: over * area * (height / THK), componentX: o.cx, componentY: o.cy, ...o });
    };
    for (let i = 0; i < 40; i++) put({ comp: "C" + (i >> 1), pad: `C${i >> 1}.${(i % 2) + 1}`, x: (i % 10) * 3, y: Math.floor(i / 10) * 3 }, i);
    for (let i = 0; i < 10; i++) put({ comp: "J1", pad: "J1." + (i + 1), x: 35 + i, y: 0, round: true }, i + 40);
    for (const [c, cx, cy] of [["U1", 10, 25], ["U2", 30, 25]]) for (let i = 0; i < 30; i++) put({ comp: c, pad: `${c}.${i + 1}`, cx, cy }, i + (c === "U1" ? 60 : 100));
  }
  return out;
}
const deps = {
  thkOf: () => THK,
  geomOf: (r) => {
    if (r.x == null) return Number.isFinite(r.cx) ? "block" : null;
    const L = r.round ? 0.5 : 0.8, W = 0.5;
    return { x: r.x, y: r.y, rot: r.pad.endsWith(".2") ? 30 : 0, L, W: r.round ? L : W, round: Boolean(r.round), area: r.round ? (Math.PI * L * L) / 4 : L * W, padL: L, padW: W, padRound: Boolean(r.round), pos: r.round ? "measured" : "chip", size: "chip" };
  },
};
const noCodes = () => [];

/** 由場景的矩陣與幾何實際算體積（mm³，已除回放大倍率），不信任中間變數 */
function meshVolume(im, k) {
  const g = im.geometry.index ? im.geometry.toNonIndexed() : im.geometry, p = g.attributes.position, m = new THREE.Object3D().matrix.clone();
  im.getMatrixAt(k, m);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i).applyMatrix4(m); b.fromBufferAttribute(p, i + 1).applyMatrix4(m); c.fromBufferAttribute(p, i + 2).applyMatrix4(m);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}

test("畫出來的每個焊墊體積＝開孔面積 × 面積% × 高度，誤差在 0.1% 內（矩形、旋轉與圓形）", () => {
  const model = buildSimModel(rowsOf(), deps), sc = buildScene(THREE, model, COLORS);
  for (const [board, exag] of [["B1", 20], ["B3", 4]]) {
    const { vals } = boardValues(model, board, noCodes);
    sc.set({ vals, colors: vals.map(() => "#888888"), bad: vals.map(() => false) }, { exag });
    let n = 0;
    for (const im of sc.pickables) {
      if (im.name === "block") continue;
      for (let k = 0; k < im.count; k++) {
        const i = sc.itemOf({ object: im, instanceId: k }), it = model.items[i], r = vals[i].rows[0];
        const want = it.apArea * (r.area / 100) * (r.height / 1000), got = meshVolume(im, k) / exag; // 面朝外時帶號體積為正
        assert.ok(Math.abs(got / want - 1) < 1e-3, `${it.key} ${got} ≠ ${want}`);
        assert.ok(Math.abs(pasteShape(it, vals[i]).vol / want - 1) < 1e-12);
        n++;
      }
    }
    assert.equal(n, 50);
  }
  assert.ok(ROUND_FIX > 1 && ROUND_FIX < 1.01);
});

test("沒有腳位座標的零件整顆一塊：高度是各焊墊平均，並給最低與最高", () => {
  const rows = rowsOf(), model = buildSimModel(rows, deps);
  assert.deepEqual([model.count.pads, model.count.blocks, model.count.blockPads], [50, 2, 60]);
  const { vals } = boardValues(model, "B2", noCodes), i = model.items.findIndex((x) => x.kind === "block" && x.key === "U1");
  const h = rows.filter((r) => r.board === "B2" && r.comp === "U1").map((r) => r.height);
  assert.ok(Math.abs(vals[i].h - h.reduce((a, b) => a + b) / h.length) < 1e-9);
  assert.deepEqual([vals[i].hMin, vals[i].hMax], [Math.min(...h), Math.max(...h)]);
  assert.ok(simNotes(model, 0).some((t) => /2 顆零件（60 個焊墊）沒有腳位座標，整顆畫成一塊/.test(t)));
  assert.ok(simNotes(model, 0).some((t) => /40 個焊墊的位置和尺寸由零件中心與標準封裝推估/.test(t)));
});

test("體積和 面積 × 高度 對不上：只在整個檔案的體積都是算出來時標記；另外量測體積的檔案不標", () => {
  // U2 佔 30／110，未達 90% 相符：視為另外量測，不標
  const few = buildSimModel(rowsOf(), deps);
  assert.equal(few.derived, false); assert.equal(few.count.odd, 0);
  // 只剩 5 個對不上時才標，且標的是那 5 個
  const rows = rowsOf().filter((r) => r.comp !== "U2" || Number(r.pad.split(".")[1]) <= 5), m = buildSimModel(rows, deps);
  assert.equal(m.derived, true); assert.equal(m.count.odd, 5); assert.equal(m.count.oddComps, 1);
  const u2 = m.items.find((x) => x.key === "U2");
  assert.equal(u2.nOdd, 5); assert.ok(Math.abs(u2.odd - 1.2) < 1e-9 && u2.odd - 1 > ODD_TOL);
  assert.ok(m.items.every((x) => x.key === "U2" || x.odd === null));
});

test("缺高度或面積的位置不畫並計數；沒有任何座標的焊墊計入未畫出", () => {
  const rows = rowsOf(1); rows[0].height = null;
  rows.push({ board: "B1", group: "Z", comp: "Z1", pad: "Z1.1", height: 80, area: 100, volume: 100 });
  const m = buildSimModel(rows, deps), { vals, missing } = boardValues(m, "B1", noCodes);
  assert.equal(vals[0], null); assert.equal(missing, 1); assert.equal(m.count.noPos, 1);
  const n = simNotes(m, missing);
  assert.ok(n.includes("1 個位置缺高度或面積，未畫出") && n.includes("1 個焊墊沒有任何座標，未畫出"));
});

test("繪製次數固定：焊墊從 50 個增加到 5,000 個，場景的可繪物件數不變且不超過 20", () => {
  const count = (rows) => {
    const m = buildSimModel(rows, deps), sc = buildScene(THREE, m, COLORS), { vals } = boardValues(m, "B1", noCodes);
    sc.set({ vals, colors: vals.map(() => "#888888"), bad: vals.map(() => true) }, { aperture: true, outline: true });
    let n = 0; sc.root.traverse((o) => { if (o.isMesh || o.isLineSegments) n++; }); return n;
  };
  const big = [];
  for (let k = 0; k < 100; k++) for (const r of rowsOf(1)) if (r.x != null) big.push({ ...r, comp: r.comp + "_" + k, pad: r.pad + "_" + k, x: r.x + (k % 10) * 50, y: r.y + Math.floor(k / 10) * 40 }); else if (!k) big.push(r);
  const plain = (rs) => rs.filter((r) => r.comp !== "U2"); // 對不上的標記另外算，兩邊都不帶
  const a = count(plain(rowsOf(1))), b = count(plain(big));
  assert.equal(a, b); assert.ok(a <= 20, String(a));
});

test("換板只更新數值：同一份場景換板後高度跟著變，物件不重建", () => {
  const model = buildSimModel(rowsOf(), deps), sc = buildScene(THREE, model, COLORS), before = [...sc.root.children];
  const top = (board) => { const { vals } = boardValues(model, board, noCodes); sc.set({ vals, colors: vals.map(() => "#888888"), bad: vals.map(() => false) }, { exag: 10 }); const m = new THREE.Object3D().matrix.clone(); sc.pickables[0].getMatrixAt(0, m); return [m.elements[5], vals[0].h]; };
  for (const b of ["B1", "B2"]) { const [sy, h] = top(b); assert.ok(Math.abs(sy - h / 100) < 1e-5); }
  for (const o of before) assert.ok(sc.root.children.includes(o));
});

test("著色和板面位置圖同一算法：（值 − 目標）÷（0.6 × 規格半寬），夾在 −1 到 1", () => {
  const sp = { lsl: 70, tgt: 100, usl: 130 };
  assert.equal(devOf(100, sp, 100), 0); assert.ok(Math.abs(devOf(109, sp, 100) - 0.5) < 1e-12);
  assert.equal(devOf(60, sp, 100), -1); assert.equal(devOf(Number.NaN, sp, 100), 0);
});

test("全板視角：電腦寬度與手機寬度都看得到整塊板的四角，且板面填滿畫面", () => {
  for (const [aspect, size] of [[2.2, { w: 190, d: 120 }], [1.2, { w: 190, d: 120 }], [2.2, { w: 60, d: 60 }], [1.2, { w: 60, d: 200 }]]) {
    const cam = new THREE.PerspectiveCamera(34, aspect, 0.1, 5000), a = boardAngle(aspect), f = frameBoard(THREE, cam, size, a.theta, a.phi, 2.5), xs = [], ys = [];
    cam.position.set(f.tx + f.rad * Math.sin(a.phi) * Math.sin(a.theta), f.rad * Math.cos(a.phi), f.tz + f.rad * Math.sin(a.phi) * Math.cos(a.theta));
    cam.lookAt(f.tx, 0, f.tz); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
    for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0, 2.5]) { const p = new THREE.Vector3((x * size.w) / 2, y, (z * size.d) / 2).project(cam); xs.push(p.x); ys.push(p.y); }
    const span = [xs, ys].map((q) => [Math.min(...q), Math.max(...q)]);
    for (const [lo, hi] of span) { assert.ok(lo > -1 && hi < 1); assert.ok(Math.abs(lo + hi) < 0.05, "置中"); }
    assert.ok(Math.max(span[0][1], span[1][1]) > 0.9, "至少一個方向填滿");
  }
});

const avg = (a) => a.reduce((p, q) => p + q, 0) / a.length;
const target = (c, k) => (k === "height" ? c.thk : 100);

test("全板地形：柱子的值是零件在選取的板上全部焊墊的平均，差值和同封裝平均或規格目標比；同封裝不到 5 顆不比較", () => {
  const rows = rowsOf(4), m = buildSimModel(rows, deps), of = (c, f = () => true) => rows.filter((r) => r.comp === c && f(r));
  for (const boards of [["B1", "B2", "B3", "B4"], ["B2", "B3"], ["B4"]]) {
    const pick = (r) => boards.includes(r.board), T = terrain(m, boards, { metric: "volume", base: "peer", targetOf: target });
    m.comps.forEach((c, i) => {
      for (const k of ["volume", "height", "area"]) {
        const s = T.cols[i].stats[k], per = boards.map((b) => avg(of(c.comp, (r) => r.board === b).map((r) => r[k])));
        assert.ok(Math.abs(s.mean - avg(of(c.comp, pick).map((r) => r[k]))) < 1e-9);
        assert.ok(Math.abs(s.min - Math.min(...per)) < 1e-9 && Math.abs(s.max - Math.max(...per)) < 1e-9);
      }
      const peers = m.comps.filter((o) => o.group === c.group);
      if (peers.length < PEER_MIN) { assert.equal(T.cols[i].diff, null); assert.equal(T.cols[i].rel, null); return; }
      const p = avg(peers.map((o) => avg(of(o.comp, pick).map((r) => r.volume))));
      assert.ok(Math.abs(T.cols[i].diff - (T.cols[i].stats.volume.mean - p)) < 1e-9);
    });
    assert.equal(T.noPeer, 3, "J1、U1、U2 同封裝不到 5 顆");
    const H = terrain(m, boards, { metric: "height", base: "target", targetOf: target });
    H.cols.forEach((c) => { assert.ok(Math.abs(c.diff - (c.stats.height.mean - THK)) < 1e-9); assert.ok(Math.abs(c.rel - (c.diff / THK) * 100) < 1e-9); });
  }
});

test("地形場景：柱高和差值成正比、尺度不隨資料改變、板角比例柱等於 10%；點柱子回到同一顆零件", () => {
  const m = buildSimModel(rowsOf(4), deps), T = terrain(m, m.boards, { metric: "volume", base: "target", targetOf: target }), map = { comps: m.comps, sides: barSides(m.comps), box: m.box };
  const sc = buildTerrain(THREE, map, { ...COLORS, grid: "#cccccc" }), colors = T.cols.map(() => "#888888"), k = mmPerPct(m.box), bars = sc.pickables[0], M = new THREE.Object3D().matrix.clone();
  const top = sc.set({ ...T, colors }, { gain: 1 });
  T.cols.forEach((c, i) => { bars.getMatrixAt(i, M); assert.ok(Math.abs(M.elements[5] - Math.max(0.3, Math.abs(c.rel) * k)) < 1e-4); assert.equal(sc.itemOf({ object: bars, instanceId: i }), i); });
  assert.ok(Math.abs(top - Math.max(SCALE_PCT, ...T.cols.map((c) => Math.abs(c.rel))) * k) < 1e-9);
  const ys = sc.root.children.find((o) => o.name === "scale").geometry.attributes.position.array.filter((_, i) => i % 3 === 1);
  assert.ok(Math.abs(Math.max(...ys) - SCALE_PCT * k) < 1e-5);
  let n = 0; sc.root.traverse((o) => { if (o.isMesh || o.isLineSegments) n++; }); assert.ok(n <= 20);
  // 柱寬不壓到隔壁零件
  m.comps.forEach((a, i) => m.comps.forEach((b, j) => { if (i < j) assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= (map.sides[i] + map.sides[j]) / 2 - 1e-9); }));
});

test("多片板的平均：焊墊數值是各板平均，最低～最高涵蓋所有選取的板，並計算幾片超出規格", () => {
  const rows = rowsOf(4), m = buildSimModel(rows, deps), codes = (r) => (r.height > 85 ? ["HI"] : []), { vals } = boardValues(m, ["B1", "B2", "B4"], codes);
  m.items.forEach((it, i) => {
    const rs = rows.filter((r) => ["B1", "B2", "B4"].includes(r.board) && (it.kind === "pad" ? r.pad === it.key : r.comp === it.key)), h = rs.map((r) => r.height);
    assert.ok(Math.abs(vals[i].h - avg(h)) < 1e-9);
    assert.deepEqual([vals[i].hMin, vals[i].hMax, vals[i].nBoards], [Math.min(...h), Math.max(...h), 3]);
    assert.equal(vals[i].badBoards, new Set(rs.filter((r) => codes(r).length).map((r) => r.board)).size);
  });
});

test("零件特寫：每個焊墊的平均、最低、最高與發生的板，逐板走勢等於該板全部焊墊的平均", () => {
  const rows = rowsOf(4), m = buildSimModel(rows, deps), k = m.comps.findIndex((c) => c.comp === "U1"), P = partView(m, k, m.boards, "volume", (r) => (r.volume > 110 ? ["X"] : []));
  assert.equal(P.pads.length, 30);
  assert.deepEqual(P.pads.slice(0, 3).map((p) => p.pad), ["U1.1", "U1.2", "U1.3"], "依腳號排序");
  for (const p of P.pads) {
    const rs = rows.filter((r) => r.pad === p.pad), v = rs.map((r) => r.volume);
    assert.ok(Math.abs(p.mean - avg(v)) < 1e-9); assert.equal(p.min, Math.min(...v)); assert.equal(p.max, Math.max(...v));
    assert.equal(rs.find((r) => r.board === p.minBoard).volume, p.min); assert.equal(rs.find((r) => r.board === p.maxBoard).volume, p.max);
    assert.equal(p.badBoards, v.filter((x) => x > 110).length);
  }
  P.trend.forEach((t) => assert.ok(Math.abs(t.mean - avg(rows.filter((r) => r.comp === "U1" && r.board === t.board).map((r) => r.volume))) < 1e-9));
});

test("3D 檢視的失敗處理：建不出 WebGL 時丟出例外且不留空畫布；繪圖內容遺失時停畫並通知、恢復後重畫；關閉時釋放資源", async (t) => {
  let JSDOM;
  try { ({ JSDOM } = createRequire(import.meta.url)("jsdom")); } catch { return t.skip("未安裝 jsdom"); }
  const dom = new JSDOM('<div id="v"></div>', { pretendToBeVisual: true }), w = dom.window, el = w.document.getElementById("v");
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 400 } });
  const names = { window: w, document: w.document, requestAnimationFrame: w.requestAnimationFrame.bind(w), cancelAnimationFrame: w.cancelAnimationFrame.bind(w), ResizeObserver: class { observe() {} disconnect() { closed.push("resize"); } }, AbortController: w.AbortController };
  const old = Object.fromEntries(Object.keys(names).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])), closed = [];
  for (const [k, value] of Object.entries(names)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  t.after(() => { for (const [k, d] of Object.entries(old)) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; w.close(); });

  const withRenderer = (R) => Object.create(THREE, { WebGLRenderer: { value: R } });
  assert.throws(() => createViewer(withRenderer(class { constructor() { throw new Error("Error creating WebGL context."); } }), el, {}), /WebGL/);
  assert.equal(el.querySelector("canvas"), null, "建立失敗不留空畫布，由畫面顯示說明");

  let renders = 0;
  const seen = [], view = createViewer(withRenderer(class {
    info = { render: { calls: 1, triangles: 1 } };
    setPixelRatio() {} setSize() {} render() { renders++; } dispose() { closed.push("renderer"); }
  }), el, { onLost: () => seen.push("lost"), onRestored: () => seen.push("restored") });
  const frames = () => new Promise((r) => setTimeout(r, 60));
  view.setModel(buildSimModel(rowsOf(), deps), COLORS);
  view.view("board"); await frames();
  assert.ok(renders > 0, "正常時會畫");

  const lost = new w.Event("webglcontextlost", { cancelable: true });
  view.canvas.dispatchEvent(lost);
  assert.equal(lost.defaultPrevented, true, "要攔下預設行為，瀏覽器才會恢復");
  const n = renders;
  view.turn(0.2); await frames();
  assert.equal(renders, n, "遺失期間不再畫");
  view.canvas.dispatchEvent(new w.Event("webglcontextrestored")); await frames();
  assert.ok(renders > n, "恢復後自己重畫");
  assert.deepEqual(seen, ["lost", "restored"]);

  view.dispose();
  assert.deepEqual(closed.sort(), ["renderer", "resize"]);
  assert.equal(el.querySelector("canvas"), null, "關閉後移除畫布");
});

test("比較對象的名稱：群組來自封裝寫「同封裝」，由位號字首推得寫「同群組」，不把字首說成封裝", () => {
  const as = (basis) => buildSimModel(rowsOf(1).map((r) => ({ ...r, groupBasis: basis })), deps).peer;
  assert.equal(as("package"), "同封裝");
  assert.equal(as("prefix"), "同群組");
  assert.equal(as("other"), "同群組");
  const mixed = rowsOf(1).map((r) => ({ ...r, groupBasis: r.comp === "J1" ? "refdes" : "package" }));
  assert.equal(buildSimModel(mixed, deps).peer, "同封裝", "少數零件沒有封裝時自成一組、不比較，名稱不變");
});

test("對不上的比值每片板都相同才寫「每片板都一樣」；不同小板的同名零件各自畫圈", () => {
  const at = (rows, name) => { const m = buildSimModel(rows, deps); return m.comps.find((c) => c.comp === name); };
  // U2 只留 6 個對不上的焊墊：整個檔案九成以上符合 體積＝面積 × 高度，才會標記
  const few = (n) => rowsOf(n).map((r) => (r.comp === "U2" && Number(r.pad.slice(3)) > 6 ? { ...r, volume: r.volume / 1.2 } : r));
  assert.deepEqual([at(few(3), "U2").odd, at(few(3), "U2").steady], [true, true]);
  assert.equal(at(few(1), "U2").steady, false, "只有一片板，不能說每片都一樣");
  const drift = few(3).map((r) => (r.comp === "U2" && Number(r.pad.slice(3)) <= 6 && r.board === "B2" ? { ...r, volume: r.volume * 1.1 } : r));
  assert.deepEqual([at(drift, "U2").odd, at(drift, "U2").steady], [true, false]);

  const twin = rowsOf(1).flatMap((r) => [{ ...r, figure: 1 }, { ...r, figure: 2, x: r.x == null ? r.x : r.x + 100, cx: r.cx == null ? r.cx : r.cx + 100, componentX: r.componentX == null ? r.componentX : r.componentX + 100 }]);
  const m = buildSimModel(twin, deps), sc = buildScene(THREE, m, COLORS), { vals } = boardValues(m, "B1", noCodes);
  sc.set({ vals, colors: vals.map(() => "#888888"), bad: vals.map(() => true) }, {});
  const bad = sc.root.children.find((o) => o.name === "bad"), M = new THREE.Object3D().matrix.clone();
  assert.equal(bad.count, m.comps.length);
  for (let k = 0; k < bad.count; k++) { bad.getMatrixAt(k, M); assert.ok(M.elements[0] < 20, "圈不會跨到另一塊小板"); }
});
