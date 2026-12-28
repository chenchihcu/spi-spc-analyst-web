/* core/doe.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { calcDoeInteraction } from "../../lib/spi-stats-ext.mjs";
import { hpctOf } from "./analyze.mjs";
import { anova1 } from "./runs-compare.mjs";
import { mean, sd } from "./stats-base.mjs";
import { classify, specTgtFallback } from "../domain/scope.mjs";
import { padThk } from "../domain/state.mjs";
/* ============ 印刷參數 DOE ============ */
const FACT={pressure:{label:"刮刀壓力",unit:"kg"},speed:{label:"印刷速度",unit:"mm/s"},sep:{label:"分離速度",unit:"mm/s"}};
const RESP={vol:{label:"板平均體積 %",goal:"接近目標"},cv:{label:"板內體積 CV %",goal:"越小越好"},def:{label:"板不良率 %",goal:"越小越好"},hp:{label:"板平均高度 % 厚",goal:"接近 100"}};
function doeAnalyze(st,resp){const R=st.rows,facs=Object.keys(FACT).filter(k=>R.some(r=>r[k]!=null));if(!facs.length)return null;
  for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],tv=specTgtFallback(st.specs.volume,100);
  const RB=new Map();for(const r of R){let l=RB.get(r.board);if(!l)RB.set(r.board,l=[]);l.push(r)}
  // B23：板內因子不一致（同板多個不同值）不得靜默取首值——該板排除並揭露，避免因子張冠李戴
  const inconsistent=[];
  const B=boards.map(b=>{const rs=RB.get(b)||[],fv={};let bad=false;
    facs.forEach(k=>{const vals=[...new Set(rs.map(r=>r[k]).filter(v=>v!=null))];fv[k]=vals.length?vals[0]:null;
      if(vals.length>1){bad=true;inconsistent.push({board:b,factor:k,values:vals})}});
    if(bad)return null;
    const v=rs.map(r=>r.volume).filter(v=>v!=null),hp=rs.map(r=>r.hpct).filter(v=>v!=null);
    const y={vol:v.length?mean(v):NaN,cv:v.length>1?sd(v)/mean(v)*100:NaN,def:rs.filter(r=>classify(r,st.specs,st).length).length/rs.length*100,hp:hp.length?mean(hp):NaN};return{b,fv,y}})
    .filter(x=>x&&facs.every(k=>x.fv[k]!=null));
  const ok=B.filter(x=>isFinite(x.y[resp]));if(ok.length<4)return null;
  // N15：只有單一水準的因子無效應可估（effect 恆 0、p 為 NaN），不得進主效應表冒充「不顯著」；
  // 揭露於 singleLevel，組合排序仍保留其固定設定值。全因子單水準時標 noVariation，不給建議窗口
  const levels=facs.map(k=>({k,lv:[...new Set(ok.map(x=>x.fv[k]))].sort((a,b)=>a-b)}));
  const singleLevel=levels.filter(x=>x.lv.length<2).map(x=>({k:x.k,value:x.lv[0]}));
  const eff=levels.filter(x=>x.lv.length>=2).map(({k,lv})=>{const grp=lv.map(l=>ok.filter(x=>x.fv[k]===l).map(x=>x.y[resp]));const a=anova1(grp);
    return{k,lv,means:grp.map(mean),se:grp.map(g=>g.length>1?sd(g)/Math.sqrt(g.length):null),n:grp.map(g=>g.length),F:a.F,p:a.p,effect:mean(grp[grp.length-1])-mean(grp[0])}}).sort((a,b)=>Math.abs(b.effect)-Math.abs(a.effect));
  const cmb={};ok.forEach(x=>{const key=facs.map(k=>x.fv[k]).join("|");(cmb[key]=cmb[key]||{fv:x.fv,ys:[]}).ys.push(x.y)});
  const combos=eff.length?Object.values(cmb).map(c=>{const g=k=>mean(c.ys.map(y=>y[k]));const vol=g("vol"),cv=g("cv"),def=g("def");
    return{fv:c.fv,n:c.ys.length,vol,cv,def,hp:g("hp"),resp:mean(c.ys.map(y=>y[resp])),score:Math.abs(vol-tv)/10+(isFinite(cv)?cv/5:0)+def}}).sort((a,b)=>a.score-b.score):[];
  return{facs,eff,combos,n:ok.length,inconsistent,singleLevel,noVariation:!eff.length,interaction:calcDoeInteraction(ok,resp,facs)}}

export { FACT, RESP, doeAnalyze };
