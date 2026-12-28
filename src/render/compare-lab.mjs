/* render/compare-lab.mjs */
import { FACT, f } from "../core/core.mjs";
import { baseOpts, chartCaptionFontPx } from "../next/shell.mjs";

function buildDoeInteractionChartCfg(pair,respLabel,pal){
  const fa=FACT[pair.a]||{label:pair.a,unit:""},fb=FACT[pair.b]||{label:pair.b,unit:""};
  const palette=[pal.s1,pal.s2,pal.warn,pal.s3,pal.ng,pal.acc];
  const labels=pair.levelsA.map(l=>`${l}${fa.unit?" "+fa.unit:""}`);
  /* A12：畫面有 ±1 SE 誤差棒，PDF cfg 以同色虛線補上（舊版缺，兩邊判讀不一致） */
  const datasets=pair.series.flatMap((s,idx)=>{
    const col=palette[idx%palette.length],name=`${fb.label} ${s.levelB}${fb.unit?" "+fb.unit:""}`;
    const seLine=sign=>({label:`${name} ±1 SE`,data:s.means.map((m,i)=>m!=null&&s.se&&s.se[i]!=null&&Number.isFinite(s.se[i])?m+sign*s.se[i]:null),borderColor:col+"88",borderDash:[3,3],borderWidth:1,pointRadius:0,spanGaps:false});
    return[{label:name,data:s.means,borderColor:col,backgroundColor:col,borderWidth:2,pointRadius:4,spanGaps:false},seLine(1),seLine(-1)];
  });
  return{
    type:"line",
    data:{labels,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,font:{size:chartCaptionFontPx()}},grid:{display:false},title:{display:true,text:fa.label,color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{ticks:{color:pal.ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:pal.grid},title:{display:true,text:respLabel,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${f(i.raw,2)}`}}
      }
    })
  };
}
export { buildDoeInteractionChartCfg };
