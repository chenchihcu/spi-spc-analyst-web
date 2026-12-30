/* 新版面的讀檔層：量測檔位元組 → 量測列。不碰畫面；主執行緒與背景執行緒（calc-worker.mjs）用同一份。
   .xlsx 由瀏覽器的 DOMParser 解析，背景執行緒沒有它，所以 .xlsx 仍在主執行緒讀。 */
import { FIELDS, autoMap, buildRows, csvTable, guessOpts, isWide } from "../core/core.mjs";
import { decodeBytes, detectSide, unpivotWide, xlsxTable } from "../domain/measure-file.mjs";
import { placeCheckOf } from "../app/place-match.mts";
import { STENCIL_MAX_UM, STENCIL_MIN_UM } from "../app/trace.mts";

export const BASE_METRICS = ["volume", "height", "area", "offx", "offy"];
/** 逗號含糊時使用者選的意思（comma＝小數點、dot＝千分位）；沒選就是 auto，由 buildRows 判斷或丟 code="decimal_sep" */
const decOpt = (d) => (d === "comma" || d === "dot" ? { decimalSep: d } : {});
export const thkOk = (t) => Number.isFinite(t) && t >= STENCIL_MIN_UM && t <= STENCIL_MAX_UM;
export const isXlsx = (name) => /\.xlsx$/i.test(name || "");
const bufOf = (u8) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length);

/** 原始檔位元組 → 表格（.xlsx 或文字檔），與現行版開啟資料庫紀錄相同 */
export async function tableOf(name, bytes) {
  return isXlsx(name) ? (await xlsxTable(bufOf(bytes))).tab : csvTable(decodeBytes(bytes));
}

/** 量測檔位元組 → 量測列（opt 見 rowsFromTable） */
export async function readRows(bytes, opt) {
  const raw = await tableOf(opt.name, bytes);
  try {
    return rowsFromTable(raw, opt);
  } catch (e) {
    // 欄名認不得而讀不到量測值：請使用者自己指定欄位
    if (e instanceof Error && !e.code && !isWide(raw.head) && /找不到數值欄位|沒有讀到量測資料/.test(e.message)) e.code = "columns";
    throw e;
  }
}

/* 幾何焊墊清單裡帶尺寸的項目（物件）與使用者補填的開孔，整理成 unpivotWide 的 apertures 對照表（鍵：位號或封裝） */
export function apertureMapOf(geometryPads, apertures) {
  const out = {};
  if (Array.isArray(geometryPads)) for (const g of geometryPads) {
    if (!g || typeof g !== "object") continue;
    const key = g.pkg || g.package || g.group || g.ref || g.refdes || g.comp || g.pad;
    const L = Number(g.apL ?? g.L ?? g.w), W = Number(g.apW ?? g.W ?? g.d);
    if (key && L > 0 && W > 0) out[String(key)] = { L, W };
  }
  if (apertures && typeof apertures === "object") for (const [k, v] of Object.entries(apertures)) {
    const L = Number(v && (v.L ?? v.apL ?? v.w)), W = Number(v && (v.W ?? v.apW ?? v.d));
    if (L > 0 && W > 0) out[k] = { L, W };
  }
  return out;
}
/**
 * 量測表格 → 量測列。換算順序與現行版「從資料庫開啟並套用」相同：
 * 加工廠橫排（振順豐 mm、立榮 %）依座標檔與鋼板厚度轉直排，再自動對應欄位、建立量測列。
 * 橫排缺鋼板厚度時拋出 code="stencil"，高度欄沒標單位時拋出 code="height_unit"，日期分不清日與月時拋出 code="date_order"，
 * 由畫面請使用者補填後重試，不自行決定。
 */
export function rowsFromTable(raw, { name, side: sel, vendor, thk, place, heightUnit, decimalSep, dateOrder, columns, aperture, geometryPads, apertures }) {
  const side = sel === "TOP" || sel === "BOT" ? { side: sel, sideSrc: "select" } : (detectSide(name) ? { side: detectSide(name), sideSrc: "file" } : { side: "" });
  const wide = isWide(raw.head), hasMm = wide && raw.head.some((h) => /\(mm\)/i.test(h));
  const zsf = vendor === "zsf" || (wide && hasMm), lirong = !zsf && (vendor === "lirong" || wide);
  let tab = raw, conv = null;
  if (zsf || lirong) {
    if (!thkOk(thk)) throw Object.assign(new Error(`橫排格式要有鋼板厚度才能換算，請輸入鋼板厚度（${STENCIL_MIN_UM}–${STENCIL_MAX_UM} µm）`), { code: "stencil" });
    const res = unpivotWide(raw, { ...side, place, stencil: thk, ...(zsf ? { st: { aperture: aperture || { groups: {} } }, apertures: apertureMapOf(geometryPads, apertures) } : {}) });
    tab = res.tab;
    conv = res.info;
  }
  // 手動欄位對應只用在直排檔；加工廠橫排由上面的轉換決定欄位
  const auto = autoMap(tab.head), manual = columns && !conv ? columns : null;
  const map = manual ? Object.fromEntries(Object.entries(manual.map).filter(([k, i]) => FIELDS.some((f) => f[0] === k) && Number.isInteger(i) && i >= 0 && i < tab.head.length)) : auto;
  const mo = (manual && manual.opts) || {};
  const opts = { ...guessOpts(tab.head, map), dateFormat: "auto", dupMode: "last", groupFallback: "comp", ...mo, ...(dateOrder === "DMY" || dateOrder === "MDY" ? { dateFormat: dateOrder } : {}), side: (conv && conv.side) || side.side || "", place, ...decOpt(decimalSep) };
  if (map.height != null && opts.heightUnit === "unknown") {
    if (heightUnit === "um" || heightUnit === "mm") opts.heightUnit = heightUnit;
    else throw Object.assign(new Error("高度欄沒有標單位，請選 µm 或 mm"), { code: "height_unit" });
  }
  const res = buildRows(tab, map, opts, 5);
  if (!res.rows.length) throw new Error("檔案裡沒有讀到量測資料");
  if (res.info.ambiguousDate) throw Object.assign(new Error(res.read.dateConflict ? `日期格式不一致（同時出現「${res.read.dateConflict.join("」與「")}」），請選日期順序` : `日期「${res.read.ambiguousSample}」分不清哪個是日、哪個是月，請選日期順序`), { code: "date_order" });
  const hu = conv && conv.hPct ? "um" : res.info.heightUnit;
  const metrics = (res.metrics && res.metrics.length ? res.metrics : BASE_METRICS).filter((k) => hu === "um" || (k !== "height" && k !== "hpct"));
  // 有套用座標檔時，記下位號對應結果（載入頁的燈號用）
  const placeCheck = place ? placeCheckOf(res.info && res.info.place, opts.side) : null;
  const readNotes = readNotesOf({ ...res.info, ...res.read }, tab.head);
  if (manual) readNotes.unshift(columnNote(tab.head, auto, map));
  return { rows: res.rows, metrics, heightUnit: hu, hPct: !!(conv && conv.hPct), placeCheck, readNotes };
}

