/* core/issues-scan.mjs：極端焊墊掃描、檢定界限與擦拭／刮刀週期的模擬校正 */
import { specFor, wipeScan, tP } from "./advanced.mjs";
import { sd, pearson, padPosOf } from "./stats-base.mjs";
import { hasTwoSpec, hasLsl, hasUsl } from "../domain/scope.mjs";
import { specOfGroup } from "../domain/state.mjs";
import { isoStat, detrend, winsor } from "./issues-stats.mjs";
import { inv4 } from "./nonnormal.mjs";

/* 掃描單一量測項目：回傳各群組統計（n≥10）與候選（超規，或 |z|≥5 且偏離 ≥ max(0.10×規格寬, 3×解析度)） */
function isoScan(R,st,k,gIdx){const byG=new Map();if(gIdx){for(const g of Object.keys(gIdx)){const a=gIdx[g].filter(r=>r[k]!=null&&isFinite(r[k]));if(a.length)byG.set(g,a)}}else{for(const r of R){if(r[k]==null||!isFinite(r[k]))continue;let a=byG.get(r.group);if(!a)byG.set(r.group,a=[]);a.push(r)}}
  const pos=padPosOf(R).of,cells=[],cands=[];const hasStep=k==="height"&&st.step&&st.step.on;
  for(const[g,rs]of byG){if(rs.length<10)continue;const S=isoStat(rs.map(r=>r[k]));if(!(S.sg>0))continue;cells.push({g,k,n:rs.length,...S});
    const defSp=specOfGroup(st,g,k);const span=defSp&&hasTwoSpec(defSp)&&defSp.usl>defSp.lsl?defSp.usl-defSp.lsl:NaN;
    const eff=Math.max(isFinite(span)?.10*span:0,3*S.res),lsl=hasLsl(defSp)?defSp.lsl:-Infinity,usl=hasUsl(defSp)?defSp.usl:Infinity,invSg=1/S.sg;
    const grpCands=[];
    for(const r of rs){const sp=hasStep?specFor(r,k,st):defSp,x=r[k];
      const over=hasStep?!!(sp&&((hasLsl(sp)&&x<sp.lsl)||(hasUsl(sp)&&x>sp.usl))):(x<lsl||x>usl);
      const diff=x-S.m,z=diff*invSg;
      if(over||(Math.abs(z)>=5&&Math.abs(diff)>=eff))grpCands.push({r,g,k,x,z,over,sp,S})}
    if(!grpCands.length)continue;
    /* 跨板同焊墊自身基準複核（D-30）：常態波動或長期跨板偏離焊墊不得誤判為單板突發孤立焊墊 */
    const candPads=new Set(grpCands.map(c=>pos(c.r))),padVals=new Map(),padOosBoards=new Map();
    for(const r of rs){const p=pos(r);if(!candPads.has(p))continue;
      let a=padVals.get(p);if(!a)padVals.set(p,a=[]);a.push(r[k]);
      const sp=hasStep?specFor(r,k,st):defSp,x=r[k];
      const ov=hasStep?!!(sp&&((hasLsl(sp)&&x<sp.lsl)||(hasUsl(sp)&&x>sp.usl))):(x<lsl||x>usl);
      if(ov){let bs=padOosBoards.get(p);if(!bs)padOosBoards.set(p,bs=new Set());bs.add(r.board)}
    }
    const padStat=new Map();
    for(const[p,vs]of padVals){if(vs.length>=5)padStat.set(p,{n:vs.length,S:isoStat(vs),oosB:(padOosBoards.get(p)||new Set()).size})}
    for(const c of grpCands){const ps=padStat.get(pos(c.r));
      if(ps){const zSelf=ps.S.sg>0?(c.x-ps.S.m)/ps.S.sg:(c.x===ps.S.m?0:Infinity*Math.sign(c.x-ps.S.m));c.zSelf=zSelf;
        if(!c.over){if(Math.abs(zSelf)<3)continue}
        else if(Math.abs(zSelf)<2.5||(ps.oosB>=2&&Math.abs(c.z)<5&&Math.abs(zSelf)<4))continue}
      cands.push(c)}}
  return{cells,cands}}
