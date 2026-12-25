/* 新版面的雲端紀錄接口（基礎層）：列出量測紀錄、取回原始檔並核對指紋、取回當時的座標檔與料號預設規格。
   通訊格式與現行版 RecDB 相同（/api/records）；解析與換算交給 engine.mjs，和現行版走同一套函式。 */
import { partSpecCanon, placeFromRecord, runFromRecord, specFromRecord } from "./engine.mjs";
import type { ReadOpt, Run, SpecPick } from "./engine.mjs";
import { errText } from "../app/format.mts";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

/** 雲端紀錄（已把新舊欄位名稱統一） */
export interface CloudRecord {
  id: string;
  kind: string;
  name: string;
  part: string;
  rev: string;
  side: string;
  lot: string;
  workOrder: string;
  measuredDate: string;
  vendor: string;
  stencil: number | null;
  user: string;
  created: number;
  bytes: number;
  sha256: string;
  placeId: string;
  lifecycle: string;
  unit: string;
  boards: number;
  pads: number;
  ver: number;
  isDefault: boolean;
  supplierWo: string;
  outsourceWo: string;
}

/** 開啟結果：回合、紀錄本身，以及座標檔與規格的套用說明 */
export interface Opened {
  run: Run;
  rec: CloudRecord;
  notes: string[];
  /** 實際套用的座標檔（報告寫「已套用座標檔：料號 版次」）；沒有套用時為 null */
  place: { part: string; rev: string } | null;
  /** 紀錄存檔時保存的料號規格；沒有保存（舊紀錄或當時沒有預設規格）時為 null，保存內容無法驗證時 pick 為 null */
  saved: SavedSpec | null;
}
export interface SavedSpec { part: string; ver: number; pick: SpecPick | null }

const MAX_RAW = 100 * 1048576;
const str = (v: unknown) => (v == null ? "" : String(v));

function metaOf(r: Record<string, unknown>): Record<string, unknown> {
  const m = r.meta;
  if (typeof m === "string") {
    try {
      return JSON.parse(m) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  return m && typeof m === "object" ? (m as Record<string, unknown>) : {};
}

/** 伺服器的一筆紀錄 → CloudRecord（欄位名稱新舊並存，與現行版 recordView 相同的取法） */
function recordOf(r: Record<string, unknown>): CloudRecord {
  const m = metaOf(r);
  const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const stencil = Number(r.stencil ?? m.stencil);
  return {
    id: str(r.id),
    kind: str(r.kind),
    name: str(r.name),
    part: str(r.part),
    rev: str(r.rev),
    side: str(r.side),
    lot: str(r.lot),
    workOrder: str(r.workOrder || r.work_order),
    measuredDate: str(r.measuredDate || r.measured_date),
    vendor: str(r.vendor || m.vendor),
    stencil: Number.isFinite(stencil) && stencil > 0 ? stencil : null,
    user: str(r.user),
    created: num(r.created),
    bytes: num(r.bytes),
    sha256: str(r.sha256),
    placeId: str(r.placeId || r.place_id),
    lifecycle: str(r.lifecycle) || "legacy",
    unit: str(r.unit || m.unit),
    boards: num(r.boards || m.boards),
    pads: num(r.pads || m.pads),
    ver: num(r.ver),
    isDefault: Boolean(r.isDefault ?? r.is_default ?? m.isDefault),
    supplierWo: str(r.supplierWo || m.supplierWo),
    outsourceWo: str(r.outsourceWo || m.outsourceWo),
  };
}

async function json(fetchFn: FetchFn, url: string): Promise<Record<string, unknown>> {
  const res = await fetchFn(url, { cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(res.status === 401 ? "尚未登入" : str(j.error) || "HTTP " + res.status);
  return j;
}

/** 量測紀錄一頁（新到舊，每頁 50 筆）：搜尋在伺服器做（至少 2 個字）；第一頁附同條件總筆數 */
export async function pageMeasurements(fetchFn: FetchFn, opt: { q?: string; cursor?: string } = {}): Promise<{ records: CloudRecord[]; next: string; total: number | null }> {
  const p = new URLSearchParams({ view: "page", kind: "spi", limit: "50" });
  const q = (opt.q || "").trim();
  if (q.length >= 2) p.set("q", q);
  if (opt.cursor) p.set("cursor", opt.cursor);
  const j = await json(fetchFn, "/api/records?" + p.toString());
  const list = Array.isArray(j.records) ? (j.records as Record<string, unknown>[]) : [];
  return { records: list.map(recordOf), next: str(j.next), total: j.total == null ? null : Number(j.total) || 0 };
}

async function gunzip(buf: ArrayBuffer, expected: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("此瀏覽器不支援解壓縮，請更新瀏覽器");
  const limit = expected > 0 && expected <= MAX_RAW ? expected : MAX_RAW;
  const src = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(c) {
      c.enqueue(owned(new Uint8Array(buf)));
      c.close();
    },
  });
  const rd = src.pipeThrough(new DecompressionStream("gzip")).getReader();
  const parts: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length;
    if (n > limit) {
      await rd.cancel();
      throw new Error("原始檔解壓後大小與紀錄不符，已停止開啟");
    }
    parts.push(value);
  }
  const all = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    all.set(p, o);
    o += p.length;
  }
  return all;
}

