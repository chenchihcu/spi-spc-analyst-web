/* 展示層：手動欄位對應（本機量測檔）。左邊是系統要的欄位，右邊選檔案裡的哪一欄，旁邊列出那一欄的前幾個值。
   套用後用同一份檔案重新讀取，換算與自動辨識走同一條路。 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ColumnChoice, ColumnInfo, ColumnOpts } from "./engine.mjs";
import { columnsOf } from "./engine.mjs";
import { deleteProfile, profileMap, readProfiles, saveProfile } from "../app/column-profiles.mts";
import type { ColumnProfile } from "../app/column-profiles.mts";
import { errText } from "../app/format.mts";
import { confirmDiscard, useModalFocus } from "./modal-focus.ts";

const MEASURES = ["volume", "height", "area", "offx", "offy"];
/** 常用欄位先列；其餘收在「其他欄位」 */
const MAIN = ["board", "comp", "pad", "pin", "pkg", "x", "y", ...MEASURES];
const OPTS: { key: keyof ColumnOpts; label: string; need: string[]; items: [string, string][] }[] = [
  { key: "heightUnit", label: "高度單位", need: ["height"], items: [["unknown", "請選擇"], ["um", "µm"], ["mm", "mm"]] },
  { key: "offUnit", label: "偏移單位", need: ["offx", "offy"], items: [["um", "µm"], ["mm", "mm"], ["pct", "焊墊尺寸 %"]] },
  { key: "volBasis", label: "體積 % 的分母", need: ["volume"], items: [["aperture", "開孔體積（開孔面積 × 厚度）"], ["pad", "焊墊面積 × 厚度（換算為開孔基準）"]] },
  { key: "dateFormat", label: "日期格式", need: ["date", "time"], items: [["auto", "自動判斷"], ["YMD", "年／月／日"], ["DMY", "日／月／年"], ["MDY", "月／日／年"]] },
  { key: "groupFallback", label: "沒有封裝欄時的元件群組", need: ["comp"], items: [["comp", "以位號為群組"], ["prefix", "以位號字首為群組"]] },
  { key: "dupMode", label: "同一片板同一焊墊重複時", need: ["board"], items: [["last", "保留最後一筆"], ["keepAll", "全部保留"]] },
];
const store = () => (typeof localStorage === "undefined" ? null : localStorage);
const profilesNow = () => { try { const s = store(); return s ? readProfiles(s) : []; } catch { return []; } };

