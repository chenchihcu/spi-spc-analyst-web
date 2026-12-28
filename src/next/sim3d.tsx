/* 展示層：獨立分頁「3D 錫膏模擬」。先看全板地形（各零件和同封裝比差多少），點零件看特寫，再切到焊墊錫膏。
   數字、顏色與說明來自 engine 的 sim3dTerrain／sim3dView／sim3dPart（和 3D 快照、PDF 同一份），場景由 render/sim3d-scene.mjs 畫。
   量到的照實畫，推估的寫明，沒有依據的不畫。 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent as RKeyboardEvent } from "react";
import { createViewer, diag3D, loadThree, sim3dPart, sim3dTerrain, sim3dView } from "./engine.mjs";
import { useCalc } from "./use-calc.tsx";
import type { Run, Scope, Sim3dTerrain, Sim3dView, SimColor, SimViewer } from "./engine.mjs";
import { METRICS } from "../domain/state.mjs";
import { SIM_STAMP, blockCoverageNote } from "../app/sim3d.mts";
import type { TerrainBase, TerrainMetric } from "../app/sim3d.mts";
import { fmt, errText } from "../app/format.mts";
import { Defects, Extremes, PartCharts, PartStats, Profile, Readout, Seg } from "./sim3d-part.tsx";

/** 3D 逐板播放每片停留時間（毫秒） */
const PLAY_STEP_MS = 900;
/** 高度放大倍率：全板時焊墊只有幾個像素，要放大才看得出高低；靠近看時用小倍率，接近真實比例 */
const EXAG = { board: 20, near: 4 };
const NO_GL = "此裝置或瀏覽器無法啟用 WebGL 3D 檢視，請改看「3 板與焊墊細節」的板面位置圖。";
/** 3D 元件已在就不必再探；讀 window.THREE 出錯時往外丟，由「重試」處理 */
function canWebgl(): boolean {
  if ((window as { THREE?: unknown }).THREE) return true;
  const c = document.createElement("canvas");
  return Boolean(c.getContext && c.getContext("webgl2"));
}
const COLORS = [["judge", "判定"], ["volume", "體積"], ["height", "高度"], ["area", "面積"], ["density", "不良密度"]] as const;
const TM = [["volume", "體積"], ["height", "高度"], ["area", "面積"]] as const;
type Src = "all" | "range" | "one";
const asTerrain = (m: string): TerrainMetric => (m === "area" ? "area" : m === "height" || m === "hpct" ? "height" : "volume");

/** link：與「3 板與焊墊細節」共用的選取鍵值（焊墊或零件） */
export interface SimLink { key: string | null; onPick: (key: string | null) => void }

