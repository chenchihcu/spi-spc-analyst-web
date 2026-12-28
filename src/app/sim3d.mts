/* 應用層：3D 錫膏模擬的幾何與說明，只整理數字，不碰畫面與 WebGL。
   原則（使用者 2026-12-25 核可的計畫）：量到的照實畫，推估的標明，沒有依據的不畫。
   - 錫膏一律平頂直邊：底面積＝開孔面積 × 面積 %，高度＝平均高度，所以畫出來的體積恆等於 面積 × 高度。
     機台輸出沒有頂面形狀，不由「體積 ÷（面積 × 高度）」反推圓頂或凹陷。
   - 沒有腳位座標的 IC、連接器整顆畫成一塊，不排成假的焊墊陣列。
   - 機台體積和 面積 × 高度 對不上的焊墊只標記，不改形狀。 */
import type { Row, Spec } from "../domain/state.mjs";
import { SIM3D_CAP, downsampleNote, sampleIndices } from "./downsample.mts";

/** 焊墊位置從哪裡來 */
export type PosBasis = "measured" | "gerber" | "gerber-part" | "chip" | "grid";
/** 焊墊／開孔尺寸從哪裡來 */
export type SizeBasis = "file" | "gerber" | "chip" | "assumed";

export interface SimPad {
  kind: "pad";
  /** 身分鍵：無子板是焊墊名；連板是 JSON 複合鍵 [figure,"pad",pad]（D1，與板面圖同一格式） */
  key: string;
  label: string;
  comp: string;
  group: string;
  /** 開孔中心（mm，板面座標）；不含量測偏移 */
  x: number;
  y: number;
  /** 相對板面軸的旋轉（度）；90 度的倍數已反映在 L、W */
  rot: number;
  /** 開孔長寬（mm）與形狀 */
  L: number;
  W: number;
  round: boolean;
  /** 開孔面積（mm²） */
  apArea: number;
  /** 銅箔焊墊長寬（mm） */
  padL: number;
  padW: number;
  padRound: boolean;
  /** 該處鋼板厚度（µm） */
  thk: number;
  pos: PosBasis;
  size: SizeBasis;
  /** 機台體積 ÷（面積 × 高度 ÷ 鋼板厚度）的跨板平均；只有對不上時才有值 */
  odd: number | null;
}
export interface SimBlock {
  kind: "block";
  key: string;
  label: string;
  comp: string;
  group: string;
  x: number;
  y: number;
  /** 示意邊長（mm），不是零件尺寸 */
  side: number;
  /** 焊墊數 */
  n: number;
  thk: number;
  odd: number | null;
  /** 對不上的焊墊數 */
  nOdd: number;
}
export type SimItem = SimPad | SimBlock;

/** 一個項目在一片板上的數值；block 是該零件所有焊墊的平均與範圍 */
export interface SimValue {
  /** 體積 %、面積 %、高度 µm、高度 % */
  v: number;
  a: number;
  h: number;
  hp: number;
  dx: number;
  dy: number;
  /** 拉尖（µm），檔案有這一欄才有 */
  peak: number | null;
  hMin: number;
  hMax: number;
  vMin: number;
  vMax: number;
  codes: string[];
  /** 對應的量測列（單片時 pad 只有一列） */
  rows: Row[];
  /** 有量到的板數，以及其中超出規格的板數 */
  nBoards: number;
  badBoards: number;
}

/** 一顆零件 */
export interface SimComp { /** 身分鍵（連板含 figure 複合鍵，D1） */ key: string; label: string; comp: string; group: string; x: number; y: number; /** 焊墊數 */ pads: number; /** 在 items 的位置 */ items: number[]; odd: boolean; /** 對不上的焊墊，比值在每片板都相同（至少兩片） */ steady: boolean; thk: number }

