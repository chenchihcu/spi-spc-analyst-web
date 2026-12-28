/* 展示層：問題診斷——越界板對照、高度×面積、失效模式與多視角診斷 */
import type { IssueExt, FailureMode, StatsList, DiagCell } from "./engine.mjs";
import { METRICS } from "../domain/state.mjs";
import { Scatter, Legend, Boxes } from "./charts.tsx";
import { fmt } from "../app/format.mts";

/** 「每百萬片」換成白話：640,000 → 64% 的板至少有一個焊墊超規 */
export function boardShare(v: string) {
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && String(v).trim() !== "" ? `${fmt(n / 1e4, n % 1e4 === 0 ? 0 : 1)}% 的板至少有一個焊墊超出規格` : "";
}
export const specNum = (sp: { lsl?: unknown; usl?: unknown } | null | undefined, k: "lsl" | "usl") => (sp && typeof sp[k] === "number" && Number.isFinite(sp[k]) ? (sp[k] as number) : null);
export interface DiagSel {
  matrixBy: string;
  boxBy: string;
  factor: string;
}
const MATRIX_BY: readonly [string, string][] = [
  ["comp", "元件"],
  ["figure", "子板"],
  ["group", "群組"],
];
const DIAG_BOX_BY: readonly [string, string][] = [
  ["group", "群組"],
  ["figure", "子板"],
  ["comp", "元件"],
  ["stroke", "刮刀方向（實際資料）"],
];
const FACTORS: readonly [string, string][] = [
  ["pressure", "刮刀壓力"],
  ["speed", "印刷速度"],
  ["sep", "分離速度"],
];