/** 型別上可直接當 BufferSource／BodyInit 的位元組：本來就獨佔一個 ArrayBuffer 就原樣回傳，否則複製一份（取代雙重型別斷言） */
function owned(u8: Uint8Array): Uint8Array<ArrayBuffer> {
  return u8.buffer instanceof ArrayBuffer ? (u8 as Uint8Array<ArrayBuffer>) : new Uint8Array(u8);
}

async function sha256Hex(u8: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", owned(u8));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** 取回原始檔並重新計算指紋；與上傳時記錄的指紋不同就停止 */
export async function fetchBytes(fetchFn: FetchFn, rec: CloudRecord, what = "原始檔"): Promise<Uint8Array> {
  const res = await fetchFn("/api/records?id=" + encodeURIComponent(rec.id), { cache: "no-store" });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(str(j.error) || "HTTP " + res.status);
  }
  const u8 = await gunzip(await res.arrayBuffer(), rec.bytes);
  if ((await sha256Hex(u8)) !== rec.sha256) throw new Error(`${what}指紋與上傳時不同，已停止開啟`);
  return u8;
}

async function rawRecord(fetchFn: FetchFn, id: string): Promise<Record<string, unknown> | null> {
  const j = await json(fetchFn, "/api/records?id=" + encodeURIComponent(id) + "&meta=1");
  return j.record && typeof j.record === "object" ? (j.record as Record<string, unknown>) : null;
}

async function findRecord(fetchFn: FetchFn, id: string): Promise<CloudRecord | null> {
  const r = await rawRecord(fetchFn, id);
  return r && recordOf(r);
}

/** 料號預設規格；沒有預設版時回傳 null */
export async function defaultSpec(fetchFn: FetchFn, part: string): Promise<SpecPick | null> {
  const j = await json(fetchFn, "/api/records?specs_for=" + encodeURIComponent(part));
  const list = Array.isArray(j.specs) ? (j.specs as Record<string, unknown>[]).map(recordOf) : [];
  const def = list.find((r) => r.isDefault);
  if (!def) return null;
  return { basis: "today", rec: def, spec: specFromRecord(def, await fetchBytes(fetchFn, def, `規格 v${def.ver} `)) };
}

/** 紀錄裡存檔時保存的規格：內容與料號檢查和規格檔相同，並重算指紋；不符就拋出，不改用別的規格 */
async function savedSpecOf(part: string, proof: Record<string, unknown>): Promise<SpecPick> {
  const bytes = new TextEncoder().encode(partSpecCanon(proof.snapshot ?? null));
  const spec = specFromRecord({ part }, bytes);
  if ((await sha256Hex(bytes)) !== str(proof.sha256)) throw new Error("指紋與存檔時不同");
  return { basis: "saved", rec: { id: str(proof.id), part, ver: Number(proof.ver) || 0, sha256: str(proof.sha256), isDefault: false, user: str(proof.user), created: Number(proof.created) || 0 }, spec };
}

/** 規格說明（讀取結果與報告共用）：寫明版本，以及是存檔時保存的還是目前的預設 */
export function specNoteOf(pick: SpecPick, tail = ""): string {
  return `規格：料號 ${pick.rec.part} 預設規格 v${pick.rec.ver}${pick.basis === "saved" ? "（存檔時保存）" : "（目前版本）"}${tail}`;
}

/**
 * 開啟一筆量測紀錄成為分析回合，步驟與現行版相同：
 * 原始檔核對指紋 → 只用當時連結的座標檔（取不回就不套用座標檔）→ 存檔時保存的料號規格（紀錄沒有保存時用目前預設，都沒有就規格未定）→ 換算與建立量測列。
 */
