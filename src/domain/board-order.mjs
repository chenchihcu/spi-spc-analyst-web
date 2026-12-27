/* 板序：由整個檔案一次決定，所有群組、項目與範圍共用（驗收第 7 項）。
   各計算以「板號第一次出現的順序」當板序，所以只要量測列照板序排好，任何篩選後的順序都一致；
   以前沒有排，第一個焊墊缺第 3 片時，第 3 片會被排到最後。 */

/** 板號都是同一種「前綴＋數字＋後綴」時回傳數字，否則 null（序號不能猜大小） */
function numbered(boards) {
  let head = null;
  const out = new Map();
  for (const b of boards) {
    const m = /^(\D*)(\d+)(\D*)$/.exec(b);
    if (!m || (head != null && head !== m[1] + "\0" + m[3])) return null;
    head = m[1] + "\0" + m[3];
    out.set(b, Number(m[2]));
  }
  return out;
}

/** 整個檔案的板序：先滿足每個焊墊自己的先後；分不出先後時，連號依數字、其他依第一次出現。互相矛盾時依第一次出現 */
function fileOrder(rows) {
  const first = new Map(), last = new Map(), next = new Map(), indeg = new Map(), seen = new Set();
  for (const r of rows) {
    const b = String(r.board);
    if (!first.has(b)) { first.set(b, first.size); next.set(b, new Set()); indeg.set(b, 0); }
    const cell = `${r.pad}\0${b}`;
    if (seen.has(cell)) continue;
    seen.add(cell);
    const p = last.get(r.pad);
    if (p !== undefined && !next.get(p).has(b)) { next.get(p).add(b); indeg.set(b, indeg.get(b) + 1); }
    last.set(r.pad, b);
  }
  const boards = [...first.keys()], num = numbered(boards), key = (b) => (num ? num.get(b) : first.get(b));
  const ready = boards.filter((b) => !indeg.get(b)), out = [];
  while (ready.length) {
    let k = 0;
    for (let i = 1; i < ready.length; i++) if (key(ready[i]) < key(ready[k])) k = i;
    const b = ready.splice(k, 1)[0];
    out.push(b);
    for (const n of next.get(b)) { indeg.set(n, indeg.get(n) - 1); if (!indeg.get(n)) ready.push(n); }
  }
  return out.length === boards.length ? out : boards;
}

/** 有量測時間就依每片板最早的時間排；沒有時間的板留在檔案裡前一片板的後面 */
function boardOrder(rows) {
  const base = fileOrder(rows), t = new Map();
  for (const r of rows) if (Number.isFinite(r.ts)) { const b = String(r.board); if (!(t.get(b) <= r.ts)) t.set(b, r.ts); }
  if (!t.size) return base;
  let prev = -Infinity;
  const at = base.map((b) => (prev = t.has(b) ? t.get(b) : prev));
  return base.map((b, i) => [b, at[i], i]).sort((a, c) => (a[1] === c[1] ? a[2] - c[2] : a[1] < c[1] ? -1 : 1)).map((x) => x[0]);
}

/** 每個焊墊在每片板都有全部項目、且順序都相同：怎麼篩選板序都對，不必重排 */
function complete(rows, rank, metrics) {
  const n = rank.size, at = new Map();
  for (const r of rows) {
    const k = rank.get(String(r.board)), p = at.get(r.pad) ?? 0;
    if (k !== p || metrics.some((m) => r[m] == null)) return false;
    at.set(r.pad, k + 1);
  }
  for (const v of at.values()) if (v !== n) return false;
  return true;
}

/** 依板序排好的量測列（同一片板內維持原順序）。資料完整時回傳原陣列，結果逐位元不變；group＝一律讓同一片板的列相鄰 */
export function orderRows(rows, metrics, group = false) {
  const order = boardOrder(rows), rank = new Map(order.map((b, i) => [b, i]));
  if (!group && complete(rows, rank, metrics)) return rows;
  let sorted = true;
  for (let i = 1; i < rows.length && sorted; i++) sorted = rank.get(String(rows[i - 1].board)) <= rank.get(String(rows[i].board));
  if (sorted) return rows;
  const bins = order.map(() => []);
  for (const r of rows) bins[rank.get(String(r.board))].push(r);
  return bins.flat();
}

const DAY_MS = 86400000;
/** 只有時間沒有日期：一天 24 小時裡最長的空檔當作一批的起點，空檔之前的時間算隔天。有調整時回傳 true（直接改 ts） */
export function unwrapMidnight(rows) {
  const ts = [...new Set(rows.map((r) => r.ts).filter((t) => Number.isFinite(t)))].sort((a, b) => a - b);
  if (ts.length < 2) return false;
  let gap = DAY_MS - (ts[ts.length - 1] - ts[0]), start = 0;
  for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > gap) { gap = ts[i] - ts[i - 1]; start = i; }
  if (!start) return false;
  for (const r of rows) if (Number.isFinite(r.ts) && r.ts < ts[start]) r.ts += DAY_MS;
  return true;
}