function poissonLogSumExp(logs){if(!logs.length)return-Infinity;let m=-Infinity;for(const t of logs)if(t>m)m=t;if(!isFinite(m))return m;let s=0;for(const t of logs)if(isFinite(t))s+=Math.exp(t-m);return m+Math.log(s)}
function poissonSf(k,l){if(k<=0)return 1;if(!(l>0))return 0;if(k===1)return-Math.expm1(-l);const logs=[];let logTerm=-l;for(let i=0;i<k;i++){logs.push(logTerm);logTerm+=Math.log(l)-Math.log(i+1)}const logCdf=poissonLogSumExp(logs);if(logCdf>-1e-12)return Math.max(0,-Math.expm1(logCdf));return Math.max(0,Math.min(1,1-Math.exp(logCdf)))}
/* tools/gen-stable-table.json 的內嵌副本（tests 核對兩者一致）：依板數查表，不在表中取較大板數，>200 取 200 */
const GEN_TABLE_NB=[10,15,20,25,30,40,50,75,100,150,200];
const GEN_TABLE={
  "10":{"nb":10,"iso_z5_rate":0.016,"nelson_rule_rates":{"1":0.105,"2":0,"3":0.065,"4":0,"5":0.071,"6":0.046,"7":0,"8":0.003},"nelson_rules_2_8_any_rate":0.146,"nelson_single_rule_rates":{"1":0.0226,"2":0,"3":0.0134,"4":0,"5":0.0154,"6":0.0096,"7":0,"8":0.0006},"nelson_single_2_8_any_rate":0.0326},
  "15":{"nb":15,"iso_z5_rate":0.026,"nelson_rule_rates":{"1":0.155,"2":0.01,"3":0.119,"4":0.024,"5":0.117,"6":0.133,"7":0,"8":0.007},"nelson_rules_2_8_any_rate":0.302,"nelson_single_rule_rates":{"1":0.0342,"2":0.002,"3":0.0256,"4":0.0054,"5":0.0264,"6":0.0288,"7":0,"8":0.0014},"nelson_single_2_8_any_rate":0.0736},
  "20":{"nb":20,"iso_z5_rate":0.022,"nelson_rule_rates":{"1":0.197,"2":0.032,"3":0.166,"4":0.067,"5":0.141,"6":0.195,"7":0,"8":0.006},"nelson_rules_2_8_any_rate":0.443,"nelson_single_rule_rates":{"1":0.0438,"2":0.0064,"3":0.0364,"4":0.0144,"5":0.0312,"6":0.0448,"7":0,"8":0.0014},"nelson_single_2_8_any_rate":0.1154},
  "25":{"nb":25,"iso_z5_rate":0.029,"nelson_rule_rates":{"1":0.26,"2":0.064,"3":0.22,"4":0.104,"5":0.174,"6":0.258,"7":0,"8":0.01},"nelson_rules_2_8_any_rate":0.563,"nelson_single_rule_rates":{"1":0.0592,"2":0.0128,"3":0.0486,"4":0.0222,"5":0.0392,"6":0.0586,"7":0,"8":0.0022},"nelson_single_2_8_any_rate":0.1572},
  "30":{"nb":30,"iso_z5_rate":0.033,"nelson_rule_rates":{"1":0.316,"2":0.087,"3":0.264,"4":0.146,"5":0.204,"6":0.319,"7":0,"8":0.012},"nelson_rules_2_8_any_rate":0.644,"nelson_single_rule_rates":{"1":0.0768,"2":0.0184,"3":0.0594,"4":0.0318,"5":0.0466,"6":0.0768,"7":0,"8":0.0024},"nelson_single_2_8_any_rate":0.1992},
  "40":{"nb":40,"iso_z5_rate":0.038,"nelson_rule_rates":{"1":0.385,"2":0.163,"3":0.332,"4":0.22,"5":0.259,"6":0.421,"7":0,"8":0.011},"nelson_rules_2_8_any_rate":0.783,"nelson_single_rule_rates":{"1":0.0968,"2":0.0354,"3":0.0786,"4":0.0502,"5":0.0626,"6":0.1062,"7":0,"8":0.0022},"nelson_single_2_8_any_rate":0.279},
  "50":{"nb":50,"iso_z5_rate":0.047,"nelson_rule_rates":{"1":0.452,"2":0.233,"3":0.403,"4":0.299,"5":0.344,"6":0.523,"7":0,"8":0.013},"nelson_rules_2_8_any_rate":0.879,"nelson_single_rule_rates":{"1":0.1186,"2":0.0518,"3":0.0986,"4":0.0692,"5":0.0838,"6":0.1388,"7":0,"8":0.0026},"nelson_single_2_8_any_rate":0.3528},
  "75":{"nb":75,"iso_z5_rate":0.054,"nelson_rule_rates":{"1":0.601,"2":0.378,"3":0.558,"4":0.432,"5":0.475,"6":0.681,"7":0,"8":0.025},"nelson_rules_2_8_any_rate":0.961,"nelson_single_rule_rates":{"1":0.1778,"2":0.0916,"3":0.1516,"4":0.1098,"5":0.1286,"6":0.2152,"7":0,"8":0.005},"nelson_single_2_8_any_rate":0.5046},
  "100":{"nb":100,"iso_z5_rate":0.068,"nelson_rule_rates":{"1":0.72,"2":0.518,"3":0.659,"4":0.535,"5":0.602,"6":0.79,"7":0,"8":0.027},"nelson_rules_2_8_any_rate":0.986,"nelson_single_rule_rates":{"1":0.2344,"2":0.138,"3":0.2014,"4":0.1468,"5":0.1772,"6":0.2766,"7":0,"8":0.0054},"nelson_single_2_8_any_rate":0.621},
  "150":{"nb":150,"iso_z5_rate":0.093,"nelson_rule_rates":{"1":0.861,"2":0.682,"3":0.809,"4":0.678,"5":0.754,"6":0.907,"7":0,"8":0.045},"nelson_rules_2_8_any_rate":0.998,"nelson_single_rule_rates":{"1":0.332,"2":0.2114,"3":0.2892,"4":0.2136,"5":0.2532,"6":0.3838,"7":0,"8":0.0092},"nelson_single_2_8_any_rate":0.7638},
  "200":{"nb":200,"iso_z5_rate":0.113,"nelson_rule_rates":{"1":0.931,"2":0.799,"3":0.898,"4":0.791,"5":0.843,"6":0.951,"7":0,"8":0.059},"nelson_rules_2_8_any_rate":0.999,"nelson_single_rule_rates":{"1":0.4186,"2":0.2858,"3":0.3674,"4":0.2776,"5":0.3218,"6":0.4718,"7":0,"8":0.0118},"nelson_single_2_8_any_rate":0.8608}
};
function genRow(nb){if(!GEN_TABLE)return null;let pick=GEN_TABLE_NB.find(x=>x>=nb);const over=pick==null;if(over)pick=200;const row=GEN_TABLE[pick];return row?{...row,nbUsed:pick,over}:null}
/* ---- D-64 校準 p 值（固定 seed；統計量與尺度無關，虛無分布只依 n 與設定，故可快取） ---- */
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function normGen(u){let sp=null;return function(){if(sp!==null){const s=sp;sp=null;return s}let a;do{a=u()}while(a===0);const b=u(),r=Math.sqrt(-2*Math.log(a));sp=r*Math.sin(2*Math.PI*b);return r*Math.cos(2*Math.PI*b)}}
const CAL_B=2000,CAL_SEED=20261017,CAL_CACHE=new Map();
/* 擦拭週期統計量：縮尾 → detrend(·,N) → 對 N 個起點取最大 |r|（不再乘 N） */
function wipeStat(bm,N){const w=wipeScan(detrend(winsor(bm),N),N);return w?Math.abs(w.r):NaN}
/* 校準用的同一統計量（與 wipeStat 逐位元相同）：重用緩衝區、只算 max |r|，不配置陣列也不算 p 值；虛無分布 B 次模擬用 */
/* 中位數＝quant(排序後,.5)，以選擇法取第 lo／hi 個順位值（同樣的元素值與算式，結果與排序相同；只用於不含 NaN 的緩衝區，a 會被重排） */
function selMed(a){const n=a.length,i=(n-1)*.5,lo=Math.floor(i),hi=Math.ceil(i);let l=0,r=n-1;
  while(l<r){const p=a[(l+r)>>1];let u=l,v=r;while(u<=v){while(a[u]<p)u++;while(a[v]>p)v--;if(u<=v){const t=a[u];a[u]=a[v];a[v]=t;u++;v--}}if(lo<=v)r=v;else if(lo>=u)l=u;else break}
  const x=a[lo];if(hi===lo)return x;let y=Infinity;for(let k=lo+1;k<n;k++)if(a[k]<y)y=a[k];return x+(y-x)*(i-lo)}
