/* 展示層：「比較與報告」——分析報告、回合比較、改善與實驗、匯出 */
import { useState } from "react";
import type { TraceInfo } from "../app/trace.mts";
import { traceLine } from "../app/trace.mts";
import type { AoiRow, GrrData, AiSel, AiEntry, Run, Scope, View } from "./engine.mjs";
import { compLabel } from "./engine.mjs";
import type { Trend } from "../app/compare.mts";
import { METRICS } from "../domain/state.mjs";
import { DfmPanel, LabPanel } from "./improve.tsx";
import { useFitWidth, niceTicks, yTickN, xLabels } from "./charts.tsx";
import { textWidth } from "../app/ticks.mts";
import type { RunSource } from "./exports.tsx";
import { ExportPanel } from "./exports.tsx";
import { AiPanel } from "./ai.tsx";
import { useCalc, CalcCard } from "./use-calc.tsx";
import { fmt, fmtInt, fmtPv } from "../app/format.mts";
import { specText } from "./overview-page.tsx";

const LVL_TEXT: Record<string, string> = { ng: "嚴重", warn: "警示", info: "資訊" };
const pair = (a: number, b: number, d = 2) => (Number.isFinite(a) || Number.isFinite(b) ? `${fmt(a, d)} → ${fmt(b, d)}` : "—");

/** 比較與報告：兩個回合的比較（全板），以及目前回合與範圍的分析報告（可列印或存成 PDF） */
interface LabProps { aoi: AoiRow[] | null; setAoi: (a: AoiRow[] | null) => void; grr: GrrData | null; setGrr: (g: GrrData | null) => void; onDoeSample: () => void }
interface OutProps { src: RunSource | null; srcOf: (id: number) => RunSource | null; place: { part: string; rev: string } | null; ready: boolean; canShare: boolean; ai: AiEntry | null; setAi: (e: AiEntry) => void; aiSel: AiSel; onOpenSettings?: () => void }
interface CmpSel { a: number | null; b: number | null; m: string }

/** 回合比較的 A、B 與 Ppk 項目：沒選或選到不存在的回合時，依序取有規格的回合 */
function pickCompare(runs: Run[], sel: CmpSel) {
  const cands = runs.filter((r) => r.cfg.specSrc !== "none");
  const a = cands.find((r) => r.id === sel.a) || cands[0] || null;
  const b = cands.find((r) => r.id === sel.b && r.id !== a?.id) || cands.find((r) => r.id !== a?.id) || null;
  const common = a && b ? a.metrics.filter((k) => b.metrics.includes(k)) : [];
  const metric = common.includes(sel.m) ? sel.m : common.includes("volume") ? "volume" : common[0] || "volume";
  return { cands, a, b, common, metric };
}

