/* 應用層：分析前的製程資料（追溯資訊）。必填欄位沒填完不能開始分析；數量與檔案板數不一致時提醒。 */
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

export interface TraceField { key: keyof TraceInfo; label: string; required: boolean; type: "text" | "date" | "time" | "number" }

export const TRACE_FIELDS: readonly TraceField[] = [
  { key: "part", label: "產品料號", required: true, type: "text" },
  { key: "rev", label: "版次", required: true, type: "text" },
  { key: "side", label: "面別", required: true, type: "text" },
  { key: "stencil", label: "鋼板厚度 µm", required: true, type: "number" },
  { key: "workOrder", label: "自訂工單號碼", required: true, type: "text" },
  { key: "lot", label: "批號", required: false, type: "text" },
  { key: "date", label: "量測日期", required: true, type: "date" },
  { key: "time", label: "量測時間", required: true, type: "time" },
  { key: "qty", label: "數量（片）", required: true, type: "number" },
];

export const EMPTY_TRACE: TraceInfo = { part: "", rev: "", side: "", stencil: "", workOrder: "", lot: "", date: "", time: "", qty: "" };

export interface TraceCheck {
  required: number;
  filled: number;
  missing: string[];
  /** 數量與檔案板數不同時的提醒；沒有資料或數量未填時為 null */
  qtyNote: string | null;
  ready: boolean;
}

export function checkTrace(t: TraceInfo, boardsInData: number): TraceCheck {
  const req = TRACE_FIELDS.filter((f) => f.required);
  const missing = req.filter((f) => !t[f.key].trim()).map((f) => f.label);
  const qty = Number(t.qty);
  let qtyNote: string | null = null;
  if (boardsInData > 0 && t.qty.trim()) {
    qtyNote = Number.isFinite(qty) && qty === boardsInData
      ? `數量 ${qty} 片，檔案讀到 ${boardsInData} 片板`
      : `數量填 ${t.qty} 片，檔案讀到 ${boardsInData} 片板，請確認`;
  }
  return { required: req.length, filled: req.length - missing.length, missing, qtyNote, ready: missing.length === 0 && boardsInData > 0 };
}

/** 追溯資訊列的文字；未填的欄位顯示「未填」 */
export function traceLine(t: TraceInfo): string[] {
  const v = (s: string) => s.trim() || "未填";
  return [v(t.part), v(t.rev), v(t.side), `工單 ${v(t.workOrder)}`, `${v(t.date)} ${t.time.trim()}`.trim(), t.qty.trim() ? `${t.qty.trim()} 片` : "數量未填"];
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
