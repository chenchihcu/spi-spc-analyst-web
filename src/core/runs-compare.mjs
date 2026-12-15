/* core/runs-compare.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { areaRatio, geomAssumed, ibeta, welch } from "./advanced.mjs";
import { hpctOf } from "./analyze.mjs";
import { mean, padReps, sd } from "./stats-base.mjs";
import { calcCpkVal, classify, specTgtFallback } from "../domain/scope.mjs";
import { padThk, specOfGroup } from "../domain/state.mjs";
/* ============ 共用小工具 ============ */
function anova1(groups){const all=groups.flat(),gm=mean(all),N=all.length,k=groups.length;
  const ssb=groups.reduce((s,g)=>s+g.length*(mean(g)-gm)**2,0),ssw=groups.reduce((s,g)=>{const m=mean(g);return s+g.reduce((t,v)=>t+(v-m)**2,0)},0);
  const d1=k-1,d2=N-k,F=d1>0&&d2>0&&ssw>0?(ssb/d1)/(ssw/d2):NaN;return{F,p:isFinite(F)?ibeta(d2/2,d1/2,d2/(d2+d1*F)):NaN,d1,d2}}
function wilson(k,n,z=1.96){if(!n)return[NaN,NaN];const p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[Math.max(0,c-h),Math.min(1,c+h)]}
/* 刮刀方向：有方向欄位就用欄位，否則依板序奇偶 */
function strokeOf(st){const first=new Map();for(const r of st.rows){if(!first.has(r.board))first.set(r.board,null);if(r.stroke!=null&&first.get(r.board)==null)first.set(r.board,r.stroke)}const boards=[...first.keys()],dir=boards.map(b=>first.get(b));
  const vals=[...new Set(dir.filter(x=>x!=null))];
  if(vals.length===2&&dir.every(x=>x!=null))return{fromField:true,label:vals.map(v=>"方向 "+v),cls:dir.map(x=>vals.indexOf(x))};
  // 有方向欄位但不完整（只有一種方向、超過兩種或部分板缺值）：不可再用奇偶推定，否則與實際資料矛盾
  if(vals.length)return{fromField:true,insufficient:true,label:vals.map(v=>"方向 "+v),cls:dir.map(()=>-1),why:vals.length===1?`所有板都是同一方向（${vals[0]}）`:vals.length>2?`方向超過兩種（${vals.join("、")}）`:"部分板缺少方向"};
  return{fromField:false,label:["奇數板（推定前刮）","偶數板（推定後刮）"],cls:boards.map((_,i)=>i%2)}}

/* ============ 試產回合比較 ============ */
function runGroupStats(st,m){const R=st.rows;for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],groups=[...new Set(R.map(r=>r.group))],out={};
  for(const g of ["整體",...groups]){const rs=g==="整體"?R:R.filter(r=>r.group===g);if(!rs.length)continue;
    const v=rs.map(r=>r[m]).filter(v=>v!=null),te=rs.map(r=>r.volume).filter(v=>v!=null),sp=specOfGroup(st,g==="整體"?null:g,m);
    const bv=new Map();for(const r of rs)if(r.volume!=null){let l=bv.get(r.board);if(!l)bv.set(r.board,l=[]);l.push(r.volume)}
    const bm=boards.map(b=>{const x=bv.get(b);return x&&x.length?mean(x):NaN}).filter(isFinite);
    const mu=v.length?mean(v):NaN,s=v.length>1?sd(v):NaN,ppk=sp&&s>0?calcCpkVal(mu,s,sp):NaN;
    const one=padReps(rs).filter(r=>!geomAssumed(r,st)),bd=new Map();for(const r of rs){let x=bd.get(r.board);if(!x)bd.set(r.board,x={n:0,d:0});x.n++;if(classify(r,st.specs,st).length)x.d++}
    const br=[...bd.values()].map(x=>x.d/x.n);
    out[g]={br,g,n:rs.length,nb:new Set(rs.map(r=>r.board)).size,mu,ppk,te:te.length?mean(te):NaN,cv:te.length>1?sd(te)/mean(te)*100:NaN,bm,d:rs.filter(r=>classify(r,st.specs,st).length).length,
      ar:g==="整體"||!one.length?NaN:Math.min(...one.map(r=>areaRatio(r,st))),thk:g==="整體"||!one.length?NaN:Math.max(...one.map(r=>padThk(r,st)))};out[g].rate=out[g].d/out[g].n}
  // 整體 Ppk 在任何規格模式下都取最差群組（與機台模式、能力頁相同），標籤旁寫出群組名稱 (D-46)
  if(out["整體"]&&groups.length>1){const gs=groups.map(g=>out[g]).filter(x=>x&&isFinite(x.ppk));if(gs.length){const w=gs.reduce((a,b)=>b.ppk<a.ppk?b:a);Object.assign(out["整體"],{ppk:w.ppk,nb:w.nb,ppkGroup:w.g})}}
  return out}
function compareRuns(sa,sb,m){const A=runGroupStats(sa,m),B=runGroupStats(sb,m),tgt=specTgtFallback(sa.specs.volume,100);
  return Object.keys(A).filter(k=>B[k]).map(k=>{const a=A[k],b=B[k],t=welch(b.bm,a.bm);
    // 實驗單位是「板」不是焊墊：不良率以每板不良率做 Welch 檢定；Ppk 標準誤以板數計（同板焊墊不獨立）
    const tD=a.br.length>1&&b.br.length>1?welch(b.br,a.br):null,pD=tD&&isFinite(tD.p)?tD.p:1;
    const seC=x=>x.nb>1?Math.sqrt(1/(9*x.nb)+x.ppk*x.ppk/(2*(x.nb-1))):NaN,dC=b.ppk-a.ppk,sigC=isFinite(dC)&&Math.abs(dC)>2*Math.sqrt(seC(a)**2+seC(b)**2);
    const sigTE=!!(t&&t.p<.05),teBetter=Math.abs(b.te-tgt)<Math.abs(a.te-tgt);let better=[],worse=[];
    if(sigTE)(teBetter?better:worse).push("轉移效率");
    if(pD<.05&&a.d+b.d>=5)(b.rate<a.rate?better:worse).push("不良率");
    if(sigC)(dC>0?better:worse).push("Ppk");
    const verdict=better.length&&!worse.length?"改善":worse.length&&!better.length?"惡化":better.length?"有好有壞":"無顯著差異";
    return{g:k,a,b,tTE:t,pD,dC,sigC,sigTE,better,worse,verdict}})}

export { anova1, compareRuns, runGroupStats, strokeOf, wilson };
