/* 3D 錫膏模擬的場景（three.js）。輸入是 src/app/sim3d.mts 的模型與一片板的數值，這裡只負責畫：
   - 同類形狀一律用 InstancedMesh 合併，整個場景的繪製次數固定，不隨焊墊數增加；換板、換色只更新矩陣與顏色。
   - 錫膏是平頂直邊；圓形用正多邊形近似時把半徑放大到面積等於圓，畫出來的體積才等於 面積 × 高度。
   THREE 由呼叫端傳入，Node 測試可以不開 WebGL 直接檢查矩陣。 */
import { pasteShape } from "../app/sim3d.mts";
import { SIM3D_CAP, sampleIndices } from "../app/downsample.mts";

const ROUND_SEG = 24;
/** 正 n 邊形面積等於單位直徑圓時，外接圓半徑要放大的倍數 */
export const ROUND_FIX = Math.sqrt(Math.PI / ((ROUND_SEG / 2) * Math.sin((2 * Math.PI) / ROUND_SEG)));
const Y0 = 0.03; // 錫膏底面：銅箔上緣（示意厚度，mm）
const DEG = Math.PI / 180;

/** 深綠板會壓暗偏差色，板面用淡色；色碼照介面 token 顯示（three-entry 已關閉色彩換算） */
export const LOOK0 = { exag: 20, aperture: false, outline: false, bridge: true, near: false };

const add = (a, x, y, z) => { a.push(x, y, z); };
function boxLines(out, x, z, hx, hz, rot, yB, yT) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const P = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
  for (let i = 0; i < 4; i++) {
    const [p, q] = [P[i], P[(i + 1) % 4]];
    add(out, p[0], yB, p[1]); add(out, q[0], yB, q[1]);
    add(out, p[0], yT, p[1]); add(out, q[0], yT, q[1]);
    add(out, p[0], yB, p[1]); add(out, p[0], yT, p[1]);
  }
}
function ringLines(out, x, z, r, yB, yT, seg = 16) {
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 2 * Math.PI, b = ((i + 1) / seg) * 2 * Math.PI;
    for (const y of [yB, yT]) { add(out, x + r * Math.cos(a), y, z + r * Math.sin(a)); add(out, x + r * Math.cos(b), y, z + r * Math.sin(b)); }
    if (i % 4 === 0) { add(out, x + r * Math.cos(a), yB, z + r * Math.sin(a)); add(out, x + r * Math.cos(a), yT, z + r * Math.sin(a)); }
  }
}

/* ── 原點、X/Y 軸與比例尺（D3）────────────────────────────────────
   板角（模型最小 x、最小 y）放原點標記與 X/Y 箭頭，旋轉或截圖後仍判讀得出方向；
   比例尺是板面上的固定長度線段（scene 單位＝mm），標示 mm 與實際長度一致，隨縮放一起縮放。
   文字用線段字形平貼板面，不需字型/貼圖，Node 測試可直接檢查幾何。 */
