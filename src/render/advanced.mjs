/* render/advanced.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, S, advAnalyze, analyzePauseDecay, calcApertureOrientation, calcBoardProfileXY, calcMultiVari, calcOffsetEllipse, calcPrinterCorrection, calcVarianceComponents, clsOf, f, fmtNowUtc8, hasLsl, hasSpatialXY, hasUsl, hasValidSpatialXY, hotellingT2, inScopeS, matInvAndCond, mean, metricUnit, minMax, realXY, relChartCollinearityReject, relChartDuplicateReason, scatterDisplayDisclosure, scopeLabel, sd, spatialChartUnavailableText, specTgtFallback } from "../core/core.mjs";
import { goPad, hasData, kpi } from "./overview.mjs";
import { divColor, inkOn } from "./pareto-cross.mjs";
import { esc, toast } from "../ui/data-import.mjs";
import { $, $$, css } from "../ui/dom.mjs";
import { save } from "../ui/report-export.mjs";
import { ZCOL, baseOpts, chartCaptionFontPx, charts, fillSelect, getExtStats, mk, normalizeRelChart, persist, recompute, syncControls } from "../ui/shell.mjs";
/* ---------- 熱圖點選下鑽 ---------- */



/* ---------- 進階分析 ---------- */
function deepScopeRows(){return S.A&&Array.isArray(S.A.rows)?S.A.rows:[]}
function extPal(){
  return{
    ink:css("--muted"),grid:css("--grid"),ng:css("--ng"),ok:css("--ok"),
    warn:css("--warn"),acc:css("--accent"),s1:css("--series1")||css("--accent"),
    s2:css("--series2"),s3:css("--series3")||css("--ok"),s4:css("--series4")||css("--warn")
  };
}
function buildVarianceChartCfg(vc,pal){
  const cols={group:pal.s1,board:pal.s2,figure:pal.warn,within:pal.s3};
  return{
    type:"bar",
    data:{
      labels:["變異佔比"],
      datasets:vc.layers.map(l=>({
        label:`${l.label} ${f(l.pct,1)}%`,
        data:[Number(l.pct.toFixed(2))],
        backgroundColor:cols[l.key]||pal.s2,
        borderWidth:0,
        barThickness:28
      }))
    },
    options:baseOpts({
      indexAxis:"y",
      scales:{
        x:{stacked:true,min:0,max:100,ticks:{color:pal.ink,callback:v=>v+"%"},grid:{color:pal.grid}},
        y:{stacked:true,ticks:{display:false},grid:{display:false}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}`}}
      }
    })
  };
}
function buildMultiVariChartCfg(mv,unit,pal){
  const palette=[pal.s1,pal.s2,pal.warn,pal.s3,pal.ng,pal.acc];
  const datasets=[];
  mv.strata.forEach((st,idx)=>{
    const col=palette[idx%palette.length];
    datasets.push({
      type:"bar",
      label:`${st.key}（P10–P90）`,
      data:st.pts.map(p=>p.p10!=null&&p.p90!=null?[p.p10,p.p90]:null),
      backgroundColor:col+"44",
      borderColor:col,
      borderWidth:1,
      barPercentage:0.65
    });
    datasets.push({
      type:"line",
      label:`${st.key} 均值`,
      data:st.pts.map(p=>p.mean),
      borderColor:col,
      backgroundColor:col,
      borderWidth:1.6,
      pointRadius:2.5,
      spanGaps:true
    });
  });
  return{
    type:"bar",
    data:{labels:mv.boards,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,maxRotation:45,autoSkip:true},grid:{display:false}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>Array.isArray(i.raw)?`${i.dataset.label}: ${f(i.raw[0],2)} – ${f(i.raw[1],2)} ${unit}`:`${i.dataset.label}: ${f(i.raw,2)} ${unit}`}}
      }
    })
  };
}
function renderVarianceUI(){
  const sub=$("#varSub"),msg=$("#varMsg"),c1=$("#cVarPct"),c2=$("#cMultiVari");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(c1&&c1.parentElement)c1.parentElement.hidden=true;
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),pal=extPal();
  const vc=getExtStats("variance",()=>calcVarianceComponents(rows,m));
  const mv=getExtStats("multivari",()=>calcMultiVari(rows,m,S.A.boards,30));
  if(!vc||vc.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(vc&&vc.reason)||"樣本不足，無法計算變異數分解";}
    if(c1&&c1.parentElement)c1.parentElement.hidden=true;
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(c1&&c1.parentElement)c1.parentElement.hidden=false;
  const subNote=mv&&mv.subsampled?` · 多變異圖等距顯示 ${mv.boards.length}/${mv.totalBoards} 板`:"";
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 主導變異：${vc.dominant.label}（${f(vc.dominant.pct,1)}%）${subNote}`;
  mk("cVarPct",buildVarianceChartCfg(vc,pal));
  if(!mv||mv.insufficient){
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
  }else{
    if(c2&&c2.parentElement)c2.parentElement.hidden=false;
    mk("cMultiVari",buildMultiVariChartCfg(mv,u,pal));
  }
}
function buildOrientationChartCfg(oRes,mode,unit,pal){
  if(mode==="ar"&&oRes.arBuckets&&oRes.arBuckets.length){
    return{
      type:"bar",
      data:{
        labels:oRes.arBuckets.map(b=>b.label),
        datasets:[
          {label:"0° 平行刮刀",data:oRes.arBuckets.map(b=>b.parallel.mean),backgroundColor:pal.s1,borderRadius:3},
          {label:"90° 垂直刮刀",data:oRes.arBuckets.map(b=>b.perpendicular.mean),backgroundColor:pal.s2,borderRadius:3}
        ]
      },
      options:baseOpts({
        scales:{
          x:{ticks:{color:pal.ink},grid:{display:false}},
          y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
        },
        plugins:{
          legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10}},
          tooltip:{callbacks:{label:i=>{
            const bk=oRes.arBuckets[i.dataIndex],st=i.datasetIndex===0?bk.parallel:bk.perpendicular;
            return st&&st.n?`${i.dataset.label}: ${f(st.mean,2)} ± ${f(st.ciHalf,2)} ${unit} (n=${st.n})`:`${i.dataset.label}: —`;
          }}}
        }
      })
    };
  }
  const items=[
    {lab:`0° 平行刮刀 (n=${oRes.parallel.n})`,st:oRes.parallel,col:pal.s1},
    {lab:`90° 垂直刮刀 (n=${oRes.perpendicular.n})`,st:oRes.perpendicular,col:pal.s2}
  ];
  if(oRes.square&&oRes.square.n>0)items.push({lab:`方形開孔 (n=${oRes.square.n})`,st:oRes.square,col:pal.s3});
  return{
    type:"bar",
    data:{
      labels:items.map(x=>x.lab),
      datasets:[{label:"平均值",data:items.map(x=>x.st.mean),backgroundColor:items.map(x=>x.col),borderRadius:4,maxBarThickness:64}]
    },
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink},grid:{display:false}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:false},
        tooltip:{callbacks:{label:i=>{
          const st=items[i.dataIndex].st;
          return`均值 ${f(st.mean,2)} ± ${f(st.ciHalf,2)} ${unit}（SD ${f(st.sd,2)}，n=${st.n}）`;
        }}}
      }
    })
  };
}
function renderOrientationUI(){
  const sub=$("#orientSub"),msg=$("#orientMsg"),cv=$("#cOrient"),sel=$("#selOrientMode");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),sqDir=S.sqDir==="X"?"X":"Y",pal=extPal();
  const oRes=getExtStats("orient",()=>calcApertureOrientation(rows,m,sqDir,{stencilUm:S.stencil||120}));
  if(!oRes||oRes.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(oRes&&oRes.reason)||"缺少開孔長寬尺寸，無法分析開孔方向效應";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(oRes.singleAxisOnly){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 來源：${oRes.dimSource}`;
    if(msg){msg.hidden=false;msg.className="note my-8";msg.textContent=oRes.message;}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(cv&&cv.parentElement)cv.parentElement.hidden=false;
  const pTxt=oRes.p<0.001?"<0.001":f(oRes.p,3);
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 刮刀 ${oRes.sqDir} 軸 · 0°−90° = ${oRes.diff>=0?"+":""}${f(oRes.diff,2)} ${u} · p=${pTxt} · d=${f(oRes.cohenD,2)}`;
  const mode=(sel&&sel.value)||"all";
  mk("cOrient",buildOrientationChartCfg(oRes,mode,u,pal));
}
function buildOffsetBullseyeCfg(oRes,pal){
  let maxAbs=20;
  const bump=(x,y)=>{if(Number.isFinite(x))maxAbs=Math.max(maxAbs,Math.abs(x));if(Number.isFinite(y))maxAbs=Math.max(maxAbs,Math.abs(y));};
  if(oRes.specBox){bump(oRes.specBox.x0,oRes.specBox.y0);bump(oRes.specBox.x1,oRes.specBox.y1);}
  for(const p of oRes.scatter)bump(p.x,p.y);
  if(oRes.overall&&oRes.overall.ellipse)for(const p of oRes.overall.ellipse)bump(p.x,p.y);
  if(oRes.strokeSplit&&oRes.strokeSplit.valid){
    if(oRes.strokeSplit.fwd&&oRes.strokeSplit.fwd.ellipse)for(const p of oRes.strokeSplit.fwd.ellipse)bump(p.x,p.y);
    if(oRes.strokeSplit.rev&&oRes.strokeSplit.rev.ellipse)for(const p of oRes.strokeSplit.rev.ellipse)bump(p.x,p.y);
  }
  const lim=Math.ceil(maxAbs*1.12);
  const datasets=[];
  if(oRes.specBox){
    const b=oRes.specBox;
    datasets.push({
      label:"規格框",
      type:"line",
      data:[{x:b.x0,y:b.y0},{x:b.x1,y:b.y0},{x:b.x1,y:b.y1},{x:b.x0,y:b.y1},{x:b.x0,y:b.y0}],
      borderColor:pal.ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,fill:false,order:1
    });
  }
  if(oRes.strokeSplit&&oRes.strokeSplit.valid){
    const fwdPts=oRes.scatter.filter(p=>p.s==="F"),revPts=oRes.scatter.filter(p=>p.s==="R");
    datasets.push({label:"前行程散點",data:fwdPts,backgroundColor:pal.s1+"40",pointRadius:2,order:4});
    datasets.push({label:"後行程散點",data:revPts,backgroundColor:pal.warn+"40",pointRadius:2,order:4});
    if(oRes.strokeSplit.fwd&&oRes.strokeSplit.fwd.ellipse.length){
      datasets.push({label:"前行程 95% 橢圓",type:"line",data:oRes.strokeSplit.fwd.ellipse,borderColor:pal.s1,borderWidth:1.8,pointRadius:0,fill:false,order:2});
    }
    if(oRes.strokeSplit.rev&&oRes.strokeSplit.rev.ellipse.length){
      datasets.push({label:"後行程 95% 橢圓",type:"line",data:oRes.strokeSplit.rev.ellipse,borderColor:pal.warn,borderWidth:1.8,pointRadius:0,fill:false,order:2});
    }
    datasets.push({label:"前行程質心",data:[{x:oRes.strokeSplit.fwd.mx,y:oRes.strokeSplit.fwd.my}],backgroundColor:pal.s1,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
    datasets.push({label:"後行程質心",data:[{x:oRes.strokeSplit.rev.mx,y:oRes.strokeSplit.rev.my}],backgroundColor:pal.warn,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
  }else{
    datasets.push({label:"偏移散點",data:oRes.scatter,backgroundColor:pal.s1+"44",pointRadius:2,order:4});
    if(oRes.overall&&oRes.overall.ellipse.length){
      datasets.push({label:"95% 信賴橢圓",type:"line",data:oRes.overall.ellipse,borderColor:pal.s1,borderWidth:2,pointRadius:0,fill:false,order:2});
    }
    if(oRes.overall){
      datasets.push({label:"整體質心",data:[{x:oRes.overall.mx,y:oRes.overall.my}],backgroundColor:pal.ng,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
    }
  }
  return{
    type:"scatter",
    data:{datasets},
    options:baseOpts({
      aspectRatio:1,
      scales:{
        x:{type:"linear",min:-lim,max:lim,ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:true,text:"X 偏移 (µm)",color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{type:"linear",min:-lim,max:lim,ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:true,text:"Y 偏移 (µm)",color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: (${f(i.raw.x,1)}, ${f(i.raw.y,1)}) µm`}}
      }
    })
  };
}
function renderOffsetBullseyeUI(){
  const sub=$("#offBullSub"),msg=$("#offBullMsg"),cv=$("#cOffBull");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),pal=extPal();
  const oRes=getExtStats("offsetEllipse",()=>calcOffsetEllipse(rows,S.specs));
  if(!oRes||oRes.insufficient){
    if(sub)sub.textContent=scopeLabel(S);
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(oRes&&oRes.reason)||"無有效 X／Y 偏移資料";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(cv&&cv.parentElement)cv.parentElement.hidden=false;
  const sampTxt=oRes.sampled?`（散點抽樣 ${oRes.shownCount} 點，橢圓為全量計算）`:"";
  const bkTxt=oRes.strokeSplit&&oRes.strokeSplit.valid
    ?` · 前／後背隙 ${f(oRes.strokeSplit.backlashUm,1)} µm (p=${oRes.strokeSplit.p!=null?(oRes.strokeSplit.p<0.001?"<0.001":f(oRes.strokeSplit.p,3)):"—"})`
    :` · 質心 (${f(oRes.overall.mx,1)}, ${f(oRes.overall.my,1)}) µm`;
  if(sub)sub.textContent=`${scopeLabel(S)} · n=${oRes.n}${sampTxt}${bkTxt}`;
  mk("cOffBull",buildOffsetBullseyeCfg(oRes,pal));
}
function buildBoardProfileCfg(axisRes,axisLabel,unit,showStroke,pal){
  const labels=axisRes.bins.map(b=>f(b.center,1)+" mm");
  const datasets=[
    {label:"95% CI 上界",data:axisRes.bins.map(b=>b.ciHi),borderColor:pal.s1+"66",borderDash:[4,4],borderWidth:1,pointRadius:0,spanGaps:true},
    {label:"95% CI 下界",data:axisRes.bins.map(b=>b.ciLo),borderColor:pal.s1+"66",borderDash:[4,4],borderWidth:1,pointRadius:0,spanGaps:true},
    {label:"區帶均值",data:axisRes.bins.map(b=>b.mean),borderColor:pal.s1,backgroundColor:pal.s1,borderWidth:2,pointRadius:3,spanGaps:true}
  ];
  if(showStroke){
    datasets.push({label:"前行程",data:axisRes.bins.map(b=>b.fwdMean),borderColor:pal.s2,borderWidth:1.5,borderDash:[5,3],pointRadius:2,spanGaps:true});
    datasets.push({label:"後行程",data:axisRes.bins.map(b=>b.revMean),borderColor:pal.warn,borderWidth:1.5,borderDash:[2,2],pointRadius:2,spanGaps:true});
  }
  return{
    type:"line",
    data:{labels,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,maxRotation:45,autoSkip:true},grid:{display:false},title:{display:true,text:axisLabel,color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${f(i.raw,2)} ${unit}`}}
      }
    })
  };
}
function renderBoardProfileXYUI(){
  const sub=$("#profSub"),msg=$("#profMsg"),grid=$("#profGrid"),selBins=$("#selProfBins"),chkStroke=$("#chkProfStroke");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(grid)grid.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),pal=extPal();
  const bins=Math.max(4,Math.min(20,Number(selBins&&selBins.value)||10));
  const prof=getExtStats("profileXY",()=>calcBoardProfileXY(rows,m,{bins}),"b"+bins);
  if(!prof||prof.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(prof&&prof.message)||"無實際物理座標，無法計算板面 X／Y 邊際梯度";}
    if(grid)grid.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(grid)grid.hidden=false;
  const fmtSl=ax=>ax.degenerate?"—":`${ax.slopePer100mm>=0?"+":""}${f(ax.slopePer100mm,2)} ${u}/100mm (p=${ax.p<0.001?"<0.001":f(ax.p,3)})`;
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 座標：${prof.coordLevel==="pad"?"實體焊墊":"元件中心"} · X 斜率 ${fmtSl(prof.xAxis)} · Y 斜率 ${fmtSl(prof.yAxis)}`;
  const showStroke=Boolean(chkStroke&&chkStroke.checked&&prof.hasStroke);
  mk("cProfX",buildBoardProfileCfg(prof.xAxis,"X 座標 (mm)",u,showStroke,pal));
  mk("cProfY",buildBoardProfileCfg(prof.yAxis,"Y 座標 (mm)",u,showStroke,pal));
}
let V=null;
function renderAdv(){
  if(!hasData()){
    $("#arSub").textContent="尚未載入量測資料。";$("#arLeg").innerHTML="";$("#arNote").hidden=true;$("#cAR").parentElement.hidden=false;
    $("#arTbl").innerHTML='<tbody><tr><td colspan="10" class="note">尚無資料</td></tr></tbody>';
    if($("#alignToolbar"))$("#alignToolbar").hidden=true;
    if($("#alignGrid"))$("#alignGrid").hidden=true;
    if($("#alignEmpty")){$("#alignEmpty").hidden=false;$("#alignEmpty").innerHTML='<span class="pill na">不適用</span> <span class="note">尚未載入量測資料。</span>';}
    renderMorphologyUI();renderPauseDecayUI();renderLISAUI();renderRelChartUI();
    return;
  }
  const A=S.A;V=advAnalyze(S,A);const ink=css("--muted"),grid=css("--grid"),ng=css("--ng"),ok=css("--ok"),warn=css("--warn");
  const ax=(t)=>({ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:grid},title:{display:!!t,text:t,color:ink,font:{size:chartCaptionFontPx()}}});
  // 面積比 × 轉移效率
  const vs=S.specs.volume,vTgt=specTgtFallback(vs,100);
  /* 只畫開孔幾何為真實值的焊墊：0.7 mm 估算的面積比是同一個假值，畫上去會讓所有點疊成一條直線並被當成判讀依據（與 detectIssues 相同規則） */
  const arReal=V.arPads.filter(p=>!p.assumed),nEst=V.arPads.length-arReal.length,groups=[...new Set(arReal.map(p=>p.group))];
  const srcs=[...new Set(arReal.map(p=>p.ap.src))];
  const arVals=[...new Set(arReal.map(p=>Math.round(p.ar*100)))];
  $("#arSub").textContent=(nEst?`${nEst} 個焊墊缺焊墊／開孔尺寸，未納入 · `:"")+(srcs.length?"開孔來源："+srcs.join("、")+"（於「資料與規格」調整）":"");
  const arNote=$("#arNote"),arBox=$("#cAR").parentElement;
  if(!arReal.length){
    if(charts.cAR){charts.cAR.destroy();delete charts.cAR}
    arBox.hidden=true;$("#arLeg").innerHTML="";
    arNote.hidden=false;arNote.innerHTML='<span class="pill na">不適用</span> <span class="note">缺焊墊／開孔尺寸，面積比無法計算；請在「設計」頁填寫指定 L × W 後再判讀。下表僅列轉移效率。</span>';
  }else{
    arBox.hidden=false;
    arNote.hidden=arVals.length>1;
    arNote.innerHTML=arVals.length>1?"":`<span class="note">所有焊墊開孔與鋼板厚度相同（AR ${f(arReal[0].ar,2)}），本圖只能比較各焊墊的轉移效率分布，無法看出面積比的影響。</span>`;
    const refLeg=`<span><i class="dash" style="border-color:${ng}"></i>直虛線：AR 0.66（IPC-7525 建議下限）</span><span><i class="dash" style="border-color:${ng}"></i>橫虛線：體積規格上下限</span>`;
    const lo=Math.min(...arReal.map(p=>p.ar)),hi=Math.max(...arReal.map(p=>p.ar)),padX=Math.max(.05,(Math.max(hi,.66)-Math.min(lo,.66))*.06);
    const arMin=Math.min(lo,.66)-padX,arMax=Math.max(hi,.66)+padX;
    let arSets;
    if(groups.length<=ZCOL.length){   // 色盤夠用：逐群組上色與列圖例
      $("#arLeg").innerHTML=groups.map((g,i)=>`<span><i class="sq" style="background:${ZCOL[i%ZCOL.length]}"></i>${esc(g)}</span>`).join("")+refLeg;
      const arBy=new Map(groups.map(g=>[g,[]]));for(const p of arReal){const a=arBy.get(p.group);if(a)a.push(p)}
      arSets=groups.map((g,i)=>({label:g,data:arBy.get(g).map(p=>({x:p.ar,y:p.te,p})),backgroundColor:ZCOL[i]+"CC",pointRadius:4,pointStyle:["circle","rect","triangle","rectRot","star","crossRot"][i%6]}));
    }else{   // 群組多於色盤（如以 refdes 分群）：顏色會重複，改依焊墊判讀上色，圖例不隨群組數膨脹
      const lv=[["ng","風險",ng],["warn","注意",warn],["ok","正常",ok]],by={ng:[],warn:[],ok:[]};
      for(const p of arReal)by[p.ar<.66||p.asp<1.5?"ng":p.ar<.8||p.te<vTgt*.9||p.cv>10?"warn":"ok"].push(p);
      $("#arLeg").innerHTML=lv.map(([k,t,c])=>`<span><i class="sq" style="background:${c}"></i>${t} ${by[k].length} 個焊墊</span>`).join("")+refLeg+`<span>共 ${groups.length} 個群組，點選看焊墊</span>`;
      arSets=lv.map(([k,t,c])=>({label:t,data:by[k].map(p=>({x:p.ar,y:p.te,p})),backgroundColor:c+"CC",pointRadius:4}));
    }
    const arLines=[];
    if(hasLsl(vs))arLines.push({type:"line",data:[{x:arMin,y:vs.lsl},{x:arMax,y:vs.lsl}],borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0});
    if(hasUsl(vs))arLines.push({type:"line",data:[{x:arMin,y:vs.usl},{x:arMax,y:vs.usl}],borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0});
    mk("cAR",{type:"scatter",data:{datasets:arSets.concat(arLines)},
      options:baseOpts({scales:{x:{type:"linear",min:arMin,max:arMax,...ax("面積比 AR")},y:{...ax("平均轉移效率（體積 %）")}},plugins:{legend:{display:false},vlines:{lines:[{v:.66,c:ng,t:"0.66"}]},tooltip:{filter:i=>i.raw&&i.raw.p,callbacks:{label:i=>`${i.raw.p.group} · ${i.raw.p.pad}  AR ${f(i.raw.x,2)}  TE ${f(i.raw.y,1)}%  CV ${f(i.raw.p.cv,1)}%  鋼板 ${i.raw.p.thk}µm`}}},
        onClick:(e,els,ch)=>{const el=els[0];if(el){const d=ch.data.datasets[el.datasetIndex].data[el.index];if(d&&d.p)goPad(d.p.pad)}}})});
  }
  $("#arTbl").innerHTML=`<thead><tr><th>元件群組</th><th class="num">焊墊數</th><th class="num">開孔 mm</th><th class="num">鋼板 µm</th><th class="num">平均 AR</th><th class="num">寬厚比</th><th class="num">開孔體積 nL</th><th class="num">平均轉移效率</th><th class="num">平均 CV</th><th>判讀</th></tr></thead><tbody>`+V.arGroups.map(g=>{
    if(g.allAssumed){const low=g.te<vTgt*.9,st=low||g.cv>10?"warn":"na";
      return`<tr><td>${g.g}</td><td class="num mono">${g.n}</td><td class="num mono">—<div class="note">未提供尺寸</div></td><td class="num mono">${g.thk}</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">${f(g.te,1)} %</td><td class="num mono">${f(g.cv,1)} %</td><td><span class="pill ${st}">${st==="warn"?"注意":"待確認"}</span> <span class="note">缺焊墊／開孔尺寸，面積比無法判定${low?`；轉移效率低於目標 90%`:g.cv>10?"；變異大，檢查開孔一致性與擦拭":""}</span></td></tr>`}
    const st=g.arMin<.66||g.asp<1.5?"ng":g.ar<.8||g.te<vTgt*.9||g.cv>10?"warn":"ok",
    txt=g.arMin<.66?`AR 低於 0.66，脫模困難；鋼板 ≤ ${f(g.tmax,0)} µm 才能達標（階梯減薄）或加大開孔`:g.asp<1.5?"寬厚比 < 1.5，易堵孔":g.te<vTgt*.9?`AR 合格但轉移效率偏低：檢查孔壁粗糙度、錫膏粒徑（Type 4/5）、擦拭；AR 0.66 時最大可用厚度 ${f(g.tmax,0)} µm`:g.cv>10?"變異大，檢查開孔一致性與擦拭":"正常";
    return`<tr><td>${g.g}</td><td class="num mono">${g.nGeo<g.n?`${g.nGeo} / ${g.n}`:g.n}</td><td class="num mono">${g.shape==="round"?"Ø"+f(g.apL,3):f(g.apL,3)+"×"+f(g.apW,3)}<div class="note">${g.src}</div></td><td class="num mono">${g.thk}</td><td class="num mono">${f(g.ar,2)}</td><td class="num mono">${f(g.asp,2)}</td><td class="num mono">${f(g.vol,1)}</td><td class="num mono">${f(g.te,1)} %</td><td class="num mono">${f(g.cv,1)} %</td><td><span class="pill ${st}">${st==="ok"?"正常":st==="warn"?"注意":"風險"}</span> <span class="note">${txt}</span></td></tr>`}).join("")+"</tbody>";
  // 相關矩陣
  const C=V.corr;$("#corrSub").textContent=`皮爾森 r · n = ${C.n.toLocaleString()}`;
  $("#corrTbl").innerHTML=`<thead><tr><th></th>${C.ms.map(k=>`<th style="text-align:center">${METRICS[k].short}</th>`).join("")}</tr></thead><tbody>`+C.ms.map((a,i)=>`<tr><th>${METRICS[a].short}</th>${C.m[i].map((v,j)=>`<td style="background:${i===j?css("--surface2"):divColor(v)};color:${i===j?"var(--ink)":inkOn(divColor(v))}">${f(v,2)}</td>`).join("")}</tr>`).join("")+"</tbody>";
  // 對位
  fillSelect($("#selAlignBoard"),V.align.map(a=>[a.board,a.board]),S.board);
  const flag=a=>Math.max(Math.abs(a.tx),Math.abs(a.ty))>25||a.rotEdge>20||a.strEdge>20;
  $("#alignTbl").innerHTML=V.align.length?`<thead><tr><th>板</th><th class="num">平移 X</th><th class="num">平移 Y</th><th class="num">旋轉 °</th><th class="num">伸縮 X/Y ppm</th><th>判讀</th></tr></thead><tbody>`+V.align.map(a=>{const tags=[];if(Math.max(Math.abs(a.tx),Math.abs(a.ty))>25)tags.push("平移");if(a.rotEdge>20)tags.push("旋轉");if(a.strEdge>20)tags.push("伸縮");
    return`<tr data-b="${a.board}" style="cursor:pointer${a.board===$("#selAlignBoard").value?";background:var(--accent-soft)":""}"><td class="mono">${a.board}</td><td class="num mono">${f(a.tx,1)}</td><td class="num mono">${f(a.ty,1)}</td><td class="num mono">${f(a.thDeg,3)}</td><td class="num mono">${f(a.ex*1000,0)} / ${f(a.ey*1000,0)}</td><td>${tags.length?tags.map(t=>`<span class="pill warn">${t}</span>`).join(" "):'<span class="pill ok">正常</span>'}</td></tr>`}).join("")+"</tbody>":'<tbody><tr><td class="note">需要 X/Y 座標與 X/Y 偏移欄位才能分解</td></tr></tbody>';
  $$("#alignTbl tr[data-b]").forEach(tr=>tr.onclick=()=>{$("#selAlignBoard").value=tr.dataset.b;S.board=tr.dataset.b;renderAdv()});
  if(!V.align.length){
    if($("#alignToolbar"))$("#alignToolbar").hidden=true;
    if($("#alignGrid"))$("#alignGrid").hidden=true;
    if($("#alignEmpty")){$("#alignEmpty").hidden=false;$("#alignEmpty").innerHTML='<span class="pill na">不適用</span> <span class="note">需要 X/Y 座標與 X/Y 偏移欄位才能分解</span>';}
  }else{
    if($("#alignToolbar"))$("#alignToolbar").hidden=false;
    if($("#alignGrid"))$("#alignGrid").hidden=false;
    if($("#alignEmpty"))$("#alignEmpty").hidden=true;
  }
  drawVec();
  // 刮刀前 / 後
  const sk=V.stroke;
  if(sk){$("#strokeSub").textContent=V.strokeFromField?"依資料的刮刀方向欄位分組":"資料沒有方向欄位，依板序奇偶推定行程方向";mk("cStroke",{type:"bar",data:{labels:V.strokeLabel,datasets:[{data:[[sk.ma-1.96*sd(V.odd)/Math.sqrt(V.odd.length),sk.ma+1.96*sd(V.odd)/Math.sqrt(V.odd.length)],[sk.mb-1.96*sd(V.even)/Math.sqrt(V.even.length),sk.mb+1.96*sd(V.even)/Math.sqrt(V.even.length)]],backgroundColor:[css("--series2")+"66",css("--accent")+"66"],borderColor:[css("--series2"),css("--accent")],borderWidth:1.2,barPercentage:.45},
      {type:"line",data:[sk.ma,sk.mb],showLine:false,pointStyle:"line",pointRadius:22,pointBorderWidth:2.5,pointBorderColor:css("--ink")}]},
      options:baseOpts({indexAxis:"y",scales:{x:{...ax(METRICS[A.m].short+"（"+METRICS[A.m].unit+"）· 平均與 95% 信賴區間"),...(()=>{const e=[sk.ma,sk.mb].map((m,i)=>1.96*sd(i?V.even:V.odd)/Math.sqrt((i?V.even:V.odd).length)),lo=Math.min(sk.ma-e[0],sk.mb-e[1]),hi=Math.max(sk.ma+e[0],sk.mb+e[1]),pd=Math.max((hi-lo)*.6,.5);return{min:+(lo-pd).toFixed(1),max:+(hi+pd).toFixed(1)}})()},y:{ticks:{color:ink,font:{size:chartCaptionFontPx()}},grid:{display:false}}},plugins:{legend:{display:false},vlines:{},tooltip:{enabled:false}}})});
    $("#strokeTxt").innerHTML=`<span class="pill ${sk.p<.05?"warn":"ok"}">${sk.p<.05?"有顯著差異":"無顯著差異"}</span> 差值 <b class="mono">${f(sk.ma-sk.mb,2)}</b> ${METRICS[A.m].unit}，t = ${f(sk.t,2)}，df = ${f(sk.df,1)}，p = <b class="mono">${sk.p<.001?"< 0.001":f(sk.p,3)}</b>`}
  else{$("#strokeSub").textContent=V.strokeWhy?"刮刀方向欄位不完整":"資料不足";mk("cStroke",{type:"bar",data:{labels:[],datasets:[]},options:baseOpts()});
    $("#strokeTxt").innerHTML=`<span class="pill na">無法比較</span> ${V.strokeWhy?esc(V.strokeWhy)+"；資料有方向欄位時不以板序奇偶推定，請補齊每片板的刮刀方向":"兩個方向各需至少 2 片板"}`}
  // 擦拭
  const W=V.wipe;if($("#wipeDisplay"))$("#wipeDisplay").textContent=W.N;$("#wipeSub").textContent=`每 ${W.N} 片擦拭 · `+(W.p<.05?`推定擦拭後第 1 片為 ${W.first}（已掃描 ${W.N} 種起點，p 值已校正）`:`未找到明顯週期（已掃描 ${W.N} 種起點）；下圖以最接近的起點 ${W.first||"—"} 分組`);
  mk("cWipe",{type:"bar",data:{labels:W.rows.map(w=>"第 "+w.k+" 片"),datasets:[{type:"line",data:W.rows.map(w=>w.mean),showLine:false,pointRadius:6,pointStyle:"rect",backgroundColor:css("--series2"),borderColor:css("--series2"),yAxisID:"y",order:2},{type:"line",data:W.rows.map(w=>w.p*100),borderColor:css("--accent"),pointRadius:3,borderWidth:1.6,yAxisID:"y2",order:1}]},
    options:baseOpts({scales:{x:{ticks:{color:ink,font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{...ax(METRICS[A.m].short+" 平均"),min:Math.min(...W.rows.map(w=>w.mean))-Math.max(1,A.overallSd*.3)},y2:{position:"right",min:0,ticks:{color:ink,callback:v=>v+"%",font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{display:false},title:{display:true,text:"不良率",color:ink,font:{size:chartCaptionFontPx()}}}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>i.datasetIndex?"不良率 "+f(i.raw,2)+" %":"平均 "+f(i.raw,2)+" "+METRICS[A.m].unit}}}})});
  renderMorphologyUI();
  renderPauseDecayUI();
  renderLISAUI();
  renderRelChartUI();
  }


function getT2BoardsData(rows, dims){
  const bMap = new Map();
  for (const r of rows) {
    let entry = bMap.get(r.board);
    if (!entry) {
      entry = { board: r.board, counts: {}, sums: {} };
      for (const d of dims) { entry.counts[d] = 0; entry.sums[d] = 0; }
      bMap.set(r.board, entry);
    }
    for (const d of dims) {
      if (r[d] != null && isFinite(r[d])) {
        entry.counts[d]++;
        entry.sums[d] += r[d];
      }
    }
  }
  const result = [];
  for (const [board, entry] of bMap.entries()) {
    const obj = { board, lab: board };
    let valid = true;
    for (const d of dims) {
      if (!entry.counts[d]) { valid = false; break; }
      obj[d] = entry.sums[d] / entry.counts[d];
    }
    if (valid) result.push(obj);
  }
  return result;
}

function renderHotellingT2UI(){
  const dimsEl = $("#selT2Dims");
  const dims = (dimsEl ? dimsEl.value : "area,height").split(",");
  const rows = S.rows || [];
  const bData = getT2BoardsData(rows, dims);
  if (S.t2FrozenBoards && S.t2FrozenBoards.size >= Math.max(dims.length + 2, 11)) {
    bData.forEach(b => { b.isNew = !S.t2FrozenBoards.has(b.board); });
  }
  const res = hotellingT2(bData, { dims });
  const msgEl = $("#t2Msg");
  const statEl = $("#t2FreezeStatus");
  if (statEl) {
    statEl.textContent = S.t2FrozenBoards ? `已凍結 Phase I 基準（${S.t2FrozenBoards.size} 片板）` : "未凍結基準（全部視為 Phase I 試產資料）";
  }
  if (res.rejected) {
    if (msgEl) msgEl.innerHTML = `<span class="pill warn">未啟用</span> <span class="note">${esc(res.reason)}</span>`;
    mk("cHotellingT2", { type: "line", data: { labels: [], datasets: [] }, options: baseOpts() });
    return;
  }
  const ng = css("--ng"), s2 = css("--series2");
  const oocCount = res.pts.filter(p => p.ooc).length;
  if (msgEl) {
    msgEl.innerHTML = `<span class="pill ${oocCount ? 'ng' : 'ok'}">${oocCount ? `異常 ${oocCount} 片板` : '全數受控'}</span> `
      + `<span class="note">維度 p=${res.p}（${dims.join("、")}），板數 m=${res.m} · Phase I UCL = ${f(res.uclPhase1, 3)} · Phase II UCL = ${f(res.uclPhase2, 3)}</span>`;
  }
  mk("cHotellingT2", {
    type: "line",
    data: {
      labels: res.pts.map(p => p.board),
      datasets: [
        {
          label: "T² 統計量",
          data: res.pts.map(p => p.T2),
          borderColor: s2,
          borderWidth: 1.6,
          pointBackgroundColor: res.pts.map(p => p.ooc ? ng : s2),
          pointBorderColor: res.pts.map(p => p.ooc ? ng : s2),
          pointRadius: res.pts.map(p => p.ooc ? 5.5 : 3.5),
          tension: 0
        },
        {
          label: "UCL",
          data: res.pts.map(p => p.ucl),
          borderColor: ng,
          borderDash: [6, 4],
          borderWidth: 1.2,
          pointRadius: 0
        }
      ]
    },
    options: baseOpts({
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: i => `T²: ${f(i.raw, 3)} (UCL: ${f(res.pts[i.dataIndex].ucl, 3)})${res.pts[i.dataIndex].isNew ? ' [Phase II]' : ' [Phase I]'}`
          }
        }
      }
    })
  });
}



function renderMorphologyUI(){
  const R = S.rows || [];
  const bmRows = R.filter(r => r.bridgemargin != null && isFinite(r.bridgemargin));
  const pkRows = R.filter(r => r.peaking != null && isFinite(r.peaking));
  const cpRows = R.filter(r => r.coplanarity != null && isFinite(r.coplanarity));
  const cvRows = R.filter(r => r.coverage != null && isFinite(r.coverage));

  const kpisEl = $("#morphKpis");
  const subEl = $("#morphSub");
  const tblEl = $("#morphTbl");
  if (!kpisEl || !tblEl) return;

  const hasMorph = bmRows.length > 0 || pkRows.length > 0 || cpRows.length > 0 || cvRows.length > 0;
  if (!(S.rows && S.rows.length)) {
    if (subEl) subEl.textContent = "";
    kpisEl.innerHTML = `<span class="note">尚未載入量測資料</span>`;
    tblEl.innerHTML = "";
    return;
  }
  if (!hasMorph) {
    if (subEl) subEl.textContent = "此資料未包含 3D 形貌特徵欄位（橋接餘裕／脫模拉尖／共面性／覆蓋率）";
    kpisEl.innerHTML = `<span class="note">此匯入檔案未包含 3D 形貌特徵欄位；若 SPI 機台支援輸出焊墊間隙、表面平整度或拉尖高度，可於資料匯入時對應。</span>`;
    tblEl.innerHTML = `<tbody><tr><td class="note">無形貌資料</td></tr></tbody>`;
    return;
  }

  const minBm = bmRows.length ? Math.min(...bmRows.map(r => r.bridgemargin)) : NaN;
  const maxPk = pkRows.length ? Math.max(...pkRows.map(r => r.peaking)) : NaN;
  const avgCp = cpRows.length ? mean(cpRows.map(r => r.coplanarity)) : NaN;
  const avgCv = cvRows.length ? mean(cvRows.map(r => r.coverage)) : NaN;

  if (subEl) subEl.textContent = `檢測 ${bmRows.length} 處間距、${pkRows.length} 處拉尖`;
  kpisEl.innerHTML =
    kpi("最小橋接餘裕", isFinite(minBm) ? f(minBm, 1) + " %" : "—", "目標 ≥ 25%（焊墊間最短間隙）", minBm < 25 ? "ng" : minBm < 35 ? "warn" : "ok") +
    kpi("最大脫模拉尖", isFinite(maxPk) ? f(maxPk, 1) + " µm" : "—", "規格 ≤ 35 µm（頂部突起毛刺）", maxPk > 35 ? "ng" : maxPk > 25 ? "warn" : "ok") +
    kpi("平均共面性", isFinite(avgCp) ? f(avgCp, 1) + " µm" : "—", "表面高低差", "ok") +
    kpi("平均覆蓋率", isFinite(avgCv) ? f(avgCv, 1) + " %" : "—", "焊墊同心覆蓋面積比", avgCv < 80 ? "warn" : "ok");

  const badMorph = R.filter(r => (r.bridgemargin != null && r.bridgemargin < 35) || (r.peaking != null && r.peaking > 25))
    .sort((a, b) => (a.bridgemargin ?? 100) - (b.bridgemargin ?? 100) || (b.peaking ?? 0) - (a.peaking ?? 0))
    .slice(0, 15);

  tblEl.innerHTML = badMorph.length ? `<thead><tr><th>板號</th><th>位號 / 焊墊</th><th>群組</th><th class="num">橋接餘裕 %</th><th class="num">拉尖 µm</th><th class="num">共面性 µm</th><th class="num">覆蓋率 %</th><th>狀態</th></tr></thead><tbody>`
    + badMorph.map(r => {
      const bmNg = r.bridgemargin != null && r.bridgemargin < 25;
      const pkNg = r.peaking != null && r.peaking > 35;
      const st = (bmNg || pkNg) ? '<span class="pill ng">高風險</span>' : '<span class="pill warn">注意</span>';
      return `<tr><td class="mono">${r.board}</td><td class="mono">${r.pad}</td><td>${r.group}</td>
        <td class="num mono" style="${bmNg ? 'color:var(--ng)' : ''}">${r.bridgemargin != null ? f(r.bridgemargin, 1) : '—'}</td>
        <td class="num mono" style="${pkNg ? 'color:var(--ng)' : ''}">${r.peaking != null ? f(r.peaking, 1) : '—'}</td>
        <td class="num mono">${r.coplanarity != null ? f(r.coplanarity, 1) : '—'}</td>
        <td class="num mono">${r.coverage != null ? f(r.coverage, 1) : '—'}</td>
        <td>${st}</td></tr>`;
    }).join("") + `</tbody>` : `<tbody><tr><td class="note">全批焊墊形貌特徵均符合標準規範（無橋接餘裕 &lt; 35% 或拉尖 &gt; 25 µm）。</td></tr></tbody>`;
}

function renderPauseDecayUI(){
  const A = S.A;
  const pauseRes = (A && A.pauseDecay) || analyzePauseDecay(S.rows, S.pauseThreshold || 15);
  const msgEl = $("#pauseMsg");
  const subEl = $("#pauseSub");
  const tblEl = $("#pauseTbl");
  const tblWrap = $("#pauseTblWrap") || (tblEl && tblEl.closest(".tbl"));
  if (!msgEl || !tblEl) return;

  const notApplicable = !pauseRes || pauseRes.applicable === false || (!pauseRes.hasPause && Boolean(pauseRes.reason));
  if (notApplicable) {
    if (subEl) subEl.textContent = (S.rows && S.rows.length) ? "不適用（缺時間戳記）" : "";
    msgEl.innerHTML = `<span class="pill na">不適用</span> <span class="note">${esc(pauseRes && pauseRes.reason ? pauseRes.reason : "無足夠時間戳記資料")}</span>`;
    tblEl.innerHTML = "";
    if (tblWrap) tblWrap.hidden = true;
    return;
  }

  if (!pauseRes.hasPause) {
    if (subEl) subEl.textContent = "未檢出停線事件（停機間隔均 < 15 分鐘）";
    msgEl.innerHTML = `<span class="pill ok">連續生產</span> <span class="note">本批印刷未發生超過 15 分鐘之停線中斷，錫膏維持穩態連續滾動。</span>`;
    tblEl.innerHTML = "";
    if (tblWrap) tblWrap.hidden = true;
    return;
  }

  if (tblWrap) tblWrap.hidden = false;
  const drop = pauseRes.avgVolumeDropPct;
  const isNg = drop > 8;
  if (subEl) subEl.textContent = `共 ${pauseRes.events.length} 次停線（≥15分）· 建議靜置上限 ≤ ${pauseRes.safeDwellLimitMin} 分鐘`;
  msgEl.innerHTML = `<span class="pill ${isNg ? 'ng' : 'ok'}">${isNg ? `首片平均體積下降 ${drop}%` : '停線影響輕微'}</span> `
    + `<span class="note">建議鋼板安全靜置時間上限 ≤ <b class="mono">${pauseRes.safeDwellLimitMin}</b> 分鐘 · 處置：${esc(pauseRes.recommendedAction)}</span>`;

  tblEl.innerHTML = `<thead><tr><th>事件</th><th>停線前最後板</th><th class="num">停線間隔 (分)</th><th>停線後第一板</th><th>處置指示</th></tr></thead><tbody>`
    + pauseRes.events.map((e, idx) => `<tr>
      <td class="num mono">#${idx + 1}</td>
      <td class="mono">${e.prevBoard}</td>
      <td class="num mono" style="${e.pauseDurationMin > pauseRes.safeDwellLimitMin ? 'color:var(--ng);font-weight:700' : ''}">${e.pauseDurationMin}</td>
      <td class="mono">${e.postBoard}</td>
      <td>${e.pauseDurationMin > pauseRes.safeDwellLimitMin ? '<span class="pill warn">強制執行溶劑擦拭</span>' : '<span class="pill ok">常態印刷</span>'}</td>
    </tr>`).join("") + `</tbody>`;
}

function renderLISAUI(){
  const A = S.A;
  const msgEl = $("#lisaMsg");
  const subEl = $("#lisaSub");
  const legEl = $("#lisaLeg");
  const boxEl = $("#lisaChartBox");
  const cv = $("#cLISA");
  if (!msgEl || !cv) return;
  if (!A || !hasValidSpatialXY(A.rows, hasSpatialXY)) {
    const na = spatialChartUnavailableText();
    const detail = na.long.replace(/^不適用[（(]([^）)]+)[）)]\s*[—-]?\s*/, "$1 — ");
    const noRows = !(S.rows && S.rows.length);
    if (subEl) subEl.textContent = noRows ? "" : na.short;
    msgEl.innerHTML = noRows ? `<span class="note">尚未載入量測資料</span>` : `<span class="pill na">不適用</span> <span class="note">${esc(detail)}</span>`;
    if (legEl) legEl.hidden = true;
    if (boxEl) boxEl.hidden = true;
    const ctx0 = cv.getContext("2d");
    if (ctx0) ctx0.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  const sa = A.spatialAutocorr || { valid: false, reason: "有效座標數不足" };
  if (!sa.valid) {
    const na = spatialChartUnavailableText();
    if (subEl) subEl.textContent = "不適用";
    msgEl.innerHTML = `<span class="pill na">不適用</span> <span class="note">${esc(sa.reason || na.long)}</span>`;
    if (legEl) legEl.hidden = true;
    if (boxEl) boxEl.hidden = true;
    const ctx = cv.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  if (legEl) legEl.hidden = false;
  if (boxEl) boxEl.hidden = false;

  const isSig = sa.isSignificant;
  const isComp = sa.coordLevel === "comp";
  const coordTag = isComp ? " · 依元件中心座標" : "";
  if (subEl) subEl.textContent = `Moran's I = ${sa.moranI} · Z = ${sa.zScore}${sa.pPerm != null ? ` · 置換 p = ${sa.pPerm}` : ""} · ${isSig ? "空間顯著群聚" : "空間隨機分佈"}${coordTag}`;
  msgEl.innerHTML = `<span class="pill ${isSig ? 'warn' : 'ok'}">${isSig ? `顯著空間群聚 (Z=${sa.zScore})` : '空間隨機無群聚'}</span> `
    + `<span class="note">${isComp ? "依元件中心座標 · " : ""}熱點 (HH): ${sa.counts.HH} 處 · 冷點 (LL): ${sa.counts.LL} 處 · 空間離群: ${sa.counts.LH + sa.counts.HL} 處（各${isComp ? "元件" : "焊墊"}雙尾 p &lt; 0.05，未做多重比較校正，只標示位置${isSig ? "" : "；整體未達顯著，標示點可能為隨機變異"}）</span>`;

  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = cv.getBoundingClientRect();
  const W = rect.width > 50 ? rect.width : 600;
  const H = rect.height > 50 ? rect.height : 320;
  cv.width = W * dpr;
  cv.height = H * dpr;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  const pts = sa.lisa || [];
  if (!pts.length) { ctx.restore(); return; }

  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 24;
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);

  const colorMap = {
    HH: css("--lisa-hh"),
    LL: css("--lisa-ll"),
    LH: css("--lisa-lh"),
    HL: css("--lisa-hl"),
    NS: css("--lisa-ns")
  };

  for (const p of pts) {
    const px = pad + ((p.x - minX) / spanX) * (W - 2 * pad);
    const py = H - pad - ((p.y - minY) / spanY) * (H - 2 * pad);
    ctx.beginPath();
    const r = p.quad === "NS" ? 3 : 5.5;
    ctx.arc(px, py, r, 0, 2 * Math.PI);
    if (p.quad === "NS") ctx.globalAlpha = 0.45;
    ctx.fillStyle = colorMap[p.quad] || colorMap.NS;
    ctx.fill();
    if (p.quad === "NS") ctx.globalAlpha = 1;
    if (p.quad !== "NS") {
      const surface = (css("--surface") || "").replace(/\s+/g, "").toLowerCase();
      const onLight = surface === "#ffffff" || surface === "#fff" || surface === "rgb(255,255,255)" || surface === "white";
      ctx.strokeStyle = onLight ? (css("--ink") || "#18201B") : "#ffffff";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderRelChartUI(){
  const sel = $("#selRelChart");
  const subEl = $("#relChartSub");
  const msgEl = $("#relChartMsg");
  const boxEl = $("#relChartBox");
  const emptyEl = $("#relChartEmpty");
  const cv = $("#cRelChart");
  if (!cv) return;

  const kind = normalizeRelChart(S.relChart || (sel && sel.value) || "specScatter");
  S.relChart = kind;
  if (sel && sel.value !== kind) sel.value = kind;

  const showEmpty = (sub, msg) => {
    if (charts.cRelChart) { charts.cRelChart.destroy(); delete charts.cRelChart; }
    if (subEl) subEl.textContent = sub || "";
    if (msgEl) { msgEl.textContent = ""; msgEl.hidden = true; }
    if (boxEl) boxEl.hidden = true;
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.innerHTML = `<div class="desc">${esc(msg)}</div>`;
    }
  };
  const showChart = (sub, msg) => {
    if (emptyEl) { emptyEl.hidden = true; emptyEl.innerHTML = ""; }
    if (boxEl) boxEl.hidden = false;
    if (subEl) subEl.textContent = sub || "";
    if (msgEl) { msgEl.textContent = msg || ""; msgEl.hidden = !msg; }
  };

  if (!hasData()) {
    showEmpty("", "尚未載入量測資料。");
    return;
  }

  const dup = relChartDuplicateReason(kind, {
    x: kind === "specScatter" ? "volume" : "area",
    y: "height",
    dims: ["volume", "area", "height"]
  });
  if (dup) {
    showEmpty("不適用", dup);
    return;
  }

  const rows = S.rows.filter(r => inScopeS(r));
  const ink = css("--muted"), grid = css("--grid"), fs = chartCaptionFontPx();

  if (kind === "specScatter") {
    if (S.heightUnit === "unknown") {
      showEmpty("高度單位未知", "來源未記錄高度單位；高度散點暫不顯示");
      return;
    }
    const valid = rows.filter(r => r.volume != null && isFinite(r.volume) && r.height != null && isFinite(r.height));
    if (!valid.length) {
      showEmpty("無有效資料", "目前篩選範圍無同時包含體積與高度的有效樣本");
      return;
    }
    const step = Math.max(1, Math.floor(valid.length / 2000));
    const okPts = [], badPts = [], cl = clsOf(S);
    valid.forEach((r, i) => {
      const isBad = cl(r).length > 0;
      if (i % step && !isBad) return;
      (isBad ? badPts : okPts).push({ x: r.volume, y: r.height, r });
    });
    const shown = okPts.length + badPts.length;
    const disc = scatterDisplayDisclosure(valid.length, shown);
    showChart("體積 × 高度", disc ? disc.text : "");
    mk("cRelChart", {
      type: "scatter",
      data: {
        datasets: [
          { label: "正常", data: okPts, pointRadius: 2, backgroundColor: css("--series2") + "99" },
          { label: "不良", data: badPts, pointRadius: 3.5, pointStyle: "triangle", backgroundColor: css("--ng") }
        ]
      },
      options: baseOpts({
        scales: {
          x: { type: "linear", title: { display: true, text: "體積 (%)", color: ink, font: { size: fs } }, ticks: { color: ink, font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid } },
          y: { title: { display: true, text: `高度 (${METRICS.height.unit})`, color: ink, font: { size: fs } }, ticks: { color: ink, font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid } }
        },
        plugins: {
          legend: { display: true, position: "bottom", labels: { color: css("--ink"), boxWidth: 10, font: { size: fs } } },
          tooltip: { callbacks: { label: i => `${i.raw.r.board} ${i.raw.r.pad}  體積 ${f(i.raw.x, 1)}%  高度 ${f(i.raw.y, 1)} ${METRICS.height.unit}` } }
        }
      })
    });
    return;
  }

  if (kind === "parallel" || kind === "radar") {
    const dims = ["volume", "area", "height"];
    const pts = rows.filter(r => dims.every(k => r[k] != null && isFinite(r[k])));
    if (pts.length < 10) {
      showEmpty("樣本不足", "需至少 10 筆同時具備體積、面積與高度之量測資料");
      return;
    }

    const p = dims.length, m = pts.length;
    const mu = dims.map(d => pts.reduce((s, r) => s + r[d], 0) / m);
    const cov = Array.from({ length: p }, () => Array.from({ length: p }, () => 0));
    for (const r of pts) {
      for (let j = 0; j < p; j++) {
        for (let k = 0; k < p; k++) cov[j][k] += (r[dims[j]] - mu[j]) * (r[dims[k]] - mu[k]);
      }
    }
    for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) cov[j][k] /= Math.max(1, m - 1);
    const invRes = matInvAndCond(cov);
    const condVal = (invRes.det <= 0 || !isFinite(invRes.cond)) ? 1e13 : invRes.cond;
    const rej = relChartCollinearityReject(dims, condVal);
    if (rej) {
      showEmpty("特徵共線", rej);
      return;
    }

    const hNote = S.heightUnit === "unknown" ? "（高度單位未知）" : "";
    const dimLabels = dims.map(k => k === "height" && S.heightUnit === "unknown" ? METRICS[k].short : `${METRICS[k].short} (${METRICS[k].unit})`);

    if (kind === "radar") {
      const refs = dims.map((k, idx) => {
        if (k === "height" && S.heightUnit === "unknown") return mu[idx] || 1;
        const tgt = S.specs && S.specs[k] ? specTgtFallback(S.specs[k], mu[idx]) : mu[idx];
        return tgt && isFinite(tgt) && Math.abs(tgt) > 1e-9 ? tgt : (mu[idx] || 1);
      });
      const bMap = new Map();
      for (const r of pts) {
        let e = bMap.get(r.board);
        if (!e) { e = { label: r.board, sums: [0, 0, 0], n: 0 }; bMap.set(r.board, e); }
        for (let j = 0; j < p; j++) e.sums[j] += r[dims[j]];
        e.n++;
      }
      const boardList = [...bMap.values()];
      const useBoards = boardList.length >= 2;
      const entities = useBoards
        ? boardList.filter((_, i) => i % Math.max(1, Math.ceil(boardList.length / 6)) === 0).slice(0, 6).map(e => ({ label: e.label, raw: e.sums.map((s, j) => s / e.n) }))
        : pts.filter((_, i) => i % Math.max(1, Math.ceil(pts.length / 6)) === 0).slice(0, 6).map(r => ({ label: r.pad, raw: dims.map(k => r[k]) }));

      showChart("體積／面積／高度", `以目標／均值為 100% 標準化 · 顯示 ${entities.length} ${useBoards ? "片板" : "個焊墊"}${hNote}`);
      mk("cRelChart", {
        type: "radar",
        data: {
          labels: dimLabels,
          datasets: entities.map((e, i) => ({
            label: e.label,
            data: e.raw.map((v, j) => (v / refs[j]) * 100),
            rawVals: e.raw,
            borderColor: ZCOL[i % ZCOL.length],
            backgroundColor: ZCOL[i % ZCOL.length] + "28",
            borderWidth: 1.8,
            pointRadius: 3
          }))
        },
        options: baseOpts({
          scales: {
            r: {
              ticks: { maxTicksLimit: 5, color: ink, backdropColor: "transparent", callback: v => (Math.abs(v - Math.round(v)) < 1e-6 ? f(v, 0) : f(v, 1)) + "%", font: { family: "IBM Plex Mono", size: fs } },
              grid: { color: grid },
              angleLines: { color: grid },
              pointLabels: { color: css("--ink"), font: { size: fs } }
            }
          },
          plugins: {
            legend: { display: true, position: "bottom", labels: { color: css("--ink"), boxWidth: 10, font: { size: fs } } },
            tooltip: {
              callbacks: {
                label: ctx => {
                  const j = ctx.dataIndex, k = dims[j];
                  const raw = ctx.dataset.rawVals ? ctx.dataset.rawVals[j] : ctx.raw;
                  const unit = k === "height" && S.heightUnit === "unknown" ? "" : " " + METRICS[k].unit;
                  return `${ctx.dataset.label} · ${METRICS[k].short}: ${f(raw, 1)}${unit}（基準 ${f(ctx.raw, 1)}%）`;
                }
              }
            }
          }
        })
      });
      return;
    }

    // 平行座標（各軸依樣本範圍標準化 0–100%）
    const bounds = dims.map(k => {
      let lo = Infinity, hi = -Infinity;
      for (const r of pts) { const v = r[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      return { lo, span: hi - lo };
    });
    const cl = clsOf(S), badSample = [], okSample = [];
    for (const r of pts) (cl(r).length ? badSample : okSample).push(r);
    const pickEven = (arr, limit) => {
      if (arr.length <= limit) return arr;
      const st = arr.length / limit, out = [];
      for (let i = 0; i < limit; i++) out.push(arr[Math.floor(i * st)]);
      return out;
    };
    const badPick = pickEven(badSample, 16);
    const okPick = pickEven(okSample, 40 - badPick.length);
    const sample = [...okPick, ...badPick];

    showChart("體積 × 面積 × 高度", `各軸依樣本範圍標準化（0–100%）· 顯示 ${sample.length} / ${pts.length} 筆${hNote}`);
    mk("cRelChart", {
      type: "line",
      data: {
        labels: dimLabels,
        datasets: sample.map(r => {
          const isBad = cl(r).length > 0;
          return {
            label: `${r.board} ${r.pad}`,
            data: dims.map((k, j) => bounds[j].span > 0 ? ((r[k] - bounds[j].lo) / bounds[j].span) * 100 : 50),
            rawVals: dims.map(k => r[k]),
            borderColor: isBad ? css("--ng") + "CC" : css("--series2") + "55",
            borderWidth: isBad ? 1.8 : 1.1,
            pointRadius: isBad ? 3 : 2,
            tension: 0
          };
        })
      },
      options: baseOpts({
        scales: {
          x: { ticks: { color: css("--ink"), font: { size: fs } }, grid: { color: grid } },
          y: { min: 0, max: 100, ticks: { color: ink, callback: v => v + "%", font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid }, title: { display: true, text: "軸向標準化位置 (%)", color: ink, font: { size: fs } } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => {
                const j = ctx.dataIndex, k = dims[j];
                const raw = ctx.dataset.rawVals ? ctx.dataset.rawVals[j] : ctx.raw;
                const unit = k === "height" && S.heightUnit === "unknown" ? "" : " " + METRICS[k].unit;
                return `${ctx.dataset.label} · ${METRICS[k].short}: ${f(raw, 1)}${unit}`;
              }
            }
          }
        }
      })
    });
  }
}

function renderClosedLoopUI(){
  const A = S.A;
  const pc = (A && A.printerCorr) || calcPrinterCorrection(S.rows);
  const kpisEl = $("#printerCorrKpis");
  const subEl = $("#printerCorrSub");
  const noteEl = $("#printerCorrNote");
  if (!kpisEl) return;

  if (!pc || !pc.valid) {
    if (subEl) subEl.textContent = "資料不足，無法計算閉環補償";
    if (noteEl) noteEl.textContent = "";
    kpisEl.innerHTML = `<span class="note">無有效偏移量測數據，需匯入包含 offx / offy 之 SPI 資料。</span>`;
    return;
  }

  const cx = pc.correction.offsetX_um;
  const cy = pc.correction.offsetY_um;
  const ct = pc.correction.offsetTheta_deg;
  const cleanTriggered = pc.stencilCleaning.triggerClean;

  if (subEl) subEl.textContent = `評估板別：${pc.evaluatedBoards.join("、")} · 阻尼係數 ${pc.damping} · 上限 ±20 µm`;
  kpisEl.innerHTML =
    kpi("ΔX 補償量", `${cx > 0 ? "+" : ""}${cx} µm`, Math.abs(cx) >= 20 ? "⚠️ 已達 Clamp 最大安全上限" : "印刷機 X 軸即時微調", Math.abs(cx) >= 20 ? "warn" : Math.abs(cx) >= 5 ? "warn" : "ok") +
    kpi("ΔY 補償量", `${cy > 0 ? "+" : ""}${cy} µm`, Math.abs(cy) >= 20 ? "⚠️ 已達 Clamp 最大安全上限" : "印刷機 Y 軸即時微調", Math.abs(cy) >= 20 ? "warn" : Math.abs(cy) >= 5 ? "warn" : "ok") +
    kpi("Δθ 補償角度", `${ct > 0 ? "+" : ""}${ct} °`, "旋轉角即時微調", Math.abs(ct) >= 0.02 ? "warn" : "ok") +
    kpi("動態鋼板清潔", cleanTriggered ? "觸發擦拭" : "維持常態", cleanTriggered ? "AGI 滲錫累積超標，建議 WET_VACUUM" : "開孔邊緣滲錫量在受控範圍", cleanTriggered ? "ng" : "ok");

  if (noteEl) {
    noteEl.textContent = pc.actionRecommended === "APPLY_ON_NEXT_BOARD"
      ? "建議將補償值套用於下一片印刷板；死區門檻：|ΔX|,|ΔY| < 3µm, |Δθ| < 0.005° 靜音。"
      : "目前對位狀態優良，維持現有設定即可。";
  }
}
function exportCorrectionJson(){
  const A = S.A;
  const pc = (A && A.printerCorr) || calcPrinterCorrection(S.rows);
  if (!pc || !pc.valid) { toast("資料不足，無法匯出印刷機補償參數"); return; }
  const payload = {
    timestamp: fmtNowUtc8(),
    version: "RFC-SPI-2026-001",
    evaluatedBoards: pc.evaluatedBoards,
    damping: pc.damping,
    correction: pc.correction,
    stencilCleaning: pc.stencilCleaning,
    actionRecommended: pc.actionRecommended
  };
  save("printer-correction.json", JSON.stringify(payload, null, 2));
}
function drawVec(){
  const cv=$("#vecCv"),emptyEl=$("#alignVecEmpty"),vecField=$("#alignVecField");
  if(!cv)return;
  const ctx=cv.getContext("2d");
  if(!V||!V.align||!V.align.length){
    if(ctx)ctx.clearRect(0,0,cv.width,cv.height);
    if(emptyEl)emptyEl.hidden=true;
    return;
  }
  const b=$("#selAlignBoard").value,a=V.align.find(x=>x.board===b),rs=S.rows.filter(r=>r.board===b&&inScopeS(r)&&r.offx!=null&&r.offy!=null&&realXY(r));
  if(!a||a.noCoords||!rs.length){
    cv.hidden=true;
    if(vecField)vecField.hidden=true;
    if(emptyEl){
      emptyEl.hidden=false;
      emptyEl.innerHTML='<div class="desc">缺實際 X/Y 座標，僅計算整板平移；無法繪製偏移向量圖</div>';
    }
    if(ctx)ctx.clearRect(0,0,cv.width,cv.height);
    return;
  }
  cv.hidden=false;
  if(vecField)vecField.hidden=false;
  if(emptyEl){emptyEl.hidden=true;emptyEl.innerHTML="";}
  if(!cv.offsetParent)return;
  const k=+$("#inVec").value/1000;
  const[xa,xb]=minMax(rs,r=>r.x),[ya,yb]=minMax(rs,r=>r.y),pad=24,x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,sc=Math.min((cv.width-2*pad)/Math.max(x1-x0,1e-6),(cv.height-2*pad)/Math.max(y1-y0,1e-6));
  const X={pad,toPx:(x,y)=>[pad+(x-x0)*sc,pad+(y1-y)*sc]};
  ctx.clearRect(0,0,cv.width,cv.height);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,cv.width,cv.height);
  const arrow=(x,y,dx,dy,col,w)=>{const[px,py]=X.toPx(x,y),[qx,qy]=X.toPx(x+dx*k,y+dy*k);ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(qx,qy);ctx.stroke();const an=Math.atan2(qy-py,qx-px),hl=Math.min(9,Math.hypot(qx-px,qy-py)*.4);ctx.beginPath();ctx.moveTo(qx,qy);ctx.lineTo(qx-hl*Math.cos(an-.45),qy-hl*Math.sin(an-.45));ctx.lineTo(qx-hl*Math.cos(an+.45),qy-hl*Math.sin(an+.45));ctx.fill()};
  const oxLim=S.specs.offx?(hasUsl(S.specs.offx)?Math.abs(S.specs.offx.usl):hasLsl(S.specs.offx)?Math.abs(S.specs.offx.lsl):Infinity):Infinity;
  const oyLim=S.specs.offy?(hasUsl(S.specs.offy)?Math.abs(S.specs.offy.usl):hasLsl(S.specs.offy)?Math.abs(S.specs.offy.lsl):Infinity):Infinity;
  for(const r of rs){const[px,py]=X.toPx(r.x,r.y);ctx.fillStyle=css("--line");ctx.fillRect(px-3,py-3,6,6);const bad=Math.hypot(r.offx,r.offy)>Math.min(oxLim,oyLim);arrow(r.x,r.y,r.offx,r.offy,bad?css("--ng"):css("--series2"),1.4)}
  if(a){const[cx,cy]=X.toPx(a.xc,a.yc);ctx.fillStyle=css("--accent");ctx.beginPath();ctx.arc(cx,cy,5,0,7);ctx.fill();arrow(a.xc,a.yc,a.tx,a.ty,css("--accent"),3);
    ctx.fillStyle=css("--ink");ctx.font="18px IBM Plex Mono";ctx.fillText(`${b}  平移 (${f(a.tx,1)}, ${f(a.ty,1)}) µm  旋轉 ${f(a.thDeg,3)}°  伸縮 ${f(a.ex*1000,0)}/${f(a.ey*1000,0)} ppm  殘差 ${f(a.resid,1)} µm`,X.pad,22)}
  ctx.fillStyle=css("--muted");ctx.font="16px IBM Plex Mono";ctx.fillText(`箭頭 = 偏移 × ${$("#inVec").value}　粗箭頭 = 整板平移　紅色 = 超出偏移規格`,X.pad,cv.height-6)}


function setWipe(v){v=Math.round(+v);if(!(v>=2&&v<=50)){syncControls();return}S.wipe=v;persist();syncControls();recompute()}
function __set_V(v){V=v;return v}
export { V, __set_V, buildBoardProfileCfg, buildMultiVariChartCfg, buildOffsetBullseyeCfg, buildOrientationChartCfg, buildVarianceChartCfg, deepScopeRows, drawVec, exportCorrectionJson, extPal, getT2BoardsData, renderAdv, renderBoardProfileXYUI, renderClosedLoopUI, renderHotellingT2UI, renderLISAUI, renderMorphologyUI, renderOffsetBullseyeUI, renderOrientationUI, renderPauseDecayUI, renderRelChartUI, renderVarianceUI, setWipe };
