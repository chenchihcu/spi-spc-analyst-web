/* 展示層：第 2 層「單項分析」——管制圖、製程能力與分布 */
import { useMemo, useState, useEffect } from "react";
import type { ReactNode } from "react";
import type { MetricSummary } from "../app/overview.mts";
import { cpkBand } from "../app/overview.mts";
import type { ItemView, ChartKind } from "../app/item.mts";
import { boardList, ctlReading, isChartKind, CHART_KINDS } from "../app/item.mts";
import type { ControlExt, IssueExt, CapExt, NonNormalView, NonNormalMode, Run, Scope, ItemPick } from "./engine.mjs";
import type { BoardLink } from "./charts.tsx";
import { LinkCtx, Scatter, Boxes, Legend, Bars, LineLimit, useFitWidth, niceTicks, yTickN } from "./charts.tsx";
import { textWidth } from "../app/ticks.mts";
import { PANEL_HINT } from "../app/spot.mts";
import { NonNormalCard } from "./nonnormal-card.tsx";
import { useCalc } from "./use-calc.tsx";
import { fmtPEq, fmt, fmtInt } from "../app/format.mts";
import { ZoomBar, ChartSvg, AcfCard, T2Card, rollLevel } from "./control-chart.tsx";
import { OverlapCard, specNum, boardShare } from "./diag-cards.tsx";
import { Tile } from "./overview-page.tsx";

/* ── 第 2 層「項目」 ─────────────────────────────────────────── */

