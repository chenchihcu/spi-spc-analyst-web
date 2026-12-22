/* 展示層：第 4 層的「製程跡象」與第 3 層的「統計異常點、不良矩陣」。數字全部來自 engine（與現行版同一組函式），這裡只排版與畫圖。 */
import { useState } from "react";
import type { DeepExt, StatsList } from "./engine.mjs";
import { METRICS } from "../domain/state.mjs";
import { Bars, Boxes, Legend, Lines, Parallel, Radar, Scatter, Vectors } from "./charts.tsx";

const fmt = (v: number | null | undefined, d = 2) => (v != null && Number.isFinite(v) ? v.toLocaleString("zh-Hant", { minimumFractionDigits: d, maximumFractionDigits: d }) : "—");
const fmtP = (p: number | null | undefined) => (p == null || !Number.isFinite(p) ? "—" : p < 0.001 ? "< 0.001" : fmt(p, 3));
const short = (k: string) => (METRICS[k] ? METRICS[k].short : k);
const PILL: Record<string, string> = { ok: "正常", warn: "注意", ng: "風險", na: "待確認" };

export interface DeepSel { bins: number; alignBoard: string | null; rel: string }

function Sel(props: { label: string; value: string; opts: readonly [string, string][]; set: (v: string) => void }) {
  return (
    <label>
      {props.label}
      <select value={props.value} onChange={(e) => props.set(e.target.value)} aria-label={props.label}>
        {props.opts.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Na(props: { children: string; testid?: string }) {
  return (
    <p className="small" data-testid={props.testid}>
      <span className="pill na">不適用</span> <span className="mute">{props.children}</span>
    </p>
  );
}

/** 散佈點可點時開到 3 板與焊墊細節：board 為 null 表示全部板（點是跨板的焊墊） */
type OnPad = (board: string | null, pad: string) => void;

export function DeepCards(props: { x: DeepExt; sel: DeepSel; setSel: (s: DeepSel) => void; onPad?: OnPad }) {
  const { x, sel, setSel } = props;
  return (
    <>
      <h2 className="sect" id="h-deep">
        製程跡象
      </h2>
      <ArCard x={x} onPad={props.onPad} />
      <div className="two">
        <OrientCard x={x} />
        <BullCard x={x} />
      </div>
      <ProfCard x={x} bins={sel.bins} setBins={(b) => setSel({ ...sel, bins: b })} />
      <div className="two">
        <StrokeCard x={x} />
        <WipeCard x={x} />
      </div>
      <AlignCard x={x} setBoard={(b) => setSel({ ...sel, alignBoard: b })} />
      <div className="vstack">
        <LisaCard x={x} onPad={props.onPad} />
        <RelCard x={x} kind={sel.rel} setKind={(k) => setSel({ ...sel, rel: k })} onPad={props.onPad} />
      </div>
      <div className="two">
        <MorphCard x={x} />
        <PauseCard x={x} />
      </div>
    </>
  );
}

function ArCard(props: { x: DeepExt; onPad?: OnPad }) {
  const a = props.x.ar;
  const cls = a.pads.map((p) => (p.level === "ng" ? "bad" : p.level === "warn" ? "z-warn" : "z-ok"));
  const n = { ng: 0, warn: 0, ok: 0 } as Record<string, number>;
  for (const p of a.pads) n[p.level]++;
  return (
    <div className="card" data-testid="ar">
      <div className="card-head">
        <h2>面積比 × 轉移效率</h2>
        <span className="mute small">
          {a.nEst ? `${a.nEst} 個焊墊缺焊墊／開孔尺寸，未納入 · ` : ""}
          {a.srcs.length ? "開孔來源：" + a.srcs.join("、") : ""}
        </span>
      </div>
      {a.pads.length === 0 ? (
        <Na testid="ar-na">缺焊墊／開孔尺寸，面積比無法計算；下表只列轉移效率。</Na>
      ) : (
        <>
          {a.single && <p className="note small" data-testid="ar-single">所有焊墊開孔與鋼板厚度相同（AR {fmt(a.pads[0].ar, 2)}），本圖只能比較各焊墊的轉移效率分布，無法看出面積比的影響。</p>}
          <Scatter xs={a.pads.map((p) => p.ar)} ys={a.pads.map((p) => p.te)} cls={cls} refXs={[0.66]} refXLabels={["AR 0.66"]} refYs={[a.lsl, a.usl].filter((v): v is number => v != null)} refYLabels={[a.lsl, a.usl].filter((v): v is number => v != null).map((v) => (v === a.lsl ? `LSL ${fmt(v, 0)}` : `USL ${fmt(v, 0)}`))} xLabel="面積比 AR" yLabel="平均轉移效率（體積 %）" label="面積比與轉移效率散佈圖" testid="ar-chart" ids={a.pads.map((p) => `${p.pad}（${p.group}）`)} onPoint={props.onPad ? (i) => props.onPad!(null, a.pads[i].pad) : undefined} pointHint="點一下看這個焊墊的板面位置與數值" />
          <Legend>
            風險 {n.ng} 個焊墊 · 注意 {n.warn} 個 · 正常 {n.ok} 個 · 直虛線：AR 0.66（IPC-7525 建議下限） · 橫虛線：體積規格上下限
          </Legend>
        </>
      )}
      <div className="scroll">
        <table aria-label="各元件群組面積比" data-testid="ar-groups">
          <thead>
            <tr>
              <th>元件群組</th>
              <th className="num">焊墊數</th>
              <th className="num">開孔 mm</th>
              <th className="num">鋼板 µm</th>
              <th className="num">平均 AR</th>
              <th className="num">寬厚比</th>
              <th className="num">開孔體積 nL</th>
              <th className="num">平均轉移效率</th>
              <th className="num">平均 CV</th>
              <th>判讀</th>
            </tr>
          </thead>
          <tbody>
            {a.groups.map((g) => (
              <tr key={g.g} data-st={g.st}>
                <th scope="row">{g.g}</th>
                <td className="num">{!g.allAssumed && g.nGeo < g.n ? `${g.nGeo} / ${g.n}` : g.n}</td>
                <td className="num">{g.allAssumed ? "—" : g.shape === "round" ? "Ø" + fmt(g.apL, 3) : `${fmt(g.apL, 3)}×${fmt(g.apW, 3)}`}<div className="mute small">{g.allAssumed ? "未提供尺寸" : g.src}</div></td>
                <td className="num">{g.thk}</td>
                <td className="num">{g.allAssumed ? "—" : fmt(g.ar, 2)}</td>
                <td className="num">{g.allAssumed ? "—" : fmt(g.asp, 2)}</td>
                <td className="num">{g.allAssumed ? "—" : fmt(g.vol, 1)}</td>
                <td className="num">{fmt(g.te, 1)} %</td>
                <td className="num">{fmt(g.cv, 1)} %</td>
                <td className="wrap">
                  <span className={"pill " + g.st}>{g.allAssumed ? (g.st === "warn" ? "注意" : "待確認") : PILL[g.st]}</span> <span className="small">{g.txt}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OrientCard(props: { x: DeepExt }) {
  const o = props.x.orient, u = props.x.unit;
  const head = (
    <div className="card-head">
      <h2>開孔方向效應</h2>
      <span className="mute small">{short(props.x.metric)}</span>
    </div>
  );
  if (o.insufficient || o.singleAxisOnly || !o.parallel || !o.perpendicular)
    return (
      <div className="card" data-testid="orient">
        {head}
        {o.singleAxisOnly ? <p className="small" data-testid="orient-na">{o.message}</p> : <Na testid="orient-na">{o.reason || "缺少開孔長寬尺寸，無法分析開孔方向效應"}</Na>}
      </div>
    );
  const items = [
    { lab: `0° 平行刮刀 (n=${o.parallel.n})`, st: o.parallel },
    { lab: `90° 垂直刮刀 (n=${o.perpendicular.n})`, st: o.perpendicular },
    ...(o.square && o.square.n > 0 ? [{ lab: `方形開孔 (n=${o.square.n})`, st: o.square }] : []),
  ];
  return (
    <div className="card" data-testid="orient">
      {head}
      <p className="small" data-testid="orient-summary">
        刮刀 {o.sqDir} 軸 · 0°−90° = {(o.diff ?? 0) >= 0 ? "+" : ""}
        {fmt(o.diff, 2)} {u} · p = {fmtP(o.p)} · d = {fmt(o.cohenD, 2)}
      </p>
      <Boxes labels={items.map((i) => i.lab)} q={items.map((i) => [i.st.mean - i.st.ciHalf, i.st.mean - i.st.ciHalf, i.st.mean, i.st.mean + i.st.ciHalf, i.st.mean + i.st.ciHalf])} yTitle={u} label="開孔方向平均與 95% 信賴區間" testid="orient-chart" />
      <Legend>框為平均 ± 95% 信賴區間，中線為平均（{u}）</Legend>
    </div>
  );
}

function BullCard(props: { x: DeepExt }) {
  const b = props.x.bull;
  if (b.insufficient || !b.scatter)
    return (
      <div className="card" data-testid="bull">
        <div className="card-head">
          <h2>二維偏移靶心圖</h2>
        </div>
        <Na testid="bull-na">{b.reason || "無有效 X／Y 偏移資料"}</Na>
      </div>
    );
  // 範圍：與現行版相同，取散點、規格框與橢圓的最大絕對值 × 1.12
  let maxAbs = 20;
  const bump = (p: { x: number; y: number }) => { if (Number.isFinite(p.x)) maxAbs = Math.max(maxAbs, Math.abs(p.x)); if (Number.isFinite(p.y)) maxAbs = Math.max(maxAbs, Math.abs(p.y)); };
  if (b.specBox) { bump({ x: b.specBox.x0, y: b.specBox.y0 }); bump({ x: b.specBox.x1, y: b.specBox.y1 }); }
  b.scatter.forEach(bump);
  const split = b.strokeSplit && b.strokeSplit.valid ? b.strokeSplit : null;
  const ells = split ? [split.fwd, split.rev] : [b.overall];
  for (const e of ells) if (e) e.ellipse.forEach(bump);
  const lim = Math.ceil(maxAbs * 1.12);
  // 畫面最多畫約 1500 點（橢圓與質心仍以全量計算）
  const step = Math.max(1, Math.ceil(b.scatter.length / 1500)), shown = b.scatter.filter((_, i) => i % step === 0);
  const paths = [
    ...(b.specBox ? [{ cls: "sbox", pts: [{ x: b.specBox.x0, y: b.specBox.y0 }, { x: b.specBox.x1, y: b.specBox.y0 }, { x: b.specBox.x1, y: b.specBox.y1 }, { x: b.specBox.x0, y: b.specBox.y1 }, { x: b.specBox.x0, y: b.specBox.y0 }] }] : []),
    ...(split ? [split.fwd && { cls: "s1", pts: split.fwd.ellipse }, split.rev && { cls: "s2", pts: split.rev.ellipse }] : [b.overall && { cls: "s1", pts: b.overall.ellipse }]).filter((p): p is { cls: string; pts: { x: number; y: number }[] } => !!p && p.pts.length > 0),
  ];
  const marks = split
    ? [split.fwd && { x: split.fwd.mx, y: split.fwd.my, cls: "mk1", label: "前行程質心" }, split.rev && { x: split.rev.mx, y: split.rev.my, cls: "mk2", label: "後行程質心" }].filter((m): m is { x: number; y: number; cls: string; label: string } => !!m)
    : b.overall ? [{ x: b.overall.mx, y: b.overall.my, cls: "mk", label: "整體質心" }] : [];
  return (
    <div className="card" data-testid="bull">
      <div className="card-head">
        <h2>二維偏移靶心圖</h2>
        <span className="mute small">n = {b.n}</span>
      </div>
      <p className="small" data-testid="bull-summary">
        {split ? `前、後行程的質心相差 ${fmt(split.backlashUm, 1)} µm（p = ${fmtP(split.p)}${split.p != null && Number.isFinite(split.p) ? (split.p < 0.05 ? "，有顯著差異" : "，差異不顯著") : ""}）` : b.overall ? `質心 (${fmt(b.overall.mx, 1)}, ${fmt(b.overall.my, 1)}) µm` : ""}
        {shown.length < b.scatter.length ? ` · 散點顯示 ${shown.length} / ${b.scatter.length} 點，橢圓為全量計算` : ""}
      </p>
      <Scatter xs={shown.map((p) => p.x)} ys={shown.map((p) => p.y)} cls={split ? shown.map((p) => (p.s === "R" ? "dot2" : "dot")) : undefined} xRange={[-lim, lim]} yRange={[-lim, lim]} paths={paths} marks={marks} xLabel="X 偏移 (µm)" yLabel="Y 偏移 (µm)" label="二維偏移靶心圖" testid="bull-chart" />
      <Legend>{split ? "藍：前行程 · 橘：後行程 · 曲線為 95% 信賴橢圓 · ✕ 為質心 · 紅虛線為規格框" : "曲線為 95% 信賴橢圓 · ✕ 為質心 · 紅虛線為規格框"}</Legend>
    </div>
  );
}

function ProfCard(props: { x: DeepExt; bins: number; setBins: (b: number) => void }) {
  const p = props.x.prof, u = props.x.unit;
  const [split, setSplit] = useState(false);
  const sl = (ax: DeepExt["prof"]["xAxis"]) => (!ax || ax.degenerate ? "—" : `${ax.slopePer100mm >= 0 ? "+" : ""}${fmt(ax.slopePer100mm, 2)} ${u}/100mm（p = ${fmtP(ax.p)}）`);
  const lines = (ax: NonNullable<DeepExt["prof"]["xAxis"]>, name: string) => (
    <Lines
      labels={ax.bins.map((b) => fmt(b.center, 1) + " mm")}
      series={[
        { name: "95% CI 上界", values: ax.bins.map((b) => b.ciHi), cls: "ci" },
        { name: "95% CI 下界", values: ax.bins.map((b) => b.ciLo), cls: "ci" },
        { name: "區帶均值", values: ax.bins.map((b) => b.mean), cls: "s1" },
        ...(split && p.hasStroke ? [{ name: "前行程", values: ax.bins.map((b) => b.fwdMean), cls: "s2" }, { name: "後行程", values: ax.bins.map((b) => b.revMean), cls: "s3" }] : []),
      ]}
      label={`板面 ${name} 剖面`}
      yTitle={u}
      testid={"prof-" + name.toLowerCase()}
    />
  );
  return (
    <div className="card" data-testid="prof">
      <div className="card-head">
        <h2>板面 X／Y 剖面</h2>
        <div className="charts">
          <Sel label="區帶數" value={String(props.bins)} opts={[["8", "8 區帶"], ["10", "10 區帶"], ["15", "15 區帶"]]} set={(v) => props.setBins(Number(v))} />
          {p.hasStroke && (
            <button type="button" className={"btn" + (split ? " on" : "")} aria-pressed={split} onClick={() => setSplit(!split)}>
              依前／後行程分線
            </button>
          )}
        </div>
      </div>
      {p.insufficient || !p.xAxis || !p.yAxis ? (
        <Na testid="prof-na">{p.message || "無實際物理座標，無法計算板面 X／Y 邊際梯度"}</Na>
      ) : (
        <>
          <p className="small" data-testid="prof-summary">
            座標：{p.coordLevel === "pad" ? "實體焊墊" : "元件中心"} · X 斜率 {sl(p.xAxis)} · Y 斜率 {sl(p.yAxis)}
          </p>
          <div className="vstack">
            <div>
              <b className="small">X 座標 (mm)</b>
              {lines(p.xAxis, "X")}
            </div>
            <div>
              <b className="small">Y 座標 (mm)</b>
              {lines(p.yAxis, "Y")}
            </div>
          </div>
          <Legend>實線為區帶均值，虛線為 95% 信賴區間{split && p.hasStroke ? "；橘虛線為前行程、青點線為後行程" : ""}（{u}）</Legend>
        </>
      )}
    </div>
  );
}

function StrokeCard(props: { x: DeepExt }) {
  const s = props.x.stroke, m = props.x.metric;
  const ok = Number.isFinite(s.ma) && Number.isFinite(s.mb);
  return (
    <div className="card" data-testid="stroke">
      <div className="card-head">
        <h2>刮刀前／後行程</h2>
        <span className="mute small">{ok ? (s.fromField ? "依資料的刮刀方向欄位分組" : "資料沒有方向欄位，依板序奇偶推定行程方向") : s.why ? "刮刀方向欄位不完整" : "資料不足"}</span>
      </div>
      {ok ? (
        <>
          <p className="small" data-testid="stroke-summary">
            <span className={"pill " + (s.p < 0.05 ? "warn" : "ok")}>{s.p < 0.05 ? "有顯著差異" : "無顯著差異"}</span> 差值 {fmt(s.ma - s.mb, 2)} {METRICS[m] ? METRICS[m].unit : ""}，t = {fmt(s.t, 2)}，df = {fmt(s.df, 1)}，p = {fmtP(s.p)}
          </p>
          <Boxes labels={s.labels} q={[[s.ma - s.ea, s.ma - s.ea, s.ma, s.ma + s.ea, s.ma + s.ea], [s.mb - s.eb, s.mb - s.eb, s.mb, s.mb + s.eb, s.mb + s.eb]]} tip={(i) => (i === 0 ? `${s.labels[0]}：平均 ${fmt(s.ma, 2)}，95% 信賴區間 ${fmt(s.ma - s.ea, 2)}–${fmt(s.ma + s.ea, 2)}` : `${s.labels[1]}：平均 ${fmt(s.mb, 2)}，95% 信賴區間 ${fmt(s.mb - s.eb, 2)}–${fmt(s.mb + s.eb, 2)}`)} yTitle={METRICS[m] ? METRICS[m].unit : undefined} label="刮刀前後行程平均與 95% 信賴區間" testid="stroke-chart" />
          <Legend>框為平均 ± 95% 信賴區間，中線為平均</Legend>
        </>
      ) : (
        <p className="small" data-testid="stroke-na">
          <span className="pill na">無法比較</span> {s.why ? s.why + "；資料有方向欄位時不以板序奇偶推定，請補齊每片板的刮刀方向" : "兩個方向各需至少 2 片板"}
        </p>
      )}
    </div>
  );
}

function WipeCard(props: { x: DeepExt }) {
  const w = props.x.wipe;
  return (
    <div className="card" data-testid="wipe">
      <div className="card-head">
        <h2>擦拭週期</h2>
        <span className="mute small">每 {w.N} 片擦拭</span>
      </div>
      <p className="small" data-testid="wipe-summary">
        {w.p < 0.05 ? `推定擦拭後第 1 片為 ${w.first}（已掃描 ${w.N} 種起點，p 值已校正）` : `未找到明顯週期（已掃描 ${w.N} 種起點）；下圖以最接近的起點 ${w.first || "—"} 分組`}
      </p>
      <Bars labels={w.rows.map((r) => `第 ${r.k} 片`)} values={w.rows.map((r) => r.p * 100)} yTitle="不良率 (%)" label="擦拭後各片不良率" testid="wipe-chart" />
      <Legend>
        長條為不良率（%）；平均：{w.rows.map((r) => `第 ${r.k} 片 ${fmt(r.mean, 2)}`).join("、")}
      </Legend>
    </div>
  );
}

function AlignCard(props: { x: DeepExt; setBoard: (b: string) => void }) {
  const a = props.x.align;
  const [k, setK] = useState(40);
  if (!a.rows.length)
    return (
      <div className="card" data-testid="align">
        <div className="card-head">
          <h2>對位分解</h2>
        </div>
        <Na testid="align-na">需要 X/Y 座標與 X/Y 偏移欄位才能分解</Na>
      </div>
    );
  const cur = a.rows.find((r) => r.board === a.board) || null;
  return (
    <div className="card" data-testid="align">
      <div className="card-head">
        <h2>對位分解</h2>
        <div className="charts">
          <Sel label="向量放大" value={String(k)} opts={[["20", "× 20"], ["40", "× 40"], ["80", "× 80"], ["150", "× 150"]]} set={(v) => setK(Number(v))} />
        </div>
      </div>
      <div className="vstack">
        <div>
          {cur && !cur.noCoords && a.vec.length ? (
            <>
              <p className="small" data-testid="align-summary">
                {cur.board} 平移 ({fmt(cur.tx, 1)}, {fmt(cur.ty, 1)}) µm · 旋轉 {fmt(cur.thDeg, 3)}° · 伸縮 {fmt(cur.ex * 1000, 0)}/{fmt(cur.ey * 1000, 0)} ppm · 殘差 {fmt(cur.resid, 1)} µm
              </p>
              <Vectors pts={a.vec} k={k / 1000} main={{ x: cur.xc, y: cur.yc, dx: cur.tx, dy: cur.ty }} label={`${cur.board} 偏移向量圖`} testid="align-vec" />
              <Legend>箭頭為偏移 × {k}，粗箭頭為整板平移，紅色為超出偏移規格</Legend>
            </>
          ) : (
            <Na testid="align-vec-na">缺實際 X/Y 座標，只計算整板平移；無法繪製偏移向量圖</Na>
          )}
        </div>
        <div className="scroll">
          <table aria-label="各板對位分解" data-testid="align-tbl">
            <thead>
              <tr>
                <th>板</th>
                <th className="num">平移 X</th>
                <th className="num">平移 Y</th>
                <th className="num">旋轉 °</th>
                <th className="num">伸縮 X/Y ppm</th>
                <th>判讀</th>
              </tr>
            </thead>
            <tbody>
              {a.rows.map((r) => (
                <tr key={r.board} className={r.board === a.board ? "sel" : ""} data-tags={r.tags.length}>
                  <th scope="row">
                    <button type="button" className="link" aria-pressed={r.board === a.board} onClick={() => props.setBoard(r.board)}>
                      {r.board}
                    </button>
                  </th>
                  <td className="num">{fmt(r.tx, 1)}</td>
                  <td className="num">{fmt(r.ty, 1)}</td>
                  <td className="num">{fmt(r.thDeg, 3)}</td>
                  <td className="num">
                    {fmt(r.ex * 1000, 0)} / {fmt(r.ey * 1000, 0)}
                  </td>
                  <td>{r.tags.length ? r.tags.map((t) => <span key={t} className="pill warn">{t}</span>) : <span className="pill ok">正常</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function LisaCard(props: { x: DeepExt; onPad?: OnPad }) {
  const l = props.x.lisa;
  if (!l.valid)
    return (
      <div className="card" data-testid="lisa">
        <div className="card-head">
          <h2>空間群聚（LISA）</h2>
        </div>
        <Na testid="lisa-na">{l.reason}</Na>
      </div>
    );
  return (
    <div className="card" data-testid="lisa">
      <div className="card-head">
        <h2>空間群聚（LISA）</h2>
        <span className="mute small">{l.comp ? "依元件中心座標" : "依焊墊座標"}</span>
      </div>
      <p className="small" data-testid="lisa-summary">
        <span className={"pill " + (l.sig ? "warn" : "ok")}>{l.sig ? `顯著空間群聚 (Z=${l.zScore})` : "空間隨機無群聚"}</span> Moran's I = {l.moranI} · Z = {l.zScore}
        {l.pPerm != null ? ` · 置換 p = ${l.pPerm}` : ""} · 熱點 {l.counts.HH} 處 · 冷點 {l.counts.LL} 處 · 空間離群 {l.counts.LH + l.counts.HL} 處
      </p>
      <Scatter xs={l.pts.map((p) => p.x)} ys={l.pts.map((p) => p.y)} cls={l.pts.map((p) => "q-" + p.quad.toLowerCase())} xLabel="X (mm)" yLabel="Y (mm)" label="LISA 空間群聚圖" testid="lisa-chart" ids={l.pts.map((p) => `${p.pad} · ${p.quad === "NS" ? "不顯著" : p.quad}`)} onPoint={props.onPad ? (i) => l.pts[i].pad && props.onPad!(null, l.pts[i].pad) : undefined} pointHint="點一下看這個位置的板面位置與數值" />
      <Legend>紅：熱點（高值群聚）· 藍：冷點（低值群聚）· 橘：空間離群 · 灰：不顯著。各點雙尾 p &lt; 0.05，未做多重比較校正，只標示位置{l.sig ? "" : "；整體未達顯著，標示點可能為隨機變異"}</Legend>
    </div>
  );
}

/** 雷達圖的白話結論：各條線離 100% 最遠多少，讓讀者知道重疊代表「都接近目標」 */
function radarSpread(series: { label: string; data: number[] }[]) {
  let worst = 0, who = "";
  for (const s of series) for (const v of s.data) if (Number.isFinite(v) && Math.abs(v - 100) > worst) { worst = Math.abs(v - 100); who = s.label; }
  if (!series.length) return "";
  return worst < 5 ? `各條線都在 100% ± ${fmt(worst, 1)}% 內，彼此差異小，線條重疊是正常的` : `離 100% 最遠的是 ${who}（差 ${fmt(worst, 1)}%）`;
}

/** 統計異常點的觸發規則改成中文（核心仍輸出原字串，匯出檔不變） */
const ruleText = (r: string) => (r === "OOC (超出規格或 |z|>3)" ? "超出規格或 |z| > 3" : r);

function RelCard(props: { x: DeepExt; kind: string; setKind: (k: string) => void; onPad?: OnPad }) {
  const r = props.x.rel;
  return (
    <div className="card" data-testid="rel">
      <div className="card-head">
        <h2>關係圖</h2>
        <div className="charts">
          <Sel label="圖型" value={props.kind} opts={[["specScatter", "規格散點（體積 × 高度）"], ["parallel", "平行座標"], ["radar", "雷達圖（體積／面積／高度）"]]} set={props.setKind} />
        </div>
      </div>
      {r.empty ? (
        <Na testid="rel-na">{r.empty.msg}</Na>
      ) : (
        <>
          <p className="small" data-testid="rel-summary">
            {r.sub}
            {r.msg ? " · " + r.msg : ""}
          </p>
          {r.kind === "specScatter" && (
            <>
              <Scatter xs={[...r.ok.map((p) => p[0]), ...r.bad.map((p) => p[0])]} ys={[...r.ok.map((p) => p[1]), ...r.bad.map((p) => p[1])]} hl={[...r.ok.map(() => false), ...r.bad.map(() => true)]} xLabel="體積 (%)" yLabel={`高度 (${METRICS.height.unit})`} label="體積與高度散佈圖" testid="rel-chart" ids={[...(r.okIds || []), ...(r.badIds || [])].map(([b, p]) => `${b} · ${p}`)} onPoint={props.onPad && (r.okIds || []).length === r.ok.length ? (i) => { const id = [...r.okIds, ...r.badIds][i]; if (id) props.onPad!(id[0], id[1]); } : undefined} pointHint="點一下開到這片板的這個焊墊" />
              <Legend>藍點為正常、紅點為不良</Legend>
            </>
          )}
          {r.kind === "parallel" && (
            <>
              <Parallel axes={r.dimLabels} series={r.series} label="體積、面積、高度平行座標圖" testid="rel-chart" />
              <Legend>每條線為一個焊墊；紅線為不良</Legend>
            </>
          )}
          {r.kind === "radar" && (
            <>
              <Radar axes={r.dimLabels} series={r.series} label="體積、面積、高度雷達圖" testid="rel-chart" />
              <p className="small" data-testid="radar-spread">{radarSpread(r.series)}</p>
              <Legend>
                {r.series.map((s, k) => (
                  <span key={s.label}>
                    <span className={"sw k" + ((k % 7) + 1)} />
                    {s.label}
                  </span>
                ))}
              </Legend>
            </>
          )}
        </>
      )}
    </div>
  );
}

function MorphCard(props: { x: DeepExt }) {
  const m = props.x.morph;
  const tone = (bad: boolean, warn: boolean) => (bad ? "ng" : warn ? "warn" : "ok");
  return (
    <div className="card" data-testid="morph">
      <div className="card-head">
        <h2>形貌指標</h2>
        {m.has && <span className="mute small">檢測 {m.nBm} 處間距、{m.nPk} 處拉尖</span>}
      </div>
      <p className="mute small">全板分析，不隨元件範圍變動</p>
      {!m.has ? (
        <Na testid="morph-na">此資料未包含 3D 形貌特徵欄位（橋接餘裕／脫模拉尖／共面性／覆蓋率）</Na>
      ) : (
        <>
          <div className="chips" data-testid="morph-kpi">
            <span className={"pill " + tone(m.minBm < 25, m.minBm < 35)}>最小橋接餘裕 {Number.isFinite(m.minBm) ? fmt(m.minBm, 1) + " %" : "—"}</span>
            <span className={"pill " + tone(m.maxPk > 35, m.maxPk > 25)}>最大脫模拉尖 {Number.isFinite(m.maxPk) ? fmt(m.maxPk, 1) + " µm" : "—"}</span>
            <span className="pill ok">平均共面性 {Number.isFinite(m.avgCp) ? fmt(m.avgCp, 1) + " µm" : "—"}</span>
            <span className={"pill " + (m.avgCv < 80 ? "warn" : "ok")}>平均覆蓋率 {Number.isFinite(m.avgCv) ? fmt(m.avgCv, 1) + " %" : "—"}</span>
          </div>
          {m.bad.length ? (
            <div className="scroll">
              <table aria-label="形貌風險焊墊" data-testid="morph-tbl">
                <thead>
                  <tr>
                    <th>板號</th>
                    <th>焊墊</th>
                    <th>群組</th>
                    <th className="num">橋接餘裕 %</th>
                    <th className="num">拉尖 µm</th>
                    <th className="num">共面性 µm</th>
                    <th className="num">覆蓋率 %</th>
                    <th>狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {m.bad.map((r, i) => (
                    <tr key={i}>
                      <td>{r.board}</td>
                      <td>{r.pad}</td>
                      <td>{r.group}</td>
                      <td className="num">{fmt(r.bm, 1)}</td>
                      <td className="num">{fmt(r.pk, 1)}</td>
                      <td className="num">{fmt(r.cp, 1)}</td>
                      <td className="num">{fmt(r.cv, 1)}</td>
                      <td>{(r.bm != null && r.bm < 25) || (r.pk != null && r.pk > 35) ? <span className="pill ng">高風險</span> : <span className="pill warn">注意</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="small mute">全批焊墊形貌特徵都在標準內（沒有橋接餘裕 &lt; 35% 或拉尖 &gt; 25 µm）。</p>
          )}
        </>
      )}
    </div>
  );
}

function PauseCard(props: { x: DeepExt }) {
  const p = props.x.pause;
  return (
    <div className="card" data-testid="pause">
      <div className="card-head">
        <h2>停線時效與鋼板壽命</h2>
        {p.applicable && p.has && <span className="mute small">共 {p.events.length} 次停線（≥ 15 分）· 建議靜置上限 ≤ {p.safe} 分鐘</span>}
      </div>
      {!p.applicable ? (
        <Na testid="pause-na">{p.reason || "無足夠時間戳記資料"}</Na>
      ) : !p.has ? (
        <p className="small" data-testid="pause-none">
          <span className="pill ok">連續生產</span> 本批印刷沒有超過 15 分鐘的停線。
        </p>
      ) : (
        <>
          <p className="small" data-testid="pause-summary">
            <span className={"pill " + ((p.drop ?? 0) > 8 ? "ng" : "ok")}>{(p.drop ?? 0) > 8 ? `首片平均體積下降 ${p.drop}%` : "停線影響輕微"}</span> 建議鋼板靜置上限 ≤ {p.safe} 分鐘 · 處置：{p.action}
          </p>
          <div className="scroll">
            <table aria-label="停線事件" data-testid="pause-tbl">
              <thead>
                <tr>
                  <th>事件</th>
                  <th>停線前最後板</th>
                  <th className="num">停線間隔（分）</th>
                  <th>停線後第一板</th>
                  <th>處置</th>
                </tr>
              </thead>
              <tbody>
                {p.events.map((e, i) => (
                  <tr key={i}>
                    <td>#{i + 1}</td>
                    <td>{e.prev}</td>
                    <td className="num">{e.min}</td>
                    <td>{e.post}</td>
                    <td>{e.min > (p.safe ?? Infinity) ? <span className="pill warn">需溶劑擦拭</span> : <span className="pill ok">常態印刷</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

/** 第 3 層：統計異常點清單與板號×元件群組不良矩陣 */
export function StatsCards(props: { s: StatsList; onBoard: (b: string) => void }) {
  const { s } = props;
  return (
    <>
      <div className="card" data-testid="stats">
        <div className="card-head">
          <h2>統計異常點</h2>
          <span className="mute small">共 {s.total} 個</span>
        </div>
        {s.total === 0 ? (
          <p className="mute small">沒有統計異常點（沒有超出管制界限、偏移、漂移或 |z| ≥ 4 的點）</p>
        ) : (
          <div className="scroll">
            <table aria-label="統計異常點" data-testid="stats-tbl">
              <thead>
                <tr>
                  <th>板號</th>
                  <th>位號</th>
                  <th>焊墊</th>
                  <th>元件群組</th>
                  <th>量測項目</th>
                  <th className="num">實測值</th>
                  <th className="num">中心值</th>
                  <th className="num">標準差</th>
                  <th className="num">Z</th>
                  <th>觸發規則</th>
                </tr>
              </thead>
              <tbody>
                {s.list.map((d, i) => (
                  <tr key={i}>
                    <td>
                      <button type="button" className="link" onClick={() => props.onBoard(d.board)}>
                        {d.board}
                      </button>
                    </td>
                    <td>{d.refdes}</td>
                    <td>{d.pad}</td>
                    <td>{d.group}</td>
                    <td>{short(d.metric)}</td>
                    <td className="num">{fmt(d.value, 2)}</td>
                    <td className="num">{fmt(d.mean, 2)}</td>
                    <td className="num">{fmt(d.sd, 2)}</td>
                    <td className="num">{fmt(d.z, 2)}</td>
                    <td>
                      <span className="pill warn">{ruleText(d.rule)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {s.total > s.list.length && <p className="mute small">只列前 {s.list.length} 筆</p>}
          </div>
        )}
      </div>
      <div className="card" data-testid="pfm">
        <div className="card-head">
          <h2>板號 × 元件群組不良矩陣</h2>
          <span className="mute small">
            全體不良率 {(s.pfm.rate * 100).toFixed(2)}%（{s.pfm.totalD} / {s.pfm.totalN}）
          </span>
        </div>
        <p className="mute small">全板分析，不隨元件範圍變動</p>
        <div className="scroll">
          <table aria-label="板號與元件群組不良矩陣" data-testid="pfm-tbl">
            <thead>
              <tr>
                <th>板號</th>
                <th className="num">總數</th>
                <th className="num">不良數</th>
                <th className="num">不良率</th>
                {s.pfm.groups.map((g) => (
                  <th key={g} className="num">
                    {g}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.pfm.boards.map((b) => (
                <tr key={b.board}>
                  <th scope="row">{b.board}</th>
                  <td className="num">{b.total}</td>
                  <td className="num">{b.defects > 0 ? <span className="pill warn">{b.defects}</span> : b.defects}</td>
                  <td className="num">{(b.rate * 100).toFixed(1)}%</td>
                  {b.cells.map((c, i) => (
                    <td key={i} className="num">
                      {c.d > 0 ? <span className="pill warn">{`${c.d}/${c.n}`}</span> : `${c.d}/${c.n}`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">總計</th>
                <td className="num">{s.pfm.totalN}</td>
                <td className="num">{s.pfm.totalD}</td>
                <td className="num">{(s.pfm.rate * 100).toFixed(1)}%</td>
                {s.pfm.groupTotals.map((g, i) => (
                  <td key={i} className="num">
                    {g.d}/{g.n}（{(g.rate * 100).toFixed(1)}%）
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </>
  );
}
