/* 展示層：回合附帶資料、讀檔提問與常數（App 與載入頁共用） */
import type { TraceInfo } from "../app/trace.mts";
import { EMPTY_TRACE } from "../app/trace.mts";
import type { Run, PlaceRes, ReadOpt } from "./engine.mjs";
import type { SavedSpec, CloudRecord } from "./cloud.mts";
import type { RunSource } from "./exports.tsx";

export interface RunMeta {
  trace: TraceInfo;
  locked: (keyof TraceInfo)[];
  notes: string[];
  /** 雲端紀錄開啟的回合：來源紀錄（匯出前核對狀態、逐板統計的工單）與實際套用的座標檔 */
  src?: RunSource | null;
  place?: { part: string; rev: string } | null;
  /** 紀錄存檔時保存的料號規格；有保存才能在「存檔時」與「目前預設」之間切換 */
  saved?: SavedSpec | null;
}
export const NO_META: RunMeta = { trace: EMPTY_TRACE, locked: [], notes: [] };
/** 厚度已知的回合：製程資料的鋼板厚度帶入計算用的值 */
export const withThk = (r: Run): RunMeta => ({ ...NO_META, trace: { ...EMPTY_TRACE, stencil: String(r.cfg.stencil) } });
/** 本機量測檔要套用的受控座標檔（與現行版匯入時「受控座標檔」相同：只能選雲端已驗證的座標檔） */
export interface LocalPlace { rec: CloudRecord; parsed: PlaceRes; side: "TOP" | "BOT" }
export type FileOpt = ReadOpt;
/** 讀檔時要使用者回答的問題（engine 丟出的 code） */
export type FileNeed = "stencil" | "height_unit" | "decimal_sep" | "date_order" | "aperture" | "columns" | "slow";
export const fileNeed = (e: unknown): FileNeed | null => {
  const c = e && typeof e === "object" ? (e as { code?: string }).code : "";
  return c === "stencil" || c === "height_unit" || c === "decimal_sep" || c === "date_order" || c === "aperture" || c === "columns" || c === "slow" ? c : null;
};
/** 振順豐格式缺開孔尺寸的項目（鍵為封裝或位號） */
export interface MissingAperture { ref: string; pkg?: string; key: string }
export const missingOf = (e: unknown): MissingAperture[] | undefined => {
  const m = e && typeof e === "object" ? (e as { missing?: unknown }).missing : null;
  return Array.isArray(m) ? (m as MissingAperture[]) : undefined;
};
export const placeNote = (p: LocalPlace) => `座標檔：${p.rec.part} ${p.rec.rev} ${p.side}（受控座標檔，位置與封裝群組依位號對應）`;
export const MAX_RUNS = 6;

export const SAMPLE_TRACE: TraceInfo = { part: "範例料號", rev: "A1", side: "TOP", stencil: "120", workOrder: "W-0001", lot: "L-0001", date: "2026-12-18", time: "14:30", qty: "25" };

declare global {
  interface Window {
    /** 離線版單檔：不連雲端 */
    SPI_OFFLINE?: boolean;
  }
}
/** 部署在正式站（有登入後端）時才連雲端並顯示登出；claude.ai 預覽頁與本機檔案不顯示。離線版即使放在網站上開啟也不連雲端 */
export const ON_SITE = typeof location !== "undefined" && /^https?:$/.test(location.protocol) && !/(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname) && !(typeof window !== "undefined" && window.SPI_OFFLINE);

export interface FileAsk {
  name: string;
  bytes: Uint8Array;
  need: FileNeed;
  opt: FileOpt;
  /** decimal_sep、date_order：讀檔的說明（哪一欄、哪個值） */
  msg?: string;
  /** 補填後重試要沿用的座標檔與被取代的回合（換座標檔途中被問時不遺失） */
  place?: LocalPlace | null;
  replaceId?: number | null;
  /** aperture：缺開孔尺寸的項目 */
  missing?: MissingAperture[];
}

export type SwitchSpec = (r: Run, saved: SavedSpec, toSaved: boolean) => Promise<string>;
