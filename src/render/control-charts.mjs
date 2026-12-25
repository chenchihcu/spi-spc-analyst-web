/* render/control-charts.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, S, calcAcfPacf, f, scopeLabel, xbarSigTxt } from "../core/core.mjs";
import { clickOpts, hasData } from "./overview.mjs";
import { esc } from "../ui/data-import.mjs";
import { $, css } from "../next/dom.mjs";
import { baseOpts, getExtStats, mk, withLimits } from "../next/shell.mjs";
/* ---------- 管制圖 ---------- */
function drawCtrl(id,mini,context=null){const A=context?.A||S.A,c=context?.chart||S.chart,ng=css("--ng"),acc=css("--accent"),ink=css("--muted"),s2=css("--series2"),okc=css("--ok");
  const clicks=labs=>context?{onClick:(e,_,ch)=>{const hit=ch.getElementsAtEventForMode(e,"index",{intersect:false},true)[0];if(hit)context.onBoard(ch.data.labels[hit.index])}}:clickOpts(labs);
  const plot=cfg=>{
    if(context){
      const order=context.boards,indices=new Map(cfg.data.labels.map((b,i)=>[b,i]));
      const signals=new Set(order.filter(b=>A.nel.flag.has(indices.get(b))));
      for(const ds of cfg.data.datasets){
        ds.data=order.map(b=>indices.has(b)?ds.data[indices.get(b)]:null);
        for(const key of ["pointRadius","pointBackgroundColor","pointBorderColor"])if(Array.isArray(ds[key]))ds[key]=order.map(b=>indices.has(b)?ds[key][indices.get(b)]:0);
      }
      cfg.data.labels=order;
      const observed=cfg.data.datasets.slice(0,c==="cusum"?2:1);
      for(const ds of observed){
        ds.pointStyle=order.map(b=>context.selected.has(b)?"rectRot":signals.has(b)?"triangle":"circle");
        ds.pointRadius=order.map(b=>context.selected.has(b)?7:3);
      }
      cfg.options.plugins.tooltip={callbacks:{label:i=>i.dataset.label+": "+f(i.raw,3)}};
      context.onPlot?.(cfg.data.datasets.filter(ds=>ds.label),signals);
    }
    mk(id,cfg);
  };
  if(c==="g"){
    const gc=A.gc;
    if(!gc||gc.insufficient){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:gc?gc.reason:"範圍內不良次數少於 2 次，暫無法繪製間隔圖",color:ink}}})});
      return;
    }
    const pts=gc.pts,useLog=($("#selGScale")&&$("#selGScale").value==="log");
    const yVal=v=>useLog?Math.max(0.5,v):v;
    const opts=baseOpts(withLimits({
      ...clicks(pts.map(p=>p.board)),
      scales:useLog?{y:{type:"logarithmic",min:0.5,grid:{color:css("--grid")},ticks:{color:ink}}}:undefined,
      plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{const p=pts[i.dataIndex];return`間隔 ${p.g} 焊墊 · 板 ${p.board}${p.burst?"（連續不良叢發）":p.belowLcl?"（低於 LCL）":p.aboveUcl?"（良率改善）":""}`}}}}
    },[{n:"UCL",v:yVal(gc.ucl),c:okc},{n:"中位CL",v:yVal(gc.clMed),c:acc},{n:"LCL",v:yVal(gc.lcl),c:ng}],mini));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"不良間隔焊墊數",data:pts.map(p=>yVal(p.g)),borderColor:s2,borderWidth:1.6,tension:0,
        pointRadius:pts.map(p=>(p.burst||p.belowLcl||p.aboveUcl)?(mini?4:5.5):(mini?2:3)),
        pointBackgroundColor:pts.map(p=>(p.burst||p.belowLcl)?ng:p.aboveUcl?okc:s2),
        pointBorderColor:pts.map(p=>(p.burst||p.belowLcl)?ng:p.aboveUcl?okc:s2)},
      {label:"UCL",data:pts.map(()=>yVal(gc.ucl)),borderColor:okc,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"中位 CL",data:pts.map(()=>yVal(gc.clMed)),borderColor:acc,borderWidth:1.2,pointRadius:0},
      {label:"LCL",data:pts.map(()=>yVal(gc.lcl)),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}
    ]},options:opts});
    return;
  }
  if(c==="u"){
    const uc=A.uc;
    if(!uc||uc.insufficient){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:uc?uc.reason:"U′ 圖無法計算",color:ink}}})});
      return;
    }
    const pts=uc.pts,scale=1000,cl=uc.uBar,ucl=pts.map(p=>p.ucl),lcl=pts.map(p=>p.lcl);
    const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map((p,i)=>Math.max(0,cl+sgn*k*((ucl[i]-cl)/3))*scale),borderColor:css("--grid"),borderWidth:1,pointRadius:0,stepped:"middle",borderDash:[2,3]})));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"每千焊墊缺點數",data:pts.map(p=>p.u*scale),borderColor:s2,borderWidth:1.6,tension:0,
        pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),
        pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),
        pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2)},
      {label:"UCL",data:ucl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:"middle"},
      {label:"LCL",data:lcl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:"middle"},
      {label:"CL",data:pts.map(()=>cl*scale),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
      options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{const p=pts[i.dataIndex];return`${f(i.raw,2)} /千焊墊（${p.c} 缺點 / ${p.n} 焊墊） · z ${f(p.z,2)}`}}}}},[{n:"UCL",v:(ucl.at(-1)||0)*scale,c:ng},{n:"CL",v:cl*scale,c:acc},{n:"LCL",v:(lcl.at(-1)||0)*scale,c:ng}],mini))});
    return;
  }
  if(c==="xbarr"){
    const xr=A.xr;
    if(!xr||xr.rejected){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:xr?xr.reason:"X̄-R 無法計算",color:ng}}})});
      return;
    }
    const pts=xr.pts,ucl=pts.map(p=>p.ucl),lcl=pts.map(p=>p.lcl),cl=xr.cl;
    const sig=(xr.uclX-cl)/3;
    const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map(()=>cl+sgn*k*sig),borderColor:css("--grid"),borderWidth:1,pointRadius:0,borderDash:[2,3]})));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"X̄ (平均)",data:pts.map(p=>p.v),borderColor:s2,borderWidth:1.6,pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),tension:0},
      {label:"UCL",data:ucl,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"LCL",data:lcl,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"CL",data:pts.map(()=>cl),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
      options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${f(i.raw,2)} ${METRICS[A.m].unit} · z ${f(pts[i.dataIndex].z,2)}`}}}},[{n:"UCL",v:ucl.at(-1),c:ng},{n:"CL",v:cl,c:acc},{n:"LCL",v:lcl.at(-1),c:ng}],mini))});
    return;
  }
  if(c==="ewma"){const P=A.ewma,out=P.map(p=>p.v>p.ucl||p.v<p.lcl);
    plot({type:"line",data:{labels:P.map(p=>p.lab),datasets:[
      {label:"EWMA",data:P.map(p=>p.v),borderColor:s2,borderWidth:1.8,pointRadius:P.map((_,i)=>out[i]?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map((_,i)=>out[i]?ng:s2),pointBorderColor:P.map((_,i)=>out[i]?ng:s2)},
      {label:"每板平均",data:P.map(p=>p.raw),showLine:false,pointRadius:mini?1.5:2.5,pointBackgroundColor:ink,pointBorderColor:"transparent"},
      {label:"UCL",data:P.map(p=>p.ucl),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{label:"LCL",data:P.map(p=>p.lcl),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"CL",data:P.map(()=>A.gMean),borderColor:acc,borderWidth:1.2,pointRadius:0}]},
      options:baseOpts(withLimits({...clicks(P.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex<2,callbacks:{label:i=>(i.datasetIndex?"板平均 ":"EWMA ")+f(i.raw,2)+" "+METRICS[A.m].unit}}}},[{n:"UCL",v:P.at(-1)?.ucl,c:ng},{n:"CL",v:A.gMean,c:acc},{n:"LCL",v:P.at(-1)?.lcl,c:ng}],mini))});return}
  if(c==="cusum"){const P=A.cusum.pts,h=A.cusum.h,out=P.map(p=>p.cp>h||p.cm>h);
    plot({type:"line",data:{labels:P.map(p=>p.lab),datasets:[
      {label:"C+",data:P.map(p=>p.cp),borderColor:s2,borderWidth:1.8,pointRadius:P.map((p,i)=>p.cp>h?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map(p=>p.cp>h?ng:s2),pointBorderColor:"transparent"},
      {label:"C−",data:P.map(p=>-p.cm),borderColor:acc,borderWidth:1.8,borderDash:[5,3],pointRadius:P.map((p,i)=>p.cm>h?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map(p=>p.cm>h?ng:acc),pointBorderColor:"transparent"},
      {label:"+h",data:P.map(()=>h),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{label:"−h",data:P.map(()=>-h),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}]},
      options:baseOpts(withLimits({...clicks(P.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex<2,callbacks:{label:i=>(i.datasetIndex?"C− ":"C+ ")+f(Math.abs(i.raw),2)+" σ"}}}},[{n:"+h",v:h,c:ng},{n:"−h",v:-h,c:ng}],mini))});return}
  const pts=c==="imr"?A.imr.pts:c==="p"?A.pc.pts:A.xs.pts;
  const ucl=c==="imr"?pts.map(()=>A.imr.ucl):pts.map(p=>p.ucl),lcl=c==="imr"?pts.map(()=>A.imr.lcl):pts.map(p=>p.lcl),cl=c==="imr"?A.imr.cl:c==="p"?A.pc.cl:A.xs.cl;
  const sig=c==="imr"?(A.imr.ucl-A.imr.cl)/3:null;
  const scale=c==="p"?100:1;   // P′ 圖以 % 顯示：資料、界限與分區線都要乘同一倍數
  const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map((p,i)=>{let v=cl+sgn*k*((c==="imr"?sig:(ucl[i]-cl)/3));if(c==="p")v=Math.max(0,Math.min(1,v));return v*scale}),borderColor:css("--grid"),borderWidth:1,pointRadius:0,stepped:c==="p"?"middle":false,borderDash:[2,3]})));
  plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
    {label:"量測",data:pts.map(p=>p.v*scale),borderColor:s2,borderWidth:1.6,pointRadius:mini?2.5:3.5,pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),tension:0},
    {label:"UCL",data:ucl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:c==="p"?"middle":false},
    {label:"LCL",data:lcl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:c==="p"?"middle":false},
    {label:"CL",data:pts.map(()=>cl*scale),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
    options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${f(i.raw,c==="p"?2:2)}${c==="p"?" %":" "+METRICS[A.m].unit}  ·  z ${f(pts[i.dataIndex].z,2)}`}}}},[{n:"UCL",v:ucl.at(-1)*scale,c:ng},{n:"CL",v:cl*scale,c:acc},{n:"LCL",v:lcl.at(-1)*scale,c:ng}],mini))});
}
function renderControl(){
  if(!hasData()){
    $("#ctrlTitle").textContent="管制圖（無資料）";$("#ctrl2Title").textContent="";$("#ctrl2Card").hidden=true;
    $("#ctrlSub").textContent="";$("#ctrlLegend").innerHTML="";
    $("#nelsonTbl").innerHTML='<tbody><tr><td colspan="4" class="note">尚未載入資料</td></tr></tbody>';
    return;
  }
  const A=S.A,c=S.chart,u=METRICS[A.m].unit;
  const t={xbars:["X̄ 圖（每板平均）","S 圖（板內標準差）"],
    xbarr:[`X̄ 圖（子群平均，n=${(A.xr&&A.xr.n)||S.xrSize||4}）`,`R 圖（子群全距，n=${(A.xr&&A.xr.n)||S.xrSize||4}）`],
    imr:[`I 圖（${A.imr.pad} 個別值）`,"MR 圖（移動全距）"],
    p:["P′ 圖（每板不良率 %，Laney）",""],
    u:["U′ 圖（每千焊墊缺點數）",""],
    g:["G 圖（不良間隔焊墊數）",""],
    ewma:["EWMA 圖（λ = 0.2，L = 3）",""],
    cusum:["CUSUM 圖（k = 0.5σ，h = 5σ）",""]}[c]||["管制圖",""];
  $("#ctrlTitle").textContent=t[0]+((c==="p"||c==="u"||c==="g")?"":` · ${METRICS[S.metric].label}`);$("#ctrl2Title").textContent=t[1];$("#ctrl2Card").hidden=!t[1];
  const cl=c==="imr"?A.imr.cl:c==="p"?A.pc.cl*100:c==="xbarr"?(A.xr&&A.xr.cl):A.xs.cl;
  const ewOut=A.ewma.filter(p=>p.v>p.ucl||p.v<p.lcl).map(p=>p.lab),cuOut=A.cusum.pts.filter(p=>p.cp>A.cusum.h||p.cm>A.cusum.h).map(p=>p.lab);
  const warnText = A.xs.subgroupWarning ? " · " + A.xs.subgroupWarning : "";
  const rejText = A.xs.reason ? " · " + A.xs.reason : "";
  const sBStr = `σ̂(板平均) ${f(A.xs.sB,3)} ${u}（＝板平均 MR̄ ${f(A.xs.sB*1.128,3)} ÷ 1.128，三向法）`;
  $("#ctrlSub").textContent=c==="p"?`P' 圖（Laney）p̄ = ${f(cl,2)} %，σz = ${f(A.pc.sigZ,2)}${A.pc.sigZ>1?"（板間變異大於二項式，界限已放寬）":A.pc.sigZ<1?"（σz < 1：板間變異小於二項式預期，界限已收窄）":""}`
    :c==="u"?(A.uc&&!A.uc.insufficient?`Laney U′ 圖 · ū = ${f(A.uc.uBarPer1k,2)} /千焊墊 · σz = ${f(A.uc.sigmaZ,2)} · 以全指標規格判定不良（同 P′ 圖）`:(A.uc&&A.uc.reason||"U′ 圖無法計算"))
    :c==="g"?(A.gc&&!A.gc.insufficient?`良率 ${f(A.gc.yieldPct,2)} % · 平均間隔 ${f(A.gc.gMean,1)} 焊墊 · 中位 ${f(A.gc.gMedian,1)} · 叢發 ${A.gc.burstCount} 次 · 以全指標規格判定不良（同 P′ 圖）`:(A.gc&&A.gc.reason||"G 圖無法計算"))
    :c==="ewma"?`CL ${f(A.gMean,2)} ${u} · ${sBStr} · 越界 ${ewOut.length?ewOut.join("、"):"無"}${A.ewma.subgroupWarning?" · "+A.ewma.subgroupWarning:""}${A.ewma.reason?" · "+A.ewma.reason:""}`
    :c==="cusum"?`中心 ${A.cusum.centerType==="target"?"規格目標":"整批平均"} ${f(A.cusum.center,2)} ${u}${A.cusum.centerReason?"（"+A.cusum.centerReason+"）":""} · ${sBStr} · 訊號 ${cuOut.length?cuOut.join("、"):"無"}${A.cusum.subgroupWarning?" · "+A.cusum.subgroupWarning:""}${A.cusum.reason?" · "+A.cusum.reason:""}`
    :c==="xbarr"?`CL ${f(A.xr.cl,2)} ${u} · R̄ ${f(A.xr.rbar,2)} · σ̂ ${f(A.xr.sigmaHat,3)} · 子群數 k=${A.xr.k}（n=${A.xr.n}）${A.xr.reason?" · "+A.xr.reason:""}`
    :`CL ${f(cl,2)} ${u}`+(c==="xbars"?` · ${xbarSigTxt(A,3)}${warnText}${rejText}`:` · 焊墊 ${esc(A.imr.pad||"")} 的 MR̄ ${f(A.imr.mrbar,2)} ${u}${A.imr.subgroupWarning?" · "+A.imr.subgroupWarning:""}${A.imr.reason?" · "+A.imr.reason:""}`);
  $("#ctrlLegend").innerHTML=c==="cusum"?`<span><i style="border-color:${css("--series2")}"></i>C+ 向上累積</span><span><i class="dash" style="border-color:${css("--accent")}"></i>C− 向下累積</span><span><i class="dash" style="border-color:${css("--ng")}"></i>決策界限 ±h</span><span><i class="sq" style="background:${css("--ng")};border-radius:50%"></i>超過界限</span>`
    :c==="ewma"?`<span><i style="border-color:${css("--series2")}"></i>EWMA</span><span><i class="sq" style="background:${css("--muted")};border-radius:50%"></i>每板平均</span><span><i style="border-color:${css("--accent")}"></i>中心線</span><span><i class="dash" style="border-color:${css("--ng")}"></i>UCL / LCL</span>`
    :c==="g"?`<span><i style="border-color:${css("--series2")}"></i>不良間隔焊墊數</span><span><i style="border-color:${css("--accent")}"></i>中位中心線</span><span><i class="dash" style="border-color:${css("--ok")}"></i>UCL（良率改善）</span><span><i class="dash" style="border-color:${css("--ng")}"></i>LCL / 叢發預警</span>`
    :`<span><i style="border-color:${css("--series2")}"></i>量測值</span><span><i style="border-color:${css("--accent")}"></i>中心線</span><span><i class="dash" style="border-color:${css("--ng")}"></i>UCL / LCL（${c==="xbars"?"±3σ̂板平均，三向法":"±3σ"}）</span><span><i class="dash" style="border-color:${css("--grid")}"></i>±1σ、±2σ 區</span><span><i class="sq" style="background:${css("--ng")};border-radius:50%"></i>判異點</span>`;
  drawCtrl("cCtrl1",false);
  if(t[1]){
    if(c==="xbarr"){
      const xr=A.xr;
      if(!xr||xr.rejected){
        $("#ctrl2Sub").textContent=xr?xr.reason:"X̄-R 無法計算";
        mk("cCtrl2",{type:"line",data:{labels:[],datasets:[]},options:baseOpts()});
      }else{
        const r=xr.r,ng=css("--ng");
        $("#ctrl2Sub").textContent=`中心線 R̄ = ${f(xr.rbar,2)} ${u} · UCL = ${f(xr.uclR,2)} · LCL = ${f(xr.lclR,2)} · σ̂ = R̄/d2 = ${f(xr.sigmaHat,3)}`;
        mk("cCtrl2",{type:"line",data:{labels:r.map(x=>x.lab),datasets:[
          {label:"R (全距)",data:r.map(x=>x.v),borderColor:css("--series2"),borderWidth:1.4,
           pointRadius:r.map(x=>x.v>xr.uclR||x.v<xr.lclR?5:2.5),
           pointBackgroundColor:r.map(x=>x.v>xr.uclR||x.v<xr.lclR?ng:css("--series2")),pointBorderColor:"transparent"},
          {label:"UCL",data:r.map(()=>xr.uclR),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
          {label:"LCL",data:r.map(()=>xr.lclR),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
          {label:"CL",data:r.map(()=>xr.rbar),borderColor:css("--accent"),borderWidth:1.2,pointRadius:0}
        ]},options:baseOpts(withLimits({plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`R: ${f(i.raw,2)} ${u}`}}}},[{n:"UCL",v:xr.uclR,c:ng},{n:"CL",v:xr.rbar,c:css("--accent")},{n:"LCL",v:xr.lclR,c:ng}]))});
      }
    }else{
      const s=c==="imr"?A.imr.mr:A.xs.s,clv=c==="imr"?A.imr.mrbar:A.xs.s[0]?.cl,uv=c==="imr"?s.map(()=>A.imr.mrucl):s.map(x=>x.ucl),lv=c==="imr"?s.map(()=>0):s.map(x=>x.lcl);
      $("#ctrl2Sub").textContent=c==="imr"?`UCL ${f(A.imr.mrucl,2)}`:`中心線 c4(n)·σ̂組內（σ̂ ${f(A.sigmaW,2)}），依每板焊墊數調整`;
      const ng=css("--ng");
      mk("cCtrl2",{type:"line",data:{labels:s.map(x=>x.lab),datasets:[{data:s.map(x=>x.v),borderColor:css("--series2"),borderWidth:1.4,pointRadius:s.map((x,i)=>x.v>uv[i]||x.v<lv[i]?5:2.5),pointBackgroundColor:s.map((x,i)=>x.v>uv[i]||x.v<lv[i]?ng:css("--series2")),pointBorderColor:"transparent"},
        {data:uv,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{data:lv,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{data:c==="imr"?s.map(()=>clv):s.map(x=>x.cl),borderColor:css("--accent"),borderWidth:1.2,pointRadius:0}]},options:baseOpts(withLimits({},[{n:"UCL",v:uv.at(-1),c:ng},{n:"CL",v:c==="imr"?clv:s.at(-1)?.cl,c:css("--accent")},{n:"LCL",v:lv.at(-1),c:ng}]))})}
  }
  const pts=A.series;
  $("#nelsonTbl").innerHTML=`<thead><tr><th>規則</th><th>狀態</th><th>觸發點</th><th>錫膏印刷常見對應原因</th></tr></thead><tbody>`+A.nel.rules.map(r=>`<tr><td>${r.name}</td><td>${r.na?'<span class="pill na">不適用</span>':A.chartRejected?'<span class="pill na">無法判定</span>':r.idx.length?(r.id===7?'<span class="pill warn">觸發</span>':'<span class="pill ng">觸發</span>'):'<span class="pill ok">通過</span>'}</td><td class="mono" style="font-size:var(--fs-caption)">${r.idx.length?r.idx.map(i=>pts[i].lab).join(" "):"—"}</td><td class="note">${r.na?"此管制圖不適用此規則（僅 X̄ / I-MR 使用全部 8 條；P′ / U′ 圖用 1–4；G / EWMA / CUSUM 僅用 1）":A.chartRejected?esc(A.chartReason):r.hint}</td></tr>`).join("")+"</tbody>";
}
function renderAcfUI(){
  const sub=$("#acfSub"),msg=$("#acfMsg"),grid=$("#acfGrid");
  if(!hasData()||!S.A||!S.A.xs){
    if(sub)sub.textContent="";if(msg)msg.textContent="尚未載入資料";if(grid)grid.hidden=true;return;
  }
  const res=getExtStats("acf",()=>calcAcfPacf(S.A.xs.pts.map(p=>p.v)));
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[S.A.m].label} · ${scopeLabel(S)}`;
    if(msg){msg.className="empty-state my-8";msg.textContent=res&&res.reason||"板數不足，無法計算自相關";}
    if(grid)grid.hidden=true;return;
  }
  if(grid)grid.hidden=false;
  const sigTxt=res.sigLags.length?`顯著落後期：Lag ${res.sigLags.slice(0,5).join("、")}`:"各落後期均在 95% 信賴帶內";
  if(sub)sub.textContent=`${METRICS[S.A.m].label} · ${scopeLabel(S)} · N=${res.n} 板 · Ljung-Box Q=${f(res.lbQ,2)} (p=${res.lbP<0.001?"<0.001":f(res.lbP,3)})`;
  if(msg){msg.className="note my-8";msg.textContent=(res.lbP<0.01?"板序存在顯著自相關，Shewhart 獨立性假設可能受影響；":"板序未見顯著自相關；")+sigTxt;}
  const labs=res.acf.map((_,i)=>`Lag ${i+1}`),ng=css("--ng"),s2=css("--series2"),acc=css("--accent");
  const mkBar=(cid,vals,title)=>mk(cid,{type:"bar",data:{labels:labs,datasets:[
    {label:title,data:vals,backgroundColor:vals.map(v=>Math.abs(v)>res.ci95?ng:s2),borderRadius:2},
    {type:"line",label:"+95% CI",data:labs.map(()=>res.ci95),borderColor:acc,borderDash:[5,4],borderWidth:1.2,pointRadius:0},
    {type:"line",label:"−95% CI",data:labs.map(()=>-res.ci95),borderColor:acc,borderDash:[5,4],borderWidth:1.2,pointRadius:0}
  ]},options:baseOpts({scales:{y:{min:-1,max:1,grid:{color:css("--grid")},ticks:{color:css("--muted")}}},plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${title}: ${f(i.raw,3)}（±95% CI ±${f(res.ci95,3)}）`}}}})});
  mkBar("cAcf",res.acf,"ACF");
  mkBar("cPacf",res.pacf,"PACF");
}
export { drawCtrl, renderAcfUI, renderControl };