export function Sim3dPage(props: {
  run: Run;
  scope: Scope;
  metric: string;
  onMetric?: (m: string) => void;
  board: string | null;
  onBoard?: (b: string | null) => void;
  link: SimLink;
}) {
  const [mode, setMode] = useState<"terrain" | "pads">("terrain");
  const [src, setSrc] = useState<Src>(props.board ? "one" : "all");
  const [board, setBoard] = useState<string | null>(props.board);
  const [range, setRange] = useState<[string, string] | null>(null);
  const [expanded, setExpanded] = useState(false);
  // 僅在外部 props.board 真正改變時同步，避免把本頁「一段板序」洗回全部平均
  const prevBoard = useRef(props.board);
  useEffect(() => {
    if (props.board === prevBoard.current) return;
    prevBoard.current = props.board;
    if (props.board) { setBoard(props.board); setSrc("one"); } else setSrc("all");
  }, [props.board]);
  const [metric, setMetric] = useState<TerrainMetric>(asTerrain(props.metric));
  useEffect(() => setMetric(asTerrain(props.metric)), [props.metric]);
  const [cmpBase, setCmpBase] = useState<TerrainBase>("peer");
  const [color, setColor] = useState<SimColor>("judge");
  const [exag, setExag] = useState(EXAG);
  const [gain, setGain] = useState(1);
  const [near, setNear] = useState(false);
  const [look, setLook] = useState({ aperture: false, outline: false, bridge: true });
  const [comp, setComp] = useState<number | null>(null);
  const [item, setItem] = useState<number | null>(null);
  const [pad, setPad] = useState<string | null>(null);
  const [play, setPlay] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [noGl, setNoGl] = useState("");
  const [retry, setRetry] = useState(0);
  const [ready, setReady] = useState(false);
  // D9：使用者要求減少動態時，不自動逐板播放（改手動選板）
  const [reducedMotion] = useState(() => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const host = useRef<HTMLDivElement | null>(null);
  const viewer = useRef<SimViewer | null>(null);
  const expandBtn = useRef<HTMLButtonElement | null>(null);

  // 用哪些板：先向引擎要板序，再決定一段或單片
  const first = useMemo(() => sim3dTerrain(props.run, props.scope, { boards: null, metric, base: cmpBase }), [props.run, props.scope, metric, cmpBase]);
  const all = first.boards, worst = first.worst;
  const [r0, r1] = range && all.includes(range[0]) && all.includes(range[1]) ? range : [all[0], all[Math.min(9, all.length - 1)]];
  const one = board && all.includes(board) ? board : worst;
  const use = useMemo(() => (src === "all" ? null : src === "one" ? (one ? [one] : null) : all.slice(Math.min(all.indexOf(r0), all.indexOf(r1)), Math.max(all.indexOf(r0), all.indexOf(r1)) + 1)), [src, one, r0, r1, first]);
  // 地形與焊墊錫膏各自計算；模型（位置、開孔）由引擎暫存，換板與換色只更新數值
  const tRes = useMemo(() => (use ? sim3dTerrain(props.run, props.scope, { boards: use, metric, base: cmpBase }) : first), [use, first]);
  const pRes = useMemo(() => (mode === "pads" ? sim3dView(props.run, props.scope, { metric: props.metric, boards: use || all, color }) : null), [mode, use, first, color, props.metric]);
  const t = tRes.err === undefined ? (tRes as Sim3dTerrain) : null, v = pRes && pRes.err === undefined ? (pRes as Sim3dView) : null;
  const bad = mode === "terrain" ? tRes : pRes, dis = mode === "terrain" ? !t : !v, view = mode === "terrain" ? t : v;
  const model = view ? view.model : null, ex = near ? exag.near : exag.board, multi = Boolean(view && view.use.length > 1);

  const syncBoard = (b: string | null) => {
    prevBoard.current = b;
    props.onBoard?.(b);
  };
  const pickBoard = (b: string | null) => {
    setBoard(b);
    syncBoard(b);
  };
  const pickMetric = (m: TerrainMetric) => {
    setMetric(m);
    props.onMetric?.(m);
  };

  // 進頁自動載入 three.js 並建立檢視。失敗時顯示原因與「重試」，不會一直停在「載入中」（健檢 M13）；沒有 WebGL 時其他資訊照常顯示
  const pick = useRef<(i: number | null) => void>(() => {});
  useEffect(() => {
    let alive = true;
    setLoading(true); setErr("");
    // 沒有 WebGL 就不下載 3D 元件，直接說明；讀值與清單照常顯示
    Promise.resolve()
      .then(() => (canWebgl() ? loadThree() : null))
      .then((three) => {
        if (!alive || !host.current) return;
        if (!three) { setNoGl(NO_GL); setLoading(false); return; }
        try {
          viewer.current = createViewer(three, host.current, {
            onPick: (i) => pick.current(i),
            onLost: () => setNoGl("3D 繪圖內容已被裝置釋放，回到這一頁或重新整理後會重畫。"),
            onRestored: () => setNoGl(""),
          });
          setNoGl(""); setReady(true);
        } catch { setNoGl(NO_GL); }
        setLoading(false);
      })
      .catch((e: unknown) => { if (alive) { setLoading(false); setErr(errText(e)); } });
    return () => { alive = false; setReady(false); if (viewer.current) { viewer.current.dispose(); viewer.current = null; } };
  }, [retry]);

  // 全螢幕模式：Escape 退出並歸還焦點（與彈窗 Escape 守衛共存）；尺寸變動後補呼叫 size()
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      e.preventDefault();
      setExpanded(false);
      expandBtn.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);
  useEffect(() => {
    if (!ready || !viewer.current) return;
    const id = requestAnimationFrame(() => viewer.current?.size());
    return () => cancelAnimationFrame(id);
  }, [expanded, ready]);

  const focusOn = useRef<number[] | null>(null);
  useEffect(() => { if (ready && viewer.current && view) viewer.current.setModel(mode === "terrain" ? (view as Sim3dTerrain).map : model, view.palette, mode); }, [ready, model, mode]);
  useEffect(() => {
    const w = viewer.current;
    if (!ready || !w || !view) return;
    if (mode === "terrain") w.setFrame(view as Sim3dTerrain, { gain }); else w.setFrame(view as Sim3dView, { ...look, exag: ex, near });
    if (focusOn.current) { w.focus(focusOn.current); focusOn.current = null; }
    // 畫完讀回畫面：WebGL 畫不出東西時寫明原因，不留空白
    const why = diag3D(w.check());
    setNoGl(why ? why + "請改看「3 板與焊墊細節」的板面位置圖。" : "");
  }, [ready, view, mode, look, ex, near, gain]);
  useEffect(() => { if (viewer.current) viewer.current.select(mode === "terrain" ? comp : item ?? (comp != null && model && model.comps[comp] ? model.comps[comp].items : null)); }, [ready, mode, comp, item, model]);

  // 換資料：取消選取。跨頁已選了零件或焊墊時，3D 跟著選同一個
  const lk = props.link;
  useEffect(() => { setComp(null); setItem(null); setPad(null); setNear(false); }, [model]);
  const lastKey = useRef<string | null>(null);
  useEffect(() => {
    const had = lastKey.current;
    lastKey.current = lk.key;
    if (lk.key == null && had != null) { setComp(null); setItem(null); setPad(null); }
    if (!model || lk.key == null) return;
    const i = model.items.findIndex((x) => x.kind === "pad" && x.key === lk.key);
    const c = i >= 0 ? model.compOf[i] : model.comps.findIndex((x) => x.key === lk.key || x.comp === lk.key);
    if (c < 0) return;
    setComp(c);
    if (i >= 0) { setItem(i); setPad(model.items[i].key); } else if (c !== comp) { setItem(null); setPad(null); }
  }, [model, lk.key]);
  /** 選一顆零件（可再指定焊墊），同步至「3 板與焊墊細節」 */
  const choose = (c: number | null, i: number | null = null, name: string | null = null) => {
    setComp(c); setItem(i); setPad(name);
    if (!model || c == null) return;
    if (name) lk.onPick(name);
    else if (model.count.pads === 0) lk.onPick(model.comps[c].key);
  };
  pick.current = (i) => {
    if (i == null || !model) return;
    if (mode === "terrain") choose(i); else { const it = model.items[i]; choose(model.compOf[i], i, it.kind === "pad" ? it.key : null); }
  };
  /** 切到焊墊錫膏並靠近這顆零件 */
  const closeUp = (c: number, i: number | null = null, name: string | null = null) => {
    if (!model) return;
    choose(c, i ?? (model.comps[c].items.length === 1 ? model.comps[c].items[0] : null), name);
    setNear(true); focusOn.current = model.comps[c].items;
    if (mode === "terrain") setMode("pads"); else if (viewer.current) { viewer.current.focus(focusOn.current); focusOn.current = null; }
  };
  const whole = (kind: "board" | "top") => { setNear(false); if (viewer.current) viewer.current.view(kind); };
  const swap = (m: "terrain" | "pads") => { if (m !== mode) { setNear(false); setMode(m); } };

  // 逐板播放：每 PLAY_STEP_MS 換下一片（reduced-motion 時不自動播放）；輪播中不回寫 App.board，停止或離頁時同步最新一片
  const latestOne = useRef(one);
  latestOne.current = one;
  const playRef = useRef(play);
  playRef.current = play;
  const onBoardRef = useRef(props.onBoard);
  onBoardRef.current = props.onBoard;
  useEffect(() => () => { if (playRef.current) onBoardRef.current?.(latestOne.current); }, []);
  useEffect(() => {
    if (!play || reducedMotion || src !== "one" || !all.length) return;
    const h = setInterval(() => setBoard(all[(all.indexOf(one || "") + 1) % all.length]), PLAY_STEP_MS);
    return () => clearInterval(h);
  }, [play, reducedMotion, src, one, first]);

  const part = useMemo(() => (t && comp != null && comp < t.model.comps.length ? sim3dPart(props.run, props.scope, { boards: t.use, comp, metric }) : null), [t, comp, metric]);
  const cur = src === "one" && view ? view.board : null;
  const { value: cmp } = useCalc("boardVsAll", [props.run], cur ? [props.scope, props.metric, cur] : null, "3d");
  const sel = v && item != null ? v.model.items[item] : null, val = v && item != null ? v.vals[item] : null;
  const opts = all.map((b) => <option key={b}>{b}</option>);
  // D9 鍵盤替代：聚焦 3D 後 ←→ 旋轉、↑↓ 縮放、Enter／Shift+Enter 逐顆選零件、Home 全板
  const onViewKey = (e: RKeyboardEvent<HTMLDivElement>) => {
    const w = viewer.current;
    if (e.key === "ArrowLeft") { e.preventDefault(); w?.turn(-Math.PI / 8); }
    else if (e.key === "ArrowRight") { e.preventDefault(); w?.turn(Math.PI / 8); }
    else if (e.key === "ArrowUp") { e.preventDefault(); w?.zoom(1.35); }
    else if (e.key === "ArrowDown") { e.preventDefault(); w?.zoom(1 / 1.35); }
    else if (e.key === "Home") { e.preventDefault(); whole("board"); }
    else if (e.key === "Enter" && model && model.comps.length) {
      e.preventDefault();
      const n = model.comps.length, next = comp == null ? 0 : (comp + (e.shiftKey ? -1 : 1) + n) % n;
      choose(next);
    }
  };
  // D9 讀屏播報：檢視模式、資料範圍與目前選到的零件／焊墊
  const liveText = view ? `${mode === "terrain" ? "全板地形" : "焊墊錫膏"}，${view.name}${comp != null && model && model.comps[comp] ? `，已選零件 ${model.comps[comp].comp}${pad ? `，焊墊 ${pad}` : ""}` : "，未選零件"}` : "";

  return (
    <section className="page sim3d-page" aria-labelledby="h-sim3d">
      <h1 id="h-sim3d" className="sr">
        3D 錫膏模擬
      </h1>
      <div className="card sim3d" data-testid="sim3d">
        <div className="card-head">
          <h2>3D 錫膏模擬</h2>
          <span className="mute small">{SIM_STAMP}</span>
        </div>
        <div className="charts sim3d-bar">
          <Seg label="檢視" value={mode} opts={[["terrain", "全板地形"], ["pads", "焊墊錫膏"]] as const} set={swap} />
          <Seg
            label="資料"
            value={src}
            opts={[["all", all.length ? `全部 ${all.length} 片平均` : "全部平均"], ["range", "一段板序"], ["one", "單片"]] as const}
            set={(s) => {
              setPlay(false);
              setSrc(s);
              if (s === "all") syncBoard(null);
              else if (s === "one") syncBoard(one);
            }}
            disabled={!all.length}
          />
          {src === "range" && (
            <label>
              板序
              <select value={r0 ?? ""} onChange={(e) => setRange([e.target.value, r1])} aria-label="板序起點">{opts}</select>
              到
              <select value={r1 ?? ""} onChange={(e) => setRange([r0, e.target.value])} aria-label="板序終點">{opts}</select>
            </label>
          )}
          {src === "one" && (
            <>
              <label>
                板
                <select value={one ?? ""} onChange={(e) => pickBoard(e.target.value)} aria-label="3D 模擬的板">{opts}</select>
              </label>
              <button type="button" className="btn" disabled={!worst} onClick={() => pickBoard(worst)}>跳到最差板</button>
              <button
                type="button"
                className="btn"
                aria-pressed={play}
                disabled={reducedMotion}
                title={reducedMotion ? "已依減少動態設定停用自動播放，請手動選板" : undefined}
                onClick={() => {
                  if (play) { setPlay(false); syncBoard(one); } else setPlay(true);
                }}
              >
                {play ? "停止播放" : "逐板播放"}
              </button>
            </>
          )}
        </div>
        <div className="charts sim3d-bar">
          {mode === "terrain" ? (
            <>
              <Seg label="項目" value={metric} opts={TM.filter(([k]) => !t || t.has[k])} set={pickMetric} />
              <Seg label="和誰比" value={cmpBase} opts={[["peer", (model ? model.peer : "同封裝") + "平均"], ["target", "規格目標"]] as const} set={setCmpBase} />
            </>
          ) : (
            <Seg label="著色" value={multi && color === "density" ? "judge" : color} opts={multi ? COLORS.slice(0, 4) : COLORS} set={setColor} disabled={dis} />
          )}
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
        {bad && bad.err !== undefined && <p className="err" role="alert" data-testid="sim3d-na">{bad.err}</p>}
        <p className="sr" role="status" aria-live="polite" data-testid="sim3d-live">{liveText}</p>
        <div className={"view3d-wrap" + (expanded ? " expanded" : "")} hidden={dis}>
          <div className={"view3d" + (expanded ? " expanded" : "")} id="view3d" ref={host} data-testid="view3d" role="group" tabIndex={0} onKeyDown={onViewKey} aria-label={(mode === "terrain" ? "全板地形，左右拖曳旋轉，點柱子看零件" : "錫膏 3D 模擬，左右拖曳旋轉，點選錫膏看量測值") + "。鍵盤：左右鍵旋轉、上下鍵縮放、Enter 逐顆選零件、Home 回全板"}>
            {noGl && <p className="webgl-fallback" role="status">{noGl}</p>}
            <p className="stamp3">
              {view && view.name} · {SIM_STAMP}
              <br />
              {mode === "terrain" && t ? `柱高＝${METRIC_TEXT[metric]}和${t.ref}的差` : `高度放大 ${ex} 倍`}
            </p>
          </div>
          <div className="view3d-ctl" role="group" aria-label="3D 視角">
            <button type="button" className="btn sm" onClick={() => viewer.current?.zoom(1.35)} aria-label="放大">＋</button>
            <button type="button" className="btn sm" onClick={() => viewer.current?.zoom(1 / 1.35)} aria-label="縮小">－</button>
            <button type="button" className="btn sm" onClick={() => viewer.current?.turn(-Math.PI / 8)} aria-label="向左轉">↺</button>
            <button type="button" className="btn sm" onClick={() => viewer.current?.turn(Math.PI / 8)} aria-label="向右轉">↻</button>
            <button type="button" className="btn sm" onClick={() => whole("board")}>全板</button>
            <button type="button" className="btn sm" onClick={() => whole("top")}>俯視</button>
            <button
              ref={expandBtn}
              type="button"
              className="btn sm"
              aria-pressed={expanded}
              aria-label={expanded ? "結束全螢幕" : "全螢幕檢視"}
              data-testid="sim3d-expand"
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "結束全螢幕" : "全螢幕"}
            </button>
          </div>
        </div>
          {view && (
            <>
              {mode === "terrain" && t ? <TerrainLegend t={t} /> : v && <Legend v={v} look={look} near={near} />}
              <div className="charts sim3d-bar">
                {mode === "terrain" ? (
                  <label>
                    柱高 {fmt(gain, 1)} 倍
                    <input type="range" min={0.5} max={3} step={0.5} value={gain} onChange={(e) => setGain(Number(e.target.value))} aria-label="柱高倍率" />
                  </label>
                ) : (
                  <>
                    <label>
                      高度放大 {ex} 倍
                      <input type="range" min={1} max={60} step={1} value={ex} onChange={(e) => { const n = Number(e.target.value); setExag((o) => (near ? { ...o, near: n } : { ...o, board: n })); }} aria-label="高度放大倍率" />
                    </label>
                    <label>
                      <input type="checkbox" checked={look.aperture} onChange={(e) => setLook((o) => ({ ...o, aperture: e.target.checked }))} /> 鋼板開孔
                    </label>
                    <label>
                      <input type="checkbox" checked={look.outline} onChange={(e) => setLook((o) => ({ ...o, outline: e.target.checked }))} /> 零件外框
                    </label>
                    {view.model.has.bridge && (
                      <label>
                        <input type="checkbox" checked={look.bridge} onChange={(e) => setLook((o) => ({ ...o, bridge: e.target.checked }))} /> 連錫風險圈
                      </label>
                    )}
                  </>
                )}
                <span className="mute small">拖曳旋轉，按住 Shift 拖曳移動，⌘／Ctrl＋滾輪或雙指縮放；鍵盤聚焦 3D 後 ←→ 旋轉、↑↓ 縮放、Enter 逐顆選零件</span>
              </div>
              {view.notes.length > 0 && (
                <div className="warnbox" data-testid="sim3d-notes">
                  <b>推估與示意的部分</b>
                  <ul>
                    {view.notes.map((n) => (
                      <li key={n}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
          {t && (
            <div data-testid="sim3d-part">
              {comp != null && part ? (
                <>
                  <div className="card-head">
                    <h3>零件 {t.model.comps[comp].comp} <small>{t.name} · {t.model.comps[comp].pads} 個焊墊</small></h3>
                    <div className="charts">
                      <button type="button" className="btn sm" onClick={() => closeUp(comp, item, pad)}>靠近看焊墊</button>
                      <button type="button" className="btn sm ghost" onClick={() => { choose(null); lk.onPick(null); }}>取消選取</button>
                    </div>
                  </div>
                  <PartStats t={t} comp={comp} />
                  {t.model.comps[comp].odd && (
                    <p className="warnbox" data-testid="sim3d-odd">
                      這顆零件的機台體積是面積 × 高度的 {oddText(t, comp)}{t.model.comps[comp].steady ? "，每片板都一樣。推論：這裡的體積基準和別處不同，不代表真的少錫或多錫。" : "（各板平均），和其他零件不同，請核對量測機的體積設定。"}
                    </p>
                  )}
                  <PartCharts p={part} metric={metric} name={t.name} comp={t.model.comps[comp].comp} pad={pad} onPad={(name, i) => choose(comp, i, name)} onBoard={(b) => { setPlay(false); setSrc("one"); pickBoard(b); }} />
                </>
              ) : (
                <p className="mute" data-testid="sim3d-hint">點 3D 上的零件或下方清單，看它的每個焊墊和逐板走勢</p>
              )}
            </div>
          )}
          {v && sel && (
            <div className="two">
              <Readout v={v} item={sel} val={val} />
              <Profile v={v} item={sel} val={val} run={props.run} />
            </div>
          )}
          {mode === "terrain" && t && (
            <div className="subpanel">
              <h3>和{t.ref}差最多的零件 <small>{t.name} · {METRIC_TEXT[metric]}，前 30 顆</small></h3>
              <Extremes t={t} sel={comp} onPick={(i) => choose(i)} />
            </div>
          )}
          {v && (
            <div className="subpanel">
              <h3>
                {multi ? "不良焊墊" : "本板不良焊墊"} <small data-testid="sim3d-def-n">{v.name} · {v.defects.length} 處</small> <small>{multi ? "超出規格的板數多的排前面" : "嚴重的排前面"}</small>
              </h3>
              {v.defects.length ? <Defects v={v} onPick={(i) => { const it = v.model.items[i]; closeUp(v.model.compOf[i], i, it.kind === "pad" ? it.key : null); }} /> : <p className="mute small">沒有超出規格的焊墊</p>}
            </div>
          )}
          {cmp && (
            <div className="scroll tbl3">
              <table aria-label="本板 vs 全體" data-testid="sim3d-cmp">
                <caption className="mute small">
                  本板 {cur} vs 全體：各元件群組的平均{METRICS[cmp.metric] ? `${METRICS[cmp.metric].short}（${METRICS[cmp.metric].unit}）` : ""}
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
                        <td className="num">{fmt(a, 1)}</td>
                        <td className="num">{fmt(b, 1)}</td>
                        <td className="num">{a != null && b != null ? (b - a > 0 ? "+" : "") + fmt(b - a, 1) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
      </div>
    </section>
  );
}

const METRIC_TEXT: Record<TerrainMetric, string> = { volume: "體積", height: "高度", area: "面積" };
/** 對不上的焊墊比值範圍，例如 80%～83% */
function oddText(t: Sim3dTerrain, comp: number): string {
  const q = t.model.comps[comp].items.map((i) => t.model.items[i].odd).filter((o): o is number => o != null).map((o) => o * 100), lo = Math.min(...q), hi = Math.max(...q);
  return hi - lo < 1 ? `${fmt(lo, 0)}%` : `${fmt(lo, 0)}%～${fmt(hi, 0)}%`;
}
const sq = (background: string) => <i className="sq" style={{ background }} />;
const line = (color: string, round = false) => <i className="sq ln" style={{ borderColor: color, borderRadius: round ? "50%" : 2 }} />;

function TerrainLegend(props: { t: Sim3dTerrain }) {
  const { t } = props, n = t.model.comps.filter((c) => c.odd).length;
  return (
    <div className="legend3" data-testid="sim3d-legend">
      {t.legend.map(([c, s]) => (
        <span key={s}>{sq(c)}{s}</span>
      ))}
      <span>{line(t.palette.edge)}板角線框的高度＝差 {t.step}</span>
      {n > 0 && <span>{line(t.palette.odd)}體積和面積 × 高度對不上（{n} 顆）</span>}
      <span>一格 20 mm；柱子越高差越多，粗細是示意；最低柱高為示意，差0亦同高</span>
    </div>
  );
}

function Legend(props: { v: Sim3dView; look: { aperture: boolean; outline: boolean; bridge: boolean }; near: boolean }) {
  const { v } = props, c = v.model.count;
  return (
    <div className="legend3" data-testid="sim3d-legend">
      {v.legend.map(([col, t]) => (
        <span key={t}>{sq(col)}{t}</span>
      ))}
      {c.blocks > 0 && <span>{line(v.palette.edge)}整顆零件的平均，中央直線是各焊墊最低到最高</span>}
      {!props.near && v.bad.some(Boolean) && <span>{line(v.palette.bad, true)}有不良焊墊的零件</span>}
      {props.near && v.use.length > 1 && c.pads > 0 && <span>{line(v.palette.edge)}中央直線是這個焊墊在各板的最低到最高</span>}
      {!props.near && c.odd > 0 && <span>{line(v.palette.odd)}體積和面積 × 高度對不上（{c.oddComps} 顆零件、{c.odd} 個焊墊）</span>}
      {props.look.aperture && <span>{line(v.palette.aperture)}鋼板開孔，厚度 {v.thk.map((t) => fmt(t, 0)).join("、")} µm</span>}
      {blockCoverageNote(c.blocks, props.look.aperture, props.look.outline) && <span>{blockCoverageNote(c.blocks, props.look.aperture, props.look.outline)}</span>}
      {v.model.has.bridge && props.look.bridge && <span>{line(v.palette.warn, true)}{v.bridgeLegend}</span>}
      {v.model.has.peak && <span>{sq(v.palette.peak)}拉尖高度（位置不明，畫在上方）</span>}
    </div>
  );
}
