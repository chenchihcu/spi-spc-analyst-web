// Server-side validation for RFC-SPI-COORD-20261023. Keep the raw file immutable.
import { autoMap, findCol, headerPlaceUnit, isWide, MEASURE_SIDE_COLS, normH, PLACE_COLS, placementSide, safeId, WIDE_KEY_COLS, wideRole } from './import-schema.mjs';

// 欄名、欄位選擇順序與面別判讀一律取自 import-schema.mjs（與 spi-spc.html 同一份）
const text = value => String(value ?? '').trim();
const id = value => safeId(text(value));

export function parseCsv(input) {
  let source;
  if (typeof input === 'string') source = input;
  else {
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(input); }
    catch { source = new TextDecoder('big5', { fatal: true }).decode(input); }
  }
  let inHeaderQuote = false; const counts = { ',': 0, '\t': 0, ';': 0 };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') { if (inHeaderQuote && source[i + 1] === '"') i++; else inHeaderQuote = !inHeaderQuote; }
    else if (!inHeaderQuote && (ch === '\n' || ch === '\r')) break;
    else if (!inHeaderQuote && ch in counts) counts[ch]++;
  }
  const delimiter = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  const out = []; let row = [], cell = '', quoted = false;
  const s = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      if (quoted && s[i + 1] === '"') { cell += '"'; i++; }
      else if (!quoted && cell !== '') throw new Error(`CSV 第 ${out.length + 1} 列引號格式錯誤`);
      else quoted = !quoted;
    } else if (!quoted && (ch === delimiter || ch === '\n' || ch === '\r')) {
      row.push(cell); cell = '';
      if (ch === delimiter) continue;
      out.push(row); row = [];
      if (ch === '\r' && s[i + 1] === '\n') i++;
    } else cell += ch;
  }
  if (quoted) throw new Error('CSV 引號未關閉');
  if (cell || row.length) { row.push(cell); out.push(row); }
  if (!out.length) throw new Error('檔案是空的');
  return { head: out[0], data: out.slice(1) };
}

function fail(code, error, detail = {}) { return { error, code, detail }; }

export function validatePlacement(table, { side, unit }) {
  if (!['TOP', 'BOT', 'BOTH'].includes(side)) return fail('side', '請選擇座標檔面別');
  if (!['mm', 'mil', 'inch'].includes(unit)) return fail('unit', '請選擇座標單位');
  const h = table.head, names = h.map(normH), col = key => findCol(names, PLACE_COLS[key]);
  const iRef = col('ref'), iX = col('x'), iY = col('y'), iSide = col('side');
  if (iRef < 0 || iX < 0 || iY < 0) return fail('columns', '座標檔需要位號（RefDes）與 X、Y 欄位');
  const declared = headerPlaceUnit(h);
  if (declared === 'conflict' || (declared && declared !== unit)) return fail('unit_conflict', '座標單位與欄名不一致', { declared, selected: unit });
  if (side === 'BOTH' && iSide < 0) return fail('side', '雙面座標檔必須有面別欄位');
  const seen = new Map(), items = [], k = unit === 'mil' ? 0.0254 : unit === 'inch' ? 25.4 : 1;
  for (let index = 0; index < table.data.length; index++) {
    const cells = table.data[index]; if (cells.every(c => !text(c))) continue;
    const line = index + 2, ref = id(cells[iRef]), sx = text(cells[iX]), sy = text(cells[iY]);
    const x = Number(sx), y = Number(sy);
    if (!ref || !sx || !sy || !Number.isFinite(x) || !Number.isFinite(y))
      return fail('incomplete', '上傳失敗：座標資料不完整', { line, columns: [!ref && 'RefDes', (!sx || !Number.isFinite(x)) && 'X', (!sy || !Number.isFinite(y)) && 'Y'].filter(Boolean) });
    const rowSide = iSide >= 0 ? placementSide(cells[iSide]) : side;
    if (!rowSide || (side !== 'BOTH' && rowSide !== side)) return fail('side', '上傳失敗：面別錯誤', { line, value: iSide >= 0 ? cells[iSide] : '', selected: side });
    const key = `${rowSide}\0${ref}`;
    if (seen.has(key)) return fail('duplicate_ref', '上傳失敗：重複位號', { side: rowSide, ref, lines: [seen.get(key), line] });
    seen.set(key, line);
    items.push({ ref, side: rowSide, x: x * k, y: y * k });
  }
  if (!items.length) return fail('empty', '座標檔沒有可用的位號與座標');
  const sides = [...new Set(items.map(i => i.side))];
  if (side === 'BOTH' && sides.length !== 2) return fail('side', '雙面座標檔必須同時包含 TOP 與 BOT');
  return { items, sides, unit, factor: k, declaredUnit: declared, formatVersion: 1 };
}

