/* render/pareto-cross.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEFECTS, METRICS, S, aggregateParetoByVendor, clsOf, compXY, computeLocalOosDensity, crossEvidenceKind, densityColor, f, hasLsl, hasSpatialXY, hasTwoSpec, hasUsl, hasValidSpatialXY, inScopeS, mean, minMax, realXY, scatterDisplayDisclosure, spatialChartUnavailableText, specTgtFallback } from "../core/core.mjs";
import { renderFM } from "./issues.mjs";
import { hasData } from "./overview.mjs";
import { esc } from "../ui/data-import.mjs";
import { $, css } from "../next/dom.mjs";
import { ZCOL, baseOpts, chartCaptionFontPx, charts, mk, zoneRect } from "../next/shell.mjs";
/* ---------- 柏拉圖 ---------- */
function drawPareto(id, dim){
  dim = dim || (document.getElementById("selParetoDim") ? document.getElementById("selParetoDim").value : "defect");
  let P = [];
  if (dim === "refdes") {
    const vendor=S.runVendor||($("#selVendor")&&$("#selVendor").value)||"generic";
    P=aggregateParetoByVendor(S.A.defRows,vendor);
  } else if (dim === "group") {
    const counts = {};
    for (const r of S.A.defRows) {
      const key = r.group || "未知";
      counts[key] = (counts[key] || 0) + (r.codes ? r.codes.length : 1);
    }
    P = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  } else {
    P = Object.entries(S.A.pareto).sort((a,b)=>b[1]-a[1]).map(([k, v]) => [DEFECTS[k] ? DEFECTS[k].replace(/（.*）/,"") : k, v]);
  }
  const tot = P.reduce((s,p)=>s+p[1],0);
  let cum = 0;
  const cv = document.getElementById(id);
  const box = cv ? cv.closest(".chartbox") : null;
  const emptyEl = document.getElementById("ovParetoEmpty");
  if (!P.length || tot === 0) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    if (cv) cv.hidden = true;
    if (box) box.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (cv) cv.hidden = false;
  if (box) box.hidden = false;
  if (emptyEl) emptyEl.hidden = true;
  mk(id, {
    type: "bar",
    data: {
      labels: P.map(p => p[0]),
      datasets: [
        { label: "不良處數", data: P.map(p => p[1]), backgroundColor: css("--accent"), yAxisID: "y", order: 2 },
        {
          type: "line", label: "累積 %",
          data: P.map((p, idx) => idx === P.length - 1 ? 100 : Math.round(((cum += p[1]) / tot * 100) * 10) / 10),
          borderColor: css("--series2"), pointRadius: 3, borderWidth: 1.6, yAxisID: "y2", order: 1
        }
      ]
    },
    options: baseOpts({
      scales: {
        x: { ticks: { color: css("--muted"), font: { size: chartCaptionFontPx() } }, grid: { display: false } },
        y: {
          beginAtZero: true, title: { display: true, text: "不良處數", color: css("--muted"), font: { size: chartCaptionFontPx() } },
          ticks: { precision: 0, color: css("--muted"), font: { family: "IBM Plex Mono", size: chartCaptionFontPx() }, callback: v => Number.isInteger(v) ? v : null },
          grid: { color: css("--grid") }
        },
        y2: {
          position: "right", min: 0, max: 100, title: { display: true, text: "累積 %", color: css("--muted"), font: { size: chartCaptionFontPx() } },
          ticks: { color: css("--muted"), callback: v => v + "%", font: { family: "IBM Plex Mono", size: chartCaptionFontPx() } }, grid: { display: false }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: i => i.datasetIndex ? f(i.raw, 1) + " % 累積" : i.raw + " 處" } }
      }
    })
  });
}