function wipeStatBuf(x,N,B){const n=x.length,{s,ad,w,d,pos}=B;
  s.set(x);const m=selMed(s);if(!isFinite(m))return NaN;
  for(let i=0;i<n;i++)ad[i]=Math.abs(x[i]-m);let sg=selMed(ad)*1.4826;if(!(sg>1e-9))sg=sd(x)||1e-9;
  for(let i=0;i<n;i++)w[i]=Math.min(m+3*sg,Math.max(m-3*sg,x[i]));
  if(n<N+2)d.set(w);else{const h=Math.floor(N/2);for(let i=0;i<n;i++){const lo=Math.max(0,Math.min(i-h,n-N));let t=0;for(let j=lo;j<lo+N;j++)t+=w[j];d[i]=w[i]-t/N}}
  if(n<4)return NaN;let best=-1;
  for(let ph=0;ph<N;ph++){for(let i=0;i<n;i++)pos[i]=((i-ph)%N+N)%N;const r=pearson(pos,d);if(!isFinite(r))continue;const a=Math.abs(r);if(a>best)best=a}
  return best<0?NaN:best}
function wipeCalP(bm,N){const n=bm.length,key="w|"+n+"|"+N;let nul=CAL_CACHE.get(key);
  if(!nul){const g=normGen(mulberry(CAL_SEED+n*131+N)),B={s:new Float64Array(n),ad:new Float64Array(n),w:new Float64Array(n),d:new Float64Array(n),pos:new Float64Array(n)},x=new Array(n);nul=[];
    for(let b=0;b<CAL_B;b++){for(let i=0;i<n;i++)x[i]=g();const s=wipeStatBuf(x,N,B);if(isFinite(s))nul.push(s)}CAL_CACHE.set(key,nul)}
  const s=wipeStat(bm,N);if(!isFinite(s))return NaN;let c=0;for(const v of nul)if(v>=s)c++;return(1+c)/(nul.length+1)}