export interface SimModel {
  items: SimItem[];
  byRow: Map<Row, number>;
  comps: SimComp[];
  /** items 的第幾項屬於哪顆零件 */
  compOf: number[];
  boards: string[];
  rowsOf: Map<string, Row[]>;
  /** 板面範圍（mm）：依項目位置推估，不是板框 */
  box: { x0: number; x1: number; y0: number; y1: number };
  count: { pads: number; measured: number; gerber: number; gerberPart: number; chip: number; grid: number; blocks: number; blockPads: number; noPos: number; sizeAssumed: number; sizeChip: number; odd: number; oddComps: number; /** 非圓非矩形、以矩形示意的焊墊數 */ shapeSimplified: number };
  /** 檔案有沒有這些欄位 */
  has: { offset: boolean; peak: boolean; bridge: boolean };
  /** 整個檔案的體積是不是由 面積 × 高度 算出 */
  derived: boolean;
  /** 比較對象的名稱：群組來自封裝時是「同封裝」；群組由位號字首等推得時是「同群組」。沒有封裝的單顆零件自成一組，不會被比較 */
  peer: "同封裝" | "同群組";
}

/** 位置與開孔由呼叫端（引擎）用既有函式解出，這裡不重寫優先順序 */
export interface PadGeom { x: number; y: number; rot: number; L: number; W: number; round: boolean; area: number; padL: number; padW: number; padRound: boolean; pos: PosBasis; size: SizeBasis; /** 已知形狀非圓非矩形，3D 以矩形示意 */ shapeSimplified?: boolean }
export interface SimDeps {
  /** 回傳焊墊幾何；"block"＝只有零件中心；null＝沒有位置 */
  geomOf(r: Row): PadGeom | "block" | null;
  thkOf(r: Row): number;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
/** 同一個焊墊在各板的固定比值偏離多少才算「對不上」 */
export const ODD_TOL = 0.01;
/** 這個比例以上的焊墊都符合 體積＝面積 × 高度，才認定體積是算出來的 */
export const DERIVED_SHARE = 0.9;
const DERIVED_TOL = 0.005;
const EDGE_MM = 4;

/** 體積 ÷（面積 × 高度 ÷ 鋼板厚度）；缺任一項為 NaN */
export function volumeRatio(r: Row, thk: number): number {
  if (!isNum(r.volume) || !isNum(r.area) || !isNum(r.height) || !(thk > 0) || !(r.area > 0) || !(r.height > 0)) return NaN;
  return (r.volume / 100) / ((r.area / 100) * (r.height / thk));
}
const median = (a: number[]) => { const s = a.slice().sort((p, q) => p - q), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const compOf = (r: Row) => (r.comp != null && r.comp !== "" ? String(r.comp) : r.pad);
const figOf = (r: Row) => (r.figure == null ? "" : String(r.figure));
const padId = (r: Row) => figOf(r) + "\0" + compOf(r) + "\0" + r.pad;
const compId = (r: Row) => figOf(r) + "\0" + compOf(r);
// D1：對外身分鍵與板面圖（detail.mts）同一格式，無子板維持原名稱
export const padKey = (r: Row): string => (figOf(r) ? JSON.stringify([figOf(r), "pad", r.pad]) : r.pad);
const compKey = (r: Row) => (figOf(r) ? JSON.stringify([figOf(r), "comp", compOf(r)]) : compOf(r));
const figLabel = (r: Row, name: string) => name + (figOf(r) ? ` · 子板 ${figOf(r)}` : "");

/** 身分鍵拆成子板與名稱；不是複合鍵時 figure 為 null（只有名稱，分不出子板） */
export function keyParts(key: string): { figure: string | null; name: string } {
  try {
    const a = JSON.parse(key) as unknown[];
    if (Array.isArray(a) && a.length === 3 && (a[1] === "pad" || a[1] === "comp")) return { figure: String(a[0]), name: String(a[2]) };
  } catch { /* 一般名稱 */ }
  return { figure: null, name: key };
}
/** 給人看的名稱（畫面與讀屏器不得露出複合鍵） */
export const keyLabel = (key: string): string => { const k = keyParts(key); return k.name + (k.figure ? ` · 子板 ${k.figure}` : ""); };
/** 統計頁帶來的是顯示名稱（padPosOf 的「焊墊 · 子板 n」） */
const isPos = (r: Row, key: string) => figLabel(r, r.pad) === key;
/** 這一列是不是鍵所指的焊墊或零件；鍵帶子板時子板也要相同 */
export const keyMatches = (key: string): ((r: Row) => boolean) => { const { figure, name } = keyParts(key); return (r) => ((r.pad === name || r.comp === name) && (figure == null || figOf(r) === figure)) || (figure == null && isPos(r, key)); };
/** 跨頁帶來的鍵在模型裡是哪一顆零件、哪個焊墊。先比對身分鍵；只有名稱時依目前的板找，沒有才取第一個同名的 */
export function linkedItem(m: SimModel, key: string, board: string | null): { comp: number; item: number | null } | null {
  const i = m.items.findIndex((x) => x.kind === "pad" && x.key === key);
  if (i >= 0) return { comp: m.compOf[i], item: i };
  const c = m.comps.findIndex((x) => x.key === key);
  if (c >= 0) return { comp: c, item: null };
  const { name } = keyParts(key), hit = keyMatches(key);
  let at: [Row, number] | null = null;
  for (const e of m.byRow) if (hit(e[0])) { at ||= e; if (board == null || e[0].board === board) { at = e; break; } }
  return at ? { comp: m.compOf[at[1]], item: m.items[at[1]].kind === "pad" && (at[0].pad === name || isPos(at[0], key)) ? at[1] : null } : null;
}

/** 找出體積和 面積 × 高度 對不上的焊墊。只有整個檔案的體積都是算出來的時候才有意義；體積另外量測的檔案本來就會有差異，不標 */
export function oddPads(rows: Row[], thkOf: (r: Row) => number): { derived: boolean; ratio: Map<string, number>; odd: Map<string, number>; steady: Set<string> } {
  const acc = new Map<string, { s: number; n: number; lo: number; hi: number }>();
  for (const r of rows) {
    const k = volumeRatio(r, thkOf(r));
    if (!Number.isFinite(k)) continue;
    const id = padId(r);
    let e = acc.get(id);
    if (!e) acc.set(id, (e = { s: 0, n: 0, lo: k, hi: k }));
    e.s += k; e.n++; e.lo = Math.min(e.lo, k); e.hi = Math.max(e.hi, k);
  }
  const ratio = new Map<string, number>();
  for (const [id, e] of acc) ratio.set(id, e.s / e.n);
  const med = median([...ratio.values()]);
  const odd = new Map<string, number>();
  let fit = 0;
  for (const k of ratio.values()) if (Math.abs(k / med - 1) <= DERIVED_TOL) fit++;
  const derived = ratio.size > 0 && fit / ratio.size >= DERIVED_SHARE;
  if (derived) for (const [id, k] of ratio) if (Math.abs(k / med - 1) > ODD_TOL) odd.set(id, k / med);
  const steady = new Set<string>();
  for (const id of odd.keys()) { const e = acc.get(id)!; if (e.n > 1 && e.hi - e.lo <= (2 * DERIVED_TOL * e.s) / e.n) steady.add(id); }
  return { derived, ratio, odd, steady };
}

export function buildSimModel(rows: Row[], deps: SimDeps): SimModel {
  const { derived, odd, steady } = oddPads(rows, deps.thkOf);
  const items: SimItem[] = [], index = new Map<string, number>(), byRow = new Map<Row, number>(), rowsOf = new Map<string, Row[]>();
  const count = { pads: 0, measured: 0, gerber: 0, gerberPart: 0, chip: 0, grid: 0, blocks: 0, blockPads: 0, noPos: 0, sizeAssumed: 0, sizeChip: 0, odd: 0, oddComps: 0, shapeSimplified: 0 };
  const has = { offset: false, peak: false, bridge: false };
  let peer: SimModel["peer"] = "同封裝";
  const cids: string[] = [], none = new Set<string>(), oddComp = new Set<string>(), drift = new Set<string>();
  for (const r of rows) {
    let list = rowsOf.get(r.board);
    if (!list) rowsOf.set(r.board, (list = []));
    list.push(r);
    if (isNum(r.offx) || isNum(r.offy)) has.offset = true;
    if (isNum(r.peaking)) has.peak = true;
    if (r.groupBasis === "prefix" || r.groupBasis === "other") peer = "同群組";
    if (isNum(r.bridgemargin) || isNum(r.bridgegap)) has.bridge = true;
    const id = padId(r);
    if (none.has(id)) continue;
    let i = index.get(id);
    if (i === undefined) {
      const g = deps.geomOf(r);
      if (!g) { none.add(id); count.noPos++; continue; }
      const thk = deps.thkOf(r), k = odd.get(id) ?? null;
      if (g === "block") {
        const cid = "block\0" + compId(r);
        i = index.get(cid);
        if (i === undefined) {
          i = items.length;
          index.set(cid, i); cids.push(compId(r));
          items.push({ kind: "block", key: compKey(r), label: figLabel(r, compOf(r)), comp: compOf(r), group: r.group, x: r.componentX as number, y: r.componentY as number, side: 1, n: 0, thk, odd: null, nOdd: 0 });
          count.blocks++;
        }
        const b = items[i] as SimBlock;
        b.n++; count.blockPads++;
        if (k != null) { b.nOdd++; b.odd = k; }
      } else {
        i = items.length; cids.push(compId(r));
        items.push({ kind: "pad", key: padKey(r), label: figLabel(r, r.pad), comp: compOf(r), group: r.group, x: g.x, y: g.y, rot: g.rot, L: g.L, W: g.W, round: g.round, apArea: g.area, padL: g.padL, padW: g.padW, padRound: g.padRound, thk, pos: g.pos, size: g.size, odd: k });
        count.pads++;
        if (g.pos === "measured") count.measured++; else if (g.pos === "gerber") count.gerber++; else if (g.pos === "gerber-part") count.gerberPart++; else if (g.pos === "chip") count.chip++; else count.grid++;
        if (g.size === "assumed") count.sizeAssumed++; else if (g.size === "chip") count.sizeChip++;
        if (g.shapeSimplified) count.shapeSimplified++;
      }
      index.set(id, i);
      if (k != null) { count.odd++; oddComp.add(compId(r)); if (!steady.has(id)) drift.add(compId(r)); }
    }
    byRow.set(r, i);
  }
  count.oddComps = oddComp.size;
  sizeBlocks(items);
  const { comps, compOf: compIdx } = compsOf(items, cids, drift);
  return { items, byRow, comps, compOf: compIdx, boards: [...rowsOf.keys()], rowsOf, box: boxOf(items), count, has, derived, peer };
}

// pad 項目的 key 是焊墊複合鍵，元件複合鍵由它換算（同 figure、level 改 comp、名稱改 comp）
const compKeyOfItem = (it: SimPad) => { try { const a = JSON.parse(it.key) as unknown[]; return Array.isArray(a) && a[1] === "pad" ? JSON.stringify([a[0], "comp", it.comp]) : it.comp; } catch { return it.comp; } };
const compLabelOfItem = (it: SimPad) => { try { const a = JSON.parse(it.key) as unknown[]; return Array.isArray(a) && a[1] === "pad" ? `${it.comp} · 子板 ${String(a[0])}` : it.comp; } catch { return it.comp; } };
function compsOf(items: SimItem[], cids: string[], drift: Set<string>): { comps: SimComp[]; compOf: number[] } {
  const at = new Map<string, number>(), comps: SimComp[] = [], idx: number[] = [], ext: { x0: number; x1: number; y0: number; y1: number }[] = [];
  items.forEach((it, i) => {
    let k = at.get(cids[i]);
    if (k === undefined) { at.set(cids[i], (k = comps.length)); comps.push({ key: it.kind === "block" ? it.key : compKeyOfItem(it), label: it.kind === "block" ? it.label : compLabelOfItem(it), comp: it.comp, group: it.group, x: 0, y: 0, pads: 0, items: [], odd: false, steady: !drift.has(cids[i]), thk: it.thk }); ext.push({ x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }); }
    const c = comps[k], e = ext[k];
    c.items.push(i); c.pads += it.kind === "pad" ? 1 : it.n; if (it.odd != null) c.odd = true;
    e.x0 = Math.min(e.x0, it.x); e.x1 = Math.max(e.x1, it.x); e.y0 = Math.min(e.y0, it.y); e.y1 = Math.max(e.y1, it.y);
    idx.push(k);
  });
  comps.forEach((c, k) => { c.x = (ext[k].x0 + ext[k].x1) / 2; c.y = (ext[k].y0 + ext[k].y1) / 2; });
  return { comps, compOf: idx };
}

/** 全板地形的柱寬（mm）：示意，不壓到隔壁零件 */
export function barSides(comps: SimComp[], want = 2.2): number[] {
  return comps.map((c, i) => {
    let near = Infinity;
    comps.forEach((o, k) => { if (k !== i) near = Math.min(near, Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y))); });
    return Math.max(0.6, Math.min(want, near * 0.85));
  });
}

