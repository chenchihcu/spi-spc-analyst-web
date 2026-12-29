/* 展示層：雲端上傳與料號規格管理抽屜（複用 /api/records 與 lib/records-core、lib/part-spec-core 驗證） */
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { DEF_SPECS, PART_SPEC_METRICS, PART_SPEC_SCHEMA, checkMeta, partSpecBodyCheck, partSpecCanon, partSpecCheck } from "./engine.mjs";
import type { PartSpecWin } from "./engine.mjs";
import { fetchBytes, listPlaces, listSpecsInfo, setDefaultSpec, uploadRecord } from "./cloud.mts";
import type { CloudRecord } from "./cloud.mts";
import { PartPick, refreshPartCatalog, usePartCatalog } from "./part-pick.tsx";
import { parseNumInput } from "../domain/num-parse.mjs";
import { taipeiToday } from "../app/taipei-date.mts";
import { errText } from "../app/format.mts";
import { confirmDiscard, useModalFocus } from "./modal-focus.ts";

const METRIC_LABELS: Record<string, string> = {
  volume: "體積 %",
  hpct: "高度 %",
  area: "面積 %",
  offx: "X 偏移 µm",
  offy: "Y 偏移 µm",
};

const getFetch = () => (typeof fetch === "function" ? fetch.bind(globalThis) : null);