export function ItemPage(props: {
  item: ItemView;
  ext: ControlExt | null;
  issx: IssueExt | null;
  capx: CapExt | null;
  nonNormal: NonNormalView | null;
  nnMode: NonNormalMode;
  setNnMode: (m: NonNormalMode) => void;
  boxBy: string;
  setBoxBy: (b: string) => void;
  win: number;
  setWin: (w: number) => void;
  dims: string;
  setDims: (d: string) => void;
  metrics: MetricSummary[];
  setMetric: (m: string) => void;
  setChart: (c: ChartKind) => void;
  setPad: (p: string | null) => void;
  onGroup: (g: string) => void;
  onBoard: (b: string) => void;
  onPad: (k: string) => void;
  bins?: BinsOf;
  onBoardPad?: (board: string, pad: string) => void;
}) {
  const { item } = props;
  const nOut = item.main.pts.filter((p) => p.out).length, nPat = item.main.pts.filter((p) => p.flagged && !p.out).length;
  const flagged2 = item.second ? item.second.pts.filter((p) => p.flagged).length : 0;
  // 板序連動：管制圖、滑動視窗 Ppk、T² 共用「指到的板」與「放大範圍」；板序換了（換管制圖或焊墊）就取消放大
  const boardOrder = useMemo(() => item.main.pts.map((p) => p.lab), [item.main]);
  const orderKey = boardOrder.join("\u0001");
  const [hoverLab, setHoverLab] = useState<string | null>(null);
  const [zoom, setZoom] = useState<{ key: string; r: [number, number] } | null>(null);
  const link = useMemo<BoardLink>(
    () => ({ lab: hoverLab, setLab: setHoverLab, range: zoom && zoom.key === orderKey ? zoom.r : null, setRange: (r) => setZoom(r ? { key: orderKey, r } : null), order: new Map(boardOrder.map((b, i) => [b, i])) }),
    [hoverLab, zoom, orderKey, boardOrder],
  );
  return (
    <LinkCtx.Provider value={link}>
    <section className="page l2" aria-labelledby="h-l2">
      <h1 id="h-l2" className="sr">
        2 單項分析
      </h1>
      <div className="tabs" role="tablist" aria-label="量測項目">
        {props.metrics.map((m) => (
          <button key={m.key} type="button" role="tab" aria-selected={item.metric === m.key} className={"tab" + (item.metric === m.key ? " on" : "")} onClick={() => props.setMetric(m.key)}>
            {m.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>
            {item.chart === "p" ? item.main.title : `${item.main.title} · ${item.label}`}
          </h2>
          <span className="charts">
            <label>
              管制圖
              <select value={item.chart} onChange={(e) => isChartKind(e.target.value) && props.setChart(e.target.value)}>
                {CHART_KINDS.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            {item.chart === "imr" && (
              <label>
                焊墊
                <select value={item.pad ?? ""} onChange={(e) => props.setPad(e.target.value || null)}>
                  {item.pads.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            )}
          </span>
        </div>
        {item.rejected && <p className="note">無法判定：{item.reason}</p>}
        {!item.rejected && item.warning && <p className="note">{item.warning}</p>}
        {!item.rejected && item.main.pts.length > 0 && (
          <p className="small" data-testid="ctl-reading">
            {ctlReading(item.main, item.second)}
          </p>
        )}
        <ZoomBar order={boardOrder} />
        <ChartSvg panel={item.main} testid="ctl-main" onPoint={props.onBoard} rules={item.rules} brush />
        {item.second && (
          <>
            <h3 className="sub">{item.second.title}</h3>
            <ChartSvg panel={item.second} testid="ctl-second" small brush />
          </>
        )}
        <p className="legend">
          {item.main.names ? (
            <>
              <span className="ln" /> {item.main.names[0]}（向上累積） <span className="ln v2" /> {item.main.names[1]}（向下累積）
            </>
          ) : (
            <>
              <span className="ln" /> 量測值
            </>
          )}{" "}
          <span className="ln cl" /> 中心線 <span className="ln lim" /> 管制界限 <span className="pt" /> 超出界限（{nOut} 點{flagged2 ? `；${item.second!.title.split("（")[0]}超出界限 ${flagged2} 點` : ""}）
          {nPat > 0 && (
            <>
              <span className="pt pat" /> 在界限內，但排列有規律（{nPat} 點）
            </>
          )}
          <span className="mute">· 單位 {item.main.unit}</span>
        </p>
      </div>

      <div className="two">
        <div className="card">
          <div className="card-head">
            <h2>判異規則</h2>
            <span className="mute small">本圖適用 {item.rulesApplied} 條</span>
          </div>
          {item.rejected ? (
            <p className="mute">無法判定：{item.reason}</p>
          ) : item.rules.length === 0 ? (
            <p data-testid="rules-none">{item.rulesApplied} 條判異規則都沒有觸發</p>
          ) : (
            <ul className="rules">
              {item.rules.map((r) => (
                <li key={r.id} data-rule={r.id}>
                  <span className={"dot " + r.level} aria-label={r.level === "ng" ? "觸發" : "警示"} />
                  <b>{r.name}</b>
                  <span className="mute small">{boardList(r.boards)}</span>
                  <span className="hint">{r.hint}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <CapPanel item={item} />
      </div>
      {item.cap && item.cap.groups.length > 1 && <CapGroupTable item={item} onGroup={props.onGroup} />}

      <div className="two">
        <DistPanel item={item} bins={props.bins} onBoardPad={props.onBoardPad} />
        <GroupPanel item={item} onGroup={props.onGroup} />
      </div>

      {props.issx && <OverlapCard o={props.issx.overlap} onBoard={props.onBoard} />}

      {props.capx && <CapExtCards x={props.capx} nonNormal={<NonNormalCard r={props.nonNormal} mode={props.nnMode} setMode={props.setNnMode} mixed={!!item.cap && item.cap.groups.length > 1} adP={props.capx.normal.adP} />} item={item} boxBy={props.boxBy} setBoxBy={props.setBoxBy} win={props.win} setWin={props.setWin} onBoard={props.onBoard} onPad={props.onPad} />}

      {props.ext && (
        <div className="vstack">
          <AcfCard ext={props.ext} label={item.label} />
          <T2Card ext={props.ext} dims={props.dims} setDims={props.setDims} onBoard={props.onBoard} />
        </div>
      )}
    </section>
    </LinkCtx.Provider>
  );
}

const BOX_BY: readonly [string, string][] = [
  ["board", "依板"],
  ["group", "依元件群組"],
  ["pad", "依焊墊（前 30 個）"],
];
const ZONE: Record<string, [string, string]> = { healthy: ["健康", "z-ok"], offCenter: ["偏心可調回", "z-warn"], highVar: ["變異過大", "z-acc"], both: ["雙重失控", "bad"] };

/** 四象限圖的 Ppk＝1.33 曲線：Pp＝1.33 ÷ (1 − |Ca|)，與點的綠色判定同一條界線 */
const ppkCurve = (xLim: number, yMax: number) => Array.from({ length: 2 * xLim + 1 }, (_, i) => i - xLim).filter((ca) => Math.abs(ca) < 100).map((ca) => ({ x: ca, y: 1.33 / (1 - Math.abs(ca) / 100) })).filter((p) => p.y <= yMax);
/** 名稱很多時只列前 8 個，其餘寫個數 */
const nameList = (a: string[]) => a.slice(0, 8).join("、") + (a.length > 8 ? ` 等 ${a.length} 個` : "");

/** 製程能力延伸：常態機率圖、盒鬚圖、焊墊 Ppk 排行、分側 PPM／DPMO、Ca–Pp 四象限、滑動視窗 Ppk（與現行版「製程能力」頁同一組函式） */
function CapExtCards(props: { x: CapExt; nonNormal: ReactNode; item: ItemView; boxBy: string; setBoxBy: (b: string) => void; win: number; setWin: (w: number) => void; onBoard: (b: string) => void; onPad: (k: string) => void }) {
  const { x, item } = props;
  const nm = x.normal;
  const zs = x.qq.map((p) => p.z), vs = x.qq.map((p) => p.v);
  // 橫軸至少 ±3.6；筆數多時最外側的點超過 3.6，範圍跟著放大，點才不會畫到框外
  const zMax = Math.max(3.6, ...zs.filter(Number.isFinite).map((z) => Math.abs(z) + 0.1)), zl = zMax - 0.1;
  // 參考線只畫到資料的上下範圍，斜率大時兩端才不會穿出框外
  const vf = vs.filter(Number.isFinite), sdOk = nm.sd > 0, zA = sdOk ? Math.max(-zl, (Math.min(...vf) - nm.mean) / nm.sd) : -zl, zB = sdOk ? Math.min(zl, (Math.max(...vf) - nm.mean) / nm.sd) : zl;
  const valid = x.cacp.pts.filter((p) => !p.zeroVar && p.cp != null);
  const yMax = x.cacp.softYMax || 3.5;
  const xLim = Math.min(150, Math.ceil(Math.max(40, ...valid.map((p) => Math.abs(p.ca))) / 10) * 10);
  const roll = x.roll;
  return (
    <>
      <div className="vstack">
        <div className="card" data-testid="qq">
          <div className="card-head">
            <h2>常態機率圖</h2>
          </div>
          <p className="small" data-testid="qq-summary">
            {nm.mixed
              ? "元件群組混合，常態性不具意義；請選單一群組"
              : `AD ${nm.adSampled ? `（抽樣 n=${nm.adSampled}）` : ""}p ${fmtPEq(nm.adP)}，${nm.adText}${Number.isFinite(nm.swW) ? `；SW W ${fmt(nm.swW, 4)}，p ${fmtPEq(nm.swP)}` : nm.swReason ? `；SW：${nm.swReason}` : ""}`}
          </p>
          <Scatter xs={zs} ys={vs} xLabel="理論常態分位數 z" yLabel={`${item.label}（${item.unit}）`} label={`${item.label} 常態機率圖`} line={[zA, nm.mean + zA * nm.sd, zB, nm.mean + zB * nm.sd]} xRange={[-zMax, zMax]} testid="qq-chart" />
        </div>
        {props.nonNormal}
        <div className="card" data-testid="box">
          <div className="card-head">
            <h2>盒鬚圖</h2>
            <span className="charts">
              <label>
                分組
                <select value={props.boxBy} onChange={(e) => props.setBoxBy(e.target.value)} aria-label="盒鬚圖分組">
                  {BOX_BY.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            </span>
          </div>
          <Boxes labels={x.box.map((b) => b.lab)} q={x.box.map((b) => [b.min, b.q1, b.med, b.q3, b.max])} hl={x.box.map((b) => b.out)} lsl={specNum(item.dist.spec, "lsl")} usl={specNum(item.dist.spec, "usl")} yTitle={`${item.label}（${item.unit}）`} label={`${item.label} 盒鬚圖`} testid="box-chart" />
          <Legend>
            {x.boxBy === "board" ? "紅框是 X̄ 圖越界的板" : x.boxBySpec ? (x.boxTotal > x.box.length ? `列出 Ppk 最低的 ${x.box.length} 組（共 ${x.boxTotal} 組），由低到高` : `${x.box.length} 組，依 Ppk 由低到高`) : x.boxTotal > x.box.length ? `沒有規格，依資料順序列前 ${x.box.length} 組（共 ${x.boxTotal} 組）` : `${x.box.length} 組`}
            {specNum(item.dist.spec, "lsl") != null || specNum(item.dist.spec, "usl") != null ? "；紅虛線是規格上下限" : ""}；單位 {item.unit}
          </Legend>
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="padcpk">
          <div className="card-head">
            <h2>焊墊 Ppk 排行</h2>
          </div>
          <p className="small" data-testid="padcpk-summary">
            {x.padCpk.total} 個焊墊位置中 {x.padCpk.below133} 個低於 1.33（列出最差 {x.padCpk.top.length} 個）
          </p>
          {x.padCpk.merged && <p className="note small" data-testid="padcpk-merged">有子板不到 5 片，各子板的同名焊墊合併計算，看不出單一位置的差異</p>}
          <p className="mute small">Ppk 用每個焊墊跨板的整體標準差計算</p>
          <Bars labels={x.padCpk.top.map((p) => p.pad)} values={x.padCpk.top.map((p) => p.cpk)} tones={x.padCpk.top.map((p) => (p.cpk < 1 ? "bad" : p.cpk < 1.33 ? "z-warn" : "z-ok"))} ref={[1, 1.33]} refLabels={["下限 1.00", "目標 1.33"]} refKinds={["lim", "ref"]} valueLabels yTitle="Ppk" xTitle="焊墊" label={`${item.label} 焊墊 Ppk 排行`} testid="padcpk-chart" onBar={props.onPad} onBarHint={"點一下看這個焊墊的板面位置與數值" + (x.padCpk.merged ? PANEL_HINT : "")} />
        </div>
        <div className="card" data-testid="sided">
          <div className="card-head">
            <h2>雙邊規格分側 PPM／DPMO</h2>
          </div>
          <div className="tiles">
            <Tile label="低於下限 PPM">{x.sided.belowLslPpm}</Tile>
            <Tile label="高於上限 PPM">{x.sided.aboveUslPpm}</Tile>
            <Tile label="超規焊墊合計 PPM">{x.sided.eventDpmo}</Tile>
            <Tile label="有超規焊墊的板（每百萬片）">{x.sided.boardDpmo}</Tile>
          </div>
          {boardShare(x.sided.boardDpmo) && <p className="small" data-testid="sided-board">{boardShare(x.sided.boardDpmo)}</p>}
          {x.sided.note && <p className="mute small">{x.sided.note}</p>}
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="cacp">
          <div className="card-head">
            <h2>製程能力四象限圖</h2>
          </div>
          {x.cacp.insufficient ? (
            <p className="mute">{x.cacp.reason || "無法繪製四象限圖"}</p>
          ) : (
            <>
              <p className="small" data-testid="cacp-summary">
                {x.cacp.pts.length} 個{x.cacpUnit}：健康 {x.cacp.counts.healthy}、偏心可調回 {x.cacp.counts.offCenter}、變異過大 {x.cacp.counts.highVar}、雙重失控 {x.cacp.counts.both}
                {x.cacp.counts.zeroVar ? `；另有 ${x.cacp.counts.zeroVar} 個${x.cacpUnit}變異為零，沒有畫` : ""}
                {x.cacp.noSpec ? `；另有 ${x.cacp.noSpec} 個${x.cacpUnit}沒有單一的雙邊規格，沒有畫` : ""}
              </p>
              <Scatter
                xs={valid.map((p) => Math.max(-xLim, Math.min(xLim, p.ca)))}
                ys={valid.map((p) => Math.min(yMax, p.cp as number))}
                cls={valid.map((p) => (ZONE[p.zone] || ["", "dot"])[1])}
                names={valid.map((p) => p.label || p.key)}
                ids={valid.map((p) => p.label || p.key)}
                paths={[{ pts: ppkCurve(xLim, yMax), cls: "ref", under: true }]}
                xLabel="準度偏移 Ca (%)"
                yLabel="精密度 Pp"
                label="製程能力四象限圖"
                refY={1.33}
                refYLabel="Pp 1.33"
                refXs={[-25, 25]}
                refXLabels={["Ca −25%", "Ca +25%"]}
                xRange={[-xLim, xLim]}
                yRange={[0, yMax]}
                testid="cacp-chart"
              />
              <Legend>綠＝Ppk 1.33 以上（在灰曲線上方，可以落在 Ca ±25% 線外）；黃＝Pp 1.33 以上、Ppk 不到 1.33，偏心可調回；藍＝Pp 不到 1.33、Ca 在 ±25% 內，變異過大；紅＝Pp 不到 1.33、Ca 超出 ±25%，雙重失控；Pp 用整體標準差計算</Legend>
            </>
          )}
        </div>
        <div className="card" data-testid="roll">
          <div className="card-head">
            <h2>滑動視窗 Ppk 趨勢</h2>
            <span className="charts">
              <label>
                視窗
                <select value={props.win} onChange={(e) => props.setWin(Number(e.target.value))} aria-label="滑動視窗板數">
                  {[3, 5, 7, 10].map((k) => (
                    <option key={k} value={k}>
                      {k} 板
                    </option>
                  ))}
                </select>
              </label>
            </span>
          </div>
          {roll.insufficient ? (
            <p className="mute">{roll.reason || "板數不足，無法計算滑動 Ppk"}</p>
          ) : (
            <>
              <p className="small" data-testid="roll-level">
                <b>{rollLevel(roll.pts.map((p) => p.cpk))}</b>
              </p>
              <p className="small" data-testid="roll-summary">
                視窗 {roll.windowSize} 板
                {roll.slope != null ? (roll.slope < -0.02 ? `，衰退斜率 ${fmt(roll.slope, 3)}／板` : roll.slope > 0.02 ? `，上升斜率 +${fmt(roll.slope, 3)}／板` : "，趨勢平穩") : ""}
                {roll.downgraded ? "（總板數少於所選視窗，已自動調整）" : ""}
              </p>
              {roll.byGroup && (
                <p className="small" data-testid="roll-group">
                  逐群組計算，每個視窗取最差的群組：{nameList([...new Set(roll.pts.flatMap((p) => p.group || []))])}
                  {roll.noSpec?.length ? `；${nameList(roll.noSpec)} 沒有雙邊規格，沒有列入` : ""}
                  {roll.few ? `；另有 ${roll.few} 個群組每個視窗都不到 10 筆，沒有列入` : ""}
                </p>
              )}
              <LineLimit labels={roll.pts.map((p) => p.lab)} values={roll.pts.map((p) => (p.cpk == null ? NaN : p.cpk))} center={1.33} centerLabel="目標 1.33" limit={roll.pts.map(() => 1)} limitLabel="下限 1.00" flag={roll.pts.map((p) => p.cpk != null && p.cpk < 1)} yTitle="Ppk" xTitle="板號（滑動視窗末板）" label="滑動視窗 Ppk" testid="roll-chart" digits={2} onPoint={props.onBoard} link />
              <Legend>藍線是各視窗的 Ppk（{roll.byGroup ? "視窗內最差群組，用該群組的整體標準差計算" : "用視窗內全部資料的整體標準差計算"}），紅點低於 1.00；灰線是目標 1.33，紅虛線是下限 1.00</Legend>
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** 直方圖點長條時要用的回合、範圍與項目 */
export interface BinsOf { run: Run; scope: Scope; pick: ItemPick }

function CapPanel(props: { item: ItemView }) {
  const c = props.item.cap;
  const stable = props.item.stable;
  return (
    <div className="card">
      <div className="card-head">
        <h2>製程能力</h2>
        {c && c.worst && <span className="mute small">取自最差群組 {c.worst}</span>}
      </div>
      {!c && <p className="mute">沒有規格，無法計算</p>}
      {c && (
        <>
          <table className="kv" aria-label="製程能力">
            <tbody>
              <tr>
                <th>Cpk</th>
                <td className={"num cpk " + cpkBand(c.cpk)} data-testid="cap-cpk">
                  {fmt(c.cpk)}
                  {Number.isFinite(c.ci[0]) && <span className="mute small">（95% 信賴區間 {fmt(c.ci[0])}–{fmt(c.ci[1])}）</span>}
                </td>
              </tr>
              <tr>
                <th>Cp</th>
                <td className="num">{fmt(c.cp)}</td>
              </tr>
              <tr>
                <th>Ppk</th>
                <td className="num" data-testid="cap-ppk">
                  {fmt(c.ppk)}
                </td>
              </tr>
              <tr>
                <th>Pp</th>
                <td className="num">{fmt(c.pp)}</td>
              </tr>
              <tr>
                <th>實際超規 PPM</th>
                <td className="num">{fmtInt(c.ppmObs)}</td>
              </tr>
              <tr>
                <th>預估超規 PPM（常態）</th>
                <td className="num">{fmtInt(c.ppmExp)}</td>
              </tr>
              <tr>
                <th>樣本</th>
                <td className="num">
                  {fmtInt(c.n)} 筆焊墊{Number.isFinite(c.boards) ? `、${fmtInt(c.boards)} 片板` : ""}
                </td>
              </tr>
            </tbody>
          </table>
          {c.reason && <p className="note">{c.reason}</p>}
          <p className="small" data-testid="stable">
            管制狀態：{stable == null ? "無法判定" : stable ? "穩定（X̄ 圖判異規則未觸發）" : "不穩定（X̄ 圖有判異點），能力數字僅供參考"}
          </p>
        </>
      )}
      {props.item.unitMismatch && <p className="note">規格與量測值相差過大，可能單位不一致</p>}
    </div>
  );
}

function CapGroupTable(props: { item: ItemView; onGroup: (g: string) => void }) {
  const c = props.item.cap;
  if (!c || c.groups.length <= 1) return null;
  return (
    <div className="card" data-testid="cap-groups">
      <div className="card-head">
        <h2>各元件群組能力</h2>
        <span className="mute small">{c.groups.length} 個群組</span>
      </div>
      <div className="scroll">
        <table aria-label="各元件群組能力">
          <thead>
            <tr>
              <th>元件群組</th>
              <th className="num">n</th>
              <th className="num">Cpk</th>
              <th className="num">Ppk</th>
              <th className="num">超規 PPM</th>
            </tr>
          </thead>
          <tbody>
            {c.groups.map((g) => (
              <tr key={g.g}>
                <th scope="row">
                  <button type="button" className="link" onClick={() => props.onGroup(g.g)}>
                    {g.g}
                  </button>
                </th>
                <td className="num">{fmtInt(g.n)}</td>
                <td className={"num cpk " + cpkBand(g.cpk)}>{fmt(g.cpk)}</td>
                <td className="num">{fmt(g.ppk ?? NaN)}</td>
                <td className="num">{fmtInt(g.ppmObs ?? NaN)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DistPanel(props: { item: ItemView; bins?: BinsOf; onBoardPad?: (board: string, pad: string) => void }) {
  const d = props.item.dist;
  // 點長條列出落在這個區間的量測列（標準 I11）；換項目或範圍（分箱改變）就收起
  const binKey = `${props.item.metric}|${d.n}|${d.bins.length}|${d.bins[0] ? d.bins[0].lo : ""}`;
  const [pickBin, setPickBin] = useState<{ key: string; i: number } | null>(null);
  const binSel = pickBin && pickBin.key === binKey ? pickBin.i : null;
  const { value: binRes, pending: binWait } = useCalc("computeBinRows", props.bins ? [props.bins.run] : [], binSel != null && props.bins ? [props.bins.scope, props.bins.pick, binSel] : null);
  const toggleBin = (i: number) => setPickBin(binSel === i ? null : { key: binKey, i });
  // 換項目或範圍時清掉選取；不清的話切回原項目，舊的區間清單會自己重開（#277 code-review）
  useEffect(() => {
    setPickBin((p) => (p && p.key !== binKey ? null : p));
  }, [binKey]);
  // 直方圖：座標寬＝容器寬（S1）；加橫軸數值與縱軸筆數刻度（A6）；規格線名稱寫在上緣，不與刻度擠在一起
  const [svgRef, W] = useFitWidth(420);
  const H = 240, L = 50, R = 14, T = 22, B = 30;
  const bins = d.bins;
  const first = bins[0], lastBin = bins[bins.length - 1];
  const sp = d.spec;
  const lsl = sp && typeof sp.lsl === "number" ? sp.lsl : NaN, usl = sp && typeof sp.usl === "number" ? sp.usl : NaN, tgt = sp && typeof sp.tgt === "number" ? sp.tgt : NaN;
  let x0 = first ? first.lo : 0, x1 = lastBin ? lastBin.hi : 1;
  const span = x1 - x0 || 1;
  for (const v of [lsl, usl]) if (Number.isFinite(v) && v > x0 - span && v < x1 + span) { x0 = Math.min(x0, v); x1 = Math.max(x1, v); }
  const ymax = Math.max(1, ...bins.map((b) => b.count), ...d.curve.map((c) => c.y));
  const x = (v: number) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R);
  const y = (v: number) => T + (1 - v / ymax) * (H - T - B);
  // 規格線名稱寫在上緣；目標名稱和 LSL／USL 名稱（依實際對齊方式算外框）間距 < 6px 時改寫在線右側的繪圖區內，不互相壓字（T4）
  const tagAnchor = (v: number) => (x(v) < L + 40 ? "start" : x(v) > W - R - 40 ? "end" : "middle");
  const tagBox = (v: number, name: string) => {
    const tw = textWidth(`${name} ${fmt(v, 1)}`), an = tagAnchor(v), a = an === "start" ? x(v) : an === "end" ? x(v) - tw : x(v) - tw / 2;
    return [a, a + tw] as const;
  };
  const shown = (v: number) => Number.isFinite(v) && v >= x0 && v <= x1;
  const near = (a: number, an: string, b: number, bn: string) => {
    if (!shown(a) || !shown(b)) return false;
    const p = tagBox(a, an), q = tagBox(b, bn);
    return p[0] < q[1] + 6 && q[0] < p[1] + 6;
  };
  const tgtLow = near(tgt, "目標", lsl, "LSL") || near(tgt, "目標", usl, "USL");
  const vline = (v: number, cls: string, name: string, low = false) =>
    shown(v) ? (
      <g className={cls}>
        <line x1={x(v)} x2={x(v)} y1={T} y2={H - B} />
        <text x={low ? x(v) + 4 : x(v)} y={low ? T + 12 : T - 6} textAnchor={low ? "start" : tagAnchor(v)}>
          {`${name} ${fmt(v, 1)}`}
        </text>
      </g>
    ) : null;
  const xt = niceTicks(x0, x1, Math.max(3, Math.min(8, Math.round((W - L - R) / 90))));
  const yt = niceTicks(0, ymax, yTickN(H - T - B));
  const normalNote = Number.isFinite(d.adP) ? (d.adP < 0.05 ? "偏離常態（AD p < 0.05）" : "未偏離常態（AD p ≥ 0.05）") : "樣本不足，無法檢定";
  // 與常態機率圖同一條件：多個元件群組且群組間差異明顯時，常態檢定看的是混合分布
  const mixed = props.item.groups.length > 1 && props.item.eta2 >= 0.06;
  return (
    <div className="card">
      <div className="card-head">
        <h2>分佈與常態檢定</h2>
        <span className="mute small">{fmtInt(d.n)} 筆</span>
      </div>
      {bins.length === 0 ? (
        <p className="mute">沒有資料</p>
      ) : (
        <svg ref={svgRef} className="hist" viewBox={`0 0 ${W} ${H}`} role={props.bins ? "group" : "img"} data-testid="hist" data-w={W} aria-label={`直方圖：${d.n} 筆，平均 ${fmt(d.mean)}`}>
          {yt.ticks.filter((v) => Number.isInteger(v)).map((v) => (
            <g key={"y" + v}>
              <line className="grid" x1={L} x2={W - R} y1={y(v)} y2={y(v)} />
              <text x={L - 5} y={y(v) + 4} textAnchor="end">{fmtInt(v)}</text>
            </g>
          ))}
          <text x={13} y={(T + H - B) / 2} textAnchor="middle" transform={`rotate(-90 13 ${(T + H - B) / 2})`}>筆數</text>
          {bins.map((b, i) => (
            <rect
              key={i}
              x={x(b.lo) + 1}
              width={Math.max(0, x(b.hi) - x(b.lo) - 2)}
              y={y(b.count)}
              height={H - B - y(b.count)}
              className={(props.bins && b.count ? "hit" : "") + (binSel === i ? " on" : "")}
              data-i={i}
              data-tip={`${fmt(b.lo, 1)}–${fmt(b.hi, 1)}\n${fmtInt(b.count)} 筆${props.bins && b.count ? "\n點一下列出這些焊墊" : ""}`}
              tabIndex={props.bins && b.count ? 0 : undefined}
              role={props.bins && b.count ? "button" : undefined}
              aria-label={props.bins && b.count ? `${fmt(b.lo, 1)}–${fmt(b.hi, 1)}，${fmtInt(b.count)} 筆，列出這些焊墊` : undefined}
              aria-pressed={props.bins && b.count ? binSel === i : undefined}
              onClick={props.bins && b.count ? () => toggleBin(i) : undefined}
              onKeyDown={props.bins && b.count ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleBin(i); } } : undefined}
            />
          ))}
          <line className="axis" x1={L} x2={W - R} y1={H - B} y2={H - B} />
          {xt.ticks.map((v) => (
            <text key={"x" + v} x={x(v)} y={H - B + 16} textAnchor="middle">{fmt(v, xt.digits)}</text>
          ))}
          {d.curve.length > 1 && <polyline className="curve" points={d.curve.map((c) => `${x(c.x).toFixed(1)},${y(c.y).toFixed(1)}`).join(" ")} />}
          {vline(lsl, "spec", "LSL")}
          {vline(usl, "spec", "USL")}
          {vline(tgt, "tgt", "目標", tgtLow)}
        </svg>
      )}
      {binWait && !binRes && <p className="mute small" role="status">計算這個區間的焊墊中…</p>}
      {binRes && (
        <div className="binlist" data-testid="hist-bin">
          <p className="zoombar small">
            <span>
              {fmt(binRes.lo, 1)}–{fmt(binRes.hi, 1)} {props.item.unit}：{fmtInt(binRes.total)} 筆{binRes.total > binRes.rows.length ? `，依數值列出前 ${binRes.rows.length} 筆` : "，依數值排序"}
            </span>
            <button type="button" className="link" onClick={() => setPickBin(null)}>
              收起
            </button>
          </p>
          <div className="scroll">
            <table aria-label="直方圖區間內的量測">
              <thead>
                <tr>
                  <th>板號</th>
                  <th>焊墊</th>
                  <th>元件群組</th>
                  <th className="num">{props.item.label}</th>
                </tr>
              </thead>
              <tbody>
                {binRes.rows.map((r, k) => (
                  <tr key={r.board + "|" + r.pad + "|" + k}>
                    <td>{r.board}</td>
                    <td>
                      {props.onBoardPad ? (
                        <button type="button" className="link" onClick={() => props.onBoardPad && props.onBoardPad(r.board, r.key ?? r.pad)}>
                          {r.pad}
                        </button>
                      ) : (
                        r.pad
                      )}
                    </td>
                    <td>{r.group}</td>
                    <td className="num">{fmt(r.v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <p className="small" data-testid="normal">
        常態檢定：{normalNote}
        {mixed ? `；目前含 ${props.item.groups.length} 個元件群組，分布是混在一起的，常態與否不具意義，請改選單一群組再看` : ""}
      </p>
      <p className="mute small">橫軸單位 {props.item.unit}；長條是筆數，曲線是常態近似</p>
      <dl className="stats">
        <dt>平均</dt>
        <dd>{fmt(d.mean)}</dd>
        <dt>σ</dt>
        <dd>{fmt(d.sd)}</dd>
        <dt>偏態</dt>
        <dd>{fmt(d.skew)}</dd>
        <dt>峰態</dt>
        <dd>{fmt(d.kurt)}</dd>
        <dt>AD A²</dt>
        <dd>
          {fmt(d.adA, 3)}（p {fmt(d.adP, 3)}）
        </dd>
        <dt>Shapiro-Wilk W</dt>
        <dd>
          {fmt(d.swW, 3)}（p {fmt(d.swP, 3)}）
        </dd>
      </dl>
    </div>
  );
}

function GroupPanel(props: { item: ItemView; onGroup: (g: string) => void }) {
  const { item } = props;
  const g = item.groups;
  if (g.length < 2) {
    return (
      <div className="card">
        <div className="card-head">
          <h2>各元件群組比較</h2>
        </div>
        <p className="mute">範圍內只有一個元件群組{g[0] ? `（${g[0].g}）` : ""}</p>
      </div>
    );
  }
  let lo = Infinity, hi = -Infinity;
  for (const r of g) { lo = Math.min(lo, r.mean - r.sd); hi = Math.max(hi, r.mean + r.sd); }
  if (!(hi > lo)) { hi = lo + 1; }
  const pos = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(1)}%`;
  return (
    <div className="card">
      <div className="card-head">
        <h2>各元件群組比較</h2>
        <span className="mute small" data-testid="eta2">
          群組間差異占總變異 {Number.isFinite(item.eta2) ? `${fmt(item.eta2 * 100, 1)} %` : "—"}（η²）
        </span>
      </div>
      <ul className="gbars" aria-label="各元件群組平均與標準差">
        {g.map((r) => (
          <li key={r.g}>
            <button type="button" className="link" onClick={() => props.onGroup(r.g)}>
              {r.g}
            </button>
            <span className="track">
              <span className="whisk" style={{ left: pos(r.mean - r.sd), width: `calc(${pos(r.mean + r.sd)} - ${pos(r.mean - r.sd)})` }} />
              <span className="mdot" style={{ left: pos(r.mean) }} />
            </span>
            <span className="num small">
              {fmt(r.mean, 1)} ± {fmt(r.sd, 1)}
              <span className="mute">（n={fmtInt(r.n)}）</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="legend">點為平均，橫線為 ±1σ，單位 {item.unit}</p>
    </div>
  );
}