const GLYPH = {
  X: [[[0, 0], [0.6, 1]], [[0, 1], [0.6, 0]]],
  Y: [[[0, 1], [0.3, 0.55]], [[0.6, 1], [0.3, 0.55]], [[0.3, 0.55], [0.3, 0]]],
  O: [[[0.15, 0], [0.45, 0]], [[0.45, 0], [0.6, 0.2]], [[0.6, 0.2], [0.6, 0.8]], [[0.6, 0.8], [0.45, 1]], [[0.45, 1], [0.15, 1]], [[0.15, 1], [0, 0.8]], [[0, 0.8], [0, 0.2]], [[0, 0.2], [0.15, 0]]],
  0: [[[0.15, 0], [0.45, 0]], [[0.45, 0], [0.6, 0.2]], [[0.6, 0.2], [0.6, 0.8]], [[0.6, 0.8], [0.45, 1]], [[0.45, 1], [0.15, 1]], [[0.15, 1], [0, 0.8]], [[0, 0.8], [0, 0.2]], [[0, 0.2], [0.15, 0]]],
  1: [[[0.15, 0.8], [0.35, 1]], [[0.35, 1], [0.35, 0]], [[0.1, 0], [0.6, 0]]],
  2: [[[0, 0.8], [0.15, 1]], [[0.15, 1], [0.45, 1]], [[0.45, 1], [0.6, 0.8]], [[0.6, 0.8], [0.6, 0.55]], [[0.6, 0.55], [0, 0]], [[0, 0], [0.6, 0]]],
  5: [[[0.6, 1], [0, 1]], [[0, 1], [0, 0.55]], [[0, 0.55], [0.45, 0.55]], [[0.45, 0.55], [0.6, 0.4]], [[0.6, 0.4], [0.6, 0.15]], [[0.6, 0.15], [0.45, 0]], [[0.45, 0], [0, 0]]],
  ".": [[[0.25, 0], [0.35, 0]]],
  m: [[[0, 0], [0, 0.6]], [[0, 0.6], [0.25, 0.6]], [[0.25, 0.6], [0.25, 0]], [[0.25, 0.6], [0.5, 0.6]], [[0.5, 0.6], [0.5, 0]]],
};
/** 比例尺長度：不超過板寬 1/3、上限 20mm，取最接近板寬 1/5 的整齊長度 */
export const scaleBarMm = (w) => [20, 10, 5, 2, 1, 0.5].filter((v) => v <= Math.max(0.5, w / 3)).sort((a, b) => Math.abs(a - w / 5) - Math.abs(b - w / 5))[0] || 0.5;
function addAxes(THREE, root, box, color) {
  const w = box.x1 - box.x0, d = box.y1 - box.y0, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const X = (x) => x - cx, Z = (y) => cy - y, Y = 0.06; // 模型 +y = scene -z
  const inset = Math.min(2, w * 0.04, d * 0.04) || 0.1;
  const ox = box.x0 + inset, oy = box.y0 + inset;
  const L = Math.min(18, Math.max(0.8, Math.min(w, d) * 0.25), Math.max(0.8, w - inset * 2), Math.max(0.8, d - inset * 2));
  const seg = (out, x1, y1, x2, y2) => { add(out, X(x1), Y, Z(y1)); add(out, X(x2), Y, Z(y2)); };
  const glyph = (out, text, gx, gy, size) => { let px = gx; for (const ch of text) { for (const [[a, b], [c, e]] of GLYPH[ch] || []) seg(out, px + a * size, gy + b * size, px + c * size, gy + e * size); px += 0.75 * size; } return px - gx; };
  const node = (name, pos, userData) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.9 }));
    ln.name = name; ln.renderOrder = 3; ln.frustumCulled = false; ln.userData = userData; root.add(ln);
    return ln;
  };
  // 原點：圈＋十字＋O 字形（模型座標 ox,oy，userData 揭露實際值，不假裝是 0,0）
  const org = [], r = Math.min(1.2, L * 0.16, inset / 1.6);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * Math.PI, b = ((i + 1) / 20) * 2 * Math.PI; seg(org, ox + r * Math.cos(a), oy + r * Math.sin(a), ox + r * Math.cos(b), oy + r * Math.sin(b)); }
  seg(org, ox - r * 1.5, oy, ox + r * 1.5, oy); seg(org, ox, oy - r * 1.5, ox, oy + r * 1.5);
  glyph(org, "O", ox + r * 1.8, oy + r * 1.8, Math.min(2.2, L * 0.22));
  node("origin", org, { x: ox, y: oy, inset });
  // X/Y 箭頭：箭身＋箭頭＋字形，方向與模型座標一致
  const ax = [], ah = Math.min(2.4, L * 0.28);
  seg(ax, ox, oy, ox + L, oy); seg(ax, ox + L, oy, ox + L - ah, oy + ah * 0.45); seg(ax, ox + L, oy, ox + L - ah, oy - ah * 0.45);
  seg(ax, ox, oy, ox, oy + L); seg(ax, ox, oy + L, ox + ah * 0.45, oy + L - ah); seg(ax, ox, oy + L, ox - ah * 0.45, oy + L - ah);
  const gs = Math.min(2.6, L * 0.26);
  glyph(ax, "X", Math.min(ox + L + gs * 0.3, box.x1 - gs), oy - gs * 0.5, gs);
  glyph(ax, "Y", ox - gs * 0.5, Math.min(oy + L + gs * 0.3, box.y1 - gs), gs);
  node("axes", ax, { origin: { x: ox, y: oy }, xDir: [1, 0], yDir: [0, 1], length: L });
  // 比例尺：右下角（模型 y 最小側）固定長度線段＋端點刻度＋「Nmm」字形
  const mm = scaleBarMm(w), bx1 = box.x1 - inset, bx0 = bx1 - mm, by = oy, tick = Math.min(1.4, L * 0.18);
  const bar = [];
  seg(bar, bx0, by, bx1, by); seg(bar, bx0, by - tick / 2, bx0, by + tick / 2); seg(bar, bx1, by - tick / 2, bx1, by + tick / 2); seg(bar, (bx0 + bx1) / 2, by - tick / 3, (bx0 + bx1) / 2, by + tick / 3);
  const label = `${mm}mm`, ls = Math.min(2.2, Math.max(0.7, mm * 0.22));
  glyph(bar, label, Math.max(box.x0 + inset, bx1 - label.length * 0.75 * ls), by + tick * 0.8, ls);
  node("scaleBar", bar, { mm, length: mm });
}

