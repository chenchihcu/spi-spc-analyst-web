/* 展示層：鋼板設定抽屜（本回合鋼板厚度、刮刀方向、各元件群組開孔、幾何焊墊清單）。
   數值與判讀都來自現行版同一份計算（engine.stencilView → domain/stencil-view.mjs 的 apertureRows），這裡只負責顯示與輸入。 */
import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Run } from "./engine.mjs";
import { stencilView, withAperture, withGeometry, withoutGeometry, withSqDir, withStencil, withStepOn, withZoneAdded, withZoneEdit, withZoneRemoved } from "./engine.mjs";
import { fmt, errText } from "../app/format.mts";
import { confirmDiscard, useModalFocus } from "./modal-focus.ts";
import { ZoneDraw } from "./zone-draw.tsx";
import { GerberCard } from "./gerber-card.tsx";

const LV: Record<string, [string, string]> = { na: ["待確認", "mute"], ok: ["正常", "ok"], warn: ["注意", "warn"], ng: ["風險", "ng"] };

export function StencilModal(props: { run: Run; board: { part: string; rev: string; side: string }; onChange: (r: Run) => void; onClose: () => void }) {
  const modalRef = useModalFocus(props.onClose, () => confirmDiscard(thk !== String(v.stencil), props.onClose));
  const v = stencilView(props.run);
  const [thk, setThk] = useState(String(v.stencil));
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const n = Number(thk);
  const thkOk = thk.trim() !== "" && Number.isFinite(n) && n >= 30 && n <= 300;

  function apply(next: Run, note: string) {
    setErr("");
    setMsg(note);
    props.onChange(next);
  }
  /** 套用一項輸入；驗證失敗（超出範圍）回傳錯誤文字，不顯示「已更新」假成功。成功回空字串 */
  function tryApply(fn: () => Run, note: string): string {
    try {
      apply(fn(), note);
      return "";
    } catch (x) {
      setMsg("");
      return errText(x);
    }
  }

  function submitThk(e: FormEvent) {
    e.preventDefault();
    if (!thkOk) return;
    try {
      apply(withStencil(props.run, n), `鋼板厚度改為 ${n} µm${v.hPct ? "；高度 % 匯入的量測值已依新厚度換算 µm" : ""}`);
    } catch (x) {
      setErr(errText(x));
    }
  }

  async function onGeom(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try {
      const text = new TextDecoder().decode(new Uint8Array(await f.arrayBuffer()));
      const next = withGeometry(props.run, text);
      apply(next, `已匯入 ${((next.cfg.geometryPads as unknown[]) || []).length} 個幾何焊墊`);
    } catch (x) {
      setErr(errText(x));
    }
  }

  return (
    <div ref={modalRef} className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-stencil-modal">
      <div className="modal wide">
        <div className="modal-head">
          <h2 id="h-stencil-modal">鋼板設定</h2>
          <button type="button" className="btn ghost" onClick={props.onClose} aria-label="關閉">關閉</button>
        </div>
        <div className="modal-body">
          <form className="form" onSubmit={submitThk} aria-label="鋼板厚度">
            <label className="field">
              <span>本回合鋼板厚度 µm（30–300）</span>
              <input type="number" min={30} max={300} step={1} value={thk} onChange={(e) => setThk(e.target.value)} data-testid="stencil-thk" />
            </label>
            <button type="submit" className="btn" disabled={!thkOk || n === v.stencil}>
              套用厚度
            </button>
          </form>
          <p className="mute small">鋼板厚度影響高度%厚、高度規格、面積比、寬厚比與體積預測；體積 % 由機台計算，不會改寫。修改只用在這次分析，不改寫雲端紀錄。</p>

          <label className="field">
            <span>刮刀行程方向</span>
            <select value={v.sqDir} onChange={(e) => apply(withSqDir(props.run, e.target.value), "刮刀行程方向已更新")} data-testid="stencil-sqdir">
              <option value="Y">沿 PCB Y 方向</option>
              <option value="X">沿 PCB X 方向</option>
            </select>
          </label>

          <GerberCard run={props.run} board={props.board} csvAperture={v.csvAperture} onApply={apply} />

          <h3>鋼板開孔</h3>
          {v.csvAperture && <p className="note">資料內含逐焊墊開孔尺寸，已優先採用。</p>}
          <div className="scroll">
            <table data-testid="aperture-table">
              <thead>
                <tr>
                  <th>元件群組</th>
                  <th className="num">代表焊墊尺寸 mm</th>
                  <th>開孔形狀</th>
                  <th>線性縮減 %</th>
                  <th>指定 L × W mm</th>
                  <th className="num">實際開孔 mm</th>
                  <th className="num">鋼板 µm</th>
                  <th className="num">面積比 AR</th>
                  <th className="num">寬厚比</th>
                  <th className="num">AR≥0.66 最大厚度</th>
                  <th>判讀</th>
                </tr>
              </thead>
              <tbody>
                {v.rows.map((R) => {
                  const num = (field: string, value: string) => tryApply(() => withAperture(props.run, R.g, field, value), `${R.g} 開孔設定已更新`);
                  const set = (field: string, value: string) => { const bad = num(field, value); if (bad) setErr(bad); };
                  const lv = LV[R.st] || LV.na;
                  return (
                    <tr key={R.g}>
                      <th scope="row">{R.g}</th>
                      <td className="num mono">
                        {R.pad ? (R.pad.shape === "round" ? "Ø" + fmt(R.pad.w, 2) : fmt(R.pad.w, 2) + " × " + fmt(R.pad.d, 2)) : "未提供"}
                        {R.pad && R.sizeKinds > 1 && (
                          <div className="mute small">
                            共 {R.sizeKinds} 種尺寸
                            <br />
                            寬 {fmt(R.wRange[0], 3)}–{fmt(R.wRange[1], 3)}、深 {fmt(R.dRange[0], 3)}–{fmt(R.dRange[1], 3)}
                          </div>
                        )}
                      </td>
                      <td>
                        <select value={String(R.cfg.shape || "pad")} onChange={(e) => set("shape", e.target.value)} aria-label={R.g + " 開孔形狀"}>
                          <option value="pad">同焊墊</option>
                          <option value="rect">矩形</option>
                          <option value="round">圓形</option>
                        </select>
                      </td>
                      <td>
                        <NumCell value={R.cfg.red} min={-30} max={60} step={1} label={R.g + " 線性縮減 %"} onCommit={(s) => num("red", s)} />
                      </td>
                      <td>
                        <NumCell value={R.cfg.L} min={0.05} step={0.01} label={R.g + " 開孔長"} onCommit={(s) => num("L", s)} /> ×{" "}
                        <NumCell value={R.cfg.W} min={0.05} step={0.01} label={R.g + " 開孔寬"} onCommit={(s) => num("W", s)} />
                      </td>
                      <td className="num mono">
                        {R.ap ? (R.ap.shape === "round" ? "Ø" + fmt(R.ap.L, 3) : fmt(R.ap.L, 3) + " × " + fmt(R.ap.W, 3)) : "—"}
                        <div className="mute small">{R.ap ? R.ap.src : "未提供尺寸"}</div>
                      </td>
                      <td className="num mono">{R.thk}</td>
                      <td className="num mono">
                        {fmt(R.arMin, 2)}
                        {R.arMax - R.arMin > 0.01 ? "–" + fmt(R.arMax, 2) : ""}
                      </td>
                      <td className="num mono">{fmt(R.asp, 2)}</td>
                      <td className="num mono">{fmt(R.tmax, 0)} µm</td>
                      <td>
                        <span className={"pill " + lv[1]}>{lv[0]}</span> <span className="mute small">{R.tip}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <h3>階梯鋼板</h3>
          <label className="row">
            <input type="checkbox" checked={v.step.on} onChange={(e) => apply(withStepOn(props.run, e.target.checked), e.target.checked ? "階梯鋼板已啟用" : "階梯鋼板已關閉，區域設定保留")} data-testid="step-on" /> 啟用階梯鋼板
          </label>
          {!v.step.on && v.step.zones.length > 0 && <p className="mute small">目前關閉，設定會保留，勾選後才套用到判定。</p>}
          <ZoneDraw run={props.run} onApply={apply} />
          <div className="scroll">
            <table data-testid="zone-table">
              <thead>
                <tr>
                  <th>名稱</th>
                  <th>範圍方式</th>
                  <th>位置</th>
                  <th>厚度 µm</th>
                  <th className="num">焊墊數</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {v.step.zones.map((z, i) => {
                  const num = (k: string, value: string) => tryApply(() => withZoneEdit(props.run, i, k, value), `${z.name} 已更新`);
                  const set = (k: string, value: string) => { const bad = num(k, value); if (bad) setErr(bad); };
                  return (
                    <tr key={z.id}>
                      <td>
                        <TextCell value={z.name} label={"區域 " + (i + 1) + " 名稱"} onCommit={(t) => set("name", t)} />
                      </td>
                      <td>
                        <select value={z.mode} onChange={(e) => set("mode", e.target.value)} aria-label={z.name + " 範圍方式"}>
                          <option value="group">元件群組</option>
                          <option value="rect">座標區域</option>
                        </select>
                      </td>
                      <td>
                        {z.mode === "group" ? (
                          <>
                            <select value={z.group} onChange={(e) => set("group", e.target.value)} aria-label={z.name + " 元件群組"}>
                              {!v.groups.includes(z.group) && <option value={z.group}>（資料中沒有：{z.group}）</option>}
                              {v.groups.map((g) => (
                                <option key={g} value={g}>{g}</option>
                              ))}
                            </select>
                            {!v.groups.includes(z.group) && <div className="err small">目前資料無此群組</div>}
                          </>
                        ) : (
                          (["x0", "y0", "x1", "y1"] as const).map((k) => (
                            <label key={k + z[k]} className="small">
                              <span className="mute">{k.toUpperCase()}</span>{" "}
                              <NumCell value={z[k]} step="any" label={z.name + " " + k.toUpperCase()} onCommit={(t) => num(k, t)} />{" "}
                            </label>
                          ))
                        )}
                      </td>
                      <td>
                        <NumCell key={"t" + z.t} value={z.t} min={30} max={300} step={1} label={z.name + " 厚度"} onCommit={(t) => num("t", t)} />
                      </td>
                      <td className="num">
                        {z.pads}
                        {z.pads === 0 && <span className="err small"> 未涵蓋焊墊</span>}
                      </td>
                      <td>
                        <button type="button" className="btn ghost" onClick={() => apply(withZoneRemoved(props.run, i), `${z.name} 已刪除`)} aria-label={"刪除 " + z.name}>
                          刪除
                        </button>
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td colSpan={3} className="mute">其餘焊墊（基礎厚度）</td>
                  <td>{v.stencil}</td>
                  <td className="num">{v.step.basePads}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="charts">
            <button type="button" className="btn" onClick={() => apply(withZoneAdded(props.run), "已新增區域")} data-testid="zone-add">
              新增區域
            </button>
          </div>
          <p className="mute small">座標區域的單位是 mm，與量測資料的 X／Y 相同；原點與量測資料相同（X＝0、Y＝0 處，不是板圖左上角），板圖上 X 向右增加、Y 向上增加，X0／Y0 與 X1／Y1 是區域兩角。階梯區域內的焊墊以區域厚度判讀高度與面積比。</p>

          <h3>幾何焊墊清單</h3>
          <p className="mute small" data-testid="geometry-status">
            {v.geometry
              ? v.geometry.reason || `幾何焊墊 ${v.geometry.total} 個 · 覆蓋 ${(v.geometry.rate * 100).toFixed(1)}%${v.geometry.pendingVerify ? " · 能力 KPI 標示待查" : ""}`
              : "尚未匯入幾何焊墊清單；覆蓋率未啟用。"}
          </p>
          <div className="charts">
            <label className="btn">
              匯入幾何焊墊清單 CSV
              <input type="file" accept=".csv,.txt,.tsv" className="sr" onChange={onGeom} aria-label="匯入幾何焊墊清單 CSV" />
            </label>
            {v.geometry && (
              <button type="button" className="btn ghost" onClick={() => apply(withoutGeometry(props.run), "已清除幾何焊墊清單")}>
                清除幾何清單
              </button>
            )}
          </div>
          <p className="mute small">幾何焊墊清單用於開孔覆蓋率；不寫入量測 X/Y。逐焊墊 CSV 開孔仍優先於幾何。</p>
          {v.geometry && v.geometry.uncovered && v.geometry.uncovered.length > 0 && (
            <details>
              <summary>未涵蓋焊墊 {v.geometry.uncovered.length} 個</summary>
              <p className="mono small">{v.geometry.uncovered.slice(0, 200).join("、")}{v.geometry.uncovered.length > 200 ? `…另有 ${v.geometry.uncovered.length - 200} 個` : ""}</p>
            </details>
          )}

          {err && <p className="err">{err}</p>}
          {msg && !err && (
            <p className="note" role="status" data-testid="stencil-msg">
              {msg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** 文字欄：離開欄位或按 Enter 才送出 */
function TextCell(props: { value: string; label: string; onCommit: (s: string) => void }) {
  const [s, setS] = useState(props.value);
  return (
    <input
      type="text"
      value={s}
      aria-label={props.label}
      onChange={(e) => setS(e.target.value)}
      onBlur={() => s !== props.value && props.onCommit(s)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && s !== props.value) props.onCommit(s);
      }}
    />
  );
}

/** 數字欄：離開欄位或按 Enter 才送出（與現行版 onchange 相同時機），空白代表清除。
    onCommit 回傳錯誤文字＝沒有套用：欄位還原成目前生效的值，錯誤留在欄位旁直到下次輸入，畫面不會顯示計算沒用到的數字 */
function NumCell(props: { value: unknown; min?: number; max?: number; step: number | "any"; label: string; onCommit: (s: string) => string }) {
  const init = props.value == null ? "" : String(props.value);
  const [s, setS] = useState(init);
  const [bad, setBad] = useState("");
  const commit = () => {
    if (s === init) return;
    const e = props.onCommit(s);
    if (!e) return;
    setS(init);
    setBad(`${e}；已還原為 ${init === "" ? "未填" : init}`);
  };
  return (
    <>
    <input
      type="number"
      className="num-in"
      min={props.min}
      max={props.max}
      step={props.step}
      value={s}
      aria-label={props.label}
      aria-invalid={bad ? true : undefined}
      onChange={(e) => { setS(e.target.value); setBad(""); }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
    />
    {bad && <span className="err small" role="alert"> {bad}</span>}
    </>
  );
}