export function UploadModal(props: { onClose: () => void; onUploaded: (rec: CloudRecord) => void }) {
  /** 選過檔或改過欄位；Esc 前先詢問，上傳中不關 */
  const touched = useRef(false);
  const modalRef = useModalFocus(props.onClose, () => { if (!busy) confirmDiscard(touched.current, props.onClose); });
  const catalog = usePartCatalog();
  const [file, setFile] = useState<File | null>(null);
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState<"TOP" | "BOT">("TOP");
  const [lot, setLot] = useState("");
  const [workOrder, setWorkOrder] = useState("");
  const [measuredDate, setMeasuredDate] = useState(() => taipeiToday());
  const [stencil, setStencil] = useState("120");
  const [places, setPlaces] = useState<CloudRecord[]>([]);
  /** 座標清單讀取失敗（與「查無座標檔」區分，不得誤報找不到） */
  const [placesErr, setPlacesErr] = useState(false);
  /** 座標清單讀取中：還不知道有沒有，不得先說找不到 */
  const [placesLoading, setPlacesLoading] = useState(false);
  const [placeId, setPlaceId] = useState("");
  const [missingRefs, setMissingRefs] = useState<string[] | null>(null);
  const [confirmUnmatched, setConfirmUnmatched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    // 條件一變就清掉舊清單、舊選擇與上次的讀取錯誤：讀取完成前不得用舊料號的座標檔送出
    setPlaces([]);
    setPlaceId("");
    setPlacesErr(false);
    setErr((old) => (old.startsWith("座標檔清單讀取失敗") ? "" : old));
    const f = getFetch();
    const go = Boolean(f && part.trim());
    setPlacesLoading(go);
    if (!f || !go) return;
    let live = true;
    listPlaces(f, part, side, rev)
      .then((list) => {
        if (!live) return;
        setPlaces(list);
        const def = list.find((p) => p.isDefault) || list[0];
        setPlaceId(def ? def.id : "");
      })
      .catch((e) => {
        if (!live) return;
        setPlaces([]);
        setPlaceId("");
        setPlacesErr(true);
        setErr(`座標檔清單讀取失敗：${errText(e)}；請確認連線後改動料號重查`);
      })
      .finally(() => { if (live) setPlacesLoading(false); });
    return () => {
      live = false;
    };
  }, [part, side, rev]);

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    setFile(f || null);
    setMissingRefs(null);
    setConfirmUnmatched(false);
    setErr("");
    if (f && /bot/i.test(f.name)) setSide("BOT");
    else if (f && /top/i.test(f.name)) setSide("TOP");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const f = getFetch();
    if (!f) { setErr("此瀏覽器無法連線"); return; }
    if (!file) { setErr("請先選擇 SPI 量測檔"); return; }
    setBusy(true);
    setErr("");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const metaIn: Record<string, unknown> = {
        kind: "spi",
        name: file.name,
        part: part.trim(),
        rev: rev.trim(),
        side,
        lot: lot.trim(),
        workOrder: workOrder.trim(),
        measuredDate: measuredDate.trim(),
        stencil: Number(stencil) || 120,
        placeId: placeId.trim(),
        unmatchedRefs: missingRefs || [],
        unmatchedConfirmed: Boolean(missingRefs && confirmUnmatched),
      };
      const chk = checkMeta(metaIn, { controlled: true });
      if (chk.error) throw new Error(chk.error);
      const rec = await uploadRecord(f, bytes, chk.meta!);
      refreshPartCatalog();
      props.onUploaded(rec);
    } catch (ex) {
      const e2 = ex as Error & { code?: string; missing?: string[] };
      if (e2.code === "unmatched_confirmation" && Array.isArray(e2.missing) && e2.missing.length) {
        setMissingRefs(e2.missing);
        setErr(`有 ${e2.missing.length} 個位號在座標檔中找不到，請確認後再上傳`);
      } else {
        setErr(e2.message || String(ex));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={modalRef} className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-upload-modal">
      <div className="modal">
        <div className="modal-head">
          <h2 id="h-upload-modal">上傳量測紀錄至雲端</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <form onSubmit={submit} onChange={() => { touched.current = true; }} className="modal-body">
          <label className="field">
            <span>量測檔案（CSV / XLSX）＊</span>
            <input type="file" accept=".csv,.txt,.tsv,.xlsx" onChange={onFile} />
          </label>
          <div className="form">
            <label className="field"><span>產品料號＊</span><input value={part} onChange={(e) => setPart(e.target.value)} required list="upload-parts" autoComplete="off" /></label>
            <label className="field"><span>版次＊</span><input value={rev} onChange={(e) => setRev(e.target.value)} required list="upload-revs" autoComplete="off" /></label>
            <label className="field">
              <span>面別＊</span>
              <select value={side} onChange={(e) => setSide(e.target.value as "TOP" | "BOT")}>
                <option value="TOP">TOP</option>
                <option value="BOT">BOT</option>
              </select>
            </label>
            <label className="field"><span>鋼板厚度（µm）＊</span><input type="number" min="30" max="300" value={stencil} onChange={(e) => setStencil(e.target.value)} required /></label>
            <label className="field"><span>批號</span><input value={lot} onChange={(e) => setLot(e.target.value)} /></label>
            <label className="field"><span>製令工單</span><input value={workOrder} onChange={(e) => setWorkOrder(e.target.value)} /></label>
            <label className="field"><span>量測日期</span><input type="date" value={measuredDate} onChange={(e) => setMeasuredDate(e.target.value)} /></label>
            <label className="field">
              <span>受控座標檔＊</span>
              <select value={placeId} onChange={(e) => setPlaceId(e.target.value)} required>
                {places.length === 0 ? (
                  <option value="">{placesLoading ? "座標檔清單讀取中…" : placesErr ? "座標檔清單讀取失敗" : part.trim() ? "找不到有效座標檔" : "請先填寫產品料號"}</option>
                ) : (
                  places.map((p) => (
                    <option key={p.id} value={p.id}>{`${p.part} ${p.rev} ${p.side}${p.isDefault ? "（預設）" : ""}`}</option>
                  ))
                )}
              </select>
            </label>
          </div>
          <PartPick idPrefix="upload" part={part} rev={rev} setPart={setPart} setRev={setRev} catalog={catalog} />
          {places.length === 0 && part.trim() && !placesErr && !placesLoading && (
            <p className="mute small">
              尚未登錄此料號的有效受控座標檔？請由管理者在頁首「記錄庫 → 座標檔」登錄座標檔。
            </p>
          )}
          {missingRefs && (
            <div className="warnbox">
              <p className="small">以下位號在座標檔中找不到：{missingRefs.slice(0, 20).join("、")}{missingRefs.length > 20 ? ` 等共 ${missingRefs.length} 個` : ""}</p>
              <label className="small">
                <input type="checkbox" checked={confirmUnmatched} onChange={(e) => setConfirmUnmatched(e.target.checked)} /> 我已確認以上無座標位號，繼續上傳
              </label>
            </div>
          )}
          {err && <p className="err">{err}</p>}
          <div className="charts modal-foot">
            <button type="submit" className="btn primary" disabled={busy || (Boolean(missingRefs) && !confirmUnmatched)}>
              {busy ? "上傳中…" : "上傳並驗證"}
            </button>
            <button type="button" className="btn" onClick={props.onClose}>取消</button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SpecRow { lsl: string; tgt: string; usl: string }
const cellTxt = (v: number | null | undefined) => (v == null ? "" : String(v));
const rowOf = (w: PartSpecWin | null | undefined): SpecRow => ({ lsl: cellTxt(w && w.lsl), tgt: cellTxt(w && w.tgt), usl: cellTxt(w && w.usl) });
const numOrNull = (s: string) => (s.trim() === "" ? null : parseNumInput(s) ?? NaN);
const winOf = (r: SpecRow) => ({ lsl: numOrNull(r.lsl), tgt: numOrNull(r.tgt), usl: numOrNull(r.usl) });
type GroupRows = Record<string, Record<string, SpecRow>>;
const initRows = (): Record<string, SpecRow> => {
  const out: Record<string, SpecRow> = {};
  for (const k of PART_SPEC_METRICS) {
    const d = DEF_SPECS[k] || { lsl: null, tgt: null, usl: null };
    out[k] = {
      lsl: d.lsl == null ? "" : String(d.lsl),
      tgt: d.tgt == null ? "" : String(d.tgt),
      usl: d.usl == null ? "" : String(d.usl),
    };
  }
  return out;
};

/**
 * 料號規格：以目前預設版本為底稿（全板、鋼板參考厚度與元件群組覆寫都帶入），存成新版本並設為預設。
 * 元件群組覆寫與現行版相同：群組名稱須與量測資料的群組完全相同才會套用。
 */
export function SpecModal(props: { initialPart: string; groupNames?: string[]; onClose: () => void; onSaved: (part: string) => void }) {
  const modalRef = useModalFocus(props.onClose, () => { if (!busy) confirmDiscard(dirtyRef.current, props.onClose); });
  const [part, setPart] = useState(props.initialPart);
  const [specs, setSpecs] = useState<CloudRecord[]>([]);
  /** 只有管理者能把版本設為預設（健檢 M1）；一般使用者新增版本後由管理者設預設 */
  const [isAdmin, setIsAdmin] = useState(false);
  const [rows, setRows] = useState<Record<string, SpecRow>>(initRows);
  const [stencilRef, setStencilRef] = useState("120");
  const [note, setNote] = useState("");
  const [groups, setGroups] = useState<GroupRows>({});
  const [base, setBase] = useState<CloudRecord | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const [newMetric, setNewMetric] = useState<string>(PART_SPEC_METRICS[0]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  // 清單外高 #9：refresh 競態 guard——只有最新一次、且料號未變的回應能寫入草稿
  const refreshSeq = useRef(0);
  const partRef = useRef(part);
  partRef.current = part;
  const dirtyRef = useRef(false);

  /** 以預設版本為底稿；沒有預設版時用內建起始值 */
  async function loadBase(f: NonNullable<ReturnType<typeof getFetch>>, def: CloudRecord | undefined, seq: number) {
    if (!def) {
      if (seq !== refreshSeq.current) return;
      setBase(null);
      setRows(initRows());
      setGroups({});
      setStencilRef("120");
      return;
    }
    const sc = partSpecBodyCheck(await fetchBytes(f, def, `規格 v${def.ver} `), { part: def.part });
    if (sc.error || !sc.spec) throw new Error(sc.error || "規格檔格式不正確");
    if (seq !== refreshSeq.current) return; // 已被更新的 refresh 取代
    const sp = sc.spec;
    const r: Record<string, SpecRow> = {};
    for (const k of PART_SPEC_METRICS) r[k] = rowOf(sp.specs[k]);
    const g: GroupRows = {};
    for (const [name, ov] of Object.entries(sp.groups || {})) {
      g[name] = {};
      for (const [k, w] of Object.entries(ov)) g[name][k] = rowOf(w);
    }
    setRows(r);
    setGroups(g);
    setStencilRef(sp.stencilRef == null ? "120" : String(sp.stencilRef));
    setBase(def);
  }

  async function refresh(p: string, keepDraft = false) {
    const f = getFetch();
    const seq = ++refreshSeq.current;
    if (!f || !p.trim()) { setSpecs([]); return; }
    try {
      const { specs: list, isAdmin: admin } = await listSpecsInfo(f, p.trim());
      if (seq !== refreshSeq.current || partRef.current.trim() !== p.trim()) return; // 慢回應不覆寫新料號
      setSpecs(list);
      setIsAdmin(admin);
      // 使用者已開始編輯草稿時不覆寫（keepDraft 或 dirty）
      if (!keepDraft && !dirtyRef.current) await loadBase(f, list.find((x) => x.isDefault), seq);
    } catch (ex) {
      if (seq === refreshSeq.current) setErr(errText(ex));
    }
  }

  function addOverride() {
    const g = newGroup.trim();
    if (!g) { setErr("請填元件群組名稱"); return; }
    if (groups[g] && groups[g][newMetric]) { setErr("這個元件群組已有此項目的覆寫"); return; }
    setErr("");
    dirtyRef.current = true;
    setGroups({ ...groups, [g]: { ...(groups[g] || {}), [newMetric]: { ...rows[newMetric] } } });
  }
  function editOverride(g: string, k: string, q: keyof SpecRow, v: string) {
    setGroups({ ...groups, [g]: { ...groups[g], [k]: { ...groups[g][k], [q]: v } } });
  }
  function removeOverride(g: string, k: string) {
    dirtyRef.current = true;
    const ov = { ...groups[g] };
    delete ov[k];
    const next = { ...groups };
    if (Object.keys(ov).length) next[g] = ov;
    else delete next[g];
    setGroups(next);
  }

  useEffect(() => {
    dirtyRef.current = false;
    const t = setTimeout(() => refresh(part), 250); // debounce：打字中不連續查詢
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part]);

  async function makeDefault(id: string) {
    const f = getFetch();
    if (!f) return;
    setBusy(true);
    setErr("");
    try {
      await setDefaultSpec(f, id);
      dirtyRef.current = false; // 明確設預設：表單改用該版本底稿
      await refresh(part);
      setMsg("已設為預設規格，表單已改用這個版本為底稿");
      props.onSaved(part.trim());
    } catch (ex) {
      setErr(errText(ex));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const f = getFetch();
    if (!f) { setErr("此瀏覽器無法連線"); return; }
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const specsObj: Record<string, PartSpecWin> = {};
      for (const k of PART_SPEC_METRICS) specsObj[k] = winOf(rows[k]);
      const groupsObj: Record<string, Record<string, PartSpecWin>> = {};
      for (const [g, ov] of Object.entries(groups)) {
        groupsObj[g] = {};
        for (const [k, r] of Object.entries(ov)) groupsObj[g][k] = winOf(r);
      }
      const chk = partSpecCheck({
        schema: PART_SPEC_SCHEMA,
        part: part.trim(),
        stencilRef: Number(stencilRef) || 120,
        specs: specsObj,
        groups: groupsObj,
        note: note.trim(),
      });
      if (chk.error) throw new Error(chk.error);
      const bytes = new TextEncoder().encode(partSpecCanon(chk.spec));
      dirtyRef.current = false; // 已取得要存的內容；存檔期間再改的會重新標記
      const rec = await uploadRecord(f, bytes, {
        kind: "spec",
        name: `${part.trim()}-spec.json`,
        part: part.trim(),
        note: String(chk.spec!.note || ""),
        basedOn: base && base.part === part.trim() ? base.id : "",
      });
      if (isAdmin) await setDefaultSpec(f, rec.id);
      await refresh(part, true);
      setBase({ ...rec, isDefault: isAdmin });
      setMsg(isAdmin ? `已建立規格 v${rec.ver} 並設為預設` : `已建立規格 v${rec.ver}；預設版本由管理者指定`);
      props.onSaved(part.trim());
    } catch (ex) {
      dirtyRef.current = true;
      setErr(errText(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={modalRef} className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-spec-modal">
      <div className="modal">
        <div className="modal-head">
          <h2 id="h-spec-modal">料號規格設定</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>產品料號＊</span>
            <input value={part} onChange={(e) => setPart(e.target.value)} />
          </label>
          {specs.length > 0 && (
            <div className="spec-vers">
              <b>既有版本</b>
              <ul className="recs">
                {specs.map((s) => (
                  <li key={s.id}>
                    <div className="rec-main">
                      <b>v{s.ver}</b> {s.isDefault && <span className="pill ok">預設</span>}
                      <span className="mute small"> · {s.user}</span>
                    </div>
                    {!s.isDefault && isAdmin && (
                      <button type="button" className="btn" disabled={busy} onClick={() => makeDefault(s.id)}>設為預設</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form onSubmit={submit} className="spec-form">
            <b>{isAdmin ? "新增料號規格版本（建立後自動設為預設）" : "新增料號規格版本（預設版本由管理者指定）"}</b>
            <div className="form">
              <label className="field"><span>參考鋼板厚度（µm）</span><input type="number" min="30" max="300" value={stencilRef} onChange={(e) => { dirtyRef.current = true; setStencilRef(e.target.value); }} /></label>
              <label className="field"><span>版本備註</span><input value={note} onChange={(e) => { dirtyRef.current = true; setNote(e.target.value); }} /></label>
            </div>
            <div className="spec-grid">
              <span className="mute small">項目</span><span className="mute small">LSL</span><span className="mute small">目標</span><span className="mute small">USL</span>
              {PART_SPEC_METRICS.map((k) => (
                <div className="spec-row" key={k}>
                  <span>{METRIC_LABELS[k] || k}</span>
                  <input aria-label={`${METRIC_LABELS[k]} LSL`} value={rows[k].lsl} onChange={(e) => { dirtyRef.current = true; setRows({ ...rows, [k]: { ...rows[k], lsl: e.target.value } }); }} />
                  <input aria-label={`${METRIC_LABELS[k]} 目標`} value={rows[k].tgt} onChange={(e) => { dirtyRef.current = true; setRows({ ...rows, [k]: { ...rows[k], tgt: e.target.value } }); }} />
                  <input aria-label={`${METRIC_LABELS[k]} USL`} value={rows[k].usl} onChange={(e) => { dirtyRef.current = true; setRows({ ...rows, [k]: { ...rows[k], usl: e.target.value } }); }} />
                </div>
              ))}
            </div>
            <fieldset className="spec-groups" data-testid="spec-groups">
              <legend>元件群組覆寫</legend>
              <p className="mute small">個別元件群組要用不同規格時加在這裡；群組名稱須與量測資料的群組完全相同才會套用。</p>
              {Object.keys(groups).length === 0 && <p className="mute small">目前沒有群組覆寫，全部焊墊用全板規格。</p>}
              {Object.entries(groups).map(([g, ov]) =>
                Object.entries(ov).map(([k, r]) => (
                  <div className="spec-row" key={g + "|" + k}>
                    <span>{g} · {METRIC_LABELS[k] || k}</span>
                    <input aria-label={`${g} ${METRIC_LABELS[k]} LSL`} value={r.lsl} onChange={(e) => { dirtyRef.current = true; editOverride(g, k, "lsl", e.target.value); }} />
                    <input aria-label={`${g} ${METRIC_LABELS[k]} 目標`} value={r.tgt} onChange={(e) => { dirtyRef.current = true; editOverride(g, k, "tgt", e.target.value); }} />
                    <input aria-label={`${g} ${METRIC_LABELS[k]} USL`} value={r.usl} onChange={(e) => { dirtyRef.current = true; editOverride(g, k, "usl", e.target.value); }} />
                    <button type="button" className="btn ghost" onClick={() => removeOverride(g, k)} aria-label={`移除 ${g} ${METRIC_LABELS[k]} 覆寫`}>移除</button>
                  </div>
                )),
              )}
              <div className="charts">
                <input list="spec-group-names" aria-label="覆寫的元件群組" placeholder="元件群組" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
                <datalist id="spec-group-names">
                  {(props.groupNames || []).map((g) => <option key={g} value={g} />)}
                </datalist>
                <select aria-label="覆寫的量測項目" value={newMetric} onChange={(e) => setNewMetric(e.target.value)}>
                  {PART_SPEC_METRICS.map((k) => <option key={k} value={k}>{METRIC_LABELS[k] || k}</option>)}
                </select>
                <button type="button" className="btn" onClick={addOverride}>加入覆寫</button>
              </div>
            </fieldset>
            {base && <p className="mute small">以 v{base.ver} 為底稿，存檔後成為新版本。</p>}
            {err && <p className="err">{err}</p>}
            {msg && <p className="note">{msg}</p>}
            <div className="charts modal-foot">
              <button type="submit" className="btn primary" disabled={busy || !part.trim()}>{busy ? "儲存中…" : isAdmin ? "儲存並設為預設" : "儲存新版本"}</button>
              <button type="button" className="btn" onClick={props.onClose}>關閉</button>
            </div>
          </form>
          <p className="mute small">稽核紀錄在頁首「記錄庫」，帳號權限在頁首「設定」。</p>
        </div>
      </div>
    </div>
  );
}
