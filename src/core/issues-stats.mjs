/* core/issues-stats.mjs：問題偵測用的統計工具——穩健估計、離群界限、MCD、模擬校正 */
import { welch } from "./advanced.mjs";
import { quant, sd, Phi, mean } from "./stats-base.mjs";

/* ============ 問題偵測引擎 ============
   逐面向掃描全部量測項目，輸出「事實 / 推論 / 佐證」結構化的問題清單 */
function med(a){if(!a||!a.length)return NaN;if(a instanceof Float64Array){const s=a.slice();s.sort();return s.length?quant(s,.5):NaN}let hasBad=false;for(let i=0;i<a.length;i++){const v=a[i];if(v==null||!isFinite(v)){hasBad=true;break}}const s=hasBad?Float64Array.from(a.filter(v=>v!=null&&isFinite(v))):Float64Array.from(a);s.sort();return s.length?quant(s,.5):NaN} /* 型別陣列排序：大量資料時比比較函式排序快數倍，結果相同 */
function robust(v){const m=med(v);if(!isFinite(m))return{m:NaN,s:NaN};const ad=new Float64Array(v.length);for(let i=0;i<v.length;i++)ad[i]=Math.abs(v[i]-m);ad.sort();let s=(ad.length?quant(ad,.5):NaN)*1.4826;if(!(s>1e-9)){const sv=sd(v);s=sv>1e-9?sv:NaN}return{m,s}}
/* 扣除長期趨勢：以長度為週期整數倍的移動平均估計趨勢（各類別權重相同），回傳殘差 */
function detrend(v,P){const n=v.length;if(n<P+2)return v.slice();const tr=v.map((_,i)=>{const lo=Math.max(0,Math.min(i-Math.floor(P/2),n-P));let s=0;for(let j=lo;j<lo+P;j++)s+=v[j];return s/P});return v.map((x,i)=>x-tr[i])}
function winsor(v){const{m,s}=robust(v);return v.map(x=>Math.min(m+3*s,Math.max(m-3*s,x)))}
/* ---- D-30 孤立極端焊墊（6.1）：穩健 z、解析度下限、候選條件 ---- */
/* n≤2000 與舊式相同：全部數值去重後取最小正間距。n>2000 不再用固定步長（i % step）抽樣，避免週期排列把 0.01 間距混疊成兩個極端值，孤立焊墊的穩健 z 被解析度下限壓掉。 */
function resolutionOf(v){const s=Float64Array.from(new Set(v));s.sort();let r=Infinity;for(let i=1;i<s.length;i++){const d=s[i]-s[i-1];if(d>1e-9&&d<r)r=d}return isFinite(r)?r:0}
function isoStat(v){const m=med(v),n=v.length,ad=new Float64Array(n);let sum=0;for(let i=0;i<n;i++){const d=Math.abs(v[i]-m);ad[i]=d;sum+=d}ad.sort();const mad=n?quant(ad,.5):NaN,res=resolutionOf(v);let sg=1.4826*mad;if(!(mad>0))sg=1.2533*(n?sum/n:0);return{m,mad,res,sg:Math.max(sg,res/Math.sqrt(12))}}
/* ---- M-18 焊墊級多變量離群偵測：FastMCD 2D ---- */
// 小樣本門檻（tools/gen-mcd-table.mjs 以 i.i.d. 雙變量常態校準，每點誤報 10⁻⁴）：χ²₀.₉₉₉₉(2)=18.42 只在 n 很大時成立，
// 焊墊群組常只有 30–100 個焊墊，固定 18.42 時每點誤報達名目的 25–50 倍（n=36 為 3.1×10⁻³）
const MCD_CHI2=18.42068;
const MCD_THR_N=[30,32,35,40,45,50,60,70,80,100,125,150,200,300,400,600];
const MCD_THR=[45.7,44.16,39.23,35.46,32.49,29.79,27.79,25.69,24.6,23.14,21.8,21.07,20.71,19.81,19.45,18.93];
function mcdThr(n){
  const N=MCD_THR_N,T=MCD_THR,k=N.length-1;
  if(!(n>N[0]))return T[0];
  // 超出表格：超出 χ² 的部分依 600/n 衰減（n→∞ 收斂到 18.42）
  if(n>=N[k])return MCD_CHI2+(T[k]-MCD_CHI2)*N[k]/n;
  // 格點之間對 log n 線性內插
  let i=1;while(N[i]<n)i++;
  return T[i-1]+(T[i]-T[i-1])*Math.log(n/N[i-1])/Math.log(N[i]/N[i-1]);
}
/* M-19 單板異常穩健 z 小樣本校準（tools/robustz-table.json 的內嵌副本，tests 核對兩者一致；產生器 tools/gen-robustz-table.mjs）
   z =（板平均 − 中位數）/（1.4826 × MAD），中位數與 MAD 由同一 cell 全部 n 片板計算。固定 |z| ≥ 3.5 依常態尾機率只在 n 很大時成立：
   板數少時 MAD 本身晃動、尾巴很厚（i.i.d. 模擬 20 板約名目 14 倍、10 板約 36 倍）。表列 i.i.d. 常態下 |z| 在各尾機率 α 的分位數 */
