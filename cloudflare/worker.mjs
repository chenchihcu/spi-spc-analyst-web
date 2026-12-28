import { configured, crossOrigin, CROSS_ORIGIN_ERROR, handle as handleAuth, users } from '../lib/auth-handler.mjs';
import { SEC } from '../lib/security-headers.mjs';
import * as buildInfo from '#build-info';
import { reportOnlyCsp } from '../lib/csp.mjs';
import { CSP_REPORT_GROUP, CSP_REPORT_PATH, handleCspReport } from '../lib/csp-report.mjs';
import { handleHealth, HEALTH_PATH, markServerError } from '../lib/health.mjs';
import { maskRef, Repo, RESTORED_NOTE, TRASH_DAYS } from '../lib/repo.mjs';
import { checkMeta, checkMetaPatch, checkBatchDeleteIds, clean, MAX_GZ, MAX_RAW } from '../lib/records-core.mjs';
import { checkSpecBody, MAX_SPEC_RAW } from '../lib/part-spec-core.mjs';
import { handleAnalyze } from './ai.mjs';
import { handleShare } from '../lib/share-core.mjs';
import { readBodyLimited } from '../lib/body-limit.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { parseCsv, validatePlacement, validateMeasurement, placementSizeError } from '../lib/controlled-import.mjs';
import { parseXlsx } from '../lib/xlsx-table.mjs';
import { quickCheckGerber, GERBER_LIMITS } from '../lib/gerber-pads.mjs';

const sourceTable = (bytes, name) => /\.xlsx$/i.test(name || '') ? parseXlsx(bytes) : parseCsv(bytes);

const { APP_VERSION } = buildInfo;
// CSP 只回報版（健檢 Low）：build 時算出的內嵌 script 雜湊；Node 測試讀 lib/version.mjs，沒有雜湊就不送
const CSP_REPORT_ONLY = buildInfo.CSP_SCRIPT_HASHES?.length ? reportOnlyCsp(buildInfo.CSP_SCRIPT_HASHES) : '';

const plain = (message, status) => new Response(message, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
const json = (obj, status = 200) => Response.json(obj, { status, headers: { 'Cache-Control': 'no-store' } });
const MAX_PAGE_OFFSET = 5000;
const AUDIT_ADMIN_ONLY = '只有管理者可以查看稽核紀錄';
const SPEC_DEFAULT_ADMIN_ONLY = '只有管理者可以設定料號的預設規格';

const secure = (response, path = '') => {
  const h = new Headers(response.headers);
  for (const [k, v] of Object.entries(SEC)) h.set(k, v);
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (CSP_REPORT_ONLY) {
    h.set('Content-Security-Policy-Report-Only', CSP_REPORT_ONLY);
    h.set('Reporting-Endpoints', `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"`);
  }
  if (path.startsWith('/vendor/')) h.set('Cache-Control', 'public, max-age=604800');
  else if (!h.has('Cache-Control')) h.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: h });
};

const validDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
};

const parseMeta = rec => { try { const m = JSON.parse(rec.meta || '{}'); return m && typeof m === 'object' ? m : {}; } catch { return {}; } };
const sameList = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

/* 從 R2 讀回原檔並重算指紋；缺檔與解壓失敗分開回報 */
async function readRaw(repo, rec) {
  const file = await repo.getRecordFile(rec.id);
  if (!file) return { missing: true };
  try {
    const raw = gunzipSync(new Uint8Array(await file.arrayBuffer()), { maxOutputLength: MAX_RAW });
    return { raw, sha256: createHash('sha256').update(raw).digest('hex') };
  } catch { return { error: '原始檔解壓失敗' }; }
}

/* 受控座標原檔：指紋相同才解析；量測上傳與對應證明共用 */
async function verifiedPlacement(repo, place) {
  const file = await readRaw(repo, place);
  if (file.missing) return { missing: true, error: '受控座標原始檔不可讀取' };
  if (file.error) return { error: '受控座標原始檔不可驗證' };
  if (file.sha256 !== place.sha256) return { sha256: file.sha256, shaOk: false, error: '受控座標原始檔指紋不符' };
  const unit = parseMeta(place).unit;
  let parsed;
  try { parsed = validatePlacement(sourceTable(file.raw, place.name), { side: place.side, unit }); }
  catch (e) { parsed = { error: e.message }; }
  if (parsed.error) return { sha256: file.sha256, shaOk: true, error: '受控座標原始檔驗證失敗', detail: parsed };
  return { sha256: file.sha256, shaOk: true, unit, parsed };
}

/* 量測存檔當下的料號預設規格：規格檔重算指紋與內容後整份存進紀錄，之後改預設不影響重開時的界限（docs/spec-part-spec-rfc.md §2.4） */
async function captureDefaultSpec(repo, part) {
  const def = (await repo.getSpecsForPart(part)).find(s => s.isDefault);
  if (!def) return { proof: { state: 'none' } };
  const file = await readRaw(repo, def);
  const sc = file.raw && file.sha256 === def.sha256 ? checkSpecBody(file.raw, { part }) : { error: '指紋不符或無法讀取' };
  if (sc.error) return { error: `料號 ${part} 的預設規格 v${def.ver} 無法驗證，已停止存檔；請管理者改設其他版本為預設規格`, code: 'default_spec_unverifiable' };
  return { proof: { state: 'captured', id: def.id, ver: def.ver, sha256: def.sha256, user: def.user, created: def.created, snapshot: sc.spec } };
}

