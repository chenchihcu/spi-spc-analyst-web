/* 3D 模擬的焊墊位置與開孔尺寸來源。優先順序沿用 pos3D（實測座標 → 板面圖檔 → 零件中心 → 示意網格），這裡只多分一類：
   只有零件中心、又不是標準晶片封裝的零件回傳 "block"，由畫面整顆畫成一塊，不排成假的焊墊陣列。
   之後有新的焊墊幾何來源（例如 Gerber 套用到分析）只要改這一個檔案。 */
import { padThk, realXY } from "../core/core.mjs";
import { padAperture3D, pos3D, resolveComponentSpec } from "./view3d.mjs";

const FILE_SRC = new Set(["CSV", "指定尺寸", "鋼板檔"]);

export function simDeps(rows, st, layout) {
  const P = layout === undefined ? pos3D(rows) : pos3D(rows, layout);
  // 每顆零件的焊墊數：標準晶片封裝只認 2 個焊墊以內
  const pads = new Map();
  const cid = (r) => (r.figure ?? "") + "\0" + (r.comp || r.pad);
  for (const r of rows) { let s = pads.get(cid(r)); if (!s) pads.set(cid(r), (s = new Set())); s.add(r.pad); }
  const chipOf = new Map();
  const isChip = (r) => {
    const k = cid(r);
    let v = chipOf.get(k);
    if (v === undefined) { v = Boolean(resolveComponentSpec(r.pkg || r.placePkg, r.comp || r.pad, pads.get(k).size).grounded); chipOf.set(k, v); }
    return v;
  };
  const thkOf = (r) => padThk(r, st);
  const geomOf = (r) => {
    const p = P.get(r);
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    const pos = realXY(r) ? "measured" : p.layout ? (p.layout === "pad" ? "gerber" : "gerber-part") : p.grid ? "grid" : "chip";
    if (pos === "chip" && !isChip(r)) return "block";
    const ap = padAperture3D(r, p, st);
    const size = FILE_SRC.has(ap.src) || !r.dimAssumed ? "file" : p.layout ? "gerber" : pos === "chip" ? "chip" : "assumed";
    const round = ap.shape === "round", padL = p.w ?? r.w ?? ap.L, padW = p.d ?? r.d ?? ap.W, padRound = (p.shape || r.shape) === "round";
    // D14：已知形狀非圓非矩形（Gerber 焊墊或鋼板檔開孔）而畫面畫成矩形者計數揭露；同顆只計一次
    const shapeSimplified = Boolean((p.shapeSimplified || ap.shapeSimplified) && !(round && padRound));
    // 推估的晶片焊墊：pos3D 已把 90 度的倍數換成長寬對調，這裡只補剩下的角度
    const turn = pos === "chip" && Number.isFinite(+r.componentRot) ? +r.componentRot : 0;
    return {
      x: p.x, y: p.y, rot: turn - 90 * Math.round(turn / 90), L: ap.L, W: ap.W, round,
      area: ap.area > 0 ? ap.area : round ? Math.PI * ap.L * ap.L / 4 : ap.L * ap.W,
      padL, padW, padRound, pos, size, shapeSimplified,
    };
  };
  return { geomOf, thkOf };
}