function Pick(props: { label: string; value: string; opts: readonly [string, string][]; set: (v: string) => void }) {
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

/** X̄ 圖越界板與 P′ 圖越界板對照：兩張圖都抓到的板信心最高 */
export function OverlapCard(props: { o: IssueExt["overlap"]; onBoard: (b: string) => void }) {
  const row = (t: string, a: string[], tone: string, id: string) => (
    <div>
      <b className="small">{t}</b>
      <div className="chips" data-testid={id}>
        {a.length ? (
          a.map((b) => (
            <button key={b} type="button" className={"pill " + tone} onClick={() => props.onBoard(b)}>
              {b}
            </button>
          ))
        ) : (
          <span className="mute small">無</span>
        )}
      </div>
    </div>
  );
  return (
    <div className="card" data-testid="overlap">
      <div className="card-head">
        <h2>X̄ 越界板與 P′ 圖越界板</h2>
      </div>
      <div className="stack3">
        {row("兩張圖都抓到（高信心）", props.o.both, "ng", "ov-both")}
        {row(`只有 X̄ 圖異常：${METRICS[props.o.metric] ? METRICS[props.o.metric].short : props.o.metric}平均偏移但沒有超規`, props.o.xOnly, "warn", "ov-x")}
        {row("只有 P′ 圖越界：不良來自其他量測項目或局部焊墊", props.o.pOnly, "warn", "ov-p")}
      </div>
    </div>
  );
}

/** 高度×面積散佈圖：正常點與不良點（同一個比例抽樣） */
export function ScatterHACard(props: { sc: IssueExt["scatter"]; onPad?: (board: string | null, pad: string) => void }) {
  const sc = props.sc;
  const pts = [...sc.ok, ...sc.bad];
  const ids = [...(sc.okIds || []), ...(sc.badIds || [])];
  return (
    <div className="card" data-testid="scatter-ha">
      <div className="card-head">
        <h2>高度與面積散佈圖</h2>
      </div>
      {sc.n === 0 ? (
        <p className="mute">沒有同時有高度（已知單位）與面積的焊墊</p>
      ) : (
        <>
          <p className="small" data-testid="scatter-sub">
            {[sc.derived ? "機台體積由面積×高度計算，相關性不具佐證意義" : Number.isFinite(sc.rHA) ? `體積與高度×面積的組內 r＝${fmt(sc.rHA, 3)}` : "", sc.disclosure].filter(Boolean).join("；")}
          </p>
          <Scatter xs={pts.map((p) => p[0])} ys={pts.map((p) => p[1])} hl={pts.map((_, i) => i >= sc.ok.length)} xLabel="面積 (%)" yLabel={`高度 (${METRICS.height.unit})`} label="高度與面積散佈圖" testid="scatter-ha-chart" ids={ids.map(([b, p]) => `${b} · ${p}`)} onPoint={props.onPad && ids.length === pts.length ? (i) => props.onPad!(ids[i][0], ids[i][2] ?? ids[i][1]) : undefined} pointHint="點一下開到這片板的這個焊墊" />
          <Legend>紅點是不良焊墊</Legend>
        </>
      )}
    </div>
  );
}

const FM_TONE: Record<string, string> = { 可能: "ng", 證據矛盾: "warn", 待確認: "warn", 未見跡象: "ok", 資料不足: "" };

/** 失效模式交叉比對：各失效模式的判定、支持與矛盾的證據 */
export function FmCard(props: { fm: FailureMode[] }) {
  const act = props.fm.filter((m) => m.verdict === "可能" || m.verdict === "證據矛盾" || m.verdict === "待確認");
  const none = props.fm.filter((m) => m.verdict === "未見跡象"), lack = props.fm.filter((m) => m.verdict === "資料不足");
  return (
    <div className="card" data-testid="fm">
      <div className="card-head">
        <h2>失效模式交叉比對</h2>
      </div>
      {props.fm.length === 0 ? (
        <p className="mute">沒有可比對的失效模式</p>
      ) : (
        <>
          {act.length === 0 && <p className="mute">沒有任何失效模式出現證據</p>}
          {act.map((m) => (
            <details key={m.name} className="fm" data-verdict={m.verdict}>
              <summary>
                <span className={"pill " + FM_TONE[m.verdict]}>{m.verdict}</span> <b>{m.name}</b>
                {m.rules.length > 0 && <span className="mute small"> [{m.rules.join("、")}]</span>}
                <span className="mute small">
                  {m.dims.length ? `　支持面向：${m.dims.join("、")}` : ""}
                  {m.con ? `　矛盾 ${m.con} 項` : ""}
                </span>
              </summary>
              <p className="small">
                可能原因：{m.cause}
                {m.key ? `；必要面向：${m.key}` : ""}
              </p>
              <ul className="small">
                {m.evidence.map((e, i) => (
                  <li key={i}>
                    {e.ok ? "✓" : "✗"}（{e.kind}）<b>{e.d}</b>：{e.txt}
                    {e.ref.length ? ` #${e.ref.join("、#")}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {act.some((m) => m.evidence.some((e) => e.ref.length)) && <p className="mute small">#編號是「1 總覽」焦點問題的證據編號；範圍選全部元件時列得最完整</p>}
          <p className="mute small" data-testid="fm-rest">
            {none.length ? `未見跡象：${none.map((m) => m.name.split("（")[0]).join("、")}` : ""}
            {lack.length ? `${none.length ? "；" : ""}資料不足：${lack.map((m) => `${m.name.split("（")[0]}（${m.need}）`).join("、")}` : ""}
          </p>
        </>
      )}
    </div>
  );
}

/** 多視角診斷：統一滿寬板號 × 不良矩陣（板號為直列向下展開，附列／欄合計）、分層量測分布、製程因素與量測關聯 */
export function DiagCards(props: { x: IssueExt["diag"]; sel: DiagSel; setSel: (d: DiagSel) => void; onBoard: (b: string) => void; spec?: { lsl?: unknown; usl?: unknown } | null; unit?: string; pfm?: StatsList["pfm"] | null }) {
  const { x, sel, pfm } = props;
  const pct = (c: DiagCell | null) => (c == null ? "" : c.rate == null ? "—" : `${fmt(c.rate * 100, 1)}%`);
  const tone = (c: DiagCell | null) => (c == null || c.rate == null ? "" : c.rate > 0.05 ? "hbad" : c.rate > 0 ? "hwarn" : "");
  const entLabel = (MATRIX_BY.find((m) => m[0] === x.matrixBy) || ["", ""])[1];
  const moreEnts = x.entitiesTotal > x.matrix.length, moreBoards = x.boardsTotal > x.boards.length;
  return (
    <>
      <div className="card" data-testid="diag-matrix">
        <div className="card-head">
          <h2>板號 × 不良矩陣</h2>
          <span className="charts">
            <Pick label="矩陣分組" value={sel.matrixBy} opts={MATRIX_BY} set={(v) => props.setSel({ ...sel, matrixBy: v })} />
          </span>
        </div>
        <p className="mute small" data-testid="diag-matrix-sub">
          {x.boardsTotal} 板 × {x.entitiesTotal} 個{entLabel}
          {moreEnts ? `，列出不良焊墊最多的 ${x.matrix.length} 個` : `，依不良焊墊數由多到少排列`}
          {moreBoards ? `；板號只列前 ${x.boards.length} 片` : ""}；不良率＝不良焊墊／可判定焊墊
          {pfm ? ` · 全板不良率 ${(pfm.rate * 100).toFixed(2)}%（${pfm.totalD} / ${pfm.totalN}）` : ""}
        </p>
        {(moreEnts || moreBoards) && (
          <p className="small" data-testid="diag-matrix-note">
            「全部{entLabel}」兩欄和最下面的總計，包含沒有列出的{[moreEnts ? entLabel : "", moreBoards ? "板" : ""].filter(Boolean).join("和")}。
          </p>
        )}
        <div className="scroll">
          <table className="dmx" aria-label={`板號與${entLabel}不良矩陣`} data-testid="pfm-tbl">
            <thead>
              <tr>
                <th>板號</th>
                <th className="num">全部{entLabel} 不良／總數</th>
                <th className="num">全部{entLabel} 不良率</th>
                {x.matrix.map((r) => (
                  <th key={r.label} scope="col" className="num">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {x.boards.map((b, bi) => {
                const bt = x.boardTotals[bi];
                return (
                  <tr key={b}>
                    <th scope="row">
                      <button type="button" className="link" onClick={() => props.onBoard(b)}>
                        {b}
                      </button>
                    </th>
                    <td className="num">{bt.bad}/{bt.n}</td>
                    <td className={"num " + (bt.rate != null && bt.rate > 0.05 ? "hbad" : bt.rate != null && bt.rate > 0 ? "hwarn" : "")}>
                      {bt.rate == null ? "—" : `${fmt(bt.rate * 100, 1)}%`}
                    </td>
                    {x.matrix.map((r) => {
                      const c = r.cells[bi] ?? null;
                      return (
                        <td key={r.label} className={"num " + tone(c)} title={c ? `不良 ${c.bad}／可判定 ${c.n}；缺量測 ${c.missing}、無適用規格 ${c.noSpec}` : "沒有量測列"}>
                          {pct(c)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="sum">
                <th scope="row">總計</th>
                <td className="num">{x.total.bad}/{x.total.n}</td>
                <td className="num">{x.total.rate == null ? "—" : `${fmt(x.total.rate * 100, 1)}%`}</td>
                {x.matrix.map((r) => (
                  <td key={r.label} className="num">
                    {r.total.rate == null ? "—" : `${fmt(r.total.rate * 100, 1)}%`}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div className="vstack">
        <div className="card" data-testid="diag-box">
          <div className="card-head">
            <h2>分層量測分布</h2>
            <span className="charts">
              <Pick label="分層" value={sel.boxBy} opts={DIAG_BOX_BY} set={(v) => props.setSel({ ...sel, boxBy: v })} />
            </span>
          </div>
          <p className="mute small">
            排除 {x.missingBox} 筆（量測缺值 {x.missingMetric}
            {x.boxBy === "stroke" ? `、刮刀方向缺值 ${x.missingStroke}，不以奇偶板補值` : ""}）；鬚外點不代表不良
          </p>
          <Boxes labels={x.box.map((b) => b.label)} q={x.box.map((b) => [b.lo, b.q1, b.med, b.q3, b.hi])} lsl={specNum(props.spec, "lsl")} usl={specNum(props.spec, "usl")} yTitle={props.unit ? `量測值（${props.unit}）` : "量測值"} label="分層量測分布盒鬚圖" testid="diag-box-chart" />
          {(specNum(props.spec, "lsl") != null || specNum(props.spec, "usl") != null) && <Legend>紅虛線是規格上下限{props.unit ? `；單位 ${props.unit}` : ""}</Legend>}
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>分層</th>
                  <th className="num">焊墊</th>
                  <th className="num">板數</th>
                  <th className="num">中位數</th>
                  <th className="num">Q1–Q3</th>
                  <th className="num">鬚外點</th>
                </tr>
              </thead>
              <tbody>
                {x.box.map((b) => (
                  <tr key={b.label}>
                    <th scope="row">{b.label}</th>
                    <td className="num">{b.n}</td>
                    <td className="num">{b.boards}</td>
                    <td className="num">{fmt(b.med, 2)}</td>
                    <td className="num">
                      {fmt(b.q1, 2)}–{fmt(b.q3, 2)}
                    </td>
                    <td className="num">{b.out}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {x.boxBySpec && <p className="mute small">{x.boxTotal > x.box.length ? `列出 Ppk 最低的 ${x.box.length} 層（共 ${x.boxTotal} 層），由低到高` : "依 Ppk 由低到高排列"}</p>}
          {!x.boxBySpec && x.boxTotal > x.box.length && <p className="mute small">沒有規格，依資料順序列前 {x.box.length} 層（共 {x.boxTotal} 層）</p>}
        </div>
        <div className="card" data-testid="diag-factor">
          <div className="card-head">
            <h2>製程因素與量測關聯</h2>
            <span className="charts">
              <Pick label="因素" value={sel.factor} opts={FACTORS} set={(v) => props.setSel({ ...sel, factor: v })} />
            </span>
          </div>
          <p className="mute small" data-testid="diag-factor-sub">
            每點是板 × 元件群組 × 實際因素值的量測平均；排除缺值 {x.missingFactor} 筆；{x.factorComparable ? "只呈現關聯，不推定因果" : "因素值不足兩種，無法比較"}
          </p>
          {x.factors.length > 0 ? (
            <Scatter xs={x.factors.map((p) => p.x)} ys={x.factors.map((p) => p.y)} xLabel={x.factorLabel} yLabel={props.unit ? `量測平均（${props.unit}）` : "量測平均"} label="製程因素與量測關聯" testid="diag-factor-chart" />
          ) : (
            <p className="mute">資料裡沒有{x.factorLabel}欄位</p>
          )}
        </div>
      </div>
    </>
  );
}