const sideCovered = (placeSide, side) => placeSide === 'BOTH' ? side === 'TOP' || side === 'BOT' : !!side && side === placeSide;

/* 對應證明：重算兩份原檔指紋、身分與位號對應，並與上傳時的快照比對（RFC-SPI-PROOF-20261028 §5.2） */
async function linkCheck(repo, rec) {
  const own = await readRaw(repo, rec);
  const measurement = { shaOk: !!own.sha256 && own.sha256 === rec.sha256, sha256: rec.sha256,
    ...(own.missing ? { error: '量測原始檔不存在' } : own.error ? { error: own.error } : {}) };
  if (!rec.place_id) return { linked: false, measurement, reimportedAs: await repo.reimportsOf(rec.id) };
  const proof = parseMeta(rec).placeProof;
  const snapshot = { present: !!(proof && typeof proof === 'object'), shaOk: null };
  const place = await repo.getRecord(rec.place_id);
  if (!place || place.kind !== 'place') return { linked: true, measurement, place: null, placeMissing: 'record', snapshot };
  const pv = await verifiedPlacement(repo, place);
  if (pv.missing) return { linked: true, measurement, place: null, placeMissing: 'file', snapshot };
  if (snapshot.present) snapshot.shaOk = proof.sha256 === place.sha256 && (!pv.sha256 || proof.sha256 === pv.sha256);
  const result = { linked: true, measurement, snapshot,
    place: { id: place.id, part: place.part, rev: place.rev, side: place.side, unit: parseMeta(place).unit || '',
      lifecycle: place.lifecycle, name: place.name, sha256: place.sha256, shaOk: pv.shaOk === true, ...(pv.error ? { error: pv.error } : {}) },
    identity: { partOk: rec.part === place.part, revOk: !!rec.rev && rec.rev === place.rev, sideOk: sideCovered(place.side, rec.side),
      proofPlaceIdOk: snapshot.present ? proof.placeId === rec.place_id : null } };
  if (!measurement.shaOk) result.refs = { error: measurement.error || '量測原始檔指紋不符，未重新比對位號' };
  else if (!pv.parsed) result.refs = { error: pv.error };
  else {
    let verified;
    try { verified = validateMeasurement(sourceTable(own.raw, rec.name), rec.side, pv.parsed); }
    catch (e) { verified = { error: e.message }; }
    if (verified.error) result.refs = { error: String(verified.error) };
    else {
      let confirmed; try { confirmed = JSON.parse(rec.unmatched_refs || '[]'); } catch { confirmed = []; }
      result.refs = { measured: verified.measuredRefs, matched: verified.measuredRefs - verified.missing.length,
        coordOnSide: verified.coordRefsOnSide, missing: verified.missing, wrongSide: verified.wrongSide,
        confirmed: Array.isArray(confirmed) ? confirmed : [], unmatchedConsistent: sameList(verified.missing, Array.isArray(confirmed) ? confirmed : []), error: null };
    }
  }
  return result;
}

// 管理者初始化（INITIAL_ADMIN_USER）只需成功一次：同一個 Worker 執行個體、同一個 D1 binding 做過就不再每個請求都寫
const BOOTSTRAPPED = new WeakSet();
async function bootstrapOnce(repo, env) {
  if (env.DB && typeof env.DB === 'object' && BOOTSTRAPPED.has(env.DB)) return;
  await repo.bootstrapAdmin(env.INITIAL_ADMIN_USER, users(env).has(String(env.INITIAL_ADMIN_USER || '').trim().toLowerCase()));
  if (env.DB && typeof env.DB === 'object') BOOTSTRAPPED.add(env.DB);
}

async function handleAdminApi(req, repo, user, env) {
  if (crossOrigin(req)) return json({ error: CROSS_ORIGIN_ERROR }, 403);
  await bootstrapOnce(repo, env);
  if (!(await repo.isAdmin(user))) return json({ error: '需要管理者權限' }, 403);
  const accounts = users(env);
  if (req.method === 'GET') {
    const roles = await repo.listAdminRoles();
    return json({ users: [...accounts.keys()].map(name => ({ user: name, isAdmin: roles.some(r => r.user === name) })) });
  }
  if (req.method !== 'PATCH') return json({ error: '不支援此操作' }, 405);
  let body; try { body = await req.json(); } catch { return json({ error: '請求主體必須為 JSON' }, 400); }
  if (!body || typeof body !== 'object') return json({ error: '請求主體必須為 JSON 物件' }, 400);
  const target = String(body.user || '').trim().toLowerCase();
  if (!accounts.has(target) || typeof body.isAdmin !== 'boolean') return json({ error: '帳號不存在或角色資料不正確' }, 400);
  const result = await repo.setAdminRole(target, body.isAdmin, user, [...accounts.keys()]);
  return json(result, result.status || 200);
}

