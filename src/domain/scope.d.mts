/* domain/scope.mjs 的型別說明（只描述 TypeScript 會用到的匯出，不改動程式）。 */
import type { Spec } from "./state.mjs";

export function isNumLim(v: unknown): v is number;
export function hasLsl(sp: Spec | null | undefined): boolean;
export function hasUsl(sp: Spec | null | undefined): boolean;
export function hasTwoSpec(sp: Spec | null | undefined): boolean;
/** 規格有目標值就用目標值，否則用 alt */
export function specTgtFallback(sp: Spec | null | undefined, alt: number): number;
