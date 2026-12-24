/* 展示層：所有一覽表點欄名排序（使用者 2026-12-22 要求「所有的一覽表增加排序功能」）。
   做法：在 document 上統一處理表頭點擊，依該欄文字排序 tbody 的列；React 之後重畫表格時，用 MutationObserver 重新套用同一個排序。
   不排序：沒有 thead 的表（例如左欄是名稱的 kv 表）、標了 data-nosort 的表（例如相關矩陣，列與欄要對齊）。
   class="all" 或 data-pin 的列（例如「全部」合計列）固定在最上面。 */

type Dir = "asc" | "desc";
interface SortState { col: number; dir: Dir; obs: MutationObserver | null; busy: boolean }
const STATE = new WeakMap<HTMLTableElement, SortState>();

/** 以年月日開頭的文字（可接時:分:秒）→ 可比較大小的數字 yyyymmddhhmmss；不是日期回傳 null */
function dateKey(raw: string): number | null {
  const m = raw.match(/^(\d{4})[/.\-年]\s?(\d{1,2})[/.\-月]\s?(\d{1,2})日?(?:[\sT,，]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map((x) => Number(x || 0));
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return ((((y * 100 + mo) * 100 + d) * 100 + (h % 24)) * 100 + mi) * 100 + s;
}

/** 儲存格的排序值：日期依先後；有輸入框就用輸入值；能讀成數字就用數字（去掉千分位、%、單位與正負號以外的符號），否則用文字 */
export function cellKey(cell: Element | undefined): { n: number; s: string } {
  if (!cell) return { n: NaN, s: "" };
  const inp = cell.querySelector("input,select") as HTMLInputElement | HTMLSelectElement | null;
  const raw = (inp ? inp.value : cell.textContent || "").trim();
  const t = dateKey(raw);
  if (t !== null) return { n: t, s: raw };
  const m = raw.replace(/,/g, "").match(/^[<>≤≥~約]?\s*([-+−]?\d+(?:\.\d+)?(?:e[-+]?\d+)?)/i);
  const n = m ? Number(m[1].replace("−", "-")) : NaN;
  return { n, s: raw };
}

/** 比較兩個排序值：數字在前且由小到大，空白與「—」永遠排最後 */
export function compareKeys(a: { n: number; s: string }, b: { n: number; s: string }, dir: Dir): number {
  const blank = (k: { n: number; s: string }) => k.s === "" || k.s === "—" || k.s === "-";
  if (blank(a) !== blank(b)) return blank(a) ? 1 : -1;
  const na = Number.isFinite(a.n), nb = Number.isFinite(b.n);
  let c: number;
  if (na && nb) c = a.n - b.n;
  else if (na !== nb) c = na ? -1 : 1;
  else c = a.s.localeCompare(b.s, "zh-Hant", { numeric: true });
  return dir === "asc" ? c : -c;
}

function headerCells(table: HTMLTableElement): HTMLTableCellElement[] {
  const row = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
  return row ? Array.from(row.cells) : [];
}

/** 依目前狀態排序表格的第一個 tbody；回傳是否有動到 DOM */
function applySort(table: HTMLTableElement): boolean {
  const st = STATE.get(table);
  const body = table.tBodies[0];
  if (!st || !body) return false;
  const rows = Array.from(body.rows);
  const pinned = rows.filter((r) => r.classList.contains("all") || r.hasAttribute("data-pin"));
  const rest = rows.filter((r) => !pinned.includes(r));
  // 有合併儲存格的列（說明列、展開列）不排序，維持原位置以免拆散
  if (rest.some((r) => Array.from(r.cells).some((c) => c.colSpan > 1))) return false;
  const keyed = rest.map((r, i) => ({ r, i, k: cellKey(r.cells[st.col]) }));
  keyed.sort((a, b) => compareKeys(a.k, b.k, st.dir) || a.i - b.i);
  const want = [...pinned, ...keyed.map((x) => x.r)];
  if (want.every((r, i) => body.rows[i] === r)) return false;
  st.busy = true;
  for (const r of want) body.appendChild(r);
  st.busy = false;
  return true;
}

function markHeaders(table: HTMLTableElement) {
  const st = STATE.get(table);
  headerCells(table).forEach((th, i) => {
    th.classList.add("sortable");
    if (st && st.col === i) th.setAttribute("aria-sort", st.dir === "asc" ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
}

function sortable(table: HTMLTableElement | null): table is HTMLTableElement {
  return !!table && !table.hasAttribute("data-nosort") && !!table.tHead && table.tBodies.length > 0;
}

/** 點表頭：第一次由小到大，再點一次由大到小 */
function sortBy(table: HTMLTableElement, col: number) {
  const old = STATE.get(table);
  const dir: Dir = old && old.col === col && old.dir === "asc" ? "desc" : "asc";
  const st: SortState = old ? { ...old, col, dir } : { col, dir, obs: null, busy: false };
  STATE.set(table, st);
  if (!st.obs && typeof MutationObserver !== "undefined") {
    // React 重畫表格（換範圍、換項目）後，再套一次同一個排序
    st.obs = new MutationObserver(() => {
      const cur = STATE.get(table);
      if (!cur || cur.busy || !table.isConnected) return;
      applySort(table);
      markHeaders(table);
    });
    st.obs.observe(table, { childList: true, subtree: true, characterData: true });
  }
  applySort(table);
  markHeaders(table);
}

/** 掛在 document 上：點任何一覽表的表頭即可排序；Enter／空白鍵也可以 */
export function installSortableTables(doc: Document = document) {
  const handle = (target: EventTarget | null) => {
    const th = target instanceof Element ? (target.closest("thead th") as HTMLTableCellElement | null) : null;
    if (!th || th.closest("[data-nosort]")) return false;
    if (th.querySelector("input,select,button")) return false;
    const table = th.closest("table") as HTMLTableElement | null;
    if (!sortable(table)) return false;
    const col = headerCells(table).indexOf(th);
    if (col < 0) return false;
    sortBy(table, col);
    return true;
  };
  doc.addEventListener("click", (e) => { handle(e.target); });
  doc.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && handle(e.target)) e.preventDefault();
  });
  // 讓表頭可以用鍵盤聚焦
  const tag = () => doc.querySelectorAll("table:not([data-nosort]) thead th:not([tabindex])").forEach((th) => {
    if (!th.querySelector("input,select,button")) { th.setAttribute("tabindex", "0"); th.classList.add("sortable"); }
  });
  if (typeof MutationObserver !== "undefined" && doc.body) new MutationObserver(tag).observe(doc.body, { childList: true, subtree: true });
  tag();
}
