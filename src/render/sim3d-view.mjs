/* 3D 模擬一個畫面要的全部資料：模型、本板數值、顏色、圖例、不良清單與說明。互動檢視、3D 快照與 PDF 都呼叫這裡，三處看到的是同一份。 */
import { barSides, boardValues, buildSimModel, devOf, partView, SIM_STAMP, simNotes, TERRAIN_FULL, terrain } from "../app/sim3d.mts";
import { DEFECTS, MORPH_BRIDGE_GAP_MIN, MORPH_BRIDGE_MARGIN_MIN, clsOf, computeLocalOosDensity, fmtNowUtc8, inScopeS, padThk, scopeLabel, specOfGroup, specTgtFallback } from "../core/core.mjs";
import { APP_VERSION } from "../../lib/version.mjs";
import { css } from "../next/dom.mjs";
import { ensureThree } from "./view3d.mjs";
import { simDeps } from "./sim3d-geom.mjs";
import { legendLayout, simImageHeadLines, simPrintPalette, wrapText } from "./sim3d-text.mjs";
import { renderStill, SCALE_PCT } from "./sim3d-scene.mjs";
import { SIM3D_CAP, downsampleNote, sampleIndices } from "../app/downsample.mts";

export const SIM_COLORS = [["judge", "判定"], ["volume", "體積"], ["height", "高度"], ["area", "面積"], ["density", "不良密度"]];
const tok = (n, d) => { try { return css(n) || d; } catch { return d; } };
const rgb = (s) => {
  const h = /^#([0-9a-f]{6})$/i.exec(s);
  if (h) return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16));
  const m = /rgba?\(([^)]+)\)/.exec(s);
  return m ? m[1].split(/[\s,/]+/).slice(0, 3).map(Number) : [128, 128, 128];
};
const mix = (a, b, t) => "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join("");

export function simPalette() {
  return {
    board: tok("--sim-board", "#dfe6de"), copper: tok("--sim-copper", "#c98f63"), paste: tok("--sim-paste", "#a5a39b"), mid: tok("--sim-mid", "#d8d5ca"),
    lo: tok("--lo", "rgb(61,110,143)"), hi: tok("--hi", "rgb(200,90,40)"), bad: tok("--sim-bad", "#c62f25"), warn: tok("--sim-warn", "#d99400"),
    odd: tok("--sim-odd", "#6a4ce2"), edge: tok("--ink", "#141413"), aperture: tok("--sim-aperture", "#2f6690"), select: tok("--acc", "#ad4b29"), peak: tok("--mute", "#5e5d59"), none: tok("--sim-none", "#a9b0a7"), grid: tok("--sim-grid", "#c3cfc4"),
  };
}
const HARD = new Set(["INS", "BRG", "EXC", "LOWA"]);

/** 模型只跟資料、範圍與開孔設定有關，換板與換色不重算 */
let CACHE = null;
function modelOf(st, rows, layout) {
  const key = JSON.stringify([st.stencil, st.step, st.aperture, st.group, st.comp, st.heightUnit]);
  if (CACHE && CACHE.src === st.rows && CACHE.key === key && CACHE.layout === layout) return CACHE.model;
  const model = buildSimModel(rows, simDeps(st.rows, st, layout));
  CACHE = { src: st.rows, key, layout, model };
  return model;
}

/** 選取的板的名稱：單片用板名，多片寫幾片平均 */
const pickLabel = (use, all) => (use.length === 1 ? use[0] : use.length === all.length ? `全部 ${all.length} 片平均` : `${use[0]}～${use[use.length - 1]} 平均（${use.length} 片）`);
/** 共用的開頭：決定用哪些板、模型能不能建。pick：板名、板名陣列，或 null（最差板） */
function start(st, A, pick, layout) {
  const rows = st.rows.filter(inScopeS), boards = A.boards || [], worst = A.worst ? A.worst.board : boards[0] || null;
  const want = Array.isArray(pick) ? pick.filter((b) => boards.includes(b)) : boards.includes(pick) ? [pick] : [];
  const use = want.length ? want : worst ? [worst] : [];
  const base = { board: use.length === 1 ? use[0] : null, use, name: use.length ? pickLabel(use, boards) : "", boards: [...boards], worst };
  if (st.heightUnit === "unknown") return { base, err: "來源沒有記錄高度單位，無法換算立體高度。請回資料頁選擇單位。" };
  const model = modelOf(st, rows, layout);
  if (!model.items.length) return { base, err: "這個範圍沒有焊墊座標，也沒有零件中心座標，無法繪製 3D。請先套用座標檔。" };
  return { base, model };
}

