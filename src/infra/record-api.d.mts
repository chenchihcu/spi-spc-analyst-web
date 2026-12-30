export type ApiFetch = (url: string, init?: RequestInit) => Promise<Response>;
export interface ApiError extends Error { status: number; code?: string; existing?: unknown; missing?: string[]; wrongSide?: string[]; detail?: unknown }
export const AUTH_EXPIRED_EVENT: string;
export function loginUrlFor(pathname: string, search: string, hash: string): string;
export function authFetch(url: string, init?: RequestInit): Promise<Response>;
export const MAX_RAW: number;
export const UPLOAD_MAX_GZ: number;
export function apiJson(fetchFn: ApiFetch, url: string, init?: RequestInit): Promise<Record<string, unknown>>;
export function jsonBody(method: "POST" | "PATCH", data: unknown): RequestInit;
export function apiGunzip(fetchFn: ApiFetch, url: string, limits?: { expected?: number; max?: number }): Promise<Uint8Array>;
export function gzipBytes(u8: Uint8Array): Promise<Uint8Array<ArrayBuffer>>;
export function gunzipBytes(buf: ArrayBuffer, limits?: { expected?: number; max?: number }): Promise<Uint8Array>;
export function sha256Hex(u8: Uint8Array): Promise<string>;
export function postRecord(fetchFn: ApiFetch, meta: Record<string, unknown>, u8: Uint8Array): Promise<Record<string, unknown>>;
export function fetchRecordFile(fetchFn: ApiFetch, rec: { id: string; bytes: number; sha256: string }): Promise<{ bytes: Uint8Array; sha: string; ok: boolean }>;
