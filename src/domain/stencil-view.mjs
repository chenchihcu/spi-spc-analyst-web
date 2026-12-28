/* 鋼板開孔表的每列數值：現行版「鋼板規格設定 → 鋼板開孔設定」與新版面「鋼板設定」共用同一份，判讀規則與 detectIssues 相同。
   st：分析狀態（rows、aperture、stencil、step）。每個元件群組一列：
   g 群組；noGeo 缺焊墊尺寸（0.7 mm 估算幾何不判定面積比）；r 代表焊墊；c 群組開孔設定；a 實際開孔；ars 各焊墊面積比；
   asp 最小寬厚比；arMin 最小面積比；tmax 面積比 ≥ 0.66 的最大鋼板厚度；thk 鋼板厚度（階梯時以 / 分隔）；st 判讀 na/ok/warn/ng；tip 說明；
   sizeKinds 群組內焊墊尺寸種類數（形狀＋寬＋深，代表焊墊只代表其中一種）；wRange/dRange 寬/深範圍 [最小, 最大] mm */
import { aperture, areaRatio, aspectRatio, f, geomAssumed, compXY, maxThkForAR, minMax, padReps, padThk, realXY, safeId, zoneOf } from "../core/core.mjs";
import { parseNumInput } from "./num-parse.mjs";

export function apertureRows(st) {
  const groups = [...new Set(st.rows.map((r) => r.group))];
  return groups.map((g) => {
    const ps0 = padReps(st.rows.filter((r) => r.group === g)), geo = ps0.filter((p) => !geomAssumed(p, st)), noGeo = !geo.length, ps = noGeo ? ps0 : geo, r = ps[0], c = (st.aperture && st.aperture.groups && st.aperture.groups[g]) || {}, a = aperture(r, st), ars = noGeo ? [NaN] : ps.map((p) => areaRatio(p, st)), asp = noGeo ? NaN : Math.min(...ps.map((p) => aspectRatio(p, st))), arMin = Math.min(...ars), tmax = noGeo ? NaN : Math.min(...ps.map((p) => maxThkForAR(p, st))), thk = [...new Set(ps0.map((p) => padThk(p, st)))].join("/");
    /* 0.7 mm 估算幾何不判定面積比（與 detectIssues 同一規則） */
    const lv = noGeo ? "na" : arMin < .66 || asp < 1.5 ? "ng" : arMin < .75 ? "warn" : "ok", tip = noGeo ? "缺焊墊／開孔尺寸，面積比無法判定；請填寫指定 L × W" : arMin < .66 ? `AR 不足：改用 ≤ ${f(tmax, 0)} µm（可用階梯鋼板局部減薄）或加大開孔` : asp < 1.5 ? "寬厚比 < 1.5，細間距易堵孔" : arMin < .75 ? "接近下限，建議使用奈米塗層或電鑄鋼板" : "符合 IPC-7525";
    /* D15：代表焊墊 r 只是群組第一個焊墊；揭露尺寸種類數與範圍，避免單一尺寸被誤認代表全群組。
       與 AR 同一組 ps（排除 0.7 mm 估算幾何）；尺寸以 µm 精度（3 位小數）歸類，浮點尾差不拆成多種 */
    const sizeKey = (p) => `${p.shape}|${Math.round(p.w * 1000)}|${Math.round(p.d * 1000)}`;
    const sizeKinds = new Set(ps.map(sizeKey)).size;
    const wRange = minMax(ps, (p) => p.w), dRange = minMax(ps, (p) => p.d);
    return { g, noGeo, r, c, a, ars, asp, arMin, tmax, thk, st: lv, tip, sizeKinds, wRange, dRange };
  });
}

/* ---------- 階梯鋼板區域（現行版與新版面共用；st.step = { on, zones: [{ id, name, mode: "group"|"rect", group, x0, y0, x1, y1, t }] }） ---------- */

/** 新回合的預設階梯設定：一個關閉中的「BGA 減薄區」（現行版 DEF_ZONES 與新版面範例資料共用） */
export const DEF_ZONES = () => ({ on: false, zones: [{ id: 1, name: "BGA 減薄區", mode: "group", group: "U2 BGA", x0: 36, y0: 8, x1: 48, y1: 20, t: 100 }] });

/** 階梯區域用的位置：有焊墊座標用焊墊，只有受控座標檔時用元件中心 */
const posX = (r) => (Number.isFinite(r.x) ? r.x : r.componentX), posY = (r) => (Number.isFinite(r.y) ? r.y : r.componentY);
/** 資料的位置層級："pad"／"comp"／"none"（沒有座標，不能框選） */
export const zoneLevel = (rows) => (rows.some(realXY) ? "pad" : rows.some(compXY) ? "comp" : "none");

/** 板面範圍（位置外擴 3 mm） */
export function boardBoundsOf(rows) { const has = rows.filter((r) => Number.isFinite(posX(r)) && Number.isFinite(posY(r))); if (!has.length) return { x0: 0, x1: 100, y0: 0, y1: 100 }; const [xa, xb] = minMax(has, posX), [ya, yb] = minMax(has, posY); return { x0: xa - 3, x1: xb + 3, y0: ya - 3, y1: yb + 3 }; }

