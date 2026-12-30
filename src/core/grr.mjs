/* core/grr.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { FIELDS, normH, safeId } from "../../lib/import-schema.mjs";
import { FLAT_REL } from "../../lib/special-fns.mjs";
import { ibeta } from "./advanced.mjs";
import { gauss, mean, rng } from "./stats-base.mjs";
import { csvTable } from "../domain/import.mjs";
/* ============ 簡易 GR&R（交叉 ANOVA 法） ============ */
function parseGRR(text){const tab=csvTable(text),n=tab.head.map(normH),fi=al=>n.findIndex(h=>al.includes(h));
  const ib=fi(["board","板號","板","pcb"]),ip=fi(["part","pad","padid","焊墊","零件","sample"]),io=fi(["operator","op","appraiser","操作員","人員","reload"]),it=fi(["trial","repeat","rep","次數","重複","measurement"]);
  if(ip<0||it<0)throw new Error("GR&R 檔需包含：焊墊（或零件）、重複次數欄位，以及至少一個量測值欄位");
  const mets=["volume","height","area"].map(k=>[k,n.findIndex(h=>FIELDS.find(x=>x[0]===k)[2].includes(h))]).filter(x=>x[1]>=0);if(!mets.length)throw new Error("找不到體積、高度或面積欄位");
  // 數值：逗號小數（1,25、0,125）當小數點；讀不出的非空值計入 skipped，不再靜默丟掉（健檢 Low：以前 +c[i] 讓逗號小數變 NaN）
  let skipped=0;const num=s=>{let t=String(s??"").trim();if(t==="")return null;if(/^-?\d+,\d+$/.test(t))t=t.replace(",",".");const v=+t;if(isFinite(v))return v;skipped++;return null};
  const rows=tab.data.map(c=>{const o={part:safeId((ib>=0?c[ib]+"|":"")+c[ip]),op:io>=0?safeId(c[io]):"A",trial:safeId(c[it])};mets.forEach(([k,i])=>{o[k]=num(c[i])});return o});
  return{rows,metrics:mets.map(x=>x[0]),skipped}}
function sampleGRR(st){const r=rng(9090),R=st.rows,b0=R[0].board,ps=[...new Set(R.filter(x=>x.board===b0).map(x=>x.group))].flatMap(g=>R.filter(x=>x.board===b0&&x.group===g).slice(0,3)).slice(0,10);
  const ops=["A","B","C"],bias={A:0,B:.6,C:-.4},out=["Board,Pad,Operator,Trial,Volume,Height,Area"];
  ps.forEach(p=>ops.forEach(o=>{for(let t=1;t<=3;t++){out.push([b0,p.pad,o,t,(p.volume+bias[o]+gauss(r)*1.1).toFixed(2),(p.height+bias[o]*.5+gauss(r)*.9).toFixed(2),(p.area+bias[o]*.6+gauss(r)*1).toFixed(2)].join(","))}}));return out.join("\n")}
