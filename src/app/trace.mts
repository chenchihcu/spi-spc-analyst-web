/* 應用層：分析前的製程資料（追溯資訊）。必填欄位沒填完不能開始分析；數量（片）不由人工填寫，一律取量測資料的板數（使用者 2026-12-22 要求）。 */
export interface TraceInfo {
  part: string;
  rev: string;
  side: string;
  stencil: string;
  workOrder: string;
  lot: string;
  date: string;
  time: string;
  qty: string;
}

export interface TraceField { key: keyof TraceInfo; label: string; required: boolean; type: "text" | "date" | "time" | "number"; /** 由量測資料算出，不能人工填寫 */ auto?: boolean }

export const TRACE_FIELDS: readonly TraceField[] = [
  { key: "part", label: "產品料號", required: true, type: "text" },
  { key: "rev", label: "版次", required: true, type: "text" },
  { key: "side", label: "面別", required: true, type: "text" },
  { key: "stencil", label: "鋼板厚度 µm", required: true, type: "number" },
  { key: "workOrder", label: "自訂工單號碼", required: true, type: "text" },
  { key: "lot", label: "批號", required: false, type: "text" },
  { key: "date", label: "量測日期", required: false, type: "date" },
  { key: "time", label: "量測時間", required: false, type: "time" },
  { key: "qty", label: "數量（片，依量測資料）", required: false, type: "number", auto: true },
];

export const EMPTY_TRACE: TraceInfo = { part: "", rev: "", side: "", stencil: "", workOrder: "", lot: "", date: "", time: "", qty: "" };

/** 鋼板厚度合理範圍（µm）；計算與畫面共用 */
export const STENCIL_MIN_UM = 30, STENCIL_MAX_UM = 300;
/** 製程資料的鋼板厚度文字 → µm；沒填、不是數字或超出範圍回 null */
export function stencilOf(t: TraceInfo): number | null {
  const n = t.stencil.trim() === "" ? NaN : Number(t.stencil);
  return n >= STENCIL_MIN_UM && n <= STENCIL_MAX_UM ? n : null;
}

export interface TraceCheck {
  required: number;
  filled: number;
  missing: string[];
  /** 有填但不能用的欄位說明 */
  invalid: string[];
  /** 數量的來源說明；還沒有量測資料時為 null */
  qtyNote: string | null;
  ready: boolean;
}

export function checkTrace(t: TraceInfo, boardsInData: number): TraceCheck {
  const req = TRACE_FIELDS.filter((f) => f.required);
  const missing = req.filter((f) => !t[f.key].trim()).map((f) => f.label);
  const invalid = t.stencil.trim() && stencilOf(t) == null ? [`鋼板厚度要在 ${STENCIL_MIN_UM}–${STENCIL_MAX_UM} µm`] : [];
  const qtyNote = boardsInData > 0 ? `數量 ${boardsInData} 片，依量測資料的板數自動算出` : null;
  return { required: req.length, filled: req.length - missing.length - invalid.length, missing, invalid, qtyNote, ready: !missing.length && !invalid.length && boardsInData > 0 };
}

/** 數量一律取量測資料的板數（沒有資料時留空），蓋掉任何人工或舊紀錄的值 */
export function withQty(t: TraceInfo, boardsInData: number): TraceInfo {
  return { ...t, qty: boardsInData > 0 ? String(boardsInData) : "" };
}

/** 追溯資訊列的文字；必填未填顯示「未填」，選填的量測日期與時間沒填就不列 */
export function traceLine(t: TraceInfo): string[] {
  const v = (s: string) => s.trim() || "未填";
  const when = `${t.date.trim()} ${t.time.trim()}`.trim();
  return [v(t.part), v(t.rev), v(t.side), `工單 ${v(t.workOrder)}`, ...(when ? [`量測 ${when}`] : []), t.qty.trim() ? `${t.qty.trim()} 片` : "數量待讀取"];
}

/** 雲端紀錄帶入的製程資料。紀錄有值的欄位鎖住不能改（與現行版從資料庫開啟相同），數量與沒記到的欄位由使用者補。 */
export interface RecordTraceSource { part: string; rev: string; side: string; lot: string; workOrder: string; measuredDate: string }

export function traceFromRecord(rec: RecordTraceSource, stencil: number | null): { trace: TraceInfo; locked: (keyof TraceInfo)[] } {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(rec.measuredDate.trim());
  const trace: TraceInfo = {
    ...EMPTY_TRACE,
    part: rec.part.trim(),
    rev: rec.rev.trim(),
    side: rec.side.trim(),
    lot: rec.lot.trim(),
    workOrder: rec.workOrder.trim(),
    date: m ? m[1] : "",
    time: m && m[2] ? m[2] : "",
    stencil: stencil != null && Number.isFinite(stencil) ? String(stencil) : "",
  };
  const locked = (["part", "rev", "side", "lot", "workOrder", "date", "time", "stencil"] as const).filter((k) => trace[k] !== "");
  return { trace, locked: [...locked] };
}