export async function openRecord(fetchFn: FetchFn, rec: CloudRecord, opt: ReadOpt = {}): Promise<Opened> {
  const { heightUnit, stencil, decimalSep, dateOrder } = opt;
  if (rec.lifecycle === "pending_review") throw new Error("待判定紀錄不能套用到正式分析");
  const notes: string[] = [];
  const bytes = await fetchBytes(fetchFn, rec);
  let place = null;
  let placed: { part: string; rev: string } | null = null;
  if (rec.placeId) {
    try {
      const pr = await findRecord(fetchFn, rec.placeId);
      if (!pr) throw new Error("找不到座標檔");
      place = await placeFromRecord(pr, await fetchBytes(fetchFn, pr, "座標檔"));
      placed = { part: pr.part, rev: pr.rev };
      notes.push(`座標檔：${[pr.part, pr.rev, pr.side === "BOTH" ? "TOP＋BOT" : pr.side].filter(Boolean).join(" ")}`);
    } catch {
      notes.push("座標檔：當時的座標檔無法取回或缺少已驗證設定，這次不套用座標檔");
    }
  } else notes.push("座標檔：當時沒有使用座標檔，這次也不套用");
  let spec: SpecPick | null = null;
  let saved: SavedSpec | null = null;
  if (rec.part) {
    try {
      const full = await rawRecord(fetchFn, rec.id);
      if (!full) throw new Error("找不到這筆紀錄");
      const proof = (metaOf(full).specProof || {}) as Record<string, unknown>;
      if (proof.state === "captured") {
        saved = { part: rec.part, ver: Number(proof.ver) || 0, pick: null };
        try {
          spec = saved.pick = await savedSpecOf(rec.part, proof);
          notes.push(specNoteOf(spec));
        } catch (e) {
          notes.push(`規格：存檔時保存的規格 v${saved.ver} 無法驗證（${errText(e)}），沒有套用；判定與能力指標要等規格定義`);
        }
      } else {
        spec = await defaultSpec(fetchFn, rec.part);
        const why = proof.state === "none" ? "；存檔時這個料號沒有預設規格" : "；這筆紀錄沒有保存存檔時的規格，無法確認當時的界限";
        notes.push(spec ? specNoteOf(spec, why) : `規格：料號 ${rec.part} 沒有預設規格，判定與能力指標要等規格定義`);
      }
    } catch (e) {
      notes.push(`規格：無法取回料號規格（${errText(e)}），判定與能力指標要等規格定義`);
    }
  }
  const run = await runFromRecord(rec, bytes, { place, spec, ...opt });
  if (heightUnit) notes.push(`高度單位：依您選的 ${heightUnit === "um" ? "µm" : "mm"}`);
  if (decimalSep) notes.push(`數值逗號：依您選的${decimalSep === "comma" ? "小數點" : "千分位"}`);
  if (dateOrder) notes.push(`日期順序：依您選的${dateOrder === "DMY" ? "日／月／年" : "月／日／年"}`);
  if (stencil && run.cfg.stencil === stencil) notes.push(`鋼板厚度：依您填的 ${stencil} µm`);
  return { run, rec, notes, place: placed, saved };
}

/** 匯出前核對來源紀錄目前的狀態（與現行版 save() 相同：每次匯出都重新讀一次，讀不到就停止匯出） */
export async function recordLifecycle(fetchFn: FetchFn, id: string): Promise<string> {
  const j = await json(fetchFn, "/api/records?id=" + encodeURIComponent(id) + "&meta=1");
  const r = j.record as Record<string, unknown> | undefined;
  return (r && str(r.lifecycle)) || "unavailable";
}

/** 分享連結：建立（gzip 後上傳，上限 4 MB）、撤銷、列出自己建立的（與現行版 /api/share 相同） */
export const SHARE_MAX = 4 * 1048576;
export interface ShareMade { id: string; url: string; expires: number; kb: number }
export interface ShareItem { id: string; name: string; created: number; exp: number; bytes: number; revoked: boolean }

async function shareJson(fetchFn: FetchFn, url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const res = await fetchFn(url, init);
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(res.status === 401 ? "尚未登入" : str(j.error) || "HTTP " + res.status);
  return j;
}