function grrAnalyze(rows,m,tol,opts={}){const R=rows.filter(r=>r[m]!=null),parts=[...new Set(R.map(r=>r.part))],ops=[...new Set(R.map(r=>r.op))];
  const cell={};R.forEach(r=>(cell[r.part+"§"+r.op]=cell[r.part+"§"+r.op]||[]).push(r[m]));
  const n=Math.min(...parts.flatMap(p=>ops.map(o=>(cell[p+"§"+o]||[]).length)));const a=parts.length,b=ops.length;
  if(a<2||n<2)return{err:"需要至少 2 個焊墊，且每個焊墊（每位操作員）至少重複量測 2 次；多出的重複會截斷以平衡資料"};
  let truncated=0,truncCells=[];
  parts.forEach(p=>ops.forEach(o=>{const l=(cell[p+"§"+o]||[]).length;if(l>n){truncated+=l-n;truncCells.push({part:p,op:o,dropped:l-n})}}));
  const y=parts.map(p=>ops.map(o=>cell[p+"§"+o].slice(0,n))),gm=mean(y.flat(2));
  const pm=y.map(row=>mean(row.flat())),om=ops.map((_,j)=>mean(y.map(row=>row[j]).flat())),cm=y.map(row=>row.map(c=>mean(c)));
  // 平方和小到只剩浮點捨入（標準差不到量測值的 1e-10 倍）就當成 0：小數的重複量測完全相同時 SSE 是 1e-28 而不是 0，退化判定會漏掉
  const all=y.flat(2),floor=all.length*(FLAT_REL*all.reduce((s,v)=>Math.max(s,Math.abs(v)),0))**2,ss=v=>v<=floor?0:v;
  const SSP=ss(b*n*pm.reduce((s,v)=>s+(v-gm)**2,0)),SSO=ss(a*n*om.reduce((s,v)=>s+(v-gm)**2,0));
  let SSPO=0,SSE=0;y.forEach((row,i)=>row.forEach((c,j)=>{SSPO+=n*(cm[i][j]-pm[i]-om[j]+gm)**2;c.forEach(v=>SSE+=(v-cm[i][j])**2)}));
  SSPO=ss(SSPO);SSE=ss(SSE);
  let vRep,vOp=0,vInt=0,vPart,pInt=NaN,pooled=false,model="含交互作用模型";
  const alphaPool=opts.alphaPool!=null?opts.alphaPool:0.25;
  if(b>=2){
    const MSP=SSP/(a-1),MSO=SSO/(b-1),MSPO=SSPO/((a-1)*(b-1)),MSE=SSE/(a*b*(n-1));
    const Fi=MSPO/MSE,d1=(a-1)*(b-1),d2=a*b*(n-1);
    pInt=ibeta(d2/2,d1/2,d2/(d2+d1*Fi));
    if(opts.forceNoPool){
      vRep=MSE;vInt=Math.max(0,(MSPO-MSE)/n);vOp=Math.max(0,(MSO-MSPO)/(a*n));vPart=Math.max(0,(MSP-MSPO)/(b*n));
    }else if(pInt>alphaPool||opts.forcePool){
      pooled=true;
      model=pInt>alphaPool?`合併交互作用模型（p > ${alphaPool}）`:"合併交互作用模型";
      const SS_pool=SSPO+SSE,df_pool=d1+d2,MSE_pool=SS_pool/df_pool;
      vRep=MSE_pool;vInt=0;
      vOp=Math.max(0,(MSO-MSE_pool)/(a*n));
      vPart=Math.max(0,(MSP-MSE_pool)/(b*n));
    }else{
      vRep=MSE;vInt=Math.max(0,(MSPO-MSE)/n);vOp=Math.max(0,(MSO-MSPO)/(a*n));vPart=Math.max(0,(MSP-MSPO)/(b*n));
    }
  }else{
    const MSP=SSP/(a-1),MSE=SSE/(a*(n-1));
    vRep=MSE;vPart=Math.max(0,(MSP-MSE)/n);
    model="單因子模型（單一操作員）";
  }
  const vGRR=vRep+vOp+vInt,vTV=vGRR+vPart,s=Math.sqrt;
  // B23：vGRR=0（重複量測完全相同）ndc 不得 Infinity、vTV=0 pctTV 不得 NaN 假成功——退化狀態揭露，ndc 以焊墊數為上限概念夾值
  const degenerate=vGRR===0||vTV===0;
  const note=vTV===0?"全部量測值相同（總變異為零），GR&R 退化、無法判定量測系統":vGRR===0?"重複量測變異為零（GR&R 退化），ndc 為上限示意、請確認量測解析度與資料是否為真實重複量測":"";
  return{a,b,n,ev:s(vRep),av:s(vOp),inter:s(vInt),grr:s(vGRR),pv:s(vPart),tv:s(vTV),
    pctTV:vTV>0?100*s(vGRR/vTV):NaN,pctTol:tol>0?100*6*s(vGRR)/tol:NaN,
    ndc:vGRR>0?Math.floor(1.41*s(vPart/vGRR)):(vPart>0?a:0),degenerate,note,
    pInt,pooled,model,truncated,truncCells};
}
export { grrAnalyze, parseGRR, sampleGRR };