const ROBZ_A=[0.01,0.001,0.000465258158071,0.0001,0.00001,0.000001];
const ROBZ_N=[5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,70,75,80,90,100,125,150,200,300];
const ROBZ_Q=[[8.947,29.382,43.269,93.221,297.603,908.859],[5.722,13.295,17.367,29.552,64.998,143.856],[5.722,13.295,17.367,29.552,64.998,143.856],[4.634,9.11,11.238,16.914,31.153,56.224],[4.634,9.11,11.238,16.914,31.153,55.363],[4.094,7.321,8.738,12.334,20.121,32.55],[4.094,7.321,8.738,12.334,20.121,32.55],[3.777,6.355,7.431,10.061,15.415,23.571],[3.777,6.355,7.431,10.061,15.415,22.631],[3.571,5.758,6.634,8.666,12.737,18.324],[3.571,5.758,6.634,8.666,12.737,18.324],[3.424,5.344,6.09,7.809,11.003,15.458],[3.424,5.344,6.09,7.809,11.003,15.458],[3.314,5.05,5.704,7.18,9.851,13.309],[3.314,5.05,5.704,7.165,9.851,13.309],[3.23,4.838,5.429,6.746,9.033,11.793],[3.23,4.838,5.429,6.746,9.033,11.738],[3.162,4.661,5.207,6.388,8.465,10.982],[3.162,4.661,5.207,6.388,8.404,10.932],[3.109,4.521,5.031,6.123,8.071,10.292],[3.109,4.521,5.031,6.123,8.071,10.292],[3.062,4.413,4.892,5.906,7.632,9.579],[3.062,4.407,4.882,5.894,7.615,9.579],[3.024,4.317,4.767,5.734,7.369,9.167],[3.024,4.317,4.767,5.734,7.369,9.167],[2.992,4.237,4.664,5.562,7.034,8.654],[2.992,4.237,4.664,5.555,7.034,8.654],[2.963,4.171,4.586,5.445,6.851,8.455],[2.963,4.166,4.577,5.434,6.851,8.402],[2.938,4.113,4.511,5.333,6.646,8.151],[2.938,4.113,4.511,5.333,6.646,8.151],[2.917,4.059,4.443,5.237,6.542,7.875],[2.917,4.059,4.443,5.237,6.542,7.875],[2.897,4.011,4.384,5.158,6.383,7.742],[2.897,4.011,4.384,5.158,6.383,7.742],[2.88,3.974,4.336,5.074,6.257,7.55],[2.88,3.97,4.333,5.068,6.257,7.41],[2.865,3.939,4.295,5.016,6.175,7.317],[2.865,3.937,4.291,5.007,6.175,7.309],[2.851,3.905,4.253,4.956,6.052,7.198],[2.851,3.904,4.249,4.955,6.036,7.198],[2.837,3.873,4.213,4.903,6.003,7.179],[2.837,3.873,4.211,4.898,5.988,7.11],[2.827,3.849,4.184,4.86,5.909,7.036],[2.827,3.847,4.178,4.85,5.876,6.927],[2.816,3.824,4.152,4.813,5.826,6.927],[2.816,3.824,4.152,4.813,5.826,6.927],[2.806,3.801,4.122,4.766,5.751,6.855],[2.806,3.8,4.122,4.766,5.751,6.855],[2.798,3.779,4.095,4.736,5.684,6.713],[2.798,3.778,4.095,4.73,5.682,6.713],[2.79,3.764,4.075,4.699,5.627,6.641],[2.79,3.764,4.075,4.699,5.627,6.597],[2.782,3.745,4.051,4.667,5.596,6.574],[2.782,3.744,4.051,4.667,5.596,6.559],[2.773,3.727,4.031,4.636,5.565,6.539],[2.745,3.661,3.952,4.521,5.379,6.215],[2.736,3.64,3.927,4.488,5.326,6.118],[2.723,3.613,3.89,4.432,5.212,6.002],[2.706,3.575,3.847,4.371,5.147,5.924],[2.694,3.546,3.811,4.32,5.053,5.827],[2.67,3.495,3.748,4.23,4.919,5.634],[2.653,3.457,3.702,4.169,4.83,5.479],[2.634,3.415,3.65,4.1,4.722,5.284],[2.615,3.373,3.599,4.028,4.627,5.186]];
const ROBZ_A1=2*(1-Phi(3.5));
/* n 片板時 |z| 的 1−ROBZ_A[j] 分位數：5–60 板逐一校準（奇偶板數尾巴不同，不可在格點間內插），之後的格點間對 log n 線性內插（非格點以 holdout 抽查），表已做成隨 n 單調不增，超出表格取最後一格（偏保守） */
function robZq(n,j){const N=ROBZ_N,k=N.length-1;if(!(n>N[0]))return ROBZ_Q[0][j];if(n>=N[k])return ROBZ_Q[k][j];
  let i=1;while(N[i]<n)i++;return ROBZ_Q[i-1][j]+(ROBZ_Q[i][j]-ROBZ_Q[i-1][j])*Math.log(n/N[i-1])/Math.log(N[i]/N[i-1])}
