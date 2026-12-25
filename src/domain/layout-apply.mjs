/* domain/layout-apply.mjs：板面圖檔（Gerber）套用到回合後共用的資料。純函式，不碰畫面。
   run.layout ＝ buildLayoutInfo 的結果（零件 → 焊墊索引、精簡幾何），加上 align：座標檔 → 圖檔的方位與平移。
   layoutShapes 把焊墊與板框換回座標檔的座標系，板面位置圖與之後的 3D 都用這一份。 */
import { layoutTransform } from "../../lib/gerber-pads.mjs";
import { buildLayoutInfo, layoutPartsFromRows, layoutStatusText } from "./layout-gerber.mjs";

const med = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
/** 依位號對應時，零件中心與焊墊群中心的中位數差距要在這個範圍內才視為同一塊板（mm） */
const ALIGN_TOL_MM = 0.5;

/** layoutTransform 的反函式：圖檔座標 → 座標檔座標 */
export function layoutInverse(tf, gx, gy) {
  const o = tf ? tf.o : 0, u = gx - (tf ? tf.tx : 0), v = gy - (tf ? tf.ty : 0), r = o % 4;
  const mx = r === 0 ? u : r === 1 ? v : r === 2 ? -u : -v, y = r === 0 ? v : r === 1 ? -u : r === 2 ? -v : u;
  return [o >= 4 ? -mx : mx, y];
}

/** 座標檔 → 圖檔的方位與平移。最近鄰對應時就是 L.tf；依圖檔位號對應時由已對上的零件反推，對不攏回 null（不猜） */
export function layoutAlign(rows, L) {
  if (L.tf) return L.tf;
  const pads = L.geom ? L.geom.pads : [], pairs = [];
  for (const p of layoutPartsFromRows(rows)) {
    const idx = L.matched[p.key];
    if (!idx || !idx.length || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    let gx = 0, gy = 0;
    for (const k of idx) { gx += pads[k].x; gy += pads[k].y; }
    pairs.push([p.x, p.y, gx / idx.length, gy / idx.length]);
  }
  if (!pairs.length) return null;
  let best = null;
  // 少於 3 顆零件時分不出旋轉與鏡像，只接受原方位
  for (let o = 0; o < (pairs.length < 3 ? 1 : 8); o++) {
    const d = pairs.map(([x, y, gx, gy]) => { const [a, b] = layoutTransform({ o, tx: 0, ty: 0 }, x, y); return [gx - a, gy - b]; });
    const tx = med(d.map((q) => q[0])), ty = med(d.map((q) => q[1])), e = med(d.map((q) => Math.hypot(q[0] - tx, q[1] - ty)));
    if (!best || e < best.e - 1e-6) best = { o, tx, ty, e };
  }
  return best.e <= ALIGN_TOL_MM ? { o: best.o, tx: best.tx, ty: best.ty } : null;
}

/** 建立可套用的板面圖檔資料；對不上時丟出原因，不回傳半套結果 */
export function layoutForRun(rows, layers, ids, source) {
  const L = buildLayoutInfo(rows, layers, ids, source);
  if (L.error || L.level === "none") throw new Error(layoutStatusText(L));
  L.align = layoutAlign(rows, L);
  return L;
}

/** 套用到回合：開孔寫入 cfg.aperture.file（優先序由 aperture() 決定），圖檔資料放在 run.layout；不改量測列 */
export function withLayout(run, L) {
  const { file: _old, ...rest } = (run.cfg && run.cfg.aperture) || { groups: {} };
  const has = L && L.ap && Object.keys(L.ap).length;
  const next = { ...run, cfg: { ...run.cfg, aperture: { groups: {}, ...rest, ...(has ? { file: L.ap } : {}) } } };
  if (L) next.layout = L; else delete next.layout;
  return next;
}

const SHAPES = new WeakMap();
/** 焊墊與板框（座標檔座標系，mm）：pads[k] 與 L.matched 的索引相同，圓形 {c:[x,y,r]}、其餘 {q:[[x,y]…]}；
 *  refs：位號 → 焊墊索引。座標系對不攏時回 null */
export function layoutShapes(L) {
  if (!L || !L.geom || !L.align) return null;
  if (SHAPES.has(L)) return SHAPES.get(L);
  const at = (x, y) => layoutInverse(L.align, x, y);
  const pads = L.geom.pads.map((p) => {
    if (p.s === "c") { const [x, y] = at(p.x, p.y); return { c: [x, y, Math.max(p.w, p.h) / 2] }; }
    const q = p.poly || [[p.x - p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y - p.h / 2], [p.x + p.w / 2, p.y + p.h / 2], [p.x - p.w / 2, p.y + p.h / 2]];
    return { q: q.map(([x, y]) => at(x, y)) };
  });
  const outline = (L.geom.outline || []).map((s) => [...at(s[0], s[1]), ...at(s[2], s[3])]);
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (x, y) => { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y); };
  for (const p of pads) if (p.c) { grow(p.c[0] - p.c[2], p.c[1] - p.c[2]); grow(p.c[0] + p.c[2], p.c[1] + p.c[2]); } else for (const [x, y] of p.q) grow(x, y);
  for (const s of outline) { grow(s[0], s[1]); grow(s[2], s[3]); }
  // 座標檔不分子板時各子板標在同一份焊墊，位號相同者索引相同，取第一份
  const refs = {};
  for (const [key, idx] of Object.entries(L.matched)) { const ref = JSON.parse(key)[2]; if (!(ref in refs)) refs[ref] = idx; }
  const out = { pads, outline, box, refs };
  SHAPES.set(L, out);
  return out;
}

/** 畫面用的摘要：狀態一行、開孔套用幾顆、尺寸不一與對不上的位號 */
export function layoutSummary(L) {
  const refOf = (key) => String(JSON.parse(key)[2]);
  const uniq = (a) => [...new Set(a)].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
  return {
    text: layoutStatusText(L),
    ids: L.ids,
    parts: uniq(Object.keys(L.matched).map(refOf)).length,
    pads: L.geom ? L.geom.pads.length : 0,
    apertures: uniq(Object.keys(L.ap || {}).map(refOf)).length,
    mixed: uniq((L.apMixed || []).map(refOf)),
    unresolved: [...new Map((L.unresolved || []).map((u) => [u.ref, { ref: String(u.ref), reason: u.reason }])).values()],
    paste: L.src === "paste",
    onMap: !!L.align,
  };
}
