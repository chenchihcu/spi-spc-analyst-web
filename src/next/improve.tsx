/* 展示層：「比較與報告」頁的「開孔建議」與「實驗驗證」。數字全部來自 engine（與現行版「改善與實驗」同一組函式），這裡只排版與畫圖。 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { aoiFromText, aoiSample, computeGrr, grrFromText, grrSample } from "./engine.mjs";
import type { AoiRow, AoiView, DfmView, GrrData, GrrView, Run } from "./engine.mjs";
import { METRICS } from "../domain/state.mjs";
import { Bars, Legend, LineLimit, Lines, seriesStyle } from "./charts.tsx";
import { fmt, fmtP, errText } from "../app/format.mts";
import { CalcCard, useCalc } from "./use-calc.tsx";

const ppm = (v: number) => (Number.isFinite(v) ? Math.round(v).toLocaleString("zh-Hant") : "—");
const mlabel = (k: string) => (METRICS[k] ? METRICS[k].label : k);
const mshort = (k: string) => (METRICS[k] ? METRICS[k].short : k);
const LVL: Record<string, string> = { 高: "ng", 中: "warn", 低: "ok", 無法判定: "na" };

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

function Kpi(props: { label: string; value: string; sub: string; tone?: string; testid?: string }) {
  return (
    <div className={"tile" + (props.tone ? " " + props.tone : "")} data-testid={props.testid}>
      <span className="tlabel">{props.label}</span>
      <span className="tval">
        {props.value}
        <small>{props.sub}</small>
      </span>
    </div>
  );
}

async function readText(e: ChangeEvent<HTMLInputElement>) {
  const f = e.target.files && e.target.files[0];
  e.target.value = "";
  return f ? f.text() : null;
}

/** 鋼板開孔修改建議與印刷機閉環補償（全板） */
export function DfmPanel(props: { run: Run }) {
  const { value } = useCalc("computeDfm", [props.run], []);
  return value ? <DfmCards run={props.run} d={value} /> : <CalcCard rows={props.run.rows.length} />;
}