/** 示意方塊的邊長：依焊墊數開根號放大，但不壓到隔壁零件；只表示「這裡有一顆」 */
function sizeBlocks(items: SimItem[]): void {
  for (const b of items) {
    if (b.kind !== "block") continue;
    let near = Infinity;
    for (const o of items) {
      if (o === b || o.comp === b.comp) continue;
      const reach = o.kind === "pad" ? Math.max(o.L, o.W) / 2 : 0;
      near = Math.min(near, Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) - reach);
    }
    const want = Math.min(12, 0.6 + 0.62 * Math.sqrt(b.n));
    b.side = Math.max(0.5, Math.min(want, Number.isFinite(near) ? near * 0.8 : want));
  }
}

function boxOf(items: SimItem[]) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const it of items) {
    const r = it.kind === "pad" ? Math.max(it.L, it.W) / 2 : it.side / 2;
    x0 = Math.min(x0, it.x - r); x1 = Math.max(x1, it.x + r); y0 = Math.min(y0, it.y - r); y1 = Math.max(y1, it.y + r);
  }
  if (!items.length) return { x0: 0, x1: 0, y0: 0, y1: 0 };
  return { x0: x0 - EDGE_MM, x1: x1 + EDGE_MM, y0: y0 - EDGE_MM, y1: y1 + EDGE_MM };
}