async function handleRecordsApi(req, repo, user, env) {
  const url = new URL(req.url);
  if (crossOrigin(req)) return json({ error: CROSS_ORIGIN_ERROR }, 403);
  await bootstrapOnce(repo, env);
  const admin = await repo.isAdmin(user);

  if (req.method === 'GET') {
    const linkId = url.searchParams.get('link_check');
    if (linkId) {
      const rec = await repo.getRecord(linkId);
      if (!rec || rec.kind !== 'spi') return json({ error: '找不到這筆量測紀錄' }, 404);
      return json(await linkCheck(repo, rec));
    }
    // 刪除座標檔前：列出仍引用它的量測（筆數與最新 10 筆），exclude＝同批一併刪除的量測
    const refsFor = url.searchParams.get('place_refs');
    if (refsFor) {
      const exclude = (url.searchParams.get('exclude') || '').split(',').filter(Boolean);
      return json({ id: refsFor, ...(await repo.placeRefs(refsFor, exclude)) });
    }
    const id = url.searchParams.get('id');
    // 單筆 metadata
    if (id && url.searchParams.get('meta') === '1') {
      const rec = await repo.getRecord(id);
      if (!rec) return json({ error: '找不到這筆紀錄' }, 404);
      return json({ record: rec });
    }
    // 單筆原始檔下載 (回傳 gzip 串流)
    if (id) {
      const rec = await repo.getRecord(id);
      if (!rec) return json({ error: '找不到這筆紀錄' }, 404);
      const file = await repo.getRecordFile(id);
      if (!file) return json({ error: '找不到原始檔案' }, 404);
      return new Response(file.body, {
        headers: {
          'Content-Type': 'application/gzip',
          'Cache-Control': 'no-store',
          'X-Rec-Sha256': rec.sha256,
          'X-Raw-Bytes': String(rec.bytes),
        },
      });
    }

    // 稽核紀錄 (F-2: 支援 before 游標)
    if (url.searchParams.get('audit') === '1') {
      // 稽核紀錄只限管理者讀取（健檢 Low：原本所有登入者都能讀到全部人的操作）
      if (!admin) return json({ error: AUDIT_ADMIN_ONLY }, 403);
      const beforeSeq = url.searchParams.get('before') || null;
      const entries = await repo.listAuditLog(100, beforeSeq);
      const hasMore = entries.hasMore === true;
      return json({ entries, hasMore, next: hasMore ? entries.next : null });
    }

    // 已刪除、還救得回的紀錄：只限管理者（含別人刪除的內容摘要）
    if (url.searchParams.get('trash') === '1') {
      if (!admin) return json({ error: '只有管理者可以查看已刪除的紀錄' }, 403);
      return json({ ...(await repo.listTrash()), days: TRASH_DAYS });
    }

    const parseCursor = (raw) => {
      if (!raw) return [null, null];
      const parts = raw.split(',');
      if (parts.length !== 2) return [null, null];
      const t = parts[0].trim();
      const id = parts[1].trim();
      if (!t || !id) return [null, null];
      const n = Number(t);
      return Number.isSafeInteger(n) && n >= 0 ? [n, id] : [null, null];
    };

    // 已登錄的料號、版次、面別（上傳與登錄表單的選單）
    if (url.searchParams.get('catalog') === '1') return json({ parts: await repo.partCatalog(), me: user, isAdmin: admin });
    // 記錄庫：各類筆數（一次 GROUP BY）
    if (url.searchParams.get('counts') === '1') return json({ counts: await repo.recordCounts(), me: user, isAdmin: admin });
    // 記錄庫清單一頁：只取清單欄位，篩選（狀態、料號、版次、面別、關鍵字）在伺服器做，第一頁附總筆數
    if (url.searchParams.get('view') === 'page') {
      const kind = url.searchParams.get('kind') || 'spi';
      if (!['spi', 'place', 'layout'].includes(kind)) return json({ error: '紀錄類型不正確' }, 400);
      const rawCursor = url.searchParams.get('cursor') || '';
      const [cTs, cId] = rawCursor.startsWith('o:') ? [null, null] : parseCursor(rawCursor);
      const offset = rawCursor.startsWith('o:') ? Number(rawCursor.slice(2)) || 0 : 0;
      // 依量測日期／料號排序時以 offset 分頁；太深的頁數會讓資料庫逐筆略過大量資料，請改用篩選縮小範圍（健檢 Low）
      if (offset > MAX_PAGE_OFFSET) return json({ error: `分頁超過 ${MAX_PAGE_OFFSET} 筆，請用料號、版次或關鍵字縮小範圍` }, 400);
      const sort = ['created', 'measured', 'part'].includes(url.searchParams.get('sort')) ? url.searchParams.get('sort') : 'created';
      const page = await repo.pageRecords({ kind, q: url.searchParams.get('q'), lifecycle: url.searchParams.get('lifecycle') || null,
        part: url.searchParams.get('part') || null, rev: url.searchParams.get('rev') || null, side: url.searchParams.get('side') || null,
        placeId: url.searchParams.get('place_id') || null, sort, offset,
        cursorCreated: cTs, cursorId: cId, limit: url.searchParams.get('limit') || 50 });
      return json({ ...page, me: user, isAdmin: admin });
    }

    // 關鍵字搜尋
    const q = url.searchParams.get('q');
    if (q) {
      const [cTs, cId] = parseCursor(url.searchParams.get('cursor'));
      const results = await repo.searchRecords(q, 51, cTs, cId);
      const records = results.slice(0, 50), last = records[records.length - 1];
      return json({ records, next: results.length > 50 && last ? `${last.created},${last.id}` : null,
        me: user, isAdmin: admin, meta: { rows_read: results.length } });
    }

    // 分頁列表
    const limit = +url.searchParams.get('limit') || 50;
    const [cursorCreated, cursorId] = parseCursor(url.searchParams.get('cursor'));
    // 依料號查對應座標檔清單
    const placesFor = url.searchParams.get('places_for');
    if (placesFor) {
      const side = url.searchParams.get('side') || null;
      const result = await repo.getPlacementsForPart(placesFor, side, url.searchParams.get('rev') || '', cursorCreated, cursorId, limit);
      return json({ ...result, part: placesFor });
    }
    // 依料號、版次、面別查有效板面圖檔
    const layoutsFor = url.searchParams.get('layouts_for');
    if (layoutsFor) {
      const layouts = await repo.getLayoutsForPart(clean(layoutsFor, 64), clean(url.searchParams.get('rev'), 32), clean(url.searchParams.get('side'), 4));
      return json({ layouts, part: layoutsFor, me: user, isAdmin: admin });
    }
    // 依料號查料號規格版本清單
    const specsFor = url.searchParams.get('specs_for');
    if (specsFor) {
      const specs = await repo.getSpecsForPart(clean(specsFor, 64));
      return json({ specs, part: specsFor, me: user, isAdmin: admin });
    }

    const kind = url.searchParams.get('kind') || 'spi';
    const part = url.searchParams.get('part') || null;
    const rev = url.searchParams.get('rev') || null;
    const side = url.searchParams.get('side') || null;
    const workOrder = url.searchParams.get('work_order') || null;
    const measuredDate = url.searchParams.get('measured_date') || null;
    const lifecycle = url.searchParams.get('lifecycle') || null;
    const { records, next } = await repo.listRecords({ kind, part, rev, side, workOrder, measuredDate, lifecycle, cursorCreated, cursorId, limit });
    return json({ records, next, me: user, isAdmin: admin });
  }

  if (req.method === 'POST') {
    let m;
    try {
      m = JSON.parse(decodeURIComponent(req.headers.get('x-rec-meta') || ''));
    } catch {
      return json({ error: '紀錄欄位格式不正確' }, 400);
    }
    const chk = checkMeta(m, { controlled: true });
    if (chk.error) return json({ error: chk.error }, 400);
    if (chk.meta.kind === 'place' && !admin) return json({ error: '只有管理者可以上傳座標檔' }, 403);
    if (chk.meta.kind === 'layout' && !admin) return json({ error: '只有管理者可以登錄板面圖檔' }, 403);
    if (chk.meta.kind === 'place') chk.meta.isDefault = false;
    // 料號預設規格決定全團隊的 Cpk 判定，只有管理者能指定（健檢 M1）；一般使用者仍可新增規格版本
    if (chk.meta.kind === 'spec' && chk.meta.makeDefault && !admin) return json({ error: SPEC_DEFAULT_ADMIN_ONLY }, 403);

    const len = +req.headers.get('content-length') || 0;
    if (len > MAX_GZ) return json({ error: `檔案壓縮後 ${(len / 1048576).toFixed(1)} MB，超過上限 4 MB` }, 413);

    const rawBytes = +req.headers.get('x-raw-bytes') || 0;
    if (rawBytes > MAX_RAW) return json({ error: '解壓後原始大小超過上限 100 MB' }, 413);

    const clientSha = req.headers.get('x-raw-sha256') || '';
    if (!clientSha) return json({ error: '缺少 X-Raw-SHA256 驗證標頭' }, 400);

    const bodyBuf = await readBodyLimited(req, MAX_GZ);
    if (!bodyBuf) return json({ error: '檔案壓縮後超過上限 4 MB' }, 413);
    if (bodyBuf.length < 20 || bodyBuf[0] !== 0x1f || bodyBuf[1] !== 0x8b) {
      return json({ error: '資料格式不正確（需為 gzip 壓縮）' }, 400);
    }

    let bytes, sha256, specNote = null;   // 每種紀錄都由伺服器以解壓後的內容重算長度與指紋
    let verified = null, related = [], proof = null, layoutProof = null, specProof = null, layoutMeta = null;
    // 料號規格：伺服器解壓並驗證本體（格式、數值、標準化、料號一致），指紋由伺服器計算
    if (chk.meta.kind === 'spec') {
      let raw;
      try { raw = gunzipSync(bodyBuf, { maxOutputLength: MAX_SPEC_RAW }); } catch { return json({ error: '規格檔解壓失敗或超過上限' }, 400); }
      const sc = checkSpecBody(raw, chk.meta);
      if (sc.error) return json({ error: sc.error }, 400);
      sha256 = createHash('sha256').update(raw).digest('hex');
      if (sha256 !== clientSha) return json({ error: '規格檔指紋與 X-Raw-SHA256 不同' }, 400);
      bytes = raw.length;
      specNote = sc.spec.note; // 索引的備註一律取自已驗證的規格檔，不採用標頭欄位，避免同一版本有兩種說法
    } else {
      let raw;
      const rawLimit = chk.meta.kind === 'layout' ? GERBER_LIMITS.maxRawBytes : MAX_RAW;
      if (chk.meta.kind === 'layout' && rawBytes > rawLimit) return json({ error: `板面圖檔超過 ${rawLimit / 1048576} MB：請只輸出單一圖層` }, 413);
      try { raw = gunzipSync(bodyBuf, { maxOutputLength: rawLimit }); }
      catch { return json({ error: `檔案解壓失敗或解壓後超過 ${rawLimit / 1048576} MB` }, 400); }
      if (!raw.length) return json({ error: '檔案是空的' }, 400);
      bytes = raw.length;
      sha256 = createHash('sha256').update(raw).digest('hex');
      if (sha256 !== clientSha || (rawBytes && rawBytes !== bytes)) return json({ error: '原始檔指紋或大小與標頭不符' }, 422);
      if (chk.meta.kind === 'layout') {
        // 板面圖檔：只做輕量檢查（免費方案 CPU 10 ms）；完整解析與尺寸檢查由瀏覽器登錄前完成
        const q = quickCheckGerber(raw);
        if (q.error) return json(q, 422);
        const occupied = await repo.layoutScope(chk.meta.part, chk.meta.rev, chk.meta.side, chk.meta.layer);
        if (occupied) return occupied.sha256 === sha256 ? json({ record: occupied, existing: occupied.id, ...(await repo.restoreMissingFile(occupied, bodyBuf, sha256)) }, 200)
          : json({ error: '同料號、版次、面別與圖層已有板面圖檔；內容不同請用新版次，或由管理者刪除舊檔', code: 'version_conflict', existing: occupied.id }, 409);
        layoutMeta = { layer: chk.meta.layer, flashes: q.flashes, regions: q.regions, draws: q.draws, parser: q.parser, fileFunction: q.fileFunction, unit: q.unit };
      }
      let table;
      if (chk.meta.kind !== 'layout') try { table = sourceTable(raw, chk.meta.name); } catch (e) { return json({ error: e.message, code: 'source_parse' }, 422); }
      if (chk.meta.kind === 'layout') { /* 已於上方檢查 */ }
      else if (chk.meta.kind === 'place') {
        if (!chk.meta.side || !chk.meta.unit) return json({ error: '請選擇面別與單位' }, 422);
        verified = validatePlacement(table, chk.meta);
        if (verified.error) return json(verified, 422);
        const sizeErr = placementSizeError(verified.items, chk.meta.unit);
        if (sizeErr) return json(sizeErr, 422);
      } else {
        if (!chk.meta.rev || !chk.meta.side || !chk.meta.placeId || (!chk.meta.workOrder && !chk.meta.measuredDate))
          return json({ error: '請選擇正式料號、版次、面別與受控座標，並填寫製令工單或量測日期' }, 422);
        if (chk.meta.measuredDate && !validDate(chk.meta.measuredDate)) return json({ error: '量測日期格式或日期不正確' }, 422);
        if (chk.meta.sourceLegacyId) {
          const legacy = await repo.getRecord(chk.meta.sourceLegacyId);
          if (!legacy) return json({ error: '找不到要重新匯入的舊紀錄', code: 'legacy_source_missing' }, 422);
          if (legacy.kind !== 'spi' || legacy.validation_source !== 'legacy')
            return json({ error: '只有舊量測紀錄可以重新受控匯入', code: 'legacy_source_invalid' }, 422);
          if (legacy.sha256 !== sha256) return json({ error: '原始檔與舊紀錄不同，已停止', code: 'legacy_source_mismatch' }, 422);
        }
        const place = await repo.coordinateScope(chk.meta.part, chk.meta.rev, chk.meta.side);
        if (!place || place.id !== chk.meta.placeId || place.lifecycle !== 'active' || place.validation_source !== 'server_verified')
          return json({ error: '沒有對應的有效受控座標檔' }, 409);
        const pv = await verifiedPlacement(repo, place);
        if (pv.error) return json({ error: pv.error, ...(pv.detail ? { detail: pv.detail } : {}) }, 409);
        verified = validateMeasurement(table, chk.meta.side, pv.parsed);
        if (verified.error) return json(verified, 422);
        proof = { placeId: place.id, sha256: pv.sha256, part: place.part, rev: place.rev, side: place.side, unit: pv.unit || '',
          measuredSide: chk.meta.side, measuredRefs: verified.measuredRefs, matchedRefs: verified.measuredRefs - verified.missing.length,
          coordRefsOnSide: verified.coordRefsOnSide };
        const supplied = [...new Set(chk.meta.unmatchedRefs)].sort();
        if (verified.missing.length && (!chk.meta.unmatchedConfirmed || JSON.stringify(supplied) !== JSON.stringify(verified.missing)))
          return json({ error: '請確認全部無座標位號', code: 'unmatched_confirmation', missing: verified.missing, wrongSide: verified.wrongSide }, 422);
        if (chk.meta.layoutIds.length) {
          // 板面圖檔引用：同料號、版次、面別的有效檔，每個圖層最多一份；指紋取自資料庫，不採用用戶端
          const layouts = await Promise.all(chk.meta.layoutIds.map(id => repo.getRecord(id)));
          const bad = layouts.find(l => !l || l.kind !== 'layout' || l.lifecycle !== 'active' || l.part !== chk.meta.part || l.rev !== chk.meta.rev || l.side !== chk.meta.side);
          if (bad !== undefined) return json({ error: '板面圖檔與量測的料號、版次或面別不符，或已失效', code: 'layout_mismatch' }, 409);
          layoutProof = layouts.map(l => ({ id: l.id, sha256: l.sha256, layer: parseMeta(l).layer || '' }));
          if (new Set(layoutProof.map(l => l.layer)).size !== layoutProof.length) return json({ error: '同一圖層只能引用一份板面圖檔', code: 'layout_mismatch' }, 409);
        }
        const duplicate = await repo.measurementFingerprint(chk.meta.part, chk.meta.rev, chk.meta.side, sha256);
        if (duplicate) {
          const back = await repo.restoreMissingFile(duplicate, bodyBuf, sha256);
          return json({ error: `這個量測檔已匯入${back.restored ? RESTORED_NOTE : ''}`, code: 'duplicate_file', existing: duplicate.id, ...back }, 409);
        }
        const captured = await captureDefaultSpec(repo, chk.meta.part);
        if (captured.error) return json(captured, 409);
        specProof = captured.proof;
        related = await repo.relatedMeasurements(chk.meta.part, chk.meta.rev, chk.meta.side, chk.meta.workOrder, chk.meta.measuredDate);
      }
    }

    const now = Date.now();
    const { layoutIds, layer, ...metaFields } = chk.meta;
    const rec = {
      id: randomBytes(16).toString('base64url'),
      ...metaFields,
      ...(specNote != null ? { note: specNote } : {}),
      bytes,
      gz_bytes: bodyBuf.length,
      sha256,
      user,
      created: now,
      ...(proof ? { meta: { placeProof: { ...proof, at: now }, specProof: { ...specProof, at: now }, ...(layoutProof ? { layoutProof } : {}), ...(chk.meta.sourceLegacyId ? { sourceLegacyId: chk.meta.sourceLegacyId } : {}) } } : {}),
      ...(layoutMeta ? { meta: layoutMeta } : {}),
      ...(chk.meta.kind === 'spec' ? {} : {
        validationSource: 'server_verified', lifecycle: related.length ? 'pending_review' : 'active',
        ...(chk.meta.kind === 'layout' ? {} : chk.meta.kind === 'place' ? { comps: verified.items.length, sides: verified.sides, factor: verified.factor, formatVersion: verified.formatVersion }
          : { boards: verified.boards, rows: verified.points, pads: verified.pads,
            unmatchedRefs: verified.missing, unmatchedConfirmed: !!verified.missing.length, formatVersion: verified.formatVersion }),
      }),
    };

    const res = await repo.createRecord(rec, bodyBuf);
    if (res.error) return json(res, res.status || 500);
    if (chk.meta.kind === 'layout' && res.record) {
      // 同時上傳同一範圍：寫入前檢查都看到空範圍時，寫入後以最早寫入者為準，較晚者刪除自己（留稽核）並回傳衝突
      const owners = await repo.layoutScopeOwners(chk.meta.part, chk.meta.rev, chk.meta.side, chk.meta.layer);
      const first = owners[0];
      if (first && first.id !== res.record.id) {
        await repo.deleteRecord(res.record.id, user, undefined, { permanent: true });
        return first.sha256 === sha256 ? json({ record: first, existing: first.id }, 200)
          : json({ error: '同料號、版次、面別與圖層已有板面圖檔；內容不同請用新版次，或由管理者刪除舊檔', code: 'version_conflict', existing: first.id }, 409);
      }
    }
    const pending = res.record?.lifecycle === 'pending_review';
    return json({ ...res, ...(related.length ? { related } : {}) }, res.status || (pending ? 202 : 201));
  }

  if (req.method === 'PATCH') {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: '請求主體必須為 JSON' }, 400);
    }
    if (!body || typeof body !== 'object') return json({ error: '請求主體必須為 JSON 物件' }, 400);
    if (body.action === 'set_default_place') {
      return json({ error: '受控座標必須在匯入時明確選取，不能設為自動預設' }, 409);
    }
    if (body.action === 'set_default_spec') {
      if (!admin) return json({ error: SPEC_DEFAULT_ADMIN_ONLY }, 403);
      const res = await repo.setDefaultSpec(body.id, user);
      if (res.error) return json(res, res.status || 500);
      return json(res, 200);
    }
    if (body.action === 'update_meta') {
      if (!admin) return json({ error: '需要管理者權限' }, 403);
      const chk = checkMetaPatch(body);
      if (chk.error) return json({ error: chk.error }, 400);
      if (chk.patch.measuredDate && !validDate(chk.patch.measuredDate)) return json({ error: '量測日期格式或日期不正確' }, 422);
      const res = await repo.updateRecordMeta(body.id, chk.patch, user, admin);
      if (res.error) return json(res, res.status || 500);
      return json(res, 200);
    }
    if (body.action === 'register_legacy_place') {
      if (!admin) return json({ error: '需要管理者權限' }, 403);
      const legacy = await repo.getRecord(body.id);
      if (!legacy || legacy.kind !== 'place' || legacy.validation_source !== 'legacy')
        return json({ error: '找不到可重新驗證的歷史座標檔' }, 404);
      const chk = checkMeta({ kind: 'place', part: body.part, rev: body.rev, side: body.side,
        unit: body.unit, name: legacy.name }, { controlled: true });
      if (chk.error || !chk.meta.side || !chk.meta.unit) return json({ error: chk.error || '請填寫料號、版次、面別與單位' }, 422);
      const stored = await repo.getRecordFile(legacy.id);
      if (!stored) return json({ error: '歷史座標原始檔不可讀取' }, 409);
      let gz, raw, table;
      try {
        gz = new Uint8Array(await stored.arrayBuffer());
        raw = gunzipSync(gz, { maxOutputLength: MAX_RAW });
        table = sourceTable(raw, legacy.name);
      } catch { return json({ error: '歷史座標原始檔無法解壓或解析' }, 422); }
      if (!raw.length || createHash('sha256').update(raw).digest('hex') !== legacy.sha256)
        return json({ error: '歷史座標原始檔指紋不符' }, 409);
      const verified = validatePlacement(table, chk.meta);
      if (verified.error) return json(verified, 422);
      const sizeErr = placementSizeError(verified.items, chk.meta.unit);
      if (sizeErr) return json(sizeErr, 422);
      const rec = { id: randomBytes(16).toString('base64url'), ...chk.meta, isDefault: false,
        comps: verified.items.length, sides: verified.sides, factor: verified.factor, formatVersion: verified.formatVersion,
        bytes: raw.length, gz_bytes: gz.length, sha256: legacy.sha256, user, created: Date.now(),
        validationSource: 'server_verified', lifecycle: 'active', meta: { sourceLegacyId: legacy.id } };
      const res = await repo.createRecord(rec, gz);
      return json(res, res.status || (res.error ? 500 : 201));
    }
    if (body.action === 'restore' || body.action === 'unarchive_place') {
      if (!admin) return json({ error: '需要管理者權限' }, 403);
      const res = body.action === 'restore' ? await repo.restoreRecord(body.id, user) : await repo.unarchivePlacement(body.id, user);
      return json(res, res.status || 200);
    }
    if (body.action === 'archive_place' || body.action === 'new_batch' || body.action === 'correct') {
      if (!admin) return json({ error: '需要管理者權限' }, 403);
      const res = body.action === 'archive_place' ? await repo.archivePlacement(body.id, user)
        : await repo.judgeMeasurement(body.id, body.action, body.targetId, user);
      return json(res, res.status || 200);
    }
    return json({ error: '未知的修改動作' }, 400);
  }

  if (req.method === 'DELETE') {
    // 稽核紀錄刪除：只限管理者；刪除本身寫入 audit_delete
    if (url.searchParams.has('audit_seq')) {
      if (!admin) return json({ error: '需要管理者權限' }, 403);
      const res = await repo.deleteAuditEntry(url.searchParams.get('audit_seq'), user);
      if (res.error) return json({ error: res.error }, res.status || 500);
      return json({ deleted_seq: res.deleted_seq });
    }
    const id = url.searchParams.get('id') || '';
    const rec = await repo.getRecord(id);
    const adminOnly = !rec || rec.kind === 'spi' || rec.kind === 'place' || rec.kind === 'layout';
    if (adminOnly && !admin) return json({ error: '需要管理者權限' }, 403);
    const res = await repo.deleteRecord(id, user);
    if (res.error) {
      const body = { error: res.error };
      if (res.code) body.code = res.code;
      if (res.id) body.id = res.id;
      return json(body, res.status || 500);
    }
    return json({ deleted: res.deleted || id });
  }

  return json({ error: '原始量測紀錄與座標檔不能直接覆寫；只能修改工單/備註或刪除' }, 405);
}