export function ReportPage(props: { run: Run; runs: Run[]; trace: TraceInfo; notes: string[]; scope: Scope; view: View; metric: string; setMetric: (m: string) => void; lab: LabProps; out: OutProps }) {
  const [tab, setTab] = useState<"compare" | "report" | "dfm" | "lab" | "ai" | "export">("compare");
  const [sel, setSel] = useState<CmpSel>({ a: null, b: null, m: "volume" });
  const pc = pickCompare(props.runs, sel);
  return (
    <section className="page rp" aria-labelledby="h-rp">
      <h1 id="h-rp" className="sr">比較與報告</h1>
      <div className="tabs no-print" role="tablist" aria-label="比較與報告">
        {(
          [
            ["compare", "回合比較"],
            ["dfm", "開孔建議"],
            ["lab", "實驗驗證"],
            ["report", "分析報告"],
            ["ai", "AI 診斷"],
            ["export", "匯出與分享"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={"tab" + (tab === k ? " on" : "")} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>
      {tab === "compare" ? (
        <ComparePanel runs={props.runs} sel={sel} setSel={setSel} />
      ) : tab === "dfm" ? (
        <DfmPanel run={props.run} />
      ) : tab === "lab" ? (
        <LabPanel run={props.run} runs={props.runs} {...props.lab} />
      ) : tab === "ai" ? (
        <AiPanel run={props.run} scope={props.scope} metric={props.metric} ready={props.out.ready} entry={props.out.ai} setEntry={props.out.setAi} onSite={props.out.canShare} setup={props.out.aiSel} onOpenSettings={props.out.onOpenSettings} />
      ) : tab === "export" ? (
        <ExportPanel trace={props.trace} run={props.run} scope={props.scope} metric={props.metric} aoi={props.lab.aoi} cmp={pc.a && pc.b ? { a: pc.a, b: pc.b, metric: pc.metric, srcs: [props.out.srcOf(pc.a.id), props.out.srcOf(pc.b.id)] } : null} src={props.out.src} place={props.out.place} ready={props.out.ready} canShare={props.out.canShare} ai={props.out.ai} />
      ) : (
        <ReportDoc {...props} />
      )}
    </section>
  );
}

function ComparePanel(props: { runs: Run[]; sel: CmpSel; setSel: (s: CmpSel) => void }) {
  const { cands, a, b, common, metric } = pickCompare(props.runs, props.sel);
  const setA = (id: number) => props.setSel({ ...props.sel, a: id });
  const setB = (id: number) => props.setSel({ ...props.sel, b: id });
  const setM = (m: string) => props.setSel({ ...props.sel, m });
  const { value: cmp, pending } = useCalc("computeCompare", a && b ? [a, b] : [], a && b ? [metric] : null);
  if (a && b && !cmp && pending) return <CalcCard rows={a.rows.length + b.rows.length} />;
  if (!a || !b || !cmp) {
    return (
      <div className="card" data-testid="cmp-none">
        <h2>需要至少兩個有規格的回合</h2>
        <p className="mute">到「載入」再加入一個回合（雲端紀錄或本機檔案），或載入範例資料（2 個回合）。</p>
      </div>
    );
  }
  const opts = (exclude: number) => cands.filter((r) => r.id !== exclude).map((r) => <option key={r.id} value={r.id}>{r.name}</option>);
  const gs = cmp.lines.filter((l) => !l.overall);
  const arrow = (t: Trend) => (t === "up" ? <span className="up"> ▲</span> : t === "down" ? <span className="down"> ▼</span> : null);
  return (
    <>
      <div className="cmp-pick">
        <label>
          A（基準）
          <select value={a.id} onChange={(e) => setA(Number(e.target.value))} aria-label="比較基準 A">
            {opts(b.id)}
          </select>
        </label>
        <label>
          B（比較）
          <select value={b.id} onChange={(e) => setB(Number(e.target.value))} aria-label="比較對象 B">
            {opts(a.id)}
          </select>
        </label>
        <label>
          Ppk 項目
          <select value={metric} onChange={(e) => setM(e.target.value)} aria-label="Ppk 項目">
            {common.map((k) => (
              <option key={k} value={k}>
                {METRICS[k] ? METRICS[k].label : k}
              </option>
            ))}
          </select>
        </label>
        <span className="mute small">全板比較，不隨分析範圍變動</span>
      </div>
      <div className={"card verdict " + cmp.level} data-testid="cmp-verdict">
        <h2>
          {cmp.nameB} 相對 {cmp.nameA}：{cmp.verdict}
        </h2>
        {cmp.comparable ? <p>
          改善的群組 {cmp.improved} 個、惡化 {cmp.worsened} 個、有好有壞 {cmp.mixed} 個。整體不良率 {fmtInt(cmp.ppm[0])} → {fmtInt(cmp.ppm[1])} PPM（{cmp.ppmP != null ? fmtPv(cmp.ppmP) : "無法檢定"}）；偵測到的問題 {cmp.issues[0]} → {cmp.issues[1]} 項（嚴重 {cmp.severe[0]} → {cmp.severe[1]}）。
        </p> : <p>兩回合的規格、量測基準或涵蓋群組不同，或資訊不足。不良 PPM：A {fmtInt(cmp.ppm[0])}、B {fmtInt(cmp.ppm[1])}，只列各回合結果，不判整體改善或惡化。</p>}
      </div>
      {!cmp.comparable && <div className="card two" aria-label="各回合套用規格">
        {([["A", cmp.specA], ["B", cmp.specB]] as const).map(([side, specs]) => (
          <div key={side}><h3>{side} 套用規格</h3><ul>{specs.map((line, i) => <li key={i}>{line}</li>)}</ul></div>
        ))}
      </div>}
      <div className="card">
        <div className="scroll">
          <table className="cmp" aria-label="回合比較" data-testid="cmp-table">
            <thead>
              <tr>
                <th>元件群組</th>
                <th className="num">面積比</th>
                <th className="num">轉移效率 %</th>
                <th className="num">錫量 CV %</th>
                <th className="num">{METRICS[metric] ? METRICS[metric].short : metric} Ppk</th>
                <th className="num">不良 PPM（全部判定項目）</th>
                <th>判定</th>
              </tr>
            </thead>
            <tbody>
              {cmp.lines.map((l) => (
                <tr key={l.group} className={l.overall ? "all" : ""}>
                  <th scope="row">{l.group}</th>
                  <td className="num">{pair(l.ar[0], l.ar[1])}</td>
                  <td className="num">
                    {pair(l.te[0], l.te[1], 1)}
                    {arrow(l.teTrend)}
                    {l.comparable && (l.teP != null ? <span className="mute small"> {fmtPv(l.teP)}，差 {l.teDiff >= 0 ? "+" : ""}{fmt(l.teDiff, 1)} 個百分點</span> : <span className="mute small"> 無法檢定</span>)}
                  </td>
                  <td className="num">{pair(l.cv[0], l.cv[1], 1)}</td>
                  <td className="num">
                    {pair(l.ppk[0], l.ppk[1])}
                    {arrow(l.ppkTrend)}
                    {l.comparable && (l.untestable.includes("Ppk") ? <span className="mute small"> 無法檢定</span> : <span className="mute small"> 差 {l.ppkDiff >= 0 ? "+" : ""}{fmt(l.ppkDiff, 2)}</span>)}
                  </td>
                  <td className="num">
                    {fmtInt(l.ppm[0])} → {fmtInt(l.ppm[1])}
                    {arrow(l.ppmTrend)}
                    {l.comparable && (l.ppmP != null ? <span className="mute small"> {fmtPv(l.ppmP)}，差 {l.ppmDiff >= 0 ? "+" : ""}{fmtInt(l.ppmDiff)} PPM</span> : <span className="mute small"> 無法檢定</span>)}
                  </td>
                  <td>
                    <span className={"pill " + (({ 改善: "ok", 惡化: "ng", 有好有壞: "warn" } as Record<string, string>)[l.verdict] || "na")}>{l.verdict}</span>
                    {(l.better.length > 0 || l.worse.length > 0 || l.untestable.length > 0) && (
                      <div className="mute small">
                        {[l.better.length ? "改善：" + l.better.join("、") : "", l.worse.length ? "惡化：" + l.worse.join("、") : "", l.untestable.length ? "無法檢定：" + l.untestable.join("、") : ""].filter(Boolean).join("；")}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {gs.length > 0 && (
        <div className="vstack">
          <PairBars title="轉移效率 %（各群組）" labels={gs.map((l) => l.group)} a={gs.map((l) => l.te[0])} b={gs.map((l) => l.te[1])} names={[cmp.nameA, cmp.nameB]} d={1} />
          <PairBars title="不良 PPM（各群組）" labels={gs.map((l) => l.group)} a={gs.map((l) => l.ppm[0])} b={gs.map((l) => l.ppm[1])} names={[cmp.nameA, cmp.nameB]} d={0} />
        </div>
      )}
      {!cmp.comparable ? <div className="card">
        <h2>各回合偵測到的問題</h2>
        <p>A {cmp.issues[0]} 項（嚴重 {cmp.severe[0]}）；B {cmp.issues[1]} 項（嚴重 {cmp.severe[1]}）。</p>
      </div> : <div className="card">
        <h2>問題比較</h2>
        <div className="scroll">
          <table aria-label="問題比較" data-testid="cmp-issues">
            <thead>
              <tr>
                <th>面向</th>
                <th className="num">A 嚴重／警示</th>
                <th className="num">B 嚴重／警示</th>
                <th>變化</th>
              </tr>
            </thead>
            <tbody>
              {cmp.cats.map((c) => (
                <tr key={c.cat}>
                  <th scope="row">{c.cat || "其他"}</th>
                  <td className="num">
                    {c.a[0]}／{c.a[1]}
                  </td>
                  <td className="num">
                    {c.b[0]}／{c.b[1]}
                  </td>
                  <td>
                    <span className={"pill " + (c.change === "減少" ? "ok" : c.change === "增加" ? "ng" : "")}>{c.change}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="two">
          <div>
            <h3>A 有、B 已消失</h3>
            <ul data-testid="cmp-gone">{cmp.gone.length ? cmp.gone.map((t, i) => <li key={i}>{t}</li>) : <li className="mute">無</li>}</ul>
          </div>
          <div>
            <h3>B 新出現或仍存在</h3>
            <ul data-testid="cmp-inb">
              {cmp.inB.length ? (
                cmp.inB.map((x, i) => (
                  <li key={i}>
                    {x.isNew && <span className="pill warn">新</span>} {x.title}
                  </li>
                ))
              ) : (
                <li className="mute">無</li>
              )}
            </ul>
          </div>
        </div>
      </div>}
    </>
  );
}

function PairBars(props: { title: string; labels: string[]; a: number[]; b: number[]; names: [string, string]; d: number }) {
  // 座標寬＝容器寬（S1）；縱軸整齊刻度與格線（A1）；每根長條 ≤ 24px、A／B 之間留 2px（M5）
  const [svgRef, W] = useFitWidth(520);
  const H = 240, L = 54, R = 12, B = 40, T = 22;
  const max = Math.max(1e-9, ...props.a.filter(Number.isFinite), ...props.b.filter(Number.isFinite)) * 1.1;
  const n = props.labels.length, slot = (W - L - R) / Math.max(1, n);
  const w = Math.max(2, Math.min(24, slot * 0.35));
  const y = (v: number) => T + (H - T - B) * (1 - (Number.isFinite(v) ? v : 0) / max);
  const yt = niceTicks(0, max, yTickN(H - T - B));
  // 數值標籤全標或全不標（V1、V2）：最寬的一組兩個數字並排放得進槽寬才標，否則只留滑鼠提示，避免有的群組有數字、有的沒有
  const fit = props.labels.every((_, i) => textWidth(fmt(props.a[i], props.d)) + textWidth(fmt(props.b[i], props.d)) + 6 <= slot);
  return (
    <div className="card">
      <h2>{props.title}</h2>
      <svg ref={svgRef} className="bars" viewBox={`0 0 ${W} ${H}`} role="img" data-w={W} aria-label={`${props.title}：A ${props.names[0]}，B ${props.names[1]}`}>
        {yt.ticks.map((v) => (
          <g key={"y" + v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 5} y={y(v) + 4} className="tick" textAnchor="end">{fmt(v, yt.digits)}</text>
          </g>
        ))}
        {props.labels.map((g, i) => {
          const cx = L + i * slot + slot / 2, xa = cx - w - 1, xb = cx + 1;
          const ta = fmt(props.a[i], props.d), tb = fmt(props.b[i], props.d);
          return (
            <g key={g}>
              <rect x={xa} y={y(props.a[i])} width={w} height={H - B - y(props.a[i])} rx={Math.min(3, w / 4)} className="ba" data-tip={`${g}\nA ${props.names[0]}：${ta}`} />
              <rect x={xb} y={y(props.b[i])} width={w} height={H - B - y(props.b[i])} rx={Math.min(3, w / 4)} className="bb" data-tip={`${g}\nB ${props.names[1]}：${tb}`} />
              {/* 長條上直接標數值；0 的長條看不到，數值仍會寫出 */}
              {fit && <text x={xa + w / 2} y={y(props.a[i]) - 4} className="vlab" textAnchor="end">{ta}</text>}
              {fit && <text x={xb + w / 2} y={y(props.b[i]) - 4} className="vlab" textAnchor="start">{tb}</text>}
            </g>
          );
        })}
        {xLabels(props.labels.map((_, i) => L + i * slot + slot / 2), props.labels, 2, W - 2, 10).map((l) => (
          <text key={"t" + l.i} x={l.x} y={H - B + 16} className="tick" textAnchor="middle">
            {l.t !== l.full && <title>{l.full}</title>}
            {l.t}
          </text>
        ))}
        <line x1={L} x2={W - R} y1={H - B} y2={H - B} className="axis" />
      </svg>
      <p className="legend small">
        <span className="sw ba" />A {props.names[0]} <span className="sw bb" />B {props.names[1]}
      </p>
    </div>
  );
}

function specSource(run: Run) {
  const ps = run.cfg.partSpec as { part?: string; ver?: number; basis?: string } | null | undefined;
  if (run.cfg.specSrc === "part" && ps) return `料號 ${ps.part} 預設規格 v${ps.ver}${ps.basis === "saved" ? "（存檔時保存）" : ps.basis === "today" ? "（目前版本）" : ""}`;
  return run.sample ? "內建示範規格" : "示範規格（非料號規格）";
}

function ReportDoc(props: { run: Run; trace: TraceInfo; notes: string[]; scope: Scope; view: View; metric: string }) {
  const { run, view, scope } = props;
  const { result, overview } = view;
  const { value: rel } = useCalc("computeRelations", [run], [scope, { metric: props.metric }]);
  if (!rel) return <CalcCard rows={run.rows.length} />;
  const ver = typeof document !== "undefined" ? document.querySelector("#appVer")?.textContent || "" : "";
  const now = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false }) + "（Asia/Taipei，UTC+8）";
  const range = [scope.group === "ALL" ? "全部元件" : `元件群組 ${scope.group}`, scope.comp ? `元件 ${compLabel(run, scope.comp)}` : "", `第 ${view.boardRange[0]}–${view.boardRange[1]} 片（共 ${view.boardsTotal} 片）`].filter(Boolean).join("，");
  const v = result.verdict;
  return (
    <>
      <div className="no-print rp-actions">
        <button type="button" className="btn primary" onClick={() => window.print()}>
          列印或存成 PDF
        </button>
      </div>
      <article className="report-doc" data-testid="report">
        <h1>SPI·SPC 分析報告</h1>
        <p className="small">本列印版不含圖表（管制圖、直方圖、柏拉圖與 3D 模擬未列印）；圖表請看畫面各頁，或用「匯出與分享」的 PDF 報告。</p>
        <table className="kv">
          <tbody>
            <tr>
              <th>產生時間</th>
              <td>{now}</td>
            </tr>
            <tr>
              <th>系統版本</th>
              <td>{ver}</td>
            </tr>
            <tr>
              <th>回合</th>
              <td>{run.name}</td>
            </tr>
            <tr>
              <th>追溯資訊</th>
              <td>{traceLine(props.trace).join("，")}{props.trace.lot.trim() ? `，批號 ${props.trace.lot.trim()}` : ""}，鋼板 {String(props.run.cfg.stencil)} µm</td>
            </tr>
            <tr>
              <th>分析範圍</th>
              <td>{range}</td>
            </tr>
            <tr>
              <th>規格來源</th>
              <td>{specSource(run)}</td>
            </tr>
            {[...props.notes, ...(run.readNotes || [])].map((n) => (
              <tr key={n}>
                <th>{n.split("：")[0]}</th>
                <td>{n.split("：").slice(1).join("：")}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>一、執行摘要</h2>
        <ul>
          <li>
            綜合判定：{v ? v.label : "—"}
            {v && v.reasons && v.reasons.length ? `（${v.reasons.join("；")}）` : ""}
          </li>
          <li data-testid="report-headline">{result.headline}</li>
          <li>實際不良 PPM：{result.defectPpm == null ? "—" : fmtInt(result.defectPpm)}</li>
          <li>最差群組（體積 Cpk）：{overview.worstGroup ?? "—"}</li>
          <li>
            資料：{overview.boards} 片板、{overview.pads.toLocaleString("zh-Hant")} 筆焊墊量測
          </li>
        </ul>

        <h2>二、焦點問題（{result.problemCount} 個）</h2>
        {result.problems.length === 0 ? (
          <p>未偵測到統計上顯著的問題</p>
        ) : (
          <ol data-testid="report-problems">
            {result.problems.map((p) => (
              <li key={p.key}>
                <b>
                  ［{LVL_TEXT[p.lv] || p.lv}］{p.name}
                </b>
                ：{p.title}（{p.count} 項證據）
                {p.actions.length > 0 && <div className="small">建議動作：{p.actions.join("；")}</div>}
              </li>
            ))}
          </ol>
        )}

        <h2>三、量測項目總表</h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>項目</th>
                <th>規格</th>
                <th className="num">平均</th>
                <th className="num">σ</th>
                <th className="num">Cpk</th>
                <th className="num">超規</th>
              </tr>
            </thead>
            <tbody data-testid="report-metrics">
              {overview.metrics.map((m) => (
                <tr key={m.key}>
                  <th scope="row">
                    {m.label} <span className="small">{m.unit}</span>
                  </th>
                  <td>{specText(m)}</td>
                  <td className="num">{fmt(m.mean, 1)}</td>
                  <td className="num">{fmt(m.sd, 1)}</td>
                  <td className="num">
                    {fmt(m.cpk)}
                    {m.cpkGroup ? ` ${m.cpkGroup}` : ""}
                  </td>
                  <td className="num">{m.outPct == null ? "—" : `${fmt(m.outPct, 1)} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>四、不良類型</h2>
        {overview.pareto.length === 0 ? (
          <p>無不良焊墊</p>
        ) : (
          <ul>
            {overview.pareto.map((p) => (
              <li key={p.code}>
                {p.label}：{p.count.toLocaleString("zh-Hant")}
              </li>
            ))}
          </ul>
        )}

        <h2>五、交叉驗證（{rel.label}）</h2>
        <div className="scroll">
          <table className="checks">
            <thead>
              <tr>
                <th>面向</th>
                <th>來源</th>
                <th>判定</th>
                <th>依據</th>
              </tr>
            </thead>
            <tbody>
              {rel.checks.map((x) => (
                <tr key={x.k}>
                  <th scope="row">{x.k}</th>
                  <td>{x.src}</td>
                  <td>{({ ok: "一致／正常", warn: "警示", ng: "異常", na: "—" } as Record<string, string>)[x.st]}</td>
                  <td className="wrap">{x.ev}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </article>
    </>
  );
}
