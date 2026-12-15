/* ui/place-proof.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { LAYOUT_LAYER_NAME, S, csvTable, headerPlaceUnit } from "../core/core.mjs";
import { specDownloadInfo } from "../render/print.mjs";
import { EDITING_REC_ID, PAIR_CITE_OPEN, PICKER_AUTO_PART_FILTER, PICKER_FOR_RUN_PLACE, PICKER_GROUP_PART, PICKER_LIFECYCLE_FILTER, PICKER_LINK_FILTER, PICKER_ONLY_UNREF, PICKER_QUALITY_FILTER, PICKER_SELECTED, PICKER_SHOW_LEGACY, PICKER_SIDE_FILTER, PICKER_SORT, PICKER_TAB, PLACE_DROP_WIRED, REC_ADJ_ID, REC_BATCH_PENDING_IDS, REC_BATCH_RISK_IDS, RETURN_IMPORT_AFTER_PLACE, RETURN_TAB_AFTER_UPLOAD, UP_PLACE_FILE_OBJ, UP_PLACE_SOURCE_ID, __set_EDITING_REC_ID, __set_PICKER_AUTO_PART_FILTER, __set_PICKER_FOR_RUN_PLACE, __set_PICKER_GROUP_PART, __set_PICKER_LIFECYCLE_FILTER, __set_PICKER_LINK_FILTER, __set_PICKER_ONLY_UNREF, __set_PICKER_QUALITY_FILTER, __set_PICKER_SHOW_LEGACY, __set_PICKER_SIDE_FILTER, __set_PICKER_SORT, __set_PICKER_TAB, __set_PLACE_DROP_WIRED, __set_REC_ADJ_ID, __set_REC_BATCH_PENDING_IDS, __set_REC_BATCH_RISK_IDS, __set_RETURN_IMPORT_AFTER_PLACE, __set_RETURN_TAB_AFTER_UPLOAD, __set_UP_PLACE_FILE_OBJ, __set_UP_PLACE_SOURCE_ID, __set_closeRecPickerModal, __set_switchPickerTab, openLayoutUploadDialog, openPlaceUploadDialog, openRecord, recToast, setRecProgress, switchPickerTab, usePlaceRec } from "../render/problem-map.mjs";
import { setTab } from "./comp-scope.mjs";
import { IMP, PLACE, __set_PLACE, askDiscard, canApplyPlacePreview, closeConfirmModal, closeModal, curRun, decodeBytes, deleteSpecVersion, detectSide, esc, importSearchMatch, loadSpecRec, openConfirmModal, openModal, placeSave, placeShow, readBuf, readImportFile, reconvert, renderRuns, runHasAppliedPlace, runHasGridPos, runPart, saveControlledPlacement, saveRunsSoon, specCanDel, specDirty, switchRun, syncIdentityHints, syncPlaceToCurrentRun, toast, updateImportWorkflow, useSpec } from "./data-import.mjs";
import { $, $$ } from "./dom.mjs";
import { LAYOUT_PARSED, LAYOUT_SEL, LOAD_ERROR, REC_CONFIRM, REC_VER, REF_UPLOAD_SUBMIT, RecDB, __set_LAYOUT_SEL, __set_REC_CONFIRM, __set_REC_VER, fmtTime, recFind, recWhere, recordView, refreshLayoutRow, renderAdminUsers, renderAudit, renderRecords, runSrc, saveBytes, updateLoadStates } from "./records-db.mjs";
/* ---------- 量測記錄與座標檔的對應證明（RFC-SPI-PROOF-20261028） ---------- */
let PICKER_HIGHLIGHT = null, PICKER_PART_PRESET = null, PROOF_SEQ = 0, PART_LIST_LOADING = false;
const PROOF_MARK = { ok: "✓", warn: "⚠", ng: "✗", none: "○" };
const LEGACY_TIP = "未經受控驗證；指紋相同只代表原檔未被修改，不代表已比對座標";
const ARCHIVED_TIP = "已封存：此料號版次仍被占用，新內容請登錄新版次";
const lcName = l => l === "active" ? "有效" : l === "pending_review" ? "待管理者判定" : l === "superseded" ? "已被修正" : l === "archived" ? "已封存" : "舊資料・未受控";
function spiBadge(r) {
  const cls = r.lifecycle === "active" ? "ok" : r.lifecycle === "pending_review" ? "warn" : "na", legacy = !["active", "pending_review", "superseded"].includes(r.lifecycle);
  return `<span class="pill ${cls}"${legacy ? ` title="${LEGACY_TIP}"` : ""}>${legacy ? "ⓘ " : ""}${esc(lcName(legacy ? "legacy" : r.lifecycle))}</span>`;
}
function placeBadge(r, selectable) {
  if (selectable) return `<span class="pill ok">有效</span>`;
  if (r.lifecycle === "archived") return `<span class="pill arch" title="${ARCHIVED_TIP}">🗄 已封存</span>`;
  return `<span class="pill na" title="${LEGACY_TIP}">ⓘ 舊資料・未受控</span>`;
}
/* 既有料號清單：料號輸入框可直接選取，降低打錯 */
function refreshPartList(list) {
  const dl = $("#partList"); if (!dl) return;
  dl.innerHTML = [...new Set((list || []).map(r => r.part).filter(Boolean))].sort().map(p => `<option value="${esc(p)}"></option>`).join("");
}
const knownParts = () => [...new Set((RecDB.cache || []).map(r => r.part).filter(Boolean))];
/* 編輯距離；超過 cap 即停止 */
function editDist(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
/* 料號比對（只在畫面提醒，伺服器仍精確比對）：與既有料號完全相同→exact；
   否則去空白轉大寫後編輯距離 ≤ 2，或再去掉「-」後相同→near（大小寫或空白不同也算相近） */
function partNear(input, parts) {
  const raw = String(input || "").trim(); if (!raw) return null;
  if (parts.includes(raw)) return { exact: true };
  const n = s => String(s).replace(/\s+/g, "").toUpperCase(), dh = s => n(s).replace(/-/g, ""), a = n(raw);
  const near = parts.find(p => dh(p) === dh(raw)) || parts.find(p => editDist(n(p), a, 2) <= 2);
  return near ? { near } : {};
}
function partHint(inSel, hintSel) {
  const el = $(hintSel), input = $(inSel); if (!el || !input) return null;
  if (!RecDB.cache && RecDB.mode === "cloud" && !PART_LIST_LOADING) { PART_LIST_LOADING = true; RecDB.list().then(() => partHint(inSel, hintSel)).catch(() => {}).finally(() => { PART_LIST_LOADING = false }); }
  const r = partNear(input.value, knownParts());
  el.innerHTML = !r ? "" : r.exact ? '<span class="rec-ok">✓ 既有料號</span>' : r.near ? `<span class="err">與既有料號 <span class="mono">${esc(r.near)}</span> 相近，請確認不是打錯</span>` : "";
  return r;
}
function placeSideHolds(placeSide, measSide) {
  const p = String(placeSide || "").toUpperCase(), m = String(measSide || "").toUpperCase();
  if (p === "BOTH" || p === "ALL") return m === "TOP" || m === "BOT";
  return !!m && p === m;
}
function measurementLink(rec, list) {
  if (!rec || !rec.placeId) return { v: "none", text: "尚未搭配" };
  if (!Array.isArray(list)) return { v: "unknown", text: "座標已引用" };
  const p = list.find(x => x.kind === "place" && x.id === rec.placeId);
  if (!p) return { v: "missing", text: "座標檔不存在" };
  if (String(rec.part || "") !== String(p.part || "")) return { v: "bad", text: "身分不符：料號", place: p };
  if (String(rec.rev || "") !== String(p.rev || "")) return { v: "bad", text: "身分不符：版次", place: p };
  if (!placeSideHolds(p.side, rec.side)) return { v: "bad", text: "身分不符：面別", place: p };
  return { v: "ok", text: "身分相符", place: p };
}
function placeText(r, list) {
  const st = measurementLink(r, list || (typeof RecDB === "undefined" || !RecDB ? null : RecDB.cache));
  if (st.v === "none" || st.v === "unknown") return null;
  if (st.v === "missing") return { missing: true, text: "✗ 座標檔不存在", html: '<span class="rec-bad">✗ 座標檔不存在</span>' };
  const p = st.place, arch = p.lifecycle === "archived";
  const t = `${p.part} ${p.rev}`;
  const mark = st.v === "ok" ? '<span class="rec-ok">身分相符</span>' : `<span class="rec-bad">${esc(st.text)}</span>`;
  return { place: p, text: t + (arch ? "（已封存）" : "") + " " + st.text, html: `<span class="mono">${esc(t)}</span>${arch ? '<span class="note">（已封存）</span>' : ""}<br>${mark}` };
}
function reimportMap(list) {
  const m = new Map();
  for (const r of list || []) if (r.sourceLegacyId) { if (!m.has(r.sourceLegacyId)) m.set(r.sourceLegacyId, []); m.get(r.sourceLegacyId).push(r); }
  return m;
}
const canReimport = r => r.kind === "spi" && r.validation_source === "legacy" && RecDB.mode === "cloud";
function placeCell(r, list, reimp) {
  const pt = placeText(r, list); if (pt) return pt.html;
  if (r.placeId && !Array.isArray(list)) return `<span class="note">座標已引用</span>`;
  const again = reimp.get(r.id);
  if (again && again.length) return `<span class="note">尚未搭配</span> · <span class="note">無座標引用</span><br><button type="button" class="linkbtn" data-pact="goto" data-id="${esc(again[0].id)}">已重新匯入 →</button>`;
  return `<span class="note">尚未搭配</span> · <span class="note">無座標引用</span>${canReimport(r) ? ` · <button type="button" class="linkbtn" data-pact="reimport" data-id="${esc(r.id)}">重新受控匯入</button>` : ""}`;
}
/* 判定（§6）：由上往下取第一個成立的；401／網路錯誤不進到這裡 */
function proofVerdict(lc, browserOk) {
  if (!lc.linked) return { v: "none", msg: "這筆是舊資料，沒有座標引用，無法證明對應" };
  const id = lc.identity || {}, fails = [];
  if (browserOk === false) fails.push("量測原始檔在瀏覽器重算的指紋與入庫時不同");
  if (!lc.measurement || !lc.measurement.shaOk) fails.push(lc.measurement && lc.measurement.error || "量測原始檔指紋與入庫時不同");
  if (!lc.place) fails.push(lc.placeMissing === "file" ? "座標原始檔不存在" : "引用的座標檔紀錄不存在");
  else if (!lc.place.shaOk) fails.push(lc.place.error || "座標原始檔指紋與入庫時不同");
  if (id.partOk === false) fails.push("料號不一致");
  if (id.revOk === false) fails.push("版次不一致，或量測紀錄未記錄版次");
  if (id.sideOk === false) fails.push("量測面不在座標檔面別內");
  if (id.proofPlaceIdOk === false) fails.push("上傳時快照指向其他座標檔");
  if (lc.snapshot && lc.snapshot.present && lc.snapshot.shaOk === false) fails.push("座標指紋與上傳時快照不同");
  if (lc.refs && lc.refs.error) fails.push("位號無法重新比對：" + lc.refs.error);
  if (fails.length) return { v: "ng", msg: "無法證明對應：" + fails[0], fails };
  if (lc.refs && !lc.refs.unmatchedConsistent) return { v: "warn", msg: "兩檔未被修改，但重新比對的無座標位號與上傳時確認的不同" };
  return { v: "ok", msg: `已證明對應：位號 ${lc.refs.matched}/${lc.refs.measured} 對上`, note: lc.snapshot && lc.snapshot.present ? "" : "上傳時未留存快照（v10.7.0 前），以本次重算為準" };
}
const shaShort = h => h ? `<span class="mono" title="SHA-256 ${esc(h)}">${esc(String(h).slice(0, 12))}…</span> <button type="button" class="linkbtn" data-copy="${esc(h)}" aria-label="複製完整 SHA-256">複製</button>` : '<span class="note">—</span>';
const okMark = (v, okT = "一致", ngT = "不一致") => v === true ? `<span class="rec-ok">✓ ${okT}</span>` : v === false ? `<span class="rec-bad">✗ ${ngT}</span>` : '<span class="note">—</span>';
const proofRows = rows => `<div class="tbl"><table class="proof-tbl"><thead><tr><th style="width:16%">項目</th><th>量測記錄</th><th>座標檔</th><th style="width:26%">結果</th></tr></thead><tbody>` +
  rows.map(([a, b, c, d]) => `<tr><td data-label="項目"><b>${a}</b></td><td data-label="量測記錄">${b}</td><td data-label="座標檔">${c}</td><td data-label="結果">${d}</td></tr>`).join("") + "</tbody></table></div>";
function proofHtml(rec, lc, browser, vd) {
  const bm = browser.status === "fulfilled" ? okMark(browser.value.ok, "相同", "不同") : `<span class="note">未完成（${esc(browser.reason && browser.reason.message || "")}）</span>`;
  let h = `<div class="proof-banner ${vd.v === "none" ? "" : vd.v}" role="status"><b>${PROOF_MARK[vd.v]} ${esc(vd.msg)}</b>${vd.note ? `<br><span>${esc(vd.note)}</span>` : ""}</div>`;
  if (!lc.linked) {
    const again = lc.reimportedAs || [];
    if (again.length) h += `<p style="margin:0">已重新匯入：${again.map(x => `<button type="button" class="linkbtn" data-goto="${esc(x.id)}">${esc(fmtTime(x.created))}（${esc(lcName(x.lifecycle))}）→</button>`).join("、")}</p>`;
    else if (canReimport(rec)) h += `<div><button type="button" class="primary btn-sm" data-reimport="${esc(rec.id)}">重新受控匯入</button> <span class="note">以雲端原檔帶入受控匯入流程，產生附有證明的新紀錄；舊紀錄保留</span></div>`;
    return h + `<p class="note" style="margin:0">量測原檔指紋：瀏覽器 ${bm}・伺服器 ${okMark(lc.measurement && lc.measurement.shaOk, "相同", "不同")}</p>`;
  }
  // 座標檔不存在時伺服器不回傳 refs：位號無從比對
  const p = lc.place, id = lc.identity || {}, snap = lc.snapshot || {}, refs = lc.refs || { error: p ? "未重新比對" : "沒有可比對的座標檔" }, pp = rec.placeProof;
  const rows = [["原檔指紋", shaShort(rec.sha256),
    p ? shaShort(p.sha256) : `<span class="rec-bad">${lc.placeMissing === "file" ? "座標原始檔不存在" : "座標檔紀錄不存在"}</span>`,
    `量測：瀏覽器 ${bm}・伺服器 ${okMark(lc.measurement.shaOk, "相同", "不同")}<br>座標：${p ? okMark(p.shaOk, "相同", "不同") : okMark(false, "", "不存在")}`]];
  rows.push(["上傳時快照", snap.present && pp ? `座標 ${shaShort(pp.sha256)}` : '<span class="note">未留存（v10.7.0 前上傳）</span>',
    p ? `目前 ${shaShort(p.sha256)}${p.lifecycle === "archived" ? '<br><span class="note">座標檔已封存，不影響既有紀錄的對應</span>' : ""}` : "—",
    snap.present ? okMark(snap.shaOk !== false && id.proofPlaceIdOk !== false, "與快照相同", "與快照不同") : '<span class="note">—</span>']);
  if (p) {
    rows.push(["料號", `<span class="mono">${esc(rec.part)}</span>`, `<span class="mono">${esc(p.part)}</span>`, okMark(id.partOk)]);
    rows.push(["版次", esc(rec.rev || "未記錄"), esc(p.rev), okMark(id.revOk)]);
    rows.push(["面別", esc(rec.side || "未記錄"), esc(p.side === "BOTH" ? "TOP＋BOT" : p.side), okMark(id.sideOk, "包含", "不符")]);
  }
  rows.push(refs.error ? ["位號對應", `<span class="rec-bad">${esc(refs.error)}</span>`, "—", okMark(false, "", "無法比對")]
    : ["位號對應", `${refs.matched} / ${refs.measured} 個量測位號有座標`, `座標此面共 ${refs.coordOnSide} 個`, okMark(refs.unmatchedConsistent, "與上傳時確認相同", "與上傳時確認不同")]);
  h += proofRows(rows);
  if (!refs.error) {
    const list = (t, arr) => `<details><summary>${t}（${arr.length}）</summary><p class="proof-list mono">${arr.length ? arr.map(esc).join("、") : "無"}</p></details>`;
    h += list("無座標位號", refs.missing || []) + list("跨面位號（在座標另一面）", refs.wrongSide || []);
    if (!refs.unmatchedConsistent) {
      const a = new Set(refs.missing || []), b = new Set(refs.confirmed || []);
      h += `<p class="note" style="margin:0">重算才出現：${[...a].filter(x => !b.has(x)).map(esc).join("、") || "無"}；上傳時確認但重算沒有：${[...b].filter(x => !a.has(x)).map(esc).join("、") || "無"}</p>`;
    }
  }
  if (p) h += `<p class="note" style="margin:0">座標檔：${esc(p.name || "")}・單位 ${esc(p.unit || "未記錄")}・${esc(lcName(p.lifecycle))}</p>`;
  return h;
}
function refocusVer(id) {
  setTimeout(() => { const el = [...document.querySelectorAll('#recPickerModal [data-pact="ver"]')].find(x => x.dataset.id === id && x.offsetParent); if (el) el.focus(); }, 0);
}
function openProofModal(title, rec) {
  const m = $("#proofModal");
  $("#proofTitle").textContent = title;
  m._proofRec = rec;
  m._onClose = () => refocusVer(rec.id);
  if (m.hidden) openModal("proofModal", "#proofTitle");
}
/* 量測記錄的「驗證」：瀏覽器自算量測檔指紋，同時請伺服器重算兩檔與位號 */
async function showProof(rec) {
  const seq = ++PROOF_SEQ, body = $("#proofBody");
  body.innerHTML = '<div class="proof-banner" role="status">伺服器正在重算兩份原檔…</div>';
  openProofModal(`對應證明：${rec.lot ? `批號 ${rec.lot}` : `料號 ${rec.part}`}`, rec);
  const [browser, server] = await Promise.allSettled([RecDB.get(rec), RecDB.linkCheck(rec.id)]);
  if (seq !== PROOF_SEQ) return;
  if (server.status === "rejected") {
    const e = server.reason || {};
    body.innerHTML = `<div class="proof-banner warn" role="status"><b>${esc(e.status === 401 ? "登入已過期，請重新登入後再驗證" : `驗證未完成：${e.message || e}`)}</b></div><div><button type="button" class="btn-sm" data-proof-retry>重試</button></div>`;
    return;
  }
  const lc = server.value, browserOk = browser.status === "fulfilled" ? browser.value.ok : null, vd = proofVerdict(lc, browserOk);
  REC_VER[rec.id] = { ok: browserOk !== false && !!(lc.measurement && lc.measurement.shaOk), verdict: vd.v };
  body.innerHTML = proofHtml(rec, lc, browser, vd);
  renderRecPicker(); renderRecords();
}
/* 座標檔的「驗證」：原檔指紋＋引用它的量測記錄 */
async function showPlaceProof(rec) {
  const seq = ++PROOF_SEQ, body = $("#proofBody");
  body.innerHTML = '<div class="proof-banner" role="status">正在重算座標原檔指紋…</div>';
  openProofModal(`座標檔驗證：${rec.part} ${rec.rev}`, rec);
  let ok = null, msg = "";
  try { ok = (await RecDB.get(rec)).ok; } catch (er) { msg = er.message; }
  if (seq !== PROOF_SEQ) return;
  REC_VER[rec.id] = ok === null ? { ok: false, msg } : { ok };
  const users = (RecDB.cache || []).filter(x => x.kind === "spi" && x.placeId === rec.id).sort((a, b) => b.created - a.created);
  body.innerHTML = `<div class="proof-banner ${ok ? "ok" : "ng"}" role="status"><b>${ok ? "✓ 座標原檔指紋與入庫時相同" : ok === false ? "✗ 座標原檔指紋與入庫時不同" : `✗ 無法讀取座標原檔：${esc(msg)}`}</b></div>`
    + `<table class="proof-tbl"><tbody>${[["料號", `<span class="mono">${esc(rec.part)}</span>`], ["版次", esc(rec.rev)], ["面別", esc(rec.side === "BOTH" ? "TOP＋BOT" : rec.side || "—")],
      ["單位", esc(rec.unit || "未記錄")], ["元件數", esc(rec.comps || "—")], ["狀態", esc(lcName(rec.validation_source === "legacy" ? "legacy" : rec.lifecycle))], ["原始檔", esc(rec.name || "")], ["指紋", shaShort(rec.sha256)]]
      .map(([k, v]) => `<tr><td data-label="項目" style="width:22%"><b>${k}</b></td><td data-label="內容">${v}</td></tr>`).join("")}</tbody></table>`
    + `<h4 style="margin:0;font-size:var(--fs-body)">被 ${users.length} 筆量測引用</h4>`
    + (users.length ? `<ul class="proof-refs proof-list" style="padding-left:18px">${users.slice(0, 20).map(x => `<li><button type="button" class="linkbtn" data-goto="${esc(x.id)}">${esc(x.lot || "未提供批號")}</button>・${esc(x.side || "—")}・${esc(lcName(x.lifecycle))}・${esc(fmtTime(x.created))}</li>`).join("")}</ul>${users.length > 20 ? `<p class="note" style="margin:0">還有 ${users.length - 20} 筆</p>` : ""}`
      : '<p class="note" style="margin:0">尚無量測引用</p>');
  renderRecPicker(); renderRecords();
}
function recordRefCount(rec, list) {
  const rows = list || RecDB.cache || [];
  if (rec.kind === "place") return rows.filter(x => x.kind === "spi" && (x.placeId || x.place_id) === rec.id).length;
  if (rec.kind === "layout") return rows.filter(x => x.kind === "spi" && (x.layoutProof || []).some(lp => lp.id === rec.id)).length;
  return 0;
}
function buildRecDeleteText(rec) {
  const lines = [`檔名：${rec.name || "—"}`];
  if (rec.kind === "spi") {
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 批號 ${rec.lot || "—"} · 面別 ${rec.side || "—"}`);
  } else if (rec.kind === "layout") {
    const layLabel = LAYOUT_LAYER_NAME[rec.layer || rec.meta?.layer] || "未知圖層";
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 面別 ${rec.side || "—"} · 圖層 ${layLabel}`);
    if (Array.isArray(RecDB.cache)) {
      const n = recordRefCount(rec, RecDB.cache);
      lines.push(`目前有 ${n} 筆量測引用此板面圖檔（清單已載入範圍內）`);
    }
  } else if (rec.kind === "spec") {
    lines.push(`料號 ${rec.part} · 規格 v${rec.ver || "—"}`);
  } else {
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 面別 ${rec.side === "BOTH" ? "TOP＋BOT" : rec.side || "—"}`);
    if (Array.isArray(RecDB.cache)) {
      const n = recordRefCount(rec, RecDB.cache);
      lines.push(`目前有 ${n} 筆量測引用此座標檔（清單已載入範圍內）`);
    } else {
      lines.push("無法計算引用筆數");
    }
  }
  const cur = curRun(), src = runSrc(cur);
  if (rec.kind === "spi" && src && src.id === rec.id) lines.push("此檔為目前分析所用的量測紀錄。");
  if (rec.kind === "place" && (PLACE?.recId === rec.id || cur?.info?.placePreview?.recId === rec.id)) {
    lines.push("此檔為目前已選取或檢視中的座標檔。");
  }
  if (rec.kind === "layout" && cur?.info?.layout?.ids?.some(x => x.id === rec.id)) {
    lines.push("此圖檔目前正套用於檢視中的試產回合。");
  }
  lines.push("刪除後雲端原檔無法復原。稽核紀錄會保留。");
  return lines.join("\n");
}
function applyAfterRecordDeleted(rec) {
  for (const run of S.runs || []) {
    const src = runSrc(run);
    if (src && src.id === rec.id && rec.kind === "spi") {
      src.lifecycle = "unavailable";
      if (run.id === S.runId) LOAD_ERROR.spi = "雲端檔已刪除";
    }
    if (run.info?.placePreview?.recId === rec.id) delete run.info.placePreview;
    if (rec.kind === "layout" && run.info?.layout?.ids?.some(x => x.id === rec.id)) {
      run.info.layout.ids = run.info.layout.ids.filter(x => x.id !== rec.id);
    }
  }
  if (rec.kind === "place") {
    if (PLACE?.recId === rec.id) {
      __set_PLACE(null);
      placeSave();
      placeShow();
      LOAD_ERROR.place = "雲端檔已刪除";
    } else if (curRun()?.info?.placePreview?.recId === rec.id) {
      LOAD_ERROR.place = "雲端檔已刪除";
    }
  }
  if (rec.kind === "layout") {
    LAYOUT_PARSED.delete(rec.id);
    if (LAYOUT_SEL === rec.id) __set_LAYOUT_SEL(null);
    refreshLayoutRow();
  }
  delete REC_VER[rec.id];
  PICKER_SELECTED.delete(rec.id);
  saveRunsSoon();
  updateLoadStates();
  renderRuns();
  syncPlaceToCurrentRun({ notify: false });
}
function openRecDeleteModal(rec, opts = {}) {
  if (!rec) return;
  const title = rec.kind === "spi" ? "刪除量測紀錄" : rec.kind === "place" ? "刪除座標檔" : rec.kind === "layout" ? "刪除板面圖檔" : "刪除料號規格";
  openConfirmModal({
    title,
    body: buildRecDeleteText(rec),
    okLabel: "刪除",
    danger: true,
    themed: true,
    focusSel: "#confirmOk",
    onOk: async () => {
      const okBtn = $("#confirmOk"), cancelBtn = $("#confirmCancel"), closeBtn = $("#confirmClose"), state = $("#confirmState");
      if (okBtn) { okBtn.disabled = true; okBtn.textContent = "刪除中…"; }
      if (cancelBtn) cancelBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;
      if (state) state.textContent = "刪除中…";
      setRecProgress(true);
      try {
        await RecDB.del(rec.id);
        closeConfirmModal();
        applyAfterRecordDeleted(rec);
        if (typeof opts.afterDelete === "function") await opts.afterDelete();
        await renderRecPicker(true);
        if (PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
        const msg = rec.kind === "spi" ? `已刪除批號 ${rec.lot || rec.part}`
          : rec.kind === "layout" ? `已刪除板面圖檔 ${rec.name || rec.part}`
          : `已刪除座標檔 ${rec.part} ${rec.rev}`;
        recToast(msg);
      } catch (e) {
        if (state) state.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
        if (okBtn) { okBtn.disabled = false; okBtn.textContent = "刪除"; }
        if (cancelBtn) cancelBtn.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
        if (e.status === 404) await renderRecPicker(true);
      } finally {
        setRecProgress(false);
      }
    }
  });
}
/* 管理者工具列只在座標檔／板面圖檔分頁顯示；登錄動作開專用對話框 */
function syncPlaceForms() {
  const admin = RecDB.isAdmin && RecDB.mode === "cloud";
  const placeBar = $("#recPlaceAdminBar");
  if (placeBar) placeBar.hidden = !(admin && PICKER_TAB === "place");
  const layBar = $("#recLayoutAdminBar");
  if (layBar) layBar.hidden = !(admin && PICKER_TAB === "layout");
}
function closeRecMenus(except) {
  document.querySelectorAll("#recPickerModal details.rec-menu[open]").forEach(d => { if (d !== except) d.open = false; });
}
function resetPickerFilters() {
  __set_PICKER_SIDE_FILTER(""); __set_PICKER_QUALITY_FILTER("all"); __set_PICKER_LINK_FILTER("");
  __set_PICKER_LIFECYCLE_FILTER(""); __set_PICKER_ONLY_UNREF(false); __set_PICKER_SHOW_LEGACY(true); __set_PICKER_GROUP_PART(false);
  for (const [sel, attr, val] of [["#pickSideSeg", "side", ""], ["#pickQualitySeg", "qfilter", "all"]])
    $$(`${sel} button`).forEach(b => b.classList.toggle("active", (b.dataset[attr] || "") === val));
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").value = "";
  if ($("#recFOnlyUnref")) $("#recFOnlyUnref").checked = false;
  if ($("#recFShowLegacy")) $("#recFShowLegacy").checked = true;
  if ($("#recGroupPart")) $("#recGroupPart").checked = false;
}
function scrollToPickerRow(id) {
  const el = [...document.querySelectorAll("#recPickerModal [data-row-id]")].find(x => x.dataset.rowId === id && x.offsetParent);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" });
}
/* 跳到指定紀錄：切分頁、篩選到該料號、標亮並捲動 */
async function gotoPickerRecord(id, label = "") {
  const r = (RecDB.cache || []).find(x => x.id === id) || REC_SPECS[id];
  if (!r) { toast("找不到這筆紀錄，請重新整理"); return; }
  const want = r.kind === "place" ? "place" : r.kind === "layout" ? "layout" : r.kind === "spec" ? "specs" : "spi";
  if (PICKER_TAB !== want) {
    if (typeof switchPickerTab === "function") switchPickerTab(want, false);
    else { const b = $(want === "place" ? "#btnPickPlace" : want === "layout" ? "#btnPickLayout" : want === "specs" ? "#btnPickSpecs" : "#btnPickSpi"); if (b) b.onclick(); }
  }
  if ($("#recPickerQ")) $("#recPickerQ").value = "";
  PICKER_PART_PRESET = r.part; resetPickerFilters(); PICKER_HIGHLIGHT = { id, label };
  await renderRecPicker();
  scrollToPickerRow(id);
}


var REC_SPECS={};
async function renderRecSpecs(list,hit,fp){const tb=$("#recSpec");if(!tb)return[];const cur=runPart(),cloudAdmin=RecDB.isAdmin&&RecDB.mode==="cloud";
  const parts=[...new Set([cur,...list.map(r=>r.part)].filter(Boolean))].slice(0,50);let all=[];
  try{all=(await Promise.all(parts.map(p=>RecDB.specsFor(p)))).flat()}catch(e){$("#recSpecSub").textContent="";tb.innerHTML=`<tbody><tr><td class="err">無法讀取料號規格：${esc(e.message)}</td></tr></tbody>`;return[]}
  REC_SPECS={};for(const r of all)REC_SPECS[r.id]=r;
  const qEl=$("#recPickerQ")||$("#recQ"),q=qEl?qEl.value.trim():"",ql=q.toLowerCase();
  const L=all.filter(r=>hit(r)||String(r.note||"").toLowerCase().includes(ql)||String(r.name||"").toLowerCase().includes(ql));
  $("#recSpecSub").textContent=`${L.length} 個版本${q?"（篩選後）":""}`;
  if($("#countPickSpecs"))$("#countPickSpecs").textContent=String(L.length);
  const applied=S.partSpec&&S.partSpec.id;
  tb.innerHTML=L.length?`<thead><tr>${cloudAdmin?'<th style="width:44px"></th>':""}<th>產品料號</th><th>版本</th><th style="min-width:12em">備註</th><th>建立者</th><th>建立時間</th><th>顯示檔名與指紋</th><th></th></tr></thead><tbody>`+L.map(r=>`<tr data-row-id="${esc(r.id)}"${applied===r.id?' style="background:var(--accent-soft)"':""}>${cloudAdmin?`<td class="rec-chk-cell"><label class="rec-chk-wrap"><input type="checkbox" class="rec-chk" data-chk-id="${esc(r.id)}"${PICKER_SELECTED.has(r.id)?" checked":""} aria-label="選取規格 ${esc(r.part)} v${r.ver}"></label></td>`:""}<td>${esc(r.part)}</td><td class="mono" style="white-space:nowrap">v${r.ver}${r.isDefault?' <span class="pill ok">預設</span>':""}</td><td>${esc(r.note||"—")}</td><td>${esc(r.user)}</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(r.created))}</td><td><div class="note">${esc(r.name||"—")}</div>${fp(r)}</td>
    <td><div class="rec-act">${applied===r.id?'<span class="pill ok">目前套用</span>':(r.part===cur&&S.specSrc!=="sample"?`<button data-ract="suse" data-id="${esc(r.id)}">套用到目前回合</button>`:"")}${r.isDefault?"":`<button data-ract="sdef" data-id="${esc(r.id)}">設為預設</button>`}<button data-ract="dl" data-id="${esc(r.id)}">匯出 JSON</button><button data-ract="ver" data-id="${esc(r.id)}">驗證</button>${cloudAdmin?`<button data-ract="rename" data-id="${esc(r.id)}">重新命名</button>`:""}${specCanDel(r)?`<button data-ract="sdel" data-id="${esc(r.id)}">刪除</button>`:""}</div></td></tr>`).join("")+"</tbody>"
    :`<tbody><tr><td class="note">${q?"沒有符合的料號規格":parts.length?"這些料號都還沒有規格版本。在「錫膏印刷規格設定」填好規格後按「儲存為新版本」。":"尚無料號。匯入量測紀錄後，可在「錫膏印刷規格設定」為該料號儲存規格。"}</td></tr></tbody>`;
  return L}

function updateBatchBar() {
  const bar = $("#recBatchBar"), cntEl = $("#recBatchCount"), delNumEl = $("#recBatchDelNum");
  if (!bar) return;
  const admin = RecDB.isAdmin && RecDB.mode === "cloud";
  const onFileTab = PICKER_TAB !== "import";
  const n = PICKER_SELECTED.size;
  bar.hidden = !(admin && onFileTab && n > 0);
  if (cntEl) cntEl.textContent = `已選 ${n} 項`;
  if (delNumEl) delNumEl.textContent = String(n);
}

async function renderRecPicker(force) {
  const modal = $("#recPickerModal");
  if (!modal || modal.hidden) return;
  await RecDB.ready;
  if (typeof document === "undefined" || !document) return;
  const modeSpan = $("#recPickerMode");
  if (modeSpan) {
    modeSpan.textContent = `存放位置：${recWhere()}${RecDB.mode === "cloud" ? `（帳號 ${RecDB.me}）` : "（舊資料唯讀）"}`;
  }
  const authNotice = $("#recPickerAuthNotice");
  if (authNotice) authNotice.hidden = (RecDB.mode === "cloud");

  if (PICKER_TAB === "import") {
    syncPlaceForms();
    if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = true;
    if ($("#recFilterBar")) { $("#recFilterBar").hidden = true; $("#recFilterBar").classList.remove("open"); }
    if ($("#btnRecFilters")) $("#btnRecFilters").setAttribute("aria-expanded", "false");
    const sr = modal.querySelector(".rec-status-row");
    if (sr) sr.hidden = true;
    updateImportWorkflow();
    updateBatchBar();
    return;
  }

  if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = false;
  const sr = modal.querySelector(".rec-status-row");
  if (sr) sr.hidden = false;

  let list;
  try {
    setRecProgress(true);
    list = (!force && RecDB.cache) || await RecDB.list();
    $("#recPickerNotice").textContent = "";
  } catch (e) {
    $("#recPickerNotice").innerHTML = `<span class="err">無法讀取資料庫：${esc(e.message)}</span>`;
    return;
  } finally {
    setRecProgress(false);
  }
  syncPlaceForms();

  if (PICKER_AUTO_PART_FILTER) {
    const { part, side } = PICKER_AUTO_PART_FILTER;
    __set_PICKER_AUTO_PART_FILTER(null);
    if (part && (list || []).some(r => r.kind === "place" && r.lifecycle === "active" && r.validation_source === "server_verified" && r.part === part)) {
      PICKER_PART_PRESET = part;
      if ((side === "TOP" || side === "BOT") && (list || []).some(r => r.kind === "place" && r.lifecycle === "active" && r.validation_source === "server_verified" && r.part === part && placeSideHolds(r.side, side))) {
        __set_PICKER_SIDE_FILTER(side);
        $$("#pickSideSeg button").forEach(b => b.classList.toggle("active", (b.dataset.side || "").toUpperCase() === side));
      }
    }
    if (part && $("#upPlacePart") && !$("#upPlacePart").value) $("#upPlacePart").value = part;
    if ((side === "TOP" || side === "BOT") && $("#upPlaceSide") && !$("#upPlaceSide").value) $("#upPlaceSide").value = side;
  }

  const partFilterSel = $("#pickPartFilter");
  if (partFilterSel) {
    const curVal = PICKER_PART_PRESET ?? partFilterSel.value;
    PICKER_PART_PRESET = null;
    const parts = [...new Set((list || []).map(r => r.part).filter(Boolean))].sort();
    partFilterSel.innerHTML = `<option value="">全部料號</option>` + parts.map(p => `<option value="${esc(p)}"${p === curVal ? " selected" : ""}>${esc(p)}</option>`).join("");
  }

  const q = ($("#recPickerQ")?.value || "").trim().toLowerCase();
  const selectedPart = partFilterSel ? partFilterSel.value : "";
  const sideFilter = PICKER_SIDE_FILTER;
  const qualityFilter = PICKER_QUALITY_FILTER;
  const lcFilter = PICKER_LIFECYCLE_FILTER;

  if ($("#pickQualitySeg")) $("#pickQualitySeg").style.display = PICKER_TAB === "spi" ? "inline-flex" : "none";
  if ($("#pickSideSeg")) $("#pickSideSeg").style.display = PICKER_TAB === "specs" ? "none" : "inline-flex";
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").style.display = PICKER_TAB === "specs" ? "none" : "";
  const unrefLabel = $("#recFOnlyUnref")?.closest("label");
  if (unrefLabel) unrefLabel.style.display = (PICKER_TAB === "place" || PICKER_TAB === "layout") ? "" : "none";
  const legLabel = $("#recFShowLegacy")?.closest("label");
  if (legLabel) legLabel.style.display = PICKER_TAB === "specs" ? "none" : "";
  const grpLabel = $("#recGroupPart")?.closest("label");
  if (grpLabel) grpLabel.style.display = PICKER_TAB === "specs" ? "none" : "";

  const reimp = reimportMap(list);
  const layCiteMap = new Map();
  for (const x of list || []) {
    if (x.kind === "spi" && Array.isArray(x.layoutProof)) {
      for (const lp of x.layoutProof) {
        if (!lp || !lp.id) continue;
        if (!layCiteMap.has(lp.id)) layCiteMap.set(lp.id, []);
        layCiteMap.get(lp.id).push(x);
      }
    }
  }

  const linkHit = (r, mode) => mode === "unlinked" ? r.kind === "spi" && !r.placeId
    : mode === "missing" ? r.kind === "spi" && !!r.placeId && !(list || []).some(x => x.kind === "place" && x.id === r.placeId)
    : mode === "unused" ? r.kind === "place" && !(list || []).some(x => x.kind === "spi" && x.placeId === r.id)
    : mode === "unused-layout" ? r.kind === "layout" && !(layCiteMap.get(r.id)?.length)
    : true;

  const isRecLegacy = r => r.validation_source === "legacy" || (r.kind !== "layout" && r.kind !== "spec" && !["active", "pending_review", "superseded", "archived"].includes(r.lifecycle));
  const hit = (r, linkMode = PICKER_LINK_FILTER) => {
    if (!importSearchMatch(r, q)) return false;
    if (selectedPart && r.part !== selectedPart) return false;
    if (sideFilter && (r.side || "").toUpperCase() !== sideFilter && (r.side || "").toUpperCase() !== "BOTH") return false;
    if (r.kind !== "spec") {
      if (lcFilter === "legacy") {
        if (!isRecLegacy(r)) return false;
      } else if (lcFilter) {
        if (r.lifecycle !== lcFilter || (lcFilter === "active" && isRecLegacy(r))) return false;
      } else if (!PICKER_SHOW_LEGACY && isRecLegacy(r)) {
        return false;
      }
      if (PICKER_ONLY_UNREF && (r.kind === "place" || r.kind === "layout")) {
        if (r.kind === "place" && (list || []).some(x => x.kind === "spi" && x.placeId === r.id)) return false;
        if (r.kind === "layout" && (layCiteMap.get(r.id)?.length)) return false;
      }
    }
    if (linkMode && !linkHit(r, linkMode)) return false;
    if (r.kind === "spi" && qualityFilter === "pass") {
      const defs = r.qualitySnapshot ? (r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0) : null;
      if (defs == null || defs > 0) return false;
    } else if (r.kind === "spi" && qualityFilter === "ng") {
      const defs = r.qualitySnapshot ? (r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0) : null;
      if (defs == null || defs === 0) return false;
    }
    return true;
  };

  const defCount = x => x.kind === "spi" && x.qualitySnapshot ? (x.qualitySnapshot.defects ?? x.qualitySnapshot.totalDefects ?? -1) : -1;
  const sortRows = arr => [...arr].sort((a, b) => {
    if (PICKER_SORT === "oldest") return (a.created || 0) - (b.created || 0);
    if (PICKER_SORT === "part") return String(a.part || "").localeCompare(String(b.part || "")) || ((b.created || 0) - (a.created || 0));
    if (PICKER_SORT === "name") return String(a.name || "").localeCompare(String(b.name || "")) || ((b.created || 0) - (a.created || 0));
    if (PICKER_SORT === "defects") return (defCount(b) - defCount(a)) || ((b.created || 0) - (a.created || 0));
    return (b.created || 0) - (a.created || 0);
  });

  const fp = r => {
    const v = REC_VER[r.id];
    return `<span class="mono" title="SHA-256 ${esc(r.sha256)}">${esc(String(r.sha256).slice(0, 10))}…</span>${v ? `<br><span class="${v.ok ? "rec-ok" : "rec-bad"}">原檔 ${v.ok ? "✓ 相同" : "✗ 異常"}</span>${v.verdict ? `・<span class="${v.verdict === "ok" ? "rec-ok" : v.verdict === "none" ? "note" : "rec-bad"}">對應 ${PROOF_MARK[v.verdict]}</span>` : ""}` : ""}`;
  };
  const verHtml = r => {
    const v = REC_VER[r.id];
    if (!v) return "";
    return `<span class="${v.ok ? "rec-ok" : "rec-bad"}">原檔 ${v.ok ? "✓ 相同" : "✗ 異常"}</span>${v.verdict ? `・<span class="${v.verdict === "ok" ? "rec-ok" : v.verdict === "none" ? "note" : "rec-bad"}">對應 ${PROOF_MARK[v.verdict]}</span>` : ""}`;
  };

  const S1 = sortRows((list || []).filter(r => r.kind === "spi" && hit(r)));
  const P1 = sortRows((list || []).filter(r => r.kind === "place" && hit(r)));
  const L1 = sortRows((list || []).filter(r => r.kind === "layout" && hit(r)));

  const activeFilters = [];
  if (q) activeFilters.push("搜尋「" + $("#recPickerQ").value.trim() + "」");
  if (selectedPart) activeFilters.push("料號 " + selectedPart);
  if (sideFilter) activeFilters.push(sideFilter + " 面");
  if (PICKER_TAB === "spi" && qualityFilter !== "all") activeFilters.push(qualityFilter === "ng" ? "僅異常" : "僅合格");
  if (lcFilter) activeFilters.push("狀態 " + lcName(lcFilter));
  if (!PICKER_SHOW_LEGACY && PICKER_TAB !== "specs") activeFilters.push("隱藏舊資料");
  if (PICKER_ONLY_UNREF && (PICKER_TAB === "place" || PICKER_TAB === "layout")) activeFilters.push("僅未引用");
  if (PICKER_GROUP_PART && PICKER_TAB !== "specs") activeFilters.push("依料號分組");
  if (PICKER_LINK_FILTER === "unlinked") activeFilters.push("未搭配");
  if (PICKER_LINK_FILTER === "missing") activeFilters.push("座標檔不存在");
  if (PICKER_LINK_FILTER === "unused") activeFilters.push("座標無引用");
  if (PICKER_LINK_FILTER === "unused-layout") activeFilters.push("圖檔無引用");

  if ($("#recPickerQClear")) $("#recPickerQClear").hidden = !q;
  if ($("#recPickerClearFilters")) $("#recPickerClearFilters").hidden = !activeFilters.length;
  $("#recPickerNotice").innerHTML = `<span class="rec-counts">量測紀錄 ${S1.length} 筆；座標檔 ${P1.length} 筆；板面圖檔 ${L1.length} 筆。</span>` + (activeFilters.length ? esc("目前篩選：" + activeFilters.join("、")) : "");

  const quick = $("#recQuickFilters");
  if (quick) {
    const defs = PICKER_TAB === "spi" ? [["unlinked", "尚未搭配座標"], ["missing", "座標檔不存在"]]
      : PICKER_TAB === "place" ? [["unused", "無量測引用"]]
      : PICKER_TAB === "layout" ? [["unused-layout", "無量測引用"]] : [];
    quick.innerHTML = defs.map(([mode, label]) => {
      const n = (list || []).filter(r => hit(r, "") && linkHit(r, mode)).length, on = PICKER_LINK_FILTER === mode;
      return n || on ? `<button type="button" data-link="${mode}" aria-pressed="${on}">${label} ${n}</button>` : "";
    }).join("");
  }

  const panelCount = (selectedPart ? 1 : 0) + (sideFilter ? 1 : 0) + (PICKER_TAB === "spi" && qualityFilter !== "all" ? 1 : 0)
    + (lcFilter && PICKER_TAB !== "specs" ? 1 : 0) + (!PICKER_SHOW_LEGACY && PICKER_TAB !== "specs" ? 1 : 0)
    + (PICKER_ONLY_UNREF && (PICKER_TAB === "place" || PICKER_TAB === "layout") ? 1 : 0) + (PICKER_GROUP_PART && PICKER_TAB !== "specs" ? 1 : 0);
  const fbtn = $("#btnRecFilters"), badge = $("#recFilterBadge");
  if (fbtn) fbtn.dataset.on = panelCount ? "1" : "0";
  if (badge) { badge.textContent = String(panelCount); badge.hidden = !panelCount; }

  if ($("#countPickSpi")) $("#countPickSpi").textContent = String(S1.length);
  if ($("#countPickPlace")) $("#countPickPlace").textContent = String(P1.length);
  if ($("#countPickLayout")) $("#countPickLayout").textContent = String(L1.length);

  const curR = curRun();
  const sideTxt = s => s === "BOTH" ? "TOP＋BOT" : (s || "—");
  const cloudAdmin = RecDB.isAdmin && RecDB.mode === "cloud";
  const qualityPill = r => {
    if (r.kind !== "spi" || !r.qualitySnapshot) return "";
    const defs = r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0;
    return defs === 0 ? `<span class="pill ok" title="0 缺點">✓ 良品 (0 缺點)</span>` : `<span class="pill bad" title="缺點數: ${defs}">⚠ ${defs} 缺點</span>`;
  };
  const btn = (r, pact, label, { primary = false, title = "", cls = "" } = {}) =>
    `<button type="button"${primary ? ' class="primary"' : cls ? ` class="${cls}"` : ""} data-pact="${pact}" data-id="${esc(r.id)}"${title ? ` title="${title}"` : ""}>${label}</button>`;
  function citeHtml(p) {
    const users = (list || []).filter(x => x.kind === "spi" && x.placeId === p.id).sort((a, b) => b.created - a.created);
    if (!users.length) return `<span class="note">尚無量測引用</span>`;
    return `<button type="button" class="linkbtn" data-pact="cite" data-id="${esc(p.id)}">被 ${users.length} 筆量測引用</button><div class="note" data-cite-for="${esc(p.id)}"${PAIR_CITE_OPEN.has(p.id) ? "" : " hidden"}>${users.slice(0, 20).map(x => `${esc(x.lot || "未提供批號")}・${esc(x.side || "—")}`).join("、")}${users.length > 20 ? `，另 ${users.length - 20} 筆` : ""}</div>`;
  }
  function citeLayoutHtml(l) {
    const users = (layCiteMap.get(l.id) || []).slice().sort((a, b) => b.created - a.created);
    if (!users.length) return `<span class="note">尚無量測引用</span>`;
    return `<button type="button" class="linkbtn" data-pact="cite" data-id="${esc(l.id)}">被 ${users.length} 筆量測引用</button><div class="note" data-cite-for="${esc(l.id)}"${PAIR_CITE_OPEN.has(l.id) ? "" : " hidden"}>${users.slice(0, 20).map(x => `${esc(x.lot || "未提供批號")}・${esc(x.side || "—")}`).join("、")}${users.length > 20 ? `，另 ${users.length - 20} 筆` : ""}</div>`;
  }
  function recView(r) {
    const hlRec = !!(PICKER_HIGHLIGHT && PICKER_HIGHLIGHT.id === r.id);
    const badges = [], menu = [], admin = [];
    if (hlRec && PICKER_HIGHLIGHT.label) badges.push(`<span class="pill warn">${esc(PICKER_HIGHLIGHT.label)}</span>`);
    const v = { id: r.id, kind: r.kind, file: r.name || "", user: r.user, created: r.created, note: r.note || "", ver: verHtml(r), highlight: hlRec, primary: "" };
    if (r.kind === "spi") {
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "對應證明", { title: "檢查原檔指紋與座標對應" }), btn(r, "dl", "下載原檔"));
      v.title = `<b>${esc(r.lot || "未提供批號")}</b>`;
      badges.push(spiBadge(r));
      const qp = qualityPill(r); if (qp) badges.push(qp);
      const scale = r.boards || r.pads ? `${esc(r.boards || "—")} 板 × ${esc(r.pads || "—")} 焊墊` : '<span class="note" title="舊資料未記錄板數與焊墊數">板數未記錄</span>';
      v.meta = [`<span class="mono">${esc(r.part || "—")}</span> ${esc(r.rev || "")}`.trim(), esc(sideTxt(r.side)), r.workOrder ? `製令 ${esc(r.workOrder)}` : "", r.measuredDate ? esc(r.measuredDate) : "",
        r.supplierWo ? `廠 ${esc(r.supplierWo)}` : "", r.outsourceWo ? `委 ${esc(r.outsourceWo)}` : "", scale].filter(Boolean).join(" · ");
      const st = measurementLink(r, list);
      v.link = st.v === "ok" ? `<span class="rec-ok">✓ 座標身分相符</span>${st.place.lifecycle === "archived" ? '<span class="note">（座標檔已封存）</span>' : ""}`
        : st.v === "bad" ? `<span class="rec-bad">✗ ${esc(st.text)}</span> <span class="note">座標檔 <span class="mono">${esc(st.place.part)}</span> ${esc(st.place.rev)} · ${esc(sideTxt(st.place.side))}</span>`
        : st.v === "missing" ? `<span class="rec-bad">✗ 座標檔不存在</span>` : placeCell(r, list, reimp);
      if (!["pending_review", "superseded"].includes(r.lifecycle)) v.primary = btn(r, "load", "載入分析", { primary: true, title: "載入有效量測分析" });
      if (st.place) menu.push(btn(r, "dl-pair", "下載這一對", { title: "量測原檔與所引用的座標原檔各下載一次" }));
      menu.push(btn(r, "open", "調整", { title: "開啟至匯入對應面板以檢視或調整欄位" }));
      if (!r.placeId && cloudAdmin) menu.push(`<button type="button" data-pair-upload data-pair-part="${esc(r.part || "")}" data-pair-rev="${esc(r.rev || "")}">登錄座標檔</button>`);
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改資料", { title: "修改量測中繼資料" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
      if (RecDB.isAdmin && r.lifecycle === "pending_review") admin.push(btn(r, "new-batch", "新一批"), btn(r, "correct", "修正既有"));
    } else if (r.kind === "layout") {
      const layKey = r.layer || r.meta?.layer || "";
      const layLabel = LAYOUT_LAYER_NAME[layKey] || "未知圖層";
      const isApplied = !!(curR?.info?.layout?.ids?.some(x => x.id === r.id));
      v.highlight = hlRec || isApplied;
      v.title = `<b class="mono">${esc(r.part || "—")}</b> <span>${esc(r.rev || "—")} · ${esc(sideTxt(r.side))} · ${esc(layLabel)}</span>`;
      badges.push(r.lifecycle === "active" ? `<span class="pill ok">有效</span>` : `<span class="pill arch">${esc(lcName(r.lifecycle))}</span>`);
      if (isApplied) badges.push(`<span class="pill ok">目前套用</span>`);
      const elems = layKey === "outline" ? `${Number(r.draws || 0).toLocaleString()} 條線段`
        : `${Number((r.flashes || 0) + (r.regions || 0)).toLocaleString()} 個焊墊／圖形`;
      const sizeKb = r.bytes ? `${(r.bytes / 1024).toFixed(1)} KB` : "";
      v.meta = [elems, r.meta?.unit ? `單位 ${esc(r.meta.unit)}` : "", sizeKb].filter(Boolean).join(" · ");
      v.link = citeLayoutHtml(r);
      v.primary = btn(r, "dl", "下載原檔", { primary: true });
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "驗證指紋", { title: "重算板面圖檔原檔指紋" }));
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改備註", { title: "修改板面圖檔備註" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
    } else {
      const selectable = r.lifecycle === "active" && r.validation_source === "server_verified";
      const isCur = PLACE && PLACE.recId === r.id;
      const needsApply = isCur && selectable && canApplyPlacePreview(curR) && !runHasAppliedPlace(curR, r.id);
      v.highlight = hlRec || !!isCur;
      v.title = `<b class="mono">${esc(r.part || "—")}</b> <span>${esc(r.rev || "—")} · ${esc(sideTxt(r.side))}</span>`;
      badges.push(placeBadge(r, selectable));
      if (isCur) badges.push(`<span class="pill ok">目前已選取</span>`);
      v.meta = `${esc(r.comps || "—")} 元件 · ${esc(r.unit || "未確認單位")}`;
      v.link = citeHtml(r);
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "對應證明", { title: "檢查原檔指紋並列出引用的量測" }), btn(r, "dl", "下載原檔"));
      if (needsApply) v.primary = btn(r, "apply-place", "套用到目前回合", { primary: true });
      else if (!isCur && selectable) v.primary = btn(r, "use-place", "選取", { primary: true });
      else if (!isCur && r.lifecycle === "archived") v.primary = `<span class="note" title="${ARCHIVED_TIP}">不可用於新匯入</span>`;
      if (selectable) menu.push(`<button type="button" data-pair-import data-pair-part="${esc(r.part || "")}" data-pair-rev="${esc(r.rev || "")}" data-pair-side="${r.side === "TOP" || r.side === "BOT" ? r.side : ""}" data-place-id="${esc(r.id)}">匯入量測</button>`);
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改備註", { title: "修改座標備註" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
      if (RecDB.isAdmin && selectable) admin.push(btn(r, "archive-place", "封存"));
      if (RecDB.isAdmin && r.validation_source === "legacy") admin.push(btn(r, "register-legacy-place", "驗證納管"));
    }
    if (cloudAdmin) admin.push(btn(r, "del", "刪除", { cls: "danger" }));
    v.badges = badges.join(" ");
    v.menu = menu.join("") + (admin.length ? `<span class="sep" aria-hidden="true"></span>${admin.join("")}` : "");
    return v;
  }

  const recItemHtml = v => `<tr data-row-id="${esc(v.id)}" class="${v.highlight ? "rec-new " : ""}${PICKER_SELECTED.has(v.id) ? "is-selected" : ""}">
        ${cloudAdmin ? `<td class="rec-chk-cell"><label class="rec-chk-wrap"><input type="checkbox" class="rec-chk" data-chk-id="${esc(v.id)}"${PICKER_SELECTED.has(v.id) ? " checked" : ""} aria-label="選取 ${esc(v.file || v.id)}"></label></td>` : ""}
        <td class="rec-main" data-inspect-id="${esc(v.id)}">
          <div class="rec-l1">${v.title}${v.badges}</div>
          <div class="rec-l2">${v.meta}</div>
          <div class="rec-l34"><div class="rec-l3">${v.link}${v.ver ? ` · ${v.ver}` : ""}</div>
          <div class="rec-l4" title="${esc([v.file, fmtTime(v.created), v.user].filter(Boolean).join(" · "))}">${v.file ? `${esc(v.file)} · ` : ""}${esc(fmtTime(v.created))} · ${esc(v.user)}</div></div>
          ${v.note ? `<div class="rec-l3">備註：${esc(v.note)}</div>` : ""}
        </td>
        <td class="rec-side"><div class="rec-acts">${v.primary}<details class="rec-menu"><summary aria-label="更多操作" title="更多操作">⋯</summary><div class="rec-menu-list">${v.menu}</div></details></div></td>
      </tr>`;

  const recList = (rows, emptyHtml) => {
    const cols = cloudAdmin ? 3 : 2;
    if (!rows.length) return `<tbody><tr class="rec-empty-row"><td colspan="${cols}" class="rec-empty">${emptyHtml}</td></tr></tbody>`;
    if (!PICKER_GROUP_PART) return `<tbody>${rows.map(r => recItemHtml(recView(r))).join("")}</tbody>`;
    const groups = new Map();
    for (const r of rows) {
      const k = r.part || "未填料號";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const html = [];
    for (const [part, grp] of groups.entries()) {
      html.push(`<tr class="rec-group-hd"><td colspan="${cols}">料號：${esc(part)}（${grp.length} 筆）</td></tr>`);
      for (const r of grp) html.push(recItemHtml(recView(r)));
    }
    return `<tbody>${html.join("")}</tbody>`;
  };

  const anyFilter = q || selectedPart || sideFilter || PICKER_LINK_FILTER || lcFilter || !PICKER_SHOW_LEGACY || PICKER_ONLY_UNREF;
  const emptyCard = (title, desc, actionHtml = "") => `<div class="rec-empty-card"><b>${esc(title)}</b><p class="note">${esc(desc)}</p>${actionHtml}</div>`;

  const tblSpi = $("#tblPickSpi");
  if (tblSpi) {
    const emptySpi = (anyFilter || qualityFilter !== "all")
      ? emptyCard("沒有符合篩選條件的量測紀錄", "請放寬搜尋關鍵字、料號或狀態篩選。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無量測紀錄", "上傳 CSV／Excel 量測檔或從「匯入資料」分頁進行受控匯入。", '<button type="button" class="rec-btn-blue" data-empty-import>＋ 前往匯入資料</button>');
    tblSpi.innerHTML = recList(S1, emptySpi);
  }

  const tblPlace = $("#tblPickPlace");
  if (tblPlace) {
    const emptyPlace = anyFilter
      ? emptyCard("沒有符合篩選條件的座標檔", "請放寬搜尋或取消未引用／狀態篩選。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無座標檔", cloudAdmin ? "登錄受控座標 CSV 檔以供量測匯入與 3D／板面定位對應。" : "目前資料庫尚無座標檔；只有管理者可登錄受控座標檔。", cloudAdmin ? '<button type="button" class="rec-btn-blue" data-empty-upplace>＋ 登錄座標檔</button>' : "");
    tblPlace.innerHTML = recList(P1, emptyPlace);
  }

  const tblLayout = $("#tblPickLayout");
  if (tblLayout) {
    const emptyLay = anyFilter
      ? emptyCard("沒有符合篩選條件的板面圖檔", "請放寬搜尋或取消篩選條件。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無板面圖檔", cloudAdmin ? "登錄 Gerber 錫膏層、銅箔層或板框圖檔，支援拖放三層自動配對。" : "目前資料庫尚無板面圖檔；只有管理者可登錄圖檔。", cloudAdmin ? '<button type="button" class="rec-btn-blue" data-empty-uplay>＋ 登錄板面圖檔</button>' : "");
    tblLayout.innerHTML = recList(L1, emptyLay);
  }

  let visibleSpecs = [];
  if (PICKER_TAB === "specs") {
    const hitSpec = r => {
      if (r.kind !== "spec") return false;
      if (!importSearchMatch(r, q)) return false;
      if (selectedPart && r.part !== selectedPart) return false;
      return true;
    };
    $("#recPickerNotice").textContent = "規格與稽核：依目前搜尋與料號篩選顯示";
    await renderAdminUsers();
    visibleSpecs = (await renderRecSpecs(list, hitSpec, fp)) || [];
    if ($("#recAuditBox")?.open) await renderAudit();
  }

  // 篩選後僅保留目前分頁可見的已選項目，防止誤刪不可見項目
  const visibleIds = new Set(
    PICKER_TAB === "spi" ? S1.map(r => r.id)
      : PICKER_TAB === "place" ? P1.map(r => r.id)
      : PICKER_TAB === "layout" ? L1.map(r => r.id)
      : PICKER_TAB === "specs" ? visibleSpecs.map(r => r.id)
      : []
  );
  for (const id of [...PICKER_SELECTED]) {
    if (!visibleIds.has(id)) PICKER_SELECTED.delete(id);
  }
  updateBatchBar();
}

let openRecPickerModal = null;
function setupRecPicker() {
  const modal = $("#recPickerModal");
  if (!modal) return;
  let pickerReturnFocus = null;

  function setPickerTab(tab, shouldRender = false) {
    const valid = ["spi", "place", "layout", "specs", "import"];
    const nextTab = valid.includes(tab) ? tab : "spi";
    if (nextTab !== PICKER_TAB) {
      PICKER_SELECTED.clear();
      if ($("#impDoneBanner")) $("#impDoneBanner").hidden = true;
    }
    __set_PICKER_TAB(nextTab);
    const tabs = [
      ["spi", $("#btnPickSpi")],
      ["place", $("#btnPickPlace")],
      ["layout", $("#btnPickLayout")],
      ["specs", $("#btnPickSpecs")],
      ["import", $("#btnPickImport")],
    ];
    tabs.forEach(([name, btn]) => {
      if (!btn) return;
      const on = PICKER_TAB === name;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    if ($("#boxPickSpi")) $("#boxPickSpi").hidden = PICKER_TAB !== "spi";
    if ($("#boxPickPlace")) $("#boxPickPlace").hidden = PICKER_TAB !== "place";
    if ($("#boxPickLayout")) $("#boxPickLayout").hidden = PICKER_TAB !== "layout";
    if ($("#boxPickSpecs")) $("#boxPickSpecs").hidden = PICKER_TAB !== "specs";
    if ($("#boxPickImport")) $("#boxPickImport").hidden = PICKER_TAB !== "import";

    if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = PICKER_TAB === "import";
    if (PICKER_TAB === "import") {
      if ($("#recFilterBar")) { $("#recFilterBar").hidden = true; $("#recFilterBar").classList.remove("open"); }
      if ($("#btnRecFilters")) $("#btnRecFilters").setAttribute("aria-expanded", "false");
    }
    const sr = modal.querySelector(".rec-status-row");
    if (sr) sr.hidden = PICKER_TAB === "import";

    if ($("#pickSideSeg")) $("#pickSideSeg").style.display = (PICKER_TAB === "specs" || PICKER_TAB === "import") ? "none" : "inline-flex";
    if ($("#pickQualitySeg")) $("#pickQualitySeg").style.display = PICKER_TAB === "spi" ? "inline-flex" : "none";
    if (PICKER_LINK_FILTER === "unused" && PICKER_TAB !== "place") __set_PICKER_LINK_FILTER("");
    if (PICKER_LINK_FILTER === "unused-layout" && PICKER_TAB !== "layout") __set_PICKER_LINK_FILTER("");
    if ((PICKER_LINK_FILTER === "unlinked" || PICKER_LINK_FILTER === "missing") && PICKER_TAB !== "spi") __set_PICKER_LINK_FILTER("");
    syncPlaceForms();
    updateBatchBar();
    const sc = $("#recPickerScroll"); if (sc) sc.scrollTop = 0;
    if (shouldRender) renderRecPicker();
  }
  __set_switchPickerTab(setPickerTab);

  function open(wantTab = "spi", opts = {}) {
    const valid = ["spi", "place", "layout", "specs", "import"];
    const targetTab = valid.includes(wantTab) ? wantTab : "spi";
    if (modal.hidden) pickerReturnFocus = document.activeElement;
    modal.hidden = false;
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
    PICKER_HIGHLIGHT = null;
    __set_RETURN_IMPORT_AFTER_PLACE(false);
    __set_PICKER_FOR_RUN_PLACE(Boolean(opts && opts.forRunPlace));
    __set_PICKER_AUTO_PART_FILTER(null);
    if (PICKER_FOR_RUN_PLACE) {
      if ($("#recPickerQ")) $("#recPickerQ").value = "";
      if ($("#pickPartFilter")) $("#pickPartFilter").value = "";
      PICKER_PART_PRESET = null;
      resetPickerFilters();
      const run = curRun(), src = runSrc(run);
      const part = src?.part || run?.info?.part || "";
      const rawSide = String(src?.side || "").toUpperCase();
      const side = (rawSide === "TOP" || rawSide === "BOT") ? rawSide : detectSide(run?.name || src?.name || "");
      __set_PICKER_AUTO_PART_FILTER({ part, side });
    }
    setPickerTab(targetTab, false);
    const p = renderRecPicker(true);
    const focusEl = targetTab === "import" ? ($("#selVendor") || $("#btnPickImport")) : $("#recPickerQ");
    if (focusEl) focusEl.focus();
    return p;
  }
  openRecPickerModal = open;

  function close() {
    __set_RETURN_IMPORT_AFTER_PLACE(false);
    __set_RETURN_TAB_AFTER_UPLOAD(null);
    __set_PICKER_FOR_RUN_PLACE(false);
    __set_PICKER_AUTO_PART_FILTER(null);
    PICKER_SELECTED.clear();
    updateBatchBar();
    modal.classList.remove("open");
    modal.hidden = true;
    if (!document.querySelector(".open[role=dialog],.db-modal.open,.rec-sheet-overlay.open")) document.body.style.overflow = "";
    if (pickerReturnFocus && pickerReturnFocus.isConnected) pickerReturnFocus.focus();
    pickerReturnFocus = null;
  }
  __set_closeRecPickerModal(close);

  if ($("#recPickerClose")) $("#recPickerClose").onclick = close;
  if ($("#btnRecPickerCloseBottom")) $("#btnRecPickerCloseBottom").onclick = close;

  if ($("#btnPickSpi")) $("#btnPickSpi").onclick = () => setPickerTab("spi", true);
  if ($("#btnPickPlace")) $("#btnPickPlace").onclick = () => setPickerTab("place", true);
  if ($("#btnPickLayout")) $("#btnPickLayout").onclick = () => setPickerTab("layout", true);
  if ($("#btnPickSpecs")) $("#btnPickSpecs").onclick = () => setPickerTab("specs", true);
  if ($("#btnPickImport")) $("#btnPickImport").onclick = () => setPickerTab("import", true);

  if ($("#recPickerToastClose")) $("#recPickerToastClose").onclick = () => { if ($("#recPickerToast")) $("#recPickerToast").hidden = true; };

  if ($("#btnImpDoneInspect")) {
    $("#btnImpDoneInspect").onclick = () => { close(); setTab("issues"); };
  }
  if ($("#btnImpDoneGoList")) {
    $("#btnImpDoneGoList").onclick = () => { setPickerTab("spi", true); };
  }

  // Whole-modal drag & drop to import tab
  const panel = modal.querySelector(".db-modal-panel");
  if (panel) {
    modal.addEventListener("dragover", e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      if (!document.querySelector(".rec-dialog-themed.open")) {
        e.preventDefault();
        panel.classList.add("is-drag-over");
      }
    });
    modal.addEventListener("dragleave", e => {
      if (e.target === modal || !modal.contains(e.relatedTarget)) panel.classList.remove("is-drag-over");
    });
    modal.addEventListener("drop", e => {
      panel.classList.remove("is-drag-over");
      if (document.querySelector(".rec-dialog-themed.open")) return;
      if (e.target.closest("#drop")) return;
      const fl = e.dataTransfer?.files?.[0];
      if (!fl) return;
      e.preventDefault();
      if (PICKER_TAB !== "import") setPickerTab("import", false);
      readImportFile(fl);
    });
  }

  const checkExtWarn = (orig, next, warnEl) => {
    if (!warnEl) return;
    const ext = s => { const m = String(s || "").match(/(\.[A-Za-z0-9]{1,8})$/); return m ? m[1].toLowerCase() : ""; };
    const e1 = ext(orig), e2 = ext(next.trim());
    if (e1 && e2 !== e1) {
      warnEl.hidden = false;
      warnEl.textContent = `提醒：新名稱副檔名（${e2 || "無"}）與原檔名（${e1}）不同，僅影響顯示名稱與匯出預設檔名。`;
    } else {
      warnEl.hidden = true;
      warnEl.textContent = "";
    }
  };
  function openRecEditModal(rec, mode = "edit") {
    const m = $("#recEditModal");
    if (!m || !rec) return;
    __set_EDITING_REC_ID(rec.id);
    m.dataset.mode = mode;
    m.dataset.kind = rec.kind || "spi";
    m.dataset.origName = rec.name || "";
    const isRename = mode === "rename";
    for (const field of ["recEditWorkOrder", "recEditMeasuredDate", "recEditLot", "recEditSupplierWo", "recEditOutsourceWo"]) {
      const el = $("#" + field);
      if (el) el.parentElement.hidden = isRename || rec.kind !== "spi";
    }
    if ($("#recEditNoteField")) $("#recEditNoteField").hidden = isRename;
    if ($("#recEditNameField")) $("#recEditNameField").hidden = isRename ? false : !(RecDB.isAdmin && RecDB.mode === "cloud");
    if ($("#recEditName")) $("#recEditName").value = rec.name || "";
    if ($("#recEditExtWarn")) { $("#recEditExtWarn").hidden = true; $("#recEditExtWarn").textContent = ""; }
    if ($("#recEditState")) $("#recEditState").textContent = "";
    if ($("#recEditTitle")) $("#recEditTitle").textContent = isRename ? "重新命名顯示檔名" : "修改量測鑑別資料與備註";
    if ($("#recEditSave")) { $("#recEditSave").disabled = false; $("#recEditSave").textContent = isRename ? "儲存名稱" : "儲存更新"; }
    if ($("#recEditTarget")) {
      $("#recEditTarget").textContent = isRename
        ? `目標：${rec.part || "—"} ${rec.rev || ""} · 原檔名「${rec.name || "—"}」`
        : `正在修改：${rec.kind === "spi" ? `${rec.part} ${rec.rev} ${rec.side}` : `${rec.kind === "layout" ? "板面圖檔" : "座標檔"} ${rec.part} (${rec.rev})`}`;
    }
    if (!isRename) {
      if ($("#recEditWorkOrder")) $("#recEditWorkOrder").value = rec.workOrder || "";
      if ($("#recEditMeasuredDate")) $("#recEditMeasuredDate").value = rec.measuredDate || "";
      if ($("#recEditLot")) $("#recEditLot").value = rec.lot || "";
      if ($("#recEditSupplierWo")) $("#recEditSupplierWo").value = rec.supplierWo || "";
      if ($("#recEditOutsourceWo")) $("#recEditOutsourceWo").value = rec.outsourceWo || "";
      if ($("#recEditNote")) $("#recEditNote").value = rec.note || "";
    }
    openModal("recEditModal", isRename ? "#recEditName" : (rec.kind === "spi" ? "#recEditWorkOrder" : "#recEditNote"));
  }
  const openRenameModal = rec => openRecEditModal(rec, "rename");

  function openSemanticConfirm({ title, body, okLabel = "確定執行", danger = false, onConfirm }) {
    openConfirmModal({
      title, body, okLabel, danger, themed: true, focusSel: "#confirmOk",
      onOk: async () => {
        const okBtn = $("#confirmOk"), st = $("#confirmState");
        if (okBtn) okBtn.disabled = true;
        setRecProgress(true);
        try {
          await onConfirm();
          closeConfirmModal();
        } catch (e) {
          if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
          if (okBtn) okBtn.disabled = false;
        } finally {
          setRecProgress(false);
        }
      }
    });
  }

  // Adjudicate Modal (標記新批次 / 修正取代)
  const recAdjModal = $("#recAdjudicateModal");
  const closeAdjudicateModal = () => {
    if (recAdjModal && !recAdjModal.hidden) closeModal("recAdjudicateModal");
    __set_REC_ADJ_ID(null);
  };
  function openAdjudicateModal(mode, rec, choices = []) {
    if (!recAdjModal || !rec) return;
    __set_REC_ADJ_ID(rec.id);
    recAdjModal.dataset.mode = mode;
    const isBatch = mode === "new-batch";
    if ($("#recAdjTitle")) $("#recAdjTitle").textContent = isBatch ? "標記為新批次" : "以此修正取代舊檔";
    if ($("#recAdjTarget")) $("#recAdjTarget").textContent = `${isBatch ? "量測紀錄" : "以此取代舊檔"}：${rec.part || "—"} ${rec.rev || ""} · ${rec.side || "—"}（${rec.lot || rec.name || ""}）`;
    if ($("#recAdjNewBatchPane")) $("#recAdjNewBatchPane").hidden = !isBatch;
    if ($("#recAdjCorrectPane")) $("#recAdjCorrectPane").hidden = isBatch;
    if (isBatch) {
      if ($("#recNewBatchReason")) $("#recNewBatchReason").value = "";
    } else if ($("#recCorrectList")) {
      $("#recCorrectList").innerHTML = choices.map((x, idx) => `<label class="rec-correct-item">
        <input type="radio" name="recCorrectChoice" value="${esc(x.id)}"${idx === 0 ? " checked" : ""}>
        <div>
          <b>${esc(x.lot || "未提供批號")} · ${esc(x.workOrder || "未填工單")}</b>
          <div class="note">${esc(x.measuredDate || "未填日期")} · ${esc(x.name || "")} · ${esc(fmtTime(x.created))}</div>
        </div>
      </label>`).join("");
    }
    if ($("#recAdjState")) $("#recAdjState").textContent = "";
    if ($("#recAdjSave")) {
      $("#recAdjSave").disabled = false;
      $("#recAdjSave").textContent = isBatch ? "確定標記為新批次" : "確認取代並修正";
    }
    openModal("recAdjudicateModal", isBatch ? "#recAdjSave" : "#recCorrectList input[type=radio]");
  }
  if ($("#recAdjClose")) $("#recAdjClose").onclick = closeAdjudicateModal;
  if ($("#recAdjCancel")) $("#recAdjCancel").onclick = closeAdjudicateModal;
  if ($("#recAdjSave")) {
    $("#recAdjSave").onclick = async () => {
      const id = REC_ADJ_ID, mode = recAdjModal?.dataset.mode || "new-batch";
      if (!id) return;
      const btn = $("#recAdjSave"), st = $("#recAdjState");
      const isBatch = mode === "new-batch";
      const resetLabel = isBatch ? "確定標記為新批次" : "確認取代並修正";
      const picked = !isBatch ? (document.querySelector("#recCorrectList input[name=recCorrectChoice]:checked")?.value || "") : "";
      if (!isBatch && !picked) { if (st) st.innerHTML = '<span class="err">請先選取要取代的既有有效紀錄</span>'; return; }
      btn.disabled = true; btn.textContent = "處理中…";
      setRecProgress(true);
      try {
        if (isBatch) {
          const reason = ($("#recNewBatchReason")?.value || "").trim();
          await RecDB.manage(id, "new_batch", "");
          if (reason) {
            const curRec = (RecDB.cache || []).find(x => x.id === id);
            const mergedNote = [curRec?.note, `新批次說明：${reason}`].filter(Boolean).join("｜");
            await RecDB.updateMeta(id, { note: mergedNote }).catch(() => {});
          }
          for (const run of S.runs || []) { const src = runSrc(run); if (src && src.id === id) src.lifecycle = "active"; }
        } else {
          await RecDB.manage(id, "correct", picked);
          for (const run of S.runs || []) {
            const src = runSrc(run); if (!src) continue;
            if (src.id === id) src.lifecycle = "active";
            if (src.id === picked) src.lifecycle = "superseded";
          }
          if (runSrc(curRun())?.id === picked) {
            const next = (S.runs || []).find(run => run.id !== S.runId && (!runSrc(run) || runSrc(run).lifecycle === "active"));
            if (next) switchRun(next.id);
          }
        }
        closeAdjudicateModal();
        saveRunsSoon(); updateLoadStates(); renderRuns();
        await renderRecPicker(true);
        recToast(isBatch ? "已判定為新一批量測" : "已建立修正關係，舊檔保留為歷史");
      } catch (e) {
        if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
        btn.disabled = false; btn.textContent = resetLabel;
      } finally {
        setRecProgress(false);
      }
    };
  }

  // Upload Ref Modal close/cancel handlers
  if ($("#uploadRefClose")) $("#uploadRefClose").onclick = () => closeModal("uploadRefModal");
  if ($("#uploadRefCancel")) $("#uploadRefCancel").onclick = () => closeModal("uploadRefModal");

  // File Detail Inspector Modal
  const closeDetailModal = () => {
    if ($("#recDetailModal") && !$("#recDetailModal").hidden) closeModal("recDetailModal");
  };
  if ($("#recDetailClose")) $("#recDetailClose").onclick = closeDetailModal;
  if ($("#recDetailCloseBtn")) $("#recDetailCloseBtn").onclick = closeDetailModal;
  function openDetailModal(rec) {
    if (!rec || !$("#recDetailModal")) return;
    const kindLabel = rec.kind === "spi" ? "量測紀錄" : rec.kind === "place" ? "座標檔" : rec.kind === "layout" ? "板面圖檔" : "料號規格";
    if ($("#recDetailTitle")) $("#recDetailTitle").textContent = `${kindLabel}：${rec.name || rec.part || rec.id}`;
    const body = $("#recDetailBody"), acts = $("#recDetailActs");
    const sideLabel = rec.side === "BOTH" ? "TOP＋BOT" : (rec.side || "—");
    const sizeText = rec.bytes ? `${(rec.bytes / 1024).toFixed(1)} KB${rec.gz_bytes ? `（壓縮 ${(rec.gz_bytes / 1024).toFixed(1)} KB）` : ""}` : "—";
    const statusText = rec.kind === "place" ? (rec.lifecycle === "active" && rec.validation_source === "server_verified" ? "有效" : lcName(rec.lifecycle))
      : rec.kind === "layout" ? (rec.lifecycle === "active" ? "有效" : lcName(rec.lifecycle))
      : lcName(rec.lifecycle);
    const kv = [
      ["產品料號", `<span class="mono">${esc(rec.part || "—")}</span>`],
      ["版次／面別", `${esc(rec.rev || "—")} · ${esc(sideLabel)}`],
      ["紀錄狀態", esc(statusText)],
      ["顯示檔名", `<span class="mono" style="overflow-wrap:anywhere">${esc(rec.name || "—")}</span>`],
      ["上傳者／時間", `${esc(rec.user || "—")} · ${esc(fmtTime(rec.created))}`],
      ["原始大小", esc(sizeText)],
    ];
    if (rec.kind === "spi") {
      kv.push(["批號／製令", `${esc(rec.lot || "—")} · ${esc(rec.workOrder || "—")}`]);
      kv.push(["量測規模", `${esc(rec.boards || "—")} 板 × ${esc(rec.pads || "—")} 焊墊 · ${esc(rec.measuredDate || "—")}`]);
    } else if (rec.kind === "place") {
      const refs = recordRefCount(rec, RecDB.cache || []);
      kv.push(["元件與單位", `${esc(rec.comps || "—")} 元件 · 單位 ${esc(rec.unit || "—")}`]);
      kv.push(["引用關聯", refs ? `被 ${refs} 筆量測紀錄引用` : "尚無量測引用"]);
    } else if (rec.kind === "layout") {
      const refs = recordRefCount(rec, RecDB.cache || []);
      kv.push(["Gerber 圖層", esc(LAYOUT_LAYER_NAME[rec.layer || rec.meta?.layer] || "—")]);
      kv.push(["引用關聯", refs ? `被 ${refs} 筆量測紀錄引用` : "尚無量測引用"]);
    }
    if (rec.note) kv.push(["備註說明", esc(rec.note)]);
    if (body) {
      body.innerHTML = `<div class="rec-detail-grid">${kv.map(([k, v]) => `<div class="rec-detail-kv"><b>${k}</b><span>${v}</span></div>`).join("")}</div>
        <div class="rec-detail-kv" style="margin-top:4px">
          <b>SHA-256 完整指紋</b>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px">
            <code class="mono" style="font-size:var(--fs-caption);word-break:break-all;flex:1">${esc(rec.sha256 || "—")}</code>
            ${rec.sha256 ? `<button type="button" class="btn-sm" id="btnDetailCopySha" data-sha="${esc(rec.sha256)}">複製指紋</button>` : ""}
          </div>
        </div>`;
      const copyBtn = $("#btnDetailCopySha");
      if (copyBtn) copyBtn.onclick = async () => {
        try { await navigator.clipboard.writeText(copyBtn.dataset.sha); recToast("已複製完整 SHA-256"); } catch (er) { recToast("無法複製：" + (er.message || er)); }
      };
    }
    if (acts) {
      const quick = [];
      if (rec.kind === "spi" && !["pending_review", "superseded"].includes(rec.lifecycle)) {
        quick.push(`<button type="button" class="primary" data-detail-act="load" data-id="${esc(rec.id)}">載入分析</button>`);
      }
      if (rec.kind === "place" && rec.lifecycle === "active" && rec.validation_source === "server_verified") {
        quick.push(`<button type="button" class="primary" data-detail-act="use-place" data-id="${esc(rec.id)}">選取此座標</button>`);
      }
      quick.push(`<button type="button" data-detail-act="dl" data-id="${esc(rec.id)}">下載原檔</button>`);
      if (RecDB.mode === "cloud") quick.push(`<button type="button" data-detail-act="ver" data-id="${esc(rec.id)}">驗證指紋</button>`);
      if (RecDB.isAdmin && RecDB.mode === "cloud") quick.push(`<button type="button" data-detail-act="rename" data-id="${esc(rec.id)}">重新命名</button>`);
      if (RecDB.isAdmin && RecDB.mode === "cloud") quick.push(`<button type="button" class="rec-btn-danger" data-detail-act="del" data-id="${esc(rec.id)}">刪除</button>`);
      acts.innerHTML = quick.join("");
      acts.onclick = async e => {
        const b = e.target.closest("[data-detail-act]");
        if (!b) return;
        const act = b.dataset.detailAct, targetId = b.dataset.id;
        closeDetailModal();
        await runRowAction(act, targetId, b);
      };
    }
    openModal("recDetailModal", "#recDetailClose");
  }

  // Action Sheet (Mobile <= 600px or coarse pointer)
  function closeActionSheet() {
    if ($("#recActionSheet") && !$("#recActionSheet").hidden) closeModal("recActionSheet");
  }
  function openActionSheet(summaryEl, menuListEl) {
    const ov = $("#recActionSheet"), body = $("#recActionSheetBody"), titleEl = $("#recActionSheetTitle");
    if (!ov || !body || !menuListEl) return;
    const row = summaryEl.closest("tr[data-row-id]");
    const rowTitle = row?.querySelector(".rec-l1 b")?.textContent || "選擇操作";
    if (titleEl) titleEl.textContent = rowTitle;
    body.innerHTML = "";
    const btns = [...menuListEl.querySelectorAll("button")];
    btns.forEach(srcBtn => {
      const cloneBtn = document.createElement("button");
      cloneBtn.type = "button";
      cloneBtn.className = "rec-sheet-btn" + (srcBtn.classList.contains("danger") ? " danger" : "");
      cloneBtn.textContent = srcBtn.textContent;
      cloneBtn.onclick = () => {
        closeActionSheet();
        srcBtn.click();
      };
      body.appendChild(cloneBtn);
    });
    openModal("recActionSheet", "#recActionSheetBody button");
    ov._ret = summaryEl;
  }
  if ($("#recActionSheetCancel")) $("#recActionSheetCancel").onclick = closeActionSheet;
  document.querySelectorAll(".rec-dialog-themed").forEach(dlg => {
    dlg.addEventListener("click", e => {
      if (e.target === dlg && !dlg.hidden) closeModal(dlg.id);
    });
  });

  // Batch Delete Modal & Batch Bar
  function openBatchDeleteConfirm() {
    const all = RecDB.cache || [], cur = curRun(), src = runSrc(cur);
    const items = REC_BATCH_PENDING_IDS.map(id => all.find(r => r.id === id) || REC_SPECS[id]).filter(Boolean);
    const risks = [];
    __set_REC_BATCH_RISK_IDS(new Set());
    for (const r of items) {
      const reasons = [];
      if (r.kind === "spi" && src && src.id === r.id) reasons.push("目前分析回合正在使用");
      if (r.kind === "place") {
        const refs = recordRefCount(r, all);
        if (refs > 0) reasons.push(`被 ${refs} 筆量測引用`);
        if (PLACE?.recId === r.id || cur?.info?.placePreview?.recId === r.id) reasons.push("目前正選取／預覽此座標");
      }
      if (r.kind === "layout") {
        const refs = recordRefCount(r, all);
        if (refs > 0) reasons.push(`被 ${refs} 筆量測引用`);
        if (cur?.info?.layout?.ids?.some(x => x.id === r.id)) reasons.push("目前回合正在檢視");
      }
      if (reasons.length) {
        REC_BATCH_RISK_IDS.add(r.id);
        risks.push(`• ${r.part || "—"} ${r.name || r.id}：${reasons.join("、")}`);
      }
    }
    openConfirmModal({
      title: "確認批次刪除", size: "sm", danger: true, themed: true, focusSel: "#confirmCancel",
      body: `即將永久刪除 ${items.length} 個雲端檔案與資料庫索引（稽核紀錄會保留，刪除順序為 量測 → 板面圖檔 → 規格 → 座標）。`,
      warnBox: risks.length ? `警告：選取項目中有 ${risks.length} 項目前正被引用或使用中！刪除被依賴的座標可能導致量測的對應證明失聯。` : "",
      riskList: risks.join("\n"),
      excludeRiskLabel: "略過受引用／使用中的項目",
      onExcludeRisk: risks.length ? () => {
        __set_REC_BATCH_PENDING_IDS(REC_BATCH_PENDING_IDS.filter(id => !REC_BATCH_RISK_IDS.has(id)));
        for (const id of REC_BATCH_RISK_IDS) PICKER_SELECTED.delete(id);
        updateBatchBar();
        if (!REC_BATCH_PENDING_IDS.length) {
          closeConfirmModal();
          renderRecPicker();
          recToast("已略過所有受引用／使用中的項目，未執行刪除");
          return;
        }
        openBatchDeleteConfirm();
      } : null,
      okDisabled: items.length === 0,
      okLabel: `確認批次刪除 (${items.length})`,
      onOk: async () => {
        if (!REC_BATCH_PENDING_IDS.length) return;
        const btn = $("#confirmOk"), st = $("#confirmState");
        if (btn) { btn.disabled = true; btn.textContent = "正在批次刪除…"; }
        setRecProgress(true);
        try {
          const res = await RecDB.batchDelete(REC_BATCH_PENDING_IDS);
          const allBefore = RecDB.cache || [];
          for (const id of res.deleted || []) {
            const rec = allBefore.find(x => x.id === id) || REC_SPECS[id] || { id, kind: PICKER_TAB === "specs" ? "spec" : PICKER_TAB };
            delete REC_SPECS[id];
            applyAfterRecordDeleted(rec);
          }
          closeConfirmModal();
          await renderRecPicker(true);
          if (PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
          const failN = (res.failed || []).length;
          recToast(failN ? `批次刪除完成：成功 ${(res.deleted || []).length} 筆，失敗 ${failN} 筆` : `已批次刪除 ${(res.deleted || []).length} 個檔案`);
        } catch (e) {
          if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
          if (btn) { btn.disabled = false; btn.textContent = `確認批次刪除 (${REC_BATCH_PENDING_IDS.length})`; }
        } finally {
          setRecProgress(false);
        }
      }
    });
  }

  // Batch bar events
  modal.addEventListener("change", e => {
    const chk = e.target.closest(".rec-chk[data-chk-id]");
    if (!chk) return;
    const id = chk.dataset.chkId;
    if (chk.checked) PICKER_SELECTED.add(id); else PICKER_SELECTED.delete(id);
    const row = chk.closest("tr[data-row-id]");
    if (row) row.classList.toggle("is-selected", chk.checked);
    updateBatchBar();
  });
  if ($("#btnRecBatchSelectAll")) {
    $("#btnRecBatchSelectAll").onclick = () => {
      modal.querySelectorAll(".rec-chk[data-chk-id]").forEach(chk => {
        if (chk.offsetParent !== null) {
          chk.checked = true;
          PICKER_SELECTED.add(chk.dataset.chkId);
          chk.closest("tr[data-row-id]")?.classList.add("is-selected");
        }
      });
      updateBatchBar();
    };
  }
  if ($("#btnRecBatchClear")) {
    $("#btnRecBatchClear").onclick = () => {
      PICKER_SELECTED.clear();
      modal.querySelectorAll(".rec-chk[data-chk-id]").forEach(chk => {
        chk.checked = false;
        chk.closest("tr[data-row-id]")?.classList.remove("is-selected");
      });
      updateBatchBar();
    };
  }
  if ($("#btnRecBatchDownload")) {
    $("#btnRecBatchDownload").onclick = async () => {
      const ids = [...PICKER_SELECTED];
      if (!ids.length) return;
      const btn = $("#btnRecBatchDownload");
      btn.disabled = true; setRecProgress(true);
      let okN = 0, badN = 0;
      try {
        for (let i = 0; i < ids.length; i++) {
          const rec = await recFind(ids[i]);
          if (!rec) { badN++; continue; }
          try {
            const g = await RecDB.get(rec);
            const fn = rec.kind === "spec" ? specDownloadInfo(rec).filename : (rec.name || `${rec.part || "file"}_${rec.id}`);
            await saveBytes(fn, g.bytes);
            okN++;
          } catch { badN++; }
        }
        recToast(badN ? `批次下載：成功 ${okN} 份，失敗 ${badN} 份` : `已下載 ${okN} 個原檔`);
      } finally {
        btn.disabled = false; setRecProgress(false);
      }
    };
  }
  if ($("#btnRecBatchDelete")) {
    $("#btnRecBatchDelete").onclick = () => {
      const ids = [...PICKER_SELECTED].slice(0, 50);
      if (!ids.length) return;
      if (PICKER_SELECTED.size > 50) recToast("單次批次刪除上限為 50 筆，僅選取前 50 項");
      __set_REC_BATCH_PENDING_IDS(ids);
      openBatchDeleteConfirm();
    };
  }

  // Specs tab actions
  const auditBox = $("#recAuditBox");
  if (auditBox) auditBox.addEventListener("toggle", () => { if (auditBox.open) renderAudit(); });
  const boxSpecs = $("#boxPickSpecs");
  if (boxSpecs) {
    boxSpecs.addEventListener("click", async e => {
      const b = e.target.closest("[data-ract]");
      if (!b) return;
      const id = b.dataset.id, act = b.dataset.ract, rec = await recFind(id);
      if (!rec) { toast("找不到這筆紀錄，請重新整理"); return; }
      if (act !== "del" && REC_CONFIRM) __set_REC_CONFIRM(null);
      const notice = html => { const el = $("#recPickerNotice"); if (el) el.innerHTML = html; };
      try {
        if (act === "rename") { openRenameModal(rec); return; }
        if (act === "sdef") {
          b.disabled = true;
          await RecDB.setDefaultSpec(id);
          if (S.partSpec && S.partSpec.part === rec.part) { S.partSpec.isDefault = S.partSpec.id === id; saveRunsSoon(); }
          await renderRecPicker(true);
          recToast(`已將料號 ${rec.part} 規格 v${rec.ver} 設為預設`);
          return;
        }
        if (act === "suse") {
          if (specDirty() && !(await askDiscard(`套用 v${rec.ver} 會清除表單中未儲存的規格修改。`))) return;
          useSpec(rec, await loadSpecRec(rec));
          await renderRecPicker(true);
          recToast(`已套用料號 ${rec.part} 規格 v${rec.ver}`);
          return;
        }
        if (act === "sdel" && rec.kind === "spec") {
          if (!(await deleteSpecVersion(rec))) return;
          delete REC_SPECS[id];
          await renderRecPicker(true);
          recToast(`已刪除料號 ${rec.part} 規格 v${rec.ver}`);
          return;
        }
        if (act === "dl" && rec.kind === "spec") {
          const g = await RecDB.get(rec), dl = specDownloadInfo(rec), fn = dl.filename;
          await saveBytes(fn, g.bytes);
          const warning = dl.warning ? `；${dl.warning}` : "";
          notice(`<span class="note">已匯出 ${esc(fn)}${esc(warning)}</span>`);
          if (!g.ok) { notice(`<span class="err">已匯出 ${esc(fn)}（注意：檔案指紋與存檔時不同）${esc(warning)}</span>`); recToast("注意：檔案指紋與存檔時不同"); }
          else if (dl.warning) recToast(dl.warning);
          return;
        }
        if (act === "ver") {
          b.disabled = true; b.textContent = "驗證中…";
          try { const g = await RecDB.get(rec); REC_VER[id] = { ok: g.ok }; }
          catch (er) { REC_VER[id] = { ok: false, msg: er.message }; }
          await renderRecPicker(true);
          return;
        }
      } catch (er) {
        notice(`<span class="err">${esc(er.message || String(er))}</span>`);
        await renderRecPicker(true);
      }
    });
  }

  // Search, sort & filter listeners
  if ($("#recPickerQ")) $("#recPickerQ").oninput = () => renderRecPicker();
  if ($("#recPickerQClear")) $("#recPickerQClear").onclick = () => { $("#recPickerQ").value = ""; renderRecPicker(); $("#recPickerQ").focus(); };
  if ($("#recPickerClearFilters")) $("#recPickerClearFilters").onclick = () => {
    $("#recPickerQ").value = "";
    if ($("#pickPartFilter")) $("#pickPartFilter").value = "";
    PICKER_PART_PRESET = null; PICKER_HIGHLIGHT = null;
    resetPickerFilters();
    renderRecPicker();
    $("#recPickerQ").focus();
  };
  if ($("#recPickerReload")) $("#recPickerReload").onclick = () => {
    __set_REC_VER({});
    PICKER_HIGHLIGHT = null;
    renderRecPicker(true);
  };
  if ($("#recSortSel")) $("#recSortSel").onchange = e => { __set_PICKER_SORT(e.target.value || "newest"); renderRecPicker(); };
  if ($("#pickPartFilter")) $("#pickPartFilter").onchange = () => renderRecPicker();
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").onchange = e => { __set_PICKER_LIFECYCLE_FILTER(e.target.value || ""); renderRecPicker(); };
  if ($("#recFOnlyUnref")) $("#recFOnlyUnref").onchange = e => { __set_PICKER_ONLY_UNREF(!!e.target.checked); renderRecPicker(); };
  if ($("#recFShowLegacy")) {
    $("#recFShowLegacy").checked = PICKER_SHOW_LEGACY;
    $("#recFShowLegacy").onchange = e => { __set_PICKER_SHOW_LEGACY(!!e.target.checked); renderRecPicker(); };
  }
  if ($("#recGroupPart")) $("#recGroupPart").onchange = e => { __set_PICKER_GROUP_PART(!!e.target.checked); renderRecPicker(); };

  const sideSeg = $("#pickSideSeg");
  if (sideSeg) {
    sideSeg.addEventListener("click", e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      sideSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
      __set_PICKER_SIDE_FILTER((btn.dataset.side || "").toUpperCase());
      renderRecPicker();
    });
  }

  const qSeg = $("#pickQualitySeg");
  if (qSeg) {
    qSeg.addEventListener("click", e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      qSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
      __set_PICKER_QUALITY_FILTER(btn.dataset.qfilter || "all");
      renderRecPicker();
    });
  }

  const quick = $("#recQuickFilters");
  if (quick) quick.addEventListener("click", e => {
    const btn = e.target.closest("button[data-link]");
    if (!btn) return;
    __set_PICKER_LINK_FILTER(PICKER_LINK_FILTER === btn.dataset.link ? "" : btn.dataset.link);
    renderRecPicker();
  });
  const fBtn = $("#btnRecFilters"), fBar = $("#recFilterBar");
  if (fBtn && fBar) fBtn.onclick = () => {
    const on = !fBar.classList.contains("open");
    fBar.hidden = !on;
    fBar.classList.toggle("open", on);
    fBtn.setAttribute("aria-expanded", on ? "true" : "false");
  };
  if ($("#btnShowPlaceForm")) $("#btnShowPlaceForm").onclick = () => openPlaceUploadDialog();
  if ($("#btnShowLayoutForm")) $("#btnShowLayoutForm").onclick = () => openLayoutUploadDialog();

  /* Action sheet interception on mobile / coarse pointer + smart menu positioning on desktop */
  modal.addEventListener("click", e => {
    const sum = e.target.closest("details.rec-menu > summary");
    if (sum) {
      const isMobile = window.innerWidth <= 600 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      if (isMobile) {
        e.preventDefault();
        e.stopPropagation();
        closeRecMenus(null);
        const listEl = sum.parentElement?.querySelector(".rec-menu-list");
        openActionSheet(sum, listEl);
        return;
      }
    }
    if (!e.target.closest("details.rec-menu>summary")) closeRecMenus(null);
  }, true);

  modal.addEventListener("toggle", e => {
    if (e.target.matches?.("details.rec-menu") && e.target.open) {
      closeRecMenus(e.target);
      const listEl = e.target.querySelector(".rec-menu-list"), sc = $("#recPickerScroll");
      if (listEl && sc) {
        const sr = sc.getBoundingClientRect(), sumR = e.target.getBoundingClientRect();
        e.target.classList.toggle("is-up", (sr.bottom - sumR.bottom) < 220 && (sumR.top - sr.top) > 180);
      }
      listEl?.scrollIntoView?.({ block: "nearest" });
    }
  }, true);

  // Place Upload Modal dropzone + handlers
  function handlePlaceFileSelection(f) {
    if (!f) return;
    __set_UP_PLACE_FILE_OBJ(f);
    __set_UP_PLACE_SOURCE_ID(null);
    if ($("#upPlaceFileName")) $("#upPlaceFileName").textContent = f.name;
    const clean = f.name.replace(/\.[^.]+$/, "");
    const m = clean.match(/^([A-Za-z0-9_-]+?)[-_]([Vv]\d+(?:\.\d+)?|[A-Za-z]\d*)$/);
    if (m) {
      if ($("#upPlacePart")) {
        if (!$("#upPlacePart").value) $("#upPlacePart").value = m[1];
        $("#upPlacePart").placeholder = `料號提示：${m[1]}（請確認）`;
      }
      if ($("#upPlaceRev")) {
        if (!$("#upPlaceRev").value) $("#upPlaceRev").value = m[2];
        $("#upPlaceRev").placeholder = `版次提示：${m[2]}（請確認）`;
      }
    } else if ($("#upPlacePart")) {
      $("#upPlacePart").placeholder = `檔名提示：${clean.slice(0, 32)}（請確認料號）`;
    }
    partHint("#upPlacePart", "#upPlacePartHint");
    if (!$("#upPlaceUnit").value) {
      readBuf(f).then(buf => {
        const declared = headerPlaceUnit(csvTable(decodeBytes(new Uint8Array(buf))).head);
        if (declared === "conflict") { $("#upPlaceState").textContent = "座標單位與欄名不一致"; return; }
        if (declared) { $("#upPlaceUnit").value = declared; $("#upPlaceState").textContent = `欄名標示單位 ${declared}，已預選；請確認正式登錄資料`; }
      }).catch(er => { $("#upPlaceState").textContent = `預覽失敗：${er.message}`; });
    }
  }
  const upPlaceFile = $("#upPlaceFile"), upPlaceDrop = $("#upPlaceDrop");
  if (upPlaceFile) {
    upPlaceFile.onchange = () => {
      const f = upPlaceFile.files && upPlaceFile.files[0];
      if (f) handlePlaceFileSelection(f);
    };
  }
  if (upPlaceDrop && !PLACE_DROP_WIRED) {
    __set_PLACE_DROP_WIRED(true);
    upPlaceDrop.addEventListener("dragover", e => { e.preventDefault(); upPlaceDrop.classList.add("is-over"); });
    upPlaceDrop.addEventListener("dragleave", () => upPlaceDrop.classList.remove("is-over"));
    upPlaceDrop.addEventListener("drop", e => {
      e.preventDefault(); upPlaceDrop.classList.remove("is-over");
      const f = e.dataTransfer?.files?.[0];
      if (f) handlePlaceFileSelection(f);
    });
    upPlaceDrop.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); upPlaceFile?.click(); }
    });
  }

  const resetSubmitPlace = () => {
    const b = $("#btnSubmitRef");
    if (b && $("#uploadRefModal")?.dataset.mode === "place") { b.dataset.confirmPart = ""; b.textContent = "存入資料庫"; }
  };
  if ($("#upPlacePart")) $("#upPlacePart").oninput = () => { partHint("#upPlacePart", "#upPlacePartHint"); resetSubmitPlace(); };
  REF_UPLOAD_SUBMIT.place = async () => {
    const btnSubmitPlace = $("#btnSubmitRef"), state = $("#upPlaceState");
    if (!UP_PLACE_FILE_OBJ && !UP_PLACE_SOURCE_ID) {
      if (state) state.innerHTML = `<span class="err">請先選取座標檔案</span>`;
      return;
    }
    const part = ($("#upPlacePart")?.value || "").trim();
    const rev = ($("#upPlaceRev")?.value || "").trim();
    const side = $("#upPlaceSide")?.value || "";
    const unit = $("#upPlaceUnit")?.value || "";
    if (!part || !rev || !side || !unit) {
      if (state) state.innerHTML = `<span class="err">請填寫正式料號、版次，並選擇面別與單位</span>`;
      return;
    }
    const near = partHint("#upPlacePart", "#upPlacePartHint");
    if (near && near.near && btnSubmitPlace && btnSubmitPlace.dataset.confirmPart !== part) {
      btnSubmitPlace.dataset.confirmPart = part;
      btnSubmitPlace.textContent = "確認是新料號並存入";
      if (state) state.innerHTML = `<span class="err">料號與既有 <span class="mono">${esc(near.near)}</span> 相近；確認不是打錯後再按一次</span>`;
      return;
    }
    if (btnSubmitPlace) btnSubmitPlace.disabled = true;
    setRecProgress(true);
    if (state) state.textContent = UP_PLACE_SOURCE_ID ? "正在驗證歷史原始檔並登錄受控版本…" : "正在解析並上傳座標檔…";
    try {
      const saved = UP_PLACE_SOURCE_ID ? (await RecDB.manage(UP_PLACE_SOURCE_ID, "register_legacy_place", null, { part, rev, side, unit }))?.record
        : (await saveControlledPlacement(UP_PLACE_FILE_OBJ, part, rev, side, unit)).rec;
      const sv = saved && saved.id ? recordView(saved) : null;
      if (state) state.innerHTML = sv ? `<span class="ok">✓ 已存入座標檔 <span class="mono">${esc(sv.part)}</span> ${esc(sv.rev)}（${esc(sv.side === "BOTH" ? "TOP＋BOT" : sv.side)}，${esc(sv.comps || "—")} 個元件）</span>` : `<span class="ok">✓ 已存入座標檔</span>`;
      __set_UP_PLACE_FILE_OBJ(null);
      __set_UP_PLACE_SOURCE_ID(null);
      resetSubmitPlace();
      if ($("#upPlacePartHint")) $("#upPlacePartHint").textContent = "";
      if (upPlaceFile) upPlaceFile.value = "";
      if ($("#upPlaceFileName")) $("#upPlaceFileName").textContent = "尚未選取檔案，選檔後會自動辨識單位與料號提示";
      if (sv) { PICKER_PART_PRESET = sv.part; resetPickerFilters(); if ($("#recPickerQ")) $("#recPickerQ").value = ""; PICKER_HIGHLIGHT = { id: sv.id, label: "剛存入" }; }
      await renderRecPicker(true);
      const goImport = RETURN_TAB_AFTER_UPLOAD === "import" || RETURN_IMPORT_AFTER_PLACE;
      __set_RETURN_TAB_AFTER_UPLOAD(null); __set_RETURN_IMPORT_AFTER_PLACE(false);
      if (sv && goImport) {
        closeModal("uploadRefModal");
        try { await usePlaceRec(sv); } catch (er) { toast(er.message); }
        if ($("#inPart") && !$("#inPart").value) $("#inPart").value = sv.part || "";
        if ($("#inRev") && !$("#inRev").value) $("#inRev").value = sv.rev || "";
        if ($("#selSide") && !$("#selSide").value && (sv.side === "TOP" || sv.side === "BOT")) $("#selSide").value = sv.side;
        setPickerTab("import", false);
        syncIdentityHints();
        recToast("已存入並套用受控座標檔，可繼續匯入步驟");
        return;
      }
      closeModal("uploadRefModal");
      if (sv) { scrollToPickerRow(sv.id); document.querySelector(`#tblPickPlace tr[data-row-id="${sv.id}"] .rec-acts>button`)?.focus(); }
      syncPlaceToCurrentRun({ notify: true });
      recToast(sv ? `已存入座標檔 ${sv.part} ${sv.rev}` : "已存入座標檔");
    } catch (err) {
      if (state) state.innerHTML = `<span class="err">上傳失敗：${esc(err.message)}</span>`;
    } finally {
      if (btnSubmitPlace) btnSubmitPlace.disabled = false;
      setRecProgress(false);
    }
  };

  // Edit Meta & Rename Modal
  const recEditModal = $("#recEditModal");
  function closeEditModal() {
    if (recEditModal && !recEditModal.hidden) closeModal("recEditModal");
    __set_EDITING_REC_ID(null);
  }
  if ($("#recEditClose")) $("#recEditClose").onclick = closeEditModal;
  if ($("#recEditCancel")) $("#recEditCancel").onclick = closeEditModal;
  if ($("#recEditName")) {
    $("#recEditName").addEventListener("input", () => {
      checkExtWarn(recEditModal?.dataset.origName || "", $("#recEditName").value, $("#recEditExtWarn"));
    });
  }
  if ($("#recEditSave")) {
    $("#recEditSave").onclick = async () => {
      if (!EDITING_REC_ID) return;
      const state = $("#recEditState"), btn = $("#recEditSave");
      const mode = recEditModal?.dataset.mode || "edit";
      const isRename = mode === "rename";
      const kind = recEditModal?.dataset.kind || "spi";
      let patch;
      if (isRename) {
        const newName = ($("#recEditName")?.value || "").trim();
        if (!newName) { if (state) state.innerHTML = '<span class="err">顯示檔名不能空白</span>'; return; }
        patch = { name: newName };
      } else {
        patch = kind === "spi" ? {
          workOrder: ($("#recEditWorkOrder")?.value || "").trim(),
          measuredDate: ($("#recEditMeasuredDate")?.value || "").trim(),
          lot: ($("#recEditLot")?.value || "").trim(),
          supplierWo: ($("#recEditSupplierWo")?.value || "").trim(),
          outsourceWo: ($("#recEditOutsourceWo")?.value || "").trim(),
          note: ($("#recEditNote")?.value || "").trim(),
        } : { note: ($("#recEditNote")?.value || "").trim() };
        const nameEl = $("#recEditName");
        if (RecDB.isAdmin && RecDB.mode === "cloud" && nameEl && !$("#recEditNameField")?.hidden) {
          const nextName = nameEl.value.trim();
          if (!nextName) { if (state) state.innerHTML = '<span class="err">顯示檔名不能空白</span>'; return; }
          if (nextName !== (recEditModal?.dataset.origName || "")) patch.name = nextName;
        }
      }
      btn.disabled = true;
      btn.textContent = "儲存中…";
      if (state) state.textContent = "正在儲存…";
      setRecProgress(true);
      try {
        const targetId = EDITING_REC_ID;
        await RecDB.updateMeta(targetId, patch);
        if (patch.name) {
          for (const run of S.runs || []) { const src = runSrc(run); if (src && src.id === targetId) src.name = patch.name; }
          if (PLACE && PLACE.recId === targetId) PLACE.name = patch.name;
          if (REC_SPECS[targetId]) REC_SPECS[targetId].name = patch.name;
        }
        closeEditModal();
        if (patch.name) { saveRunsSoon(); renderRuns(); }
        await renderRecPicker(true);
        if (isRename && PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
        recToast(isRename ? `已重新命名為「${patch.name}」` : "已更新量測鑑別資料與備註");
      } catch (e) {
        if (state) state.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
      } finally {
        btn.disabled = false;
        btn.textContent = isRename ? "儲存名稱" : "儲存更新";
        setRecProgress(false);
      }
    };
  }

  // Proof Modal handlers
  const proofBody = $("#proofBody");
  if (proofBody) proofBody.addEventListener("click", async e => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.copy != null) {
      try { await navigator.clipboard.writeText(t.dataset.copy); recToast("已複製完整 SHA-256"); } catch (er) { recToast("無法複製：" + (er.message || er)); }
      return;
    }
    const rec = $("#proofModal")._proofRec;
    if (t.hasAttribute("data-proof-retry")) { if (rec) showProof(rec); return; }
    if (t.dataset.reimport) {
      const target = await recFind(t.dataset.reimport);
      closeModal("proofModal");
      setPickerTab("import", false);
      if (target) await openRecord(target, { reimport: true });
      return;
    }
    if (t.dataset.goto) { closeModal("proofModal"); await gotoPickerRecord(t.dataset.goto); }
  });

  // Escape & Focus Trap on recPickerModal (only closes picker if no child modal is open)
  modal.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (document.querySelector(".rec-dialog-themed.open, #proofModal.open")) return;
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      if (document.querySelector(".rec-dialog-themed.open, #proofModal.open")) return;
      const f = [...modal.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
      if (f.length > 0) {
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
      }
    }
  });

  async function runRowAction(act, id, triggerBtn) {
    if (act === "cite") {
      if (PAIR_CITE_OPEN.has(id)) PAIR_CITE_OPEN.delete(id); else PAIR_CITE_OPEN.add(id);
      document.querySelectorAll("[data-cite-for]").forEach(box => { if (box.dataset.citeFor === id) box.hidden = !PAIR_CITE_OPEN.has(id); });
      return;
    }
    const rec = await recFind(id);
    if (!rec) { recToast("找不到這筆紀錄，請重新整理"); return; }
    if (act === "inspect") { openDetailModal(rec); return; }
    if (act === "rename") { openRenameModal(rec); return; }
    if (act === "dl-pair") {
      const place = rec.kind === "spi" && rec.placeId ? (RecDB.cache || []).find(x => x.kind === "place" && x.id === rec.placeId) : null;
      const g = await RecDB.get(rec);
      await saveBytes(rec.name, g.bytes);
      if (!place) { recToast("座標原檔不在，只能下載量測原檔"); return; }
      const gp = await RecDB.get(place);
      let pname = place.name || "place.csv";
      if (pname === rec.name) {
        const dot = pname.lastIndexOf(".");
        pname = dot > 0 ? pname.slice(0, dot) + "-place" + pname.slice(dot) : pname + "-place";
      }
      await saveBytes(pname, gp.bytes);
      recToast(!g.ok || !gp.ok ? "注意：檔案指紋與上傳時不同" : "已下載量測與座標原檔");
      return;
    }
    if (act === "load") {
      close();
      await openRecord(rec, { autoApply: true });
      return;
    }
    if (act === "open") {
      setPickerTab("import", false);
      await openRecord(rec, { autoApply: false });
      return;
    }
    if (act === "reimport") {
      if (!canReimport(rec)) throw new Error("只有雲端的舊量測紀錄可以重新受控匯入");
      setPickerTab("import", false);
      await openRecord(rec, { reimport: true });
      return;
    }
    if (act === "goto") {
      await gotoPickerRecord(rec.id);
      return;
    }
    if (act === "register-legacy-place") {
      if (!RecDB.isAdmin || rec.kind !== "place" || rec.validation_source !== "legacy") throw new Error("只有管理者能驗證歷史座標檔");
      openPlaceUploadDialog({
        sourceId: rec.id,
        fileName: `歷史原始檔：${rec.name}`,
        partPlaceholder: `歷史紀錄 ${rec.part}，請核對正式料號`,
        revPlaceholder: `歷史紀錄 ${rec.rev || "未提供"}，請核對正式版次`,
        stateText: "請查核原始檔，重新填寫正式料號、版次、面別與單位；驗證成功會建立新的受控紀錄，舊紀錄保留。",
      });
      return;
    }
    if (act === "use-place" || act === "apply-place") {
      if (rec.lifecycle !== "active" || rec.validation_source !== "server_verified") throw new Error("座標檔未通過受控驗證或已封存");
      if (act === "use-place" || !PLACE || PLACE.recId !== rec.id) await usePlaceRec(rec);
      LOAD_ERROR.place = ""; updateLoadStates();
      const syncRes = syncPlaceToCurrentRun({ notify: true });
      if (IMP && IMP.raw) reconvert();
      if (PICKER_FOR_RUN_PLACE || act === "apply-place") {
        if (syncRes && syncRes.ok) { close(); return; }
        await renderRecPicker();
        const notice = $("#recPickerNotice");
        if (notice && syncRes && !syncRes.ok) {
          notice.innerHTML = `<span class="err">無法套用至目前回合：${esc(syncRes.reason)}</span>`;
          notice.scrollIntoView?.({ block: "nearest" });
        }
        return;
      }
      await renderRecPicker();
      if (syncRes && !syncRes.ok && curRun() && !curRun().sample && runHasGridPos(curRun())) {
        const notice = $("#recPickerNotice");
        if (notice) notice.innerHTML = `<span class="err">座標檔已選取，但未套用至目前回合：${esc(syncRes.reason)}</span>`;
      }
      return;
    }
    if (act === "archive-place") {
      openSemanticConfirm({
        title: "封存座標檔",
        body: `確定封存 ${rec.part} ${rec.rev} ${rec.side}？\n歷史量測的對應證明與讀取不受影響，封存後不可再用於新的量測匯入。`,
        okLabel: "確定封存",
        onConfirm: async () => {
          await RecDB.manage(id, "archive_place");
          if (PLACE?.recId === id) { __set_PLACE(null); placeSave(); placeShow(); }
          syncPlaceToCurrentRun({ notify: false });
          await renderRecPicker(true);
          updateLoadStates();
          recToast("座標檔已封存");
        },
      });
      return;
    }
    if (act === "new-batch") {
      openNewBatchModal(rec);
      return;
    }
    if (act === "correct") {
      const all = RecDB.cache || await RecDB.list();
      const choices = all.filter(x => x.kind === "spi" && x.lifecycle === "active" && x.part === rec.part && x.rev === rec.rev && x.side === rec.side && x.id !== id);
      if (!choices.length) throw new Error("沒有可修正的有效紀錄");
      openCorrectModal(rec, choices);
      return;
    }
    if (act === "edit-meta") {
      openRecEditModal(rec, "edit");
      return;
    }
    if (act === "dl") {
      const g = await RecDB.get(rec);
      await saveBytes(rec.name, g.bytes);
      if (!g.ok) recToast("注意：檔案指紋與上傳時不同");
      else recToast("已下載原檔 " + rec.name);
      return;
    }
    if (act === "ver" && RecDB.mode === "cloud" && rec.kind !== "layout") {
      if (rec.kind === "spi") await showProof(rec);
      else await showPlaceProof(rec);
      return;
    }
    if (act === "ver") {
      if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = "驗證中…"; }
      try {
        const g = await RecDB.get(rec);
        REC_VER[id] = { ok: g.ok };
        recToast(g.ok ? "原檔指紋驗證通過 ✓" : "注意：檔案指紋與入庫時不同 ✗");
      } catch (er) {
        REC_VER[id] = { ok: false, msg: er.message };
        recToast("驗證失敗：" + (er.message || er));
      }
      renderRecPicker();
      return;
    }
    if (act === "del") {
      openRecDeleteModal(rec);
      return;
    }
  }

  // Modal main click delegation
  modal.addEventListener("click", async e => {
    if (e.target === modal) { close(); return; }
    if (e.target.closest("[data-empty-clear]")) { $("#recPickerClearFilters")?.click(); return; }
    if (e.target.closest("[data-empty-import]")) { setPickerTab("import", true); return; }
    if (e.target.closest("[data-empty-upplace]")) { openPlaceUploadDialog(); return; }
    if (e.target.closest("[data-empty-uplay]")) { openLayoutUploadDialog(); return; }

    const impBtn = e.target.closest("[data-pair-import]");
    if (impBtn) {
      const part = impBtn.dataset.pairPart || "", rev = impBtn.dataset.pairRev || "", side = impBtn.dataset.pairSide || "", placeId = impBtn.dataset.placeId || "";
      setPickerTab("import", true);
      if ($("#inPart")) $("#inPart").value = part;
      if ($("#inRev")) $("#inRev").value = rev;
      if ((side === "TOP" || side === "BOT") && $("#selSide")) $("#selSide").value = side;
      const prec = placeId && (RecDB.cache || []).find(x => x.id === placeId);
      if (prec) { try { await usePlaceRec(prec); } catch (er) { recToast(er.message); } }
      syncIdentityHints();
      $("#fileIn")?.focus();
      return;
    }
    const upBtn = e.target.closest("[data-pair-upload]");
    if (upBtn) {
      setPickerTab("place", true);
      openPlaceUploadDialog({ part: upBtn.dataset.pairPart || "", rev: upBtn.dataset.pairRev || "" });
      return;
    }
    const b = e.target.closest("[data-pact]");
    if (b) {
      try {
        await runRowAction(b.dataset.pact, b.dataset.id, b);
      } catch (er) {
        recToast("操作失敗：" + (er.message || String(er)));
        await renderRecPicker();
        const notice = $("#recPickerNotice");
        if (notice) notice.innerHTML = `<span class="err">操作失敗：${esc(er.message || String(er))}</span>`;
      }
      return;
    }
    const mainCell = e.target.closest(".rec-main[data-inspect-id]");
    if (mainCell && !e.target.closest("button, a, input, label, summary, details")) {
      const rec = await recFind(mainCell.dataset.inspectId);
      if (rec) openDetailModal(rec);
    }
  });
}
function __set_PICKER_HIGHLIGHT(v){PICKER_HIGHLIGHT=v;return v}
export { ARCHIVED_TIP, LEGACY_TIP, PART_LIST_LOADING, PICKER_HIGHLIGHT, PICKER_PART_PRESET, PROOF_MARK, PROOF_SEQ, REC_SPECS, __set_PICKER_HIGHLIGHT, applyAfterRecordDeleted, buildRecDeleteText, canReimport, closeRecMenus, editDist, gotoPickerRecord, knownParts, lcName, measurementLink, okMark, openProofModal, openRecDeleteModal, openRecPickerModal, partHint, partNear, placeBadge, placeCell, placeSideHolds, placeText, proofHtml, proofRows, proofVerdict, recordRefCount, refocusVer, refreshPartList, reimportMap, renderRecPicker, renderRecSpecs, resetPickerFilters, scrollToPickerRow, setupRecPicker, shaShort, showPlaceProof, showProof, spiBadge, syncPlaceForms, updateBatchBar };