/** 選取的板上各項目的數值：一片板就是量測值，多片板是平均，最低～最高涵蓋所有選取的板。沒有高度或面積的項目為 null（不畫，另外計數） */
export function boardValues(m: SimModel, board: string | readonly string[], codesOf: (r: Row) => string[]): { vals: (SimValue | null)[]; missing: number } {
  const groups: Row[][] = m.items.map(() => []);
  for (const b of typeof board === "string" ? [board] : board) for (const r of m.rowsOf.get(b) || []) {
    const i = m.byRow.get(r);
    if (i !== undefined) groups[i].push(r);
  }
  let missing = 0;
  const vals = groups.map((rs) => {
    let ok = 0;
    const S = { v: 0, a: 0, h: 0, hp: 0, dx: 0, dy: 0 }, N = { v: 0, a: 0, h: 0, hp: 0, dx: 0, dy: 0 };
    let peak = -Infinity, hMin = Infinity, hMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    const put = (k: keyof typeof S, x: unknown) => { if (isNum(x)) { S[k] += x; N[k]++; } };
    const codes = new Set<string>(), seen = new Set<string>(), bad = new Set<string>();
    for (const r of rs) {
      const c = codesOf(r);
      seen.add(r.board);
      if (c.length) { bad.add(r.board); for (const q of c) codes.add(q); }
      if (!isNum(r.height) || !isNum(r.area)) continue;
      ok++;
      put("v", r.volume); put("a", r.area); put("h", r.height); put("hp", r.hpct); put("dx", r.offx); put("dy", r.offy);
      if (isNum(r.peaking)) peak = Math.max(peak, r.peaking);
      hMin = Math.min(hMin, r.height); hMax = Math.max(hMax, r.height);
      if (isNum(r.volume)) { vMin = Math.min(vMin, r.volume); vMax = Math.max(vMax, r.volume); }
    }
    if (!ok) { if (rs.length) missing++; return null; }
    const avg = (k: keyof typeof S) => (N[k] ? S[k] / N[k] : NaN);
    return {
      v: avg("v"), a: avg("a"), h: avg("h"), hp: avg("hp"), dx: avg("dx") || 0, dy: avg("dy") || 0, peak: peak > 0 ? peak : null,
      hMin, hMax, vMin: Number.isFinite(vMin) ? vMin : NaN, vMax: Number.isFinite(vMax) ? vMax : NaN,
      codes: [...codes], rows: rs, nBoards: seen.size, badBoards: bad.size,
    } satisfies SimValue;
  });
  return { vals, missing };
}

