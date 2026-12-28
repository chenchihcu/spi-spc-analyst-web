/* 應用層：焊墊與元件的選取鍵（板面位置圖、原始資料、直方圖清單、散佈點與 3D 共用同一種）。
   連板的子板裡焊墊同名，鍵要含子板：JSON 的 [子板, "pad"｜"comp", 名稱]；沒有子板時就是名稱本身。
   位置圖只有元件座標時以元件為單位，3D 與清單選的是焊墊：findSpotRow 由任一種鍵找回量測列，再換成需要的那一種。 */
import type { Row } from "../domain/state.mjs";

export type SpotLevel = "pad" | "comp";
const figOf = (r: Row) => (r.figure == null ? "" : String(r.figure));
const keyOf = (r: Row, level: SpotLevel, name: string) => (figOf(r) ? JSON.stringify([figOf(r), level, name]) : name);
const compName = (r: Row) => (r.comp != null && r.comp !== "" ? String(r.comp) : r.pad);

export const padSpotKey = (r: Row): string => keyOf(r, "pad", r.pad);
export const compSpotKey = (r: Row): string => keyOf(r, "comp", compName(r));
export const spotKeyOf = (r: Row, level: SpotLevel): string => (level === "comp" ? compSpotKey(r) : padSpotKey(r));
/** 顯示名：有子板時附子板 */
export const spotLabel = (r: Row, name: string): string => name + (figOf(r) ? ` · 子板 ${figOf(r)}` : "");

/** 連板的焊墊統計以「焊墊 · 子板 n」為一個位置（padPosOf），名稱裡已經有子板 */
const isPosLabel = (r: Row, name: string) => figOf(r) !== "" && spotLabel(r, r.pad) === name;

/** 含子板的鍵拆開；名稱本身（沒有子板）回 null */
function parseSpot(key: string): { figure: string; level: SpotLevel; name: string } | null {
  if (!key.startsWith("[")) return null;
  try {
    const a = JSON.parse(key) as unknown[];
    return Array.isArray(a) && a.length === 3 && typeof a[0] === "string" && (a[1] === "pad" || a[1] === "comp") ? { figure: a[0], level: a[1], name: String(a[2]) } : null;
  } catch {
    return null;
  }
}
/** 子板片數不足、同名焊墊合併計算時，統計圖在提示裡多寫這一句 */
export const PANEL_HINT = "；同名焊墊在多個子板時，開離目標最遠的子板";
/** 鍵裡的名稱（不含子板），給說明文字與依位號查表用 */
export const spotName = (key: string): string => parseSpot(key)?.name ?? key;

/** 選取鍵對應的量測列：含子板的鍵只找那個子板；只有名稱時，選了板就先找那片板上的 */
export function findSpotRow(rows: Iterable<Row>, key: string, board: string | null = null): Row | undefined {
  const k = parseSpot(key);
  if (k) {
    for (const r of rows) if (figOf(r) === k.figure && (k.level === "pad" ? r.pad : compName(r)) === k.name) return r;
    return undefined;
  }
  let first: Row | undefined;
  for (const r of rows) {
    if (r.pad !== key && r.comp !== key && !isPosLabel(r, key)) continue;
    if (board == null || r.board === board) return r;
    first ??= r;
  }
  return first;
}

/**
 * 只有焊墊名稱的統計（焊墊 Ppk 排行、面積比、問題證據）換成選取鍵。名稱已含子板時就是那個位置；
 * 子板片數不足而合併時，名稱分不出是哪個子板：選平均離目標最遠的那個子板，畫面會寫出子板號。
 */
export function worstSpotKey(rows: Iterable<Row>, name: string, metric: string, target: number, board: string | null = null): string {
  if (parseSpot(name)) return name;
  const by = new Map<string, { r: Row; s: number; n: number }>();
  for (const r of rows) {
    if ((r.pad !== name && !isPosLabel(r, name)) || (board != null && r.board !== board)) continue;
    const f = figOf(r), v = r[metric];
    let e = by.get(f);
    if (!e) by.set(f, (e = { r, s: 0, n: 0 }));
    if (typeof v === "number" && Number.isFinite(v)) { e.s += v; e.n++; }
  }
  let best: Row | null = null, far = -Infinity;
  for (const e of by.values()) {
    const d = e.n && Number.isFinite(target) ? Math.abs(e.s / e.n - target) : -1;
    if (d > far) { far = d; best = e.r; }
  }
  return best ? padSpotKey(best) : name;
}
