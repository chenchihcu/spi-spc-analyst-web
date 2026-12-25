/* render/compare-lab.mjs */
import { FACT, f } from "../core/core.mjs";
import { baseOpts, chartCaptionFontPx } from "../next/shell.mjs";

function buildDoeInteractionChartCfg(pair,respLabel,pal){
  const fa=FACT[pair.a]||{label:pair.a,unit:""},fb=FACT[pair.b]||{label:pair.b,unit:""};
  const palette=[pal.s1,pal.s2,pal.warn,pal.s3,pal.ng,pal.acc];
  const labels=pair.levelsA.map(l=>`${l}${fa.unit?" "+fa.unit:""}`);
  const datasets=pair.series.map((s,idx)=>({
    label:`${fb.label} ${s.levelB}${fb.unit?" "+fb.unit:""}`,
    data:s.means,
    borderColor:palette[idx%palette.length],
    backgroundColor:palette[idx%palette.length],
    borderWidth:2,
    pointRadius:4,
    spanGaps:false
  }));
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