/* ── 全板地形與零件特寫 ─────────────────────────────────── */

export type TerrainMetric = "volume" | "height" | "area";
export const TERRAIN_METRICS: readonly TerrainMetric[] = ["volume", "height", "area"];
/** 和誰比：同封裝零件的平均，或規格目標 */
export type TerrainBase = "peer" | "target";
/** 同封裝至少幾顆才比較：顆數太少時平均值就是自己，差值沒有意義 */
export const PEER_MIN = 5;
/** 顏色到這個差距（目標的百分之幾）就用最深色 */
export const TERRAIN_FULL = 12;

export interface TerrainStat { /** 選取的板、這顆零件全部焊墊的平均 */ mean: number; /** 逐板平均的最低與最高 */ min: number; max: number; /** 同封裝零件的平均（含自己）；不到 PEER_MIN 顆為 null */ peer: number | null; target: number }
export interface TerrainCol {
  stats: Record<TerrainMetric, TerrainStat | null>;
  /** 目前項目的值減去比較基準；沒有基準或沒有值為 null */
  diff: number | null;
  /** 差值佔目標的百分比，柱高與顏色都用它，換項目時尺度相同 */
  rel: number | null;
}
export interface Terrain { cols: TerrainCol[]; metric: TerrainMetric; base: TerrainBase; /** 每個封裝有幾顆 */ peers: Map<string, number>; noPeer: number }