/** 建立場景物件。回傳 { root, set(frame, look), select(i), itemOf(hit), pickables, stats() } */
export function buildScene(THREE, model, colors) {
  const { items, box } = model, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
  const root = new THREE.Group(), dummy = new THREE.Object3D(), col = new THREE.Color();
  const X = (x) => x - cx, Z = (y) => cy - y;
  const flat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0, ...o });
  const put = (im, i, x, y, z, sx, sy, sz, rot = 0) => { dummy.position.set(x, y, z); dummy.rotation.set(0, rot, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); };
  const hide = (im, i) => put(im, i, 0, -1e3, 0, 0, 0, 0);
  const inst = (name, geo, mat, n) => {
    if (!n) return null;
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.name = name; im.frustumCulled = false; root.add(im);
    return im;
  };
  const unitRound = () => new THREE.CylinderGeometry(0.5 * ROUND_FIX, 0.5 * ROUND_FIX, 1, ROUND_SEG);
  const unitBox = () => new THREE.BoxGeometry(1, 1, 1);

  const board = new THREE.Mesh(new THREE.BoxGeometry(Math.max(box.x1 - box.x0, 1), 1.2, Math.max(box.y1 - box.y0, 1)), flat(colors.board));
  board.position.y = -0.6; board.name = "board"; root.add(board);
  addAxes(THREE, root, box, colors.edge);

  // D11：實例上限等距降採樣（揭露在 simNotes：原始/顯示數量）；模型與判定不變，不良零件紅圈仍全畫
  const shownIdx = sampleIndices(items.length, SIM3D_CAP), shownSet = new Set(shownIdx);
  const rect = [], round = [], blocks = [];
  items.forEach((it, i) => { if (shownSet.has(i)) (it.kind === "block" ? blocks : it.round ? round : rect).push(i); });
  const cuR = items.flatMap((it, i) => (shownSet.has(i) && it.kind === "pad" && !it.padRound ? [i] : [])), cuC = items.flatMap((it, i) => (shownSet.has(i) && it.kind === "pad" && it.padRound ? [i] : []));
  // 銅箔焊墊：位置不隨板改變，只放一次
  const cuMat = flat(colors.copper);
  for (const [name, list, geo] of [["cuRect", cuR, unitBox()], ["cuRound", cuC, unitRound()]]) {
    const im = inst(name, geo, cuMat, list.length);
    if (im) { list.forEach((i, k) => { const p = items[i]; put(im, k, X(p.x), Y0 / 2, Z(p.y), p.padL, Y0, p.padRound ? p.padL : p.padW, p.rot * DEG); }); im.instanceMatrix.needsUpdate = true; }
  }
  const paste = [
    { im: inst("pasteRect", unitBox(), flat(0xffffff), rect.length), list: rect },
    { im: inst("pasteRound", unitRound(), flat(0xffffff), round.length), list: round },
    { im: inst("block", unitBox(), flat(0xffffff), blocks.length), list: blocks },
  ].filter((g) => g.im);
  // 拉尖：高度是量到的，位置沒有資料，畫成平頂上方的半透明罩
  const peakList = model.has.peak ? [...rect, ...round] : [];
  const peak = inst("peak", unitBox(), flat(colors.peak, { transparent: true, opacity: 0.35, depthWrite: false }), peakList.length);

  const lines = {};
  const setLines = (name, pos, color, opacity = 1, through = false) => {
    let ln = lines[name];
    if (!pos.length) { if (ln) ln.visible = false; return; }
    if (!ln) { ln = lines[name] = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color, transparent: opacity < 1 || through, opacity, depthTest: !through })); ln.name = name; if (through) ln.renderOrder = 2; ln.frustumCulled = false; root.add(ln); }
    ln.geometry.dispose(); ln.geometry = new THREE.BufferGeometry();
    ln.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    ln.visible = true;
  };

  // 零件範圍：不良圈、對不上的方框、零件外框用
  const compList = model.comps.map((m) => ({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, items: m.items, odd: m.odd, pads: 0 }));
  items.forEach((it, i) => {
    const c = compList[model.compOf[i]];
    const hx = it.kind === "pad" ? Math.max(it.padL, it.L) / 2 : it.side / 2, hy = it.kind === "pad" ? Math.max(it.padW, it.W) / 2 : it.side / 2;
    c.x0 = Math.min(c.x0, it.x - hx); c.x1 = Math.max(c.x1, it.x + hx); c.y0 = Math.min(c.y0, it.y - hy); c.y1 = Math.max(c.y1, it.y + hy);
    if (it.kind === "pad") c.pads++;
  });
  const reach = (c) => Math.max(c.x1 - c.x0, c.y1 - c.y0) / 2;
  const oddList = compList.filter((c) => c.odd);
  // 四段的環轉 45 度就是方框
  const frameGeo = new THREE.RingGeometry(0.88 * Math.SQRT2, Math.SQRT2, 4, 1, Math.PI / 4); frameGeo.rotateX(-Math.PI / 2);
  const oddIm = inst("odd", frameGeo, new THREE.MeshBasicMaterial({ color: colors.odd, side: THREE.DoubleSide }), oddList.length);
  if (oddIm) { oddList.forEach((c, k) => { const r = reach(c) + 0.55; put(oddIm, k, X((c.x0 + c.x1) / 2), 0.012, Z((c.y0 + c.y1) / 2), r, 1, r); }); oddIm.instanceMatrix.needsUpdate = true; }
  const ringGeo = new THREE.RingGeometry(0.86, 1, 40); ringGeo.rotateX(-Math.PI / 2);
  const badIm = inst("bad", ringGeo, new THREE.MeshBasicMaterial({ color: colors.bad, side: THREE.DoubleSide }), compList.length);
  const brgIm = model.has.bridge ? inst("bridge", ringGeo.clone(), new THREE.MeshBasicMaterial({ color: colors.warn, side: THREE.DoubleSide }), rect.length + round.length) : null;
  const selIm = inst("select", ringGeo.clone(), new THREE.MeshBasicMaterial({ color: colors.select, side: THREE.DoubleSide }), 1);
  hide(selIm, 0);

  let cur = null, look = LOOK0;
  /** frame：{ vals, colors: 每個項目的色碼, bad: 有沒有超出規格 } */
  function set(frame, lk) {
    cur = frame; look = { ...LOOK0, ...lk };
    const ex = look.exag / 1000;
    for (const { im, list } of paste) {
      list.forEach((i, k) => {
        const it = items[i], v = frame.vals[i];
        if (!v) { hide(im, k); return; }
        if (it.kind === "block") { const h = Math.max(v.h, 0) * ex; put(im, k, X(it.x), h / 2, Z(it.y), it.side, h, it.side); }
        else { const s = pasteShape(it, v), h = s.h * ex; put(im, k, X(it.x) + v.dx / 1000, Y0 + h / 2, Z(it.y) - v.dy / 1000, s.w, h, s.d, it.rot * DEG); }
        im.setColorAt(k, col.set(frame.colors[i]));
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.boundingSphere = null;
    }
    if (peak) {
      peakList.forEach((i, k) => {
        const it = items[i], v = frame.vals[i];
        if (!v || !v.peak) { hide(peak, k); return; }
        const s = pasteShape(it, v), h = v.peak * ex;
        put(peak, k, X(it.x) + v.dx / 1000, Y0 + s.h * ex + h / 2, Z(it.y) - v.dy / 1000, s.w, h, s.d, it.rot * DEG);
      });
      peak.instanceMatrix.needsUpdate = true;
    }
    const bl = [], ap = [], ol = [], rg = [];
    let top = 0;
    for (const v of frame.vals) if (v) top = Math.max(top, v.h * ex);
    // 多片板的平均：靠近看時，直線是這個焊墊在選取的板上的最低到最高
    if (look.near) for (const i of [...rect, ...round]) {
      const p = items[i], v = frame.vals[i];
      if (!v || v.nBoards < 2) continue;
      const x = X(p.x) + v.dx / 1000, z = Z(p.y) - v.dy / 1000, t = Math.min(p.L, p.W) * 0.18;
      add(rg, x, Y0 + v.hMin * ex, z); add(rg, x, Y0 + v.hMax * ex, z);
      for (const q of [v.hMin, v.hMax]) { add(rg, x - t, Y0 + q * ex, z); add(rg, x + t, Y0 + q * ex, z); }
    }
    setLines("range", rg, colors.edge, 1, true);
    for (const i of blocks) {
      const it = items[i], v = frame.vals[i];
      if (!v) continue;
      const h = v.h * ex;
      boxLines(bl, X(it.x), Z(it.y), it.side / 2, it.side / 2, 0, 0.01, h);
      // 中央直線：這顆零件各焊墊的最低到最高
      add(bl, X(it.x), v.hMin * ex, Z(it.y)); add(bl, X(it.x), v.hMax * ex, Z(it.y));
    }
    if (look.aperture) for (const i of [...rect, ...round]) {
      const p = items[i], t = p.thk * ex;
      if (p.round) ringLines(ap, X(p.x), Z(p.y), p.L / 2, Y0, Y0 + t); else boxLines(ap, X(p.x), Z(p.y), p.L / 2, p.W / 2, p.rot * DEG, Y0, Y0 + t);
    }
    if (look.outline) for (const c of compList) if (c.pads > 0) boxLines(ol, X((c.x0 + c.x1) / 2), Z((c.y0 + c.y1) / 2), (c.x1 - c.x0) / 2, (c.y1 - c.y0) / 2, 0, 0.02, 0.02);
    setLines("blockEdge", bl, colors.edge); setLines("aperture", ap, colors.aperture, 1, true); setLines("outline", ol, colors.edge, 0.6);
    if (oddIm) oddIm.visible = !look.near;
    let n = 0;
    // 靠近看時顏色已經分得出來，圈會互相蓋住，只在全板時畫
    if (!look.near) for (const c of compList) if (c.items.some((i) => frame.bad[i])) { const r = Math.max(reach(c) + 0.9, 1.6); put(badIm, n++, X((c.x0 + c.x1) / 2), 0.02, Z((c.y0 + c.y1) / 2), r, 1, r); }
    if (badIm) { badIm.count = n; badIm.visible = n > 0; badIm.instanceMatrix.needsUpdate = true; }
    if (brgIm) {
      let m = 0;
      if (look.bridge) for (const i of [...rect, ...round]) if (frame.bridge && frame.bridge[i]) { const p = items[i], r = Math.max(p.L, p.W) / 2 + 0.2; put(brgIm, m++, X(p.x), 0.04, Z(p.y), r, 1, r); }
      brgIm.count = m; brgIm.instanceMatrix.needsUpdate = true;
    }
    select(picked);
    return top;
  }
  let picked = null;
  /** 選取一個或一組項目（一顆零件的焊墊）。靠近看沿錫膏外緣畫框；全板時在旁邊畫圈才找得到 */
  function select(list) {
    picked = list;
    const ids = (list == null ? [] : Array.isArray(list) ? list : [list]).filter((i) => items[i] && cur && cur.vals[i]), sl = [];
    if (look.near) for (const i of ids) {
      const it = items[i], v = cur.vals[i], s = it.kind === "pad" ? pasteShape(it, v) : { w: it.side, d: it.side }, h = v.h * look.exag / 1000;
      for (const o of ids.length > 1 ? [0.03] : [0.03, 0.05, 0.07]) boxLines(sl, X(it.x) + (it.kind === "pad" ? v.dx / 1000 : 0), Z(it.y) - (it.kind === "pad" ? v.dy / 1000 : 0), s.w / 2 + o, s.d / 2 + o, it.kind === "pad" ? it.rot * DEG : 0, 0.02, Y0 + h + o);
    }
    setLines("pick", sl, colors.edge);
    if (!ids.length || look.near) hide(selIm, 0);
    else {
      const p = ids.map((i) => items[i]), xs = p.map((q) => q.x), ys = p.map((q) => q.y), half = Math.max(...p.map((q) => (q.kind === "pad" ? Math.hypot(q.L, q.W) / 2 : q.side * 0.72)));
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), r = Math.hypot(x1 - x0, y1 - y0) / 2 + half + 0.4;
      put(selIm, 0, X((x0 + x1) / 2), 0.05, Z((y0 + y1) / 2), r, 1, r);
    }
    selIm.instanceMatrix.needsUpdate = true;
  }
  const itemOf = (hit) => { const g = paste.find((p) => p.im === hit.object); return g && hit.instanceId != null ? g.list[hit.instanceId] : null; };
  /** 板面座標（場景）最近的項目 */
  function nearest(x, z, max) {
    let best = null, d = max;
    items.forEach((it, i) => {
      if (!cur || !cur.vals[i]) return;
      const r = it.kind === "pad" ? Math.max(it.L, it.W) / 2 : it.side / 2, q = Math.hypot(X(it.x) - x, Z(it.y) - z) - r;
      if (q < d) { d = q; best = i; }
    });
    return best;
  }
  function dispose() { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (typeof o.dispose === "function") o.dispose(); }); }
  return { root, set, select, itemOf, nearest, pickables: paste.map((p) => p.im), sample: { total: items.length, shown: shownIdx.length }, posOf: (i) => ({ x: X(items[i].x), z: Z(items[i].y) }), halfOf: (i) => (items[i].kind === "pad" ? Math.max(items[i].L, items[i].W) : items[i].side) / 2, size: { w: box.x1 - box.x0, d: box.y1 - box.y0 }, dispose };
}

