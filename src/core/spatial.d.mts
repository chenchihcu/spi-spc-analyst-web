/* core/spatial.mjs 的型別說明（只描述 TypeScript 會用到的匯出，不改動程式）。 */
import type { Row } from "../domain/state.mjs";

/** 焊墊有自己的實際座標（不是排列示意網格） */
export function realXY(r: Row | null | undefined): boolean;
/** 有受控座標檔的元件中心座標 */
export function compXY(r: Row | null | undefined): boolean;
/** 位置圖用的座標：焊墊座標優先，其次元件中心；都沒有時為 null */
export function spatialXY(r: Row | null | undefined): { x: number; y: number; level: "pad" | "comp" } | null;