async function handleBatchDeleteApi(req, repo, user) {
  if (req.method !== 'POST') return json({ error: '不支援的請求方法' }, 405);
  if (!(await repo.isAdmin(user))) return json({ error: '只有管理者可以批次刪除紀錄' }, 403);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: '請求主體必須為 JSON' }, 400);
  }
  const chk = checkBatchDeleteIds(body);
  if (chk.error) return json({ error: chk.error }, 400);

  // 同批含量測與座標／圖檔時，先刪量測紀錄，避免順序造成誤判引用阻擋
  const kindOrder = { spi: 0, layout: 1, spec: 2, place: 3 };
  const placeholders = chk.ids.map(() => '?').join(',');
  const kindMap = new Map();
  try {
    const { results = [] } = await repo.db.prepare(
      `SELECT id, kind FROM records WHERE id IN (${placeholders})`
    ).bind(...chk.ids).all();
    for (const row of results) kindMap.set(row.id, row.kind);
  } catch (e) { console.error(`批次刪除讀紀錄類型失敗，改用原順序：${e && e.message ? e.message : e}`); }
  const orderedIds = [...chk.ids].sort((a, b) => (kindOrder[kindMap.get(a)] ?? 9) - (kindOrder[kindMap.get(b)] ?? 9));

  const now = Date.now();
  const deleted = [];
  const failed = [];
  for (const id of orderedIds) {
    try {
      const r = await repo.deleteRecord(id, user, now);
      if (r?.error) failed.push({ id, error: r.error, ...(r.code ? { code: r.code } : {}), status: r.status || 400 });
      else deleted.push(r?.deleted || id);
    } catch (e) {
      failed.push({ id, error: e?.message || '刪除失敗', status: 500 });
    }
  }
  return json({ ok: true, deleted, failed });
}