/** 手動對應和系統自動辨識差在哪裡；載入頁與報告都列出，之後看得出數值取自哪一欄 */
function columnNote(head, auto, map) {
  const diff = FIELDS.filter(([k]) => auto[k] !== map[k]).map(([k, l]) => (map[k] == null ? `${l}不使用` : `${l}用「${head[map[k]] || `第 ${map[k] + 1} 欄`}」`));
  return diff.length ? `對應：手動指定欄位——${diff.join("、")}` : "對應：手動確認過欄位，與系統自動辨識相同";
}

/** 量測檔有哪些欄位：標題、前 3 個有值的內容、系統自動辨識的對應與單位（手動欄位對應的畫面用） */
export async function columnsOf(name, bytes) {
  const t = await tableOf(name, bytes), map = autoMap(t.head), head = t.head.map((h) => String(h ?? ""));
  const samples = head.map((_, i) => { const out = []; for (let r = 0; r < t.data.length && r < 200 && out.length < 3; r++) { const v = String(t.data[r][i] ?? "").trim(); if (v) out.push(v.slice(0, 24)); } return out; });
  return { head, samples, rows: t.data.length, wide: isWide(t.head), map, opts: { ...guessOpts(t.head, map), dateFormat: "auto", dupMode: "last", groupFallback: "comp" }, fields: FIELDS.map(([key, label]) => ({ key, label })) };
}

/** 讀檔時略過、覆蓋或推定了什麼（載入頁與報告都列出）；資料完整時是空陣列 */
function readNotesOf(info, head) {
  const n = (v) => v.toLocaleString("zh-Hant"), out = [], bad = info.unparsed;
  if (info.skippedRows) out.push(`略過：${n(info.skippedRows)} 筆沒有任何量測值（空白或不是數字），沒有讀入，也不算進不良 PPM`);
  if (bad.length) {
    const cols = [...new Set(bad.map((x) => String(x.colName ?? "").trim() || x.col))].slice(0, 3).join("、");
    out.push(`略過：${n(bad.length)} 格不是數字，當作沒有量到（欄位 ${cols}；例：「${String(bad[0].val).trim().slice(0, 20)}」）`);
  }
  // 覆蓋分開歸因：沒有焊墊編號被蓋掉的、同一焊墊重複被蓋掉的，各計各的，不把全部算給沒有編號
  if (info.dupNoPadRows) out.push(`覆蓋：沒有焊墊編號，同一元件的多個焊墊分不開，只留最後一筆，${n(info.dupNoPadRows)} 筆沒有使用`);
  if (info.dupPadRows) out.push(`覆蓋：同一片板的同一焊墊重複，只留最後一筆，${n(info.dupPadRows)} 筆沒有使用`);
  if (info.badDates) out.push(`略過：${n(info.badDates)} 筆日期／時刻無效（例如 2 月 30 日、13 月、25 時），該筆不採用時間、先後排序不含它`);
  if (info.badDateFmt) out.push(`略過：${n(info.badDateFmt)} 筆日期／時刻的格式不支援，請改成 2026-12-01 或 1-Dec-2026 這類寫法；該筆不採用時間、先後排序不含它`);
  if (info.midnight) out.push("推定：只有時間沒有日期，依最長的停頓判斷跨過午夜，之後的板排在後面");
  if (info.noBoardCol) out.push(`推定：沒有板號欄，依焊墊重複的順序推定為 ${n(info.boards)} 片板，板間比較與趨勢只能參考`);
  if (info.renamedGroups && info.renamedGroups.length) out.push(`改名：${info.renamedGroups.map((x) => `群組「${x.from}」與全部元件哨兵同名，改為「${x.to}」`).join("；")}，不與原有群組合併`);
  if (info.guessedVolume != null) out.push(`推定：找不到體積、高度、面積的欄名，把「${info.guessedVolume}」欄當成體積；共 ${head.length} 欄`);
  return out;
}
