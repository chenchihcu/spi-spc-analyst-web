/* 展示層：第 3 層「3D 錫膏模擬」。場景、側欄說明、本板不良表與剖面圖都由現行版 render/view3d.mjs 畫在下面這些固定 id 的元素裡
   （同一份程式，數字與畫面和現行版相同）；這裡只放操作列與「本板 vs 全體」表。 */
import { useEffect, useMemo, useRef, useState } from "react";
import { boardVsAll, dispose3d, rebuild3d, redrawProfile, show3d } from "./engine.mjs";
import type { Run, Scope, Sim3dOpts, Sim3dState } from "./engine.mjs";
import { METRICS } from "../domain/state.mjs";

const fmt = (v: number | null | undefined, d = 1) => (v != null && Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");

function Seg<K extends string>(props: { label: string; value: K; opts: readonly (readonly [K, string])[]; set: (v: K) => void; disabled?: boolean }) {
  return (
    <div className="seg3" role="group" aria-label={props.label}>
      <span className="mute small">{props.label}</span>
      {props.opts.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={props.value === k} disabled={props.disabled} onClick={() => props.set(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

type Look = Required<Omit<Sim3dOpts, "metric" | "board">>;
const LOOK0: Look = { colorMode: "status", sim3dMode: "real", comp3dMode: "off", exag: 20, ghost: true, bridgeWarn: true, csAxis: "X" };

export function Sim3dCard(props: { run: Run; scope: Scope; metric: string; board: string | null }) {
  const [on, setOn] = useState(false);
  const [board, setBoard] = useState<string | null>(props.board);
  useEffect(() => { if (props.board) setBoard(props.board); }, [props.board]);
  const [st, setSt] = useState<Sim3dState | null>(null);
  const [look, setLook] = useState<Look>(LOOK0);
  const [play, setPlay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  const ready = useRef(false);
  const opts = (b: string | null): Sim3dOpts => ({ metric: props.metric, board: b, ...look });

  // 開啟：載入 three.js 並畫第一次；之後設定或板改變就重建場景。
  // 第一次載入失敗時顯示原因與「重試」，不會一直停在「載入中」；載入期間設定改了或離開畫面，舊的結果丟掉（健檢 M13）
  useEffect(() => {
    if (!on) return;
    if (!ready.current) {
      let alive = true;
      setLoading(true);
      setErr("");
      show3d(props.run, props.scope, opts(board))
        .then((r) => {
          if (!alive) return;
          ready.current = true;
          setSt(r);
          setLoading(false);
          if (r.board !== board) setBoard(r.board);
        })
        .catch((e: unknown) => {
          if (!alive) return;
          setLoading(false);
          setErr(e instanceof Error ? e.message : String(e));
        });
      return () => {
        alive = false;
      };
    }
    try {
      const r = rebuild3d(props.run, props.scope, opts(board));
      setSt(r);
      setErr("");
      if (r.board !== board) setBoard(r.board);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [on, props.run, props.scope, props.metric, board, look, retry]);

  useEffect(() => () => dispose3d(), []);

  // 逐板播放：每 0.9 秒換下一片（與現行版相同）
  useEffect(() => {
    if (!play || !st || !st.boards.length) return;
    const t = setInterval(() => {
      const B = st.boards, i = (B.indexOf(board || "") + 1) % B.length;
      setBoard(B[i]);
    }, 900);
    return () => clearInterval(t);
  }, [play, st, board]);

  const cmp = useMemo(() => (on && st && st.board ? boardVsAll(props.run, props.scope, props.metric, st.board) : null), [on, st, props.run, props.scope, props.metric]);
  const set = <K extends keyof Look>(k: K, v: Look[K]) => setLook((o) => ({ ...o, [k]: v, ...(k === "colorMode" && v === "density" && o.sim3dMode === "real" ? { sim3dMode: "heatmap" } : {}) }));
  const dis = !st || !st.ok;

  return (
    <div className="card sim3d" data-testid="sim3d">
      <div className="card-head">
        <h2>3D 錫膏模擬</h2>
        <span className="mute small">依量測值重建，屬視覺化近似，非實際 3D 點雲</span>
      </div>
      {!on ? (
        <div className="charts">
          <button type="button" className="btn" onClick={() => setOn(true)} data-testid="sim3d-open">
            開啟 3D 模擬
          </button>
          <span className="mute small">第一次開啟要載入 3D 元件（約 600 KB）。</span>
        </div>
      ) : (
        <>
          <div className="charts sim3d-bar">
            <label>
              板
              <select value={board ?? ""} disabled={dis} onChange={(e) => setBoard(e.target.value)} aria-label="3D 模擬的板">
                {(st ? st.boards : []).map((b) => (
                  <option key={b}>{b}</option>
                ))}
              </select>
            </label>
            <button type="button" className="btn" disabled={!st || !st.ok || !st.worst} onClick={() => st && st.worst && setBoard(st.worst)}>
              跳到最差板
            </button>
            <button type="button" className="btn" aria-pressed={play} disabled={dis} onClick={() => setPlay(!play)}>
              {play ? "停止播放" : "逐板播放"}
            </button>
            <Seg label="外觀" value={look.sim3dMode} opts={[["real", "真實外觀"], ["heatmap", "品質熱圖"]] as const} set={(v) => set("sim3dMode", v)} disabled={dis} />
            <Seg label="零件" value={look.comp3dMode} opts={[["off", "隱藏"], ["semi", "佔位外框"], ["solid", "實心"]] as const} set={(v) => set("comp3dMode", v)} disabled={dis} />
            <Seg label="著色" value={look.colorMode} opts={[["status", "判定"], ["height", "高度偏差"], ["volume", "體積偏差"], ["density", "不良密度"]] as const} set={(v) => set("colorMode", v)} disabled={dis} />
            <label>
              高度放大 {look.exag}×
              <input type="range" min={5} max={60} step={1} value={look.exag} disabled={dis} onChange={(e) => set("exag", Number(e.target.value))} aria-label="高度放大" />
            </label>
            <label>
              <input type="checkbox" checked={look.ghost} disabled={dis} onChange={(e) => set("ghost", e.target.checked)} /> 鋼板開孔標稱外框
            </label>
            <label>
              <input type="checkbox" checked={look.bridgeWarn} disabled={dis} onChange={(e) => set("bridgeWarn", e.target.checked)} /> 橋接警戒圈
            </label>
          </div>
          {loading && <p className="mute small">載入 3D 元件中…</p>}
          {err && (
            <p className="err" role="alert" data-testid="sim3d-err">
              3D 模擬無法顯示：{err}{" "}
              <button type="button" className="btn" onClick={() => setRetry((n) => n + 1)}>
                重試
              </button>
            </p>
          )}
          <div className="legend3" id="leg3d" />
          <div id="grid3dWarn" className="warnbox" style={{ display: "none" }}>
            無實際印刷位置座標：<span id="grid3dCount" />焊墊依序排列為示意網格，與實際板面印刷佈局不符。
          </div>
          <div className="view3d" id="view3d" aria-label="錫膏沉積 3D 模擬，拖曳旋轉、滾輪縮放、點選焊墊看數據" data-testid="view3d">
            <div className="hud" id="hud">
              拖曳旋轉 · 滾輪或雙指縮放 · 點選錫膏看量測值
            </div>
          </div>
          <div className="two">
            <div>
              <div className="card-head">
                <h3>
                  焊墊剖面 <small id="csPadTitle">點選 3D 焊墊查看</small>
                </h3>
                <Seg label="剖面" value={look.csAxis as "X" | "Y"} opts={[["X", "X 軸"], ["Y", "Y 軸"]] as const} set={(v) => { setLook((o) => ({ ...o, csAxis: v })); redrawProfile(v); }} disabled={dis} />
              </div>
              <div className="cs-box">
                <canvas id="cProfile" width={460} height={190} role="img" aria-label="焊墊 2D 剖面切片曲線圖" className="cs-profile" />
              </div>
              <div id="csLegend" className="mute small cs-legend" />
            </div>
            <div>
              <h3>
                本板不良焊墊 <small id="boardDefSub" />
              </h3>
              <div className="scroll tbl3">
                <table id="boardDefTbl" />
              </div>
            </div>
          </div>
          {cmp && (
            <div className="scroll">
              <table aria-label="本板 vs 全體" data-testid="sim3d-cmp">
                <caption className="mute small">
                  本板 {st && st.board} vs 全體：各元件群組的平均{METRICS[cmp.metric] ? `${METRICS[cmp.metric].short}（${METRICS[cmp.metric].unit}）` : ""}
                </caption>
                <thead>
                  <tr>
                    <th>元件群組</th>
                    <th className="num">全體</th>
                    <th className="num">本板</th>
                    <th className="num">差</th>
                  </tr>
                </thead>
                <tbody>
                  {cmp.groups.map((g, i) => {
                    const a = cmp.all[i], b = cmp.board[i];
                    return (
                      <tr key={g}>
                        <th>{g}</th>
                        <td className="num">{fmt(a)}</td>
                        <td className="num">{fmt(b)}</td>
                        <td className="num">{a != null && b != null ? (b - a > 0 ? "+" : "") + fmt(b - a) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
