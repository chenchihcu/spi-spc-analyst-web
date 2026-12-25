/* render/advanced.mjs */
import { f } from "../core/core.mjs";
import { baseOpts, chartCaptionFontPx } from "../next/shell.mjs";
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
export { buildBoardProfileCfg, buildOffsetBullseyeCfg, buildVarianceChartCfg, getT2BoardsData };
