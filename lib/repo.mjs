// lib/repo.mjs: 專屬 Cloudflare D1 + R2 之資料存取層
// 嚴格依據規格書 D-59, 9.4 規範實作：
// - records: 每筆一列，走索引查詢，keyset 分頁，單列限制
// - audit_log: 原子記錄新增與刪除；管理者可刪除單筆，每次刪除寫入不可刪的 audit_delete 列
// - shares: 儲存分享代碼與中繼資料，支援 keyset 分頁與撤銷
// - auth_attempts: 記錄登入失敗 HMAC 雜湊與時間，支援防暴破與節流
// - stats: 快照統計數據，避免管理頁與全表 COUNT(*) 查詢
import { createHash } from "node:crypto";
import { clean, ID_RE } from "./records-core.mjs";

/** 登入失敗鎖定門檻（15 分鐘內）：同一帳號 5 次；同一網路位置 30 次（健檢 Low：公司共用出口 IP，5 次就會牽連整間公司） */
export const LOCK_USER_FAILS = 5;
export const LOCK_IP_FAILS = 30;

/**
 * 解析 D1 裡的 JSON 欄位（meta、detail）。壞掉時回預設值並記一筆錯誤：以前各處以空 catch 靜默變成 {}，
 * 資料損壞永遠不會被發現（健檢 AI 冗餘碼：lib 空 catch）。
 */
/** log 去敏：22 碼 base64url（分享 token／handle／紀錄 id）與長 hex 只留前 6 碼 */
export const maskRef = (v) => String(v ?? "")
  .replace(/[A-Za-z0-9_-]{22}/g, (m) => `${m.slice(0, 6)}…`)
  .replace(/[0-9a-fA-F]{32,}/g, (m) => `${m.slice(0, 6)}…`);

/** 分享 token 的儲存形式：只存 SHA-256 hex，明文 token 只出現在連結裡（v10.142.0） */
export const shareTokenHash = (token) => createHash("sha256").update(String(token)).digest("hex");

export function parseDbJson(text, fallback, where) {
  if (text == null || text === "") return fallback;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : fallback;
  } catch (e) {
    console.error(`資料庫 JSON 欄位無法解析（${maskRef(where)}）：${e && e.message ? e.message : e}`);
    return fallback;
  }
}

/** 刪 R2 物件失敗不擋主流程（資料庫已是準），但要留下紀錄，才知道有孤兒檔案；key 去敏後才寫 log */
async function deleteBlob(r2, key) {
  try { await r2.delete(key); } catch (e) { console.error(`R2 刪除失敗（${maskRef(key)}）：${e && e.message ? e.message : e}`); }
}

/** 寫入失敗會回 5xx 給使用者；同時把原因寫進 log，否則只知道「失敗」、查不到為什麼 */
const logFailure = (what, ref, e) => console.error(`${what}（${maskRef(ref)}）：${String(e && e.message ? e.message : e).slice(0, 200)}`);

/* ---------- 已刪除的紀錄（保留 30 天可救回，使用者 2026-12-25 決定） ----------
   刪除＝同一個交易內把 records 整列移到 system_settings 的 trash:<id>；原始檔留在 records/<id> 不動。
   records 裡沒有這一列，所以清單、搜尋、下載、重複檢查與統計都看不到它，不必逐一改讀取端。
   救回＝用原 id 寫回，引用它的量測（place_id）自動接回。滿 30 天由排程刪掉原始檔與這一列。 */
export const TRASH_DAYS = 30;
const TRASH_MS = TRASH_DAYS * 86_400_000;
const TRASH = "trash:", TRASH_END = "trash;"; // 前綴範圍查詢（';' 是 ':' 的下一個字元），用得到主鍵索引
const COLUMN_RE = /^[a-z][a-z0-9_]*$/;

/** R2 物件是否存在（只查中繼資料，不讀內容） */
const blobExists = async (r2, key) => (await r2.head(key)) != null;

/** D1／SQLite 的 LIMIT 只接受整數：夾成 1–max 的整數，非數字用預設值（2.5 → 2，-3 → 1，abc → 50）。
 *  max 預設 100；分頁多取一筆探測下一頁的呼叫端（如 listShares 的 100+1）須明示 max=101，
 *  否則探測筆被截斷、nextCursor 永遠為 null，第 101 筆起無法翻頁（BE4）。 */
export function clampLimit(limit, def = 50, max = 100) {
  const n = Number(limit);
  if (!Number.isFinite(n)) return def;
  return Math.min(Math.max(1, Math.trunc(n)), max);
}

/** 清單用：去掉量測紀錄裡存檔時的規格全文（單筆查詢才需要），其餘欄位不變 */
function slimMeta(r) {
  if (r.kind !== 'spi' || !String(r.meta || '').includes('"specProof"')) return r;
  const m = parseDbJson(r.meta, {}, `records ${r.id} meta`);
  if (!m.specProof?.snapshot) return r;
  const { snapshot: _snapshot, ...specProof } = m.specProof;
  return { ...r, meta: JSON.stringify({ ...m, specProof }) };
}

/** 重複檔訊息的補充說明 */
export const RESTORED_NOTE = "；原始檔先前遺失，已補存";

export class Repo {
  /**
   * @param {D1Database} db D1 資料庫 binding
   * @param {R2Bucket} r2 R2 物件儲存 binding
   */
  constructor(db, r2) {
    this.db = db;
    this.r2 = r2;
  }

  async bootstrapAdmin(initialUser, accountExists, now = Date.now()) {
    const user = String(initialUser || '').trim().toLowerCase();
    if (!user || !accountExists) return;
    await this.db.batch([
      this.db.prepare(`INSERT INTO admin_roles(user,granted_at,granted_by)
        SELECT ?, ?, 'bootstrap' WHERE NOT EXISTS (SELECT 1 FROM system_settings WHERE key = 'admin_bootstrap')`).bind(user, now),
      this.db.prepare(`INSERT OR IGNORE INTO system_settings(key,value) VALUES ('admin_bootstrap', ?)`).bind(user),
    ]);
  }

  /** 登出時間點（秒）：此時間之前簽發的登入憑證一律失效；沒有登出過回 0 */
  async sessionEpoch(user) {
    if (!user) return 0;
    const row = await this.db.prepare(`SELECT value FROM system_settings WHERE key = ? LIMIT 1`).bind(`session_epoch:${user}`).first();
    return Number(row?.value) || 0;
  }

  /** 記錄登出時間點。每次至少比上一次多一秒：同一秒內重新登入的憑證簽發時間是上一次的下一秒，再登出時也要失效 */
  async setSessionEpoch(user, sec) {
    await this.db.prepare(`INSERT INTO system_settings(key,value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET
      value = CAST(MAX(CAST(excluded.value AS INTEGER), CAST(system_settings.value AS INTEGER) + 1) AS TEXT)`)
      .bind(`session_epoch:${user}`, String(Math.floor(sec))).run();
  }

  async isAdmin(user) {
    if (!user) return false;
    return !!(await this.db.prepare(`SELECT 1 FROM admin_roles WHERE user = ? LIMIT 1`).bind(user).first());
  }

  async listAdminRoles() {
    const { results = [] } = await this.db.prepare(`SELECT user,granted_at,granted_by FROM admin_roles ORDER BY user`).all();
    return results;
  }

