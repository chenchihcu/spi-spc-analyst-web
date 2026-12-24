/* render/overview.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, PENDING_VERIFY_LABEL, S, f, fmtPpm, fmtSpecSpan, formatOverviewCpkKpi, issueMetricLabel, overallVerdict, overviewCpkSnapshotKey, stabilityCaveat, stabilityText } from "../core/core.mjs";
import { drawCtrl } from "./control-charts.mjs";
import { GOLAB, currentAnalysisResult, goto, isAgg, scopedFindings } from "./issues.mjs";
import { drawPareto } from "./pareto-cross.mjs";
import { setTab } from "../next/comp-scope.mjs";
import { esc } from "../ui/data-import.mjs";
import { $, $$ } from "../next/dom.mjs";
import { recompute } from "../next/shell.mjs";
/* ---------- 總覽 ---------- */
function hasData(){return Boolean(S.A && S.rows && S.rows.length);}
function kpi(k,v,s,cls=""){return`<div class="kpi ${cls}"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span></div>`}
function capCls(v){return!isFinite(v)?"":v>=1.33?"ok":v>=1?"warn":"ng"}
function renderOverview(){
  if(!hasData()){
    $("#verdict").className="verdict na";$("#vTitle").textContent="尚未載入分析資料";
    $("#vText").textContent="請從「記錄庫」匯入 SPI 量測檔，或開啟量測紀錄。";
    $("#kpis").innerHTML='<p class="note" style="grid-column:1/-1;padding:12px 0">尚無分析數據</p>';
    $("#ovChartSub").textContent="—";
    $("#acts").innerHTML='<li style="grid-column:1/-1"><div class="note">匯入資料後將自動產生處置建議。</div><div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="primary" data-goto-import>前往匯入</button><button type="button" data-load-sample>載入範例資料</button></div></li>';
    return;
  }
  const A=S.A,u=METRICS[A.m].unit,xv=A.xv,res=currentAnalysisResult(),ov=res.verdict||overallVerdict(S,scopedFindings());
  const msg={ok:["製程穩定且能力足夠","各項圖表與檢定結論一致，未見需立即處置的訊號。"],warn:["存在需要追蹤的訊號","部分圖表出現判異或能力不足，建議至「交叉驗證」查看哪些證據互相佐證。"],ng:["偵測到需要立即處置的異常","偵測到嚴重異常或製程能力不足，建議鎖定問題板號並啟動原因調查。"]}[ov.level]||["製程穩定且能力足夠","未見需立即處置的訊號。"];
  $("#verdict").className="verdict "+ov.level;$("#vTitle").textContent=msg[0]+"（整體判定："+ov.label+"）";
  $("#vText").textContent=res.headline+"。"+(ov.reasons&&ov.reasons.length?ov.reasons.join("；"):"未見需立即處置的訊號。")+(A.worst&&A.worst.defects?` 最差板 ${A.worst.board}，不良焊墊 ${A.worst.defects} 個。`:"");
  const defTot=res.defectPads;
  const snapKey=overviewCpkSnapshotKey(S);
  const cpkLive=formatOverviewCpkKpi(A.cap,S.pendingVerify);
  if(!S.ovCapSnap||S.ovCapSnapKey!==snapKey){S.ovCapSnap=cpkLive;S.ovCapSnapKey=snapKey}
  const cpkShow=S.ovCapSnap;
  const cpkVal=S.pendingVerify?PENDING_VERIFY_LABEL:(A.cap&&isFinite(A.cap.cpk)?f(A.cap.cpk):cpkShow.value);
  const cpkSub=S.pendingVerify?(cpkShow.sub||"開孔覆蓋率未滿"):A.cap?((A.cap.reason?A.cap.reason+" · ":"")+stabilityCaveat(A)+(A.cap.mixed?`${isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${A.cap.worst} · 規格 ${fmtSpecSpan(A.cap,0)} ${u}`:`規格 ${fmtSpecSpan(A.sp)} ${u}`)):"未設定規格";
  const capGroupLabel=A.cap&&A.cap.mixed?(isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"):"最差群組";
  const defPpm=S.pendingVerify?PENDING_VERIFY_LABEL:res.defectPpm==null?"—":fmtPpm(res.defectPpm);
  $("#kpis").innerHTML=kpi("平均 "+METRICS[A.m].short,f(A.gMean,1)+`<small style="font-size:var(--fs-heading)"> ${u}</small>`,`σ 整體 ${f(A.overallSd,2)} · 組內 ${f(A.sigmaW,2)}`)
    +kpi("Cpk"+(A.cap&&A.cap.mixed&&isFinite(A.cap.cpk)?"（最差群組）":""),cpkVal,cpkSub,S.pendingVerify?"warn":(A.cap?capCls(A.cap.cpk):""))
    +kpi("Ppk"+(A.cap&&A.cap.mixed?`（${capGroupLabel}）`:""),A.cap&&isFinite(A.cap.ppk)?f(A.cap.ppk):"—",A.cap?(stabilityCaveat(A)+"長期 σ") :"",A.cap?capCls(A.cap.ppk):"")
    +kpi("製程穩定性",stabilityText(A),A.stable===null?A.xs.reason:"X̄ 圖 Nelson 規則判定",A.stable===null?"warn":A.stable?"ok":"ng")
    +kpi("判異點數",A.stable===null?"—":(A.nelX||A.nel).flag.size,A.stable===null?"穩定性無法判定":`X̄ 圖 ${(A.nelX||A.nel).rules.filter(r=>r.idx.length&&r.id!==7).length} 條 Nelson 規則觸發`,A.stable===null?"warn":(A.nelX||A.nel).flag.size?"ng":"ok")
    +kpi("不良 PPM",defPpm,`不良焊墊 ${defTot} 處（全部判定項目）`,S.pendingVerify?"warn":(defTot?"warn":"ok"))
    +kpi("樣本",A.N.toLocaleString(),`${A.boards.length} 片板 · ${A.pads.length} 個焊墊位置`);
  $("#ovChartSub").textContent=chartName()+" · "+METRICS[A.m].short;
  /* 卡片等級以文字 pill 標示（不只靠色條）；跨板彙總卡的事實是單一子項，標「子項」並附子項數，避免把子項等級誤讀成卡片等級 */
  const acts=scopedFindings().filter(x=>x.lv!=="info").slice(0,4).map(x=>({lv:x.lv,t:`#${x.id} ${x.title}`,d:`${issueMetricLabel(x,METRICS)} · `+(isAgg(x)?`子項（共 ${x.sig.rows.length} 筆，最嚴重者在前）：`:"")+x.facts[0]+"。推論："+x.cause,btn:GOLAB[x.go&&x.go.tab]||"查看",go:()=>goto(x.go,x)}));
  $("#acts").innerHTML=acts.length?acts.map((a,i)=>`<li><span class="lv" style="background:var(--${a.lv})"></span><div><b><span class="pill ${a.lv}">${a.lv==="ng"?"嚴重":"警示"}</span> ${esc(a.t)}</b><div class="note">${esc(a.d)}</div></div><button data-act="${i}">${a.btn}</button></li>`).join(""):'<li><span class="lv" style="background:var(--ok)"></span><div><b>目前無需處置</b><div class="note">持續監控即可；換線或加錫膏後再檢視一次 EWMA。</div></div><span></span></li>';
  $$("#acts [data-act]").forEach(b=>b.onclick=()=>acts[+b.dataset.act].go());
  drawCtrl("cOvCtrl",true);drawPareto("cOvPareto");
}

function chartName(chart=S.chart){return{xbars:"X̄-S",xbarr:"X̄-R",imr:"I-MR",p:"P′ 圖",u:"U′ 圖",g:"G 圖",ewma:"EWMA",cusum:"CUSUM"}[chart]||"管制圖"}
function goBoard(b){if(!b)return;S.board=b;$("#selBoard").value=b;setTab("sim3d")}
function goPad(p){S.chart="imr";S.pad=p;$("#selChart").value="imr";recompute(true);S.controlSub="uni";setTab("control");window.scrollTo({top:0,behavior:"smooth"})}
const clickOpts=labs=>({onClick:(e,_,ch)=>{const el=ch.getElementsAtEventForMode(e,"index",{intersect:false},true)[0];if(el)goBoard(labs[el.index])},onHover:(e,els,ch)=>{ch.canvas.style.cursor="pointer"}});
export { capCls, chartName, clickOpts, goBoard, goPad, hasData, kpi, renderOverview };