async function route(req, env) {
  const url = new URL(req.url), path = url.pathname;
  const repo = new Repo(env.DB, env.BLOBS);
  const user = req.headers.get('x-spi-user') || '';

  if (path === '/api/records') return handleRecordsApi(req, repo, user, env);
  if (path === '/api/admin/users') return handleAdminApi(req, repo, user, env);
  // BE5：其餘會查管理者身分的路由（batch-delete 權限、share all／撤銷、analyze 管理者額度與設定）
  // 也須先 bootstrap 初始管理者，與 records/admin 一致；否則初始管理者首請求打這些路由會被誤判非管理者。
  // bootstrap 只依 env 設定授予 INITIAL_ADMIN_USER（帳號須存在），不依請求內容，跨站請求觸發也無從冒充。
  if (path === '/api/records/batch-delete') { await bootstrapOnce(repo, env); return handleBatchDeleteApi(req, repo, user); }
  if (path === '/api/share') { await bootstrapOnce(repo, env); return handleShare(req, repo, user); }
  if (path === '/api/analyze') { await bootstrapOnce(repo, env); return handleAnalyze(req, env, user); }
  if (path.startsWith('/api/')) return Response.json({ error: '找不到 API' }, { status: 404 });
  // 首頁是新版面（含 ?share=… 分享連結開啟）。舊版主畫面已移除（最後含舊版的 main 是 commit a01cbf8，v10.62.0）：
  // 舊網址 /classic、/classic/、/spi-spc.html 一律轉到首頁，保留查詢字串（舊分享連結 ?share=… 仍可開）。
  if (path === '/classic' || path === '/classic/' || path === '/spi-spc.html') return Response.redirect(new URL('/' + url.search, url), 301);
  if (path === '/' || path === '/index.html') {
    const assetUrl = new URL('/', url);
    return env.ASSETS.fetch(new Request(assetUrl, req));
  }
  if (path.startsWith('/vendor/')) return env.ASSETS.fetch(req);
  if (path === '/download/offline') {
    // 離線版單檔：已登入使用者下載後可不連網使用；檔名帶版本
    const asset = await env.ASSETS.fetch(new Request(new URL('/offline/spi-spc-offline.bin', url), req));
    if (!asset.ok) return plain('離線版尚未建置', 404);
    const h = new Headers(asset.headers);
    h.set('Content-Type', 'text/html; charset=utf-8');
    h.set('Content-Disposition', `attachment; filename="spi-spc-offline-${APP_VERSION}.html"`);
    h.set('Cache-Control', 'private, no-store');
    return new Response(asset.body, { status: 200, headers: h });
  }
  return plain('Not found', 404);
}

