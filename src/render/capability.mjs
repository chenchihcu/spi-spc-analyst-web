/* render/capability.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, PENDING_VERIFY_LABEL, S, adVerdict, advAnalyze, calcCaCpQuadrant, calcRollingCpk, compKeyOf, computeSidedPpmBlock, f, fmtPpm, fmtSpecSpan, formatSidedPpmBlock, hasTwoSpec, inScopeS, invPhi, isAllGrp, isNumLim, quant, scopeLabel, scopeParts, scopeSpecGroup, specOfGroup, stabilityCaveat } from "../core/core.mjs";
import { V, __set_V } from "./advanced.mjs";
import { capCls, goPad, hasData, kpi } from "./overview.mjs";
import { setCompFromShortcut } from "../next/comp-scope.mjs";
import { esc } from "../ui/data-import.mjs";
import { $, css } from "../next/dom.mjs";
import { baseOpts, chartCaptionFontPx, getExtStats, mk } from "../next/shell.mjs";
/* ---------- 能力 ---------- */
/* 排序後的量測值：同一組分析列（量測層快取共用同一陣列）只排序一次；hpct 會被重算覆寫，不快取（唯讀共用） */
const SORTED=new WeakMap();
function sortedVals(rows,m){if(m==="hpct")return rows.map(r=>r[m]).sort((a,b)=>a-b);let o=SORTED.get(rows);if(!o)SORTED.set(rows,o={});return o[m]||(o[m]=rows.map(r=>r[m]).sort((a,b)=>a-b))}
/* 能力頁的 PPM 卡片。混合群組時 cap.ppmExp／ppmObs 是最差 Cpk 群組（cap.worst）自己的值，與旁邊的 Cpk／Ppk 同一母體；
   全部群組的結果在 cap.ppmExpAll（只算 Cpk 有效的群組，排除 cap.ppmExpAllExcl 個）與 cap.ppmObsAll。
   kpi(標題, 值, 副標, 等級)；等級沿用 ppmCls：> 2700 為 ng、> 63 為 warn */
const ppmCls=v=>v>2700?"ng":v>63?"warn":"ok";
function capPpmCards(cap,specTitle){
  if(!cap.mixed)return kpi("預估 PPM",fmtPpm(cap.ppmExp),"常態假設下超規",ppmCls(cap.ppmExp))+kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),"實際超規比例",ppmCls(cap.ppmObs));
  const w=`${isFinite(cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${esc(cap.worst)}`,excl=cap.ppmExpAllExcl>0?`；預估排除 ${cap.ppmExpAllExcl} 個無法計算的群組`:"";
  return kpi("預估 PPM",fmtPpm(cap.ppmExp),`${w} · 常態假設下超規`,ppmCls(cap.ppmExp))
    +kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),`${w} · 實際超規比例`,ppmCls(cap.ppmObs))
    +kpi("全部群組 PPM",`${fmtPpm(cap.ppmExpAll)} / ${fmtPpm(cap.ppmObsAll)}`,`預估（依樣本數加權）/ 實際超規${excl}`,ppmCls(Math.max(isFinite(cap.ppmExpAll)?cap.ppmExpAll:0,cap.ppmObsAll||0))+" wide");
}
/* 直方圖分箱（Freedman–Diaconis，組數限 8–45）：能力頁與報告共用，兩邊的組距與頻數相同 */
function histBins(A){const all=sortedVals(A.rows,A.m),n=all.length,iqr=quant(all,.75)-quant(all,.25);
  let bw=2*iqr/Math.cbrt(n)||1;const lo=Math.min(all[0],A.hasSpec&&isNumLim(A.sp?.lsl)?A.sp.lsl:all[0]),hi=Math.max(all[n-1],A.hasSpec&&isNumLim(A.sp?.usl)?A.sp.usl:all[n-1]);let nb=Math.ceil((all[n-1]-all[0])/bw);if(nb>45){bw=(all[n-1]-all[0])/45;nb=45}if(nb<8){bw=(all[n-1]-all[0])/8||1;nb=8}
  const bins=Array.from({length:nb},(_,i)=>({x:all[0]+bw*(i+.5),x0:all[0]+bw*i,x1:all[0]+bw*(i+1),y:0}));all.forEach(v=>{const i=Math.min(nb-1,Math.floor((v-all[0])/bw));bins[i].y++});
  return{n,bw,nb,lo,hi,bins}}
