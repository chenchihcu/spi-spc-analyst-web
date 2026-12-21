/* 展示層：雲端上傳與料號規格管理抽屜（複用 /api/records 與 lib/records-core、lib/part-spec-core 驗證） */
import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { DEF_SPECS, PART_SPEC_METRICS, PART_SPEC_SCHEMA, checkMeta, partSpecCanon, partSpecCheck } from "./engine.mjs";
import { listPlaces, listSpecs, setDefaultSpec, uploadRecord } from "./cloud.mts";
import type { CloudRecord } from "./cloud.mts";

const METRIC_LABELS: Record<string, string> = {
  volume: "體積 %",
  hpct: "高度 %",
  area: "面積 %",
  offx: "X 偏移 µm",
  offy: "Y 偏移 µm",
};

const getFetch = () => (typeof fetch === "function" ? fetch.bind(globalThis) : null);

export function UploadModal(props: { onClose: () => void; onUploaded: (rec: CloudRecord) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [part, setPart] = useState("");
  const [rev, setRev] = useState("");
  const [side, setSide] = useState<"TOP" | "BOT">("TOP");
  const [lot, setLot] = useState("");
  const [workOrder, setWorkOrder] = useState("");
  const [measuredDate, setMeasuredDate] = useState(new Date().toISOString().slice(0, 10));
  const [stencil, setStencil] = useState("120");
  const [places, setPlaces] = useState<CloudRecord[]>([]);
  const [placeId, setPlaceId] = useState("");
  const [missingRefs, setMissingRefs] = useState<string[] | null>(null);
  const [confirmUnmatched, setConfirmUnmatched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const f = getFetch();
    if (!f || !part.trim()) {
      setPlaces([]);
      setPlaceId("");
      return;
    }
    let live = true;
    listPlaces(f, part, side, rev)
      .then((list) => {
        if (!live) return;
        setPlaces(list);
        const def = list.find((p) => p.isDefault) || list[0];
        setPlaceId(def ? def.id : "");
      })
      .catch(() => live && setPlaces([]));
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
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-upload-modal">
      <div className="modal">
        <div className="modal-head">
          <h2 id="h-upload-modal">上傳量測紀錄至雲端</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <form onSubmit={submit} className="modal-body">
          <label className="field">
            <span>量測檔案（CSV / XLSX）＊</span>
            <input type="file" accept=".csv,.txt,.tsv,.xlsx" onChange={onFile} />
          </label>
          <div className="form">
            <label className="field"><span>產品料號＊</span><input value={part} onChange={(e) => setPart(e.target.value)} required /></label>
            <label className="field"><span>版次＊</span><input value={rev} onChange={(e) => setRev(e.target.value)} required /></label>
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
                  <option value="">{part.trim() ? "找不到有效座標檔" : "請先填寫產品料號"}</option>
                ) : (
                  places.map((p) => (
                    <option key={p.id} value={p.id}>{`${p.part} ${p.rev} ${p.side}${p.isDefault ? "（預設）" : ""}`}</option>
                  ))
                )}
              </select>
            </label>
          </div>
          {places.length === 0 && part.trim() && (
            <p className="mute small">
              尚未登錄此料號的有效受控座標檔？請由管理者在 <a href="/classic" target="_blank" rel="noopener">舊版畫面「記錄庫」</a> 登錄座標檔。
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
          <div className="charts">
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

export function SpecModal(props: { initialPart: string; onClose: () => void; onSaved: (part: string) => void }) {
  const [part, setPart] = useState(props.initialPart);
  const [specs, setSpecs] = useState<CloudRecord[]>([]);
  const [rows, setRows] = useState<Record<string, SpecRow>>(initRows);
  const [stencilRef, setStencilRef] = useState("120");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  async function refresh(p: string) {
    const f = getFetch();
    if (!f || !p.trim()) { setSpecs([]); return; }
    try {
      setSpecs(await listSpecs(f, p.trim()));
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    }
  }

  useEffect(() => {
    refresh(part);
  }, [part]);

  async function makeDefault(id: string) {
    const f = getFetch();
    if (!f) return;
    setBusy(true);
    setErr("");
    try {
      await setDefaultSpec(f, id);
      await refresh(part);
      setMsg("已設為預設規格");
      props.onSaved(part.trim());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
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
      const specsObj: Record<string, { lsl: number | null; tgt: number | null; usl: number | null }> = {};
      const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
      for (const k of PART_SPEC_METRICS) {
        const r = rows[k];
        specsObj[k] = { lsl: numOrNull(r.lsl), tgt: numOrNull(r.tgt), usl: numOrNull(r.usl) };
      }
      const chk = partSpecCheck({
        schema: PART_SPEC_SCHEMA,
        part: part.trim(),
        stencilRef: Number(stencilRef) || 120,
        specs: specsObj,
        groups: {},
        note: note.trim(),
      });
      if (chk.error) throw new Error(chk.error);
      const bytes = new TextEncoder().encode(partSpecCanon(chk.spec));
      const rec = await uploadRecord(f, bytes, {
        kind: "spec",
        name: `${part.trim()}-spec.json`,
        part: part.trim(),
        note: String(chk.spec!.note || ""),
      });
      await setDefaultSpec(f, rec.id);
      await refresh(part);
      setMsg(`已建立規格 v${rec.ver} 並設為預設`);
      props.onSaved(part.trim());
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : String(ex));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-spec-modal">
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
                    {!s.isDefault && (
                      <button type="button" className="btn" disabled={busy} onClick={() => makeDefault(s.id)}>設為預設</button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <form onSubmit={submit} className="spec-form">
            <b>新增料號規格版本（建立後自動設為預設）</b>
            <div className="form">
              <label className="field"><span>參考鋼板厚度（µm）</span><input type="number" min="30" max="300" value={stencilRef} onChange={(e) => setStencilRef(e.target.value)} /></label>
              <label className="field"><span>版本備註</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
            </div>
            <div className="spec-grid">
              <span className="mute small">項目</span><span className="mute small">LSL</span><span className="mute small">目標</span><span className="mute small">USL</span>
              {PART_SPEC_METRICS.map((k) => (
                <div className="spec-row" key={k}>
                  <span>{METRIC_LABELS[k] || k}</span>
                  <input aria-label={`${METRIC_LABELS[k]} LSL`} value={rows[k].lsl} onChange={(e) => setRows({ ...rows, [k]: { ...rows[k], lsl: e.target.value } })} />
                  <input aria-label={`${METRIC_LABELS[k]} 目標`} value={rows[k].tgt} onChange={(e) => setRows({ ...rows, [k]: { ...rows[k], tgt: e.target.value } })} />
                  <input aria-label={`${METRIC_LABELS[k]} USL`} value={rows[k].usl} onChange={(e) => setRows({ ...rows, [k]: { ...rows[k], usl: e.target.value } })} />
                </div>
              ))}
            </div>
            {err && <p className="err">{err}</p>}
            {msg && <p className="note">{msg}</p>}
            <div className="charts">
              <button type="submit" className="btn primary" disabled={busy || !part.trim()}>{busy ? "儲存中…" : "儲存並設為預設"}</button>
              <button type="button" className="btn" onClick={props.onClose}>關閉</button>
            </div>
          </form>
          <p className="mute small">
            群組覆寫、稽核紀錄與管理者權限請至 <a href="/classic" target="_blank" rel="noopener">舊版畫面「記錄庫」</a>。
          </p>
        </div>
      </div>
    </div>
  );
}