export async function createShare(fetchFn: FetchFn, pack: unknown, name: string, origin: string): Promise<ShareMade> {
  if (typeof CompressionStream === "undefined") throw new Error("此瀏覽器不支援壓縮，請更新瀏覽器");
  const body = new Uint8Array(await new Response(new Response(JSON.stringify(pack)).body!.pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  if (body.length > SHARE_MAX) throw new Error(`壓縮後仍有 ${(body.length / 1048576).toFixed(1)} MB，超過分享上限 4 MB`);
  const j = await shareJson(fetchFn, "/api/share", { method: "POST", headers: { "Content-Type": "application/gzip", "x-share-name": encodeURIComponent(name || "試產回合") }, body });
  const id = str(j.id);
  return { id, url: `${origin}/?share=${id}`, expires: Number(j.expires) || 0, kb: Math.round(body.length / 1024) };
}

export async function revokeShare(fetchFn: FetchFn, id: string): Promise<void> {
  await shareJson(fetchFn, "/api/share?id=" + encodeURIComponent(id), { method: "DELETE" });
}

export async function myShares(fetchFn: FetchFn): Promise<ShareItem[]> {
  const j = await shareJson(fetchFn, "/api/share?mine=1");
  const list = Array.isArray(j.shares) ? (j.shares as Record<string, unknown>[]) : [];
  return list.map((x) => ({ id: str(x.id), name: str(x.name), created: Number(x.created) || 0, exp: Number(x.exp) || 0, bytes: Number(x.bytes) || 0, revoked: Boolean(x.revoked_at) }));
}

export const UPLOAD_MAX_GZ = 4 * 1048576;

async function gzipBytes(u8: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === "undefined") throw new Error("此瀏覽器不支援壓縮，請更新瀏覽器");
  return new Uint8Array(await new Response(new Response(owned(u8)).body!.pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}

/** 上傳量測或料號規格到雲端資料庫（D1 + R2） */
export async function uploadRecord(fetchFn: FetchFn, bytes: Uint8Array, meta: Record<string, unknown>): Promise<CloudRecord> {
  if (!bytes.length) throw new Error("檔案是空的");
  const sha = await sha256Hex(bytes);
  const gz = await gzipBytes(bytes);
  if (gz.length > UPLOAD_MAX_GZ) throw new Error(`壓縮後仍有 ${(gz.length / 1048576).toFixed(1)} MB，超過上限 4 MB`);
  const res = await fetchFn("/api/records", {
    method: "POST",
    headers: {
      "Content-Type": "application/gzip",
      "X-Rec-Meta": encodeURIComponent(JSON.stringify(meta)),
      "X-Raw-Bytes": String(bytes.length),
      "X-Raw-SHA256": sha,
    },
    body: owned(gz),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = new Error(res.status === 401 ? "尚未登入" : str(j.error) || "HTTP " + res.status) as Error & { code?: string; missing?: string[]; wrongSide?: string[] };
    if (j.code) err.code = str(j.code);
    if (Array.isArray(j.missing)) err.missing = j.missing.map(str);
    if (Array.isArray(j.wrongSide)) err.wrongSide = j.wrongSide.map(str);
    throw err;
  }
  return recordOf((j.record || {}) as Record<string, unknown>);
}

/** 依料號與面別列出有效受控座標檔 */
export async function listPlaces(fetchFn: FetchFn, part: string, side: string, rev = ""): Promise<CloudRecord[]> {
  if (!part.trim()) return [];
  const q = `/api/records?places_for=${encodeURIComponent(part.trim())}&side=${encodeURIComponent(side || "")}&rev=${encodeURIComponent(rev || "")}&limit=50`;
  const j = await json(fetchFn, q);
  // 伺服器以 placements 回傳（舊版畫面同一支 API）；之前只讀 records，清單永遠是空的
  const raw = Array.isArray(j.placements) ? j.placements : Array.isArray(j.records) ? j.records : [];
  return (raw as Record<string, unknown>[]).map(recordOf).filter((r) => r.lifecycle === "active");
}

/** 依料號列出料號規格版本（新到舊） */
export async function listSpecs(fetchFn: FetchFn, part: string): Promise<CloudRecord[]> {
  return (await listSpecsInfo(fetchFn, part)).specs;
}

/** 料號規格版本清單＋目前帳號是否為管理者（只有管理者能設預設規格） */
export async function listSpecsInfo(fetchFn: FetchFn, part: string): Promise<{ specs: CloudRecord[]; isAdmin: boolean }> {
  if (!part.trim()) return { specs: [], isAdmin: false };
  const j = await json(fetchFn, "/api/records?specs_for=" + encodeURIComponent(part.trim()));
  const list = Array.isArray(j.specs) ? (j.specs as Record<string, unknown>[]) : [];
  return { specs: list.map(recordOf), isAdmin: j.isAdmin === true };
}

/** 將指定料號規格設為該料號的預設版本 */
export async function setDefaultSpec(fetchFn: FetchFn, id: string): Promise<void> {
  const res = await fetchFn("/api/records", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "set_default_spec", id }),
  });
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(res.status === 401 ? "尚未登入" : str(j.error) || "HTTP " + res.status);
}

/** 開啟分享連結內容（與現行版 /api/share?id= 相同） */
export async function openShare(fetchFn: FetchFn, id: string): Promise<{ kind: string; runs: Record<string, unknown>[]; view?: Record<string, unknown> }> {
  const res = await fetchFn("/api/share?id=" + encodeURIComponent(id), { cache: "no-store" });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new Error(res.status === 401 ? "尚未登入" : str(j.error) || "HTTP " + res.status);
  }
  const u8 = await gunzip(await res.arrayBuffer(), 64 * 1048576);
  const d = JSON.parse(new TextDecoder().decode(u8)) as { kind: string; runs: Record<string, unknown>[]; view?: Record<string, unknown> };
  if (!d || d.kind !== "spi-share" || !Array.isArray(d.runs) || !d.runs.length) throw new Error("分享連結內容格式不正確");
  return d;
}