/** 全板地形：一顆零件一根柱子，柱高是和比較基準的差。柱高尺度依板面大小固定，換板、換項目不會跟著變。
    T：{ comps, cols: [{ rel }], sides, box }；frame：{ cols, colors } */
export const mmPerPct = (box) => 0.0075 * Math.min(box.x1 - box.x0, box.y1 - box.y0);
/** 板角比例柱代表的差距（目標的百分之幾） */
export const SCALE_PCT = 10;
export function buildTerrain(THREE, T, colors) {
  const { comps, sides, box } = T, cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, w = box.x1 - box.x0, d = box.y1 - box.y0;
  const root = new THREE.Group(), dummy = new THREE.Object3D(), col = new THREE.Color(), X = (x) => x - cx, Z = (y) => cy - y, KZ = mmPerPct(box);
  const flat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 });
  const put = (im, i, x, y, z, sx, sy, sz) => { dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); };
  const board = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 1), 1.2, Math.max(d, 1)), flat(colors.board));
  board.position.y = -0.6; board.name = "board"; root.add(board);
  addAxes(THREE, root, box, colors.edge);
  // D11：地形柱實例上限等距降採樣（揭露在 simTerrain notes：原始/顯示數量）
  const shownIdx = sampleIndices(comps.length, SIM3D_CAP), shownSet = new Set(shownIdx);
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), flat(0xffffff), Math.max(1, shownIdx.length));
  bars.name = "bars"; bars.frustumCulled = false; root.add(bars);
  const oddList = comps.flatMap((c, i) => (shownSet.has(i) && c.odd ? [i] : [])), frameGeo = new THREE.RingGeometry(0.88 * Math.SQRT2, Math.SQRT2, 4, 1, Math.PI / 4); frameGeo.rotateX(-Math.PI / 2);
  const odd = oddList.length ? new THREE.InstancedMesh(frameGeo, new THREE.MeshBasicMaterial({ color: colors.odd, side: THREE.DoubleSide }), oddList.length) : null;
  if (odd) { odd.name = "odd"; odd.frustumCulled = false; oddList.forEach((i, k) => { const r = sides[i] / 2 + 0.45; put(odd, k, X(comps[i].x), 0.03, Z(comps[i].y), r, 1, r); }); odd.instanceMatrix.needsUpdate = true; root.add(odd); }
  const lines = (name, pos, color, through = false) => {
    const old = root.children.find((o) => o.name === name);
    if (old) { root.remove(old); old.geometry.dispose(); old.material.dispose(); }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const ln = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: through, depthTest: !through })); ln.name = name; ln.frustumCulled = false; if (through) ln.renderOrder = 2; root.add(ln);
  };
  // 每 20 mm 一格
  const grid = [];
  for (let x = 20; x < w; x += 20) { add(grid, x - w / 2, 0.01, -d / 2); add(grid, x - w / 2, 0.01, d / 2); }
  for (let z = 20; z < d; z += 20) { add(grid, -w / 2, 0.01, d / 2 - z); add(grid, w / 2, 0.01, d / 2 - z); }
  lines("grid", grid, colors.grid);
  let cur = null, look = { gain: 1 }, picked = null;
  const high = (i) => { const q = cur.cols[i]; return q.rel == null ? 0.3 : Math.max(0.3, Math.abs(q.rel) * KZ * look.gain); };
  function set(frame, lk) {
    cur = frame; look = { gain: 1, ...lk };
    let top = SCALE_PCT * KZ * look.gain;
    comps.forEach((c, i) => { if (frame.cols[i].stats[frame.metric]) top = Math.max(top, high(i)); });
    shownIdx.forEach((i, k) => {
      const c = comps[i], has = Boolean(frame.cols[i].stats[frame.metric]), h = has ? high(i) : 0;
      put(bars, k, X(c.x), has ? h / 2 : -1e3, Z(c.y), has ? sides[i] : 0, h, has ? sides[i] : 0);
      bars.setColorAt(k, col.set(frame.colors[i]));
    });
    bars.instanceMatrix.needsUpdate = true; if (bars.instanceColor) bars.instanceColor.needsUpdate = true; bars.boundingSphere = null;
    const sc = [], s = 1.6; boxLines(sc, -w / 2 + s, d / 2 - s, s / 2, s / 2, 0, 0, SCALE_PCT * KZ * look.gain); lines("scale", sc, colors.edge);
    select(picked);
    return top;
  }
  function select(i) {
    picked = i;
    const p = [];
    if (i != null && comps[i] && cur) { const c = comps[i], h = high(i); for (const o of [0.12, 0.24, 0.36]) boxLines(p, X(c.x), Z(c.y), sides[i] / 2 + o, sides[i] / 2 + o, 0, 0.02, h + o); ringLines(p, X(c.x), Z(c.y), sides[i] / 2 + 2.4, 0.03, 0.03, 40); }
    lines("pick", p, colors.edge, true);
  }
  const itemOf = (hit) => { const i = hit.object === bars && hit.instanceId != null ? shownIdx[hit.instanceId] : undefined; return i != null && cur && cur.cols[i].stats[cur.metric] ? i : null; };
  function nearest(x, z, max) {
    let best = null, m = max;
    comps.forEach((c, i) => { if (!cur || !cur.cols[i].stats[cur.metric]) return; const q = Math.hypot(X(c.x) - x, Z(c.y) - z) - sides[i] / 2; if (q < m) { m = q; best = i; } });
    return best;
  }
  function dispose() { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); if (typeof o.dispose === "function") o.dispose(); }); }
  return { root, set, select, itemOf, nearest, pickables: [bars], sample: { total: comps.length, shown: shownIdx.length }, posOf: (i) => ({ x: X(comps[i].x), z: Z(comps[i].y) }), halfOf: (i) => sides[i] / 2, size: { w, d }, dispose };
}

