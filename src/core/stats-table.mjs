/* core/stats-table.mjs：良率矩陣與統計資料表（統計異常點、匯出 CSV 共用） */
import { specFor } from "./advanced.mjs";
import { anStore, clsSig, clsOf, f } from "./analyze.mjs";
import { quant, sd } from "./stats-base.mjs";
import { toCSV, specSrcText } from "../domain/export.mjs";
import { compKeyParse, scopeNote, scopeSpecGroup, hasLsl, hasUsl } from "../domain/scope.mjs";
import { isAllGrp } from "../domain/state.mjs";
import { med } from "./issues-stats.mjs";

/* ---- M-10 板號 × 元件群組 不良品矩陣 ---- */
function passFailMatrix(st){
  const R=(st&&st.rows)||[];if(!R.length)return{boards:[],groups:[],matrix:[],groupTotals:{},totalN:0,totalD:0,overallRate:0};
  const s=anStore(R),sig=clsSig(st);if(s.pfm&&s.pfm.sig===sig)return s.pfm.res;   /* 同一份資料與規格沿用上次結果（唯讀） */
  const res=passFailMatrix0(st,R,clsOf(st));s.pfm={sig,res};return res}
function passFailMatrix0(st,R,cls){
  const boards=[...new Set(R.map(r=>r.board))],groups=[...new Set(R.map(r=>r.group))];
  const byBG=new Map();
  for(const r of R){
    const key=r.board+"\u0001"+r.group;let cell=byBG.get(key);
    if(!cell)byBG.set(key,cell={n:0,d:0});
    cell.n++;if(cls(r).length>0)cell.d++;
  }
  const matrix=[],groupTotals={};
  for(const g of groups)groupTotals[g]={n:0,d:0,p:0,rate:0};
  let totalN=0,totalD=0;
  for(const b of boards){
    let bTotN=0,bTotD=0;const bGroups={};
    for(const g of groups){
      const cell=byBG.get(b+"\u0001"+g)||{n:0,d:0};
      const n=cell.n,d=cell.d,p=n-d,rate=n>0?d/n:0;
      bGroups[g]={n,d,p,rate};bTotN+=n;bTotD+=d;
      groupTotals[g].n+=n;groupTotals[g].d+=d;
    }
    const bTotP=bTotN-bTotD,bRate=bTotN>0?bTotD/bTotN:0;
    matrix.push({board:b,total:bTotN,defects:bTotD,passes:bTotP,rate:bRate,groups:bGroups});
    totalN+=bTotN;totalD+=bTotD;
  }
  for(const g of groups){const gt=groupTotals[g];gt.p=gt.n-gt.d;gt.rate=gt.n>0?gt.d/gt.n:0}
  return{boards,groups,matrix,groupTotals,totalN,totalD,overallRate:totalN>0?totalD/totalN:0};
}
/* ---- M-12 統計異常點集中清單 ---- */
function buildStatsData(st){
  const R=(st&&st.rows)||[];if(!R.length)return[];
  /* 逐列部分只受資料與規格影響：同一份資料與規格沿用；Nelson 部分依目前分析結果另加 */
  const s=anStore(R),sig=clsSig(st);if(!(s.stats&&s.stats.sig===sig))s.stats={sig,out:statsRows(st,R)};
  /* 依分析範圍篩選（群組＋元件位號）；統計量本身仍以所屬群組為母體，不因範圍改變 */
  const scC=st.comp?compKeyParse(st.comp):null,scAll=isAllGrp(st.group);
  const out=scAll&&!scC?s.stats.out.slice():s.stats.out.filter(d=>(scAll||d.group===st.group)&&(!scC||(String(d.refdes)===String(scC.comp)&&String(d.figure??"")===String(scC.figure))));
  if(st&&st.A&&st.A.nelX&&st.A.nelX.rules){
    const nelRuleText={
      1:"超限 (Nelson 規則 1: 1 點超出 3σ 管制界限)",
      2:"偏移 (Nelson 規則 2: 連續 9 點在中心線同側)",
      3:"漂移 (Nelson 規則 3: 連續 6 點遞增或遞減)",
      4:"震盪 (Nelson 規則 4: 連續 14 點上下交錯)",
      5:"傾向 (Nelson 規則 5: 3 點中 2 點超出 2σ 同側)",
      6:"傾向 (Nelson 規則 6: 5 點中 4 點超出 1σ 同側)",
      8:"雙側偏離 (Nelson 規則 8: 連續 8 點皆在 1σ 外（兩側）)"
    };
    const bRef=scC?scC.comp:"全部",bFig=scC?scC.figure:"",bGrp=!scAll?st.group:(scC?(scopeSpecGroup(st)||"全部"):"全部");
    for(const rule of st.A.nelX.rules){
      if(rule.na||!rule.idx||!rule.idx.length||!nelRuleText[rule.id])continue;
      for(const i of rule.idx){
        const b=st.A.boards[i],rowObj={board:b,refdes:bRef,pad:"全部",group:bGrp,metric:st.A.m,value:st.A.byBoard[i]?st.A.byBoard[i].mean:NaN,mean:st.A.xs.cl,sd:st.A.xs.pts[i]?st.A.xs.pts[i].sd:NaN,z:st.A.xs.pts[i]?st.A.xs.pts[i].z:NaN,rule:nelRuleText[rule.id]};
        if(scC)rowObj.figure=bFig;
        out.push(rowObj);
      }
    }
    if(st.A.stable===null)out.push({board:"—",refdes:"—",pad:"—",group:"—",metric:st.A.m,value:NaN,mean:NaN,sd:NaN,z:NaN,rule:`管制狀態無法判定：${st.A.xs&&st.A.xs.reason||"X̄ 圖界限不可用"}`});
  }
  return out;
}
function statsRows(st,R){const out=[];
  const METS=["volume","height","area","offx","offy"].filter(k=>R.some(r=>r[k]!=null&&isFinite(r[k])));
  const groups=[...new Set(R.map(r=>r.group))];
  const gIdx=new Map(groups.map(g=>[g,[]]));for(const r of R)gIdx.get(r.group).push(r);   // 群組索引：不再逐群組重掃全部資料（列順序相同）
  const grpStats={};
  for(const g of groups){
    grpStats[g]={};const gRows=gIdx.get(g);
    for(const k of METS){
      const vals=gRows.map(r=>r[k]).filter(v=>v!=null&&isFinite(v));
      if(vals.length>=5){const m=med(vals),ad=new Float64Array(vals.length);
        for(let i=0;i<vals.length;i++)ad[i]=Math.abs(vals[i]-m);
        ad.sort();const mad=quant(ad,0.5),sg=(mad>0?1.4826*mad:sd(vals))||1e-6;
        grpStats[g][k]={m,sg};
      }
    }
  }
  for(const r of R){
    const gRow=grpStats[r.group];
    for(const k of METS){
      const x=r[k];if(x==null||!isFinite(x))continue;
      const sp=specFor(r,k,st),gs=gRow&&gRow[k];
      const m=gs?gs.m:NaN,sg=gs?gs.sg:NaN,z=isFinite(sg)&&sg>0?(x-m)/sg:NaN;
      // N14：超規（規格界限）與偏離群組中心（robust z）分開標示，皆非管制界限，不得稱 OOC；
      // 管制判異只來自上方 Nelson 規則列。規格內但 |z|≥4 先標「離群值」
      const outSpec=Boolean(sp&&((hasLsl(sp)&&x<sp.lsl)||(hasUsl(sp)&&x>sp.usl)));
      const zFar=isFinite(z)&&Math.abs(z)>3;
      if(!outSpec&&isFinite(z)&&Math.abs(z)>=4){
        out.push({board:r.board,refdes:r.comp||r.refdes||"—",figure:r.figure,pad:r.pad,group:r.group,metric:k,value:x,mean:m,sd:sg,z,rule:"離群值 (|z|≥4)"});
      }else if(outSpec||zFar){
        const rule=outSpec&&zFar?"超出規格且偏離群組中位數 |z|>3":outSpec?"超出規格":"偏離群組中位數 |z|>3";
        out.push({board:r.board,refdes:r.comp||r.refdes||"—",figure:r.figure,pad:r.pad,group:r.group,metric:k,value:x,mean:m,sd:sg,z,rule});
      }
    }
  }
  return out}
function withScopeCsv(st,csv){const n=scopeNote(st);return n?toCSV([["分析範圍",n]])+"\n"+csv:csv}
function statsDataCsv(st){
  const data=buildStatsData(st);
  const head=["Board","RefDes","Pad","Group","Metric","Value","Mean","SD","Z_Score","Rule","Spec_Source"],src=specSrcText();
  const rows=data.map(d=>[d.board,d.refdes,d.pad,d.group,d.metric,f(d.value,2),f(d.mean,2),f(d.sd,2),f(d.z,2),d.rule,src]);
  return withScopeCsv(st,toCSV([head,...rows]));
}
export { buildStatsData, passFailMatrix, passFailMatrix0, statsDataCsv, statsRows, withScopeCsv };