/* 單板異常門檻：每次檢定誤報 2(1−Φ(3.5))；大效果門檻每次 1e-6，且不低於原本的漸近值（floor） */
const robZThr=n=>Math.max(3.5,robZq(n,2)),robZBig=(n,floor=5.5)=>Math.max(floor,robZq(n,5));
/* 校準後的單次檢定尾機率（i.i.d. 穩定製程下 |z| 至少這麼大的機率）：α 格點之間對 log α 線性內插；超出最小 α 回傳 0（顯示「< 1e-6」） */
function robZp(n,z){const a=Math.abs(z);let lo=robZq(n,0);if(a<lo)return null;
  for(let j=1;j<ROBZ_A.length;j++){const hi=robZq(n,j);if(a<hi){const t=(a-lo)/(hi-lo);return Math.exp(Math.log(ROBZ_A[j-1])+(Math.log(ROBZ_A[j])-Math.log(ROBZ_A[j-1]))*t)}lo=hi}return 0}
/* D-47 Nelson 規則 1（X̄ 圖每板平均超出該板 CL ± 3σᵢ，σᵢ 取自板平均移動全距，三向法）卡片的嚴重度：回傳 "ng"／"warn"／"info"
   zMax：命中板中最大的 |z|（每點 3σ，未做多重比較校正；穩定製程 20 板 × 5 項目時本規則合計約 20% 會出現）
   zFW：族系門檻（Bonferroni：所有板 × 量測項目合計誤報 5%）
   hasOos：命中板上「該量測項目」有任何超規焊墊（焊墊上千時幾乎恆真）
   lowCpk：「該量測項目」最差元件群組 Cpk < 1.33（整個項目的性質，與命中哪片板無關） */
