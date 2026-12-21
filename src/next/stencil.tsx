/* 展示層：鋼板設定抽屜（本回合鋼板厚度、刮刀方向、各元件群組開孔、幾何焊墊清單）。
   數值與判讀都來自現行版同一份計算（engine.stencilView → domain/stencil-view.mjs 的 apertureRows），這裡只負責顯示與輸入。 */
import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import type { Run } from "./engine.mjs";
import { stencilView, withAperture, withGeometry, withoutGeometry, withSqDir, withStencil } from "./engine.mjs";

const fmt = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d) : "—");
const LV: Record<string, [string, string]> = { na: ["待確認", "mute"], ok: ["正常", "ok"], warn: ["注意", "warn"], ng: ["風險", "ng"] };

export function StencilModal(props: { run: Run; onChange: (r: Run) => void; onClose: () => void }) {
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

  function submitThk(e: FormEvent) {
    e.preventDefault();
    if (!thkOk) return;
    try {
      apply(withStencil(props.run, n), `鋼板厚度改為 ${n} µm${v.hPct ? "；高度 % 匯入的量測值已依新厚度換算 µm" : ""}`);
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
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
      setErr(x instanceof Error ? x.message : String(x));
    }
  }

  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-labelledby="h-stencil-modal">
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

          <h3>鋼板開孔</h3>
          {v.csvAperture && <p className="note">資料內含逐焊墊開孔尺寸，已優先採用。</p>}
          <div className="scroll">
            <table data-testid="aperture-table">
              <thead>
                <tr>
                  <th>元件群組</th>
                  <th className="num">焊墊尺寸 mm</th>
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
                  const set = (field: string, value: string) => apply(withAperture(props.run, R.g, field, value), `${R.g} 開孔設定已更新`);
                  const lv = LV[R.st] || LV.na;
                  return (
                    <tr key={R.g}>
                      <th scope="row">{R.g}</th>
                      <td className="num mono">{R.pad ? (R.pad.shape === "round" ? "Ø" + fmt(R.pad.w, 2) : fmt(R.pad.w, 2) + " × " + fmt(R.pad.d, 2)) : "未提供"}</td>
                      <td>
                        <select value={String(R.cfg.shape || "pad")} onChange={(e) => set("shape", e.target.value)} aria-label={R.g + " 開孔形狀"}>
                          <option value="pad">同焊墊</option>
                          <option value="rect">矩形</option>
                          <option value="round">圓形</option>
                        </select>
                      </td>
                      <td>
                        <NumCell value={R.cfg.red} min={-30} max={60} step={1} label={R.g + " 線性縮減 %"} onCommit={(s) => set("red", s)} />
                      </td>
                      <td>
                        <NumCell value={R.cfg.L} min={0.05} step={0.01} label={R.g + " 開孔長"} onCommit={(s) => set("L", s)} /> ×{" "}
                        <NumCell value={R.cfg.W} min={0.05} step={0.01} label={R.g + " 開孔寬"} onCommit={(s) => set("W", s)} />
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

/** 數字欄：離開欄位或按 Enter 才送出（與現行版 onchange 相同時機），空白代表清除 */
function NumCell(props: { value: unknown; min: number; max?: number; step: number; label: string; onCommit: (s: string) => void }) {
  const init = props.value == null ? "" : String(props.value);
  const [s, setS] = useState(init);
  return (
    <input
      type="number"
      className="num-in"
      min={props.min}
      max={props.max}
      step={props.step}
      value={s}
      aria-label={props.label}
      onChange={(e) => setS(e.target.value)}
      onBlur={() => s !== init && props.onCommit(s)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && s !== init) props.onCommit(s);
      }}
    />
  );
}