export function ColumnMapModal(props: { name: string; bytes: Uint8Array; current: ColumnChoice | null | undefined; why: string; onApply: (c: ColumnChoice | null) => Promise<string>; onClose: () => void }) {
  /** 改過對應；Esc 前先詢問，讀取中不關 */
  const touched = useRef(false);
  const modalRef = useModalFocus(props.onClose, () => { if (!busy) confirmDiscard(touched.current, props.onClose); });
  const { name: fileName, bytes, current } = props;
  const [info, setInfo] = useState<ColumnInfo | null>(null);
  const [map, setMap] = useState<Record<string, number>>({});
  const [opts, setOpts] = useState<ColumnOpts>({});
  const [saved, setSaved] = useState<ColumnProfile[]>(profilesNow);
  const [pname, setPname] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true;
    columnsOf(fileName, bytes)
      .then((c) => {
        if (!live) return;
        setInfo(c);
        setMap(current ? current.map : c.map);
        setOpts({ ...c.opts, ...(current ? current.opts : {}) });
      })
      .catch((e) => live && setErr(errText(e)));
    return () => { live = false; };
  }, [fileName, bytes, current]);

  // 同一欄對應到兩個系統欄位，幾乎都是選錯
  const dup = useMemo(() => {
    if (!info) return "";
    const seen = new Map<number, string>();
    for (const f of info.fields) {
      const i = map[f.key];
      if (i == null) continue;
      if (seen.has(i)) return `「${info.head[i]}」同時選給${seen.get(i)}和${f.label}，請改掉其中一個`;
      seen.set(i, f.label);
    }
    return "";
  }, [info, map]);
  const hasMeasure = MEASURES.some((k) => map[k] != null);
  const problem = !info ? "" : !hasMeasure ? "體積、高度、面積、X 或 Y 偏移至少要選一項" : dup || (map.height != null && opts.heightUnit === "unknown" ? "請選高度單位" : "");
  const usable = info ? saved.map((p) => ({ p, m: profileMap(p, info.head) })).filter((x) => x.m) : [];

  function put(key: string, v: string) {
    setMsg("");
    setMap((old) => {
      const { [key]: _drop, ...rest } = old;
      return v === "" ? rest : { ...rest, [key]: Number(v) };
    });
    // 換了高度或偏移欄，單位依新欄名重新判斷由使用者確認
    if (key === "height" && v !== "" && info) {
      const h = info.head[Number(v)];
      setOpts((o) => ({ ...o, heightUnit: /mm/i.test(h) ? "mm" : /um|µm|μm/i.test(h) ? "um" : "unknown" }));
    }
  }
  async function apply(c: ColumnChoice | null) {
    setBusy(true);
    setErr("");
    const e = await props.onApply(c);
    setBusy(false);
    if (e) setErr(e);
  }
  function save() {
    if (!info) return;
    const name = pname.trim();
    if (!name) return setErr("請先填名稱");
    const cols = Object.fromEntries(Object.entries(map).map(([k, i]) => [k, info.head[i]]));
    if (Object.entries(map).some(([, i]) => info.head.indexOf(info.head[i]) !== i || !info.head[i])) return setErr("選到的欄位沒有欄名或欄名重複，存下來下次會認錯，所以不能存");
    try {
      const s = store();
      if (!s) throw new Error("這個瀏覽器不能儲存");
      setSaved(saveProfile(s, { name, cols, opts: opts as Record<string, string> }));
      setErr("");
      setMsg(`已存成「${name}」，只存在這台裝置的瀏覽器`);
    } catch (e) {
      setErr("無法儲存：" + errText(e));
    }
  }

  const row = (f: { key: string; label: string }) => (
    <tr key={f.key}>
      <th scope="row">{f.label}</th>
      <td>
        <select value={map[f.key] == null ? "" : String(map[f.key])} onChange={(e) => put(f.key, e.target.value)} aria-label={f.label + " 對應欄位"} data-field={f.key}>
          <option value="">（沒有這一欄）</option>
          {info && info.head.map((h, i) => <option key={i} value={i}>{h || `第 ${i + 1} 欄（沒有欄名）`}</option>)}
        </select>
      </td>
      <td className="mono small">{info && map[f.key] != null ? (info.samples[map[f.key]] || []).join("、") || "（空白）" : ""}</td>
    </tr>
  );
  const table = (fields: { key: string; label: string }[], id: string) => (
    <div className="scroll">
      <table data-testid={id}>
        <thead><tr><th>系統欄位</th><th>檔案裡的欄位</th><th>前幾個值</th></tr></thead>
        <tbody>{fields.map(row)}</tbody>
      </table>
    </div>
  );

  return (
    <div ref={modalRef} className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-colmap">
      <div className="modal wide">
        <div className="modal-head">
          <h2 id="h-colmap">欄位對應</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <div className="modal-body" data-testid="column-map" onChange={() => { touched.current = true; }}>
          <p className="mute small">{props.name}</p>
          {props.why && <p className="note">{props.why}</p>}
          {info && info.wide ? (
            <p className="note" data-testid="column-wide">這是加工廠橫排格式（每片板各占幾欄），由系統直接轉換，不需要指定欄位。</p>
          ) : info ? (
            <>
              {usable.length > 0 && (
                <div className="row" data-testid="column-saved">
                  <span className="small">這份檔案可以用已存的對應：</span>
                  {usable.map(({ p, m }) => (
                    <span key={p.name} className="row">
                      <button type="button" className="btn sm" onClick={() => { touched.current = true; setMap(m || {}); setOpts({ ...info.opts, ...p.opts }); setMsg(`已帶入「${p.name}」，按「套用並重新讀取」才生效`); }}>{p.name}</button>
                      <button type="button" className="link small" onClick={() => { const s = store(); if (s) setSaved(deleteProfile(s, p.name)); }} aria-label={`刪除已存的對應 ${p.name}`}>刪除</button>
                    </span>
                  ))}
                </div>
              )}
              {table(info.fields.filter((f) => MAIN.includes(f.key)), "column-table")}
              <details>
                <summary>其他欄位（尺寸、開孔、印刷參數、外觀）</summary>
                {table(info.fields.filter((f) => !MAIN.includes(f.key)), "column-table-more")}
              </details>
              <div className="form">
                {OPTS.filter((o) => o.need.some((k) => map[k] != null) && !(o.key === "groupFallback" && map.pkg != null)).map((o) => (
                  <label key={o.key} className="field">
                    <span>{o.label}</span>
                    <select value={opts[o.key] || o.items[0][0]} onChange={(e) => { setMsg(""); setOpts((x) => ({ ...x, [o.key]: e.target.value })); }} data-opt={o.key}>
                      {o.items.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              {problem && <p className="err" data-testid="column-problem">{problem}</p>}
              <div className="charts">
                <button type="button" className="btn primary" disabled={busy || !!problem} onClick={() => apply({ map, opts })} data-testid="column-apply">{busy ? "讀取中…" : "套用並重新讀取"}</button>
                {props.current && <button type="button" className="btn ghost" disabled={busy} onClick={() => apply(null)}>改回系統自動辨識</button>}
              </div>
              <div className="form">
                <label className="field">
                  <span>存起來下次用（只存在這台裝置）</span>
                  <input value={pname} maxLength={40} onChange={(e) => setPname(e.target.value)} placeholder="例：3 號機匯出格式" aria-label="欄位對應名稱" />
                </label>
                <button type="button" className="btn" onClick={save} disabled={!!problem}>儲存這組對應</button>
              </div>
              <p className="mute small">只影響這次分析讀取的方式，不改原始檔。上傳到雲端的檔案仍要用系統認得的欄名，伺服器才會收。</p>
            </>
          ) : !err ? (
            <p className="mute">讀取欄位中…</p>
          ) : null}
          {err && <p className="err" role="alert" data-testid="column-err">{err}</p>}
          {msg && !err && <p className="note" role="status">{msg}</p>}
        </div>
      </div>
    </div>
  );
}