/** st：已設定好範圍的分析狀態；A：analyze(st)。pick：一片板、多片板（取平均）或 null（最差板） */
export function simView(st, A, pick, color = "judge", layout, palette) {
  const { base, model, err } = start(st, A, pick, layout);
  if (err) return { ...base, err };
  const cls = clsOf(st), C = palette || simPalette(), P = { lo: rgb(C.lo), hi: rgb(C.hi), mid: rgb(C.mid) }, multi = base.use.length > 1;
  if (multi && color === "density") color = "judge"; // 不良密度是單片板的群聚，不取平均
  const { vals, missing } = boardValues(model, base.use, cls);
  const bad = vals.map((v) => Boolean(v && v.codes.length));
  let dens = null;
  if (color === "density") {
    const rb = (model.rowsOf.get(base.board) || []).filter((r) => model.byRow.has(r));
    dens = computeLocalOosDensity(rb, (r) => { const it = model.items[model.byRow.get(r)]; return { x: it.x, y: it.y }; }, cls);
  }
  const f = { volume: "v", height: "h", area: "a" }[color];
  const colors = vals.map((v, i) => {
    if (!v) return C.none; // D4：缺值專屬色，不得與規格內同色
    const it = model.items[i];
    if (color === "judge" && multi) return !v.badBoards ? C.paste : v.badBoards * 2 >= v.nBoards ? C.bad : C.warn;
    if (color === "judge") return v.codes.some((c) => HARD.has(c)) ? C.bad : v.codes.length ? C.warn : C.paste;
    if (color === "density") { const ds = v.rows.map((r) => dens.get(r)); if (!ds.length || ds.some((d) => d == null || !Number.isFinite(d))) return C.none; const d = Math.max(0, ...ds); return mix(P.mid, P.hi, Math.min(1, d)); }
    const sp = specOfGroup(st, it.group, color), t = devOf(v[f], sp, specTgtFallback(sp, color === "height" ? it.thk : 100));
    return t < 0 ? mix(P.mid, P.lo, -t) : mix(P.mid, P.hi, t);
  });
  const bridge = vals.map((v) => Boolean(v && v.rows.some((r) => (r.bridgemargin != null && r.bridgemargin < MORPH_BRIDGE_MARGIN_MIN) || (r.bridgegap != null && r.bridgegap < MORPH_BRIDGE_GAP_MIN) || cls(r).includes("BRG"))));
  // D6：橋接圓是三來源 OR，圖例寫明三來源；門檻只引用共用常數，不另硬編一份
  const bridgeLegend = `連錫風險（餘裕<${MORPH_BRIDGE_MARGIN_MIN}%或間距<${MORPH_BRIDGE_GAP_MIN}µm或連錫判定）`;
  // 不良清單：多片板時同一個焊墊併成一列，數值取平均，並列出幾片超出規格
  const at = new Map(), defects = [];
  for (const b of base.use) for (const r of model.rowsOf.get(b) || []) {
    const c = cls(r);
    if (!c.length) continue;
    const k = (r.figure ?? "") + "\0" + (r.comp || "") + "\0" + r.pad;
    let d = at.get(k);
    if (!d) { at.set(k, (d = { item: model.byRow.get(r) ?? null, pad: r.pad, figure: r.figure ?? "", comp: r.comp || "", v: r.volume, h: r.height, a: r.area, dx: r.offx, dy: r.offy, hard: false, n: 0, codes: new Set() })); defects.push(d); }
    d.n++; for (const q of c) { d.codes.add(q); if (HARD.has(q)) d.hard = true; }
  }
  if (multi && defects.length) {
    const sum = new Map(defects.map((d) => [d, { v: [0, 0], h: [0, 0], a: [0, 0], dx: [0, 0], dy: [0, 0] }])), F = { v: "volume", h: "height", a: "area", dx: "offx", dy: "offy" };
    for (const b of base.use) for (const r of model.rowsOf.get(b) || []) {
      const d = at.get((r.figure ?? "") + "\0" + (r.comp || "") + "\0" + r.pad);
      if (d) { const q = sum.get(d); for (const k of Object.keys(F)) if (Number.isFinite(r[F[k]])) { q[k][0] += r[F[k]]; q[k][1]++; } }
    }
    for (const [d, q] of sum) for (const k of Object.keys(F)) d[k] = q[k][1] ? q[k][0] / q[k][1] : null;
  }
  for (const d of defects) { d.text = [...d.codes].map((k) => DEFECTS[k] || k).join("、"); delete d.codes; }
  // 嚴重的排前面：少錫、多錫、面積不足、連錫先列，同級再依體積偏離 100% 的程度
  defects.sort((p, q) => (multi ? q.n - p.n : 0) || q.hard - p.hard || Math.abs((q.v ?? 100) - 100) - Math.abs((p.v ?? 100) - 100));
  const nMissing = vals.filter((v) => !v).length;
  const legend = color === "judge" && multi ? [[C.paste, "每片都在規格內"], [C.warn, "不到一半的板超出規格"], [C.bad, "一半以上的板超出規格"]] : color === "judge" ? [[C.paste, "規格內"], [C.warn, "高度或偏移超出規格"], [C.bad, "少錫、多錫、面積不足或過大（連錫風險）"]]
    : color === "density" ? [[C.mid, "密度 0（附近沒有不良）"], [mix(P.mid, P.hi, 1), "密度 1（附近全是不良；0–1 為半徑 3–12 mm 內不良比例，半徑依焊墊間距自動取）"], [C.none, "無座標，密度無法計算"]]
      : [[mix(P.mid, P.lo, 1), "低於目標（偏離達規格半寬 60% 飽和）"], [C.mid, "接近目標（偏離 0）"], [mix(P.mid, P.hi, 1), "高於目標（偏離達規格半寬 60% 飽和）"]];
  if (nMissing) legend.push([C.none, `無量測值（${nMissing}）`]);
  return { ...base, model, vals, missing, colors, bad, bridge, bridgeLegend, defects, legend, notes: simNotes(model, missing), palette: C, scope: scopeLabel(st), thk: [...new Set(model.items.map((i) => i.thk))].sort((p, q) => p - q), stencil: padThk ? st.stencil : 0 };
}