/* ---------- 交叉驗證 ---------- */
function renderCross(){
  if(!hasData()){
    $("#xvTbl").innerHTML='<tbody><tr><td colspan="5" class="note">尚未載入量測資料。</td></tr></tbody>';
    $("#scSub").textContent="";$("#overlap").innerHTML='<p class="note">尚無資料</p>';
    return;
  }
  const A=S.A,lab={ok:"一致 / 正常",warn:"警示",ng:"異常",na:"無法判定"};renderFM();
  $("#xvTbl").innerHTML=`<thead><tr><th>驗證面向</th><th>證據種類</th><th>證據來源</th><th>判定</th><th>依據（事實）</th></tr></thead><tbody>`+A.xv.rows.map(x=>`<tr><td>${x.k}</td><td>${esc(crossEvidenceKind(x))}</td><td class="note">${x.src}</td><td><span class="pill ${x.st}">${lab[x.st]}</span></td><td>${x.ev}</td></tr>`).join("")+"</tbody>";
  const hv=S.heightUnit==="unknown"?[]:S.rows.filter(r=>inScopeS(r)&&r.height!=null&&r.area!=null),step=Math.max(1,Math.floor(hv.length/1500));
  const ok=[],bad=[],cl=clsOf(S);hv.forEach((r,i)=>{if(i%step&&!cl(r).length)return;(cl(r).length?bad:ok).push({x:r.area,y:r.height,r})});   // 分類結果與分析共用快取
  S.scatterDisclosure=scatterDisplayDisclosure(hv.length,ok.length+bad.length);
  const scBase=!A.msa?"":A.msa.derived?"機台體積由面積×高度計算，相關性不具佐證意義":`體積 vs 高度×面積 組內 r = ${f(A.rHA,3)}`;
  $("#scSub").textContent=[scBase,S.scatterDisclosure?S.scatterDisclosure.text:""].filter(Boolean).join(" · ");
  mk("cScatter",{type:"scatter",data:{datasets:[{data:ok,pointRadius:1.8,backgroundColor:css("--series2")+"99"},{data:bad,pointRadius:3.5,pointStyle:"triangle",backgroundColor:css("--ng")}]},
    options:baseOpts({scales:{x:{type:"linear",title:{display:true,text:"面積 (%)",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{title:{display:true,text:`高度 (${METRICS.height.unit})`,color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>`${i.raw.r.board} ${i.raw.r.pad}  面積 ${i.raw.x}%  高度 ${i.raw.y} ${METRICS.height.unit}`}}}})});
  drawHeat();
  const G=A.groups;
  mk("cGroups",{type:"bar",data:{labels:G.map(g=>g.g),datasets:[{data:G.map(g=>[g.mean-g.sd,g.mean+g.sd]),backgroundColor:css("--series2")+"55",borderColor:css("--series2"),borderWidth:1.2,barPercentage:.5},{type:"line",data:G.map(g=>g.mean),showLine:false,pointStyle:"line",pointRadius:Math.max(2,Math.min(14,Math.round(160/Math.max(G.length,1)))),pointBorderWidth:2.5,pointBorderColor:css("--accent")}]},
    options:baseOpts({plugins:{legend:{display:false},vlines:{},tooltip:{callbacks:{label:i=>{const g=G[i.dataIndex];return`平均 ${f(g.mean,2)} · σ ${f(g.sd,2)} · n ${g.n}`}}}}})});
  const xo=[...A.xOut],po=[...A.pOut],both=xo.filter(b=>A.pOut.has(b));
  const box=(t,arr,cls)=>`<div><div class="fact">${t}</div><div class="row" style="margin-top:4px">${arr.length?arr.map(b=>`<span class="pill ${cls}">${b}</span>`).join(""):'<span class="note">無</span>'}</div></div>`;
  $("#overlap").innerHTML=`<div style="display:grid;gap:12px">${box("兩張圖皆抓到（高信心）",both,"ng")}${box("僅 X̄ 圖異常："+METRICS[A.m].short+" 平均偏移但未超規",xo.filter(b=>!A.pOut.has(b)),"warn")}${box("僅 P′ 圖越界：不良來自其他量測項目或局部焊墊",po.filter(b=>!A.xOut.has(b)),"warn")}
    </div>`;
}
/* 依底色亮度選黑或白字，對比取較高者（相對亮度門檻 0.179，任何底色都 ≥ 4.5）；相關係數無法計算（NaN）時底色無效，沿用一般字色 */
function inkOn(rgb){const m=String(rgb).match(/\d+/g);if(!m||m.length<3)return"var(--ink)";const c=m.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}),L=0.2126*c[0]+0.7152*c[1]+0.0722*c[2];return L>0.179?"#000000":"#FFFFFF"}
function divColor(t){const lo=[61,110,143],mid=hex2rgb(css("--surface2")),hi=[200,90,40];const a=t<0?lo:hi,k=Math.min(1,Math.abs(t));return`rgb(${mid.map((m,i)=>Math.round(m+(a[i]-m)*k)).join(",")})`}
function hex2rgb(h){h=h.replace("#","");if(h.length===3)h=h.split("").map(c=>c+c).join("");return[0,2,4].map(i=>parseInt(h.substr(i,2),16))}
function drawHeat(){const A=S.A,cv=$("#heat"),ctx=cv.getContext("2d"),W=cv.width,H=cv.height,pad=24;
  if(!A||!hasValidSpatialXY(A.rows,hasSpatialXY)){
    const na=spatialChartUnavailableText();
    ctx.clearRect(0,0,W,H);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,W,H);
    ctx.fillStyle=css("--muted");ctx.font="20px IBM Plex Mono";ctx.textAlign="center";
    ctx.fillText(na.short,W/2,H/2);ctx.textAlign="left";
    $("#heatSub").textContent=na.short;
    $("#heatLeg").innerHTML=`<span class="note">${esc(na.long)}</span>`;
    return;
  }
  const hasPadXY=A.rows.some(realXY),isComp=!hasPadXY;
  const hRows=A.rows.filter(r=>hasPadXY?realXY(r):compXY(r));
  const xyOf=r=>hasPadXY?{x:r.x,y:r.y}:{x:r.componentX,y:r.componentY};
  const[xa,xb]=minMax(hRows,r=>xyOf(r).x),[ya,yb]=minMax(hRows,r=>xyOf(r).y),x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,sc=Math.min((W-2*pad)/(x1-x0),(H-2*pad)/(y1-y0));
  ctx.clearRect(0,0,W,H);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,W,H);
  const badKeys=new Set(A.defRows.map(d=>isComp?(d.comp||d.pad):d.pad)),ngCol=css("--ng");   // 先建不良焊墊/元件集合：不必重掃全部不良列
  if(S.heatMode==="density"){
    const dMap=computeLocalOosDensity(hRows,r=>xyOf(r),clsOf(S));
    const byPadD=new Map();
    for(const r of hRows){
      const key=isComp?(r.comp||r.pad):r.pad;
      const d=dMap.get(r)||0,prev=byPadD.get(key);
      if(!prev||d>prev.d)byPadD.set(key,{r,d});
    }
    for(const[k,{r,d}]of byPadD){
      const xy=xyOf(r);
      const px=pad+(xy.x-x0)*sc,py=pad+(y1-xy.y)*sc,w=Math.max((r.w||0.7)*sc*1.6,6),h=Math.max((r.d||0.7)*sc*1.6,6);
      ctx.fillStyle=densityColor(d);if(r.shape==="round"){ctx.beginPath();ctx.arc(px,py,w/2,0,7);ctx.fill()}else ctx.fillRect(px-w/2,py-h/2,w,h);
      if(badKeys.has(k)){ctx.strokeStyle=ngCol;ctx.lineWidth=2;ctx.strokeRect(px-w/2-2,py-h/2-2,w+4,h+4)}
    }
  }else{
    const byPad={};hRows.forEach(r=>{const key=isComp?(r.comp||r.pad):r.pad;(byPad[key]=byPad[key]||{r,v:[]}).v.push(r[A.m])});
    const tgt=A.hasSpec?specTgtFallback(A.sp,A.gMean):A.gMean;
    const span=A.hasSpec?(hasTwoSpec(A.sp)?Math.max(Math.abs(A.sp.usl-tgt),Math.abs(tgt-A.sp.lsl)):(hasLsl(A.sp)?Math.max(1,Math.abs(tgt-A.sp.lsl)):hasUsl(A.sp)?Math.max(1,Math.abs(A.sp.usl-tgt)):3*A.overallSd)):3*A.overallSd;
    for(const k in byPad){const{r,v}=byPad[k],m=mean(v),t=(m-tgt)/((span||1)*.6),xy=xyOf(r);const px=pad+(xy.x-x0)*sc,py=pad+(y1-xy.y)*sc,w=Math.max((r.w||0.7)*sc*1.6,6),h=Math.max((r.d||0.7)*sc*1.6,6);
      ctx.fillStyle=divColor(t);if(r.shape==="round"){ctx.beginPath();ctx.arc(px,py,w/2,0,7);ctx.fill()}else ctx.fillRect(px-w/2,py-h/2,w,h);
      if(badKeys.has(k)){ctx.strokeStyle=ngCol;ctx.lineWidth=2;ctx.strokeRect(px-w/2-2,py-h/2-2,w+4,h+4)}}
    $("#heatSub").textContent=`各${isComp?"元件":"焊墊"}跨板平均 ${METRICS[A.m].short}${isComp?"（依元件中心座標）":""}`;
    $("#heatLeg").innerHTML=`<span><i class="sq" style="background:${divColor(-1)}"></i>≤ ${f(tgt-(span||0)*.6,1)} ${METRICS[A.m].unit}（低）</span><span><i class="sq" style="background:${divColor(0)};outline:1px solid var(--line)"></i>目標 ${f(tgt,1)}</span><span><i class="sq" style="background:${divColor(1)}"></i>≥ ${f(tgt+(span||0)*.6,1)} ${METRICS[A.m].unit}（高）</span><span><i class="sq" style="background:transparent;outline:2px solid var(--ng)"></i>曾出現不良</span>`;
  }
  if(S.step.on)S.step.zones.forEach((z,i)=>{const R=zoneRect(z);if(!R)return;ctx.strokeStyle=ZCOL[i%ZCOL.length];ctx.lineWidth=2;ctx.setLineDash([7,5]);const ry=Math.max(R.y0,R.y1);ctx.strokeRect(pad+(R.x0-x0)*sc,pad+(y1-ry)*sc,(R.x1-R.x0)*sc,Math.abs(R.y1-R.y0)*sc);ctx.setLineDash([]);ctx.fillStyle=ZCOL[i%ZCOL.length];ctx.font="17px IBM Plex Mono";ctx.fillText(z.name+" "+z.t+"µm",pad+(R.x0-x0)*sc+4,pad+(y1-ry)*sc-5)});
  ctx.fillStyle=css("--muted");ctx.font="20px IBM Plex Mono";ctx.fillText(`刮刀行程：沿 ${S.sqDir==="X"?"X ←→":"Y ↕"}　（${isComp?"元件中心":"CAD"} 座標，Y 向上）`,pad,H-6);
  if(S.heatMode==="density"){
    $("#heatSub").textContent=`局部不良密度熱圖（不良聚集熱點）${isComp?"（依元件中心座標）":""}`;
    $("#heatLeg").innerHTML=`<span><i class="sq" style="background:${densityColor(0)}"></i>低密度 0%</span><span><i class="sq" style="background:${densityColor(0.25)}"></i>中密度 25%</span><span><i class="sq" style="background:${densityColor(0.65)}"></i>高密度 ≥ 50%</span><span><i class="sq" style="background:transparent;outline:2px solid var(--ng)"></i>曾出現不良</span>`;
  }
}
export { divColor, drawHeat, drawPareto, hex2rgb, inkOn, renderCross };
