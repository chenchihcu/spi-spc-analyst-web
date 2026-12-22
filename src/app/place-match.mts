/* 座標檔 × 量測紀錄的自動比對結果與燈號（使用者 2026-12-22 要求）：
   系統讀量測檔時用受控座標檔依「面別 + 位號」逐一對應，全部對得上亮綠燈，有對不上的亮紅燈，旁邊一行簡短說明。
   比對本身沿用 buildRows 的座標對應（src/domain/import.mjs），這裡只整理結果與文字。 */

export interface PlaceCheck {
  /** 量測紀錄裡有座標的位號數 */
  matched: number;
  /** 量測紀錄裡在座標檔找不到的位號（最多留 50 個） */
  missing: string[];
  /** 找不到的位號總數 */
  unmatched: number;
  /** 找不到、但在座標檔另一面有的位號數（多半是面別選錯） */
  otherSide: number;
  /** 比對時用的面別；空字串表示面別未定 */
  side: string;
}

interface RawPlaceInfo {
  matched?: number;
  unmatched?: number;
  missing?: string[];
  other?: string[];
}

/** buildRows 的 info.place → 比對結果；沒有套用座標檔時回傳 null */
export function placeCheckOf(info: RawPlaceInfo | null | undefined, side: string): PlaceCheck | null {
  if (!info) return null;
  const missing = Array.isArray(info.missing) ? info.missing.map(String) : [];
  return {
    matched: Number(info.matched) || 0,
    unmatched: Number(info.unmatched ?? missing.length) || 0,
    missing: missing.slice(0, 50),
    otherSide: Array.isArray(info.other) ? info.other.length : 0,
    side: side === "TOP" || side === "BOT" ? side : "",
  };
}

export interface PlaceLight {
  ok: boolean;
  /** 燈號旁的簡短說明 */
  text: string;
  /** 滑鼠停留時的補充（對不上的位號） */
  detail: string;
}

/** 比對結果 → 燈號；沒有套用座標檔時回傳 null（不顯示燈號） */
export function placeLight(pc: PlaceCheck | null | undefined): PlaceLight | null {
  if (!pc) return null;
  const total = pc.matched + pc.unmatched;
  if (!pc.side) return { ok: false, text: "面別未定，無法對應座標檔", detail: "請確認量測紀錄的面別（TOP／BOT）後重新讀取" };
  if (total === 0) return { ok: false, text: "量測紀錄沒有位號，無法對應座標檔", detail: "" };
  if (pc.unmatched === 0) return { ok: true, text: `座標檔已對應（${pc.matched} 個位號）`, detail: `${pc.side} 面 ${pc.matched} 個位號都在座標檔找得到` };
  const list = pc.missing.slice(0, 10).join("、") + (pc.unmatched > 10 ? `…等 ${pc.unmatched} 個` : "");
  const hint = pc.otherSide > 0 ? `；其中 ${pc.otherSide} 個在座標檔另一面，可能面別選錯` : "";
  if (pc.matched === 0) return { ok: false, text: "座標檔對不上", detail: `${pc.side} 面 ${total} 個位號都不在座標檔（${list}）${hint}` };
  return { ok: false, text: `${pc.unmatched}／${total} 個位號對不上座標檔`, detail: `找不到：${list}${hint}` };
}