// 新登錄座標檔的板面尺寸守衛（只用於登錄，不用於讀取既有紀錄）。門檻與 spi-spc.html 的 placeSizeErr 相同
export const PLACE_SPAN_MAX_MM = 1000, PLACE_SPAN_MIN_MM = 5;
export function placementSizeError(items, unit) {
  if (!items || items.length < 2) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of items) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
  const w = x1 - x0, h = y1 - y0, span = Math.max(w, h);
  if (span > PLACE_SPAN_MAX_MM || span < PLACE_SPAN_MIN_MM)
    return fail('unit_size', `座標分布 ${w.toFixed(1)} × ${h.toFixed(1)} mm（依所選單位 ${unit} 換算），${span > PLACE_SPAN_MAX_MM ? `超過 ${PLACE_SPAN_MAX_MM}` : `小於 ${PLACE_SPAN_MIN_MM}`} mm，座標單位可能選錯，請確認後重新選擇單位`,
      { width: w, height: h, unit });
  return null;
}

const WIDE_SUMMARY_RE = /^(?:min|max|avg|average|mean|median|std|stdev|stddev|sd|total|sum|count|range|cp|cpk)\.?$/i;

export function validateWideMeasurement(table, side, placement) {
  if (!['TOP', 'BOT'].includes(side)) return fail('side', '量測檔必須選擇 TOP 或 BOT');
  const h = table.head, names = h.map(normH), iComp = findCol(names, WIDE_KEY_COLS.comp), iPad = findCol(names, WIDE_KEY_COLS.pad);
  if (iComp < 0 || iPad < 0) return fail('format', '量測檔缺少 Component ID 或 PAD ID');
  const roleCols = wideRoleCols(h);
  const boards = [...new Set(roleCols.map(x => x.n))].sort((a, b) => a - b);
  if (!boards.length || boards.some((n, i) => n !== i + 1)) return fail('format', '量測檔板序欄位必須由 1 開始且連續');
  const coords = new Set(placement.items.filter(i => i.side === side).map(i => i.ref));
  const other = new Set(placement.items.filter(i => i.side !== side).map(i => i.ref));
  const firstCol = role => roleCols.find(x => x.role === role && x.n === boards[0])?.i ?? -1;
  const firstHeight = firstCol('h'), firstVolume = firstCol('v'), firstArea = firstCol('a');
  const metricCols = new Map(boards.map(n => [n, roleCols.filter(x => x.n === n && x.role !== 'r').map(x => x.i)]));
  // 位號帶兩種以上子板字尾（U1_1、U1_2）時，子板是量測點識別的一部分（同前端 unpivotWide）
  const splitId = value => { const m = value.match(/^(.*?)_(\d+)$/); return m ? [m[1], m[2]] : [value, '']; };
  const useFig = new Set(table.data.map(row => splitId(id(row[iComp]))[1]).filter(Boolean)).size > 1;
  const missing = new Set(), wrongSide = new Set(), pointKeys = new Set(), padKeys = new Set(), boardsSeen = new Set(), refs = new Set();
  let hasData = false, sawBlank = false, skippedTailLine = 0;
  for (let index = 0; index < table.data.length; index++) {
    const row = table.data[index]; if (row.every(c => !text(c))) { if (hasData) sawBlank = true; continue; }
    const rawId = id(row[iComp]);
    const shiftedPad = !text(row[iPad]) && firstHeight >= 0 && /^\d{1,4}$/.test(text(row[firstHeight]))
      && (firstVolume < 0 || !text(row[firstVolume])) && (firstArea < 0 || !text(row[firstArea]));
    const pad = id(shiftedPad ? row[firstHeight] : row[iPad]);
    if (!pad && WIDE_SUMMARY_RE.test(rawId)) continue;
    if (!rawId && !pad && hasData && sawBlank) { if (!skippedTailLine) skippedTailLine = index + 2; continue; }
    const [ref, figure] = splitId(rawId);
    if (!ref || !pad) return fail('incomplete_measurement', '量測資料缺少 Component ID 或 PAD ID', { line: index + 2 });
    if (skippedTailLine) return fail('incomplete_measurement', '量測資料缺少 Component ID 或 PAD ID', { line: skippedTailLine });
    hasData = true; sawBlank = false;
    // 該板高度／體積／面積全部空白時，前端不建立量測點，計數也不算
    const measured = boards.filter(board => !(shiftedPad && board === 1) && metricCols.get(board).some(i => text(row[i])));
    if (!measured.length) continue;
    refs.add(ref);
    if (!coords.has(ref)) { missing.add(ref); if (other.has(ref)) wrongSide.add(ref); }
    for (const board of measured) {
      const unit = useFig && figure ? `${board}-${figure}` : `${board}`;
      const key = `${unit}\0${ref}\0${pad}`;
      if (pointKeys.has(key)) return fail('duplicate_point', '量測點重複', { line: index + 2, rawId, ref, pad, board });
      pointKeys.add(key); padKeys.add(`${ref}\0${pad}`); boardsSeen.add(unit);
    }
  }
  if (!pointKeys.size) return fail('empty', '量測檔沒有可用資料');
  return { boards: boardsSeen.size, missing: [...missing].sort(), wrongSide: [...wrongSide].sort(), points: pointKeys.size, pads: padKeys.size,
    measuredRefs: refs.size, coordRefsOnSide: coords.size, formatVersion: 1 };
}