export function terrain(m: SimModel, boards: readonly string[], o: { metric: TerrainMetric; base: TerrainBase; targetOf(c: SimComp, metric: TerrainMetric): number }): Terrain {
  const nC = m.comps.length;
  const stat = {} as Record<TerrainMetric, { mean: Float64Array; min: Float64Array; max: Float64Array }>;
  for (const k of TERRAIN_METRICS) {
    const sum = new Float64Array(nC), n = new Float64Array(nC), min = new Float64Array(nC).fill(Infinity), max = new Float64Array(nC).fill(-Infinity);
    for (const b of boards) {
      const s1 = new Float64Array(nC), n1 = new Float64Array(nC);
      for (const r of m.rowsOf.get(b) || []) {
        const i = m.byRow.get(r), v = r[k];
        if (i === undefined || !isNum(v)) continue;
        s1[m.compOf[i]] += v; n1[m.compOf[i]]++;
      }
      for (let c = 0; c < nC; c++) if (n1[c]) { const q = s1[c] / n1[c]; sum[c] += s1[c]; n[c] += n1[c]; min[c] = Math.min(min[c], q); max[c] = Math.max(max[c], q); }
    }
    stat[k] = { mean: sum.map((q, c) => (n[c] ? q / n[c] : NaN)), min, max };
  }
  const peers = new Map<string, number>(), acc = new Map<string, Record<TerrainMetric, { s: number; n: number }>>();
  m.comps.forEach((c, i) => {
    peers.set(c.group, (peers.get(c.group) ?? 0) + 1);
    let e = acc.get(c.group);
    if (!e) acc.set(c.group, (e = { volume: { s: 0, n: 0 }, height: { s: 0, n: 0 }, area: { s: 0, n: 0 } }));
    for (const k of TERRAIN_METRICS) { const q = stat[k].mean[i]; if (Number.isFinite(q)) { e[k].s += q; e[k].n++; } }
  });
  let noPeer = 0;
  const cols = m.comps.map((c, i) => {
    const stats = {} as Record<TerrainMetric, TerrainStat | null>, e = acc.get(c.group) as Record<TerrainMetric, { s: number; n: number }>;
    for (const k of TERRAIN_METRICS) stats[k] = Number.isFinite(stat[k].mean[i]) ? { mean: stat[k].mean[i], min: stat[k].min[i], max: stat[k].max[i], peer: e[k].n >= PEER_MIN ? e[k].s / e[k].n : null, target: o.targetOf(c, k) } : null;
    const q = stats[o.metric], ref = q ? (o.base === "peer" ? q.peer : q.target) : null;
    if (q && o.base === "peer" && q.peer == null) noPeer++;
    const diff = q && ref != null ? q.mean - ref : null;
    return { stats, diff, rel: diff != null && q && q.target > 0 ? (diff / q.target) * 100 : null };
  });
  return { cols, metric: o.metric, base: o.base, peers, noPeer };
}