/* 刮刀奇偶：迴歸法（OLS：截距、板序線性與二次、奇偶指標；奇偶係數 t，殘差自由度 n−4，雙尾 p） */
function strokeCalP(bm,cls){const n=bm.length;if(n<8)return{p:NaN};
  const tt=bm.map((_,i)=>(i-(n-1)/2)/n),X=bm.map((_,i)=>[1,tt[i],tt[i]*tt[i],cls[i]===1?1:0]);
  const XtX=Array.from({length:4},()=>new Array(4).fill(0)),Xty=new Array(4).fill(0);
  X.forEach((row,i)=>{for(let a=0;a<4;a++){Xty[a]+=row[a]*bm[i];for(let b=0;b<4;b++)XtX[a][b]+=row[a]*row[b]}});
  const inv=inv4(XtX);if(!inv)return{p:NaN};const beta=inv.map(r=>r.reduce((s,v,j)=>s+v*Xty[j],0));
  let rss=0;X.forEach((row,i)=>{const e=bm[i]-row.reduce((s,v,j)=>s+v*beta[j],0);rss+=e*e});
  const df=n-4,s2=rss/df,se=Math.sqrt(s2*inv[3][3]);if(!(se>0))return{p:NaN};const t=beta[3]/se;
  return{p:tP(Math.abs(t),df),t,coef:beta[3],df}}
export { isoScan, poissonSf, genRow, CAL_B, wipeCalP, strokeCalP, CAL_CACHE, CAL_SEED, GEN_TABLE, GEN_TABLE_NB, mulberry, normGen, poissonLogSumExp, selMed, wipeStat, wipeStatBuf };
