/* 展示層：記錄庫抽屜（量測紀錄、座標檔、板面圖檔、稽核紀錄）。帳號權限是系統設定，在「設定」（admin-users.tsx）。
   讀寫都走現行版同一個 RecDB（engine.recordsDb），權限由伺服器判定：刪除限上傳者或管理者，判定、改名、封存、救回、登錄座標檔限管理者。 */
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { AuditEntry, DbRecord, PageRecord, PlaceRef, TrashRecord } from "./engine.mjs";
import { PartPick, refreshPartCatalog, usePartCatalog } from "./part-pick.tsx";
import { LAYOUT_LAYER_NAME, correctionCandidates, downloadRecord, parseGerberFile, placeRefs, recordCounts, recordsDb, recordsPage, saveLayouts, savePlacement, trashList } from "./engine.mjs";
import { cellText, errText } from "../app/format.mts";
import { confirmDiscard, useModalFocus } from "./modal-focus.ts";

type Tab = "spi" | "place" | "layout" | "trash" | "audit";
const TABS: [Tab, string][] = [
  ["spi", "量測紀錄"],
  ["place", "座標檔"],
  ["layout", "板面圖檔"],
  ["trash", "已刪除"],
  ["audit", "稽核紀錄"],
];
const LIFE: Record<string, [string, string]> = {
  active: ["有效", "ok"],
  pending_review: ["待判定", "warn"],
  superseded: ["已修正", "mute"],
  archived: ["已封存", "mute"],
  legacy: ["舊資料", "mute"],
};
const sideTxt = (s: string) => (s === "BOTH" ? "TOP＋BOT" : s || "—");
const when = (t: number) => (t ? new Date(t).toLocaleString("zh-Hant", { hour12: false }) : "—");
const ACT: Record<string, string> = { create: "新增", delete: "刪除", update_meta: "修改", set_default_place: "設為預設", set_default_spec: "設為預設", migrate_exclude: "遷移時排除", audit_delete: "刪除稽核", new_batch: "標記新批次", correct: "修正取代", archive_place: "封存", unarchive_place: "解除封存", restore: "救回", purge: "滿期永久刪除" };

/** 前一步已在伺服器完成、後一步失敗：清單要重新整理，並以 note 開啟編輯框讓使用者直接重試，不重打 */
class PartialDone extends Error {
  rec: DbRecord;
  note: string;
  constructor(message: string, rec: DbRecord, note: string, cause: unknown) {
    super(message, { cause });
    this.rec = rec;
    this.note = note;
  }
}