export async function handleRequest(req, env) {
  const path = new URL(req.url).pathname;
  // CSP 違規蒐集：公開端點（登入頁違規也要收），不經登入、不碰 DB，只寫去敏 log
  if (path === CSP_REPORT_PATH) return secure(await handleCspReport(req), path);
  if (!env.ASSETS || !env.DB || !env.BLOBS) return secure(plain('網站儲存與部署尚未設定，暫停對外服務。', 503), path);
  // 健康檢查：公開端點，只回正常或異常
  if (path === HEALTH_PATH) return secure(await handleHealth(req, env, APP_VERSION), path);
  if (path.startsWith('/vendor/')) return secure(await route(req, env), path);
  if (!configured(env)) return secure(plain('網站登入尚未設定，暫停對外服務。', 503), path);

  try {
    const repo = new Repo(env.DB, env.BLOBS);
    const response = await handleAuth(req, env, (nextReq = req) => route(nextReq, env), {
      repo,
      ip: req.headers.get('CF-Connecting-IP') || '',
    });
    // 各 API 自己回的 5xx 也留一行，錯誤紀錄才看得出是哪個功能失敗；只記方法與路徑，不記查詢字串與帳號
    if (response.status >= 500) {
      console.error(`伺服器錯誤 ${response.status}：${req.method} ${maskRef(path).slice(0, 100)}`);
      // AI 供應商自己的失敗（502）不是網站故障，不觸發通知
      if (response.status !== 502) await markServerError(env.DB);
    }
    return secure(response, path);
  } catch (e) {
    // 只印錯誤名稱與訊息前綴，不印整個物件（避免把 token／連結帶進 log）
    console.error('Cloudflare Worker request failed', req.method, maskRef(path).slice(0, 100), e?.name || 'Error', String(e?.message || e).slice(0, 120));
    await markServerError(env.DB);
    return secure(plain('服務暫時無法使用，請稍後再試。', 503), path);
  }
}