/** 區域在板面上的矩形；群組模式取第一片板該群組焊墊外框外擴 0.6 mm，沒有焊墊時回 null */
export function zoneRectOf(z, rows) {
  if (z.mode !== "group") return { x0: Math.min(z.x0, z.x1), x1: Math.max(z.x0, z.x1), y0: Math.min(z.y0, z.y1), y1: Math.max(z.y0, z.y1) };
  const ps = rows.filter((r) => r.group === z.group && r.board === rows[0].board && Number.isFinite(posX(r)) && Number.isFinite(posY(r))); if (!ps.length) return null;
  return { x0: Math.min(...ps.map((r) => posX(r) - r.w / 2)) - .6, x1: Math.max(...ps.map((r) => posX(r) + r.w / 2)) + .6, y0: Math.min(...ps.map((r) => posY(r) - r.d / 2)) - .6, y1: Math.max(...ps.map((r) => posY(r) + r.d / 2)) + .6 };
}

/** 各區域涵蓋的焊墊數（每個焊墊位置算一次；不論階梯是否啟用）；base 為其餘焊墊數 */
export function zonePadCounts(st) { const c = {}, base = { n: 0 }; for (const r of padReps(st.rows)) { const z = zoneOf(r, { ...st, step: { ...st.step, on: true } }); if (z) c[z.id] = (c[z.id] || 0) + 1; else base.n++; } return { c, base: base.n }; }

/** 新增一個座標區域（板面中央 12 × 12 mm，厚度＝基礎厚度），回傳新區域 id */
export function addZone(st) {
  const id = Math.max(0, ...st.step.zones.map((z) => z.id)) + 1, B = boardBoundsOf(st.rows), cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
  st.step.zones.push({ id, name: "區域 " + id, mode: "rect", group: (st.rows[0] && st.rows[0].group) || "", x0: +(cx - 6).toFixed(1), y0: +(cy - 6).toFixed(1), x1: +(cx + 6).toFixed(1), y1: +(cy + 6).toFixed(1), t: st.stencil, ...(zoneLevel(st.rows) === "comp" ? { by: "comp" } : {}) });
  return id;
}

/** 區域座標的判定基準跟著目前資料走：只有元件座標時標 by:"comp"，有焊墊座標（或無座標）時清掉舊標記，避免換資料後拿元件中心誤判舊區域 */
const syncZoneBy = (z, rows) => { if (zoneLevel(rows) === "comp") z.by = "comp"; else delete z.by; };

/** 在板圖上框出的範圍（mm）：寫進第 i 個區域，i 為 null 時新增一個；小於 0.5 mm 視為誤觸，回傳 false */
export function drawZone(st, i, q) {
  const r1 = (v) => +v.toFixed(1), R = { x0: r1(Math.min(q.x0, q.x1)), y0: r1(Math.min(q.y0, q.y1)), x1: r1(Math.max(q.x0, q.x1)), y1: r1(Math.max(q.y0, q.y1)) };
  if (![q.x0, q.y0, q.x1, q.y1].every(Number.isFinite) || R.x1 - R.x0 < .5 || R.y1 - R.y0 < .5) return false;
  if (i == null) addZone(st);
  const z = st.step.zones[i == null ? st.step.zones.length - 1 : i];
  if (!z) return false;
  Object.assign(z, { mode: "rect", ...R }); syncZoneBy(z, st.rows);
  return true;
}

/** 框選用的板圖：板面範圍、每個位置一點（同一位置只取一次）、各區域的矩形 */
export function zoneMapOf(st) {
  const level = zoneLevel(st.rows), seen = new Set(), pts = [];
  if (level === "none") return { level, box: null, pts, rects: [] };
  for (const r of st.rows) {
    const x = level === "pad" ? (realXY(r) ? r.x : NaN) : r.componentX, y = level === "pad" ? r.y : r.componentY, k = x + "," + y;
    if (!Number.isFinite(x) || !Number.isFinite(y) || seen.has(k)) continue;
    seen.add(k);
    pts.push([x, y]);
  }
  return { level, box: boardBoundsOf(st.rows), pts, rects: st.step.zones.map((z) => ({ id: z.id, name: z.name, t: z.t, r: zoneRectOf(z, st.rows) })) };
}

/** 改第 i 個區域的一個欄位（name／mode／group／x0／y0／x1／y1／t）；改成座標區域時由群組外框（或板面）帶入座標 */
export function editZone(st, i, k, value) {
  const z = st.step.zones[i]; if (!z) return;
  if (k === "name") z.name = safeId(value) || "區域";
  else if (k === "mode") {
    if (value !== "group" && value !== "rect") throw new Error("區域範圍方式只能是元件群組或座標區域");
    z.mode = value; if (z.mode === "rect") { syncZoneBy(z, st.rows); const R = zoneRectOf({ ...z, mode: "group" }, st.rows) || boardBoundsOf(st.rows); Object.assign(z, { x0: +R.x0.toFixed(1), y0: +R.y0.toFixed(1), x1: +R.x1.toFixed(1), y1: +R.y1.toFixed(1) }); }
  }
  else if (k === "group") z.group = value;
  else if (["x0", "y0", "x1", "y1", "t"].includes(k)) {
    const v = parseNumInput(value);
    if (v === null) throw new Error(k === "t" ? "區域厚度要填 30–300 µm 的數值，不可空白" : "區域座標要填數值，不可空白");
    if (k === "t" && (v < 30 || v > 300)) throw new Error("區域厚度要在 30–300 µm 之間");
    z[k] = v; if (k !== "t") syncZoneBy(z, st.rows);
  } else throw new Error(`不支援的區域欄位：${k}`);
}