export function RecordsModal(props: { onClose: () => void; onChanged?: () => void; initialTab?: Tab }) {
  /** 改過還沒儲存：編輯框、座標檔／板面圖檔的登錄表單，兩者分開記 */
  const dlgTouched = useRef(false), regTouched = useRef(false);
  // Esc 一次只關一層：先關刪除確認、再關編輯框，最後才關記錄庫
  const modalRef = useModalFocus(props.onClose, () => {
    if (delWarn) return setDelWarn(null);
    if (dialog) return confirmDiscard(dlgTouched.current, () => setDialog(null));
    confirmDiscard(regTouched.current, props.onClose);
  });
  const db = recordsDb();
  const [tab, setTab] = useState<Tab>(props.initialTab || "spi");
  /** 目前分頁已載入的紀錄（伺服器分頁，新到舊）；null＝讀取中 */
  const [all, setAll] = useState<PageRecord[] | null>(null);
  const [next, setNext] = useState("");
  const [total, setTotal] = useState<number | null>(null);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [more, setMore] = useState(false);
  /** 清單世代：切換分頁／篩選／搜尋／重新整理就推進，進行中的載入更多舊回應直接丟棄，不 append 到新清單 */
  const pageGen = useRef(0);
  const [gen, setGen] = useState(0);
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [life, setLife] = useState("");
  /** 排序：上傳時間（預設）、量測日期、料號；排序在伺服器做，跨頁一致 */
  const [sort, setSort] = useState<"" | "measured" | "part">("");
  /** 只看使用某個座標檔的量測（從座標檔列的「被 N 筆量測使用」進來） */
  const [placeFilter, setPlaceFilter] = useState<null | { id: string; label: string }>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [dialog, setDialog] = useState<null | { mode: "edit" | "new-batch" | "correct"; rec: DbRecord; choices?: DbRecord[]; note?: string }>(null);
  /** 刪除的座標檔仍被量測引用時，第二段確認：列出引用，按「仍要刪除」才送出 */
  const [delWarn, setDelWarn] = useState<null | { ids: string[]; items: { place: DbRecord; count: number | null; refs: PlaceRef[] }[] }>(null);

  // 帶著未儲存備註重開的編輯框，關閉前也要先詢問
  useEffect(() => { dlgTouched.current = dialog?.note !== undefined; }, [dialog]);
  // 關鍵字停止輸入 300 ms 後才查詢；1 個字不送（伺服器至少 2 個字）
  useEffect(() => {
    const t = setTimeout(() => setQd(q.trim().length >= 2 ? q.trim() : ""), 300);
    return () => clearTimeout(t);
  }, [q]);

  // 目前分頁第一頁：篩選與搜尋都在伺服器做，每頁 50 筆
  useEffect(() => {
    pageGen.current++;
    if (tab === "audit" || tab === "trash") return;
    let live = true;
    setAll(null);
    setNext("");
    setTotal(null);
    (async () => {
      try {
        await db.ready;
        if (db.mode !== "cloud") {
          if (live) setAll([]);
          return;
        }
        const pg = await recordsPage({ kind: tab, q: qd, lifecycle: life, sort: tab === "layout" ? "" : sort, placeId: tab === "spi" && placeFilter ? placeFilter.id : "" });
        if (!live) return;
        setAll(pg.records);
        setNext(pg.next);
        setTotal(pg.total);
      } catch (e) {
        if (live) {
          setAll([]);
          setErr(errText(e));
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [tab, life, qd, gen, sort, placeFilter]);

  // 分頁按鈕上的筆數：一次查三類
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        await db.ready;
        if (db.mode !== "cloud") return;
        const c = await recordCounts();
        if (live) setCounts(c);
      } catch {
        if (live) setCounts(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [gen]);

  async function loadMore() {
    if (!next || more || tab === "audit" || tab === "trash") return;
    const g = pageGen.current;
    setMore(true);
    try {
      const pg = await recordsPage({ kind: tab, q: qd, lifecycle: life, sort: tab === "layout" ? "" : sort, placeId: tab === "spi" && placeFilter ? placeFilter.id : "", cursor: next });
      if (g !== pageGen.current) return;
      setAll((old) => {
        const have = new Set((old || []).map((r) => r.id));
        return (old || []).concat(pg.records.filter((r) => !have.has(r.id)));
      });
      setNext(pg.next);
    } catch (e) {
      if (g === pageGen.current) setErr(errText(e));
    } finally {
      setMore(false);
    }
  }
  const shown = all || [];

  async function openCorrect(r: DbRecord) {
    setBusy(true);
    setErr("");
    try {
      const choices = await correctionCandidates(r);
      if (choices.length) setDialog({ mode: "correct", rec: r, choices });
      else setErr("沒有可修正的有效紀錄");
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function act(label: string, fn: () => Promise<unknown>) {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await fn();
      setMsg(label);
      setSel(new Set());
      setGen((g) => g + 1);
      if (props.onChanged) props.onChanged();
    } catch (e) {
      setErr(errText(e));
      if (e instanceof PartialDone) {
        setSel(new Set());
        setGen((g) => g + 1);
        setDialog({ mode: "edit", rec: e.rec, note: e.note });
        if (props.onChanged) props.onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  function deleteIds(ids: string[]) {
    act(`已處理刪除 ${ids.length} 筆`, async () => {
      const res = await db.batchDelete(ids);
      const failed = (res && res.failed) || [];
      if (failed.length) throw new Error(`有 ${failed.length} 筆沒有刪除：${failed.map((x) => x.error).join("；")}`);
    });
  }

  function toggle(id: string) {
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const canUse = db.mode === "cloud";
  return (
    <div ref={modalRef} className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-records-modal">
      <div className="modal wide">
        <div className="modal-head">
          <h2 id="h-records-modal">記錄庫</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <div className="modal-body">
          <div className="charts" role="tablist" aria-label="記錄類型">
            {TABS.map(([k, label]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={"btn" + (tab === k ? " primary" : "")} onClick={() => { regTouched.current = false; setTab(k); setSel(new Set()); setDelWarn(null); setMsg(""); setPlaceFilter(null); if (k !== "spi" && sort === "measured") setSort(""); }}>
                {label}
                {k !== "audit" && k !== "trash" && counts ? ` ${counts[k] || 0}` : ""}
              </button>
            ))}
          </div>
          {all !== null && !canUse && <p className="err">記錄庫需要登入雲端資料庫。</p>}
          {err && <p className="err" role="alert">{err}</p>}
          {msg && !err && <p className="note" role="status" data-testid="rec-msg">{msg}</p>}
          {tab === "audit" ? (
            <AuditPane admin={db.isAdmin} />
          ) : tab === "trash" ? (
            <TrashPane busy={busy} gen={gen} onRestore={(r) => act(`已救回 ${r.name || r.part}`, () => db.manage(r.id, "restore"))} />
          ) : (
            <>
              <div className="cloud-bar">
                <input type="search" placeholder="搜尋料號、版次、面別、批號、工單、量測日期、檔名、上傳者" value={q} onChange={(e) => { setQ(e.target.value); setSel(new Set()); setDelWarn(null); }} aria-label="搜尋記錄庫" />
                <select value={life} onChange={(e) => { setLife(e.target.value); setSel(new Set()); setDelWarn(null); }} aria-label="狀態">
                  <option value="">全部狀態</option>
                  {Object.entries(LIFE).map(([k, [t]]) => (
                    <option key={k} value={k}>{t}</option>
                  ))}
                </select>
                {tab !== "layout" && (
                  <select value={sort} onChange={(e) => { setSort(e.target.value as "" | "measured" | "part"); setSel(new Set()); setDelWarn(null); }} aria-label="排序">
                    <option value="">上傳時間（新→舊）</option>
                    {tab === "spi" && <option value="measured">量測日期（新→舊）</option>}
                    <option value="part">料號、版次、面別（A→Z）</option>
                  </select>
                )}
                <button type="button" className="btn" onClick={() => setGen((g) => g + 1)} disabled={busy}>重新整理</button>
              </div>
              {tab === "spi" && placeFilter && (
                <p className="note small" data-testid="place-filter">
                  只看使用座標檔 {placeFilter.label} 的量測{" "}
                  <button type="button" className="btn ghost" onClick={() => { setPlaceFilter(null); setSel(new Set()); setDelWarn(null); }}>看全部量測</button>
                </p>
              )}
              <div style={{ display: "contents" }} onChange={() => { regTouched.current = true; }}>
              {tab === "place" && canUse && db.isAdmin && <PlaceRegister onSaved={(r) => { regTouched.current = false; act(`已存入座標檔 ${r.part} ${r.rev}（${sideTxt(r.side)}）`, async () => {}); }} />}
              {tab === "layout" && canUse && <LayoutRegister onSaved={(n) => { regTouched.current = false; act(`已存入 ${n} 份板面圖檔`, async () => {}); }} />}
              </div>
              {q.trim().length === 1 && <p className="mute small">關鍵字請輸入至少 2 個字</p>}
              {all !== null && total != null && shown.length > 0 && (
                <p className="mute small" data-testid="rec-count">
                  {qd || life ? `符合 ${total} 筆` : `共 ${total} 筆`}
                  {total > shown.length ? `，已顯示最新 ${shown.length} 筆` : ""}
                </p>
              )}
              {all === null ? (
                <p className="mute small">讀取中…</p>
              ) : shown.length === 0 ? (
                <p className="mute small">沒有符合的紀錄</p>
              ) : (
                <ul className="recs" aria-label="紀錄清單" data-testid="rec-list">
                  {shown.map((r) => {
                    const lf = LIFE[r.lifecycle || "legacy"] || LIFE.legacy;
                    return (
                      <li key={r.id}>
                        <input type="checkbox" checked={sel.has(r.id)} onChange={() => toggle(r.id)} aria-label={"選取 " + (r.name || r.id)} />
                        <div className="rec-main">
                          <b>{[r.part, r.rev, r.kind === "spi" ? r.side : sideTxt(r.side)].filter(Boolean).join(" ") || r.name}</b> <span className={"pill " + lf[1]}>{lf[0]}</span>
                          {r.isDefault && <span className="pill ok">預設</span>}
                          {r.kind === "layout" && <span className="pill">{LAYOUT_LAYER_NAME[String(r.layer || "")] || "未知圖層"}</span>}
                          <div className="mute small">
                            {[r.lot && `批號 ${r.lot}`, r.workOrder && `工單 ${r.workOrder}`, r.measuredDate && `量測 ${r.measuredDate}`, r.kind === "place" && r.unit ? `單位 ${r.unit}` : "", r.kind === "place" && r.comps ? `${r.comps} 個元件` : "", r.name].filter(Boolean).join(" · ")}
                          </div>
                          {r.kind === "spi" && (
                            <div className="mute small" data-testid="rec-place">
                              {r.placeGone ? "座標檔已刪除（重新開啟時不套用座標）" : r.placeLabel ? `座標檔 ${r.placeLabel}${r.placeLifecycle === "archived" ? "（已封存）" : ""}` : r.placeId ? "座標檔無法讀取" : "未連結座標檔"}
                            </div>
                          )}
                          {r.kind === "place" && (
                            <div className="small">
                              {r.usedBy ? (
                                <button type="button" className="btn ghost" data-testid="place-used" onClick={() => { setPlaceFilter({ id: r.id, label: [r.part, r.rev, sideTxt(r.side)].filter(Boolean).join(" ") }); setTab("spi"); setSel(new Set()); setDelWarn(null); setMsg(""); }}>
                                  被 {r.usedBy} 筆量測使用
                                </button>
                              ) : (
                                <span className="mute" data-testid="place-used">沒有量測使用</span>
                              )}
                            </div>
                          )}
                          <div className="mute small">{r.user} · {when(r.created)}{r.note ? ` · ${r.note}` : ""}</div>
                        </div>
                        <div className="charts">
                          <button type="button" className="btn" disabled={busy} onClick={() => act(`已下載 ${r.name}`, async () => { if (!(await downloadRecord(r))) throw new Error("注意：檔案指紋與上傳時不同"); })}>下載</button>
                          {db.isAdmin && <button type="button" className="btn ghost" disabled={busy} onClick={() => setDialog({ mode: "edit", rec: r })}>編輯</button>}
                          {r.kind === "place" && db.isAdmin && r.lifecycle !== "archived" && <button type="button" className="btn ghost" disabled={busy} onClick={() => window.confirm(`確定封存 ${r.part} ${r.rev} ${r.side}？歷史量測的對應證明與讀取不受影響，封存後不可再用於新的量測匯入。`) && act("座標檔已封存", () => db.manage(r.id, "archive_place"))}>封存</button>}
                          {r.kind === "place" && db.isAdmin && r.lifecycle === "archived" && <button type="button" className="btn ghost" disabled={busy} onClick={() => act("座標檔已解除封存", () => db.manage(r.id, "unarchive_place"))}>解除封存</button>}
                          {r.kind === "spi" && db.isAdmin && r.lifecycle === "pending_review" && (
                            <>
                              <button type="button" className="btn" disabled={busy} onClick={() => setDialog({ mode: "new-batch", rec: r })}>新一批</button>
                              <button type="button" className="btn" disabled={busy} onClick={() => openCorrect(r)}>修正既有</button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              {next && all !== null && (
                <button type="button" className="btn" onClick={loadMore} disabled={more} data-testid="rec-more">
                  {more ? "載入中…" : "載入更多"}
                </button>
              )}
              {sel.size > 0 && !delWarn && (
                <div className="charts modal-foot">
                  <span className="mute small">已選 {sel.size} 筆</span>
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={async () => {
                      // F08：刪除確認列出全部待刪名單（含已被篩選隱藏者），不只報筆數
                      const delNames = (all || []).filter((r) => sel.has(r.id)).map((r) => r.name || [r.part, r.lot].filter(Boolean).join(" ") || r.id);
                      const hiddenN = sel.size - delNames.length;
                      if (!window.confirm(`確定刪除選取的 ${sel.size} 筆紀錄？\n\n待刪名單：\n${delNames.join("\n")}${hiddenN > 0 ? `\n（另 ${hiddenN} 筆不在目前清單中）` : ""}\n\n刪除後 30 天內，管理者可以在「已刪除」救回；滿 30 天永久刪除。`)) return;
                      const ids = [...sel];
                      const places = (all || []).filter((r) => r.kind === "place" && sel.has(r.id));
                      if (places.length) {
                        setBusy(true);
                        const items = await Promise.all(
                          places.map(async (place) => {
                            try {
                              const r = await placeRefs(place.id, ids);
                              return { place, count: r.count as number | null, refs: r.refs };
                            } catch {
                              return { place, count: null, refs: [] as PlaceRef[] };
                            }
                          }),
                        );
                        setBusy(false);
                        const hit = items.filter((x) => x.count !== 0);
                        if (hit.length) {
                          setDelWarn({ ids, items: hit });
                          return;
                        }
                      }
                      deleteIds(ids);
                    }}
                  >
                    刪除選取
                  </button>
                </div>
              )}
              {delWarn && (
                <div className="warnbox" role="alertdialog" aria-label="座標檔仍被量測使用" data-testid="place-refs-warn">
                  <p>
                    <b>以下座標檔仍被量測使用。</b>刪除後，這些量測重新開啟時不會套用座標（量測本身保留）。
                  </p>
                  {delWarn.items.map(({ place, count, refs }) => (
                    <div key={place.id}>
                      <p className="small">
                        <b>{[place.part, place.rev, sideTxt(place.side)].filter(Boolean).join(" ")}</b>：{count == null ? "無法計算引用筆數" : `${count} 筆量測`}
                      </p>
                      {refs.length > 0 && (
                        <ul className="small">
                          {refs.map((x) => (
                            <li key={x.id}>
                              {[x.lot && `批號 ${x.lot}`, x.workOrder && `工單 ${x.workOrder}`, x.measuredDate && `量測 ${x.measuredDate}`, x.name].filter(Boolean).join(" · ")}
                              {(LIFE[x.lifecycle] || LIFE.legacy)[0] !== "有效" ? `（${(LIFE[x.lifecycle] || LIFE.legacy)[0]}）` : ""}
                            </li>
                          ))}
                          {count != null && count > refs.length && <li>另 {count - refs.length} 筆</li>}
                        </ul>
                      )}
                    </div>
                  ))}
                  <div className="charts">
                    <button type="button" className="btn danger" disabled={busy} onClick={() => { const ids = delWarn.ids; setDelWarn(null); deleteIds(ids); }}>
                      仍要刪除
                    </button>
                    <button type="button" className="btn" disabled={busy} onClick={() => setDelWarn(null)}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {dialog && (
            <div style={{ display: "contents" }} onChange={() => { dlgTouched.current = true; }}>
            <RecDialog
              mode={dialog.mode}
              rec={dialog.rec}
              choices={dialog.choices || []}
              note={dialog.note}
              onCancel={() => setDialog(null)}
              onDone={(label, fn) => {
                setDialog(null);
                act(label, fn);
              }}
            />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 編輯欄位（顯示檔名；量測另可改批號、製令工單、量測日期、備註；座標檔與板面圖檔只可改顯示檔名與備註）、
 *  標記新批次（可附說明，併入備註）、以此修正取代既有有效紀錄。原始檔內容不能改；每次修改伺服器寫一筆稽核。 */
function RecDialog(props: { mode: "edit" | "new-batch" | "correct"; rec: DbRecord; choices: DbRecord[]; note?: string; onCancel: () => void; onDone: (label: string, fn: () => Promise<unknown>) => void }) {
  const db = recordsDb();
  const r = props.rec;
  const isSpi = r.kind === "spi";
  const [text, setText] = useState(props.mode === "edit" ? r.name : "");
  const [lot, setLot] = useState(r.lot || "");
  const [workOrder, setWorkOrder] = useState(r.workOrder || "");
  const [measuredDate, setMeasuredDate] = useState(r.measuredDate || "");
  const [note, setNote] = useState(props.note ?? String(r.note || ""));
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  // 這個表單接在清單之後；從清單中段的列按下按鈕時捲到看得見的位置並聚焦第一個欄位，不讓使用者以為沒反應
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "nearest" });
    const first = el.querySelector<HTMLElement>("input,select,button");
    if (first) first.focus({ preventScroll: true });
  }, [props.mode, r.id]);
  /** 只送出有改的欄位 */
  function editPatch(): Record<string, string> {
    const p: Record<string, string> = {};
    if (text.trim() !== (r.name || "")) p.name = text.trim();
    if (note.trim() !== String(r.note || "")) p.note = note.trim();
    if (isSpi) {
      if (lot.trim() !== (r.lot || "")) p.lot = lot.trim();
      if (workOrder.trim() !== (r.workOrder || "")) p.workOrder = workOrder.trim();
      if (measuredDate !== (r.measuredDate || "")) p.measuredDate = measuredDate;
    }
    return p;
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (props.mode === "edit") {
      const p = editPatch();
      if (!Object.keys(p).length) return props.onCancel();
      if (isSpi && r.validation_source === "server_verified" && !workOrder.trim() && !measuredDate) return setErr("製令工單與量測日期至少填一項");
      props.onDone("已儲存修改", async () => {
        try {
          await db.updateMeta(r.id, p);
        } catch (x) {
          // 重試備註又失敗：說明一樣要留著，不能只保留第一次
          if (props.note === undefined) throw x;
          throw new PartialDone(`備註說明儲存失敗：${errText(x)}。說明保留在下方編輯框，按「儲存」重試`, r, note, x);
        }
      });
    } else if (props.mode === "new-batch")
      props.onDone("已標記為新批次", async () => {
        await db.manage(r.id, "new_batch", "");
        const reason = text.trim();
        if (reason) {
          const full = [r.note, `新批次說明：${reason}`].filter(Boolean).join("｜");
          try {
            await db.updateMeta(r.id, { note: full });
          } catch (x) {
            throw new PartialDone(`已標記為新批次，但備註說明儲存失敗：${errText(x)}。說明保留在下方編輯框，按「儲存」重試`, r, full, x);
          }
        }
      });
    else if (pick) props.onDone("已修正並取代舊檔", () => db.manage(r.id, "correct", pick));
  }
  const title = props.mode === "edit" ? "編輯" : props.mode === "new-batch" ? "標記為新批次" : "以此修正取代舊檔";
  return (
    <form className="ask rec-ask" onSubmit={submit} aria-label={title} data-testid="rec-dialog" ref={box}>
      <p>
        <b>{title}</b>：{r.part} {r.rev} · {sideTxt(r.side)}（{r.lot || r.name}）
      </p>
      {props.mode === "edit" && (
        <div className="form">
          <label className="field">
            <span>顯示檔名</span>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={160} />
          </label>
          {isSpi && (
            <>
              <label className="field"><span>批號</span><input value={lot} onChange={(e) => setLot(e.target.value)} maxLength={64} /></label>
              <label className="field"><span>製令工單</span><input value={workOrder} onChange={(e) => setWorkOrder(e.target.value)} maxLength={64} /></label>
              <label className="field"><span>量測日期</span><input type="date" value={measuredDate} onChange={(e) => setMeasuredDate(e.target.value)} /></label>
            </>
          )}
          <label className="field"><span>備註</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} /></label>
        </div>
      )}
      {props.mode === "new-batch" && (
        <label className="field">
          <span>新批次說明（選填，會併入備註）</span>
          <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      )}
      {props.mode === "correct" && (
        <fieldset>
          <legend>要取代的既有有效紀錄</legend>
          {props.choices.map((c) => (
            <label key={c.id} className="row">
              <input type="radio" name="rec-correct" value={c.id} checked={pick === c.id} onChange={() => setPick(c.id)} /> {c.lot || c.name} · {c.user} · {when(c.created)}
            </label>
          ))}
        </fieldset>
      )}
      {err && <p className="err">{err}</p>}
      <div className="charts">
        <button type="submit" className="btn primary" disabled={props.mode === "correct" ? !pick : props.mode === "edit" ? !text.trim() : false}>
          {props.mode === "edit" ? "儲存" : props.mode === "new-batch" ? "確定標記為新批次" : "確認取代並修正"}
        </button>
        <button type="button" className="btn" onClick={props.onCancel}>取消</button>
      </div>
    </form>
  );
}

/** 登錄受控座標檔（管理者）：CSV、正式料號、版次、面別、單位；檢查與現行版相同（saveControlledPlacement） */
function PlaceRegister(props: { onSaved: (r: DbRecord) => void }) {
  const catalog = usePartCatalog();
  const [file, setFile] = useState<File | null>(null);
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState("");
  const [unit, setUnit] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!file) return setErr("請先選取座標檔案");
    if (!part.trim() || !rev.trim() || !side || !unit) return setErr("請填寫正式料號、版次，並選擇面別與單位");
    setBusy(true);
    setErr("");
    try {
      const r = await savePlacement(file, part.trim(), rev.trim(), side, unit);
      refreshPartCatalog();
      setFile(null);
      props.onSaved(r);
    } catch (x) {
      setErr(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="drop dim">
      <summary><b>＋ 登錄座標檔</b> <span className="mute small">（管理者；受控 CSV）</span></summary>
      <form className="form" onSubmit={submit} aria-label="登錄座標檔">
        <label className="btn">
          {file ? file.name : "選擇座標檔 CSV"}
          <input type="file" accept=".csv" className="sr" onChange={(e: ChangeEvent<HTMLInputElement>) => setFile((e.target.files && e.target.files[0]) || null)} aria-label="選擇座標檔 CSV" />
        </label>
        <label className="field"><span>產品料號＊</span><input value={part} onChange={(e) => setPart(e.target.value)} list="place-reg-parts" autoComplete="off" /></label>
        <label className="field"><span>版次＊</span><input value={rev} onChange={(e) => setRev(e.target.value)} list="place-reg-revs" autoComplete="off" /></label>
        <PartPick idPrefix="place-reg" part={part} rev={rev} setPart={setPart} setRev={setRev} catalog={catalog} />
        <label className="field">
          <span>面別＊</span>
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="">請選擇</option>
            <option value="TOP">TOP</option>
            <option value="BOT">BOT</option>
            <option value="BOTH">TOP＋BOT</option>
          </select>
        </label>
        <label className="field">
          <span>座標單位＊</span>
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">請選擇</option>
            <option value="mm">mm</option>
            <option value="mil">mil</option>
            <option value="inch">inch</option>
          </select>
        </label>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "存入中…" : "存入資料庫"}</button>
        {err && <p className="err">{err}</p>}
      </form>
    </details>
  );
}

interface LayItem { file: { name: string }; bytes: Uint8Array; parsed?: { padCount: number; draws: unknown[] }; layer: string; error?: string; info?: string }

/** 登錄板面圖檔（Gerber 錫膏層、銅箔層、板框）：可一次多檔，各檔圖層自動預選；檢查與現行版批次存入相同 */
function LayoutRegister(props: { onSaved: (n: number) => void }) {
  const [items, setItems] = useState<LayItem[]>([]);
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileSeq = useRef(0);
  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const fs = Array.from(e.target.files || []);
    e.target.value = "";
    const seq = ++fileSeq.current;
    const out: LayItem[] = [];
    for (const f of fs) {
      const u8 = new Uint8Array(await f.arrayBuffer());
      if (seq !== fileSeq.current) return; // 已有更新的檔案選擇，舊回應不覆寫
      const p = parseGerberFile(f.name, u8);
      if (p.error) out.push({ file: f, bytes: u8, layer: "", error: p.error });
      else {
        out.push({ file: f, bytes: u8, parsed: p.parsed, layer: p.layer || "", info: p.info });
        if (p.side && !side) setSide(p.side);
      }
    }
    if (seq === fileSeq.current) setItems(out);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!part.trim() || !rev.trim() || !side) return setErr("請填寫料號、版次與面別");
    if (!items.length) return setErr("請先選取 Gerber 檔");
    setBusy(true);
    setErr("");
    try {
      const submitted = items;
      const res = await saveLayouts(part.trim(), rev.trim(), side, submitted);
      if (res.errs.length) setErr(`部分上傳失敗（成功 ${res.saved.length}）：${res.errs.join("；")}`);
      else setItems((old) => (old === submitted ? [] : old)); // 儲存期間新選的檔案不被舊回應清掉
      if (res.saved.length) props.onSaved(res.saved.length);
    } catch (x) {
      setErr(errText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="drop dim">
      <summary><b>＋ 登錄板面圖檔</b> <span className="mute small">（Gerber 錫膏層、銅箔層、板框）</span></summary>
      <form className="form" onSubmit={submit} aria-label="登錄板面圖檔">
        <label className="btn">
          選擇 Gerber 檔（可多選）
          <input type="file" multiple accept=".gtp,.gbp,.gtl,.gbl,.gko,.gm1,.gml,.gbr,.ger,.art,.pho,.txt" className="sr" onChange={onFiles} aria-label="選擇 Gerber 檔" />
        </label>
        {items.map((it, i) => (
          <div key={i} className="row">
            <span className="mono small">{it.file.name}</span>
            {it.error ? (
              <span className="err small">{it.error}</span>
            ) : (
              <>
                <select value={it.layer} onChange={(e) => setItems((old) => old.map((x, j) => (j === i ? { ...x, layer: e.target.value } : x)))} aria-label={it.file.name + " 圖層"}>
                  <option value="">選擇圖層</option>
                  {Object.entries(LAYOUT_LAYER_NAME).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <span className="mute small">{it.info}</span>
              </>
            )}
          </div>
        ))}
        <label className="field"><span>產品料號＊</span><input value={part} onChange={(e) => setPart(e.target.value)} /></label>
        <label className="field"><span>版次＊</span><input value={rev} onChange={(e) => setRev(e.target.value)} /></label>
        <label className="field">
          <span>面別＊</span>
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="">請選擇</option>
            <option value="TOP">TOP</option>
            <option value="BOT">BOT</option>
          </select>
        </label>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "存入中…" : "存入資料庫"}</button>
        {err && <p className="err">{err}</p>}
      </form>
    </details>
  );
}

const KIND: Record<string, string> = { spi: "量測紀錄", place: "座標檔", layout: "板面圖檔", spec: "料號規格" };

/** 已刪除、還沒滿 30 天的紀錄（只限管理者，非管理者由伺服器回 403 並顯示原因）：最近刪除的在前，可救回 */
function TrashPane(props: { busy: boolean; gen: number; onRestore: (r: TrashRecord) => void }) {
  const [data, setData] = useState<null | { records: TrashRecord[]; total: number }>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    setErr("");
    trashList()
      .then((d) => live && setData(d))
      .catch((e) => live && setErr(errText(e)));
    return () => {
      live = false;
    };
  }, [props.gen]);
  if (err) return <p className="err" role="alert">{err}</p>;
  if (!data) return <p className="mute small">讀取中…</p>;
  if (!data.records.length) return <p className="mute small">沒有可以救回的紀錄</p>;
  return (
    <>
      {data.total > data.records.length && <p className="mute small">共 {data.total} 筆，已顯示最近刪除的 {data.records.length} 筆</p>}
      <ul className="recs" aria-label="已刪除的紀錄" data-testid="trash-list">
        {data.records.map((r) => (
          <li key={r.id}>
            <div className="rec-main">
              <b>{[r.part, r.rev, r.side && sideTxt(r.side)].filter(Boolean).join(" ") || r.name}</b> <span className="pill">{KIND[r.kind] || r.kind}</span>
              <div className="mute small">{[r.lot && `批號 ${r.lot}`, r.workOrder && `工單 ${r.workOrder}`, r.measuredDate && `量測 ${r.measuredDate}`, r.name].filter(Boolean).join(" · ")}</div>
              <div className="mute small">{r.deletedBy} 刪除於 {when(r.deletedAt)} · {when(r.restorableUntil)} 永久刪除</div>
            </div>
            <div className="charts">
              <button type="button" className="btn" disabled={props.busy} onClick={() => props.onRestore(r)}>救回</button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** 稽核紀錄（只限管理者讀取，非管理者由伺服器回 403 並顯示原因）：新到舊，可載入更多；管理者可刪除單筆稽核（伺服器另記一筆「刪除稽核」） */
function AuditPane(props: { admin: boolean }) {
  const db = recordsDb();
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [gen, setGen] = useState(0);
  const [loading, setLoading] = useState(false);
  /** 載入世代：重新整理（刪除稽核後）推進，進行中的載入更多舊回應丟棄，不 append 到新清單 */
  const loadGen = useRef(0);
  async function load(before?: number | null) {
    const g = loadGen.current;
    setLoading(true);
    try {
      await db.ready;
      const b = await db.audit(before);
      if (g !== loadGen.current) return;
      const nx = b.hasMore && b.next != null ? b.next : null;
      setRows((old) => (before != null && old ? old.concat(b.filter((e) => e.seq == null || !old.some((o) => o.seq === e.seq))) : [...b]));
      setNext(nx);
    } catch (e) {
      if (g !== loadGen.current) return;
      setErr(errText(e));
      setRows((o) => o || []);
    } finally {
      if (g === loadGen.current) setLoading(false);
    }
  }
  useEffect(() => {
    loadGen.current++;
    setRows(null);
    load();
  }, [gen]);
  return (
    <div data-testid="audit">
      {err && <p className="err">{err}</p>}
      {rows === null ? (
        <p className="mute small">讀取中…</p>
      ) : rows.length === 0 ? (
        <p className="mute small">沒有稽核紀錄</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>時間</th>
                <th>動作</th>
                <th>類型</th>
                <th>批號</th>
                <th>產品料號</th>
                <th>原始檔</th>
                <th>執行者</th>
                <th>檔案指紋</th>
                {props.admin && <th>操作</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((e, i) => (
                <tr key={e.seq ?? "i" + i}>
                  <td>{when(e.at)}</td>
                  <td>{ACT[e.action] || cellText(e.action)}</td>
                  <td>{e.kind === "place" ? "座標檔" : e.kind === "spec" ? "料號規格" : e.kind === "layout" ? "板面圖檔" : "量測紀錄"}</td>
                  <td>{cellText(e.lot) || "—"}</td>
                  <td>{cellText(e.part)}</td>
                  <td>{cellText(e.name)}</td>
                  <td>{cellText(e.by) || "—"}</td>
                  <td className="mono">{typeof e.sha256 === "string" && e.sha256 ? e.sha256.slice(0, 10) + "…" : "舊紀錄未記錄"}</td>
                  {props.admin && (
                    <td>
                      {e.seq != null && e.action !== "audit_delete" && (
                        <button
                          type="button"
                          className="btn ghost"
                          onClick={async () => {
                            if (!window.confirm("確定刪除這筆稽核紀錄？伺服器會另記一筆「刪除稽核」。")) return;
                            try {
                              await db.auditDel(e.seq as number);
                              setGen((g) => g + 1);
                            } catch (x) {
                              setErr(errText(x));
                            }
                          }}
                        >
                          刪除
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {next != null && (
        <button type="button" className="btn" onClick={() => load(next)} disabled={loading}>
          {loading ? "載入中…" : "載入更多"}
        </button>
      )}
    </div>
  );
}
