/* 展示層：鋼板設定裡的「板面圖檔（Gerber）」。
   由使用者按「套用」才生效：已登錄圖檔的舊紀錄，打開時數值不會自己改變。對應與開孔計算都在 domain/layout-apply.mjs。 */
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { DbRecord, LayoutItem, Run } from "./engine.mjs";
import { LAYOUT_LAYER_NAME, layoutItemsOf, layoutRecordsFor, layoutSummary, parseGerberFile, withGerber, withoutGerber } from "./engine.mjs";
import { errText } from "../app/format.mts";

interface Pick extends LayoutItem { error?: string }

export function GerberCard(props: { run: Run; board: { part: string; rev: string; side: string }; csvAperture: boolean; onApply: (next: Run, note: string) => void }) {
  const { part, rev, side } = props.board;
  const [recs, setRecs] = useState<DbRecord[] | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileSeq = useRef(0);
  const latest = useRef(props);
  latest.current = props;
  const L = props.run.layout ? layoutSummary(props.run.layout) : null;

  useEffect(() => {
    let live = true;
    setRecs(null);
    layoutRecordsFor(part, rev, side)
      .then((r) => live && setRecs(r))
      .catch((e) => { if (live) { setRecs([]); setErr("無法查詢已登錄的板面圖檔：" + errText(e)); } });
    return () => { live = false; };
  }, [part, rev, side]);

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const fs = Array.from(e.target.files || []);
    e.target.value = "";
    if (!fs.length) return;
    const seq = ++fileSeq.current;
    setErr("");
    const out: Pick[] = [];
    for (const f of fs) {
      const p = parseGerberFile(f.name, new Uint8Array(await f.arrayBuffer()));
      if (seq !== fileSeq.current) return; // 已有更新的檔案選擇，舊回應不覆寫
      out.push(p.error ? { name: f.name, layer: "", error: p.error } : { name: f.name, layer: p.layer || "", parsed: p.parsed, warnings: p.warnings || [] });
    }
    if (seq === fileSeq.current) setPicks(out);
  }

  async function run(get: () => LayoutItem[] | Promise<LayoutItem[]>, source: "lookup" | "file") {
    const startRun = props.run, startPicks = picks;
    setBusy(true);
    setErr("");
    try {
      const items = await get();
      if (latest.current.run !== startRun) { setErr("分析資料已變更，板面圖檔未套用，請重新套用"); return; }
      const next = withGerber(startRun, items, source);
      latest.current.onApply(next, "板面圖檔已套用到這次分析");
      setPicks((old) => (old === startPicks ? [] : old));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const usable = (list: { layer?: string }[]) => list.some((x) => x.layer === "paste" || x.layer === "copper");
  const names = (list: { layer?: string }[]) => list.map((r) => LAYOUT_LAYER_NAME[String(r.layer)]).join("、");
  const good = picks.filter((p) => !p.error);
  return (
    <section data-testid="gerber-card" aria-labelledby="h-gerber">
      <h3 id="h-gerber">板面圖檔（Gerber）</h3>
      {L ? (
        <>
          <p className="note" data-testid="gerber-status">已套用：{L.text}</p>
          <p className="small" data-testid="gerber-apertures">
            {L.paste
              ? `${L.apertures} 顆零件的面積比改用鋼板檔的實際開孔${props.csvAperture ? "（量測檔已有逐焊墊開孔尺寸的焊墊，仍以量測檔為準）" : ""}。`
              : "這次只有銅箔層，沒有鋼板開孔資料：焊墊位置會顯示，面積比不變。"}
            {L.onMap ? "「3 板與焊墊細節」的板面位置圖會畫出實際焊墊。" : "圖檔與座標檔的位置對不攏，板面位置圖維持原樣。"}
          </p>
          <p className="mute small">來源：{L.ids.map((x) => `${LAYOUT_LAYER_NAME[x.layer]} ${x.name}`).join("、")}</p>
          <Refs title="開孔尺寸不一，維持原本估算的零件" list={L.mixed} />
          <Refs title="對不上板面圖檔的零件" list={L.unresolved.map((u) => `${u.ref}（${u.reason}）`)} />
          <button type="button" className="btn ghost" onClick={() => { setErr(""); props.onApply(withoutGerber(props.run), "已移除板面圖檔，開孔回到原本的設定"); }} data-testid="gerber-off">
            移除板面圖檔
          </button>
        </>
      ) : (
        <>
          <p className="mute small">
            套用後，面積比改用鋼板檔（錫膏層）的實際開孔，板面位置圖畫出實際焊墊。沒有套用時數值不變；只用在這次分析，不改寫雲端紀錄。
          </p>
          {recs && recs.length > 0 && (
            <div className="row">
              <span className="small" data-testid="gerber-found">{part} {rev} {side} 已登錄：{names(recs)}</span>
              {usable(recs) ? (
                <button type="button" className="btn" disabled={busy} onClick={() => run(() => layoutItemsOf(recs), "lookup")} data-testid="gerber-apply">
                  {busy ? "套用中…" : "套用到這次分析"}
                </button>
              ) : (
                <span className="mute small">需要錫膏層或銅箔層才能套用</span>
              )}
            </div>
          )}
          <div className="charts">
            <label className="btn">
              選擇 Gerber 檔（可多選）
              <input type="file" multiple accept=".gtp,.gbp,.gtl,.gbl,.gko,.gm1,.gml,.gbr,.ger,.art,.pho,.txt" className="sr" onChange={onFiles} aria-label="選擇這次分析用的 Gerber 檔" />
            </label>
            {good.length > 0 && (
              <button type="button" className="btn" disabled={busy || !usable(good) || good.some((p) => !p.layer)} onClick={() => run(() => good, "file")} data-testid="gerber-apply-file">
                套用選取的檔案
              </button>
            )}
          </div>
          {picks.some((it) => it.warnings && it.warnings.length > 0) && (
            <ul className="small" data-testid="gerber-warnings">
              {picks.flatMap((it) => (it.warnings || []).map((w, j) => <li key={it.name + j}>{it.name}：{w}</li>))}
            </ul>
          )}
          {picks.map((it, i) => (
            <div key={i} className="row">
              <span className="mono small">{it.name}</span>
              {it.error ? (
                <span className="err small">{it.error}</span>
              ) : (
                <select value={it.layer} onChange={(e) => setPicks((old) => old.map((x, j) => (j === i ? { ...x, layer: e.target.value } : x)))} aria-label={it.name + " 圖層"}>
                  <option value="">選擇圖層</option>
                  {Object.entries(LAYOUT_LAYER_NAME).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              )}
            </div>
          ))}
        </>
      )}
      {err && <p className="err" role="alert" data-testid="gerber-err">{err}</p>}
    </section>
  );
}

function Refs(props: { title: string; list: string[] }) {
  if (!props.list.length) return null;
  return (
    <details>
      <summary>{props.title} {props.list.length} 顆</summary>
      <p className="mono small">{props.list.slice(0, 200).join("、")}{props.list.length > 200 ? `…另有 ${props.list.length - 200} 顆` : ""}</p>
    </details>
  );
}