export function validateGenericMeasurement(table, side, placement) {
  if (!['TOP', 'BOT'].includes(side)) return fail('side', '量測檔必須選擇 TOP 或 BOT');
  const h = table.head;
  const map = autoMap(h), at = key => map[key] ?? -1;
  const iRef = at('comp'), iPin = at('pin'), iPad = at('pad'), iBoard = at('board'), iPanel = at('panel'), iFigure = at('figure');
  const iSide = findCol(h.map(normH), MEASURE_SIDE_COLS);
  if (iRef < 0 || (iPad < 0 && iPin < 0) || (iBoard < 0 && iPanel < 0)) return fail('format', '通用量測檔需要元件位號、焊墊編號與板序欄位');
  const coords = new Set(placement.items.filter(i => i.side === side).map(i => i.ref));
  const other = new Set(placement.items.filter(i => i.side !== side).map(i => i.ref));
  const metricCols = ['volume', 'height', 'area', 'offx', 'offy'].map(at).filter(i => i >= 0);
  const missing = new Set(), wrongSide = new Set(), boards = new Set(), pointKeys = new Set(), padKeys = new Set(), refs = new Set();
  for (let index = 0; index < table.data.length; index++) {
    const row = table.data[index]; if (row.every(c => !text(c))) continue;
    if (metricCols.length && metricCols.every(i => !text(row[i]))) continue;
    const cell = i => (i >= 0 ? id(row[i]) : '');
    const ref = cell(iRef), pin = cell(iPin), padId = cell(iPad), panel = cell(iPanel), figure = cell(iFigure);
    // 焊墊與板號的組法同前端 buildRows
    const pad = pin ? `${ref}-${pin}` : !padId ? '' : padId.startsWith(ref) ? padId : `${ref}-${padId}`;
    let board = cell(iBoard);
    if (!board) board = panel && figure ? `${panel}-${figure}` : panel;
    else if (figure) board = `${board}-${figure}`;
    if (!ref || !pad || !board) return fail('incomplete_measurement', '量測資料缺少位號、焊墊編號或板序', { line: index + 2 });
    if (iSide >= 0 && placementSide(row[iSide]) !== side) return fail('side', '量測檔面別與上傳選擇不一致', { line: index + 2 });
    refs.add(ref);
    if (!coords.has(ref)) { missing.add(ref); if (other.has(ref)) wrongSide.add(ref); }
    const key = `${board}\0${ref}\0${pad}`;
    if (pointKeys.has(key)) return fail('duplicate_point', '量測點重複', { line: index + 2, ref, pad, board });
    pointKeys.add(key); padKeys.add(`${ref}\0${pad}`); boards.add(board);
  }
  if (!pointKeys.size) return fail('empty', '量測檔沒有可用資料');
  return { boards: boards.size, missing: [...missing].sort(), wrongSide: [...wrongSide].sort(), points: pointKeys.size, pads: padKeys.size,
    measuredRefs: refs.size, coordRefsOnSide: coords.size, formatVersion: 1 };
}

/* 橫排格式的「名稱＋板序號」欄。每個角色取一個欄名：與前端相同，優先取跨兩板以上者；單一板的檔案也認得 */
function wideRoleCols(head) {
  const found = new Map(); // 欄名 → { role, cols }
  head.forEach((h, i) => {
    const m = String(h).trim().match(/^(.*?\D)\s*(\d{1,3})$/), role = m && wideRole(m[1]);
    if (!role) return;
    if (!found.has(m[1])) found.set(m[1], { role, cols: [] });
    found.get(m[1]).cols.push({ i, role, n: Number(m[2]) });
  });
  const taken = new Map();
  for (const base of [...found.values()].sort((a, b) => (a.cols.length < 2) - (b.cols.length < 2)))
    if (!taken.has(base.role)) taken.set(base.role, base.cols);
  return [...taken.values()].flat();
}

export function validateMeasurement(table, side, placement) {
  const names = table.head.map(normH);
  const singleBoardWide = names.includes('componentid') && names.includes('padid') && wideRoleCols(table.head).some(x => x.role === 'h' || x.role === 'v' || x.role === 'a');
  return isWide(table.head) || singleBoardWide
    ? validateWideMeasurement(table, side, placement) : validateGenericMeasurement(table, side, placement);
}
