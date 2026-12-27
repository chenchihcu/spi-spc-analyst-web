/* render/capability.mjs */
import { S, compKeyOf, f, isAllGrp, isNumLim, quant } from "../core/core.mjs";
import { baseOpts } from "../next/shell.mjs";
/* ---------- 能力 ---------- */
/* 排序後的量測值：同一組分析列（量測層快取共用同一陣列）只排序一次；hpct 會被重算覆寫，不快取（唯讀共用） */
const SORTED=new WeakMap();
function sortedVals(rows,m){if(m==="hpct")return rows.map(r=>r[m]).sort((a,b)=>a-b);let o=SORTED.get(rows);if(!o)SORTED.set(rows,o={});return o[m]||(o[m]=rows.map(r=>r[m]).sort((a,b)=>a-b))}
/* 直方圖分箱（Freedman–Diaconis，組數限 8–45）：能力頁與報告共用，兩邊的組距與頻數相同 */
function histBins(A){const all=sortedVals(A.rows,A.m).filter(Number.isFinite),n=all.length;
  if(!n)return{n:0,bw:NaN,nb:0,lo:NaN,hi:NaN,bins:[]};
  const iqr=quant(all,.75)-quant(all,.25);
  const lo=Math.min(all[0],A.hasSpec&&isNumLim(A.sp?.lsl)?A.sp.lsl:all[0]),hi=Math.max(all[n-1],A.hasSpec&&isNumLim(A.sp?.usl)?A.sp.usl:all[n-1]);
  const span=hi-lo;
  let bw=2*iqr/Math.cbrt(n);
  if(!(bw>0)||!Number.isFinite(bw))bw=span>0?span/8:1;
  let nb=span>0?Math.ceil(span/bw):1;
  if(nb>45){bw=span/45;nb=45}if(nb<8&&span>0){bw=span/8;nb=8}
  const start=span>0?lo:all[0]-bw/2;
  const bins=Array.from({length:nb},(_,i)=>({x:start+bw*(i+.5),x0:start+bw*i,x1:start+bw*(i+1),y:0}));
  all.forEach(v=>{const i=Math.max(0,Math.min(nb-1,Math.floor((v-start)/bw)));bins[i].y++});
  return{n,bw,nb,lo,hi,bins}}
function buildCaCpChartCfg(res,colors){
  const colMap={healthy:colors.ok,offCenter:colors.warn,highVar:colors.acc,both:colors.ng};
  const valid=res.pts.filter(p=>!p.zeroVar&&p.cp!=null);
  const yMax=res.softYMax||3.5;
  const maxAbsCa=Math.max(40,...valid.map(p=>Math.abs(p.ca)));
  const xLim=Math.min(150,Math.ceil(maxAbsCa/10)*10);
  // Ppk = 1.33 等值曲線：Pp = 1.33 / (1 - |Ca|/100)；這張圖的 σ 是整體標準差
  const isoPts=[];
  for(let ca=-Math.min(95,xLim);ca<=Math.min(95,xLim);ca+=5){
    const cp=1.33/(1-Math.abs(ca)/100);
    if(cp<=yMax*1.05)isoPts.push({x:ca,y:Math.min(yMax,cp)});
  }
  return{
    type:"scatter",
    data:{datasets:[
      {label:"分組（▲＝超限夾邊界）",data:valid.map(p=>({x:Math.max(-xLim,Math.min(xLim,p.ca)),y:Math.min(yMax,p.cp),meta:{...p,clippedX:Math.abs(p.ca)>xLim,clippedY:p.cp>yMax},clamped:Math.abs(p.ca)>xLim||p.cp>yMax})),
        pointRadius:valid.map(p=>Math.max(4,Math.min(10,3+Math.log10(Math.max(10,p.n))*2))),
        pointStyle:valid.map(p=>(p.capped||Math.abs(p.ca)>xLim||p.cp>yMax)?"triangle":"circle"),
        backgroundColor:valid.map(p=>colMap[p.zone]||colors.s2),
        borderColor:valid.map(p=>colMap[p.zone]||colors.s2)},
      {type:"line",label:"Ppk = 1.33 等值線",data:isoPts,borderColor:colors.ok,borderDash:[6,4],borderWidth:1.3,pointRadius:0,tension:0},
      {type:"line",label:"Pp = 1.33",data:[{x:-xLim,y:1.33},{x:xLim,y:1.33}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = −25%",data:[{x:-25,y:0},{x:-25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = +25%",data:[{x:25,y:0},{x:25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{
        x:{min:-xLim,max:xLim,title:{display:true,text:"準度偏移 Ca (%)",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}},
        y:{min:0,max:yMax,title:{display:true,text:"精密度 Pp",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}}
      },
      plugins:{legend:{display:true,labels:{color:colors.muted,boxWidth:12,usePointStyle:true}},subtitle:{display:true,text:"▲ 為超限夾在邊界的點（實際 Ca／Pp 見提示）；門檻線見圖例",color:colors.muted},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{
        const p=i.raw&&i.raw.meta;if(!p)return"";
        const zLbl={healthy:"健康製程",offCenter:"偏心可調回",highVar:"變異過大",both:"雙重失控"}[p.zone]||"";
        return`${p.key} (n=${p.n}) · Ca ${f(p.ca,1)}% · Pp ${f(p.cp,2)}${p.capped||i.raw.clamped?"（超限：點夾在圖邊界，實際值見左）":""} · Ppk ${f(p.cpk,2)} · ${zLbl}`;
      }}}}
    })
  };
}
function caCpScopeSpec(){const keyFn=S.comp?(r=>r.pad||r.pin||"焊墊"):(!isAllGrp(S.group)?(r=>compKeyOf(r)):(r=>r.group));const unitLbl=S.comp?"焊墊":(!isAllGrp(S.group)?"元件":"群組");return{keyFn,unitLbl};}
function buildRollingCpkChartCfg(res,colors){
  const labs=res.pts.map(p=>p.lab);
  return{
    type:"line",
    data:{labels:labs,datasets:[
      {label:"Ppk",data:res.pts.map(p=>p.cpk),borderColor:colors.s2,borderWidth:2,pointRadius:3,tension:0,spanGaps:false},
      {label:"Pp",data:res.pts.map(p=>p.cp),borderColor:colors.acc,borderDash:[5,3],borderWidth:1.4,pointRadius:2,tension:0,spanGaps:false},
      {label:"1.33 合格",data:labs.map(()=>1.33),borderColor:colors.ok,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"1.00 警戒",data:labs.map(()=>1.0),borderColor:colors.ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{x:{title:{display:true,text:"板序（滑動視窗末板）",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}},y:{min:0,title:{display:true,text:"Ppk／Pp",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}}},
      plugins:{legend:{display:true,labels:{color:colors.muted,boxWidth:12}},tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${i.raw==null?"—":f(i.raw,2)}`}}}
    })
  };
}
export { buildCaCpChartCfg, buildRollingCpkChartCfg, caCpScopeSpec, histBins, SORTED, sortedVals };