/* ── 檢視器：畫布、鏡頭與操作 ───────────────────────────────── */

/** 全板視角：寬畫面放低角度，板子才填得滿；接近方形的畫面（手機）改從較高處看 */
export const boardAngle = (aspect) => (aspect > 1.5 ? { theta: -0.28, phi: 0.92 } : { theta: -0.2, phi: 0.66 });
const LIGHT_K = Math.PI; // three.js r155 起光源用物理單位（見 tools/three-entry.mjs）
const FOV = 34;

function newRenderer(THREE, canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  r.outputColorSpace = THREE.LinearSRGBColorSpace;
  return r;
}
function lights(THREE, scene) {
  // 兩盞燈在朝上的面剛好合計 1，柱頂顯示的就是圖例的顏色
  scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a92, 0.6 * LIGHT_K));
  const d = new THREE.DirectionalLight(0xffffff, 0.5 * LIGHT_K);
  d.position.set(-35, 80, 50); scene.add(d);
}
/** 板面四角（含最高的柱子）剛好都在畫面內的距離與中心：透視會讓近的一側較大，所以中心也要跟著移 */
export function frameBoard(THREE, cam, size, theta, phi, top) {
  const pts = [], v = new THREE.Vector3(), M = 0.94;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [0, top]) pts.push(new THREE.Vector3((sx * size.w) / 2, y, (sz * size.d) / 2));
  const out = { rad: 0, tx: 0, tz: 0 };
  const look = (r) => {
    aim(cam, theta, phi, r, out.tx, out.tz);
    cam.near = r / 100; cam.far = r * 10; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, ok: true };
    for (const p of pts) { v.copy(p).project(cam); b.ok = b.ok && v.z > -1 && v.z < 1; b.x0 = Math.min(b.x0, v.x); b.x1 = Math.max(b.x1, v.x); b.y0 = Math.min(b.y0, v.y); b.y1 = Math.max(b.y1, v.y); }
    return b;
  };
  for (let pass = 0; pass < 6; pass++) {
    let lo = 1, hi = 8 * Math.max(size.w, size.d, 20);
    for (let k = 0; k < 22; k++) { const r = (lo + hi) / 2, b = look(r); if (b.ok && Math.max(-b.x0, b.x1) < M && Math.max(-b.y0, b.y1) < M) hi = r; else lo = r; }
    out.rad = hi;
    const b = look(hi), half = hi * Math.tan((FOV * DEG) / 2), ex = ((b.x0 + b.x1) / 2) * half * cam.aspect, ey = (((b.y0 + b.y1) / 2) * half) / Math.max(0.3, Math.cos(phi));
    if (pass === 5 || Math.hypot(ex, ey) < hi * 1e-3) break;
    const c = Math.cos(theta), n = Math.sin(theta);
    out.tx += ex * c - ey * n; out.tz += -ex * n - ey * c;
  }
  return out;
}
function aim(cam, theta, phi, rad, tx, tz) {
  cam.position.set(tx + rad * Math.sin(phi) * Math.sin(theta), rad * Math.cos(phi), tz + rad * Math.sin(phi) * Math.cos(theta));
  cam.lookAt(tx, 0, tz);
}