export const METRIC_NAME = { volume: "體積", height: "高度", area: "面積" };
/** 全板地形：一顆零件一根柱子。o：{ metric, base: "peer"｜"target" } */
export function simTerrain(st, A, pick, o, layout) {
  const { base, model, err } = start(st, A, pick, layout);
  if (err) return { ...base, err };
  const C = simPalette(), P = { lo: rgb(C.lo), hi: rgb(C.hi), mid: rgb(C.mid) };
  const T = terrain(model, base.use, { ...o, targetOf: (c, k) => { const sp = specOfGroup(st, c.group, k); return specTgtFallback(sp, k === "height" ? c.thk : 100); } });
  const has = Object.fromEntries(Object.keys(METRIC_NAME).map((k) => [k, T.cols.some((c) => c.stats[k])]));
  if (!has[o.metric]) return { ...base, model, has, err: `檔案沒有${METRIC_NAME[o.metric]}，無法畫地形` };
  const colors = T.cols.map((c) => { if (c.rel == null) return C.none; const t = Math.min(1, Math.abs(c.rel) / TERRAIN_FULL); return mix(P.mid, c.rel < 0 ? P.lo : P.hi, t); });
  const ref = o.base === "peer" ? model.peer + "平均" : "規格目標", thk = [...new Set(model.comps.map((c) => c.thk))], one = thk.length === 1;
  const step = o.metric === "height" ? (one ? `${+(thk[0] * SCALE_PCT / 100).toFixed(1)} µm` : `鋼板厚度的 ${SCALE_PCT}%`) : `${SCALE_PCT} 個百分點`;
  // D7：正負不只靠顏色，圖例加 ▲／+ 與 ▼／− 標記
  const legend = [[mix(P.mid, P.lo, 1), `▼ 低於${ref}（−）`], [mix(P.mid, P.hi, 1), `▲ 高於${ref}（+）`]];
  if (T.noPeer) legend.push([C.none, `${model.peer}不到 5 顆，不比較（${T.noPeer} 顆）`]);
  const notes = [], c = model.count, w = model.box.x1 - model.box.x0, d = model.box.y1 - model.box.y0;
  if (c.grid) notes.push(`${c.grid} 個焊墊沒有座標，依序排列，柱子不在實際位置`);
  if (c.noPos) notes.push(`${c.noPos} 個焊墊沒有任何座標，未畫出`);
  // D11：地形柱降採樣揭露原始/顯示（與 buildTerrain 同一 sampleIndices）
  const terrainNote = downsampleNote(model.comps.length, sampleIndices(model.comps.length, SIM3D_CAP).length, "顆零件");
  if (terrainNote) notes.push(`3D 地形 ${terrainNote}；未顯示零件仍可在下方清單選取`);
  if (Math.max(w, d) > 1000) notes.push(...simNotes(model, 0).slice(-1));
  return { ...base, ...T, model, has, colors, legend, step, ref, notes, palette: C, scope: scopeLabel(st), map: { comps: model.comps, sides: sidesOf(model), box: model.box } };
}
let SIDES = null;
function sidesOf(model) { if (!SIDES || SIDES.model !== model) SIDES = { model, sides: barSides(model.comps) }; return SIDES.sides; }