export interface PartPad { /** 身分鍵（連板含 figure，與板面圖同一格式） */ key: string; pad: string; mean: number; min: number; max: number; minBoard: string; maxBoard: string; badBoards: number; item: number }
export interface PartView { comp: number; pads: PartPad[]; trend: { board: string; mean: number; min: number; max: number }[]; badBoards: string[] }

/** 每顆零件在每片板的列；第一次用到才整理，之後點零件不必重掃全部量測列 */
const PART_ROWS = new WeakMap<SimModel, Map<string, Row[]>[]>();
function partRows(m: SimModel, comp: number): Map<string, Row[]> {
  let all = PART_ROWS.get(m);
  if (!all) {
    all = m.comps.map(() => new Map<string, Row[]>());
    for (const [r, i] of m.byRow) { const at = all[m.compOf[i]], l = at.get(r.board); if (l) l.push(r); else at.set(r.board, [r]); }
    PART_ROWS.set(m, all);
  }
  return all[comp];
}

/** 一顆零件：每個焊墊在選取的板上的平均、最低、最高，以及零件平均的逐板走勢 */
export function partView(m: SimModel, comp: number, boards: readonly string[], metric: TerrainMetric, codesOf: (r: Row) => string[]): PartView {
  const at = new Map<string, PartPad & { s: number; n: number }>(), trend: PartView["trend"] = [], badBoards: string[] = [], own = partRows(m, comp);
  for (const b of boards) {
    let s = 0, n = 0, lo = Infinity, hi = -Infinity, bad = false;
    for (const r of own.get(b) || []) {
      const i = m.byRow.get(r) as number;
      let p = at.get(r.pad);
      if (!p) at.set(r.pad, (p = { key: padKey(r), pad: r.pad, mean: NaN, min: Infinity, max: -Infinity, minBoard: "", maxBoard: "", badBoards: 0, item: i, s: 0, n: 0 }));
      if (codesOf(r).length) { p.badBoards++; bad = true; }
      const v = r[metric];
      if (!isNum(v)) continue;
      p.s += v; p.n++; s += v; n++;
      if (v < p.min) { p.min = v; p.minBoard = b; }
      if (v > p.max) { p.max = v; p.maxBoard = b; }
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    if (n) trend.push({ board: b, mean: s / n, min: lo, max: hi });
    if (bad) badBoards.push(b);
  }
  const pads = [...at.values()].filter((p) => p.n).map(({ s, n, ...p }) => ({ ...p, mean: s / n }));
  pads.sort((p, q) => p.pad.localeCompare(q.pad, "en", { numeric: true }));
  return { comp, pads, trend, badBoards };
}

/** 錫膏外形：平頂直邊。w、d 為 mm（圓形時 w＝d＝直徑），h 為 µm，vol 為 mm³ */
export function pasteShape(p: SimPad, v: Pick<SimValue, "a" | "h">): { w: number; d: number; h: number; area: number; vol: number } {
  const k = Math.sqrt(Math.max(v.a, 0) / 100), area = p.apArea * (Math.max(v.a, 0) / 100), h = Math.max(v.h, 0);
  return { w: p.L * k, d: p.W * k, h, area, vol: area * (h / 1000) };
}

/** 著色：和板面位置圖同一個算法，（值 − 目標）÷（0.6 × 規格半寬），夾在 −1 到 1 */
export function devOf(value: number, sp: Spec | null, fallbackTgt: number): number {
  if (!Number.isFinite(value)) return 0;
  const tgt = isNum(sp?.tgt) ? (sp?.tgt as number) : fallbackTgt;
  const lo = isNum(sp?.lsl) ? Math.abs(tgt - (sp?.lsl as number)) : NaN, hi = isNum(sp?.usl) ? Math.abs((sp?.usl as number) - tgt) : NaN;
  const span = Math.max(Number.isFinite(lo) ? lo : 0, Number.isFinite(hi) ? hi : 0) || Math.abs(tgt) * 0.25 || 1;
  return Math.max(-1, Math.min(1, (value - tgt) / (span * 0.6)));
}

export const SIM_STAMP = "依量測值模擬，非掃描影像";
export const POS_TEXT: Record<PosBasis, string> = {
  measured: "檔案的焊墊座標",
  gerber: "板面圖檔的焊墊位置",
  "gerber-part": "板面圖檔的零件焊墊，腳位順序未指定",
  chip: "由零件中心與標準封裝尺寸推估",
  grid: "沒有座標，依序排列",
};
export const SIZE_TEXT: Record<SizeBasis, string> = {
  file: "檔案或鋼板設定",
  gerber: "板面圖檔",
  chip: "由標準封裝尺寸推估",
  assumed: "沒有尺寸，以 0.7 mm 代替",
};

/** 開孔只畫逐焊墊 rect/round、外框只畫有焊墊的零件，整顆方塊（blocks）兩者都不涵蓋；開啟時圖例要揭露，否則回空字串 */
export function blockCoverageNote(blocks: number, aperture: boolean, outline: boolean): string {
  if (!blocks || (!aperture && !outline)) return "";
  const what = aperture && outline ? "鋼板開孔與零件外框" : aperture ? "鋼板開孔" : "零件外框";
  return `${what}未涵蓋整顆方塊零件（${blocks} 顆）`;
}

/** 畫面下方的推估說明，一項一句；沒有推估時為空陣列 */
export function simNotes(m: SimModel, missing: number): string[] {
  const c = m.count, out: string[] = [];
  if (c.grid) out.push(`${c.grid} 個焊墊沒有座標，依序排列，與實際板面位置不符`);
  if (c.chip) out.push(`${c.chip} 個焊墊的位置和尺寸由零件中心與標準封裝推估`);
  if (c.gerberPart) out.push(`${c.gerberPart} 個焊墊依板面圖檔的零件位置擺放，腳位順序未指定`);
  if (c.blocks) out.push(`${c.blocks} 顆零件（${c.blockPads} 個焊墊）沒有腳位座標，整顆畫成一塊，方塊大小是示意`);
  if (c.sizeAssumed) out.push(`${c.sizeAssumed} 個焊墊沒有尺寸，以 0.7 mm 代替`);
  if (c.shapeSimplified) out.push(`${c.shapeSimplified} 個非圓非矩形焊墊以矩形示意`);
  if (c.noPos) out.push(`${c.noPos} 個焊墊沒有任何座標，未畫出`);
  if (missing) out.push(`${missing} 個位置缺高度或面積，未畫出`);
  // D11：3D 實例上限降採樣須揭露原始/顯示（與 sim3d-scene 同一 sampleIndices，數量一致）
  const sampleNote = downsampleNote(m.items.length, sampleIndices(m.items.length, SIM3D_CAP).length, "個位置");
  if (sampleNote) out.push(`3D ${sampleNote}；不良零件仍以紅圈標示，未顯示位置可在不良清單選取`);
  const w = m.box.x1 - m.box.x0, d = m.box.y1 - m.box.y0;
  if (Math.max(w, d) > 1000) out.push(`板面 ${Math.round(w)} × ${Math.round(d)} mm，超過 1 公尺，座標單位可能有誤（例如 mil 被當成 mm），請檢查座標檔的單位設定`);
  return out;
}