  async setAdminRole(target, grant, by, loginUsers, now = Date.now()) {
    const user = String(target || '').trim().toLowerCase();
    if (grant) {
      await this.db.batch([
        this.db.prepare(`INSERT OR IGNORE INTO admin_roles(user,granted_at,granted_by) VALUES (?,?,?)`).bind(user, now, by),
        this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail)
          SELECT ?,?,'admin_grant','user',?,? FROM admin_roles WHERE user=? AND granted_at=? AND granted_by=?`)
          .bind(now, by, user, '{}', user, now, by),
      ]);
      return { ok: true };
    }
    const accounts = [...new Set(loginUsers || [])];
    if (!accounts.length) return { error: '無法確認可登入的管理者', status: 409 };
    const slots = accounts.map(() => '?').join(',');
    const eligibility = `user=? AND (SELECT COUNT(*) FROM admin_roles WHERE user IN (${slots})) > 1`;
    const results = await this.db.batch([
      this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail)
        SELECT ?,?,'admin_revoke','user',?,? FROM admin_roles WHERE ${eligibility}`)
        .bind(now, by, user, '{}', user, ...accounts),
      this.db.prepare(`DELETE FROM admin_roles WHERE ${eligibility}`).bind(user, ...accounts),
    ]);
    if (!results[1]?.meta?.changes) return { error: '無法撤銷最後一位可登入的管理者或該帳號不是管理者', status: 409 };
    return { ok: true };
  }

  async coordinateScope(part, rev, side) {
    return await this.db.prepare(`SELECT r.* FROM coordinate_scopes c JOIN records r ON r.id = c.record_id
      WHERE c.part = ? AND c.rev = ? AND c.side = ? LIMIT 1`).bind(part, rev, side).first();
  }

  async measurementFingerprint(part, rev, side, sha256) {
    return await this.db.prepare(`SELECT * FROM records WHERE kind='spi' AND part=? AND rev=? AND side=? AND sha256=?
      AND validation_source='server_verified' LIMIT 1`).bind(part, rev, side, sha256).first();
  }

  async relatedMeasurements(part, rev, side, workOrder, measuredDate) {
    if (!workOrder && !measuredDate) return [];
    const { results = [] } = await this.db.prepare(`SELECT id,work_order,measured_date,lifecycle FROM records
      WHERE kind='spi' AND part=? AND rev=? AND side=? AND lifecycle IN ('active','pending_review')
        AND ((? <> '' AND work_order=?) OR (? <> '' AND measured_date=?)) LIMIT 100`).bind(
      part, rev, side, workOrder, workOrder, measuredDate, measuredDate).all();
    return results;
  }

  // --- records 表操作 ---

  /** Keyset 分頁列表查詢；不以固定第一頁推定資料不存在。 */
  async listRecords({ kind, part, rev, side, workOrder, measuredDate, lifecycle, cursorCreated, cursorId, limit = 50 }) {
    const lim = clampLimit(limit);
    const where = ['kind = ?'], params = [kind];
    for (const [column, value] of [['part', part], ['rev', rev], ['side', side], ['work_order', workOrder],
      ['measured_date', measuredDate], ['lifecycle', lifecycle]]) {
      if (value) { where.push(`${column} = ?`); params.push(value); }
    }
    if (cursorCreated != null && cursorId != null) { where.push('(created, id) < (?, ?)'); params.push(cursorCreated, cursorId); }
    const sql = `SELECT * FROM records WHERE ${where.join(' AND ')} ORDER BY created DESC, id DESC LIMIT ?`;
    params.push(lim + 1);
    const stmt = this.db.prepare(sql).bind(...params);
    const { results = [] } = await stmt.all();
    const hasMore = results.length > lim;
    const records = hasMore ? results.slice(0, lim) : results;
    let next = null;
    if (hasMore && records.length > 0) {
      const last = records[records.length - 1];
      next = `${last.created},${last.id}`;
    }
    return { records: records.map(slimMeta), next };
  }

  /** 記錄庫清單一頁：只取清單要用的欄位，meta 去掉位號清單（unmatchedRefs 另以筆數 unmatched_count 回傳）。
   *  q：批號、料號、版次、面別、工單、量測日期、檔名、上傳者任一包含（至少 2 字、取前 16 字，與 searchRecords 相同）。
   *  placeId：只列使用這個座標檔的量測。
   *  sort：created（上傳時間新到舊，keyset 分頁，預設）、measured（量測日期新到舊）、part（料號、版次、面別 A→Z）；後兩種以 offset 分頁。
   *  量測另回傳所用座標檔的料號、版次、面別與狀態（place_part…；座標檔已刪除時為 null）；座標檔另回傳被幾筆量測使用（used_by）。
   *  第一頁（沒有游標）另回傳同條件的總筆數 total。 */
  async pageRecords({ kind, q, lifecycle, part, rev, side, placeId, sort = 'created', cursorCreated = null, cursorId = null, offset = 0, limit = 50 }) {
    const lim = clampLimit(limit);
    const where = ['r.kind = ?'], params = [kind];
    for (const [column, value] of [['lifecycle', lifecycle], ['part', part], ['rev', rev], ['side', side], ['place_id', placeId]]) {
      if (value) { where.push(`r.${column} = ?`); params.push(value); }
    }
    const rawQ = String(q || '').trim();
    if (rawQ.length >= 2) {
      const pattern = `%${rawQ.slice(0, 16).replace(/[\\%_]/g, '\\$&')}%`;
      const cols = ['lot', 'part', 'rev', 'side', 'work_order', 'measured_date', 'name', 'user'];
      where.push(`(${cols.map(c => `r.${c} LIKE ? ESCAPE '\\'`).join(' OR ')})`);
      params.push(...cols.map(() => pattern));
    }
    const filtered = [...params];
    const keyset = sort !== 'measured' && sort !== 'part';
    const off = keyset ? 0 : Math.max(0, Math.trunc(Number(offset) || 0));
    const first = keyset ? !(cursorCreated != null && cursorId != null) : off === 0;
    const pageWhere = [...where];
    if (keyset && !first) { pageWhere.push('(r.created, r.id) < (?, ?)'); params.push(cursorCreated, cursorId); }
    const order = sort === 'measured' ? `r.measured_date = '' ASC, r.measured_date DESC, r.created DESC, r.id DESC`
      : sort === 'part' ? 'r.part ASC, r.rev ASC, r.side ASC, r.created DESC, r.id DESC' : 'r.created DESC, r.id DESC';
    const placeCols = kind === 'spi' ? ', p.part AS place_part, p.rev AS place_rev, p.side AS place_side, p.lifecycle AS place_lifecycle' : '';
    const placeJoin = kind === 'spi' ? `LEFT JOIN records p ON p.id = r.place_id AND r.place_id <> '' AND p.kind = 'place'` : '';
    const sql = `SELECT r.id, r.kind, r.part, r.rev, r.lot, r.side, r.vendor, r.place_id, r.name, r.user, r.created, r.bytes, r.gz_bytes, r.sha256,
        r.work_order, r.measured_date, r.lifecycle, r.validation_source, r.supersedes_id,
        CASE WHEN json_valid(r.meta) THEN json_remove(r.meta, '$.unmatchedRefs', '$.specProof.snapshot') ELSE '{}' END AS meta,
        CASE WHEN json_valid(r.unmatched_refs) THEN json_array_length(r.unmatched_refs) ELSE 0 END AS unmatched_count${placeCols}
      FROM records r ${placeJoin} WHERE ${pageWhere.join(' AND ')} ORDER BY ${order} LIMIT ?${keyset ? '' : ' OFFSET ?'}`;
    const { results = [] } = await this.db.prepare(sql).bind(...params, lim + 1, ...(keyset ? [] : [off])).all();
    const hasMore = results.length > lim;
    const records = hasMore ? results.slice(0, lim) : results;
    if (kind === 'place' && records.length) {
      // 每個座標檔被幾筆量測使用：一次彙總這一頁的座標檔
      const ids = records.map(x => x.id);
      const { results: used = [] } = await this.db.prepare(`SELECT place_id, COUNT(*) AS c FROM records WHERE kind = 'spi'
        AND place_id IN (${ids.map(() => '?').join(',')}) GROUP BY place_id`).bind(...ids).all();
      const m = new Map(used.map(u => [u.place_id, Number(u.c) || 0]));
      for (const x of records) x.used_by = m.get(x.id) || 0;
    }
    const last = records[records.length - 1];
    const out = { records, next: !hasMore || !last ? null : keyset ? `${last.created},${last.id}` : `o:${off + lim}` };
    if (first) {
      const row = await this.db.prepare(`SELECT COUNT(*) AS c FROM records r WHERE ${where.join(' AND ')}`).bind(...filtered).first();
      out.total = Number(row?.c) || 0;
    }
    return out;
  }

  /** 已登錄的料號、版次、面別（量測與座標檔，依料號排序，最多 500 組）：上傳與登錄表單從這裡挑，避免大小寫或空白不同變成另一組 */
  async partCatalog() {
    const { results = [] } = await this.db.prepare(`SELECT part, rev, side, COUNT(*) AS n FROM records
      WHERE kind IN ('spi','place') AND part <> '' GROUP BY part, rev, side ORDER BY part, rev, side LIMIT 500`).all();
    return results.map(r => ({ part: r.part, rev: r.rev || '', side: r.side || '', n: Number(r.n) || 0 }));
  }

  /** 記錄庫各類紀錄筆數（量測、座標、板面圖檔）：一次 GROUP BY，走 kind 開頭的索引 */
  async recordCounts() {
    const { results = [] } = await this.db.prepare(`SELECT kind, COUNT(*) AS c FROM records WHERE kind IN ('spi','place','layout') GROUP BY kind`).all();
    const out = { spi: 0, place: 0, layout: 0 };
    for (const r of results) out[r.kind] = Number(r.c) || 0;
    return out;
  }

  /** 依產品料號與面別查詢可用之座標檔列表 (新到舊，優先排序 isDefault) */
  async getPlacementsForPart(part, side, rev, cursorCreated = null, cursorId = null, limit = 100) {
    if (!part) return { placements: [], next: null };
    const lim = clampLimit(limit, 100);
    const sql = `SELECT DISTINCT r.* FROM coordinate_scopes c JOIN records r ON r.id = c.record_id
      WHERE c.part = ? AND (? = '' OR c.rev = ?) AND (? = '' OR c.side = ?) AND r.lifecycle = 'active'
      ${cursorCreated != null && cursorId != null ? 'AND (r.created, r.id) < (?, ?)' : ''}
      ORDER BY r.created DESC, r.id DESC LIMIT ?`;
    const params = [part, rev || '', rev || '', side || '', side || '',
      ...(cursorCreated != null && cursorId != null ? [cursorCreated, cursorId] : []), lim + 1];
    const stmt = this.db.prepare(sql).bind(...params);
    const { results = [] } = await stmt.all();
    const hasMore = results.length > lim, placements = hasMore ? results.slice(0, lim) : results;
    const last = placements[placements.length - 1];
    return { placements, next: hasMore && last ? `${last.created},${last.id}` : null };
  }

  /** 板面圖檔：依料號（必要）、版次、面別列出有效檔（新到舊）；一個料號版次面別最多 3 個圖層 */
  async getLayoutsForPart(part, rev, side) {
    if (!part) return [];
    const { results = [] } = await this.db.prepare(`SELECT * FROM records WHERE kind = 'layout' AND part = ?
      AND (? = '' OR rev = ?) AND (? = '' OR side = ?) AND lifecycle = 'active'
      ORDER BY created DESC, id DESC LIMIT 100`).bind(part, rev || '', rev || '', side || '', side || '').all();
    return results;
  }

  /** 同料號、版次、面別、圖層的有效板面圖檔（唯一占用） */
  async layoutScope(part, rev, side, layer) {
    const { results = [] } = await this.db.prepare(`SELECT * FROM records WHERE kind = 'layout' AND part = ? AND rev = ? AND side = ?
      AND lifecycle = 'active' ORDER BY created DESC LIMIT 10`).bind(part, rev, side).all();
    return results.find(r => { try { return JSON.parse(r.meta || '{}').layer === layer; } catch { return false; } }) || null;
  }

  /** 同範圍全部有效板面圖檔，依寫入順序（rowid）：最早寫入者占用範圍，同時上傳的較晚者在寫入後自行退出 */
  async layoutScopeOwners(part, rev, side, layer) {
    const { results = [] } = await this.db.prepare(`SELECT * FROM records WHERE kind = 'layout' AND part = ? AND rev = ? AND side = ?
      AND lifecycle = 'active' AND json_extract(meta, '$.layer') = ? ORDER BY rowid ASC LIMIT 10`).bind(part, rev, side, layer).all();
    return results;
  }

  /** 全量取得（向後相容與測試用途），預設 100 筆 */
  async getAllRecords(kind) {
    let sql = `SELECT * FROM records`;
    const params = [];
    if (kind) {
      sql += ` WHERE kind = ?`;
      params.push(kind);
    }
    sql += ` ORDER BY created DESC, id DESC LIMIT 100`;
    const stmt = this.db.prepare(sql).bind(...params);
    const { results = [] } = await stmt.all();
    return results;
  }

  /** 伺服器端搜尋 (LOT, Part, Rev, Name, User) */
  async searchRecords(query, limit = 50, cursorCreated = null, cursorId = null) {
    const rawQ = String(query || "").trim();
    if (rawQ.length < 2) return [];
    // 依 D-59: D1 LIKE 樣式上限 50 bytes，中文約 16 字；跳脫 %, _, \
    const escaped = rawQ.slice(0, 16).replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escaped}%`;
    const lim = clampLimit(limit);
    const sql = `SELECT * FROM records WHERE (lot LIKE ? ESCAPE '\\' OR part LIKE ? ESCAPE '\\' OR rev LIKE ? ESCAPE '\\'
      OR work_order LIKE ? ESCAPE '\\' OR measured_date LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR user LIKE ? ESCAPE '\\')
      ${cursorCreated != null && cursorId != null ? 'AND (created, id) < (?, ?)' : ''}
      ORDER BY created DESC, id DESC LIMIT ?`;
    const stmt = this.db.prepare(sql).bind(pattern, pattern, pattern, pattern, pattern, pattern, pattern,
      ...(cursorCreated != null && cursorId != null ? [cursorCreated, cursorId] : []), lim);
    const { results = [] } = await stmt.all();
    return results.map(slimMeta);
  }

  /** 仍以 place_id 指向這個座標檔的量測（含各種狀態）：總筆數與最新 10 筆；exclude 是同批一併刪除、不必列入的量測 id。
   *  刪除座標檔前在記錄庫列出，供管理者決定（RFC-SPI-REC-DEL-20261111：允許刪除，但須先看見引用並再確認一次）。 */
  async placeRefs(id, exclude = []) {
    if (!id || !ID_RE.test(id)) return { count: 0, refs: [] };
    const ex = [...new Set((exclude || []).filter(x => ID_RE.test(x || '')))].slice(0, 50);
    const notIn = ex.length ? ` AND id NOT IN (${ex.map(() => '?').join(',')})` : '';
    const row = await this.db.prepare(`SELECT COUNT(*) AS c FROM records WHERE kind = 'spi' AND place_id = ?${notIn}`).bind(id, ...ex).first();
    const { results = [] } = await this.db.prepare(`SELECT id, part, rev, side, lot, work_order, measured_date, lifecycle, name, created
      FROM records WHERE kind = 'spi' AND place_id = ?${notIn} ORDER BY created DESC, id DESC LIMIT 10`).bind(id, ...ex).all();
    return { count: Number(row?.c) || 0, refs: results };
  }

  /** 以這筆舊量測原檔重新受控匯入的紀錄（新到舊） */
  async reimportsOf(id) {
    if (!id || !ID_RE.test(id)) return [];
    const { results = [] } = await this.db.prepare(`SELECT id, created, lifecycle FROM records WHERE kind = 'spi'
      AND CASE WHEN json_valid(meta) THEN json_extract(meta, '$.sourceLegacyId') END = ? ORDER BY created DESC LIMIT 20`).bind(id).all();
    return results;
  }

  /** 單筆查詢 (metadata) */
  async getRecord(id) {
    if (!id || !ID_RE.test(id)) return null;
    const stmt = this.db.prepare(`SELECT * FROM records WHERE id = ? LIMIT 1`).bind(id);
    return await stmt.first();
  }

  /** 檢查重複檔 (sameFile 條件) */
  async findDuplicate(rec) {
    const sql = `SELECT id FROM records WHERE kind = ? AND part = ? AND rev = ? AND lot = ? AND side = ? AND vendor = ? AND place_id = ? AND sha256 = ? LIMIT 1`;
    const stmt = this.db.prepare(sql).bind(
      rec.kind || "",
      rec.part || "",
      rec.rev || "",
      rec.lot || "",
      rec.side || "",
      rec.vendor || "",
      rec.placeId || rec.place_id || "",
      rec.sha256 || ""
    );
    const row = await stmt.first();
    return row ? row.id : null;
  }

  /** 儲存量測紀錄與 R2 實體檔案 */
  async createRecord(rec, gzBuffer) {
    if (rec.kind === 'place' && rec.validationSource === 'server_verified') {
      const sides = rec.sides || (rec.side === 'BOTH' ? ['TOP', 'BOT'] : [rec.side]);
      const occupied = (await Promise.all(sides.map(side => this.coordinateScope(rec.part, rec.rev, side)))).filter(Boolean);
      if (occupied.length) {
        const same = occupied.length === sides.length && occupied.every(x => {
          const m = parseDbJson(x.meta, {}, `records ${x.id} meta`);
          return x.id === occupied[0].id && x.sha256 === rec.sha256 && x.side === rec.side && m.unit === rec.unit;
        });
        return same ? { record: occupied[0], existing: occupied[0].id, ...(await this.restoreMissingFile(occupied[0], gzBuffer)), status: 200 }
          : { error: '同料號、版次與面別已有受控座標檔', code: 'version_conflict', existing: occupied[0].id, status: 409 };
      }
    }
    const dupId = rec.validationSource === 'server_verified' && rec.kind === 'spi'
      ? (await this.measurementFingerprint(rec.part, rec.rev, rec.side, rec.sha256))?.id
      : rec.validationSource === 'server_verified' && (rec.kind === 'place' || rec.kind === 'layout') ? null : await this.findDuplicate(rec);
    if (dupId) {
      const back = await this.restoreMissingFile({ id: dupId, sha256: rec.sha256 }, gzBuffer);
      return { error: `這個檔案已經存過（相同內容與相同回溯欄位）${back.restored ? RESTORED_NOTE : ""}`, status: 409, existing: dupId, ...back };
    }

    // 寫入 R2
    await this.r2.put(`records/${rec.id}`, gzBuffer, {
      httpMetadata: { contentType: "application/gzip" },
      customMetadata: { sha256: rec.sha256 },
    });

    const now = rec.created || Date.now();
    const metaObj = { ...(rec.meta || {}) };
    if (rec.qualitySnapshot) metaObj.qualitySnapshot = rec.qualitySnapshot;
    if (rec.comps != null) metaObj.comps = rec.comps;
    if (rec.unit != null) metaObj.unit = rec.unit;
    if (rec.factor != null) metaObj.factor = rec.factor;
    if (rec.formatVersion != null) metaObj.formatVersion = rec.formatVersion;
    if (rec.unmatchedRefs != null) metaObj.unmatchedRefs = rec.unmatchedRefs;
    if (rec.unmatchedConfirmed != null) metaObj.unmatchedConfirmed = rec.unmatchedConfirmed;
    if (rec.supplierWo != null) metaObj.supplierWo = rec.supplierWo;
    if (rec.outsourceWo != null) metaObj.outsourceWo = rec.outsourceWo;
    if (rec.boards != null) metaObj.boards = rec.boards;
    if (rec.pads != null) metaObj.pads = rec.pads;
    if (rec.rows != null) metaObj.rows = rec.rows;
    if (rec.isDefault != null) metaObj.isDefault = rec.validationSource === 'server_verified' && rec.kind === 'place' ? false : rec.isDefault;
    if (rec.placeMatch != null) metaObj.placeMatch = rec.placeMatch;
    if (rec.note != null) metaObj.note = rec.note;
    if (rec.stencil) metaObj.stencil = rec.stencil;
    const isSpec = rec.kind === "spec";
    if (isSpec) {
      if (rec.basedOn) metaObj.basedOn = rec.basedOn;
      metaObj.isDefault = !!rec.makeDefault;
    }
    const metaJson = JSON.stringify(metaObj);

    // D1 寫入 records 與 audit_log；料號規格的版本號在同一句 INSERT 內依同料號遞增（不怕同時儲存取到同號以外的競態）；
    // 已刪除但還救得回的版本也算在內，救回時才不會有兩個同號的版本
    const reviewOnInsert = rec.kind === 'spi' && rec.validationSource === 'server_verified';
    const lifecycleSql = reviewOnInsert ? `CASE WHEN EXISTS (SELECT 1 FROM records prior
      WHERE prior.kind='spi' AND prior.part=? AND prior.rev=? AND prior.side=?
        AND prior.lifecycle IN ('active','pending_review')
        AND ((? <> '' AND prior.work_order=?) OR (? <> '' AND prior.measured_date=?)))
      THEN 'pending_review' ELSE ? END` : '?';
    const insertRec = this.db.prepare(`
      INSERT INTO records (id, kind, part, rev, lot, side, vendor, place_id, name, user, created, bytes, gz_bytes, sha256, meta,
        work_order, measured_date, lifecycle, validation_source, unmatched_refs)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${isSpec ? "json_set(?, '$.ver', (SELECT COALESCE(MAX(v), 0) + 1 FROM (SELECT json_extract(meta, '$.ver') AS v FROM records WHERE kind = 'spec' AND part = ? UNION ALL SELECT json_extract(json_extract(value, '$.row.meta'), '$.ver') FROM system_settings WHERE key >= 'trash:' AND key < 'trash;' AND json_extract(value, '$.row.kind') = 'spec' AND json_extract(value, '$.row.part') = ?)))" : "?"}, ?, ?, ${lifecycleSql}, ?, ?)
    `).bind(
      rec.id,
      rec.kind || "",
      rec.part || "",
      rec.rev || "",
      rec.lot || "",
      rec.side || "",
      rec.vendor || "",
      rec.placeId || rec.place_id || "",
      rec.name || "",
      rec.user || "",
      now,
      rec.bytes || 0,
      rec.gz_bytes || gzBuffer.length,
      rec.sha256 || "",
      metaJson,
      ...(isSpec ? [rec.part || "", rec.part || ""] : []),
      rec.workOrder || '', rec.measuredDate || '',
      ...(reviewOnInsert ? [rec.part, rec.rev, rec.side, rec.workOrder || '', rec.workOrder || '', rec.measuredDate || '', rec.measuredDate || ''] : []),
      rec.lifecycle || 'legacy', rec.validationSource || 'legacy',
      JSON.stringify(rec.unmatchedRefs || [])
    );

    const detailJson = JSON.stringify({
      kind: rec.kind,
      lot: rec.lot || "",
      part: rec.part,
      rev: rec.rev || "",
      name: rec.name,
      sha256: rec.sha256,
      bytes: rec.bytes,
    });

    const insertAudit = this.db.prepare(`
      INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
      VALUES (?, ?, 'create', 'record', ?, ?)
    `).bind(now, rec.user || "", rec.id, detailJson);

    // 建立＋設為預設在同一個 batch（交易）內完成：清掉同料號其他版本的預設、寫入切換稽核
    const stmts = [insertRec, insertAudit];
    if (rec.kind === 'place' && rec.validationSource === 'server_verified') {
      for (const side of rec.sides || [rec.side]) stmts.push(this.db.prepare(
        `INSERT INTO coordinate_scopes(part,rev,side,record_id) VALUES (?,?,?,?)`
      ).bind(rec.part, rec.rev, side, rec.id));
    }
    if (isSpec && rec.makeDefault) stmts.push(...this.specDefaultStmts(rec.id, rec.part, rec.user || "", now));
    // 座標檔上傳時勾選「設為預設」：同一個交易內清除同範圍其他預設並記錄切換，避免留下多個預設
    if (rec.kind === "place" && rec.isDefault && rec.validationSource !== 'server_verified') stmts.push(...this.placeDefaultStmts(rec, rec.user || "", now));

    try {
      await this.db.batch(stmts);
    } catch (e) {
      // 丟錯不等於沒寫入：D1 可能已提交，只是回應沒有送回。先查再決定，不可直接刪掉唯一的原始檔（驗收第 2 項）
      let saved;
      try { saved = await this.getRecord(rec.id); }
      catch (q) {
        console.error(`存檔結果無法確認，保留原始檔（${maskRef(rec.id)}）：${q && q.message ? q.message : q}`);
        throw e;
      }
      if (saved) {
        // 同 id 不等於這次存檔成功：kind 與 sha256 都相符才是已提交；不符可能是別筆紀錄占用此 id，
        // 不可冒認成功，也不可刪掉原始檔（可能屬於既有紀錄），保留並拋原錯
        if (saved.kind === (rec.kind || "") && saved.sha256 === (rec.sha256 || ""))
          return this.createdResult(rec, metaObj, reviewOnInsert);
        console.error(`存檔失敗且同代碼紀錄內容不符，保留原始檔（${maskRef(rec.id)}）`);
        throw e;
      }
      await deleteBlob(this.r2, `records/${rec.id}`);
      if (rec.kind === 'place' && rec.validationSource === 'server_verified') {
        const checked = await Promise.all((rec.sides || [rec.side]).map(side => this.coordinateScope(rec.part, rec.rev, side)));
        const conflict = checked.find(Boolean);
        if (conflict) return { error: '同料號、版次與面別已有受控座標檔', code: 'version_conflict', existing: conflict.id, status: 409 };
      }
      if (rec.kind === 'spi' && rec.validationSource === 'server_verified') {
        const dup = await this.measurementFingerprint(rec.part, rec.rev, rec.side, rec.sha256);
        if (dup) return { error: '這個量測檔已匯入', code: 'duplicate_file', existing: dup.id, status: 409 };
      }
      throw e;
    }
    return this.createdResult(rec, metaObj, reviewOnInsert);
  }

  /** 新紀錄寫入後的回傳內容；規格版本號、待判定狀態以資料庫為準 */
  async createdResult(rec, metaObj, reviewOnInsert) {
    if (rec.kind === "spec") {
      const row = await this.db.prepare(`SELECT meta FROM records WHERE id = ? LIMIT 1`).bind(rec.id).first();
      Object.assign(metaObj, parseDbJson(row?.meta, {}, "records meta"));
      const { makeDefault, ...out } = rec;
      return { record: { ...out, ver: metaObj.ver, isDefault: !!metaObj.isDefault, meta: metaObj } };
    }
    if (reviewOnInsert) {
      const inserted = await this.getRecord(rec.id);
      return { record: { ...rec, lifecycle: inserted.lifecycle, meta: metaObj } };
    }
    return { record: { ...rec, meta: metaObj } };
  }

  /** 紀錄還在但原始檔已遺失時，用剛上傳的同一份內容補回。指紋必須相同（呼叫端已由伺服器重算） */
  async restoreMissingFile(existing, gzBuffer, sha256 = existing.sha256) {
    const key = `records/${existing.id}`;
    if (!sha256 || existing.sha256 !== sha256) return {};
    try {
      if (await blobExists(this.r2, key)) return {};
      await this.r2.put(key, gzBuffer, { httpMetadata: { contentType: "application/gzip" }, customMetadata: { sha256 } });
    } catch (e) {
      // 補存只是附帶修復：R2 異常降級為未補存（呼叫端照常回重複／既有結果），不把整筆請求變成 500；log 去敏
      console.error(`原始檔補存失敗，略過補存（${maskRef(key)}）：${maskRef(e && e.message ? e.message : e)}`);
      return {};
    }
    console.error(`原始檔遺失，已用重新上傳的同一份內容補存（${maskRef(key)}）`);
    return { restored: true };
  }

  // --- 料號規格（kind:"spec"）---

  /** 同料號目前標為預設的料號規格 id（正常只有 0 或 1 筆） */
  async specDefaults(part) {
    const { results = [] } = await this.db.prepare(
      `SELECT id FROM records WHERE kind = 'spec' AND part = ? AND json_extract(meta, '$.isDefault') = 1`
    ).bind(part).all();
    return results.map((r) => r.id);
  }

  /** 把 id 設為同料號唯一預設版的語句。全部在 batch 執行當下選取資料列：
   *  先寫稽核（from＝此刻同料號其他預設版），再清除其他預設、設定目標；同時發生的請求依序執行，from 記錄的是實際被取代的版本 */
  specDefaultStmts(id, part, user, now) {
    return [
      this.db.prepare(
        `INSERT INTO audit_log (at, by, action, target_type, target_id, detail) VALUES (?, ?, 'set_default_spec', 'record', ?,
          json_set(?, '$.from', json((SELECT json_group_array(id) FROM records WHERE kind = 'spec' AND part = ? AND id <> ? AND json_extract(meta, '$.isDefault') = 1))))`
      ).bind(now, user, id, JSON.stringify({ action: "set_default_spec", kind: "spec", part, to: id }), part, id),
      this.db.prepare(
        `UPDATE records SET meta = json_set(meta, '$.isDefault', json('false')) WHERE kind = 'spec' AND part = ? AND id <> ? AND json_extract(meta, '$.isDefault') = 1`
      ).bind(part, id),
      this.db.prepare(
        `UPDATE records SET meta = json_set(meta, '$.isDefault', json('true')) WHERE id = ? AND kind = 'spec'`
      ).bind(id),
    ];
  }

  /** 依料號列出料號規格版本（版本號由新到舊；建立時間、id 只作同號時的備援排序），meta 攤平為 ver／isDefault／note／basedOn。
   *  清單上限 200 版，但預設版一律包含（BE3）：預設是舊版且版本數超過 200 時，
   *  只取最新 200 版會讓呼叫端（captureDefaultSpec、規格清單 UI）誤判「無預設」。 */
  async getSpecsForPart(part) {
    if (!part) return [];
    const { results = [] } = await this.db.prepare(
      `SELECT id, part, name, user, created, bytes, sha256, meta FROM records
       WHERE kind = 'spec' AND part = ? AND (
         id IN (SELECT id FROM records WHERE kind = 'spec' AND part = ?
                ORDER BY json_extract(meta, '$.ver') DESC, created DESC, id DESC LIMIT 200)
         OR json_extract(meta, '$.isDefault') = 1
       )
       ORDER BY json_extract(meta, '$.ver') DESC, created DESC, id DESC`
    ).bind(part, part).all();
    return results.map((r) => {
      const m = parseDbJson(r.meta, {}, `records ${r.id} meta`);
      return { id: r.id, kind: "spec", part: r.part, name: r.name, user: r.user, created: r.created, bytes: r.bytes, sha256: r.sha256,
        ver: Number.isFinite(m.ver) ? m.ver : 0, isDefault: !!m.isDefault, note: m.note || "", basedOn: m.basedOn || "" };
    });
  }

  /** 設定料號規格預設版：任何登入者都可以（D5）；原子切換並記錄前後版本 */
  async setDefaultSpec(id, user) {
    if (!id || !ID_RE.test(id)) return { error: "料號規格代碼格式不正確", status: 400 };
    const target = await this.getRecord(id);
    if (!target || target.kind !== "spec") return { error: "找不到指定的料號規格", status: 404 };
    const prev = await this.specDefaults(target.part);
    if (prev.length === 1 && prev[0] === id) return { success: true, defaultId: id, part: target.part, unchanged: true };
    await this.db.batch(this.specDefaultStmts(id, target.part, user, Date.now()));
    // 回傳稽核實際記錄的 from（batch 執行當下的前一預設版）
    const row = await this.db.prepare(
      `SELECT detail FROM audit_log WHERE action = 'set_default_spec' AND target_id = ? ORDER BY seq DESC LIMIT 1`
    ).bind(id).first();
    const from = parseDbJson(row?.detail, {}, "audit_log detail").from || [];
    return { success: true, defaultId: id, part: target.part, from };
  }

  /** 把座標檔 id 設為同料號（同面別；無面別者視為兩面通用）唯一預設版的語句。與 specDefaultStmts 相同，
   *  全部在 batch 執行當下選取資料列：先寫稽核（from＝此刻同範圍其他預設版），再清除其他預設、設定目標 */
  placeDefaultStmts(target, user, now) {
    const id = target.id, part = target.part || "", side = target.side || "";
    const scope = `kind = 'place' AND part = ? AND id <> ? AND (? = '' OR side = ? OR side = '' OR side IS NULL)`;
    const detail = { action: "set_default_place", kind: "place", target_id: id, to: id, part, rev: target.rev || "", side,
      name: target.name || "", sha256: target.sha256 || "" };
    return [
      this.db.prepare(
        `INSERT INTO audit_log (at, by, action, target_type, target_id, detail) VALUES (?, ?, 'set_default_place', 'record', ?,
          json_set(?, '$.from', json((SELECT json_group_array(id) FROM records WHERE ${scope} AND json_extract(meta, '$.isDefault') = 1))))`
      ).bind(now, user, id, JSON.stringify(detail), part, id, side, side),
      this.db.prepare(
        `UPDATE records SET meta = json_set(meta, '$.isDefault', json('false')) WHERE ${scope} AND json_extract(meta, '$.isDefault') = 1`
      ).bind(part, id, side, side),
      this.db.prepare(
        `UPDATE records SET meta = json_set(meta, '$.isDefault', json('true')) WHERE id = ? AND kind = 'place'`
      ).bind(id),
    ];
  }

  /** 設定指定座標檔為預設版本：原子切換並記錄前後版本；已是唯一預設時不重複寫稽核 */
  async setDefaultPlacement(id, user) {
    if (!id || !ID_RE.test(id)) return { error: "座標檔代碼格式不正確", status: 400 };
    const target = await this.getRecord(id);
    if (!target || target.kind !== "place") return { error: "找不到指定的座標檔", status: 404 };
    const part = target.part, side = target.side || "";
    const { results: prev = [] } = await this.db.prepare(
      `SELECT id FROM records WHERE kind = 'place' AND part = ? AND (? = '' OR side = ? OR side = '' OR side IS NULL) AND json_extract(meta, '$.isDefault') = 1`
    ).bind(part, side, side).all();
    if (prev.length === 1 && prev[0].id === id) return { success: true, defaultId: id, part, side, unchanged: true };
    await this.db.batch(this.placeDefaultStmts(target, user, Date.now()));
    const row = await this.db.prepare(
      `SELECT detail FROM audit_log WHERE action = 'set_default_place' AND target_id = ? ORDER BY seq DESC LIMIT 1`
    ).bind(id).first();
    const from = parseDbJson(row?.detail, {}, "audit_log detail").from || [];
    return { success: true, defaultId: id, part, side, from };
  }

  /** 更新紀錄中繼資料（顯示檔名、工單號與備註），原子寫入 audit_log */
  async updateRecordMeta(id, patch, user, isAdmin = false) {
    if (!id || !ID_RE.test(id)) return { error: "紀錄代碼格式不正確", status: 400 };
    const target = await this.getRecord(id);
    if (!target) return { error: "找不到這筆紀錄", status: 404 };
    const patchKeys = Object.keys(patch || {});
    if (target.kind === "spec" && patchKeys.some(key => key !== 'name'))
      return { error: "料號規格版本不能修改內容或備註，僅可由管理者重新命名；若要調整規格請另存新版本", status: 400 };
    if (!isAdmin) return { error: '只有管理者可以修改量測中繼資料', status: 403 };
    if ((target.kind === 'place' || target.kind === 'layout') && ['workOrder', 'measuredDate', 'lot'].some(key => patch[key] !== undefined))
      return { error: target.kind === 'layout' ? '板面圖檔不能修改量測鑑別欄位' : '座標檔不能修改量測鑑別欄位', status: 422 };

    const m = parseDbJson(target.meta, {}, `records ${target.id} meta`);
    const changes = {};

    const newName = patch.name !== undefined ? patch.name : (target.name || '');
    if (patch.name !== undefined) {
      changes.name = { from: target.name || '', to: newName };
    }

    let newSupplierWo = m.supplierWo || "";
    if (patch.supplierWo !== undefined) {
      changes.supplierWo = { from: m.supplierWo || "", to: patch.supplierWo };
      newSupplierWo = patch.supplierWo;
    }
    let newOutsourceWo = m.outsourceWo || "";
    if (patch.outsourceWo !== undefined) {
      changes.outsourceWo = { from: m.outsourceWo || "", to: patch.outsourceWo };
      newOutsourceWo = patch.outsourceWo;
    }
    const newWorkOrder = patch.workOrder !== undefined ? patch.workOrder : target.work_order || '';
    const newMeasuredDate = patch.measuredDate !== undefined ? patch.measuredDate : target.measured_date || '';
    const newLot = patch.lot !== undefined ? patch.lot : target.lot || '';
    if (patch.workOrder !== undefined) changes.workOrder = { from: target.work_order || '', to: newWorkOrder };
    if (patch.measuredDate !== undefined) changes.measuredDate = { from: target.measured_date || '', to: newMeasuredDate };
    if (patch.lot !== undefined) changes.lot = { from: target.lot || '', to: newLot };
    if (target.kind === 'spi' && target.validation_source === 'server_verified' && !newWorkOrder && !newMeasuredDate)
      return { error: '製令工單與量測日期至少填一項', status: 422 };
    if (patch.note !== undefined) {
      changes.note = { from: m.note || "", to: patch.note };
    }
    // 只寫本次 patch 的欄位：整包 meta／未改欄位以讀取當下的舊值寫回，會覆寫同時寫入的新值（meta覆寫）。
    const now = Date.now();
    const sets = [], params = [];
    for (const [key, col, val] of [["name", "name", newName], ["workOrder", "work_order", newWorkOrder],
      ["measuredDate", "measured_date", newMeasuredDate], ["lot", "lot", newLot]]) {
      if (patch[key] !== undefined) { sets.push(`${col} = ?`); params.push(val); }
    }
    const metaSets = [["$.lastModified", now], ["$.modifiedBy", user]];
    if (patch.supplierWo !== undefined) metaSets.push(["$.supplierWo", newSupplierWo]);
    if (patch.outsourceWo !== undefined) metaSets.push(["$.outsourceWo", newOutsourceWo]);
    if (patch.note !== undefined) metaSets.push(["$.note", patch.note]);
    // meta 不是物件（損毀、null、純文字）時從空物件開始：json_set 對非物件不會寫入，會變成回成功但沒存
    sets.push(`meta = json_set(CASE WHEN json_valid(meta) THEN CASE json_type(meta) WHEN 'object' THEN meta ELSE '{}' END ELSE '{}' END, ${metaSets.map(([p]) => `'${p}', ?`).join(", ")})`);
    params.push(...metaSets.map(([, v]) => v));
    // 「工單與日期至少填一項」在寫入當下以資料庫現值判定：只用讀取時的舊值檢查，兩人各清一欄會兩欄都空。
    // 稽核與更新用同一個條件，稽核排在前面（同一交易內兩句看到的是同一份資料），沒寫入就不留稽核。
    const guarded = patch.workOrder !== undefined || patch.measuredDate !== undefined;
    const wo = patch.workOrder !== undefined ? "?" : "COALESCE(work_order, '')";
    const md = patch.measuredDate !== undefined ? "?" : "COALESCE(measured_date, '')";
    const where = "id = ?" + (guarded ? ` AND (kind <> 'spi' OR validation_source <> 'server_verified' OR ${wo} <> '' OR ${md} <> '')` : "");
    const whereParams = [id, ...(patch.workOrder !== undefined ? [newWorkOrder] : []), ...(patch.measuredDate !== undefined ? [newMeasuredDate] : [])];
    const updateStmt = this.db.prepare(
      `UPDATE records SET ${sets.join(", ")} WHERE ${where}`
    ).bind(...params, ...whereParams);

    const auditDetail = JSON.stringify({
      action: "update_meta",
      target_id: id,
      changes,
    });
    const auditStmt = this.db.prepare(
      `INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
       SELECT ?, ?, 'update_meta', 'record', ?, ? WHERE EXISTS (SELECT 1 FROM records WHERE ${where})`
    ).bind(now, user, id, auditDetail, ...whereParams);

    const results = await this.db.batch([auditStmt, updateStmt]);
    if (!results[1]?.meta?.changes) {
      return guarded && await this.getRecord(id)
        ? { error: '製令工單與量測日期至少填一項；這筆紀錄剛被其他人修改，請重新整理後再改', status: 409 }
        : { error: "找不到這筆紀錄", status: 404 };
    }
    return { success: true, id, changes };
  }

  async archivePlacement(id, user, now = Date.now()) {
    const rec = await this.getRecord(id);
    if (!rec || rec.kind !== 'place') return { error: '找不到座標檔', status: 404 };
    if (rec.lifecycle === 'archived') return { ok: true, unchanged: true };
    if (rec.lifecycle !== 'active') return { error: '歷史座標檔不可直接封存', status: 409 };
    await this.db.batch([
      this.db.prepare(`UPDATE records SET lifecycle='archived' WHERE id=? AND lifecycle='active'`).bind(id),
      this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail) VALUES (?,?,'archive_place','record',?,?)`).bind(now,user,id,'{}'),
    ]);
    return { ok: true };
  }

  /** 解除封存：封存時沒有釋出料號、版次、面別的唯一範圍，所以改回有效不會和其他座標檔衝突 */
  async unarchivePlacement(id, user, now = Date.now()) {
    const rec = await this.getRecord(id);
    if (!rec || rec.kind !== 'place') return { error: '找不到座標檔', status: 404 };
    if (rec.lifecycle === 'active') return { ok: true, unchanged: true };
    if (rec.lifecycle !== 'archived') return { error: '只有已封存的座標檔可以解除封存', status: 409 };
    await this.db.batch([
      this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail) SELECT ?,?,'unarchive_place','record',?,?
        WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND lifecycle='archived')`)
        .bind(now, user, id, JSON.stringify({ kind: rec.kind, part: rec.part, rev: rec.rev, side: rec.side, name: rec.name, sha256: rec.sha256 }), id),
      this.db.prepare(`UPDATE records SET lifecycle='active' WHERE id=? AND lifecycle='archived'`).bind(id),
    ]);
    return { ok: true };
  }

  async judgeMeasurement(id, action, targetId, user, now = Date.now()) {
    const rec = await this.getRecord(id);
    if (!rec || rec.kind !== 'spi') return { error: '找不到量測紀錄', status: 404 };
    if (rec.lifecycle !== 'pending_review') return { error: '此紀錄已被判定', status: 409 };
    if (action === 'new_batch') {
      const results = await this.db.batch([
        this.db.prepare(`UPDATE records SET lifecycle='active' WHERE id=? AND lifecycle='pending_review'`).bind(id),
        this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail)
          SELECT ?,?,'new_batch','record',?,? WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND lifecycle='active')`).bind(now,user,id,'{}',id),
      ]);
      return results[0]?.meta?.changes ? { ok: true } : { error: '紀錄已由其他管理者判定', status: 409 };
    }
    if (action !== 'correct' || !ID_RE.test(targetId || '')) return { error: '請選擇要修正的紀錄', status: 400 };
    const target = await this.getRecord(targetId);
    if (!target || target.kind !== 'spi' || target.lifecycle !== 'active' || target.part !== rec.part || target.rev !== rec.rev || target.side !== rec.side)
      return { error: '被修正紀錄必須是相同料號、版次、面別的有效量測', status: 409 };
    const results = await this.db.batch([
      this.db.prepare(`UPDATE records SET lifecycle='active',supersedes_id=? WHERE id=? AND lifecycle='pending_review'
        AND EXISTS(SELECT 1 FROM records WHERE id=? AND lifecycle='active')`).bind(targetId,id,targetId),
      this.db.prepare(`UPDATE records SET lifecycle='superseded' WHERE id=? AND lifecycle='active'
        AND EXISTS(SELECT 1 FROM records WHERE id=? AND lifecycle='active' AND supersedes_id=?)`).bind(targetId,id,targetId),
      this.db.prepare(`INSERT INTO audit_log(at,by,action,target_type,target_id,detail)
        SELECT ?,?,'correct','record',?,? WHERE EXISTS(SELECT 1 FROM records WHERE id=? AND lifecycle='active' AND supersedes_id=?)`).bind(now,user,id,JSON.stringify({supersedes:targetId}),id,targetId),
    ]);
    return results[0]?.meta?.changes ? { ok: true, supersedes: targetId } : { error: '此紀錄已由其他管理者判定', status: 409 };
  }

  /** 取得檔案原始串流 */
  async getRecordFile(id) {
    if (!id || !ID_RE.test(id)) return null;
    return await this.r2.get(`records/${id}`);
  }

  /** 刪除紀錄：管理者可刪量測與座標；料號規格仍限上傳者；孤兒 R2 可重試 DELETE。
   *  刪除後保留 30 天可救回；permanent 只給「剛寫入就發現衝突、撤回自己」用，直接刪掉不留。 */
  async deleteRecord(id, user, now = Date.now(), { permanent = false } = {}) {
    if (!id || !ID_RE.test(id)) return { error: "紀錄 id 格式不正確", status: 400 };
    const rec = await this.getRecord(id);
    if (!rec) {
      // 已在「已刪除」裡：原始檔要留著才救得回，不可當成孤兒檔刪掉
      if (await this.trashEntry(id)) return { error: "找不到這筆紀錄（可能已被刪除）", status: 404 };
      const obj = await this.r2.get(`records/${id}`);
      if (!obj) return { error: "找不到這筆紀錄（可能已被刪除）", status: 404 };
      try {
        await this.r2.delete(`records/${id}`);
      } catch (e) {
        logFailure("R2 刪除孤兒原始檔失敗", id, e);
        return { error: "中繼已刪除，原始檔尚在雲端儲存", code: "r2_pending", id, status: 500 };
      }
      return { ok: true, orphan: true, deleted: id };
    }
    if (rec.kind === "spi" || rec.kind === "place" || rec.kind === "layout") {
      if (!(await this.isAdmin(user))) return { error: "需要管理者權限", status: 403 };
    } else if (rec.kind === "spec" && rec.user !== user) {
      return { error: `只有上傳者（${rec.user}）可以刪除這筆紀錄`, status: 403 };
    }

    let referencedSpiCount = 0;
    if (rec.kind === "place") {
      const row = await this.db.prepare(
        `SELECT COUNT(*) AS c FROM records WHERE kind = 'spi' AND place_id = ?`
      ).bind(id).first();
      referencedSpiCount = Number(row?.c) || 0;
    }

    let sides = [];
    if (rec.kind === "place" && !permanent) {
      const { results = [] } = await this.db.prepare(`SELECT side FROM coordinate_scopes WHERE record_id = ?`).bind(id).all();
      sides = results.map((x) => x.side);
    }

    const detailJson = JSON.stringify({
      kind: rec.kind,
      lot: rec.lot || "",
      part: rec.part,
      rev: rec.rev || "",
      side: rec.side || "",
      name: rec.name,
      sha256: rec.sha256,
      bytes: rec.bytes,
      user: rec.user,
      uploaded: rec.created,
      lifecycle: rec.lifecycle || "legacy",
      ...(rec.kind === "place" && referencedSpiCount ? { referenced_spi_count: referencedSpiCount } : {}),
    });

    const stmts = [
      this.db.prepare(`
        INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
        VALUES (?, ?, 'delete', 'record', ?, ?)
      `).bind(now, user, id, detailJson),
    ];
    if (rec.kind === "place") {
      stmts.push(this.db.prepare(`DELETE FROM coordinate_scopes WHERE record_id = ?`).bind(id));
    }
    if (!permanent) {
      stmts.push(this.db.prepare(`INSERT INTO system_settings(key, value) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM records WHERE id = ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(TRASH + id, JSON.stringify({ at: now, by: user, sides, row: rec }), id));
    }
    stmts.push(this.db.prepare(`DELETE FROM records WHERE id = ?`).bind(id));

    try {
      await this.db.batch(stmts);
    } catch (e) {
      logFailure("刪除紀錄寫入資料庫失敗", id, e);
      return { error: "資料庫暫時無法寫入，請稍後再試（紀錄未刪除）", status: 503 };
    }
    if (!permanent) return { ok: true, deleted: id, restorableUntil: now + TRASH_MS };
    try {
      await this.r2.delete(`records/${id}`);
    } catch (e) {
      logFailure("R2 刪除原始檔失敗", id, e);
      return { error: "中繼已刪除，原始檔尚在雲端儲存", code: "r2_pending", id, status: 500 };
    }
    return { ok: true, deleted: id };
  }

  // --- 已刪除的紀錄 ---

  /** 一筆已刪除的紀錄：{ at, by, sides, row }；沒有或內容壞掉回 null */
  async trashEntry(id) {
    if (!id || !ID_RE.test(id)) return null;
    const hit = await this.db.prepare(`SELECT value FROM system_settings WHERE key = ? LIMIT 1`).bind(TRASH + id).first();
    const t = parseDbJson(hit?.value, null, `trash ${id}`);
    return t && t.row && t.row.id === id ? t : null;
  }

  /** 還救得回的紀錄，最近刪除的在前（最多 200 筆，total 是全部筆數）；只回清單要用的欄位 */
  async listTrash(now = Date.now()) {
    const { results = [] } = await this.db.prepare(`SELECT json_extract(value, '$.at') AS deleted_at, json_extract(value, '$.by') AS deleted_by,
        json_extract(value, '$.row.id') AS id, json_extract(value, '$.row.kind') AS kind, json_extract(value, '$.row.part') AS part,
        json_extract(value, '$.row.rev') AS rev, json_extract(value, '$.row.side') AS side, json_extract(value, '$.row.lot') AS lot,
        json_extract(value, '$.row.work_order') AS work_order, json_extract(value, '$.row.measured_date') AS measured_date,
        json_extract(value, '$.row.name') AS name, json_extract(value, '$.row.user') AS user, json_extract(value, '$.row.created') AS created,
        COUNT(*) OVER () AS total
      FROM system_settings WHERE key >= ? AND key < ? AND json_extract(value, '$.at') > ?
      ORDER BY deleted_at DESC, id LIMIT 200`).bind(TRASH, TRASH_END, now - TRASH_MS).all();
    return { total: Number(results[0]?.total) || 0,
      records: results.map(({ total: _total, ...r }) => ({ ...r, restorable_until: Number(r.deleted_at) + TRASH_MS })) };
  }

  /** 救回：用原 id 寫回紀錄。已有相同檔案、同範圍座標檔等衝突時不覆蓋現有資料，回 409 說明原因。授權由呼叫端檢查管理者 */
  async restoreRecord(id, user, now = Date.now()) {
    if (!id || !ID_RE.test(id)) return { error: "紀錄代碼格式不正確", status: 400 };
    const t = await this.trashEntry(id);
    if (!t || !(t.at > now - TRASH_MS)) return { error: `找不到可以救回的紀錄（刪除超過 ${TRASH_DAYS} 天或已救回）`, status: 404 };
    const row = { ...t.row };
    if (!(await blobExists(this.r2, `records/${id}`))) return { error: "原始檔已不存在，無法救回", status: 409 };
    const conflict = await this.restoreConflict(row, t.sides || []);
    if (conflict) return conflict;

    // 刪除期間同範圍可能已另設預設：救回的版本不搶回預設
    const m = parseDbJson(row.meta, {}, `trash ${id} meta`);
    if (m.isDefault) {
      const taken = await this.db.prepare(`SELECT 1 FROM records WHERE kind = ? AND part = ? AND (kind = 'spec' OR ? = '' OR side = ? OR side = '')
        AND json_extract(meta, '$.isDefault') = 1 LIMIT 1`).bind(row.kind, row.part, row.side || "", row.side || "").first();
      if (taken) row.meta = JSON.stringify({ ...m, isDefault: false });
    }

    const cols = Object.keys(row).filter((c) => COLUMN_RE.test(c));
    const stmts = [
      this.db.prepare(`INSERT INTO records (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(...cols.map((c) => row[c])),
      this.db.prepare(`DELETE FROM system_settings WHERE key = ?`).bind(TRASH + id),
      ...(t.sides || []).map((side) => this.db.prepare(`INSERT INTO coordinate_scopes(part, rev, side, record_id) VALUES (?, ?, ?, ?)`).bind(row.part, row.rev, side, id)),
      // 刪除之後又匯入同工單或同日期的量測時，和一般上傳一樣交給管理者判定，不自動並列為兩份有效
      this.db.prepare(`UPDATE records SET lifecycle = 'pending_review' WHERE id = ? AND kind = 'spi' AND lifecycle = 'active' AND validation_source = 'server_verified'
        AND EXISTS (SELECT 1 FROM records p WHERE p.kind = 'spi' AND p.id <> records.id AND p.part = records.part AND p.rev = records.rev AND p.side = records.side
          AND p.created > ? AND p.lifecycle IN ('active', 'pending_review')
          AND ((records.work_order <> '' AND p.work_order = records.work_order) OR (records.measured_date <> '' AND p.measured_date = records.measured_date)))`).bind(id, t.at),
      this.db.prepare(`INSERT INTO audit_log (at, by, action, target_type, target_id, detail) VALUES (?, ?, 'restore', 'record', ?, ?)`)
        .bind(now, user, id, JSON.stringify({ kind: row.kind, lot: row.lot || "", part: row.part, rev: row.rev || "", side: row.side || "", name: row.name, sha256: row.sha256, deleted_at: t.at, deleted_by: t.by })),
    ];
    try {
      await this.db.batch(stmts);
    } catch (e) {
      // 可能是同時救回或同時上傳；交易已整批取消，現有資料不變
      logFailure("救回紀錄寫入資料庫失敗", id, e);
      return (await this.restoreConflict(row, t.sides || [])) || { error: "資料庫暫時無法寫入，請稍後再試（尚未救回）", status: 503 };
    }
    const saved = await this.getRecord(id);
    return { ok: true, restored: id, lifecycle: saved?.lifecycle || row.lifecycle };
  }

  /** 救回前檢查現有資料是否已占用相同位置 */
  async restoreConflict(row, sides) {
    const busy = (error, existing) => ({ error, code: "restore_conflict", existing, status: 409 });
    if (await this.getRecord(row.id)) return busy("這筆紀錄已經救回", row.id);
    for (const side of sides) {
      const hit = await this.coordinateScope(row.part, row.rev, side);
      if (hit) return busy("同料號、版次與面別已有另一份座標檔，請先刪除那一份再救回", hit.id);
    }
    if (row.kind === "layout" && row.lifecycle === "active") {
      const [hit] = await this.layoutScopeOwners(row.part, row.rev, row.side, parseDbJson(row.meta, {}, `trash ${row.id} meta`).layer || "");
      if (hit) return busy("同料號、版次、面別與圖層已有另一份板面圖檔，請先刪除那一份再救回", hit.id);
    }
    if (row.kind === "spi" && row.validation_source === "server_verified") {
      const hit = await this.measurementFingerprint(row.part, row.rev, row.side, row.sha256);
      if (hit) return busy("這個量測檔已重新匯入，不需要救回", hit.id);
    }
    const dup = await this.findDuplicate(row);
    if (dup) return busy("相同內容的檔案已重新上傳，不需要救回", dup);
    if (row.supersedes_id && row.lifecycle === "active") {
      const hit = await this.db.prepare(`SELECT id FROM records WHERE supersedes_id = ? AND lifecycle = 'active' LIMIT 1`).bind(row.supersedes_id).first();
      if (hit) return busy("它修正的那筆紀錄已由另一份量測取代，請先刪除那一份再救回", hit.id);
    }
    return null;
  }

  /** 排程：永久刪除滿 30 天的紀錄。先刪原始檔再刪這一列，原始檔刪不掉就留到下次重試 */
  async purgeTrash(now = Date.now(), limit = 10) {
    const { results = [] } = await this.db.prepare(`SELECT key, value FROM system_settings WHERE key >= ? AND key < ? AND json_extract(value, '$.at') <= ? LIMIT ?`)
      .bind(TRASH, TRASH_END, now - TRASH_MS, limit).all();
    let purged = 0;
    for (const { key, value } of results) {
      const id = key.slice(TRASH.length), row = parseDbJson(value, {}, key).row || {};
      try { await this.r2.delete(`records/${id}`); } catch (e) { logFailure("R2 刪除滿 30 天的原始檔失敗，下次再試", id, e); continue; }
      await this.db.batch([
        this.db.prepare(`DELETE FROM system_settings WHERE key = ?`).bind(key),
        this.db.prepare(`INSERT INTO audit_log (at, by, action, target_type, target_id, detail) VALUES (?, '系統', 'purge', 'record', ?, ?)`)
          .bind(now, id, JSON.stringify({ kind: row.kind, lot: row.lot || "", part: row.part, rev: row.rev || "", side: row.side || "", name: row.name, sha256: row.sha256 })),
      ]);
      purged++;
    }
    return purged;
  }

  // --- audit_log 表操作 ---

  async listAuditLog(_limit = 50, beforeSeq = null) {
    // H-4: 稽核頁 API 忽略 limit 參數，一律 LIMIT 51 (每頁 50 筆)
    const rawBefore = beforeSeq != null ? String(beforeSeq).trim() : "";
    const beforeNum = rawBefore ? Number(rawBefore) : NaN;
    const hasCursor = Number.isSafeInteger(beforeNum) && beforeNum > 0;
    // F-2, L-6: SELECT a.seq, a.at, a.by, a.action, a.target_type, a.target_id, a.detail, r.id AS live FROM audit_log a LEFT JOIN records r ON r.id = a.target_id [WHERE a.seq < ?] ORDER BY a.seq DESC LIMIT 51
    const sql = `
      SELECT a.seq, a.at, a.by, a.action, a.target_type, a.target_id, a.detail, r.id AS live
      FROM audit_log a
      LEFT JOIN records r ON a.target_id = r.id
      ${hasCursor ? "WHERE a.seq < ?" : ""}
      ORDER BY a.seq DESC
      LIMIT 51
    `;
    const params = hasCursor ? [beforeNum] : [];
    const { results = [] } = await this.db.prepare(sql).bind(...params).all();
    const sliced = results.slice(0, 50);
    const entries = sliced.map((row) => {
      const d = parseDbJson(row.detail, {}, `audit_log ${row.seq} detail`);
      let status = "完成";
      if (d.done === false) {
        status = "未完成";
      } else if (row.action === "migrate_exclude") {
        status = "遷移時排除（未搬到新站）";
      } else if (row.action === "delete" || row.action === "share_revoke") {
        status = "刪除";
      } else if (row.target_type === "record") {
        status = (row.live != null || Boolean(row.target_exists))
          ? (row.action === "create" ? "已存檔" : "完成")
          : "目標已不在本站";
      }
      return {
        seq: row.seq,
        action: row.action,
        at: row.at,
        by: row.by,
        target_type: row.target_type,
        id: (row.target_type === "share" && row.target_id) ? row.target_id.slice(0, 6) : row.target_id,
        status,
        ok: d.done !== false,
        ...d,
      };
    });
    const hasMore = results.length > 50;
    entries.hasMore = hasMore;
    entries.next = hasMore && entries.length ? entries[entries.length - 1].seq : null;
    return entries;
  }

  /** 管理者刪除單筆稽核紀錄：同一 batch 先寫 audit_delete 列（記下被刪列摘要），再刪除原列。
   *  audit_delete 列不可刪除；同時刪同一列時只有一個成功、只留一筆 audit_delete。授權由呼叫端（Worker）檢查管理者。 */
  async deleteAuditEntry(seq, user) {
    const n = Number(seq);
    if (!Number.isSafeInteger(n) || n <= 0) return { error: "稽核紀錄編號格式不正確", status: 400 };
    const row = await this.db.prepare(
      `SELECT seq, at, by, action, target_type, target_id, detail FROM audit_log WHERE seq = ?`
    ).bind(n).first();
    if (!row) return { error: "找不到這筆稽核紀錄", status: 404 };
    if (row.action === "audit_delete") return { error: "刪除稽核的紀錄不能刪除", status: 409 };
    const d = parseDbJson(row.detail, {}, `audit_log ${row.seq} detail`);
    const pick = (k) => (typeof d[k] === "string" ? d[k] : "");
    const detail = JSON.stringify({ deleted: {
      seq: row.seq, at: row.at, by: row.by, action: row.action, target_type: row.target_type,
      // 分享的 target_id 在 backfill 前可能是明文 token：audit_delete 摘要只留前 6 碼
      target_id: row.target_type === "share" && row.target_id ? row.target_id.slice(0, 6) : row.target_id,
      kind: pick("kind"), part: pick("part"), lot: pick("lot"), rev: pick("rev"), side: pick("side"), name: pick("name"), sha256: pick("sha256"),
    } });
    let results;
    try {
      results = await this.db.batch([
        this.db.prepare(`INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
          SELECT ?, ?, 'audit_delete', 'audit', ?, ? WHERE EXISTS (SELECT 1 FROM audit_log WHERE seq = ? AND action <> 'audit_delete')`)
          .bind(Date.now(), user, String(n), detail, n),
        this.db.prepare(`DELETE FROM audit_log WHERE seq = ? AND action <> 'audit_delete'`).bind(n),
      ]);
    } catch (e) {
      logFailure("刪除稽核紀錄寫入資料庫失敗", String(n), e);
      return { error: "資料庫暫時無法寫入，請稍後再試（稽核紀錄未刪除）", status: 503 };
    }
    if (!results?.[1]?.meta?.changes) return { error: "找不到這筆稽核紀錄", status: 404 };
    return { ok: true, deleted_seq: n };
  }

  // --- shares 表操作 ---

  /** 使用者目前有效（未撤銷、未到期）的分享筆數與總大小 */
  async activeShareUsage(user, now = Date.now()) {
    const row = await this.db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM shares WHERE user = ? AND revoked_at = 0 AND exp > ?`).bind(user, now).first();
    return { n: Number(row?.n) || 0, bytes: Number(row?.bytes) || 0 };
  }

  /**
   * 建立分享：handle 是非秘密識別碼（shares.id、R2 key、清單與 audit 都用它），
   * token 明文不進 D1／R2／audit，只存 tokenHash = SHA-256(token)（v10.142.0）。
   */
  async createShare(handle, tokenHash, name, user, gzBuffer, exp, now = Date.now(), quota = null) {
    await this.r2.put(`shares/${handle}`, gzBuffer, {
      httpMetadata: { contentType: "application/gzip" },
    });

    const cleanName = clean(name, 200);
    // 配額在 INSERT 當下原子判定（同一 batch 交易）：先查用量再建立的空窗會被併發繞過上限
    const insShare = quota
      ? this.db.prepare(`
          INSERT INTO shares (id, token_hash, user, name, created, exp, bytes)
          SELECT ?, ?, ?, ?, ?, ?, ?
          WHERE (SELECT COUNT(*) FROM shares WHERE user = ? AND revoked_at = 0 AND exp > ?) < ?
            AND (SELECT COALESCE(SUM(bytes), 0) FROM shares WHERE user = ? AND revoked_at = 0 AND exp > ?) + ? <= ?
        `).bind(handle, tokenHash, user, cleanName, now, exp, gzBuffer.length,
          user, now, quota.maxN, user, now, gzBuffer.length, quota.maxBytes)
      : this.db.prepare(`
          INSERT INTO shares (id, token_hash, user, name, created, exp, bytes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).bind(handle, tokenHash, user, cleanName, now, exp, gzBuffer.length);

    const insAudit = this.db.prepare(`
      INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
      SELECT ?, ?, 'share_create', 'share', ?, ?
      WHERE EXISTS (SELECT 1 FROM shares WHERE id = ?)
    `).bind(now, user, handle, JSON.stringify({ name: cleanName, exp, bytes: gzBuffer.length }), handle);

    let results;
    try {
      results = await this.db.batch([insShare, insAudit]);
    } catch (e) {
      await deleteBlob(this.r2, `shares/${handle}`); // D1 寫入失敗不留 R2 孤兒
      throw e;
    }
    if (quota && !results?.[0]?.meta?.changes) {
      await deleteBlob(this.r2, `shares/${handle}`); // 超額被擋不留 R2 孤兒（稽核亦未寫入）
      return { error: "share_quota", status: 429 };
    }
    return { handle, expires: exp };
  }

  /**
   * 以連結 token 查分享：先比對 token_hash；未命中再走 legacy（backfill 前的舊列
   * id 仍是明文 token 且 token_hash=''）。handle 或雜湊本身當 token 都查不到。
   */
  async getShare(input) {
    if (!input || !ID_RE.test(input)) return null;
    const byHash = await this.db.prepare(
      `SELECT id, user, name, created, exp, bytes, revoked_at, revoked_by FROM shares WHERE token_hash = ? LIMIT 1`
    ).bind(shareTokenHash(input)).first();
    if (byHash) return byHash;
    return await this.db.prepare(
      `SELECT id, user, name, created, exp, bytes, revoked_at, revoked_by FROM shares WHERE id = ? AND token_hash = '' LIMIT 1`
    ).bind(input).first();
  }

  /** 以 handle 查分享（撤銷用；legacy 列的 handle 就是舊 id） */
  async getShareByHandle(handle) {
    if (!handle || !ID_RE.test(handle)) return null;
    return await this.db.prepare(
      `SELECT id, user, name, created, exp, bytes, revoked_at, revoked_by FROM shares WHERE id = ? LIMIT 1`
    ).bind(handle).first();
  }

  /** 分享本文以 handle 取檔（legacy 列 handle = 舊 id，key 相同） */
  async getShareFile(handle) {
    if (!handle || !ID_RE.test(handle)) return null;
    return await this.r2.get(`shares/${handle}`);
  }

  async listShares({ user, all = false, limit = 50, cursor = null }) {
    const lim = clampLimit(limit, 50, 101); // BE4：管理者 all 一頁 100＋探測 1 筆，101 不得被夾回 100
    // 明列欄位：永不回 token_hash（也不回未使用的 sha256）；legacy 只回布林旗標供揭露舊格式。
    // 注意：backfill 前 legacy 列的 id 仍是明文 token，清單會帶出，backfill 後即為 handle。
    const cols = "id, user, name, created, exp, bytes, revoked_at, revoked_by, (token_hash = '') AS legacy";
    // C14：游標分頁（created:id，新→舊），超過一頁的舊分享仍可查到並撤銷
    const cur = cursor && Number.isFinite(Number(cursor.created)) && typeof cursor.id === "string" ? cursor : null;
    const curSql = cur ? " AND (created < ? OR (created = ? AND id < ?))" : "";
    const curParams = cur ? [Number(cursor.created), Number(cursor.created), cursor.id] : [];
    let sql, params;
    if (all) {
      sql = `SELECT ${cols} FROM shares WHERE 1 = 1${curSql} ORDER BY created DESC, id DESC LIMIT ?`;
      params = [...curParams, lim];
    } else {
      sql = `SELECT ${cols} FROM shares WHERE user = ?${curSql} ORDER BY created DESC, id DESC LIMIT ?`;
      params = [user || "", ...curParams, lim];
    }
    const { results = [] } = await this.db.prepare(sql).bind(...params).all();
    return results;
  }

  /** 撤銷接受 handle（清單）或 token（剛建立的連結）；所有權規則不變，audit 只記 handle */
  async revokeShare(input, user, isAdmin = false, now = Date.now()) {
    const share = (await this.getShare(input)) || (await this.getShareByHandle(input));
    if (!share) return { error: "找不到分享連結", status: 404 };
    if (!isAdmin && share.user !== user) return { error: "無權限撤銷此分享連結", status: 403 };

    const updateShare = this.db.prepare(`
      UPDATE shares SET revoked_at = ?, revoked_by = ? WHERE id = ?
    `).bind(now, user, share.id);

    const insAudit = this.db.prepare(`
      INSERT INTO audit_log (at, by, action, target_type, target_id, detail)
      VALUES (?, ?, 'share_revoke', 'share', ?, ?)
    `).bind(now, user, share.id, JSON.stringify({ name: share.name, created: share.created }));

    await this.db.batch([updateShare, insAudit]);
    await deleteBlob(this.r2, `shares/${share.id}`);
    return { ok: true, handle: share.id };
  }

  // --- auth_attempts 表操作 (9.5 定案設計) ---

  /** 9.5 步驟 1: 取兩把鍵各自最新 5 筆 (以 UNION ALL 限制每把鍵 <= 5 列) */
  async getAuthAttempts(keyU, keyIp, now = Date.now()) {
    const sql = `
      SELECT 'u' AS k, at FROM (SELECT at FROM auth_attempts WHERE key_u = ?1 AND at > ?3 - 1800000 ORDER BY at DESC LIMIT ?4)
      UNION ALL
      SELECT 'ip' AS k, at FROM (SELECT at FROM auth_attempts WHERE key_ip = ?2 AND at > ?3 - 1800000 ORDER BY at DESC LIMIT ?5)
    `;
    const { results = [] } = await this.db.prepare(sql).bind(keyU, keyIp, now, LOCK_USER_FAILS, LOCK_IP_FAILS).all();
    return results;
  }

  /** 9.5 步驟 2: 原子條件式 INSERT (RETURNING id)；帳號 5 次、同一網路位置 30 次（公司共用出口 IP，不能一人打錯就鎖全公司） */
  async insertAuthAttemptAtomic(keyU, keyIp, now = Date.now()) {
    const sql = `
      INSERT INTO auth_attempts (key_u, key_ip, at)
      SELECT ?1, ?2, ?3
      WHERE (SELECT COUNT(*) = ?4 AND MAX(at) - MIN(at) < 900000 AND MAX(at) > ?3 - 900000
               FROM (SELECT at FROM auth_attempts WHERE key_u = ?1 AND at > ?3 - 1800000 ORDER BY at DESC LIMIT ?4)) = 0
        AND (SELECT COUNT(*) = ?5 AND MAX(at) - MIN(at) < 900000 AND MAX(at) > ?3 - 900000
               FROM (SELECT at FROM auth_attempts WHERE key_ip = ?2 AND at > ?3 - 1800000 ORDER BY at DESC LIMIT ?5)) = 0
      RETURNING id;
    `;
    const row = await this.db.prepare(sql).bind(keyU, keyIp, now, LOCK_USER_FAILS, LOCK_IP_FAILS).first();
    return row ? row.id : null;
  }

  /** 9.5 步驟 4: 登入成功時清除該帳號所有失敗記錄 */
  async clearAuthAttemptsForUser(keyU) {
    await this.db.prepare(`DELETE FROM auth_attempts WHERE key_u = ?`).bind(keyU).run();
  }

  /** 定時清除 30 分鐘前登入嘗試 (cron) */
  async purgeOldAuthAttempts(now = Date.now()) {
    const thirtyMinsAgo = now - 30 * 60_000;
    return await this.db.prepare(`DELETE FROM auth_attempts WHERE at < ?`).bind(thirtyMinsAgo).run();
  }
}