export default {
  fetch: handleRequest,
  async scheduled(_event, env) {
    if (!env.DB || !env.BLOBS) return;
    try { await cleanup(env); }
    catch (e) { await markServerError(env.DB); throw e; } // 清理失敗也要通知
  },
};

/** 每 15 分鐘的清理：過期分享、登入嘗試、滿 30 天的已刪除紀錄 */
async function cleanup(env) {
  const now = Date.now();
  // 依 L-7: 每次刪除 <= 40 筆過期分享
  const expiredShares = await env.DB.prepare(`SELECT id FROM shares WHERE exp < ? LIMIT 40`).bind(now).all();
  if (expiredShares.results?.length) {
    for (const s of expiredShares.results) {
      try { await env.BLOBS.delete(`shares/${s.id}`); } catch (e) { console.error(`R2 刪除過期分享失敗（shares/${String(s.id).slice(0, 6)}…）：${e && e.message ? e.message : e}`); }
    }
    const ids = expiredShares.results.map((x) => x.id);
    const placeholders = ids.map(() => '?').join(',');
    await env.DB.prepare(`DELETE FROM shares WHERE id IN (${placeholders})`).bind(...ids).run();
  }

  // 清除 30 分鐘前登入嘗試紀錄 (9.5 定案設計)
  const thirtyMinsAgo = now - 30 * 60_000;
  await env.DB.prepare(`DELETE FROM auth_attempts WHERE at < ?`).bind(thirtyMinsAgo).run();

  // 已刪除滿 30 天的紀錄：永久刪除原始檔
  await new Repo(env.DB, env.BLOBS).purgeTrash(now);
}