function nelson1Level({zMax,zFW,hasOos,lowCpk}){
  // 嚴重需通過族系門檻：單一 3σ 點本身就常見，不可只因板上有超規焊墊或整個項目 Cpk 偏低就升為嚴重
  if(zMax>=zFW)return hasOos?"ng":"warn";
  return hasOos&&lowCpk?"warn":"info";
}
/* 過濾中心線扭曲引發之假性 Nelson 規則 2：極端離群板 (|z|≥5) 或顯著 CUSUM 漂移拉偏總平均 mu 時，以扣除離群/漂移段之穩健中心復核連續 9 點 */
function filterFalseNelsonR2(bm,counts,mu,seArr,nel){
  const r2=nel&&nel.rules&&nel.rules.find(r=>r.id===2);
  const n=bm?bm.length:0;
  if(!r2||!r2.idx||!r2.idx.length||n<9||!isFinite(mu)||bm.some(v=>!isFinite(v)))return nel;
  const rob=robust(bm),outSet=new Set();
  for(let i=0;i<n;i++){
    const zSe=seArr&&seArr[i]>0?Math.abs((bm[i]-mu)/seArr[i]):0;
    const zRob=rob.s>0?Math.abs((bm[i]-rob.m)/rob.s):0;
    if(zSe>=5||zRob>=5)outSet.add(i);
  }
  let driftStart=-1;
  if(n>=8){
    const w=winsor(bm),mr=w.slice(1).map((v,i)=>Math.abs(v-w[i])),sB=mean(mr)/1.128,muW=mean(w);
    if(sB>0){
      let cp=0,cm=0;const cps=[],cms=[];
      for(let i=0;i<n;i++){const u=(w[i]-muW)/sB;cp=Math.max(0,u-0.5+cp);cm=Math.max(0,-u-0.5+cm);cps.push(cp);cms.push(cm)}
      const cands=[[1,cps],[-1,cms]].map(([dr,arr])=>{
        const fi=arr.findIndex(v=>v>5);if(fi<0)return null;
        let s=fi;while(s>0&&arr[s-1]>0)s--;
        const af=w.slice(s),bf=w.slice(0,s);if(af.length<2||bf.length<3)return null;
        const tt=welch(af,bf),dd=mean(af)-mean(bf);
        if(!tt||tt.p>=0.01||Math.sign(dd)!==dr)return null;
        return{s0:s,diff:Math.abs(dd)};
      }).filter(Boolean).sort((a,b)=>b.diff-a.diff);
      if(cands.length)driftStart=cands[0].s0;
    }
  }
  if(!outSet.size&&driftStart<0)return nel;
  let cleanIdxs=[];
  for(let i=0;i<n;i++)if(!outSet.has(i)&&(driftStart<0||i<driftStart))cleanIdxs.push(i);
  if(cleanIdxs.length<3)cleanIdxs=Array.from({length:n},(_,i)=>i).filter(i=>!outSet.has(i));
  let clClean=rob.m;
  if(cleanIdxs.length>=3){
    let ws=0,wt=0;
    for(const i of cleanIdxs){const c=counts&&counts[i]>0?counts[i]:1;ws+=bm[i]*c;wt+=c}
    if(wt>0)clClean=ws/wt;
  }
  if(!isFinite(clClean))return nel;
  const r2Set=new Set(r2.idx),kept=new Set();
  for(let i=8;i<n;i++){
    let allIn=true;for(let j=i-8;j<=i;j++)if(!r2Set.has(j)){allIn=false;break}
    if(!allIn)continue;
    const w=bm.slice(i-8,i+1);
    if((w.every(v=>v>mu)&&w.every(v=>v>clClean))||(w.every(v=>v<mu)&&w.every(v=>v<clClean))){
      for(let j=i-8;j<=i;j++)kept.add(j);
    }
  }
  if(kept.size===r2.idx.length)return nel;
  r2.idx=[...kept].sort((a,b)=>a-b);
  const flag=new Set();nel.rules.forEach(h=>{if(h.id!==7)h.idx.forEach(i=>flag.add(i))});
  nel.flag=flag;
  return nel;
}
const robZpTxt=(n,z)=>{const p=robZp(n,z);return p==null?"> 0.01":p===0?"< 1e-6":p.toExponential(1)};
function fastMcd2D(points,seed=42){
  const n=points.length;if(n<30)return null;const h=Math.min(n,Math.ceil(0.75*n));
  let s=seed;const rnd=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
  function getMeanCov(idxs,srcPts=points){
    const k=idxs.length;let m0=0,m1=0;for(let i=0;i<k;i++){m0+=srcPts[idxs[i]][0];m1+=srcPts[idxs[i]][1]}
    m0/=k;m1/=k;let c00=0,c01=0,c11=0;
    for(let i=0;i<k;i++){const d0=srcPts[idxs[i]][0]-m0,d1=srcPts[idxs[i]][1]-m1;c00+=d0*d0;c01+=d0*d1;c11+=d1*d1}
    c00/=(k-1);c01/=(k-1);c11/=(k-1);const det=c00*c11-c01*c01;return{m:[m0,m1],cov:[c00,c01,c11],det};
  }
  function getDistSq(m,cov,srcPts=points){
    const sn=srcPts.length,[c00,c01,c11]=cov,det=c00*c11-c01*c01;if(det<=1e-15)return new Float64Array(sn).fill(Infinity);
    const inv00=c11/det,inv01=-c01/det,inv11=c00/det,d2=new Float64Array(sn),m0=m[0],m1=m[1];
    for(let i=0;i<sn;i++){const dx=srcPts[i][0]-m0,dy=srcPts[i][1]-m1;d2[i]=dx*(dx*inv00+dy*inv01)+dy*(dx*inv01+dy*inv11)}
    return d2;
  }
  let candidates=[];
  if(n>600){
    const subN=500,subIdxs=[];
    while(subIdxs.length<subN){const r=Math.floor(rnd()*n);if(!subIdxs.includes(r))subIdxs.push(r)}
    const subPts=subIdxs.map(i=>points[i]),subH=Math.ceil(0.75*subN),subAll=Array.from({length:subN},(_,i)=>i),subStarts=[];
    for(let rep=0;rep<20;rep++){
      const perm=subAll.slice();
      for(let i=0;i<subH;i++){const j=i+Math.floor(rnd()*(subN-i)),tmp=perm[i];perm[i]=perm[j];perm[j]=tmp}
      let cur=getMeanCov(perm.slice(0,subH),subPts);if(cur.det<=1e-15)continue;
      for(let cstep=0;cstep<2;cstep++){const d2=getDistSq(cur.m,cur.cov,subPts),sorted=subAll.slice().sort((a,b)=>d2[a]-d2[b]);cur=getMeanCov(sorted.slice(0,subH),subPts)}
      subStarts.push(cur);
    }
    subStarts.sort((a,b)=>a.det-b.det);candidates=subStarts.slice(0,5);
  }else{
    const allIdx=Array.from({length:n},(_,i)=>i);
    for(let rep=0;rep<20;rep++){
      const perm=allIdx.slice();
      for(let i=0;i<h;i++){const j=i+Math.floor(rnd()*(n-i)),tmp=perm[i];perm[i]=perm[j];perm[j]=tmp}
      let cur=getMeanCov(perm.slice(0,h));if(cur.det<=1e-15)continue;
      for(let cstep=0;cstep<2;cstep++){const d2=getDistSq(cur.m,cur.cov),sorted=allIdx.slice().sort((a,b)=>d2[a]-d2[b]);cur=getMeanCov(sorted.slice(0,h))}
      candidates.push(cur);
    }
    candidates.sort((a,b)=>a.det-b.det);candidates=candidates.slice(0,5);
  }
  const allIdx=Array.from({length:n},(_,i)=>i);let best=candidates[0]||getMeanCov(allIdx);
  for(let cand of candidates){
    let prevDet=cand.det;
    for(let step=0;step<5;step++){
      const d2=getDistSq(cand.m,cand.cov),sorted=allIdx.slice().sort((a,b)=>d2[a]-d2[b]);
      cand=getMeanCov(sorted.slice(0,h));
      if(Math.abs(cand.det-prevDet)<1e-10*prevDet)break;
      prevDet=cand.det;
    }
    if(cand.det<best.det)best=cand;
  }
  const alpha=h/n,qAlpha=-2*Math.log(1-alpha),cdf4Alpha=1-Math.exp(-qAlpha/2)*(1+qAlpha/2);
  const cAlpha=alpha/cdf4Alpha,rawCov=[best.cov[0]*cAlpha,best.cov[1]*cAlpha,best.cov[2]*cAlpha];
  const rawD2=getDistSq(best.m,rawCov);
  const q975=-2*Math.log(1-0.975),rewIdx=[];
  for(let i=0;i<n;i++)if(rawD2[i]<=q975)rewIdx.push(i);
  const rew=getMeanCov(rewIdx.length>=3?rewIdx:allIdx);
  const cdf4_975=1-Math.exp(-q975/2)*(1+q975/2),cRew=0.975/cdf4_975;
  const finalCov=[rew.cov[0]*cRew,rew.cov[1]*cRew,rew.cov[2]*cRew];
  const d2=getDistSq(rew.m,finalCov);
  const thr=mcdThr(n),outliers=[];
  for(let i=0;i<n;i++)if(d2[i]>thr)outliers.push({index:i,point:points[i],d2:d2[i]});
  return{m:rew.m,cov:finalCov,d2,outliers,threshold:thr};
}
export { med, robust, detrend, winsor, isoStat, MCD_CHI2, ROBZ_A1, robZThr, robZBig, nelson1Level, filterFalseNelsonR2, robZpTxt, fastMcd2D, MCD_THR, MCD_THR_N, ROBZ_A, ROBZ_N, ROBZ_Q, mcdThr, resolutionOf, robZp, robZq };