function DfmCards(props: { run: Run; d: DfmView }) {
  const { d } = props;
  const high = d.rows.filter((x) => x.lvl === "高").length;
  // 點長條：表格標出該群組並捲到那一列（標準 I8）
  const [pick, setPick] = useState<string | null>(null);
  const tbl = useRef<HTMLTableElement | null>(null);
  useEffect(() => {
    if (!pick || !tbl.current) return;
    const tr = Array.from(tbl.current.querySelectorAll("tr[data-g]")).find((r) => r.getAttribute("data-g") === pick);
    if (tr && (tr as HTMLElement).scrollIntoView) (tr as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [pick]);
  return (
    <>
      <div className="card" data-testid="dfm">
        <div className="card-head">
          <h2>鋼板開孔修改建議</h2>
          <span className="mute small" data-testid="dfm-sub">
            {props.run.name} · 鋼板 {d.stencil} µm{d.step ? "（階梯）" : ""} · {high} 個高風險群組
          </span>
        </div>
        <p className="mute small">全板分析，不隨元件範圍變動。判定依據 IPC-7525 面積比 ≥ 0.66、寬厚比 ≥ 1.5；數值依 SPI 資料推算，開鋼板前請與鋼板廠確認。</p>
        <Bars labels={d.rows.map((x) => x.g)} values={d.rows.map((x) => x.score)} tones={d.rows.map((x) => (x.lvl === "高" ? "bad" : x.lvl === "中" ? "z-warn" : x.lvl === "低" ? "z-ok" : "mute-bar"))} ref={[2, 4]} refLabels={["中風險 2", "高風險 4"]} refKinds={["ref", "lim"]} yTitle="風險分數" xTitle="元件群組" digits={1} label="各元件群組風險分數" testid="dfm-chart" onBar={(g) => setPick((p) => (p === g ? null : g))} onBarHint="點一下在下表標出這個群組" picked={pick} />
        <Legend>風險分數 = 面積比、寬厚比、轉移效率偏離、錫量變異、焊墊 Cpk、不良六項加總；灰線為 2（中）、紅虛線為 4（高）</Legend>
        <div className="scroll">
          <table ref={tbl} aria-label="鋼板開孔修改建議" data-testid="dfm-tbl">
            <thead>
              <tr>
                <th className="num">#</th>
                <th>元件群組</th>
                <th className="num">代表開孔 mm</th>
                <th className="num">鋼板 µm</th>
                <th className="num">AR</th>
                <th className="num">寬厚比</th>
                <th className="num">轉移效率</th>
                <th className="num">CV</th>
                <th className="num">穩健 Cpk</th>
                <th className="num">不良 PPM</th>
                <th className="num">風險</th>
                <th>建議動作（原因 → 預期效果）</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((x, i) => (
                <tr key={x.g} data-lvl={x.lvl} data-g={x.g} className={pick === x.g ? "pick" : undefined}>
                  <td className="num">{i + 1}</td>
                  <th scope="row">{x.g}</th>
                  <td className="num">
                    {x.apDim}
                    <div className="mute small">{x.apSrc}{x.sizeKinds > 1 ? ` · 群組共 ${x.sizeKinds} 種焊墊尺寸` : ""}</div>
                  </td>
                  <td className="num">{x.thk}</td>
                  <td className={"num" + (x.ar < 0.66 ? " bad-t" : "")}>{fmt(x.ar, 2)}</td>
                  <td className={"num" + (x.asp < 1.5 ? " bad-t" : "")}>{fmt(x.asp, 2)}</td>
                  <td className="num">{fmt(x.te, 1)}%</td>
                  <td className="num">{fmt(x.cv, 1)}%</td>
                  <td className="num">{fmt(x.cpk)}</td>
                  <td className="num">{ppm(x.ppm)}</td>
                  <td className="num">
                    <span className={"pill " + LVL[x.lvl]}>
                      {x.lvl} {fmt(x.score, 1)}
                    </span>
                  </td>
                  <td className="wrap">
                    <ul className="acts">
                      {x.acts.map((a, j) => (
                        <li key={j}>
                          <b>{a.act}</b> <span className="mute small">{a.why} → {a.exp}</span>
                        </li>
                      ))}
                    </ul>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="two">
        <div className="card" data-testid="dfm-pads">
          <div className="card-head">
            <h2>長期偏離的焊墊位置</h2>
          </div>
          {d.pads.length ? (
            <ul className="xv">
              {d.pads.map((p, i) => (
                <li key={i}>
                  <b>{p.title}</b>
                  <span className="ev">{p.facts.join("；")}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mute small">沒有長期偏離的個別焊墊位置。</p>
          )}
        </div>
        <ClosedLoop pc={d.pc} />
      </div>
    </>
  );
}

function ClosedLoop(props: { pc: DfmView["pc"] }) {
  const pc = props.pc;
  const t = (v: number, lim: number) => (Math.abs(v) >= lim ? "warn" : "");
  return (
    <div className="card" data-testid="pc">
      <div className="card-head">
        <h2>印刷機閉環補償</h2>
        {pc.valid && (
          <span className="mute small">
            評估板別：{pc.boards.join("、")} · 阻尼係數 {pc.damping} · 上限 ±20 µm
          </span>
        )}
      </div>
      {!pc.valid ? (
        <p className="small" data-testid="pc-na">
          <span className="pill na">不適用</span> <span className="mute">資料不足，無法計算閉環補償；需要包含 X／Y 偏移的 SPI 資料。</span>
        </p>
      ) : (
        <>
          <div className="tiles" data-testid="pc-kpi">
            <Kpi label="ΔX 補償量" value={`${pc.dx > 0 ? "+" : ""}${pc.dx} µm`} sub={Math.abs(pc.dx) >= 20 ? "已到安全上限" : "印刷機 X 軸微調"} tone={t(pc.dx, 5)} />
            <Kpi label="ΔY 補償量" value={`${pc.dy > 0 ? "+" : ""}${pc.dy} µm`} sub={Math.abs(pc.dy) >= 20 ? "已到安全上限" : "印刷機 Y 軸微調"} tone={t(pc.dy, 5)} />
            <Kpi label="Δθ 補償角度" value={`${pc.dt > 0 ? "+" : ""}${pc.dt} °`} sub="旋轉角微調" tone={t(pc.dt, 0.02)} />
            <Kpi label="鋼板清潔" value={pc.clean ? "需要擦拭" : "維持常態"} sub={pc.clean ? "開孔邊緣滲錫累積超標" : "開孔邊緣滲錫量在受控範圍"} tone={pc.clean ? "bad" : ""} />
          </div>
          <p className="mute small" data-testid="pc-note">
            {pc.apply ? "建議把補償值套用在下一片印刷板；|ΔX|、|ΔY| < 3 µm 且 |Δθ| < 0.005° 時不調整。" : "目前對位良好，維持現有設定即可。"}
          </p>
        </>
      )}
    </div>
  );
}

/** 實驗驗證：SPI × AOI、印刷參數實驗（DOE）、量測系統分析（GR&R） */
export function LabPanel(props: { run: Run; runs: Run[]; aoi: AoiRow[] | null; setAoi: (a: AoiRow[] | null) => void; grr: GrrData | null; setGrr: (g: GrrData | null) => void; onDoeSample: () => void }) {
  return (
    <>
      <p className="mute small" data-testid="lab-scope">全板分析，不隨元件範圍變動：SPI × AOI、DOE 與 GR&amp;R 都以整個回合計算。</p>
      <AoiCard {...props} />
      <DoeCard run={props.run} runs={props.runs} onDoeSample={props.onDoeSample} />
      <GrrCard run={props.run} grr={props.grr} setGrr={props.setGrr} />
    </>
  );
}

function AoiCard(props: { run: Run; aoi: AoiRow[] | null; setAoi: (a: AoiRow[] | null) => void }) {
  const [m, setM] = useState("volume");
  const [bw, setBw] = useState(10);
  const [err, setErr] = useState("");
  const { value: ac, pending } = useCalc("computeAoi", [props.run], props.aoi ? [props.aoi, m, bw] : null, "aoi");
  const ms = props.run.metrics.filter((k) => k !== "offx" && k !== "offy");
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const t = await readText(e);
    if (t == null) return;
    try {
      props.setAoi(aoiFromText(t));
      setErr("");
    } catch (er) {
      setErr(errText(er));
    }
  }
  const u = ac ? (METRICS[ac.metric] ? METRICS[ac.metric].unit : "") : "";
  return (
    <div className="card" data-testid="aoi">
      <div className="card-head">
        <h2>SPI × 回焊後檢查（AOI）</h2>
        <div className="charts">
          <Sel label="量測項目" value={ac ? ac.metric : ms.includes(m) ? m : ms[0]} opts={ms.map((k) => [k, mlabel(k)] as [string, string])} set={setM} />
          <Sel label="分箱寬度" value={String(bw)} opts={[["5", "5"], ["10", "10"], ["20", "20"]]} set={(v) => setBw(Number(v))} />
          <label className="btn">
            選擇 AOI 檔
            <input type="file" accept=".csv,.txt,.tsv" onChange={onFile} className="sr" aria-label="上傳 AOI 結果 CSV" />
          </label>
          <button type="button" className="btn" onClick={() => props.setAoi(aoiSample(props.run))}>
            載入範例
          </button>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {pending && !ac ? (
        <p className="mute small" role="status">計算 AOI 關聯中…</p>
      ) : !ac ? (
        <p className="mute small" data-testid="aoi-none">尚未載入此回合的回焊後檢查結果。</p>
      ) : (
        <>
          <p className="mute small" data-testid="aoi-state">
            已載入 {ac.aoiN.toLocaleString("zh-Hant")} 筆（AOI {ac.boardsAOI} 片板）· 對上 SPI：{ac.boardsMatched} 片板、{ac.padsMatched} 個焊墊
          </p>
          {ac.compOnlyNG > 0 && (
            <p className="note small" data-testid="aoi-comp-only">
              {ac.compOnlyNG.toLocaleString("zh-Hant")} 筆不良只有元件位號、沒有焊墊，該元件的焊墊全部算不良，不良數會偏多。
            </p>
          )}
          {(ac.aoiUnknown ?? 0) > 0 && (
            <p className="note small" data-testid="aoi-unknown">
              {(ac.aoiUnknown ?? 0).toLocaleString("zh-Hant")} 筆 AOI 判定空白，不當合格、沒有計入不良率分母。
            </p>
          )}
          {ac.ngUnmatched > 0 && (
            <p className="err" data-testid="aoi-unmatched">
              {ac.ngUnmatched.toLocaleString("zh-Hant")} 筆不良的焊墊在 SPI 資料裡找不到，沒有計入；請確認焊墊命名。
            </p>
          )}
          {ac.boardsMatched === 0 ? (
            <p className="err" data-testid="aoi-err">
              AOI 的板號都不在目前回合中（AOI：{ac.sampleA.join("、")}；回合：{ac.sampleS.join("、")}）。
            </p>
          ) : !ac.bins ? (
            <p className="err" data-testid="aoi-err">
              可對應的焊墊只有 {ac.n} 筆，請確認板號與焊墊命名和 SPI 資料一致。
            </p>
          ) : (
            <AoiResult ac={ac} u={u} />
          )}
        </>
      )}
    </div>
  );
}

function AoiResult(props: { ac: AoiView; u: string }) {
  const { ac, u } = props;
  const bins = ac.bins || [];
  const den = ac.spiPadsInMatchedBoards;
  const codes = Object.entries(ac.codes || {}).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join("、");
  const wp = ac.welch && ac.welch.p != null && Number.isFinite(ac.welch.p) ? ac.welch.p : null;
  const sig = wp != null && wp < 0.05;
  const esc = ac.escape != null && Number.isFinite(ac.escape) ? ac.escape : NaN;
  const win = ac.win || null;
  const na = ac.winNA || null;
  // 門檻達 100% 時任何不良率都不會超過，等於沒有判定，不能寫「未超過門檻」
  const thr100 = ac.thr != null && ac.thr >= 1;
  const thr = ac.thr != null && Number.isFinite(ac.thr) && !thr100 ? ac.thr : null;
  const naBin = na && na.lo != null ? `目標值所在的 ${na.lo}–${na.hi} 區間` : "";
  const naKpi = na?.why === "rate" ? "目標值所在區間不良率過高" : na?.why === "thr100" ? "目標值附近不良率過高" : na?.why === "range" ? "目標值不在圖的範圍內" : "樣本不足";
  const naText = na?.why === "rate" ? `${naBin}回焊不良率 ${fmt((na.rate ?? NaN) * 100, 1)}%，超過門檻 ${fmt((ac.thr ?? NaN) * 100, 2)}%。`
    : na?.why === "thr100" ? `目標值附近的不良率已高達 ${fmt((ac.base ?? NaN) * 100, 1)}%，算出的門檻達 100%，分不出好壞。下圖長條不判定是否超過門檻，請直接看各區間的不良率。`
    : na?.why === "range" ? "目標值所在的區間不在下圖的資料範圍內。"
    : na?.why === "n" ? `${naBin}只有 ${na.n} 筆，不到 20 筆。` : "";
  return (
    <>
      <div className="tiles" data-testid="aoi-kpi">
        <Kpi label="對應焊墊" value={ac.padsMatched.toLocaleString("zh-Hant")} sub={den ? `對應率 ${ac.padsMatched} / ${den} = ${fmt((ac.padsMatched / den) * 100, 1)}%` : "—"} />
        <Kpi label="回焊不良" value={(ac.nNG ?? 0).toLocaleString("zh-Hant")} sub={den ? `不良率 ${ac.nNG} / ${den} = ${fmt(((ac.nNG ?? 0) / den) * 100, 2)}%（${codes || "—"}）` : "—"} />
        <Kpi label="基準不良率" value={ac.base != null ? fmt(ac.base * 100, 2) + "%" : "—"} sub={ac.base != null ? "目標值附近 3 箱" : "目標值附近沒有樣本"} />
        <Kpi label="不良焊墊落在現行規格內" value={Number.isFinite(esc) ? fmt(esc * 100, 0) + "%" : "—"} sub={`現行 ${mshort(ac.metric)} 規格 ${ac.spec}`} tone={esc > 0.5 ? "warn" : ""} testid="aoi-escape" />
        <Kpi label="建議 SPI 規格窗口" value={win ? `${win[0]}–${win[1]}` : "—"} sub={win ? `不良率 ≤ ${fmt((ac.thr ?? NaN) * 100, 2)}% 的連續區間` : naKpi} tone={win ? "ok" : ""} testid="aoi-win" />
      </div>
      <p className="small" data-testid="aoi-fact">
        <span className="pill">事實</span> 回焊不良焊墊的 SPI {mshort(ac.metric)}平均 {fmt(ac.ngMean, 1)} {u}，良品 {fmt(ac.okMean, 1)} {u}
        {wp != null ? `（p ${wp < 0.001 ? "< 0.001" : "= " + fmt(wp, 3)}，效應量 Cohen's d = ${ac.welch && ac.welch.d != null && Number.isFinite(ac.welch.d) ? fmt(ac.welch.d, 2) : "∞（組內零變異）"}）` : ac.welch ? "（無法檢定）" : ""}。
      </p>
      <p className="small" data-testid="aoi-infer">
        <span className="pill">推論</span> {sig ? `SPI ${mshort(ac.metric)}能區分回焊良窳，可用來訂規格（信心 中）。` : `SPI ${mshort(ac.metric)}與回焊結果關聯不明顯；回焊不良可能來自置件、回焊或其他量測項目（信心 中）。`}
        {esc > 0.5 ? " 過半回焊不良的 SPI 值在現行規格內，代表現行 SPI 規格攔不住這些不良。" : ""}
      </p>
      {win && <p className="mute small">建議窗口只供參考，不會自動套用；要採用時請在規格設定修改並存成新版本。</p>}
      {naText && (
        <p className="err" data-testid="aoi-win-na">
          沒有建議窗口：{naText}
        </p>
      )}
      {na?.why === "thr" && (
        <p className="err" data-testid="aoi-thr-na">
          門檻無法計算：目標值附近沒有樣本。下圖長條不判定是否超過門檻，請直接看各區間的不良率。
        </p>
      )}
      <Bars labels={bins.map((b) => `${b.lo}–${b.hi}`)} values={bins.map((b) => (b.n && b.rate != null ? b.rate * 100 : NaN))} empty={bins.map((b) => !b.n || b.rate == null)} tones={bins.map((b) => (!b.n || b.rate == null ? "na-bar" : b.n<20 ? "mute-bar" : win && b.lo >= win[0] && b.hi <= win[1] ? "bar" : thr != null && b.rate > thr ? "bad" : "mute-bar"))} tips={bins.map((b) => (!b.n || b.rate == null ? `${b.lo}–${b.hi}\n無樣本（n=0）\n不良率無法計算` : `${b.lo}–${b.hi}\n回焊不良率 ${fmt(b.rate * 100, 1)}%（NG ${b.k} / n=${b.n}）\n${b.n<20 ? "樣本不足（n<20），不以紅色標示" : win && b.lo >= win[0] && b.hi <= win[1] ? "建議窗口內" : thr == null ? (thr100 ? "門檻達 100%，未判定" : "門檻無法計算，未判定") : b.rate > thr ? `超過門檻 ${fmt(thr * 100, 2)}%` : `${win ? "建議窗口外，" : ""}未超過門檻 ${fmt(thr * 100, 2)}%`}`))} yTitle="回焊不良率 (%)" xTitle={`SPI ${mshort(ac.metric)}（${u}）`} label="各 SPI 區間的回焊不良率" testid="aoi-chart" digits={1} />
      <Legend>
        長條為回焊不良率（%）；{thr == null ? `灰色為未判定（${thr100 ? "門檻達 100%" : "門檻無法計算"}，或樣本不足 n＜20），` : `${win ? "藍色為建議窗口內，" : ""}紅色為不良率超過門檻 ${fmt(thr * 100, 2)}%，灰色為${win ? "窗口外但" : ""}未超過門檻或樣本不足（n＜20，不以紅色標示），`}斜紋為無樣本（不良率無法計算，不是 0%）。橫軸為 SPI {mshort(ac.metric)}（{u}）
      </Legend>
    </>
  );
}

function DoeCard(props: { run: Run; runs: Run[]; onDoeSample: () => void }) {
  const [resp, setResp] = useState("vol");
  const { value: D } = useCalc("computeDoe", [props.run], [resp], "doe");
  if (!D) return <CalcCard rows={props.run.rows.length} />;
  // 縱軸名：目前選的反應變數（docs/chart-standard.md A2）
  const respLabel = (D.resps || []).find((o) => o[0] === D.resp)?.[1];
  // A8：主效應與交互圖共用 y 範圍（含誤差棒），跨圖可直接比較
  const doeVals = [...(D.eff || []).flatMap((e) => e.means.map((v, i) => [v - (e.se?.[i] ?? 0), v + (e.se?.[i] ?? 0)])).flat(), ...((D.inter && !D.inter.insufficient ? D.inter.pairs : []) as { series: { means: (number | null)[]; se?: (number | null)[] }[] }[]).flatMap((p) => p.series.flatMap((s) => s.means.flatMap((v, i) => (v == null ? [] : [v - (s.se?.[i] ?? 0), v + (s.se?.[i] ?? 0)]))))].filter(Number.isFinite);
  const doeYRange: [number, number] | undefined = doeVals.length ? [Math.min(...doeVals), Math.max(...doeVals)] : undefined;
  if (doeYRange) { const pad = (doeYRange[1] - doeYRange[0]) * 0.08 || 1; doeYRange[0] -= pad; doeYRange[1] += pad; }
  const hasDoe = props.runs.some((r) => r.name.startsWith("DOE"));
  return (
    <div className="card" data-testid="doe">
      <div className="card-head">
        <h2>印刷參數實驗（DOE）</h2>
        <div className="charts">
          <Sel label="反應變數" value={D.resp} opts={D.resps} set={setResp} />
          <button type="button" className="btn" onClick={props.onDoeSample}>
            {hasDoe ? "切換到 DOE 範例回合" : "加入 DOE 範例回合"}
          </button>
        </div>
      </div>
      {D.none || !D.eff || !D.combos ? (
        <p className="mute small" data-testid="doe-none">目前回合沒有印刷參數欄位（壓力、速度、分離速度）。可加入 DOE 範例回合，或匯入含參數欄位的資料。</p>
      ) : D.noVariation ? (
        <p className="mute small" data-testid="doe-no-variation">
          印刷參數只有單一水準（{(D.singleLevel || []).map((x) => `${x.label} ${x.value} ${x.unit}`).join("、")}），無法估計因子效應；需至少一個因子有兩個以上水準的實驗資料。
        </p>
      ) : (
        <>
          <p className="mute small" data-testid="doe-state">
            {D.n} 片板 · {D.eff.length} 個因子估計主效應
            {D.singleLevel && D.singleLevel.length > 0 ? `；${D.singleLevel.map((x) => `${x.label} ${x.value} ${x.unit}`).join("、")} 只有單一水準，未估計主效應` : ""}
          </p>
          {D.inconsistent && D.inconsistent.length > 0 && (
            <p className="err small" data-testid="doe-inconsistent">
              板內因子不一致已排除：{D.inconsistent.map((x) => `${x.board} ${x.factor}（${x.values.join("／")}）`).join("；")}。請確認該板印刷參數記錄。
            </p>
          )}
          <div className="scroll">
            <table aria-label="各因子主效應" data-testid="doe-eff">
              <thead>
                <tr>
                  <th>因子</th>
                  <th>水準</th>
                  <th className="num">各水準平均</th>
                  <th className="num">主效應</th>
                  <th className="num">p</th>
                  <th>判讀</th>
                </tr>
              </thead>
              <tbody>
                {D.eff.map((e) => (
                  <tr key={e.k}>
                    <th scope="row">{e.label}</th>
                    <td>
                      {e.lv.join(" / ")} {e.unit}
                    </td>
                    <td className="num">{e.means.map((v) => fmt(v, 2)).join(" / ")}</td>
                    <td className="num">
                      {e.effect > 0 ? "+" : ""}
                      {fmt(e.effect, 2)}
                    </td>
                    <td className="num">{fmtP(e.p)}</td>
                    <td>{e.p != null && Number.isFinite(e.p) && e.p < 0.05 ? <span className="pill warn">顯著</span> : <span className="pill na">不顯著</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {D.combos[0] && (
            <p className="small" data-testid="doe-best">
              <span className="pill">建議窗口</span> <b>{D.combos[0].fv}</b>：體積 {fmt(D.combos[0].vol, 1)}%、CV {fmt(D.combos[0].cv, 1)}%、不良率 {fmt(D.combos[0].def, 2)}%（{D.combos[0].n} 片）。
              <span className="mute">綜合排序：接近體積目標、變異小、不良少；建議以確認實驗驗證。各因子單獨檢定，未調整其他因子與交互作用。</span>
            </p>
          )}
          <div className="three">
            {D.eff.map((e) => (
              <div key={e.k} className="subpanel">
                <h3>{e.label} 主效應</h3>
                <LineLimit yRange={doeYRange} err={e.se} labels={e.lv.map((l) => `${l} ${e.unit}`)} values={e.means} yTitle={respLabel} xTitle={e.label} label={`${e.label}主效應圖`} testid={"doe-main-" + e.k} digits={2} />
              </div>
            ))}
          </div>
          <Legend>主效應與下方交互作用圖共用同一縱軸範圍，可直接比較高低；{D.eff.some((e) => (e.se || []).some((v) => v != null && Number.isFinite(v))) ? "誤差棒＝±1 SE" : "各水準樣本不足，無誤差資訊，未畫誤差棒"}</Legend>
          <div className="scroll">
            <table aria-label="參數組合排序" data-testid="doe-combos">
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th>參數組合</th>
                  <th className="num">片數</th>
                  <th className="num">體積 %</th>
                  <th className="num">CV %</th>
                  <th className="num">不良率 %</th>
                </tr>
              </thead>
              <tbody>
                {D.combos.map((c, i) => (
                  <tr key={i} className={i === 0 ? "sel" : ""}>
                    <td className="num">{i + 1}</td>
                    <td>{c.fv}</td>
                    <td className="num">{c.n}</td>
                    <td className="num">{fmt(c.vol, 1)}</td>
                    <td className="num">{fmt(c.cv, 1)}</td>
                    <td className="num">{fmt(c.def, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 className="small">雙因子交互作用{D.inter && !D.inter.insufficient ? (D.inter.pairs.some((p) => p.significant) ? ` · ${D.inter.pairs.filter((p) => p.significant).length} 組顯著交互（p < 0.05）` : " · 未檢出顯著交互") : ""}</h3>
          {!D.inter || D.inter.insufficient ? (
            <p className="mute small" data-testid="doe-inter-na">{D.inter && D.inter.insufficient ? D.inter.reason : ""}</p>
          ) : (
            <div className="three" data-testid="doe-inter">
              {D.inter.pairs.map((p, i) => (
                <div key={i} className="subpanel">
                  <h3>
                    {p.a} × {p.b}{" "}
                    <span className={p.significant ? "note" : "mute"}>（{p.noTestReason ? p.noTestReason : `F = ${fmt(p.F, 2)}, p = ${fmtP(p.p)}${p.significant ? " · 顯著交互" : ""}`}）</span>
                  </h3>
                  <Lines labels={p.levelsA.map((l) => `${l}${p.ua ? " " + p.ua : ""}`)} yRange={doeYRange} directLabels series={p.series.map((s, k) => ({ name: `${p.b} ${s.levelB}${p.ub ? " " + p.ub : ""}`, values: s.means, err: s.se, ...seriesStyle(k) }))} yTitle={respLabel} xTitle={p.a} label={`${p.a}與${p.b}交互作用圖`} testid={"doe-inter-chart-" + i} digits={2} />
                  <Legend>{p.series.map((s, k) => `線型${k + 1}：${p.b} ${s.levelB}${p.ub ? " " + p.ub : ""}`).join("　")}{p.series.some((s) => (s.se || []).some((v) => v != null && Number.isFinite(v))) ? "（誤差棒＝±1 SE）" : "（各組樣本不足，無誤差資訊，未畫誤差棒）"}</Legend>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function GrrCard(props: { run: Run; grr: GrrData | null; setGrr: (g: GrrData | null) => void }) {
  const [m, setM] = useState("volume");
  const [err, setErr] = useState("");
  const R = useMemo<GrrView | null>(() => (props.grr ? computeGrr(props.run, props.grr, m) : null), [props.run, props.grr, m]);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const t = await readText(e);
    if (t == null) return;
    try {
      props.setGrr(grrFromText(t));
      setErr("");
    } catch (er) {
      setErr(errText(er));
    }
  }
  const ms = R ? R.metrics : ["volume"];
  return (
    <div className="card" data-testid="grr">
      <div className="card-head">
        <h2>量測系統分析（GR&amp;R）</h2>
        <div className="charts">
          <Sel label="GR&R 量測項目" value={R ? R.metric : "volume"} opts={ms.map((k) => [k, mlabel(k)] as [string, string])} set={setM} />
          <label className="btn">
            選擇重複量測檔
            <input type="file" accept=".csv,.txt,.tsv" onChange={onFile} className="sr" aria-label="上傳重複量測 CSV" />
          </label>
          <button type="button" className="btn" onClick={() => props.setGrr(grrSample(props.run))}>
            載入範例
          </button>
        </div>
      </div>
      {err && <p className="err">{err}</p>}
      {props.grr && props.grr.skipped ? <p className="err" data-testid="grr-skipped">有 {props.grr.skipped} 個量測值不是數字，已略過，請檢查檔案。</p> : null}
      {!R ? <p className="mute small" data-testid="grr-none">尚未載入重複量測資料。</p> : R.err ? <p className="err" data-testid="grr-err">{R.err}</p> : <GrrResult R={R} />}
    </div>
  );
}

function GrrResult(props: { R: GrrView }) {
  const R = props.R;
  const u = METRICS[R.metric] ? METRICS[R.metric].unit : "";
  const pctTV = R.pctTV ?? NaN, pctTol = R.pctTol ?? NaN, tv = R.tv ?? NaN, ndc = R.ndc ?? 0, b = R.b ?? 1;
  // N16：非有限值（退化）不得落入「不可接受/誤差過大」；無法判定就明說無法判定
  const cls = (v: number) => (R.degenerate || !Number.isFinite(v) ? "" : v < 10 ? "ok" : v < 30 ? "warn" : "bad");
  const verdict = (v: number) => (R.degenerate || !Number.isFinite(v) ? "無法判定" : v < 10 ? "可接受" : v < 30 ? "視用途條件接受" : "不可接受");
  const finitePcts = [pctTV, pctTol].filter(Number.isFinite);
  // 退化時 %GRR 會是 0，不代表量測可信：不下結論
  const worst = finitePcts.length && !R.degenerate ? Math.max(...finitePcts) : NaN;
  const pc = (x: number | undefined) => fmt(((x ?? NaN) * (x ?? NaN)) / (tv * tv) * 100, 1);
  const tol = R.tol ?? NaN;
  return (
    <>
      {R.note ? <p className="err small" data-testid="grr-degenerate">{R.note}</p> : null}
      <p className="mute small" data-testid="grr-state">
        {R.a} 個焊墊 × {R.b} 位操作員 × {R.n} 次 · 採用：{R.model}
        {R.truncated ? `（已截斷 ${R.truncated} 筆以平衡資料）` : ""}
      </p>
      <div className="tiles" data-testid="grr-kpi">
        <Kpi label="%GRR（總變異）" value={Number.isFinite(pctTV) ? fmt(pctTV, 1) + "%" : "—"} sub={verdict(pctTV)} tone={cls(pctTV)} testid="grr-tv" />
        <Kpi label="%GRR（公差）" value={Number.isFinite(pctTol) ? fmt(pctTol, 1) + "%" : "—"} sub={Number.isFinite(tol) ? `公差 ${fmt(tol, 0)} ${u}（下限到上限）` : "未設定規格"} tone={Number.isFinite(pctTol) ? cls(pctTol) : ""} testid="grr-tol" />
        <Kpi label="可區分類別 ndc" value={String(ndc)} sub={R.degenerate ? "退化資料，上限示意" : ndc >= 5 ? "≥ 5，足以區分焊墊差異" : "< 5，解析力不足"} tone={R.degenerate ? "" : ndc >= 5 ? "ok" : "bad"} testid="grr-ndc" />
        <Kpi label="量測誤差 σ" value={`${fmt(R.grr, 2)} ${u}`} sub={`焊墊間 σ ${fmt(R.pv, 2)} ${u}`} />
      </div>
      <div className="scroll">
        <table aria-label="量測變異來源" data-testid="grr-tbl">
          <thead>
            <tr>
              <th>變異來源</th>
              <th className="num">σ（{u}）</th>
              <th className="num">貢獻 %</th>
              <th>說明</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">重複性 EV</th>
              <td className="num">{fmt(R.ev, 3)}</td>
              <td className="num">{pc(R.ev)}</td>
              <td className="mute small">同一人同一焊墊重複量測的差異{R.pooled ? "（含合併之交互作用）" : "（機台本身）"}</td>
            </tr>
            {b > 1 && (
              <>
                <tr>
                  <th scope="row">再現性 AV</th>
                  <td className="num">{fmt(R.av, 3)}</td>
                  <td className="num">{pc(R.av)}</td>
                  <td className="mute small">操作員或重新載入造成的差異</td>
                </tr>
                <tr>
                  <th scope="row">交互作用</th>
                  <td className="num">{R.pooled ? "—" : fmt(R.inter, 3)}</td>
                  <td className="num">{R.pooled ? "0.0" : pc(R.inter)}</td>
                  <td className="mute small">
                    p = {fmt(R.pInt, 3)}
                    {R.pooled ? `${(R.pInt ?? 0) > 0.25 ? " > 0.25" : ""}（已併入重複性）` : (R.pInt ?? 0) > 0.25 ? "（不顯著）" : ""}
                  </td>
                </tr>
              </>
            )}
            <tr className="sum">
              <th scope="row">GR&amp;R 合計</th>
              <td className="num">{fmt(R.grr, 3)}</td>
              <td className="num">{pc(R.grr)}</td>
              <td></td>
            </tr>
            <tr>
              <th scope="row">焊墊間 PV</th>
              <td className="num">{fmt(R.pv, 3)}</td>
              <td className="num">{pc(R.pv)}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="small" data-testid="grr-infer">
        <span className="pill">推論</span>{" "}
        {!Number.isFinite(worst) ? "GR&R 退化或資料不足，無法判定量測系統；請確認重複量測是否為真實重測（信心 高）。" : worst < 10 ? "SPI 程式量測可信，可直接採信本系統的能力與問題偵測結論（信心 高）。" : worst < 30 ? "量測誤差佔一定比例，Cpk 會被低估；細微差異（例如刮刀前後差）需謹慎解讀（信心 中）。" : "量測誤差過大，先改善 SPI 程式（基準面、翹曲補償、照明、焊墊 ROI）再採信其他結論（信心 高）。"}
      </p>
    </>
  );
}