/** 零件特寫：各焊墊的最低～最高與逐板走勢。comp 是模型裡的第幾顆 */
export function simPart(st, A, pick, comp, metric, layout) {
  const { base, model, err } = start(st, A, pick, layout);
  return err || !model.comps[comp] ? null : { ...partView(model, comp, base.use, metric, clsOf(st)), spec: specOfGroup(st, model.comps[comp].group, metric) || null };
}

/** 匯出圖：場景＋標題、圖例與「非掃描影像」標示一起印在圖上，離開網站也不會被誤認 */
export async function simImage(st, A, board, { w = 1100, h = 620, exag = 20, color = "judge", run = "", version = APP_VERSION, at = fmtNowUtc8() } = {}) {
  const test = document.createElement("canvas");
  if (!(test.getContext && test.getContext("webgl2"))) return { ok: false, reason: "環境不支援 WebGL" };
  if (!window.THREE) { try { await ensureThree(); } catch { return { ok: false, reason: "3D 元件載入失敗" }; } }
  const P = simPrintPalette(simPalette()); // D19：匯出固定白底，用列印色票不隨畫面 token
  const v = simView(st, A, board, color, undefined, P);
  if (v.err) return { ok: false, reason: v.err };
  try {
    const pic = renderStill(window.THREE, v.model, v, { exag }, v.palette, { w, h });
    const cv = document.createElement("canvas"), g = cv.getContext("2d"), font = (px, b) => `${b ? 700 : 400} ${px}px ${tok("--f-body", "sans-serif")}`;
    // 標題追溯（C11）：範圍、版本、產生時間都印在圖上；每列依寬度斷行，標題區高度隨列數調整
    const headLines = simImageHeadLines({ run, board: v.name || v.board || "", scope: v.scope, version, at, exag, stamp: SIM_STAMP });
    g.font = font(20, true);
    const title = wrapText(g, headLines[0], w - 32);
    g.font = font(15);
    const sub = headLines.slice(1).flatMap((t) => wrapText(g, t, w - 32));
    const head = 14 + title.length * 26 + sub.length * 21 + 8;
    // 圖例依量測寬度換行（C11），頁腳高度隨圖例列數調整，不溢出畫布右緣；橋接圓有畫就一併說明（D6）
    const legend = legendLayout([...v.legend, ...(v.model.has.bridge && v.bridge.some(Boolean) ? [[v.palette.warn, v.bridgeLegend]] : [])], (t) => g.measureText(t).width, w - 32);
    const legendRows = legend.length ? Math.max(...legend.map((p) => p.row)) + 1 : 0;
    const notes = v.notes.flatMap((t) => wrapText(g, t, w - 32)), foot = 12 + legendRows * 22 + notes.length * 22 + 10;
    cv.width = w; cv.height = h + head + foot;
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, cv.width, cv.height);
    g.fillStyle = "#f4f6f4"; g.fillRect(0, head, w, h); g.drawImage(pic, 0, head);
    g.strokeStyle = P.grid; g.lineWidth = 1; g.strokeRect(0.5, head + 0.5, w - 1, h - 1); // 板界在白底上可辨識
    g.textBaseline = "middle"; g.fillStyle = P.ink;
    g.font = font(20, true); title.forEach((t, i) => g.fillText(t, 16, 14 + 13 + i * 26));
    g.font = font(15); sub.forEach((t, i) => g.fillText(t, 16, 14 + title.length * 26 + 10 + i * 21));
    g.font = font(15);
    for (const p of legend) {
      const x = 16 + p.x, y = head + h + 12 + 11 + p.row * 22;
      if (p.swatch) { g.fillStyle = p.c; g.fillRect(x, y - 7, 14, 14); g.strokeStyle = P.mute; g.lineWidth = 1; g.strokeRect(x + 0.5, y - 6.5, 13, 13); }
      g.fillStyle = P.ink; g.fillText(p.t, x + 20, y);
    }
    g.fillStyle = P.mute; notes.forEach((t, i) => g.fillText(t, 16, head + h + 12 + legendRows * 22 + 11 + i * 22));
    return { ok: true, dataUrl: cv.toDataURL("image/png"), note: v.notes.join("；"), w: cv.width, h: cv.height };
  } catch (e) { return { ok: false, reason: e && e.message ? e.message : String(e) }; }
}