/** 在 el 裡建立互動檢視。沒有 WebGL 時丟出例外，由呼叫端顯示說明 */
export function createViewer(THREE, el, { onPick, onView, onLost, onRestored }) {
  const canvas = document.createElement("canvas");
  const renderer = newRenderer(THREE, canvas);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  el.prepend(canvas);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 5000);
  lights(THREE, scene);
  let obj = null, raf = 0, lost = false, fit = 100, home = { rad: 100, tx: 0, tz: 0 }, kind = "board", top = 2, touched = false;
  const st = { ...boardAngle(2), rad: 100, tx: 0, tz: 0 };
  const stats = { calls: 0, triangles: 0 };

  const paint = () => {
    aim(cam, st.theta, st.phi, st.rad, st.tx, st.tz);
    cam.near = Math.max(0.05, st.rad / 100); cam.far = st.rad * 10 + 500; cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    stats.calls = renderer.info.render.calls; stats.triangles = renderer.info.render.triangles;
    canvas.dataset.calls = String(stats.calls); canvas.dataset.triangles = String(stats.triangles);
  };
  const draw = () => { if (raf || lost) return; raf = requestAnimationFrame(() => { raf = 0; if (!lost) paint(); }); };
  const zoomed = () => st.rad < fit * 0.9;
  const tell = () => { el.classList.toggle("zoomed", zoomed()); if (onView) onView({ zoom: fit / st.rad, zoomed: zoomed() }); draw(); };
  const angle = (k) => (k === "top" ? { theta: 0, phi: 0.02 } : boardAngle(cam.aspect));
  const refit = () => { if (!obj) return; const a = angle(kind); home = { ...frameBoard(THREE, cam, obj.size, a.theta, a.phi, top), for: obj }; fit = home.rad; };
  /** 尺寸改變：還在全板就重新對準，靠近看時維持放大倍率 */
  const size = () => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; const k = st.rad / fit, near = zoomed(); renderer.setSize(w, h); cam.aspect = w / h; refit(); if (near || touched) { st.rad = fit * k; tell(); } else api.view(kind); };
  const clampView = () => {
    st.phi = Math.min(1.45, Math.max(0.02, st.phi));
    st.rad = Math.min(fit * 1.6, Math.max(Math.min(4, fit), st.rad));
    if (obj) { st.tx = Math.max(-obj.size.w / 2, Math.min(obj.size.w / 2, st.tx)); st.tz = Math.max(-obj.size.d / 2, Math.min(obj.size.d / 2, st.tz)); }
  };
  const api = {
    canvas, stats,
    /** 換資料或換檢視方式：重建場景並回到全板。kind：pads＝焊墊錫膏、terrain＝全板地形 */
    setModel(model, colors, mode = "pads") {
      if (obj) { scene.remove(obj.root); obj.dispose(); }
      obj = (mode === "terrain" ? buildTerrain : buildScene)(THREE, model, colors); scene.add(obj.root);
      touched = false; kind = "board";
    },
    /** 更新數值。還在全板而且沒轉過視角時，柱高變了就重新對準，柱子才不會超出畫面 */
    setFrame(frame, look) {
      if (!obj) return;
      const t = obj.set(frame, look);
      if (!touched && (Math.abs(t - top) > 0.05 * top || home.for !== obj)) { top = t; api.view(kind); } else { top = t; draw(); }
    },
    select(i) { if (obj) { obj.select(i); draw(); } },
    /** 靠近看一個項目，或一次把一組項目（一顆零件的焊墊）放進畫面 */
    focus(list) {
      if (!obj) return;
      const p = (Array.isArray(list) ? list : [list]).map((i) => obj.posOf(i));
      if (!p.length) return;
      const xs = p.map((q) => q.x), zs = p.map((q) => q.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), r = Math.max(...(Array.isArray(list) ? list : [list]).map((i) => obj.halfOf(i)));
      touched = true; st.tx = (x0 + x1) / 2; st.tz = (z0 + z1) / 2; st.phi = 0.85;
      st.rad = Math.min(fit, Math.max(6, 3 * (Math.hypot(x1 - x0, z1 - z0) + 2 * r) / Math.min(1.6, cam.aspect))); clampView(); tell();
    },
    view(k) { kind = k; refit(); Object.assign(st, angle(k), { rad: home.rad, tx: home.tx, tz: home.tz }); touched = false; tell(); },
    turn(a) { touched = true; st.theta += a; draw(); },
    tilt(a) { touched = true; st.phi += a; clampView(); draw(); },
    zoom(f) { touched = true; st.rad /= f; clampView(); tell(); },
    draw, size,
    /** 立刻畫一次並讀回中央像素；回傳可給 diag3D 判斷的數字 */
    check() {
      paint();
      let alpha = -1, gone = false;
      try {
        const gl = renderer.getContext(); gone = gl.isContextLost();
        if (!gone && canvas.width && canvas.height) { const px = new Uint8Array(8 * 8 * 4); gl.readPixels((canvas.width >> 1) - 4, (canvas.height >> 1) - 4, 8, 8, gl.RGBA, gl.UNSIGNED_BYTE, px); alpha = 0; for (let i = 3; i < px.length; i += 4) alpha = Math.max(alpha, px[i]); }
      } catch { alpha = -1; }
      return { connected: canvas.isConnected, w: canvas.width, h: canvas.height, lost: gone, nan: 0, calls: stats.calls, alpha };
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect(); ac.abort(); lost = true;
      if (obj) obj.dispose();
      renderer.dispose(); canvas.remove();
    },
  };

  const ac = new AbortController(), on = (t, f, o = {}) => el.addEventListener(t, f, { signal: ac.signal, ...o });
  const pts = new Map();
  let drag = null, pinch = 0;
  const pinchDist = () => { const [a, b] = [...pts.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  on("pointerdown", (e) => {
    if (e.target !== canvas) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // D8：第二指落下就建立捏合基準並標記已移動，第一次 move 即依比例縮放、不當點選
    if (pts.size >= 2) { pinch = pinchDist(); if (drag) drag.moved = true; }
    else drag = { x: e.clientX, y: e.clientY, moved: false, pan: e.button === 2 || e.shiftKey };
    if (e.pointerType !== "touch") try { canvas.setPointerCapture(e.pointerId); } catch { /* 指標已放開 */ }
  });
  on("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !drag) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size >= 2) {
      const d = pinchDist();
      if (pinch && d) api.zoom(d / pinch);
      pinch = d; drag.moved = true; return;
    }
    let dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      const dist = Math.hypot(dx, dy);
      if (dist <= 4) return;
      // D8：跨過 4px 門檻只套用超出部分，整段位移一次套用會跳動
      const k = (dist - 4) / dist; dx *= k; dy *= k;
    }
    drag.moved = true; touched = true; drag.x = e.clientX; drag.y = e.clientY;
    if (drag.pan) {
      const k = (2 * st.rad * Math.tan((FOV * DEG) / 2)) / Math.max(1, el.clientHeight), c = Math.cos(st.theta), s = Math.sin(st.theta);
      st.tx -= (dx * c + dy * s) * k; st.tz -= (dy * c - dx * s) * k;
    } else { st.theta -= dx * 0.008; st.phi -= dy * 0.008; }
    clampView(); tell();
  });
  const end = (e) => {
    const was = pts.delete(e.pointerId);
    if (was && drag && !drag.moved && e.type === "pointerup" && onPick) onPick(pickAt(e.clientX, e.clientY));
    // D8：放開一指後以剩餘手指目前位置重設錨點（moved 維持 true 不誤觸點選），
    // 不得沿用另一指的舊錨點造成跳轉；仍有兩指時重建捏合基準
    if (!pts.size) { drag = null; pinch = 0; }
    else if (pts.size === 1) { const [p] = [...pts.values()]; drag = { x: p.x, y: p.y, moved: true, pan: drag ? drag.pan : false }; pinch = 0; }
    else { pinch = pinchDist(); if (drag) drag.moved = true; }
  };
  on("pointerup", end); on("pointercancel", end); on("contextmenu", (e) => { if (e.target === canvas) e.preventDefault(); });
  // 和 2D 位置圖相同：一般滾輪仍捲動頁面，⌘／Ctrl 加滾輪才縮放
  on("wheel", (e) => { if (!(e.ctrlKey || e.metaKey)) return; e.preventDefault(); api.zoom(Math.exp(-e.deltaY * 0.01)); }, { passive: false });
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lost = true; if (raf) { cancelAnimationFrame(raf); raf = 0; } if (onLost) onLost(); }, { signal: ac.signal });
  canvas.addEventListener("webglcontextrestored", () => { lost = false; if (onRestored) onRestored(); draw(); }, { signal: ac.signal });
  const ro = new ResizeObserver(size); ro.observe(el);

  function pickAt(px, py) {
    if (!obj) return null;
    const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2), cam);
    const hit = ray.intersectObjects(obj.pickables, false).find((h) => obj.itemOf(h) != null);
    if (hit) return obj.itemOf(hit);
    // 全板時焊墊只有幾個像素：沒點到就找板面上最近的，範圍約 14 px
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y >= 0) return null;
    const t = -o.y / d.y, k = (2 * st.rad * Math.tan((FOV * DEG) / 2)) / Math.max(1, r.height);
    return obj.nearest(o.x + d.x * t, o.z + d.z * t, 14 * k);
  }
  size();
  return api;
}

/** 匯出用：不經過畫面，直接畫一張固定大小的圖。回傳 canvas */
export function renderStill(THREE, model, frame, look, colors, { w = 1100, h = 620, view = "board", mode = "pads" } = {}) {
  const cv = document.createElement("canvas");
  let renderer = null, obj = null;
  try {
    renderer = newRenderer(THREE, cv);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(FOV, w / h, 0.1, 5000);
    lights(THREE, scene);
    obj = (mode === "terrain" ? buildTerrain : buildScene)(THREE, model, colors); scene.add(obj.root); const top = obj.set(frame, look);
    const { theta, phi } = view === "top" ? { theta: 0, phi: 0.02 } : boardAngle(w / h), { rad, tx, tz } = frameBoard(THREE, cam, obj.size, theta, phi, top);
    aim(cam, theta, phi, rad, tx, tz); cam.near = rad / 100; cam.far = rad * 10; cam.updateProjectionMatrix();
    renderer.render(scene, cam);
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    out.getContext("2d").drawImage(cv, 0, 0);
    return out;
  } finally {
    if (obj) obj.dispose();
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
  }
}