function renderCap(){
  if(!hasData()){
    $("#capGrp").hidden=true;
    $("#capKpis").innerHTML='<p class="note" style="grid-column:1/-1;padding:12px 0">尚未載入量測資料，無法計算製程能力。</p>';
    return;
  }
  const A=S.A,u=METRICS[A.m].unit,cap=A.cap;
  const pre=cap?stabilityCaveat(A)+(cap.mixed?`${isFinite(cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${cap.worst} · `:""):"";
  $("#capGrp").hidden=!(cap&&cap.mixed);
  const specTitle = METRICS[A.m].short;
  const pv=S.pendingVerify,gCpk=v=>pv?PENDING_VERIFY_LABEL:(isFinite(v)?f(v):"—"),gPpm=v=>pv?PENDING_VERIFY_LABEL:(isFinite(v)?fmtPpm(v):"—");
  if(cap&&cap.mixed)$("#capGrpTbl").innerHTML=`<thead><tr><th>元件群組</th><th>n</th><th>平均</th><th>規格${cap.perGroupSpec?"（含群組覆寫）":""}</th><th>Cp</th><th>Cpk</th><th>Cpk 95% 信賴區間（以板數計）</th><th>Ppk</th><th>預估 PPM</th><th>超規 PPM（${specTitle}）</th></tr></thead><tbody>`+cap.groups.map(g=>`<tr><td>${esc(g.g)}</td><td class="mono">${g.n}</td><td class="mono">${f(g.mu,1)}</td><td class="mono">${fmtSpecSpan(g,0)}</td><td class="mono">${isFinite(g.cp)?f(g.cp):"—"}</td><td class="mono"><span class="pill ${pv?"warn":capCls(g.cpk)}">${gCpk(g.cpk)}</span></td><td class="mono">${isFinite(g.ci[0])?f(g.ci[0])+" – "+f(g.ci[1]):(g.reason?esc(g.reason):"—")}</td><td class="mono">${isFinite(g.ppk)?f(g.ppk):"—"}</td><td class="mono">${gPpm(g.ppmExp)}</td><td class="mono">${gPpm(g.ppmObs)}</td></tr>`).join("")+"</tbody>";
  const unitWarn = A.unitMismatch ? `<div class="pill warn" style="margin-bottom:8px">⚠️ 疑似單位不符（規格中心距資料平均 >10σ 或 |Cpk|>50）</div>` : "";
  const cpkPpkNotice = (cap && isFinite(cap.sw) && cap.sw > cap.sl) ?   /* 與卡片上的 Cp/Pp 同一群組比較 */ `<div class="note" style="margin-bottom:8px">ℹ️ 組內變異大於整體變異（Cpk < Ppk）：板間差異很小，或子群組內混了不同元件（請確認元件群組欄）。</div>` : "";
  const capHasValue=cap&&[cap.cp,cap.cpk,cap.pp,cap.ppk].some(Number.isFinite);
  const cpNA=cap&&!hasTwoSpec(cap)?"單邊規格不定義 Cp":cap?.reason||"組內變異無法估計";
  const ppNA=cap&&!hasTwoSpec(cap)?"單邊規格不定義 Pp":"長期潛在能力";
  const capCards = cap && (S.pendingVerify||capHasValue) ? (
    kpi("Cp",S.pendingVerify?PENDING_VERIFY_LABEL:f(cap.cp),pre+(isFinite(cap.cp)?"短期潛在能力":cpNA),S.pendingVerify?"warn":capCls(cap.cp))+kpi("Cpk",S.pendingVerify?PENDING_VERIFY_LABEL:f(cap.cpk),pre+(isFinite(cap.cpk)?`短期實際能力 · 95% 信賴區間 ${f(cap.ci[0])} – ${f(cap.ci[1])}（以 ${cap.nb} 片板計）`:cap.reason||"組內變異無法估計"),S.pendingVerify?"warn":capCls(cap.cpk))+kpi("Pp",f(cap.pp),ppNA,capCls(cap.pp))+kpi("Ppk",f(cap.ppk),"長期實際能力",capCls(cap.ppk))+(S.pendingVerify?kpi("預估 PPM",PENDING_VERIFY_LABEL,"開孔覆蓋率未滿","warn")+kpi(`超規 PPM（${specTitle}）`,PENDING_VERIFY_LABEL,"開孔覆蓋率未滿","warn"):capPpmCards(cap,specTitle))
  ) : cap && cap.reason === "無規格" ? (
    kpi("Cp","無規格","未設定規格界限")+kpi("Cpk","無規格","未設定規格界限")+kpi("Pp","無規格","未設定規格界限")+kpi("Ppk","無規格","未設定規格界限")+kpi("預估 PPM","無規格","未設定規格界限")+kpi(`超規 PPM（${specTitle}）`,"無規格","未設定規格界限")
  ) : cap && cap.reason ? (
    kpi("製程能力", "無法定義", cap.reason, "warn") + (isFinite(cap.ppmObs) ? kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),"實際超規比例",cap.ppmObs>2700?"ng":cap.ppmObs>63?"warn":"ok") : "")
  ) : kpi("規格","未設定","請於上方輸入 LSL / USL");
  $("#capKpis").innerHTML = unitWarn + cpkPpkNotice + capCards;

  // 非常態分佈模型狀態與卡片渲染
  const nn = A.nonNormal;
  const selDist = $("#selCapDist");
  if (selDist) selDist.value = S.capDistMode || "auto";
  const nnCard = $("#capNonNormalCard");
  if (nnCard) {
    if (nn && nn.valid) {
      nnCard.hidden = false;
      const isIso = nn.method === "ISO-Percentile";
      const fitDetail = isIso
        ? `X0.135% = ${f(nn.x00135,1)}，X50% = ${f(nn.x50,1)}，X99.865% = ${f(nn.x99865,1)}`
        : nn.method === "Johnson"
        ? `Johnson ${nn.family}（AD p = ${f(nn.adP, 3)}）`
        : `Box-Cox（λ = ${nn.lambda}，AD p = ${f(nn.adP, 3)}）`;
      const ppkVal = f(nn.ppk);
      const ppmVal = fmtPpm(isFinite(nn.ppmExp) ? nn.ppmExp : nn.ppmObs);
      const isSkewed = Math.abs(A.sk.skew) > 0.5 || (A.ad && A.ad.p < 0.05);
      nnCard.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <h4 style="margin:0 0 4px"><span class="pill ${capCls(nn.ppk)}">${nn.method}</span> 非常態製程能力分析 <small>${fitDetail}</small></h4>
          <p class="note" style="margin:0">${isSkewed ? `⚠️ 原始數據偏離常態分佈（偏態 ${f(A.sk.skew, 2)}），常態 Cpk 可能失真；建議依 ${nn.method} 評估能力。` : `數據經 ${nn.method} 檢驗轉換，提供非對稱公差之等效能力評估。`}</p>
        </div>
        <div style="display:flex;gap:16px;align-items:center">
          <div style="text-align:right"><span class="note">轉換等效 Ppk</span><div class="num" style="font-size:var(--fs-icon);font-weight:700">${ppkVal}</div></div>
          <div style="text-align:right"><span class="note">等效預估 PPM</span><div class="num" style="font-size:var(--fs-icon);font-weight:700">${ppmVal}</div></div>
        </div>
      </div>`;
    } else {
      nnCard.hidden = true;
    }
  }
  const all=sortedVals(A.rows,A.m),{n,bw,lo,hi,bins}=histBins(A);
  const curve=[];for(let i=0;i<=80;i++){const x=lo-(hi-lo)*.05+(hi-lo)*1.1*i/80;curve.push({x,y:n*bw*Math.exp(-.5*((x-A.gMean)/A.overallSd)**2)/(A.overallSd*Math.sqrt(2*Math.PI))})}
  const mixN=A.mixed&&A.eta2>=.06;
  $("#histSub").textContent=`n = ${n.toLocaleString()} · 組距 ${f(bw,2)} ${u}`+(mixN?` · ${A.groups.length} 個元件群組混合：常態曲線與規格線僅供參考，請選單一群組判讀`:"");
  const ng=css("--ng");
  mk("cHist",{type:"bar",data:{datasets:[{type:"bar",data:bins,backgroundColor:css("--series2")+"AA",borderColor:css("--series2"),borderWidth:0,barPercentage:1,categoryPercentage:1,grouped:false},{type:"line",data:curve,borderColor:css("--accent"),borderWidth:2,pointRadius:0}]},
    options:baseOpts({scales:{x:{type:"linear",min:lo-(hi-lo)*.05,max:hi+(hi-lo)*.05,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}},
      plugins:{legend:{display:false},vlines:{lines:A.hasSpec?[{v:A.sp.lsl,c:ng,t:"LSL"},{v:A.sp.usl,c:ng,t:"USL"},{v:A.sp.tgt,c:css("--muted"),t:"T",dash:[2,3]}].filter(l=>isNumLim(l.v)):[]},tooltip:{callbacks:{title:i=>f(i[0].raw.x,2)+" "+u,label:i=>i.datasetIndex===0?i.raw.y+" 點":"常態 "+f(i.raw.y,1)}}}})});
  const step=Math.max(1,Math.floor(n/500)),qq=[];for(let i=0;i<n;i+=step)qq.push({x:invPhi((i+.5)/n),y:all[i]});
  const zr=[-3.5,3.5];
  const adSampledTxt = A.ad && A.ad.sampled ? `（抽樣 n=${A.ad.sampled}）` : "";
  const swTxt = A.sw && A.sw.valid ? ` · SW W ${f(A.sw.w,4)}，p ${A.sw.p<.001?"< 0.001":"= "+f(A.sw.p,3)}` : (A.sw && A.sw.reason ? ` · SW: ${esc(A.sw.reason)}` : "");
  $("#qqSub").textContent=mixN?"元件群組混合，常態性不具意義；請選單一群組":`AD ${adSampledTxt}p ${A.ad.p<.001?"< 0.001":"= "+f(A.ad.p,3)} · ${adVerdict(A.ad)}${swTxt}`;
  mk("cQQ",{type:"scatter",data:{datasets:[{data:qq,pointRadius:2,backgroundColor:css("--series2")},{type:"line",data:zr.map(z=>({x:z,y:A.gMean+z*A.overallSd})),borderColor:css("--accent"),borderWidth:1.6,pointRadius:0}]},
    options:baseOpts({scales:{x:{type:"linear",min:-3.6,max:3.6,title:{display:true,text:"理論常態分位數 z",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{title:{display:true,text:METRICS[A.m].short+" ("+u+")",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}}})});
  const boxGroup = (document.getElementById("selBoxGroup") && document.getElementById("selBoxGroup").value) || S.boxGroup || "board";
  let B = A.byBoard, labels = B.map(b => b.board);
  if (boxGroup === "group") {
    B = A.groups.map(g => {
      const vals = A.rows.filter(r => r.group === g.g).map(r => r[A.m]).filter(v => v != null && isFinite(v)).sort((a, b) => a - b);
      return {
        board: g.g, n: vals.length, min: vals[0] || 0, max: vals[vals.length - 1] || 0,
        med: quant(vals, 0.5) || 0, q1: quant(vals, 0.25) || 0, q3: quant(vals, 0.75) || 0
      };
    });
    labels = B.map(b => b.board);
  } else if (boxGroup === "pad") {
    const padMap = new Map();
    for (const r of A.rows) {
      if (r[A.m] == null || !isFinite(r[A.m])) continue;
      let arr = padMap.get(r.pad);
      if (!arr) padMap.set(r.pad, arr = []);
      arr.push(r[A.m]);
    }
    const padStats = [];
    for (const [p, vals] of padMap.entries()) {
      if (vals.length >= 3) {
        vals.sort((a, b) => a - b);
        padStats.push({
          board: p, n: vals.length, min: vals[0], max: vals[vals.length - 1],
          med: quant(vals, 0.5), q1: quant(vals, 0.25), q3: quant(vals, 0.75)
        });
      }
    }
    B = padStats.slice(0, 30);
    labels = B.map(b => b.board);
  }
  const col = B.map(b => boxGroup === "board" && A.xOut.has(b.board) ? ng : css("--series2"));   // xOut 是板號集合，只在依板分組時可比對
  mk("cBox",{type:"bar",data:{labels,datasets:[
    {data:B.map(b=>[b.min,b.max]),backgroundColor:css("--muted"),barPercentage:.12,categoryPercentage:1,grouped:false},
    {data:B.map(b=>[b.q1,b.q3]),backgroundColor:col.map(c=>c+"55"),borderColor:col,borderWidth:1.2,barPercentage:.6,categoryPercentage:1,grouped:false},
    {type:"line",data:B.map(b=>b.med),showLine:false,pointStyle:"line",pointRadius:9,pointBorderWidth:2,borderColor:css("--ink"),pointBorderColor:css("--ink")}]},
    options:baseOpts({plugins:{legend:{display:false},vlines:{},tooltip:{callbacks:{label:i=>{const b=B[i.dataIndex];return`中位 ${f(b.med,1)}  Q1 ${f(b.q1,1)}  Q3 ${f(b.q3,1)}  範圍 ${f(b.min,1)}–${f(b.max,1)}`}}}}})});
  renderPadCpkRank();
  renderSidedPpmBlock();
  renderCaCpQuadrant();
  renderRollingCpk();
}
function buildCaCpChartCfg(res,colors){
  const colMap={healthy:colors.ok,offCenter:colors.warn,highVar:colors.acc,both:colors.ng};
  const valid=res.pts.filter(p=>!p.zeroVar&&p.cp!=null);
  const yMax=res.softYMax||3.5;
  const maxAbsCa=Math.max(40,...valid.map(p=>Math.abs(p.ca)));
  const xLim=Math.min(150,Math.ceil(maxAbsCa/10)*10);
  // Cpk = 1.33 等值曲線：Cp = 1.33 / (1 - |Ca|/100)
  const isoPts=[];
  for(let ca=-Math.min(95,xLim);ca<=Math.min(95,xLim);ca+=5){
    const cp=1.33/(1-Math.abs(ca)/100);
    if(cp<=yMax*1.05)isoPts.push({x:ca,y:Math.min(yMax,cp)});
  }
  return{
    type:"scatter",
    data:{datasets:[
      {label:"分組",data:valid.map(p=>({x:Math.max(-xLim,Math.min(xLim,p.ca)),y:Math.min(yMax,p.cp),meta:p})),
        pointRadius:valid.map(p=>Math.max(4,Math.min(10,3+Math.log10(Math.max(10,p.n))*2))),
        pointStyle:valid.map(p=>p.capped?"triangle":"circle"),
        backgroundColor:valid.map(p=>colMap[p.zone]||colors.s2),
        borderColor:valid.map(p=>colMap[p.zone]||colors.s2)},
      {type:"line",label:"Cpk = 1.33 等值線",data:isoPts,borderColor:colors.ok,borderDash:[6,4],borderWidth:1.3,pointRadius:0,tension:0},
      {type:"line",label:"Cp = 1.33",data:[{x:-xLim,y:1.33},{x:xLim,y:1.33}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = −25%",data:[{x:-25,y:0},{x:-25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = +25%",data:[{x:25,y:0},{x:25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{
        x:{min:-xLim,max:xLim,title:{display:true,text:"準度偏移 Ca (%)",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}},
        y:{min:0,max:yMax,title:{display:true,text:"精密度 Cp",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}}
      },
      plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{
        const p=i.raw&&i.raw.meta;if(!p)return"";
        const zLbl={healthy:"健康製程",offCenter:"偏心可調回",highVar:"變異過大",both:"雙重失控"}[p.zone]||"";
        return`${p.key} (n=${p.n}) · Ca ${f(p.ca,1)}% · Cp ${f(p.cp,2)}${p.capped?"（超過軟上限）":""} · Cpk ${f(p.cpk,2)} · ${zLbl}`;
      }}}}
    })
  };
}
function caCpScopeSpec(){const keyFn=S.comp?(r=>r.pad||r.pin||"焊墊"):(!isAllGrp(S.group)?(r=>compKeyOf(r)):(r=>r.group));const unitLbl=S.comp?"焊墊":(!isAllGrp(S.group)?"元件":"群組");return{keyFn,unitLbl};}
function renderCaCpQuadrant(){
  if(!$("#cCaCp")||!hasData()||!S.A)return;
  const A=S.A,sub=$("#cacpSub"),msg=$("#cacpMsg");
  const{keyFn,unitLbl}=caCpScopeSpec();
  const res=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn,r=>specOfGroup(S,r.group,A.m)),unitLbl);
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.textContent=res&&res.reason||"無法繪製四象限圖";}
    mk("cCaCp",{type:"scatter",data:{datasets:[]},options:baseOpts()});
    return;
  }
  const c=res.counts;
  const asymNote=res.asymmetricTarget?" · Ca 以規格中點計算，與 Cpk 嚴格對應":"";
  const capNote=res.pts.some(p=>p.capped)?` · 縱軸軟上限 ${f(res.softYMax,1)}`:"";
  if(sub)sub.textContent=`${METRICS[A.m].short} · ${res.pts.length} 個${unitLbl}（健康 ${c.healthy} · 偏心 ${c.offCenter} · 變異大 ${c.highVar} · 雙失控 ${c.both}）${asymNote}${capNote}`;
  if(msg){msg.hidden=!c.zeroVar;if(c.zeroVar)msg.textContent=`另有 ${c.zeroVar} 個${unitLbl}變異為零，未繪製於 Cp 軸。`;}
  const colors={ok:css("--ok"),warn:css("--warn"),acc:css("--accent"),ng:css("--ng"),s2:css("--series2"),grid:css("--grid"),muted:css("--muted")};
  mk("cCaCp",buildCaCpChartCfg(res,colors));
}
function buildRollingCpkChartCfg(res,colors){
  const labs=res.pts.map(p=>p.lab);
  return{
    type:"line",
    data:{labels:labs,datasets:[
      {label:"Cpk",data:res.pts.map(p=>p.cpk),borderColor:colors.s2,borderWidth:2,pointRadius:3,tension:0.15,spanGaps:true},
      {label:"Cp",data:res.pts.map(p=>p.cp),borderColor:colors.acc,borderDash:[5,3],borderWidth:1.4,pointRadius:2,tension:0.15,spanGaps:true},
      {label:"1.33 合格",data:labs.map(()=>1.33),borderColor:colors.ok,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"1.00 警戒",data:labs.map(()=>1.0),borderColor:colors.ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{y:{min:0,grid:{color:colors.grid},ticks:{color:colors.muted}}},
      plugins:{legend:{display:true,labels:{color:colors.muted,boxWidth:12}},tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${i.raw==null?"—":f(i.raw,2)}`}}}
    })
  };
}
function renderRollingCpk(){
  if(!$("#cRollCpk")||!hasData()||!S.A)return;
  const A=S.A,sub=$("#rollCpkSub"),msg=$("#rollCpkMsg");
  const wSel=+$("#selRollWin")?.value||5;
  const res=getExtStats("rollcpk",()=>{
    const byB=new Map();
    for(const r of A.rows){let l=byB.get(r.board);if(!l){l=[];byB.set(r.board,l)}l.push(r[A.m])}
    return calcRollingCpk(A.boards.map(b=>({lab:b,vals:byB.get(b)||[]})),A.sp,wSel);
  },String(wSel));
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.textContent=res&&res.reason||"板數不足，無法計算滑動 Cpk";}
    mk("cRollCpk",{type:"line",data:{labels:[],datasets:[]},options:baseOpts()});
    return;
  }
  const slopeTxt=res.slope!=null?(res.slope<-0.02?` · 衰退斜率 ${f(res.slope,3)}/板`:res.slope>0.02?` · 上升斜率 +${f(res.slope,3)}/板`:" · 趨勢平穩"):"";
  const normNote=(S.capDistMode&&S.capDistMode!=="normal")?" · 滑動趨勢採常態估算":"";
  if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)} · 視窗 ${res.windowSize} 板${slopeTxt}${normNote}`;
  if(msg){msg.hidden=!res.downgraded;if(res.downgraded)msg.textContent=`總板數少於所選視窗，已自動調整為 ${res.windowSize} 板。`;}
  const colors={ok:css("--ok"),ng:css("--ng"),acc:css("--accent"),s2:css("--series2"),grid:css("--grid"),muted:css("--muted")};
  mk("cRollCpk",buildRollingCpkChartCfg(res,colors));
}


function renderPadCpkRank(){
  if(!$("#cPadCpk")||!hasData())return;
  const A=S.A;__set_V(V||advAnalyze(S,A));
  const ink=css("--muted"),ng=css("--ng"),warn=css("--warn"),ok=css("--ok");
  const pc=V.padCpk.slice(0,15);$("#pcSub").textContent=`${METRICS[A.m].short} · ${V.padCpk.length} 個焊墊位置中 ${V.padCpk.filter(p=>p.cpk<1.33).length} 個 < 1.33`;
  $("#cPadCpk").parentElement.style.height=Math.max(260,pc.length*24+60)+"px";
  mk("cPadCpk",{type:"bar",data:{labels:pc.map(p=>p.pad),datasets:[{data:pc.map(p=>p.cpk),backgroundColor:pc.map(p=>p.cpk<1?ng:p.cpk<1.33?warn:ok)}]},
    options:baseOpts({indexAxis:"y",scales:{x:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}}},y:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()},autoSkip:false},grid:{display:false}}},plugins:{legend:{display:false},vlines:{lines:[{v:1,c:ng,t:"1.00"},{v:1.33,c:warn,t:"1.33"}]},tooltip:{callbacks:{label:i=>{const p=pc[i.dataIndex];return`Cpk ${f(p.cpk)} · 平均 ${f(p.mean,1)} · σ ${f(p.sd,2)} · ${p.group}`}}},
      onClick:(e,els)=>{if(els[0])goPad(pc[els[0].index].pad)},onHover:(e,els,ch)=>{ch.canvas.style.cursor=els.length?"pointer":"default"}}})});
  /* 最差焊墊所屬元件：一鍵把分析範圍縮到該元件（已在單一元件範圍時不顯示） */
  const box=$("#pcScope");if(box){const inS=inScopeS,worst=pc[0],r0=worst&&!S.comp?S.rows.find(r=>r.pad===worst.pad&&r.comp!=null&&r.comp!==""&&inS(r)):null,k=r0&&compKeyOf(r0);
    box.hidden=!k;box.innerHTML=k?`<button type="button" class="scope-only" data-scope-comp="${esc(k)}">只分析此元件：${esc(scopeParts(S.rows).byKey.get(k)?.label||r0.comp)}</button>`:"";
    const b=box.querySelector("button");if(b)b.onclick=()=>setCompFromShortcut(b.dataset.scopeComp)}
}
function renderSidedPpmBlock(){
  if(!$("#sidedPpmKpis")||!hasData())return;
  const curSp=specOfGroup(S,scopeSpecGroup(S),S.metric),rows=S.rows.filter(r=>inScopeS(r));
  const sided=computeSidedPpmBlock(rows,curSp,S.metric,{boards:[...new Set(rows.map(r=>r.board))]});
  const fmtSide=formatSidedPpmBlock(sided,fmtPpm);
  $("#sidedPpmKpis").innerHTML=kpi("低於下限 PPM",fmtSide.belowLslPpm,"")+kpi("高於上限 PPM",fmtSide.aboveUslPpm,"")+kpi("合併事件 DPMO",fmtSide.eventDpmo,"")+kpi("合併板 DPMO",fmtSide.boardDpmo,"");
  if($("#sidedPpmNote"))$("#sidedPpmNote").textContent=fmtSide.note||"";
}
export { SORTED, buildCaCpChartCfg, buildRollingCpkChartCfg, caCpScopeSpec, capPpmCards, histBins, ppmCls, renderCaCpQuadrant, renderCap, renderPadCpkRank, renderRollingCpk, renderSidedPpmBlock, sortedVals };
