/* 應用層：存在這台瀏覽器的欄位對應。格式與舊版「機台格式設定檔」相同（localStorage「spi-profiles」：
   [{ name, cols: { 系統欄位: 欄名 }, opts }]），以前存的可以直接用。 */
export interface ColumnProfile { name: string; cols: Record<string, string>; opts: Record<string, string> }
const KEY = "spi-profiles";
type Store = Pick<Storage, "getItem" | "setItem">;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strings = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")) : {});

export function readProfiles(store: Store): ColumnProfile[] {
  try {
    const a: unknown = JSON.parse(store.getItem(KEY) || "[]");
    if (!Array.isArray(a)) return [];
    return a.filter((p) => isObj(p) && typeof p.name === "string" && isObj(p.cols)).map((p) => ({ name: p.name, cols: strings(p.cols), opts: strings(p.opts) }));
  } catch {
    return []; // 瀏覽器不給用儲存空間或內容損壞：當作沒有存過
  }
}
/** 同名取代；瀏覽器不給存時拋出錯誤，由畫面說明 */
export function saveProfile(store: Store, p: ColumnProfile): ColumnProfile[] {
  const next = [...readProfiles(store).filter((x) => x.name !== p.name), p];
  store.setItem(KEY, JSON.stringify(next));
  return next;
}
export function deleteProfile(store: Store, name: string): ColumnProfile[] {
  const next = readProfiles(store).filter((x) => x.name !== name);
  store.setItem(KEY, JSON.stringify(next));
  return next;
}
/** 這份檔案有存的每一個欄名才能用；回傳系統欄位 → 第幾欄 */
export function profileMap(p: ColumnProfile, head: string[]): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(p.cols)) {
    const i = head.indexOf(n);
    if (i < 0) return null;
    out[k] = i;
  }
  return Object.keys(out).length ? out : null;
}
