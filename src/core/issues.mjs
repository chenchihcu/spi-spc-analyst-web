/* core/issues.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { _extStrokeNorm, calcAcfPacf, calcApertureOrientation, calcGChart, calcOffsetEllipse, orientationWithinGroups, padAxisDims } from "../../lib/spi-stats-ext.mjs";
import { PENDING_VERIFY_LABEL } from "../../lib/windows-parity.mjs";
import { alignFit, areaRatio, aspectRatio, geomAssumed, maxThkForAR, msaCheck, specFor, tP, welch, wipeScan } from "./advanced.mjs";
import { anStore, clsOf, clsSig, f, hpctOf } from "./analyze.mjs";
import { failureModes } from "./failure-modes.mjs";
import { anova1, strokeOf } from "./runs-compare.mjs";
import { buildSpatialPoints, realXY } from "./spatial.mjs";
import { Phi, XBAR_FA, XBAR_FA_AI, adSample, andersonDarling, invPhi, mean, nelson, padReps, pearson, quant, sd, threeWaySigma } from "./stats-base.mjs";
import { specSrcText, toCSV } from "../domain/export.mjs";
import { calcCpkVal, classify, compKeyParse, fmtSpecSpan, hasAnySpec, hasLsl, hasTwoSpec, hasUsl, isNumLim, scopeIsNarrow, scopeLabel, scopeSpecGroup, specTgtFallback } from "../domain/scope.mjs";
import { METRICS, isAllGrp, metricUnit, padThk, specOfGroup } from "../domain/state.mjs";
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
  const n=points.length;if(n<30)return null;const p=2,h=Math.min(n,Math.ceil(0.75*n));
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
      // 規格內但 |z|≥4 先標「離群值」，其餘超規或 |z|>3 才標 OOC（舊順序下 |z|≥4 必先命中 |z|>3，離群值分支永遠到不了）
      const outSpec=Boolean(sp&&((hasLsl(sp)&&x<sp.lsl)||(hasUsl(sp)&&x>sp.usl)));
      if(!outSpec&&isFinite(z)&&Math.abs(z)>=4){
        out.push({board:r.board,refdes:r.comp||r.refdes||"—",figure:r.figure,pad:r.pad,group:r.group,metric:k,value:x,mean:m,sd:sg,z,rule:"離群值 (|z|≥4)"});
      }else if(outSpec||(isFinite(z)&&Math.abs(z)>3)){
        out.push({board:r.board,refdes:r.comp||r.refdes||"—",figure:r.figure,pad:r.pad,group:r.group,metric:k,value:x,mean:m,sd:sg,z,rule:"OOC (超出規格或 |z|>3)"});
      }
    }
  }
  return out}
function withScopeCsv(st,csv){return scopeIsNarrow(st)?toCSV([["分析範圍",scopeLabel(st)]])+"\n"+csv:csv}
function statsDataCsv(st){
  const data=buildStatsData(st);
  const head=["Board","RefDes","Pad","Group","Metric","Value","Mean","SD","Z_Score","Rule","Spec_Source"],src=specSrcText();
  const rows=data.map(d=>[d.board,d.refdes,d.pad,d.group,d.metric,f(d.value,2),f(d.mean,2),f(d.sd,2),f(d.z,2),d.rule,src]);
  return withScopeCsv(st,toCSV([head,...rows]));
}
/* 掃描單一量測項目：回傳各群組統計（n≥10）與候選（超規，或 |z|≥5 且偏離 ≥ max(0.10×規格寬, 3×解析度)） */
function isoScan(R,st,k,gIdx){const byG=new Map();if(gIdx){for(const g of Object.keys(gIdx)){const a=gIdx[g].filter(r=>r[k]!=null&&isFinite(r[k]));if(a.length)byG.set(g,a)}}else{for(const r of R){if(r[k]==null||!isFinite(r[k]))continue;let a=byG.get(r.group);if(!a)byG.set(r.group,a=[]);a.push(r)}}
  const cells=[],cands=[];const hasStep=k==="height"&&st.step&&st.step.on;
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
    const candPads=new Set(grpCands.map(c=>c.r.pad)),padVals=new Map(),padOosBoards=new Map();
    for(const r of rs){if(!candPads.has(r.pad))continue;
      let a=padVals.get(r.pad);if(!a)padVals.set(r.pad,a=[]);a.push(r[k]);
      const sp=hasStep?specFor(r,k,st):defSp,x=r[k];
      const ov=hasStep?!!(sp&&((hasLsl(sp)&&x<sp.lsl)||(hasUsl(sp)&&x>sp.usl))):(x<lsl||x>usl);
      if(ov){let bs=padOosBoards.get(r.pad);if(!bs)padOosBoards.set(r.pad,bs=new Set());bs.add(r.board)}
    }
    const padStat=new Map();
    for(const[p,vs]of padVals){if(vs.length>=5)padStat.set(p,{n:vs.length,S:isoStat(vs),oosB:(padOosBoards.get(p)||new Set()).size})}
    for(const c of grpCands){const ps=padStat.get(c.r.pad);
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
function inv4(M){const n=4,A=M.map((r,i)=>[...r,...Array.from({length:n},(_,j)=>i===j?1:0)]);
  for(let c=0;c<n;c++){let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;if(Math.abs(A[p][c])<1e-14)return null;[A[c],A[p]]=[A[p],A[c]];const d=A[c][c];for(let j=0;j<2*n;j++)A[c][j]/=d;for(let r=0;r<n;r++)if(r!==c){const f=A[r][c];if(f)for(let j=0;j<2*n;j++)A[r][j]-=f*A[c][j]}}
  return A.map(r=>r.slice(n))}

/* =========================================================================
   進階特徵分析引擎 (Advanced Analytics Engines - RFC-SPI-2026-001)
   1. 非常態製程能力 (Box-Cox, Johnson, ISO 21747 經驗百分位數法)
   2. 停線時效衰退與安全靜置分析 (analyzePauseDecay)
   3. 空間自相關與局部 LISA 聚類 (calcMoranAndLISA)
   4. 印刷機閉環補償計算 (calcPrinterCorrection)
   ========================================================================= */

// 1. Box-Cox 冪次轉換
function fitBoxCox(vals) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: "樣本數不足 10" };
  if (sorted[0] <= 0) return { valid: false, reason: "Box-Cox 需所有數據 > 0" };

  let sumLog = 0;
  for (let i = 0; i < n; i++) sumLog += Math.log(sorted[i]);

  function logLikelihood(lambda) {
    let sumY = 0, sumY2 = 0;
    for (let i = 0; i < n; i++) {
      const x = sorted[i];
      const y = Math.abs(lambda) < 1e-4 ? Math.log(x) : (Math.pow(x, lambda) - 1) / lambda;
      sumY += y;
      sumY2 += y * y;
    }
    const my = sumY / n;
    const varY = (sumY2 - n * my * my) / n;
    if (varY <= 0) return -1e12;
    return -0.5 * n * Math.log(varY) + (lambda - 1) * sumLog;
  }

  let a = -5, b = 5;
  const phi = (1 + Math.sqrt(5)) / 2, resphi = 2 - phi;
  let c = a + resphi * (b - a), d = b - resphi * (b - a);
  let fc = logLikelihood(c), fd = logLikelihood(d);

  for (let iter = 0; iter < 60; iter++) {
    if (fc > fd) {
      b = d; d = c; fd = fc;
      c = a + resphi * (b - a); fc = logLikelihood(c);
    } else {
      a = c; c = d; fc = fd;
      d = b - resphi * (b - a); fd = logLikelihood(d);
    }
    if (Math.abs(b - a) < 1e-4) break;
  }
  const bestLambda = (a + b) / 2;
  // x ≤ 0 只會是 LSL（資料已確認全 > 0）：取 x→0⁺ 的極限，λ>0 為 −1/λ，λ≤0 為 −∞（下限之外的機率為 0）。
  // 以前一律寫死 −10，λ 不同時 Cpk 跟著亂跳（健檢 Low）
  const transform = (x) => (x <= 0 ? (bestLambda > 1e-4 ? -1 / bestLambda : -Infinity) : (Math.abs(bestLambda) < 1e-4 ? Math.log(x) : (Math.pow(x, bestLambda) - 1) / bestLambda));
  const trans = sorted.map(transform);
  const ym = mean(trans), ys = sd(trans);
  const ad = andersonDarling(trans);

  return {
    valid: true,
    method: "Box-Cox",
    lambda: +bestLambda.toFixed(4),
    mean: ym,
    sd: ys,
    adP: isFinite(ad.p) ? ad.p : 0,
    transform
  };
}

// 2. Slifker-Shapiro Johnson 系統轉換
function fitJohnson(vals) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: "樣本數不足 10" };

  const zCandidates = [0.50, 0.54, 0.56, 0.60];
  let bestFit = null;

  for (const z of zCandidates) {
    const p1 = Phi(-3 * z), p2 = Phi(-z), p3 = Phi(z), p4 = Phi(3 * z);
    const x_3z = quant(sorted, p1), x_z = quant(sorted, p2), xz = quant(sorted, p3), x3z = quant(sorted, p4);
    const m = x3z - xz, p = xz - x_z, n_val = x_z - x_3z;
    if (m <= 0 || p <= 0 || n_val <= 0) continue;

    const qr = (m * n_val) / (p * p);
    let family = "SL", gamma = 0, eta = 1, lambda = 1, epsilon = 0;

    if (qr < 0.999) {
      family = "SB";
      const r1 = p / m, r2 = p / n_val, P = (1 + r1) * (1 + r2);
      if (P > 4 && r1 * r2 > 1) {
        eta = z / Math.acosh(0.5 * Math.sqrt(P));
        const numGamma = (r2 - r1) * Math.sqrt(P - 4), denGamma = 2 * (r1 * r2 - 1);
        gamma = eta * Math.asinh(numGamma / denGamma);
        lambda = (p * Math.sqrt((P - 4) * P)) / (r1 * r2 - 1);
        epsilon = 0.5 * (xz + x_z) - 0.5 * lambda + (p * (r2 - r1)) / (2 * (r1 * r2 - 1));
      } else {
        family = "SL";
      }
    } else if (qr > 1.001) {
      family = "SU";
      // Slifker–Shapiro (1980) SU：分母是 √(mn/p² − 1)（不是 √(P² − 1)），λ 另有 √(m/p + n/p + 2)
      const r1 = m / p, r2 = n_val / p, P = 0.5 * (r1 + r2), Q = r1 * r2 - 1;
      if (P > 1 && Q > 0) {
        eta = (2 * z) / Math.acosh(P);
        gamma = eta * Math.asinh((r2 - r1) / (2 * Math.sqrt(Q)));
        lambda = (2 * p * Math.sqrt(Q)) / ((r1 + r2 - 2) * Math.sqrt(r1 + r2 + 2));
        epsilon = 0.5 * (xz + x_z) + (p * (r2 - r1)) / (2 * (r1 + r2 - 2));
      } else {
        family = "SL";
      }
    }

    if (family === "SL" || !isFinite(gamma) || !isFinite(eta) || !isFinite(lambda) || !isFinite(epsilon) || lambda <= 0) {
      family = "SL";
      const ratio = m / p;   // Slifker–Shapiro SL 用 m/p（不是 m/n）
      if (ratio > 1) {
        eta = 2 * z / Math.log(ratio);
        gamma = eta * Math.log((ratio - 1) / (p * Math.sqrt(ratio)));
        epsilon = 0.5 * (xz + x_z) - 0.5 * p * (ratio + 1) / (ratio - 1);
        lambda = 1;
      } else {
        continue;
      }
    }

    const transform = (x) => {
      if (family === "SB") {
        const u = (x - epsilon) / lambda;
        if (u <= 1e-12) return -8;
        if (u >= 1 - 1e-12) return 8;
        return gamma + eta * Math.log(u / (1 - u));
      } else if (family === "SU") {
        const u = (x - epsilon) / lambda;
        return gamma + eta * Math.asinh(u);
      } else {
        const u = x - epsilon;
        if (u <= 1e-12) return -8;
        return gamma + eta * Math.log(u);
      }
    };

    const trans = sorted.map(transform);
    const ad = andersonDarling(trans);
    if (!bestFit || (isFinite(ad.p) && ad.p > bestFit.adP)) {
      bestFit = {
        valid: true,
        method: "Johnson",
        family,
        z,
        gamma: +gamma.toFixed(4),
        eta: +eta.toFixed(4),
        lambda: +lambda.toFixed(4),
        epsilon: +epsilon.toFixed(4),
        adP: isFinite(ad.p) ? ad.p : 0,
        transform
      };
    }
  }

  return bestFit || { valid: false, reason: "Johnson 擬合無法收斂" };
}

// 3. ISO 21747 經驗百分位數法
function fitIsoPercentile(vals, lsl, usl) {
  const sorted = Float64Array.from(vals.filter(v => v != null && isFinite(v))).sort();
  const n = sorted.length;
  if (n < 10) return { valid: false, reason: `樣本數不足（需 ≥10，目前 n=${n}）` };

  const x00135 = quant(sorted, 0.00135);
  const x50 = quant(sorted, 0.50);
  const x99865 = quant(sorted, 0.99865);

  let ppk = NaN, pp = NaN;
  const twoSided = isNumLim(usl) && isNumLim(lsl) && usl > lsl;
  const oneSided = !twoSided && (isNumLim(lsl) || isNumLim(usl));
  if (twoSided) {
    const dUpper = x99865 - x50, dLower = x50 - x00135;
    const ppu = dUpper > 0 ? (usl - x50) / dUpper : NaN;
    const ppl = dLower > 0 ? (x50 - lsl) / dLower : NaN;
    ppk = Math.min(ppu, ppl);
    pp = (x99865 - x00135) > 0 ? (usl - lsl) / (x99865 - x00135) : NaN;
  } else if (oneSided) {
    const dUpper = x99865 - x50, dLower = x50 - x00135;
    if (isNumLim(usl)) ppk = dUpper > 0 ? (usl - x50) / dUpper : NaN;
    else ppk = dLower > 0 ? (x50 - lsl) / dLower : NaN;
  }

  const nBelow = sorted.filter(v => isNumLim(lsl) && v < lsl).length;
  const nAbove = sorted.filter(v => isNumLim(usl) && v > usl).length;
  const ppmObs = (nBelow + nAbove) / n * 1e6;

  return {
    valid: true,
    method: "ISO-Percentile",
    x00135,
    x50,
    x99865,
    pp,
    ppk,
    ppmObs
  };
}

// 綜合非常態製程能力計算器
function calcNonNormalCapability(vals, lsl, usl, mode = "auto") {
  const clean = vals.filter(v => v != null && isFinite(v));
  if (clean.length < 10) return { valid: false, reason: `樣本數不足（需 ≥10，目前 n=${clean.length}）` };

  // 大數據抽樣守衛（與 Anderson-Darling 同一個 adSample：依資料內容決定的隨機 4000 點），防止超大型資料集計算逾時。
  // 以前固定跨步（每 Math.ceil(n/4000) 筆取 1 筆），量測列按板 × 焊墊排列時跨步剛好等於焊墊數，只抽到同一個焊墊位置（健檢 M6）
  const fitClean = clean.length > 4000 ? adSample(clean, 4000) : clean;

  let model = null;
  if (mode === "boxcox") {
    model = fitBoxCox(fitClean);
  } else if (mode === "johnson") {
    model = fitJohnson(fitClean);
  } else if (mode === "iso") {
    return fitIsoPercentile(clean, lsl, usl);
  } else {
    const jh = fitJohnson(fitClean);
    if (jh.valid && jh.adP >= 0.05) {
      model = jh;
    } else {
      const bc = fitBoxCox(fitClean);
      if (bc.valid && (bc.adP >= 0.05 || !jh.valid || bc.adP > jh.adP)) {
        model = bc;
      } else if (jh.valid) {
        model = jh;
      }
    }
  }

  if (!model || !model.valid) {
    return fitIsoPercentile(clean, lsl, usl);
  }

  const tLsl = isNumLim(lsl) ? model.transform(lsl) : -Infinity;
  const tUsl = isNumLim(usl) ? model.transform(usl) : Infinity;
  const tVals = clean.map(model.transform).filter(isFinite);
  const tMu = mean(tVals), tSd = sd(tVals);

  let cpk = NaN, ppmExp = NaN;
  if (tSd > 0) {
    const zu = isFinite(tUsl) ? (tUsl - tMu) / tSd : Infinity;
    const zl = isFinite(tLsl) ? (tMu - tLsl) / tSd : Infinity;
    cpk = Math.min(zu, zl) / 3;
    const pBelow = isFinite(tLsl) ? Phi((tLsl - tMu) / tSd) : 0;
    const pAbove = isFinite(tUsl) ? 1 - Phi((tUsl - tMu) / tSd) : 0;
    ppmExp = (pBelow + pAbove) * 1e6;
  }

  const nBelow = clean.filter(v => isNumLim(lsl) && v < lsl).length;
  const nAbove = clean.filter(v => isNumLim(usl) && v > usl).length;
  const ppmObs = (nBelow + nAbove) / clean.length * 1e6;

  return {
    valid: true,
    method: model.method,
    family: model.family || null,
    lambda: model.lambda != null ? model.lambda : null,
    adP: model.adP,
    cpk,
    ppk: cpk,
    ppmExp,
    ppmObs,
    tMu,
    tSd,
    tLsl,
    tUsl
  };
}

// 4. 停線時效衰退與首片檢定分析
function analyzePauseDecay(rows, pauseThresholdMin = 15) {
  if (!rows || !rows.length) return { hasPause: false, applicable: false, events: [], safeDwellLimitMin: null, reason: "尚無量測資料" };
  const rowsWithTs = rows.filter(r => r.ts != null && isFinite(r.ts));
  if (rowsWithTs.length < 5) return { hasPause: false, applicable: false, events: [], reason: "無足夠時間戳記資料" };

  const bMap = new Map();
  for (const r of rowsWithTs) {
    const cur = bMap.get(r.board);
    if (!cur || r.ts < cur.ts) bMap.set(r.board, { board: r.board, ts: r.ts });
  }
  const boardTimes = [...bMap.values()].sort((a, b) => a.ts - b.ts);
  if (boardTimes.length < 2) return { hasPause: false, applicable: false, events: [], reason: "有效時間戳記板數不足（需 ≥ 2 片板）" };

  const pauseEvents = [];
  const threshMs = pauseThresholdMin * 60 * 1000;
  for (let i = 1; i < boardTimes.length; i++) {
    const gapMs = boardTimes[i].ts - boardTimes[i - 1].ts;
    if (gapMs >= threshMs) {
      pauseEvents.push({
        prevBoard: boardTimes[i - 1].board,
        postBoard: boardTimes[i].board,
        pauseDurationMin: +(gapMs / (60 * 1000)).toFixed(1),
        postBoardIndex: i
      });
    }
  }

  if (!pauseEvents.length) return { hasPause: false, applicable: true, events: [], safeDwellLimitMin: null };

  const postBoards = new Set(pauseEvents.map(e => e.postBoard));
  const postRows = rows.filter(r => postBoards.has(r.board) && r.volume != null && isFinite(r.volume));
  const steadyRows = rows.filter(r => !postBoards.has(r.board) && r.volume != null && isFinite(r.volume));

  let dropPct = 0;
  if (postRows.length && steadyRows.length) {
    const postMu = mean(postRows.map(r => r.volume));
    const steadyMu = mean(steadyRows.map(r => r.volume));
    if (steadyMu > 0) dropPct = +(((steadyMu - postMu) / steadyMu) * 100).toFixed(1);
  }

  let safeDwellLimitMin = pauseThresholdMin;
  if (dropPct > 0) {
    safeDwellLimitMin = Math.max(5, Math.round(pauseThresholdMin * (8 / Math.max(dropPct, 1))));
  }

  return {
    hasPause: true,
    applicable: true,
    events: pauseEvents,
    postBoardCount: postBoards.size,
    avgVolumeDropPct: dropPct,
    safeDwellLimitMin,
    recommendedAction: dropPct > 8 ? "停線逾限請強制執行溶劑濕擦與試印" : "停線後首片印刷在容許規格內"
  };
}

// 5. 空間自相關與局部 LISA 聚類分析
function calcMoranAndLISA(points, k = 6) {
  let validPts = (points || []).filter(p => p && isFinite(p.x) && isFinite(p.y) && isFinite(p.val));
  const n0 = validPts.length;
  if (n0 < 10) return { valid: false, reason: "有效座標焊墊數需 ≥ 10" };
  if (n0 > 500) {
    const step = Math.ceil(n0 / 500);
    validPts = validPts.filter((_, i) => i % step === 0);
  }
  const n = validPts.length;

  const vals = validPts.map(p => p.val);
  const m = mean(vals);
  const s2 = vals.reduce((sum, v) => sum + (v - m) ** 2, 0) / n;
  if (s2 <= 1e-12) return { valid: false, reason: "數值變異為零" };

  const neighbors = [];
  const targetK = Math.min(k, n - 1);
  for (let i = 0; i < n; i++) {
    const topK = [];
    const xi = validPts[i].x, yi = validPts[i].y;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = xi - validPts[j].x, dy = yi - validPts[j].y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (topK.length < targetK) {
        topK.push({ j, d });
        if (topK.length === targetK) topK.sort((a, b) => a.d - b.d);
      } else if (d < topK[targetK - 1].d) {
        topK[targetK - 1] = { j, d };
        topK.sort((a, b) => a.d - b.d);
      }
    }
    const invDists = topK.map(it => ({ j: it.j, w: it.d > 1e-6 ? 1 / it.d : 1e6 }));
    const sumW = invDists.reduce((s, it) => s + it.w, 0);
    neighbors.push(invDists.map(it => ({ j: it.j, w: it.w / sumW })));
  }

  const z = vals.map(v => v - m);
  let numerator = 0;
  for (let i = 0; i < n; i++) {
    for (const nb of neighbors[i]) {
      numerator += nb.w * z[i] * z[nb.j];
    }
  }
  const denom = z.reduce((sum, val) => sum + val * val, 0);
  const moranI = denom > 0 ? (numerator / denom) : 0;
  const expectedI = -1 / (n - 1);
  /* Cliff–Ord 隨機化（randomization）變異數，依實際權重矩陣 W 計算 S0/S1/S2。
     原本用 √(1/(nk)) 近似：k-NN 多為互為鄰居（wij 與 wji 同時存在），反距離權重又集中在最近鄰，
     實際標準誤約大 1.5 倍；i.i.d. 資料在範例焊墊座標上 Z 標準差 1.56、Z>2.58 誤報 6.2%（名目 0.5%）。 */
  const colSum = new Float64Array(n);
  const pairW = new Map();
  for (let i = 0; i < n; i++) {
    for (const nb of neighbors[i]) {
      colSum[nb.j] += nb.w;
      const key = i < nb.j ? i * n + nb.j : nb.j * n + i;
      pairW.set(key, (pairW.get(key) || 0) + nb.w);
    }
  }
  let S0 = 0, S1 = 0, S2 = 0;
  for (let i = 0; i < n; i++) {
    let rowSum = 0;
    for (const nb of neighbors[i]) rowSum += nb.w;
    S0 += rowSum;
    S2 += (rowSum + colSum[i]) ** 2;
  }
  for (const w of pairW.values()) S1 += w * w; // ½·Σ_{i≠j}(wij+wji)²：每對無序配對在有序和中出現兩次，抵銷 ½
  const b2 = n * z.reduce((s, v) => s + v ** 4, 0) / (denom * denom);
  const eI2 = (n * ((n * n - 3 * n + 3) * S1 - n * S2 + 3 * S0 * S0) - b2 * ((n * n - n) * S1 - 2 * n * S2 + 6 * S0 * S0))
    / ((n - 1) * (n - 2) * (n - 3) * S0 * S0);
  const varI = eI2 - expectedI * expectedI;
  const seI = varI > 0 ? Math.sqrt(varI) : 0;
  const zScore = (moranI - expectedI) / (seI > 0 ? seI : 1);
  /* n≈100 時 Moran's I 分佈右偏，常態尾機率偏寬鬆（i.i.d. 模擬 Z>2.58 仍有 0.84%）。
     Z>2.58 時加做置換檢定（999 次，固定種子確保同資料同結果）：分母不隨置換改變，只比較分子。
     Z≤2.58 時不論置換結果都不顯著，省略置換（pPerm 記為 null）。 */
  const MORAN_PERM = 999;
  let pPerm = null;
  if (zScore > 2.58) {
    const off = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) off[i + 1] = off[i] + neighbors[i].length;
    const nbJ = new Int32Array(off[n]), nbW = new Float64Array(off[n]);
    for (let i = 0; i < n; i++) neighbors[i].forEach((nb, q) => { nbJ[off[i] + q] = nb.j; nbW[off[i] + q] = nb.w; });
    const zp = Float64Array.from(z), tol = numerator - 1e-12 * Math.abs(numerator), imul = Math.imul;
    let ge = 0, a = 20261023 + n;
    for (let r = 0; r < MORAN_PERM; r++) {
      for (let i = n - 1; i > 0; i--) {
        a = a + 0x6D2B79F5 | 0; let t = imul(a ^ a >>> 15, 1 | a); t = t + imul(t ^ t >>> 7, 61 | t) ^ t; // 同 rng()（mulberry32），內聯避免熱迴圈查全域
        const j = (((t ^ t >>> 14) >>> 0) / 4294967296 * (i + 1)) | 0, s = zp[i]; zp[i] = zp[j]; zp[j] = s;
      }
      let num = 0;
      for (let i = 0; i < n; i++) { let lag = 0; for (let q = off[i]; q < off[i + 1]; q++) lag += nbW[q] * zp[nbJ[q]]; num += zp[i] * lag; }
      if (num >= tol) ge++;
    }
    pPerm = (ge + 1) / (MORAN_PERM + 1);
  }

  /* LISA 顯著性：條件置換檢定（Anselin 1995）——固定焊墊 i 的值，從其餘焊墊隨機抽 k 個值套同一組權重，
     看 I_i 同方向至少一樣極端的比例，乘 2 為雙尾 p；p < LISA_ALPHA 的焊墊標示象限。
     地圖只負責「標出位置」，不做多重比較校正（i.i.d. 資料每個焊墊約 5% 會被標示，屬名目水準）；
     整體是否有空間群聚只以全域 Moran's I（Cliff–Ord＋置換檢定）判定，問題卡也只依它出卡。
     原本 li/√(1/k) 不是 I_i 的標準誤。
     序列蒙地卡羅（Besag–Clifford）：同向極端達 LISA_H 次即停，不顯著的焊墊通常幾十次就結束；固定種子確保同資料同結果。 */
  const LISA_PERM = 999, LISA_H = 10, LISA_ALPHA = 0.05;   // 只需判斷 p < 0.05，999 次置換的解析度足夠
  const lags = new Float64Array(n), pLoc = new Float64Array(n);
  /* 預先抽一組 LISA_PERM × k 的不重複索引（取自 0..n−2），所有焊墊共用；焊墊 i 使用時把 ≥ i 的索引加 1 以跳過自己（同 PySAL esda 的 rids）。
     熱迴圈不再產生亂數與檢查重複，5 萬筆偵測回到原本耗時 */
  const rids = new Int32Array(LISA_PERM * targetK);
  {let a2 = 20261028 + n;
    const rnd = () => { a2 = a2 + 0x6D2B79F5 | 0; let t = Math.imul(a2 ^ a2 >>> 15, 1 | a2); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    for (let r = 0; r < LISA_PERM; r++) for (let q = 0; q < targetK; q++) {
      let j, dup;
      do { j = (rnd() * (n - 1)) | 0; dup = false; for (let u = 0; u < q && !dup; u++) dup = rids[r * targetK + u] === j; } while (dup);
      rids[r * targetK + q] = j;
    }}
  for (let i = 0; i < n; i++) {
    const nb = neighbors[i];
    let lag = 0;
    for (const e of nb) lag += e.w * z[e.j];
    lags[i] = lag;
    const iObs = z[i] * lag, sgn = iObs >= 0 ? 1 : -1, tol = Math.abs(iObs) * 1e-12;
    if (iObs === 0) { pLoc[i] = 1; continue; }
    let ge = 0, r = 0;
    const nw = nb.map(e => e.w), zi = z[i];
    for (r = 1; r <= LISA_PERM; r++) {
      let lp = 0;
      const base = (r - 1) * targetK;
      for (let q = 0; q < nw.length; q++) { const j = rids[base + q]; lp += nw[q] * z[j >= i ? j + 1 : j]; }
      if (sgn * zi * lp >= sgn * iObs - tol && ++ge >= LISA_H) break;
    }
    // 依觀測值正負只數同側尾，乘 2 成為雙尾 p，名目水準才是 LISA_ALPHA
    pLoc[i] = Math.min(1, 2 * (ge >= LISA_H ? ge / r : (ge + 1) / (LISA_PERM + 1)));
  }
  const lisa = [];
  for (let i = 0; i < n; i++) {
    const lag = lags[i];
    const isSig = pLoc[i] < LISA_ALPHA;
    let quad = "NS";
    if (isSig) {
      if (z[i] > 0 && lag > 0) quad = "HH";
      else if (z[i] < 0 && lag < 0) quad = "LL";
      else if (z[i] < 0 && lag > 0) quad = "LH";
      else if (z[i] > 0 && lag < 0) quad = "HL";
    }
    lisa.push({
      pad: validPts[i].pad,
      x: validPts[i].x,
      y: validPts[i].y,
      val: validPts[i].val,
      z: +z[i].toFixed(2),
      lag: +lag.toFixed(2),
      p: +pLoc[i].toPrecision(3),
      quad,
      isSig
    });
  }

  const counts = {
    HH: lisa.filter(x => x.quad === "HH").length,
    LL: lisa.filter(x => x.quad === "LL").length,
    LH: lisa.filter(x => x.quad === "LH").length,
    HL: lisa.filter(x => x.quad === "HL").length,
    NS: lisa.filter(x => x.quad === "NS").length
  };

  return {
    valid: true,
    n,
    moranI: +moranI.toFixed(4),
    expectedI: +expectedI.toFixed(4),
    zScore: +zScore.toFixed(2),
    pPerm: pPerm === null ? null : +pPerm.toFixed(3),
    isSignificant: pPerm !== null && pPerm < 0.005,
    counts,
    lisa
  };
}

// 6. 印刷機閉環補償計算器
function calcPrinterCorrection(rows, kBoards = 3, damping = 0.6) {
  if (!rows || !rows.length) return { valid: false, reason: "無資料" };
  const boards = [...new Set(rows.map(r => r.board))];
  if (!boards.length) return { valid: false, reason: "無板號" };

  const evalBoards = boards.slice(-Math.min(boards.length, kBoards));
  const evalRows = rows.filter(r => evalBoards.includes(r.board));

  const offxVals = evalRows.map(r => r.offx).filter(v => v != null && isFinite(v));
  const offyVals = evalRows.map(r => r.offy).filter(v => v != null && isFinite(v));
  if (!offxVals.length && !offyVals.length) return { valid: false, reason: "無偏移量測資料" };

  const medX = offxVals.length ? med(offxVals) : 0;
  const medY = offyVals.length ? med(offyVals) : 0;

  let medTheta = 0;
  const xyRows = evalRows.filter(r => realXY(r) && r.offx != null && r.offy != null);
  if (xyRows.length >= 10) {
    const fit = alignFit(xyRows);
    if (fit && !fit.noCoords && isFinite(fit.thDeg)) medTheta = fit.thDeg;   // alignFit 的旋轉以 thDeg（度）回傳；th 為 mrad
  }

  let rawCorrX = -damping * medX;
  let rawCorrY = -damping * medY;
  let rawCorrTheta = -damping * medTheta;

  const corrX = Math.abs(rawCorrX) >= 3 ? Math.max(-20, Math.min(20, rawCorrX)) : 0;
  const corrY = Math.abs(rawCorrY) >= 3 ? Math.max(-20, Math.min(20, rawCorrY)) : 0;
  const corrTheta = Math.abs(rawCorrTheta) >= 0.005 ? Math.max(-0.05, Math.min(0.05, rawCorrTheta)) : 0;

  let agiPoints = 0;
  for (const r of evalRows) {
    if (r.bridgemargin != null && r.bridgemargin < 30) agiPoints += 1;
    if (r.slump != null && r.slump > 25) agiPoints += 1;
  }
  const cleanNeeded = agiPoints > (evalRows.length * 0.02);
  const needsAction = corrX !== 0 || corrY !== 0 || corrTheta !== 0 || cleanNeeded;

  return {
    valid: true,
    evaluatedBoards: evalBoards,
    damping,
    observedOffset: { x: +medX.toFixed(2), y: +medY.toFixed(2), theta: +medTheta.toFixed(4) },
    correction: { offsetX_um: +corrX.toFixed(2), offsetY_um: +corrY.toFixed(2), offsetTheta_deg: +corrTheta.toFixed(4) },
    stencilCleaning: {
      agiPoints,
      triggerClean: cleanNeeded,
      recommendedMode: cleanNeeded ? "WET_VACUUM" : "NORMAL"
    },
    actionRecommended: needsAction ? "APPLY_ON_NEXT_BOARD" : "MAINTAIN"
  };
}

/* ---- D-29 證據族 ---- */
const FAMILY={fig:"空間",grad:"空間",pad:"空間",board:"形狀",local:"形狀",sys:"形狀",iso:"形狀",drift:"時間",stroke:"時間",wipe:"時間",nelson:"時間",align:"對位",dfm:"DFM",lowte:"DFM",msa:"量測",unit:"量測",repeated:"零件/焊墊",mcd:"多變量離群",morph:"形狀",pause:"時間",spatial:"空間",closedloop:"對位"};
const LVL_MAP={ng:"嚴重",warn:"警示",info:"資訊"};
function issueCardBoardSet(x,boards){
  const s=new Set();if(!x||!x.sig)return s;const sig=x.sig;
  if(sig.b)s.add(sig.b);if(sig.bs)for(const b of sig.bs)s.add(b);
  if(sig.boards)if(Array.isArray(sig.boards))for(const b of sig.boards)s.add(b);else if(typeof sig.boards==="string"&&sig.boards!=="全部板")sig.boards.split(/[;，、]/).forEach(p=>{const t=p.trim();if(t&&!t.includes("–")&&!t.includes("全部"))s.add(t);});
  if(sig.t==="drift"&&sig.s0!=null&&boards&&boards.length)for(let i=sig.s0;i<boards.length;i++)s.add(boards[i]);
  return s;
}
function issueCardMetrics(x){if(!x||!x.sig)return[];if(x.sig.ks)return x.sig.ks.slice();if(x.sig.k)return[x.sig.k];return[];}
function nelsonAfterS0(n,s0,boards){const hit=n.sig.boards||[];if(!hit.length)return false;return hit.every(b=>{const i=boards.indexOf(b);return i>=0&&i>=s0;});}
function boardOverlapAfterS0(n,s0,boards){const hit=n.sig.boards||[];return hit.some(b=>{const i=boards.indexOf(b);return i>=0&&i>=s0;});}
function buildProblemCases(F,st){
  if(!F||!F.length)return[];
  const boards=[...new Set((st.rows||[]).map(r=>r.board))];
  const LV={ng:0,warn:1,info:2},used=new Set(),cases=[];let caseSeq=0;
  const labM=k=>METRICS[k]?METRICS[k].short:k;
  const maxLv=ms=>ms.reduce((w,x)=>(LV[x.lv]<LV[w]?x.lv:w),"info");
  const primary=ms=>ms.slice().sort((a,b)=>LV[a.lv]-LV[b.lv]||(a.id-b.id))[0];
  const unused=x=>x&&!used.has(x.id);
  const hasMsa=F.some(x=>x.sig&&x.sig.t==="msa");
  function adopt(members,title,meta){
    if(!members.length)return null;
    const uniq=[...new Map(members.map(m=>[m.id,m])).values()];
    uniq.forEach(m=>used.add(m.id));
    const p=primary(uniq);
    const c={id:++caseSeq,title:title||p.title,lv:maxLv(uniq),shape:meta.shape||"",scope:meta.scope||"",time:meta.time||"",status:"直接原因候選",card_ids:uniq.map(m=>m.id),evidence_card_ids:(meta.evidence||[]).slice(),action:p.action,cause:p.cause,msa_volume_hint:!!(meta.msa_volume_hint&&hasMsa)};
    cases.push(c);uniq.forEach(m=>{m.case_id=c.id;m.case_title=c.title;});return c;
  }
  for(const x of F)if(unused(x)&&x.sig&&(x.sig.t==="unit"||x.sig.t==="msa"))adopt([x],x.title,{scope:"全部板",time:x.sig.t==="unit"?"規格設定":"量測"});
  const PASTE=new Set(["volume","area","hpct"]);
  const attachNelson=(drift,members)=>{const s0=drift.sig.s0,k=drift.sig.k;
    for(const n of F){if(!unused(n)||members.includes(n)||!n.sig||n.sig.t!=="nelson"||n.sig.k!==k)continue;const rid=n.sig.ruleId;
      if([2,3,5,6,8].includes(rid)&&boardOverlapAfterS0(n,s0,boards))members.push(n);
      else if(rid===1&&nelsonAfterS0(n,s0,boards))members.push(n);}};
  for(const d of F){if(!unused(d)||!d.sig||d.sig.t!=="drift")continue;
    const members=[d];attachNelson(d,members);
    if(PASTE.has(d.sig.k))for(const d2 of F){if(!unused(d2)||d2===d||!d2.sig||d2.sig.t!=="drift"||!PASTE.has(d2.sig.k)||d2.sig.dir!==d.sig.dir)continue;
      const b1=issueCardBoardSet(d,boards),b2=issueCardBoardSet(d2,boards);let ov=false;for(const b of b1)if(b2.has(b)){ov=true;break}
      if(!ov)continue;members.push(d2);attachNelson(d2,members);}
    const drifts=members.filter(m=>m.sig.t==="drift"),dir=d.sig.dir>0?"上升":"下降",ks=[...new Set(drifts.map(m=>m.sig.k))];
    const title=ks.length>1?`${ks.map(labM).join("、")}自 ${d.sig.b||boards[d.sig.s0]||""} 起同向${dir}`:`${labM(d.sig.k)}自 ${d.sig.b||boards[d.sig.s0]||""} 起持續${dir}`;
    adopt(members,title,{shape:dir,scope:"全部板",time:"趨勢漂移",msa_volume_hint:ks.includes("volume")});
  }
  for(const s of F.filter(unused).filter(x=>x.sig&&x.sig.t==="sys")){
    const g=s.sig.g,side=s.sig.lowSide?"偏低":"偏高";
    const hasVolSys=F.some(y=>unused(y)&&y.sig&&y.sig.t==="sys"&&y.sig.g===g&&y.sig.k==="volume");
    const pads=F.filter(unused).filter(x=>x.sig&&x.sig.t==="pad"&&x.sig.g===g);
    const dfm=F.filter(unused).filter(x=>x.sig&&x.sig.g===g&&(x.sig.t==="dfm"||(x.sig.t==="lowte"&&(s.sig.k==="volume"||!hasVolSys))));
    const crossPads=pads.filter(p=>p.sig.k!==s.sig.k);
    const title=crossPads.length?`${g} ${labM(s.sig.k)}${side}（系統性）暨個別焊墊${[...new Set(crossPads.map(p=>labM(p.sig.k)))].join("／")}偏離`:`${g} ${labM(s.sig.k)}${side}（系統性）`;
    adopt([s,...pads,...dfm],title,{shape:crossPads.length?`${side}／焊墊偏離`:side,scope:g,time:"每片板"});
  }
  const strokes=F.filter(unused).filter(x=>x.sig&&x.sig.t==="stroke");
  if(strokes.length){const grads=F.filter(unused).filter(x=>x.sig&&x.sig.t==="grad"&&x.sig.along);
    const sKs=new Set(strokes.map(s=>s.sig.k)),nel4=F.filter(unused).filter(x=>x.sig&&x.sig.t==="nelson"&&x.sig.ruleId===4&&sKs.has(x.sig.k));
    adopt([...strokes,...grads,...nel4],`刮刀行程差異${strokes.some(x=>x.sig.fromField===false)?"（方向為推定）":""}`,{shape:"刮刀",scope:"全部板",time:"印刷週期"});}
  for(const g of F.filter(unused).filter(x=>x.sig&&x.sig.t==="grad"&&!x.sig.along))adopt([g],g.title,{shape:"刮刀平行度",scope:"全部板",time:"空間"});
  const hiWipe=F.some(x=>unused(x)&&x.sig&&x.sig.t==="wipe"&&x.sig.k==="hpct"&&x.sig.sl>0);
  const areaWipes=F.filter(unused).filter(x=>x.sig&&x.sig.t==="wipe"&&x.sig.k==="area"&&x.sig.sl>0);
  if(areaWipes.length&&!hiWipe){const morph=F.filter(unused).filter(x=>x.sig&&x.sig.t==="morph"&&x.sig.k==="bridgemargin");
    adopt([...areaWipes,...morph],"鋼板底面污染／擦拭後面積外擴",{shape:"外擴",scope:"全部板",time:"擦拭週期"});}
  for(const p of F.filter(unused).filter(x=>x.sig&&x.sig.t==="pause")){
    const pbs=new Set(p.sig.boards||[]);
    const extra=F.filter(unused).filter(x=>{if(!x.sig||!(x.sig.t==="board"||x.sig.t==="local"))return false;
      const b=x.sig.b;if(!b||!pbs.has(b))return false;const ks=issueCardMetrics(x);if(!ks.includes("volume"))return false;
      return x.sig.low||(x.sig.d&&x.sig.d.volume<0);});
    adopt([p,...extra],p.title,{shape:"少錫",scope:Array.isArray(p.boards)?p.boards.join("、"):String(p.boards||""),time:"停線後首片"});
  }
  for(const ty of ["tr","ro","sc"]){
    const als=F.filter(unused).filter(x=>x.sig&&x.sig.t==="align"&&x.sig.ty===ty);if(!als.length)continue;
    const bs=new Set(als.flatMap(a=>a.sig.bs||[]));
    const boardsOff=F.filter(unused).filter(x=>x.sig&&x.sig.t==="board"&&x.sig.off&&bs.has(x.sig.b));
    const nel=F.filter(unused).filter(x=>x.sig&&x.sig.t==="nelson"&&(x.sig.k==="offx"||x.sig.k==="offy")&&(x.sig.boards||[]).some(b=>bs.has(b)));
    const titles={tr:"對位平移",ro:"旋轉偏移",sc:"伸縮漲縮"};
    adopt([...als,...boardsOff,...nel],`${titles[ty]}相關異常`,{shape:"偏移",scope:[...bs].slice(0,10).join("、"),time:ty==="tr"?"單板":"批次"});
  }
  for(const b of F.filter(unused).filter(x=>x.sig&&x.sig.t==="board")){
    const nel=F.filter(unused).filter(x=>x.sig&&x.sig.t==="nelson"&&x.sig.ruleId===1&&(x.sig.boards||[]).includes(b.sig.b)&&issueCardMetrics(x).some(k=>issueCardMetrics(b).includes(k)));
    adopt([b,...nel],b.title,{shape:b.sig.off?"偏移":"形狀異常",scope:b.sig.b,time:"單板"});
  }
  const figs=F.filter(unused).filter(x=>x.sig&&x.sig.t==="fig"),spat=F.filter(unused).filter(x=>x.sig&&x.sig.t==="spatial");
  if(figs.length||spat.length)adopt([...figs,...spat],"子板／空間群聚相關",{shape:"空間",scope:"全部板",time:"批次"});
  const rep=F.find(x=>unused(x)&&x.sig&&x.sig.t==="repeated");
  if(rep){
    const repCase=adopt([rep],"跨板重複不良、原因待分向",{scope:rep.group||"多群組",time:"跨板"});
    for(const x of F)if(x.sig&&x.sig.t==="sys"&&x.case_id){const objs=rep.sig.padObjs||[];if(objs.some(o=>o.group===x.sig.g))repCase.evidence_card_ids.push(x.id);}
  }
  for(const m of F.filter(unused).filter(x=>x.sig&&x.sig.t==="mcd")){
    const g=m.sig.g,padCard=F.find(x=>x.case_id&&x.sig&&x.sig.t==="pad"&&x.sig.g===g);
    if(padCard){const c=cases.find(z=>z.id===padCard.case_id);if(c){used.add(m.id);c.card_ids.push(m.id);m.case_id=c.id;m.case_title=c.title;continue;}}
    adopt([m],m.title,{shape:"多變量離群",scope:g,time:"跨板"});
  }
  for(const x of F.filter(unused))adopt([x],x.title,{scope:typeof x.group==="string"&&x.group!=="ALL（全部元件）"?x.group:String(x.boards||""),time:""});
  cases.sort((a,b)=>LV[a.lv]-LV[b.lv]||a.id-b.id);
  const byCid=new Map(F.map(x=>[x.id,x]));
  cases.forEach((c,i)=>{c.id=i+1;c.card_ids.forEach(cid=>{const m=byCid.get(cid);if(m){m.case_id=c.id;m.case_title=c.title;}});});
  return cases;
}
/* 問題頁計數：依問題定義檢視數「案」（案的嚴重度＝成員最高），依統計規則檢視數「卡」；兩者不可混用 */
function issueCaseCounts(F,cases){const cards={ng:0,warn:0,info:0},byCase={ng:0,warn:0,info:0};
  for(const x of F||[])if(x.lv in cards)cards[x.lv]++;
  for(const c of cases||(F&&F.meta&&F.meta.cases)||[])if(c.lv in byCase)byCase[c.lv]++;
  return {cards,cases:byCase};}
const FOCUS_DOMAINS=[
  {key:"aperture",name:"元件開孔與能力不足",what:"製程能力不足",act:"檢查鋼板開孔與厚度"},
  {key:"align",name:"印刷對位偏移",what:"印刷偏移",act:"校正鋼板對位"},
  {key:"process",name:"錫量趨勢與擦拭／停線",what:"錫量隨時間變化",act:"檢查擦拭週期與停線"},
  {key:"squeegee",name:"刮刀與板面均勻性",what:"板面錫量不均",act:"檢查刮刀壓力與速度"},
  {key:"spike",name:"單板與局部突發異常",what:"局部突發異常",act:"追查該板與該位置"},
  {key:"measurement",name:"量測與規格設定",what:"量測或規格待確認",act:"確認量測設定與規格"}
];
function focusDomainOf(x){
  const s=x&&x.sig,t=s&&s.t;
  if(t==="unit"||t==="msa")return"measurement";
  if(t==="align"||t==="backlash"||((t==="board"||t==="local")&&s.off)||((t==="nelson"||t==="iso")&&(s.k==="offx"||s.k==="offy")))return"align";
  if(t==="sys"||t==="pad"||t==="dfm"||t==="lowte"||t==="mcd"||t==="repeated"||t==="orient")return"aperture";
  if(t==="drift"||t==="wipe"||t==="pause"||t==="acf"||(t==="nelson"&&s.ruleId!==1&&s.ruleId!==4))return"process";
  if(t==="stroke"||t==="grad"||t==="fig"||t==="spatial"||(t==="nelson"&&s.ruleId===4))return"squeegee";
  return"spike";
}
function buildFocusedProblems(F){
  if(!Array.isArray(F)||!F.length)return[];
  const byKey=new Map();
  for(const x of F){if(!x)continue;const k=focusDomainOf(x);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(x)}
  const lvRank={ng:0,warn:1,info:2};
  const isPh=v=>{const s=String(v||"").trim();return!s||s==="—"||s==="全部"||s==="全部板"||s==="全部元件"||s==="ALL"||s==="ALL（全部元件）"||s==="不適用"||/^全部/.test(s)||/^另\s*\d+\s*(?:個|項|片)/.test(s)};
  const splitTokens=v=>String(v||"").split(/\s*[;；、,，]\s*/).map(s=>s.trim()).filter(s=>!isPh(s));
  const out=[];
  for(const d of FOCUS_DOMAINS){
    const raw=byKey.get(d.key);if(!raw||!raw.length)continue;
    const members=raw.slice().sort((a,b)=>(lvRank[a.lv]??3)-(lvRank[b.lv]??3)||(a.id??0)-(b.id??0));
    const lv=members[0].lv,gSet=new Set(),bSet=new Set(),mSet=new Set(),hSet=new Set(),aSet=new Set();
    const addG=v=>{for(const t of splitTokens(v))gSet.add(t)},addB=v=>{for(const t of splitTokens(v))bSet.add(t)};
    for(const m of members){
      const s=m.sig||{};
      if(s.g)addG(s.g);if(Array.isArray(s.gs))s.gs.forEach(addG);addG(m.group);
      if(s.b)addB(s.b);if(Array.isArray(s.bs))s.bs.forEach(addB);if(Array.isArray(s.boards))s.boards.forEach(addB);addB(m.boards);
      const met=String(m.metric||"").trim();if(met&&met!=="—")mSet.add(met);
      const ti=String(m.title||"").trim();if(ti&&hSet.size<2)hSet.add(ti);
      const ac=String(m.action||"").trim();if(ac&&aSet.size<2)aSet.add(ac);
    }
    const allG=[...gSet],allB=[...bSet];
    const groups=allG.slice(0,6),moreGroups=Math.max(0,allG.length-6);
    const boards=allB.slice(0,6),moreBoards=Math.max(0,allB.length-6);
    const where=allG.length>1?`${allG[0]} 等 ${allG.length} 群組`:allG.length===1?`${allG[0]} `:allB.length>1?`${allB[0]} 等 ${allB.length} 片板`:allB.length===1?`${allB[0]} `:"";
    const title=`${where}${d.what} → ${d.act}`;
    const ids=members.map(m=>m.id!=null?m.id:m.no);
    out.push({key:d.key,name:d.name,title,lv,members,count:members.length,ids,groups,moreGroups,boards,moreBoards,metrics:[...mSet],highlights:[...hSet],actions:[...aSet]});
  }
  return out.sort((a,b)=>(lvRank[a.lv]??3)-(lvRank[b.lv]??3)||b.count-a.count);
}
function focusedProblemsMd(F,headingPrefix="##"){
  if(!Array.isArray(F)||!F.length)return"";
  const focused=buildFocusedProblems(F),lvMap={ng:"嚴重",warn:"警示",info:"資訊"};
  const hasMsa=F.some(x=>x&&x.sig&&x.sig.t==="msa");
  const rows=focused.map(g=>{
    const sc=[];
    if(g.groups.length)sc.push("群組："+g.groups.join("、")+(g.moreGroups?` 另 ${g.moreGroups} 個`:""));
    if(g.boards.length)sc.push("板號："+g.boards.join("、")+(g.moreBoards?` 另 ${g.moreBoards} 個`:""));
    if(!sc.length&&g.metrics.length)sc.push("項目："+g.metrics.join("、"));
    const ev=g.ids.slice(0,10).map(i=>"#"+i).join("、")+(g.ids.length>10?` 另 ${g.ids.length-10} 項`:"");
    return`| ${lvMap[g.lv]||g.lv} | ${g.title}（${g.name}） | ${sc.join("；")||"全板"} | ${g.actions.join("；")||"—"} | ${ev} |`;
  }).join("\n");
  return`${headingPrefix} 焦點問題摘要（共 ${focused.length} 項）\n${hasMsa?"\n- 量測系統變異偏大，以下判讀可信度降低\n":""}\n| 嚴重度 | 焦點問題 | 影響範圍 | 建議動作 | 統計證據 |\n|---|---|---|---|---|\n${rows}\n\n`;
}
/* onStage(i,n,名稱)：可選的進度回呼（背景計算時回報進度），不影響結果 */
function detectIssues(st,onStage){
  const R=st.rows;if(!R.length)return[];
  const stage=(i,t)=>{if(onStage)try{onStage(i,11,t)}catch(e){console.warn("問題偵測進度回報失敗：",e)}};
  const stOff=!st.step||!st.step.on,baseThk=st.stencil||120;for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,stOff?baseThk:padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],groups=[...new Set(R.map(r=>r.group))],nb=boards.length,nPads=new Set(R.map(r=>r.pad)).size;
  const MS=["volume",st.heightUnit!=="unknown"&&R.some(r=>r.height!=null)?"hpct":null,"area","offx","offy"].filter(k=>k&&R.some(r=>r[k]!=null));
  const lab=k=>METRICS[k].short,u=k=>metricUnit(k,st),isOff=k=>k==="offx"||k==="offy",sgn=v=>v>0?"+":"";
  const spanOf=k=>{const s=st.specs[k];return s&&hasTwoSpec(s)&&s.usl>s.lsl?s.usl-s.lsl:NaN};
  const idx={};for(const r of R)((idx[r.board]=idx[r.board]||{})[r.group]=idx[r.board][r.group]||[]).push(r);
  const brC={},boardRows=b=>brC[b]||(brC[b]=Object.values(idx[b]||{}).flat());
  const badM=new Map(),bad=r=>{let v=badM.get(r);if(v===undefined){v=classify(r,st.specs,st).length>0;badM.set(r,v)}return v};
  const fmtBoards=idxs=>{const s=[...new Set(idxs)].sort((a,b)=>a-b);if(!s.length)return"不適用";let con=s.length>=2;for(let i=1;i<s.length;i++)if(s[i]!==s[i-1]+1){con=false;break}return con?`${boards[s[0]]}–${boards[s[s.length-1]]}`:topList(s.map(i=>boards[i]),10)};
  const topList=(arr,max=10)=>arr.length<=max?arr.join("; "):arr.slice(0,max).join("; ")+`; 另 ${arr.length-max} 個`;
  const refOf=rs=>{const cs=[...new Set(rs.map(r=>r.comp||(r.pad&&r.pad.includes("-")?r.pad.split("-")[0]:null)).filter(Boolean))];return cs.length?topList(cs,10):"不適用（無元件位號欄）"};
  const subOf0=rs=>{const fs=[...new Set(rs.map(r=>r.figure).filter(x=>x!=null))];return fs.length?topList(fs.map(x=>"子板 "+x),10):"不適用（單板或無子板欄）"};
  let subAll=null;const subOf=rs=>rs===R?(subAll===null?(subAll=subOf0(R)):subAll):subOf0(rs); /* 全部列的子板清單只算一次 */
  const ACT={
    unit:"檢查匯入欄位的量測單位與規格設定（LSL／目標／USL）是否一致",
    fig:"檢查拼板各子板的頂針支撐位置、拼板翹曲與刮刀壓力分布",
    board_off:"檢查 PCB 定位夾持、Mark 點辨識與印刷機對位補償參數",
    board_sh:"確認該板是否為停機／換錫膏／擦拭後首片，並檢查板底支撐",
    local_off:"檢查該元件區域的鋼板開孔位置與局部 PCB 漲縮",
    local_low:"清潔該區鋼板開孔與底面殘錫，確認擦拭與脫模狀況",
    local_high:"檢查該區 PCB 支撐頂針與鋼板密合度，防止溢錫",
    local_other:"檢查該區刮刀局部壓力與錫膏滾動狀況",
    sys_va:"檢討該元件群組的鋼板開孔面積比、孔壁品質與錫膏粒徑匹配",
    sys_off:"檢討鋼板開孔座標或焊墊設計偏移，執行常數對位補償",
    sys_h:"檢討鋼板厚度（或階梯局部減薄）與刮刀壓力／速度參數",
    pad:"檢查該焊墊對應之鋼板開孔（毛邊、局部堵塞、尺寸誤差）與焊墊設計",
    drift_off:"檢查印刷機對位機構漂移或不同批次 PCB 漲縮差異",
    drift_dn:"確認加錫膏與擦拭時間點，檢查錫膏是否乾化、滾動量不足或開孔逐漸堵塞",
    drift_up:"確認是否剛補加新錫膏、刮刀壓力變化或擦拭後殘錫累積",
    grad:"檢查刮刀兩端壓力平衡、平行度、刃口磨耗與 PCB 支撐平整度",
    stroke:"校正前後刮刀的壓力、角度與速度至一致，並檢查刀刃磨耗",
    wipe:"縮短鋼板自動擦拭間隔，或改用濕擦／真空擦拭並檢查溶劑量",
    align_tr:"調整印刷機 X／Y 對位補償值並檢查 Mark 點光學辨識設定",
    align_ro:"檢查 PCB 輸送夾持定位機構、頂針高度與兩側 Mark 點對位",
    align_sc:"檢查鋼板張力是否衰減或 PCB 批次漲縮，必要時套用鋼板縮放補償",
    dfm:"依 IPC-7525 調整開孔尺寸或改用階梯鋼板減薄，使面積比 ≥ 0.66、寬厚比 ≥ 1.5",
    lowte:"評估採用奈米塗層／電鑄鋼板、改用較細錫膏粒徑（Type 4/5）或微調脫模速度",
    msa:"核對 SPI 機台程式內的鋼板厚度（含階梯區）與基準面校正設定",
    iso:"於 AOI／目檢特別確認所列極端焊墊是否少錫、連錫或拉尖，並清潔對應鋼板開孔",
    nelson:"對照命中板的生產紀錄（換線、補錫、擦拭、停機）與其他問題卡，確認特殊原因",
    repeated:"檢查該焊墊對應之鋼板開孔磨損／堵塞、孔壁殘錫與底面清潔度，並確認該處 PCB 支撐（頂針）是否到位",
    mcd:"檢查該元件群組對應開孔形狀與脫模狀況，並確認目檢或 AOI 是否有連錫或少錫風險"
  };
  const F=[];let id=0;const add=o=>F.push({id:++id,explained_pads:[],same_phenomenon:[],corrob:[],...o});
  const bPos=new Map(boards.map((b,i)=>[b,i]));
  const dg={};groups.forEach(g=>{dg[g]=new Array(nb).fill(0)});
  const bDef=boards.map((b,bi)=>{const bg=idx[b]||{};let totN=0,totD=0;for(const g of groups){const rs=bg[g];if(!rs)continue;totN+=rs.length;let d=0;for(let j=0;j<rs.length;j++)if(bad(rs[j]))d++;dg[g][bi]=d;totD+=d}return{b,n:totN,d:totD}});
  const bDefMap=new Map(bDef.map(x=>[x.b,x])),dOf=b=>bDefMap.get(b)?.d||0;
  const pbar=bDef.reduce((s,x)=>s+x.d,0)/Math.max(1,bDef.reduce((s,x)=>s+x.n,0));
  // P' 圖（Laney）界限：σz 由標準化值的移動全距估計，避免每板焊墊多時大量誤報
  const pzs=bDef.map(x=>x.n&&pbar>0&&pbar<1?(x.d/x.n-pbar)/Math.sqrt(pbar*(1-pbar)/x.n):0),pzm=pzs.slice(1).map((z,i)=>Math.abs(z-pzs[i])),sigZ=pzm.length&&pbar>0&&pbar<1?mean(pzm)/1.128||1:1;
  const pOut=new Set(bDef.filter(x=>x.n&&x.d/x.n>pbar+3*sigZ*Math.sqrt(pbar*(1-pbar)/x.n)).map(x=>x.b));
  const bMeanCache={},bCountCache={};
  const boardMeans=k=>{if(bMeanCache[k])return bMeanCache[k];const res=new Array(nb),counts=new Array(nb);for(let bi=0;bi<nb;bi++){const bg=idx[boards[bi]]||{};let sum=0,cnt=0;for(const g of groups){const rs=bg[g];if(!rs)continue;for(let j=0;j<rs.length;j++){const val=rs[j][k];if(val!=null){sum+=val;cnt++}}}counts[bi]=cnt;res[bi]=cnt?sum/cnt:NaN}bCountCache[k]=counts;return bMeanCache[k]=res};
  const boardWeightedMean=k=>{const bm=boardMeans(k),counts=bCountCache[k];let sum=0,n=0;for(let i=0;i<bm.length;i++)if(counts[i]&&isFinite(bm[i])){sum+=bm[i]*counts[i];n+=counts[i]}return n?sum/n:NaN};
  // 證據小圖資料：每個發現附一張可直接在卡片上看的迷你圖
  const evSeries=(k,g,hi,title,values,mark)=>({type:"series",title:title||`各板平均${lab(k)}${g?"（"+g+"）":""}`,unit:u(k),labels:boards,values:values||boards.map(b=>{const rs=g?((idx[b]||{})[g]||[]):boardRows(b),v=rs.map(r=>r[k]).filter(v=>v!=null);return v.length?mean(v):NaN}),hi:hi.map(b=>boards.indexOf(b)).filter(i=>i>=0),mark});
  const evBars=(title,labels,values,hi,unit,ref)=>({type:"bars",title,labels,values,hi,unit,ref:ref||[]});
  const gRows=new Map(groups.map(g=>[g,[]]));for(const r of R)gRows.get(r.group).push(r);   // 群組索引（列順序與逐群組篩選相同）
  const gmC={},grpMed=k=>gmC[k]||(gmC[k]=groups.map(x=>med(gRows.get(x).map(r=>r[k]).filter(v=>v!=null))));

  stage(1,"規格與拼板");
  // 0. 拼板子板位置效應（先算：顯著時，後續單板異常改用扣除子板效應後的值，避免同一原因重複列出）
  const figAdj={};
  const figs=[...new Set(R.map(r=>r.figure).filter(x=>x!=null))];
  if(figs.length>=2)for(const k of MS.filter(k=>!isOff(k))){const bm=boards.map(b=>{const rs=boardRows(b),v=rs.map(r=>r[k]).filter(v=>v!=null);return{fg:rs[0]&&rs[0].figure,m:v.length?mean(v):NaN}}).filter(x=>x.fg!=null&&isFinite(x.m));
    const grp=figs.map(fg=>bm.filter(x=>x.fg===fg).map(x=>x.m)).filter(g=>g.length>=2);if(grp.length<2)continue;
    const a=anova1(grp),fm=grp.map(mean),rng=Math.max(...fm)-Math.min(...fm),sp=spanOf(k),spObj=st.specs[k];
    if(a.p<.01&&(!isFinite(sp)||rng>=sp*.04)){const om=mean(bm.map(x=>x.m));figAdj[k]={};figs.forEach((fg,i)=>{const v=bm.filter(x=>x.fg===fg).map(x=>x.m);if(v.length)figAdj[k][fg]=mean(v)-om});const lo=figs[fm.indexOf(Math.min(...fm))],hi=figs[fm.indexOf(Math.max(...fm))];
      add({lv:"warn",cat:"子板位置",sig:{t:"fig",k},title:`${lab(k)}有拼板子板位置效應（子板 ${lo} 最低、${hi} 最高）`,ents:["s:figure"],score:2.5+rng/(sp||rng)*5,
        rule_id:"子板 ANOVA p<0.01",rule_name:"單因子變異數分析（子板間差 ≥ 4% 規格寬且 p<0.01）",metric:lab(k),
        boards:"全部板",subboard:figs.map(x=>"子板 "+x).join("; "),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
        observed:`子板平均差 ${f(rng,1)} ${u(k)}（子板 ${lo} ${f(Math.min(...fm),1)} vs 子板 ${hi} ${f(Math.max(...fm),1)} ${u(k)}）`,
        limit:spObj&&hasAnySpec(spObj)?`規格 ${fmtSpecSpan(spObj,0)} ${u(k)}${isFinite(sp)?`（差門檻 ≥ ${f(sp*.04,1)} ${u(k)}）`:""}`:"p < 0.01",
        z:`F = ${f(a.F,2)}`,p:a.p<.001?"< 0.001":f(a.p,4),
        facts:[`各子板平均（全部板／全部焊墊）：${figs.map((fg,i)=>`子板 ${fg} ${f(mean(bm.filter(x=>x.fg===fg).map(x=>x.m)),1)}`).join("、")} ${u(k)}`,`單因子變異數分析 F = ${f(a.F,2)}，p ${a.p<.001?"< 0.001":"= "+f(a.p,3)}，最大差 ${f(rng,1)} ${u(k)}（規格 ${spObj&&hasAnySpec(spObj)?fmtSpecSpan(spObj,0)+" "+u(k):"—"}）`],
        cause:"拼板支撐不足或頂針位置不均、拼板翹曲、刮刀壓力在子板間分布不均",conf:"中",action:ACT.fig,ev:evBars(`各子板平均${lab(k)}`,figs.map(x=>"子板 "+x),figs.map(fg=>{const v=bm.filter(x=>x.fg===fg).map(x=>x.m);return v.length?mean(v):NaN}),[figs.indexOf(lo),figs.indexOf(hi)],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}}

  // 對位先算：已被平移／旋轉／伸縮解釋的板，偏移類單板異常不重複列出
  const al=MS.some(isOff)?boards.map(b=>({b,a:alignFit(boardRows(b))})).filter(x=>x.a):[];
  const tr=al.filter(x=>Math.max(Math.abs(x.a.tx),Math.abs(x.a.ty))>25),ro=al.filter(x=>!x.a.noCoords&&x.a.rotEdge>20),sc=al.filter(x=>!x.a.noCoords&&x.a.strEdge>20);
  const alB=new Set([...tr,...ro,...sc].map(x=>x.b));
  // 每板 × 群組不良數中位數，用於判斷「不良是否明顯多於平常」
  const dgMed={};groups.forEach(g=>dgMed[g]=med(dg[g]));
  const excess=(g,b)=>{const v=dg[g],i=bPos.get(b);return i!=null?v[i]-dgMed[g]:0};
  // 各「量測項目 × 元件群組」的能力（組內 σ＝板×群組 cell 合併標準差；n<10 或 σ=0 不計，M-02）與群組內 AD（供 D-47 佐證與 6.1 整體判定）
  const capSp=(g,k)=>specOfGroup(st,g,k);
  const capCells=[],gIdx={};for(const r of R)(gIdx[r.group]=gIdx[r.group]||[]).push(r);
  for(const k of MS)for(const g of groups){const rs=(gIdx[g]||[]).filter(r=>r[k]!=null&&isFinite(r[k]));if(rs.length<10)continue;
    const sp=capSp(g,k);if(!sp||!hasAnySpec(sp)||(hasTwoSpec(sp)&&!(sp.usl>sp.lsl)))continue;
    const v=rs.map(r=>r[k]),mu=mean(v);let ss=0,df=0;
    const cellVals=new Map();for(let ri=0;ri<rs.length;ri++){const r=rs[ri],val=r[k];let a=cellVals.get(r.board);if(!a)cellVals.set(r.board,a=[]);a.push(val)}
    for(const a of cellVals.values()){if(a.length<=1)continue;let sum=0;for(let i=0;i<a.length;i++)sum+=a[i];const m2=sum/a.length,cnt=a.length;for(let i=0;i<cnt;i++)ss+=(a[i]-m2)**2;df+=cnt-1;}
    const sw=df>0?Math.sqrt(ss/df):NaN;if(!(sw>0))continue;const cpk=calcCpkVal(mu,sw,sp);
    capCells.push({k,g,n:rs.length,mu,sw,cpk,_v:v})}
  const worstCap=k=>capCells.filter(c=>!k||c.k===k).reduce((w,c)=>!w||c.cpk<w.cpk?c:w,null);
  // 單位／尺度不符偵測（M-03）：和問題卡使用同一批逐群組組內 Cpk，避免 UI 宣告了門檻卻沒有對應觸發條件。
  for(const k of MS){const s=st.specs&&st.specs[k];
    if(!s||!hasAnySpec(s)||(hasTwoSpec(s)&&!(s.usl>s.lsl)))continue;
    const sc=hasTwoSpec(s)?(s.usl+s.lsl)/2:isNumLim(s.tgt)?s.tgt:NaN,kv=R.map(r=>r[k]).filter(v=>v!=null&&isFinite(v));if(kv.length<2)continue;
    const kMu=mean(kv),kSd=sd(kv);
    const zDiff=isFinite(sc)?(kSd>0?Math.abs(sc-kMu)/kSd:(sc===kMu?0:Infinity)):NaN;
    const oneCenterHit=!isFinite(sc)&&((hasLsl(s)&&(kSd>0?kMu<s.lsl-10*kSd:kMu<s.lsl))||(hasUsl(s)&&(kSd>0?kMu>s.usl+10*kSd:kMu>s.usl)));
    const centerHit=(isFinite(sc)&&((kSd>0&&zDiff>10)||(kSd===0&&zDiff>0)))||oneCenterHit;
    const cpkHits=capCells.filter(c=>c.k===k&&Math.abs(c.cpk)>50);
    if(!centerHit&&!cpkHits.length)continue;
    const cpkWitness=cpkHits.reduce((w,c)=>!w||Math.abs(c.cpk)>Math.abs(w.cpk)?c:w,null);
    const evidence=[];
    if(centerHit){
      if(isFinite(sc))evidence.push(`${lab(k)} 規格中心 ${f(sc,1)} ${u(k)}，資料平均 ${f(kMu,1)} ${u(k)}，相差 ${isFinite(zDiff)?f(zDiff,1)+"σ":"非零（σ=0）"}（門檻 >10σ），涵蓋全部焊墊`);
      else evidence.push(`${lab(k)} 單邊規格 ${fmtSpecSpan(s,1)} ${u(k)}，資料平均 ${f(kMu,1)} ${u(k)} 偏離規格界限（門檻 >10σ），涵蓋全部焊墊`);
    }
    for(const c of cpkHits)evidence.push(`群組 ${c.g} 的 Cpk = ${f(c.cpk)}（|Cpk| > 50；n = ${c.n}，組內 σ = ${f(c.sw,2)} ${u(k)}）`);
    add({lv:"warn",cat:"規格設定",sig:{t:"unit",k},title:`疑似單位不符（${centerHit?"規格中心距資料平均 >10σ":"|Cpk|>50"}）`,ents:[`s:${k}`],score:5,
      rule_id:"M-03 單位不符",rule_name:"規格中心距資料平均 >10σ（σ=0 時中心不等即觸發）",metric:lab(k),
      boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`平均 ${f(kMu,1)} ${u(k)}${cpkWitness?`；群組 ${cpkWitness.g} Cpk ${f(cpkWitness.cpk)}`:""}`,
      limit:`規格 ${fmtSpecSpan(s,1)} ${u(k)}（中心距資料平均 >10σ 或 |Cpk|>50 觸發）`,
      z:`${isFinite(zDiff)?f(zDiff,1)+"σ":oneCenterHit?"單邊 >10σ":"σ=0"}${cpkWitness?`；${cpkWitness.g} |Cpk|=${f(Math.abs(cpkWitness.cpk))}`:""}`,p:"不適用（非機率檢定）",
      facts:evidence,
      cause:"資料量測單位與規格單位可能不一致，或規格寬度／群組規格尺度異常；請確認規格設定與匯入單位。",conf:"高",action:ACT.unit,go:{tab:"data",sub:"paste-spec"}});
  }
  stage(2,"單板異常");
  // 1. 單板異常（整板 / 板 × 元件群組）：以其他板的穩健中位數與 MAD 比較；若刮刀前後行程有效且該 (k, g) 兩行程 Welch p<0.01，複核該板在同行程內是否仍成立
  const SK=strokeOf(st),useStrokeAdj=!SK.insufficient&&(SK.fromField||figs.length<2);
  const hits=[];let nT1=0;const gBm={};
  for(const k of MS)for(const g of groups){
    const bm=boards.map(b=>{if(isOff(k)&&alB.has(b))return NaN;const rs=(idx[b]||{})[g]||[],v=rs.map(r=>r[k]).filter(v=>v!=null);if(!v.length)return NaN;const fa=figAdj[k]&&rs[0]&&rs[0].figure!=null?figAdj[k][rs[0].figure]||0:0;return mean(v)-fa});
    (gBm[k]=gBm[k]||{})[g]=bm;
    // 門檻依該 cell 的有效板數校準（M-19）：每次檢定誤報 2(1−Φ(3.5))，大效果門檻每次 1e-6
    const vals=bm.filter(isFinite);if(vals.length<5)continue;const{m,s}=robust(vals),sp=spanOf(k),n=vals.length,zT=robZThr(n),zB=robZBig(n);
    let sameStChk=null;
    if(useStrokeAdj&&!isOff(k)){
      const v0=[],v1=[];bm.forEach((v,i)=>{if(!isFinite(v))return;if(SK.cls[i]===0)v0.push(v);else if(SK.cls[i]===1)v1.push(v)});
      if(v0.length>=4&&v1.length>=4){const wt=welch(v0,v1);if(wt&&isFinite(wt.p)&&wt.p<0.01)sameStChk=[robust(v0),robust(v1)]}
    }
    bm.forEach((v,i)=>{if(!isFinite(v))return;nT1++;const z=(v-m)/s,d=v-m,ex=excess(g,boards[i]);
      if(Math.abs(z)>=zT&&(!isFinite(sp)||Math.abs(d)>=sp*.08)&&(Math.abs(z)>=zB||ex>=3)){
        if(sameStChk&&(SK.cls[i]===0||SK.cls[i]===1)){const rS=sameStChk[SK.cls[i]];if(rS&&isFinite(rS.s)&&rS.s>0&&Math.abs((v-rS.m)/rS.s)<3.5)return}
        hits.push({k,g,b:boards[i],z,d,v,m,ex,n})}})}
  /* 整板一致偏移：除「≥60% 群組各自達門檻」外，已有 ≥2 個同向群組命中、整板偏移（各群組先減去該群組各板中位數，再依焊墊數加權平均）跨板穩健 z 達校準門檻，
     且 ≥80% 焊墊所在群組同向時，也視為整板現象，不拆成多張單板×群組卡。小群組雜訊大、單獨難達門檻，只數群組會漏判（2026-11-19：B03 面積 58 群組 57 個同向偏低，僅 15 個單獨達門檻，拆成 15 張卡） */
  const WB={},nk=(b,g,k)=>{let n=0;for(const r of (idx[b]||{})[g]||[])if(r[k]!=null)n++;return n};
  const wbOf=k=>{if(WB[k])return WB[k];const gm={},dev=boards.map(()=>0),wt=boards.map(()=>0);
    for(const g of groups){const bm=gBm[k]&&gBm[k][g];if(!bm)continue;const vals=bm.filter(isFinite);if(vals.length<5)continue;const m0=med(vals);gm[g]=m0;
      bm.forEach((v,i)=>{if(!isFinite(v))return;const n=nk(boards[i],g,k);dev[i]+=n*(v-m0);wt[i]+=n})}
    const d=dev.map((x,i)=>wt[i]>0?x/wt[i]:NaN),vals=d.filter(isFinite);
    return WB[k]={gm,d,rz:vals.length>=5?robust(vals):null,n:vals.length}};
  const coherentOf=(b,k,hk)=>{if(hk.length<2||!(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))return false;
    const W=wbOf(k),bi=boards.indexOf(b),sgn=Math.sign(hk[0].d);if(!W.rz||!(W.rz.s>0)||!isFinite(W.d[bi]))return false;
    const z=(W.d[bi]-W.rz.m)/W.rz.s;if(Math.sign(z)!==sgn||Math.abs(z)<robZThr(W.n))return false;
    let agree=0,tot=0;for(const g of Object.keys(W.gm)){const v=gBm[k][g][bi];if(!isFinite(v))continue;const n=nk(b,g,k);tot+=n;if(Math.sign(v-W.gm[g])===sgn)agree+=n}
    return tot>0&&agree/tot>=.8};
  // D-30 孤立極端焊墊：候選掃描與 (a) 板級現象排除（先於單板卡組裝：≤2 個候選移除該值重判，>2 個一律視為板級現象）
  const ISO={cells:[],cands:[],explained:[],left:[]};
  {for(const k of MS){const s=isoScan(R,st,k,gIdx);ISO.cells.push(...s.cells);ISO.cands.push(...s.cands)}
    const wholeOf=(b,k)=>{const hk=hits.filter(h=>h.b===b&&h.k===k),gs=groups.filter(g=>((idx[b]||{})[g]||[]).some(r=>r[k]!=null));return(hk.length>=Math.max(2,Math.ceil(gs.length*.6))&&(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))||coherentOf(b,k,hk)};
    const hitNow=(b,g,k,excl)=>{const bmv=gBm[k][g].slice(),bi=boards.indexOf(b);
      let rs=(idx[b]||{})[g]||[];if(excl.size)rs=rs.filter(r=>!excl.has(r));const rv=rs.map(r=>r[k]).filter(v=>v!=null);
      const fa=figAdj[k]&&rs[0]&&rs[0].figure!=null?figAdj[k][rs[0].figure]||0:0;
      bmv[bi]=rv.length?mean(rv)-fa:NaN;
      const vals=bmv.filter(isFinite);if(vals.length<5)return null;const{m,s}=robust(vals),sp=spanOf(k),v=bmv[bi],n=vals.length;if(!isFinite(v))return null;
      const z=(v-m)/s,d=v-m,dgv=dg[g].slice();dgv[bi]=rs.filter(bad).length;const ex=dgv[bi]-med(dgv);
      return(Math.abs(z)>=robZThr(n)&&(!isFinite(sp)||Math.abs(d)>=sp*.08)&&(Math.abs(z)>=robZBig(n)||ex>=3))?{k,g,b,z,d,v,m,ex,n}:null};
    const grp=new Map();for(const c of ISO.cands){const key=c.r.board+"\u0001"+c.g+"\u0001"+c.k;let a=grp.get(key);if(!a)grp.set(key,a=[]);a.push(c)}
    for(const Cs of grp.values()){const b=Cs[0].r.board,g=Cs[0].g,k=Cs[0].k,hi=hits.findIndex(h=>h.b===b&&h.g===g&&h.k===k),wh=wholeOf(b,k);
      if(hi<0&&!wh){ISO.left.push(...Cs);continue}
      if(Cs.length>2||hi<0){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}
      const h2=hitNow(b,g,k,new Set(Cs.map(c=>c.r)));
      if(!wh){if(h2){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}hits.splice(hi,1);ISO.left.push(...Cs);continue}
      hits.splice(hi,1);if(h2)hits.push(h2);
      if(wholeOf(b,k)){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}
      ISO.left.push(...Cs)}}
  // 輔助：從板×群組列中找出指定量測項目組的超規焊墊（依偏離排序，供 8.0 單板卡欄位與事實列使用）
  const oosPadsInfo=(rs,ks)=>{const items=[];
    for(const r of rs)for(const k of ks){const sp=specFor(r,k,st),x=r[k];if(x==null||!isFinite(x)||!sp)continue;
      const denom=hasTwoSpec(sp)?(sp.usl-sp.lsl||1):(Math.abs(hasLsl(sp)?sp.lsl:sp.usl)||1);
      if(hasLsl(sp)&&x<sp.lsl)items.push({r,pad:r.pad,k,x,lim:`LSL ${f(sp.lsl,0)}`,sp,dev:(sp.lsl-x)/denom});
      else if(hasUsl(sp)&&x>sp.usl)items.push({r,pad:r.pad,k,x,lim:`USL ${f(sp.usl,0)}`,sp,dev:(x-sp.usl)/denom})}
    items.sort((a,b)=>b.dev-a.dev);
    const seen=new Set(),uItems=[];for(const it of items)if(!seen.has(it.pad+"|"+it.k)){seen.add(it.pad+"|"+it.k);uItems.push(it)}
    return uItems};
  const byB={};hits.forEach(h=>(byB[h.b]=byB[h.b]||[]).push(h));
  for(const b of boards.filter(b=>byB[b])){const hs=byB[b],whole=new Set();
    for(const k of MS){const hk=hs.filter(h=>h.k===k),gs=groups.filter(g=>((idx[b]||{})[g]||[]).some(r=>r[k]!=null));
      if((hk.length>=Math.max(2,Math.ceil(gs.length*.6))&&(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))||coherentOf(b,k,hk))whole.add(k)}
    if(whole.size){const ks=[...whole],hk=hs.filter(h=>whole.has(h.k)),bRs=boardRows(b),nd=dOf(b),off=ks.every(isOff),zmax=Math.max(...hk.map(h=>Math.abs(h.z)));
      const oos=oosPadsInfo(bRs,ks),expP=ISO.explained.filter(e=>e.b===b&&whole.has(e.k)).map(e=>`${e.b}/${e.c.r.pad}`);
      const padList=oos.length?topList([...new Set(oos.map(o=>o.pad))],10):`整板焊墊（${bRs.length} 個，無單點超規）`;
      const obsList=oos.length?topList(oos.map(o=>`${o.pad} ${ks.length>1?lab(o.k)+" ":""}${f(o.x,1)}`),10):ks.map(k=>{const x=hk.filter(h=>h.k===k);return`${lab(k)}平均差 ${sgn(mean(x.map(h=>h.d)))}${f(mean(x.map(h=>h.d)),1)} ${u(k)}`}).join("; ");
      const limList=oos.length?topList([...new Set(oos.map(o=>`${ks.length>1?lab(o.k)+" ":""}${o.lim} ${u(o.k)}`))],10):ks.map(k=>{const sp=st.specs[k];return sp&&hasAnySpec(sp)?`${lab(k)} 規格 ${fmtSpecSpan(sp,0)} ${u(k)}`:"穩健 |z| ≥ 校準門檻"}).join("; ");
      const oosFact=oos.length?[`超規焊墊：${oos.slice(0,10).map(o=>`${o.pad}（${f(o.x,1)} vs ${o.lim} ${u(o.k)}）`).join("、")}${oos.length>10?` 等另 ${oos.length-10} 個`:""}`]:[];
      /* 嚴重只看偏移的量測項目（ks）的超規焊墊：板上其他項目或其他位置的不良與這次偏移無關，不可把整板卡升為嚴重 */
      const noos=new Set(oos.map(o=>o.r)).size,hz=hk.reduce((a,h)=>Math.abs(h.z)>Math.abs(a.z)?h:a);
      add({lv:noos?"ng":"warn",cat:"單板異常", /* 規格內的整板偏移不論 z 多大都只到警示 */sig:{t:"board",b,ks,off,nd,noos,d:Object.fromEntries(ks.map(k=>[k,mean(hk.filter(h=>h.k===k).map(h=>h.d))]))},title:`${b} 整片板${ks.map(lab).join("、")}偏移`,ents:["b:"+b],score:zmax+noos*.3,
        rule_id:"穩健 z 校準門檻（整板異常）",rule_name:`≥60% 元件群組同向偏離其他板中位數（|z| ≥ ${f(robZThr(hz.n),2)}（${hz.n} 板校準）且差 ≥8% 規格寬），或 ≥2 個群組同向達門檻、整板加權偏移達校準門檻且 ≥80% 焊墊所在群組同向；偏移的量測項目有超規焊墊才判嚴重`,metric:ks.map(lab).join("; "),
        boards:b,subboard:subOf(bRs),group:topList([...new Set(hk.map(h=>h.g))],10),refdes:refOf(oos.length?oos.map(o=>o.r):bRs),
        pads:padList,observed:obsList,limit:limList,z:`最大 |z| = ${f(zmax,2)}`,p:`${robZpTxt(hz.n,hz.z)}（${hz.n} 板校準，單次檢定）`,
        explained_pads:[...new Set(expP)],
        facts:ks.map(k=>{const x=hk.filter(h=>h.k===k),d=mean(x.map(h=>h.d));return`${lab(k)}：${x.length} 個元件群組同向偏移，平均差 ${sgn(d)}${f(d,1)} ${u(k)}（穩健 z 最大 ${f(Math.max(...x.map(h=>Math.abs(h.z))),1)}）`}).concat([`本板不良焊墊 ${nd} 個（全部量測項目），其中${ks.map(lab).join("、")}超規 ${noos} 個${pOut.has(b)?"，P′ 圖越界":""}`],oosFact),
        cause:off?"PCB 定位、Mark 點辨識或印刷機對位補償異常（整板平移）":"該板印刷條件與其他板不同：換錫膏、停機後首片、擦拭後首片或支撐異常",conf:off?"高":"中",action:off?ACT.board_off:ACT.board_sh,
        ev:evSeries(ks[0],null,[b]),go:{tab:"sim3d",board:b,metric:ks[0],group:"ALL"}})}
    const loc={};hs.filter(h=>!whole.has(h.k)).forEach(h=>(loc[h.g]=loc[h.g]||[]).push(h));
    for(const g of Object.keys(loc)){const hk=loc[g],ks=hk.map(h=>h.k),rs=(idx[b]||{})[g]||[],nd=rs.filter(bad).length,zmax=Math.max(...hk.map(h=>Math.abs(h.z)));
      const pa=h=>h.k==="volume"||h.k==="area",low=hk.some(h=>pa(h)&&h.d<0),high=hk.some(h=>pa(h)&&h.d>0),off=hk.every(h=>isOff(h.k));
      const oos=oosPadsInfo(rs,ks),expP=ISO.explained.filter(e=>e.b===b&&e.g===g&&ks.includes(e.k)).map(e=>`${e.b}/${e.c.r.pad}`);
      const padList=oos.length?topList([...new Set(oos.map(o=>o.pad))],10):topList(rs.map(r=>r.pad),10);
      const obsList=oos.length?topList(oos.map(o=>`${o.pad} ${ks.length>1?lab(o.k)+" ":""}${f(o.x,1)}`),10):hk.map(h=>`${lab(h.k)}平均 ${f(h.v,1)} ${u(h.k)}`).join("; ");
      const limList=oos.length?topList([...new Set(oos.map(o=>`${ks.length>1?lab(o.k)+" ":""}${o.lim}`))],10):hk.map(h=>{const sp=specOfGroup(st,g,h.k);return sp&&hasAnySpec(sp)?`${lab(h.k)} 規格 ${fmtSpecSpan(sp,0)} ${u(h.k)}`:`穩健 |z| ≥ ${f(robZThr(h.n),2)}（${h.n} 板校準）`}).join("; ");
      const oosFact=oos.length?[`超規焊墊：${oos.slice(0,10).map(o=>`${o.pad}（${f(o.x,1)} vs ${o.lim} ${u(o.k)}）`).join("、")}${oos.length>10?` 等另 ${oos.length-10} 個`:""}`]:[];
      /* 嚴重需有偏移量測項目（ks）的超規焊墊：|z| 再大，該區這些項目都在規格內就只到警示；同區其他項目的不良與這次偏移無關。
         原本的 |z| ≥ 6 同樣是常態漸近值，改用校準後的大效果門檻（不低於 6） */
      const noos=new Set(oos.map(o=>o.r)).size,hz=hk.reduce((a,h)=>Math.abs(h.z)>Math.abs(a.z)?h:a);
      const lvLocal=(noos>=2&&hk.some(h=>h.ex>=3))||(noos>=1&&hk.some(h=>Math.abs(h.z)>=robZBig(h.n,6)))?"ng":"warn";
      add({lv:lvLocal,cat:"單板異常",sig:{t:"local",b,g,ks,low,high,off,nd,noos,d:Object.fromEntries(hk.map(h=>[h.k,h.d]))},title:`${b} 的 ${g}：${hk.map(h=>lab(h.k)+(h.d<0?"偏低":"偏高")).join("、")}`,ents:["b:"+b,"g:"+g],score:zmax+noos*.3,
        rule_id:"穩健 z 校準門檻（單板異常）",rule_name:`單板×元件群組平均偏離其他板中位數（|z| ≥ ${f(robZThr(hz.n),2)}（${hz.n} 板校準）、差 ≥8% 規格寬，且 |z| ≥ ${f(robZBig(hz.n),2)} 或超額不良 ≥3；偏移的量測項目有超規焊墊才判嚴重）`,metric:ks.map(lab).join("; "),
        boards:b,subboard:subOf(rs),group:g,refdes:refOf(oos.length?oos.map(o=>o.r):rs),
        pads:padList,observed:obsList,limit:limList,z:hk.map(h=>`${lab(h.k)} z=${f(h.z,2)}`).join("; "),p:`${robZpTxt(hz.n,hz.z)}（${hz.n} 板校準，單次檢定）`,
        explained_pads:[...new Set(expP)],
        facts:hk.map(h=>`${lab(h.k)} 平均 ${f(h.v,1)} ${u(h.k)}，其他板中位數 ${f(h.m,1)}（差 ${sgn(h.d)}${f(h.d,1)}，穩健 z = ${f(h.z,1)}）`).concat([`該區不良焊墊 ${nd} / ${rs.length} 個（全部量測項目），其中${ks.map(lab).join("、")}超規 ${noos} 個${pOut.has(b)?"；本板 P′ 圖越界":""}`],oosFact),
        cause:off?"局部 PCB 漲縮或鋼板開孔位置偏差":low?"該區開孔堵塞、鋼板底面殘錫或擦拭不足；只出現在這片板，屬突發":high?"鋼板與 PCB 局部密合不良（支撐不足、鋼板變形）造成溢錫":"刮刀局部壓力或錫膏滾動異常",conf:low&&noos?"中":"低",action:off?ACT.local_off:low?ACT.local_low:high?ACT.local_high:ACT.local_other,
        ev:evSeries(hk[0].k,g,[b]),go:{tab:"sim3d",board:b,metric:hk[0].k,group:"ALL"}})}}

  stage(3,"系統性問題");
  // 2. 系統性問題：元件群組整體能力不足 / 個別焊墊位置長期偏離（焊墊位置穩健 Cpk，排除單板突發，D-62、N7-5）
  const gPads={};for(const g of groups){const pads={};(gIdx[g]||[]).forEach(r=>{const p=pads[r.pad]||(pads[r.pad]={r,rows:[]});p.rows.push(r)});gPads[g]=Object.values(pads).filter(p=>p.rows.length>=5)}
  for(const k of MS)for(const g of groups){
    const sp=capSp(g,k);
    if(!sp||!hasAnySpec(sp)||(hasTwoSpec(sp)&&!(sp.usl>sp.lsl)))continue;
    const P=gPads[g].map(p=>{
      const spP=specFor(p.r,k,st);
      if(!spP||!hasAnySpec(spP)||(hasTwoSpec(spP)&&!(spP.usl>spP.lsl)))return null;
      const vals=p.rows.map(r=>r[k]).filter(v=>v!=null);
      if(vals.length<5)return null;
      const{m,s}=robust(vals);
      return{pad:p.r.pad,r:p.r,n:vals.length,m,s,cpk:calcCpkVal(m,s,spP)};
    }).filter(p=>p&&isFinite(p.cpk));
    if(P.length<2)continue;const mc=med(P.map(p=>p.cpk));
    if(mc<1){
      const mcFmt=mc>=0.995&&mc<1?f(mc,3):f(mc);
      const worstP=[...P].sort((a,b)=>a.cpk-b.cpk),cc=capCells.find(c=>c.k===k&&c.g===g),nB=P[0]?P[0].n:nb;
      const limStr=`規格 ${fmtSpecSpan(sp,0)} ${u(k)}${k==="hpct"&&st.step&&st.step.on?"（依區域厚度）":""}`;
      const padDetails=worstP.slice(0,10).map(p=>`${p.pad}（中位數 ${f(p.m,1)} ${u(k)}，穩健 Cpk ${p.cpk>=0.995&&p.cpk<1?f(p.cpk,3):f(p.cpk)}）`).join("、")+(worstP.length>10?` 等另 ${worstP.length-10} 個`:"");
      const capCmp=cc?`能力頁 Cpk（板×群組合併 σ）${f(cc.cpk)}（n = ${cc.n}；前者先對每個焊墊位置跨板取中位數與 MAD 再取中位數以排除單板突發與位置間設計差，後者以板×群組組內合併標準差衡量群組整體能力）`:`能力頁 Cpk（板×群組合併 σ）不適用（n < 10）`;
      const refVal=specTgtFallback(sp,hasLsl(sp)&&!hasUsl(sp)?sp.lsl:sp.usl);
      const ruleFormula=hasTwoSpec(sp)?"min(USL−中位數, 中位數−LSL)/(3×1.4826×MAD)":hasLsl(sp)?"(中位數−LSL)/(3×1.4826×MAD)":"(USL−中位數)/(3×1.4826×MAD)";
      add({lv:mc<.67?"ng":"warn",cat:"系統性能力",sig:{t:"sys",g,k,lowSide:med(P.map(p=>p.m))<refVal},title:`${g} ${lab(k)}：焊墊位置穩健 Cpk（中位數）${mcFmt}`,ents:["g:"+g],score:2+(1-mc)*4,
        rule_id:"焊墊位置穩健 Cpk<1.00",rule_name:`每個焊墊位置跨 ${nB} 板：${ruleFormula}，${P.length} 個焊墊位置取中位數 < 1.00`,metric:lab(k),
        boards:"全部板",subboard:subOf(gIdx[g]||[]),group:g,refdes:refOf(worstP.map(p=>p.r)),
        pads:topList(worstP.map(p=>p.pad),10),
        observed:`焊墊位置穩健 Cpk（中位數）${mcFmt}；群組中位數 ${f(med(P.map(p=>p.m)),1)} ${u(k)}`,
        limit:limStr,z:`等效 ${f(3*mc,2)}σ`,p:"不適用（能力指標）",
        facts:[
          `全部板（${nb} 片）：${P.length} 個焊墊位置中 ${P.filter(p=>p.cpk<1).length} 個焊墊位置穩健 Cpk < 1.00；最差位置：${padDetails}`,
          `群組中位數 ${f(med(P.map(p=>p.m)),1)} ${u(k)}，${limStr}`,
          `定義：每個焊墊位置跨 ${nB} 板計算 ${ruleFormula}，${P.length} 個焊墊位置取中位數 = ${f(mc)}；${capCmp}`
        ],
        cause:k==="volume"||k==="area"?"每片板都會發生的系統性問題：開孔設計（面積比）、孔壁品質或錫膏粒徑不適合此元件":isOff(k)?"系統性對位偏差：鋼板開孔或焊墊座標設計偏移":"鋼板厚度或刮刀參數不適合此元件",conf:"中",action:k==="volume"||k==="area"?ACT.sys_va:isOff(k)?ACT.sys_off:ACT.sys_h,
        ev:evBars(`各元件群組${lab(k)}中位數`,groups,grpMed(k),[groups.indexOf(g)],u(k),[sp.lsl,sp.usl].filter(isNumLim)),go:{tab:"capability",group:g,metric:k}})}
    else{const{m:cm,s:cs}=robust(P.map(p=>p.m)),out=P.filter(p=>p.cpk<1&&Math.abs((p.m-cm)/cs)>=4&&Math.abs(p.m-cm)>=(spanOf(k)||0)*.12).sort((a,b)=>a.cpk-b.cpk);
      if(out.length){const limStr=`規格 ${fmtSpecSpan(sp,0)} ${u(k)}（同群組中位數 ${f(cm,1)} ${u(k)}）`;
        add({lv:out.some(p=>p.cpk<.67)?"ng":"warn",cat:"焊墊位置",sig:{t:"pad",g,k,pads:out.map(p=>p.pad)},title:`${g} 有 ${out.length} 個焊墊位置的${lab(k)}長期偏離`,ents:["g:"+g,...out.map(p=>"p:"+p.pad)],score:2+out.length*.3,
          rule_id:"焊墊位置長期偏離（穩健 Cpk<1.00 且 |z|≥4）",rule_name:"個別焊墊位置跨板穩健 Cpk < 1.00 且偏離同群組中位數 |z| ≥ 4、差 ≥ 12% 規格寬",metric:lab(k),
          boards:"全部板",subboard:subOf(out.map(p=>p.r)),group:g,refdes:refOf(out.map(p=>p.r)),
          pads:topList(out.map(p=>p.pad),10),
          observed:topList(out.map(p=>`${p.pad} 中位數 ${f(p.m,1)}（穩健 Cpk ${f(p.cpk)}）`),10),
          limit:limStr,z:topList(out.map(p=>`${p.pad} z=${f((p.m-cm)/cs,1)}`),10),p:"不適用（穩健位置檢定）",
          facts:out.slice(0,10).map(p=>`${p.pad}（全部板）：中位數 ${f(p.m,1)} ${u(k)}（同群組中位 ${f(cm,1)}，規格 ${fmtSpecSpan(sp,0)} ${u(k)}），焊墊位置穩健 Cpk ${f(p.cpk)}`),
          cause:"該位置開孔個別問題（孔壁毛邊、局部堵塞、開孔尺寸誤差）或焊墊設計差異，每片板都會重複",conf:"中",action:ACT.pad,
          ev:evBars(`${g} 各焊墊位置${lab(k)}中位數`,P.map(p=>p.pad),P.map(p=>p.m),out.map(o=>P.indexOf(o)),u(k),[cm]),go:{tab:"control",chart:"imr",pad:out[0].pad,metric:k,group:"ALL"}})}}}

  stage(4,"持續漂移");
  // 3. 持續漂移：CUSUM（板平均先縮尾，避免單板突發觸發），回推變化起點
  for(const k of MS){const bm=boardMeans(k);if(nb<8||bm.some(v=>!isFinite(v)))continue;
    const w=winsor(bm),mr=w.slice(1).map((v,i)=>Math.abs(v-w[i])),sB=mean(mr)/1.128,mu=mean(w);if(!(sB>0))continue;
    let cp=0,cm=0;const cps=[],cms=[];
    for(let i=0;i<nb;i++){const z=(w[i]-mu)/sB;cp=Math.max(0,z-.5+cp);cm=Math.max(0,-z-.5+cm);cps.push(cp);cms.push(cm)}
    // 上、下兩個方向各自找第一次越過 h 的板並回推起點；以整批平均為基準時，後段上升會讓前段看起來「偏低」，起點在第 1 片的那一側不是變化點，改看另一側
    const cand=[[1,cps],[-1,cms]].map(([dr,arr])=>{const fi=arr.findIndex(v=>v>5);if(fi<0)return null;let s=fi;while(s>0&&arr[s-1]>0)s--;
      const af=w.slice(s),bf=w.slice(0,s);if(af.length<2||bf.length<3)return null;const tt=welch(af,bf),dd=mean(af)-mean(bf);if(!tt||tt.p>=.01||Math.abs(dd)<(spanOf(k)||0)*.03||Math.sign(dd)!==dr)return null;return{dir:dr,first:fi,s0:s,after:af,before:bf,t:tt,d:dd}}).filter(Boolean).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d));
    if(!cand.length)continue;const{dir,first,s0,after,before,t,d}=cand[0];
    const bRange=fmtBoards(Array.from({length:nb-s0},(_,i)=>s0+i)),cPeak=Math.max(...(dir>0?cps:cms).slice(s0));
    add({lv:Math.abs(d)>=(spanOf(k)||1e9)*.08||(t&&t.p<.001)?"ng":"warn",cat:"趨勢漂移",sig:{t:"drift",k,dir,b:boards[s0],s0},title:`${lab(k)}自 ${boards[s0]} 起持續${dir>0?"上升":"下降"}`,ents:["drift:"+boards[s0]],score:3+Math.abs(d)/sB*.3,
      rule_id:"CUSUM h=5",rule_name:"表格式 CUSUM（k=0.5σ, h=5σ）越界且前後段 Welch t p<0.01",metric:lab(k),
      boards:bRange,subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`${boards[s0]} 起平均 ${f(mean(after),1)} vs 之前 ${f(mean(before),1)} ${u(k)}（差 ${sgn(d)}${f(d,1)}）`,
      limit:`CUSUM 決策界限 h = 5.00σ（σ̂ = ${f(sB,2)} ${u(k)}）`,
      z:`CUSUM 峰值 ${f(cPeak,2)}σ（平均位移 ${sgn(d/sB)}${f(d/sB,2)}σ）`,p:t?(t.p<.001?"< 0.001":f(t.p,4)):"不適用",
      facts:[`${bRange}（${after.length} 片板，全部焊墊）平均 ${f(mean(after),1)} ${u(k)}，之前 ${f(mean(before),1)}（差 ${sgn(d)}${f(d,1)}${t?`，p ${t.p<.001?"< 0.001":"= "+f(t.p,3)}`:""}）`,`CUSUM 於 ${boards[first]} 超過決策界限 h = 5σ（σ 取自板平均移動全距 ${f(sB,2)} ${u(k)}）`],
      cause:isOff(k)?"印刷機對位逐漸飄移或 PCB 批次漲縮差異":dir<0?"錫膏乾化或滾動量不足、刮刀壓力衰減、開孔逐漸堵塞；請對照加錫膏與擦拭時間點":"加入新錫膏後黏度改變、刮刀壓力上升或擦拭後殘錫",conf:"中",action:isOff(k)?ACT.drift_off:dir<0?ACT.drift_dn:ACT.drift_up,
      ev:evSeries(k,null,boards.slice(s0),`各板實測平均${lab(k)}（自 ${boards[s0]} 起標示）`,bm,s0),go:{tab:"control",chart:"cusum",metric:k,group:"ALL"}})}

  // M-09 重複犯焊墊（≥k 片板不良，預設 k=3）
  {const badByPad=new Map();
    for(const r of R){if(bad(r)){
      let pEntry=badByPad.get(r.pad);
      if(!pEntry)badByPad.set(r.pad,pEntry={pad:r.pad,refdes:r.comp||r.refdes,group:r.group,r,boards:new Set(),rows:[]});
      pEntry.boards.add(r.board);pEntry.rows.push(r);
    }}
    const offenders=[];
    for(const entry of badByPad.values()){
      if(entry.boards.size>=3)offenders.push({pad:entry.pad,refdes:entry.refdes,group:entry.group,r:entry.r,boards:[...entry.boards].sort(),count:entry.boards.size,rows:entry.rows});
    }
    if(offenders.length){
      offenders.sort((a,b)=>b.count-a.count);
      const sysGroupSet=new Set(F.filter(x=>x.sig&&x.sig.t==="sys").map(x=>x.sig.g));
      const padCoveredSet=new Set(F.filter(x=>x.sig&&x.sig.t==="pad").flatMap(x=>x.sig.pads||[]));
      const localOnly=offenders.filter(o=>!sysGroupSet.has(o.group)&&!padCoveredSet.has(o.pad));
      const sysCovered=offenders.filter(o=>sysGroupSet.has(o.group)||padCoveredSet.has(o.pad));
      if(localOnly.length)offenders.splice(0,offenders.length,...localOnly,...sysCovered);
      let highCnt=0,lowCnt=0,offCnt=0;
      const allOffRows=[];
      for(const o of offenders)for(const r of o.rows){
        allOffRows.push(r);
        for(const mk of MS){
          const x=r[mk],sp=specFor(r,mk,st);if(x==null||!isFinite(x)||!sp)continue;
          const isH=hasUsl(sp)&&x>sp.usl,isL=hasLsl(sp)&&x<sp.lsl;
          if(!isH&&!isL)continue;
          if(isOff(mk))offCnt++;else if(isH)highCnt++;else lowCnt++;
        }
      }
      const allOffBoards=[...new Set(offenders.flatMap(o=>o.boards))].sort();
      const topOffStr=offenders.slice(0,3).map(o=>`${o.pad}（${o.count} 片板）`).join("、");
      let dirTitle,dirCause;
      if(highCnt>lowCnt*2&&highCnt>=offCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以過高／溢錫為主），疑似鋼板開孔偏大、印刷壓力過大或支撐不足`;
        dirCause=`以高於 USL 為主（高於 USL ${highCnt} 筆 vs 低於 LSL ${lowCnt} 筆）：疑似鋼板開孔偏大／階梯區偏厚、刮刀壓力過大、PCB 局部支撐不足使鋼板貼合不良或拉尖溢錫，非開孔堵塞所致`;
      }else if(lowCnt>highCnt*2&&lowCnt>=offCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以少錫／偏低為主），疑似鋼板開孔局部磨損、堵塞或擦拭不足`;
        dirCause=`以低於 LSL 為主（低於 LSL ${lowCnt} 筆 vs 高於 USL ${highCnt} 筆）：鋼板開孔局部磨損／堵塞、孔壁殘錫或該處 PCB 支撐不足（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }else if(offCnt>highCnt+lowCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以位置偏移為主），疑似局部開孔位置偏移或張力不均`;
        dirCause=`以位置偏移為主（偏移 ${offCnt} 筆）：鋼板局部開孔偏移、張力局部衰減或 PCB 局部變形（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }else{
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（高於 USL ${highCnt}／低於 LSL ${lowCnt}${offCnt?`／偏移 ${offCnt}`:""}）`;
        dirCause=`多方向不良並存：高於 USL 處檢討鋼板開孔偏大／溢錫／密合不良，低於 LSL 處檢討開孔堵塞／殘錫，偏移處檢討局部對位（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }
      const repFacts=[];
      if(sysCovered.length>0)repFacts.push(`純局部重複不良（未歸屬系統性／焊墊位置卡）：${localOnly.length} 個；另 ${sysCovered.length} 個已屬系統性能力或焊墊位置卡群組（${topList([...new Set(sysCovered.map(o=>o.group))],6)}）`);
      repFacts.push(`超規方向統計：高於 USL ${highCnt} 筆、低於 LSL ${lowCnt} 筆${offCnt?`、偏移超規 ${offCnt} 筆`:""}`);
      repFacts.push(...offenders.slice(0,10).map(o=>`焊墊 ${o.pad}（${o.group}${sysGroupSet.has(o.group)||padCoveredSet.has(o.pad)?"；屬系統／焊墊位置卡":""}）於 ${o.boards.length} 片板不良：${o.boards.join(", ")}`));
      add({
        lv:"ng",cat:"重複犯焊墊",sig:{t:"repeated",pads:offenders.map(o=>o.pad),padObjs:offenders,highCnt,lowCnt,offCnt},
        title:dirTitle,
        ents:offenders.map(o=>"p:"+o.pad),score:3.8+Math.min(2,offenders.length*0.2),
        rule_id:"跨板重複不良焊墊（M-09）",rule_name:"同一焊墊在 ≥ 3 片板發生不良（依規格判定）",metric:"全部量測項目",
        boards:topList(allOffBoards,10),subboard:subOf(allOffRows),
        group:topList([...new Set(offenders.map(o=>o.group))],10),
        refdes:topList([...new Set(offenders.map(o=>o.refdes).filter(Boolean))],10),
        pads:topList(offenders.map(o=>o.pad),10),
        observed:`${offenders.length} 個焊墊於 ≥ 3 片板出現不良${sysCovered.length?`（純局部 ${localOnly.length}／系統或位置群組 ${sysCovered.length}）`:""}（最嚴重：${topOffStr}）`,
        limit:"同一焊墊不良板數 < 3",z:"不適用",p:"不適用",
        facts:repFacts,
        cause:dirCause,conf:"中",action:ACT.repeated,
        ev:evBars(`重複不良板數（前 10 焊墊）`,offenders.slice(0,10).map(o=>o.pad),offenders.slice(0,10).map(o=>o.count),[0,1,2],"板",[3]),go:{tab:"issues",pad:offenders[0].pad}
      });
    }
  }

  // D-30 孤立極端焊墊：(b) 系統性／焊墊位置卡排除 → (c) 趨勢漂移卡排除 → 剩餘候選依 6.1 超規數 Poisson 檢定組裝卡片
  {const sysCards=F.filter(x=>x.sig&&x.sig.t==="sys"),padCards=F.filter(x=>x.sig&&x.sig.t==="pad"),driftCards=F.filter(x=>x.sig&&x.sig.t==="drift"),repCards=F.filter(x=>x.sig&&x.sig.t==="repeated");
    const rem=[];
    for(const c of ISO.left){const tag=`${c.r.board}/${c.r.pad}`;
      // (b) 同項目、該群組有系統性能力卡且 |z|<5；或同／跨項目（跨項目須 |zSelf|<5）同一焊墊有焊墊位置長期偏離卡；或同一焊墊有 M-09 重複犯焊墊卡
      const sc2=Math.abs(c.z)<5?sysCards.find(x=>x.sig.k===c.k&&x.sig.g===c.g):null;
      if(sc2){if(!sc2.explained_pads.includes(tag))sc2.explained_pads.push(tag);continue}
      const zPadChk=c.zSelf!=null&&isFinite(c.zSelf)?Math.abs(c.zSelf):Math.abs(c.z);
      const pc=padCards.find(x=>x.sig.pads&&x.sig.pads.includes(c.r.pad)&&(x.sig.k===c.k||zPadChk<5));
      if(pc){if(!pc.explained_pads.includes(tag))pc.explained_pads.push(tag);continue}
      const rc=repCards.find(x=>x.sig.pads&&x.sig.pads.includes(c.r.pad));
      if(rc){if(!rc.explained_pads.includes(tag))rc.explained_pads.push(tag);continue}
      // (c) 同項目有涵蓋該板的趨勢／漂移卡，偏離方向與趨勢相同，且 |z|<5
      const bi=boards.indexOf(c.r.board),dev=c.x-c.S.m;
      const dc=Math.abs(c.z)<5?driftCards.find(x=>x.sig.k===c.k&&bi>=x.sig.s0&&Math.sign(dev)===x.sig.dir):null;
      if(dc){if(!dc.explained_pads.includes(tag))dc.explained_pads.push(tag);continue}
      rem.push(c)}
    const C=Math.max(1,ISO.cells.length),thr=0.01/C,gr=genRow(nb);
    const faNote=gr?`預期誤報：穩定製程下約 ${gr.over?"≥ ":""}${f(gr.iso_z5_rate*100,1)}% 的資料集會出現至少一筆只靠 |z|≥5 的候選（依 tools/gen-stable-table.json ${gr.nbUsed} 板模擬；本表以 116 焊墊、4 群組的範本模擬，您的資料為 ${nPads} 焊墊／${groups.length} 群組，僅供參考）`:"";
    for(const k of MS){const ks=rem.filter(c=>c.k===k);if(!ks.length)continue;
      // 每個元件群組×量測項目：λ = n_g × [Φ((LSL−median_g)/σ̂_g) + 1 − Φ((USL−median_g)/σ̂_g)]，P(Poisson(λ) ≥ k_oos) < 0.01 / C
      const cellSev=new Map(),cellP=new Map();
      for(const g of [...new Set(ks.map(c=>c.g))]){const oos=ks.filter(c=>c.g===g&&c.over);if(!oos.length){cellSev.set(g,"warn");continue}
        const S0=ks.find(c=>c.g===g).S,sp=specOfGroup(st,g,k);
        let tail=0;if(hasLsl(sp))tail+=Phi((sp.lsl-S0.m)/S0.sg);if(hasUsl(sp))tail+=1-Phi((sp.usl-S0.m)/S0.sg);
        const cell=ISO.cells.find(c=>c.g===g&&c.k===k),nG=cell?cell.n:R.filter(r=>r.group===g&&r[k]!=null).length;
        const lam=nG*tail,pv=poissonSf(oos.length,lam);cellP.set(g,{lam,pv,k:oos.length});
        cellSev.set(g,pv<thr?"ng":"warn")}
      ks.forEach(c=>{c.lv=c.over?cellSev.get(c.g):"warn";
        c.limStr=c.over?(hasLsl(c.sp)&&c.x<c.sp.lsl?`LSL ${f(c.sp.lsl,0)}`:`USL ${f(c.sp.usl,0)}`):`|z|≥5（群組中位 ${f(c.S.m,1)}）`;
        c.cmpStr=c.over?(hasLsl(c.sp)&&c.x<c.sp.lsl?`${f(c.x,1)} < LSL ${f(c.sp.lsl,0)}`:`${f(c.x,1)} > USL ${f(c.sp.usl,0)}`):`${f(c.x,1)}（群組中位 ${f(c.S.m,1)}）`});
      ks.sort((a,b)=>((a.lv==="ng")!==(b.lv==="ng")?(a.lv==="ng"?-1:1):Math.abs(b.z)-Math.abs(a.z)));   // 嚴重子項在前，同等級再依 |z|（括號不可省：=== 與 !== 同優先序、由左至右結合）
      const cardLv=ks.some(c=>c.lv==="ng")?"ng":"warn",zmax=Math.max(...ks.map(c=>Math.abs(c.z)));
      const bIdxs=[...new Set(ks.map(c=>boards.indexOf(c.r.board)).filter(i=>i>=0))],bStr=topList(bIdxs.map(i=>boards[i]),10);
      const gList=[...new Set(ks.map(c=>c.g))],ents=[...bIdxs.map(i=>"b:"+boards[i]),...gList.map(g=>"g:"+g),...ks.map(c=>"p:"+c.r.pad)];
      const rowFacts=ks.slice(0,10).map(c=>`${lab(k)}｜${c.r.board}｜${c.g}｜${c.r.pad}｜${c.cmpStr}｜z = ${f(c.z,2)}（${c.lv==="ng"?"嚴重":"警示"}）`);
      if(ks.length>10)rowFacts.push(`另 ${ks.length-10} 筆極端焊墊（共 ${ks.length} 筆）`);
      if(faNote)rowFacts.push(faNote);
      const pVals=[...cellP.entries()].map(([g,x])=>({g,...x})).sort((a,b)=>a.pv-b.pv);
      const pStr=pVals.length?topList(pVals.map(x=>`${x.g}: Poisson p=${x.pv<.0001?x.pv.toExponential(2):f(x.pv,4)}（λ=${x.lam<.001?x.lam.toExponential(2):f(x.lam,4)}, k=${x.k}, 門檻 ${thr<.0001?thr.toExponential(2):f(thr,4)}）`),10):"不適用（僅 |z|≥5 候選）";
      const uniqPads=[...new Set(ks.map(c=>c.r.pad))];
      add({lv:cardLv,cat:"孤立極端焊墊",sig:{t:"iso",k,boards:bIdxs.map(i=>boards[i]),pads:uniqPads,rows:ks},
        title:`${lab(k)}有 ${ks.length} 處孤立極端焊墊（${ks.slice(0,3).map(c=>`${c.r.board}/${c.r.pad}`).join("、")}${ks.length>3?"…":""}）`,
        ents:[...new Set(ents)],score:zmax+ks.length*.2,
        rule_id:"孤立極端焊墊（D-30）",rule_name:"超規或群組內穩健 |z|≥5 且達最小效果量（排除板級、系統性、焊墊位置與同向趨勢後）",metric:lab(k),
        boards:bStr,subboard:subOf(ks.map(c=>c.r)),group:topList(gList,10),refdes:refOf(ks.map(c=>c.r)),
        pads:topList(uniqPads,10),
        observed:topList(ks.map(c=>`${f(c.x,1)}`),10),
        limit:topList(ks.map(c=>c.limStr),10),
        z:topList(ks.map(c=>`${f(c.z,2)}`),10),
        p:pStr,
        facts:rowFacts,
        cause:"單一焊墊於單片板的突發異常（局部鋼板開孔偶發堵塞、錫膏團塊、焊墊異物或拉尖），未形成整區或跨板重複偏移",
        conf:cardLv==="ng"?"高":"中",action:ACT.iso,
        // 小圖畫事實清單列出的同一批焊墊（同順序）：板平均會稀釋單一焊墊，且只能畫一個群組，與跨群組的清單對不上
        ev:(()=>{const top=ks.slice(0,10),ref=[...new Set(top.filter(c=>c.over).map(c=>hasLsl(c.sp)&&c.x<c.sp.lsl?c.sp.lsl:c.sp.usl).filter(isFinite))];
          return{type:"bars",title:`各極端焊墊${lab(k)}實測值`,unit:u(k),labels:top.map(c=>`${c.r.board}/${c.r.pad}`),values:top.map(c=>c.x),ref,hi:top.map((c,i)=>c.lv===cardLv?i:-1).filter(i=>i>=0)}})(),
        go:{tab:"sim3d",board:ks[0].r.board,metric:k,group:"ALL"}})}}

  stage(5,"雙變數離群");
  // M-18 雙變數離群值偵測 (FastMCD 2D)
  {const hM=MS.includes("hpct")?"hpct":"height",mcdPairs=[["area",hM],["area","offx"],["area","offy"]],padMs=["area",hM,"offx","offy"];
    // explained_pads 是「板/焊墊」；MCD 用焊墊跨板平均，只要該焊墊已被焊墊位置、重複犯或孤立極端卡涵蓋即排除，避免已知異常重複列出
    const isoPadSet=new Set();
    for(const x of F){
      if(!x.sig)continue;
      if(x.sig.t==="pad"||x.sig.t==="repeated"||x.sig.t==="iso"){
        if(Array.isArray(x.sig.pads))x.sig.pads.forEach(p=>isoPadSet.add(p));
        if(Array.isArray(x.explained_pads))x.explained_pads.forEach(t=>isoPadSet.add(t.slice(t.lastIndexOf("/")+1)));
      }
    }
    for(const g of groups){
      const gRows=gIdx[g]||[];
      const padMap={};
      for(const r of gRows){
        if(!padMap[r.pad])padMap[r.pad]={r,vals:{area:[],height:[],hpct:[],offx:[],offy:[]}};
        for(const m of padMs){if(r[m]!=null&&isFinite(r[m]))padMap[r.pad].vals[m].push(r[m])}
      }
      const pads=Object.values(padMap);
      if(pads.length<30)continue;
      for(const[m1,m2]of mcdPairs){
        const validPads=pads.filter(p=>p.vals[m1].length&&p.vals[m2].length);
        if(validPads.length<30)continue;
        const pts=validPads.map(p=>[mean(p.vals[m1]),mean(p.vals[m2])]);
        const res=fastMcd2D(pts);
        if(!res||!res.outliers.length)continue;
        const outItems=[];
        for(const out of res.outliers){
          const pObj=validPads[out.index];
          const r=pObj.r;
          if(isoPadSet.has(r.pad))continue;
          outItems.push({r,pad:r.pad,board:r.board,x:out.point,d2:out.d2});
        }
        if(!outItems.length)continue;
        outItems.sort((a,b)=>b.d2-a.d2);
        const cardLv="info";
        const outPadSet=new Set(outItems.map(o=>o.pad)),hasOosOut=gRows.some(r=>outPadSet.has(r.pad)&&bad(r));
        const mcdCause=hasOosOut?"多變數空間組合異常（部份離群焊墊亦曾出現單項超規），可能為局部脫模拉扯、溢錫／連錫或鋼網開孔局部損傷":"焊墊各單項測量值均在規格內，但多變數空間組合異常（例如面積偏大伴隨高度偏低，或偏移異常），可能為局部脫模拉扯或鋼網開孔局部損傷";
        const minD2=Math.min(...outItems.map(o=>o.d2)),maxD2=Math.max(...outItems.map(o=>o.d2));
        const thr=res.threshold,thrS=f(thr,2),thrNote=thr>MCD_CHI2+.005?`小樣本校準門檻（n=${validPads.length}），χ² 漸近值 18.42`:"χ²₀.₉₉₉₉(2)";
        add({
          lv:cardLv,cat:"多變量離群",sig:{t:"mcd",g,pair:[m1,m2],pads:outItems.map(o=>o.pad)},
          title:`${g} 有 ${outItems.length} 個焊墊多變量離群（${lab(m1)} / ${lab(m2)} 組合異常）`,
          ents:outItems.map(o=>"p:"+o.pad),score:2.2+outItems.length*0.15,
          rule_id:"FastMCD 2D 雙變數離群（M-18）",rule_name:`穩健 Mahalanobis 距離 d² > ${thrS}（${thrNote}，每點誤報 10⁻⁴）`,
          metric:`${lab(m1)} / ${lab(m2)}`,
          boards:`全部板（焊墊位置跨 ${nb} 板平均）`,subboard:subOf(outItems.map(o=>o.r)),
          group:g,refdes:refOf(outItems.map(o=>o.r)),
          pads:topList(outItems.map(o=>o.pad),10),
          observed:topList(outItems.map(o=>`${o.pad} d²=${f(o.d2,1)}`),10),
          limit:`d² ≤ ${thrS}（${thrNote}）`,z:topList(outItems.map(o=>`d²=${f(o.d2,1)}`),10),
          p:"p < 0.0001",
          facts:outItems.slice(0,10).map(o=>`焊墊 ${o.pad}（跨 ${nb} 板平均）：${lab(m1)} ${f(o.x[0],1)} ${u(m1)}、${lab(m2)} ${f(o.x[1],1)} ${u(m2)}，d² = ${f(o.d2,1)} > ${thrS}（預期誤報數 ${f(validPads.length*0.0001,3)} 個）`),
          cause:mcdCause,
          conf:"中",action:ACT.mcd,
          ev:evBars(`穩健馬氏距離 d²（前 10 焊墊）`,outItems.slice(0,10).map(o=>o.pad),outItems.slice(0,10).map(o=>o.d2),[0,1,2],"",[thr]),
          go:{tab:"multi",pad:outItems[0].pad}
        });
      }
    }
  }

  stage(6,"空間梯度");
  // 4. 空間梯度：扣除元件群組差異後，焊墊平均與座標的相關
  for(const k of MS.filter(k=>!isOff(k))){const pads={};R.filter(r=>r[k]!=null&&r.x!=null&&!r.gridPos).forEach(r=>(pads[r.pad]=pads[r.pad]||{r,v:[]}).v.push(r[k]));
    const P=Object.values(pads).map(p=>({pad:p.r.pad,r:p.r,x:p.r.x,y:p.r.y,g:p.r.group,m:mean(p.v)}));if(P.length<12)continue;
    const gm={},gx={},gy={};groups.forEach(g=>{const q=P.filter(p=>p.g===g);if(q.length){gm[g]=mean(q.map(p=>p.m));gx[g]=mean(q.map(p=>p.x));gy[g]=mean(q.map(p=>p.y))}});
    P.forEach(p=>{p.res=p.m-gm[p.g];p.cx=p.x-gx[p.g];p.cy=p.y-gy[p.g]});   // 群組內置中：取群組內的位置效應（偏相關）
    const df=P.length-Object.keys(gm).length-1;
    if(df<=0)continue;
    for(const ax of ["x","y"]){const xs=P.map(p=>ax==="x"?p.cx:p.cy),ys=P.map(p=>p.res),r=pearson(xs,ys);if(!isFinite(r))continue;
      const tt=r*Math.sqrt(df/Math.max(1e-12,1-r*r)),p=tP(Math.abs(tt),df);if(!(Math.abs(r)>=.3&&p<.001))continue;
      const mx=mean(xs),my=mean(ys);let sxy=0,sxx=0;xs.forEach((x,i)=>{sxy+=(x-mx)*(ys[i]-my);sxx+=(x-mx)**2});const sl=sxy/sxx,rg=Math.max(...xs)-Math.min(...xs);
      add({lv:"warn",cat:"空間分布",sig:{t:"grad",k,ax,sl,along:ax===(st.sqDir==="X"?"x":"y")},title:`${lab(k)}沿 ${ax.toUpperCase()} 方向有梯度（${ax==="x"?(sl<0?"左高右低":"左低右高"):(sl<0?"下高上低":"下低上高")}）`,ents:["s:"+ax],score:2+Math.abs(r)*2,
        rule_id:"空間偏相關 |r|≥0.30 且 p<0.001",rule_name:"扣除元件群組平均後焊墊殘差與座標之 Pearson 相關檢定（自由度 N−群組數−1）",metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${P.length} 個真實座標位置）`,
        observed:`斜率 ${sgn(sl)}${f(sl,3)} ${u(k)}/mm（跨距 ${f(rg,0)} mm 約變化 ${f(Math.abs(sl*rg),1)} ${u(k)}）`,
        limit:"|r| ≥ 0.30 且 p < 0.001",z:`r = ${f(r,2)}（t = ${f(tt,2)}，df = ${df}）`,p:p<.001?"< 0.001":f(p,4),
        facts:[`扣除 ${Object.keys(gm).length} 個元件群組效果後（全部板／全部焊墊），${lab(k)}與 ${ax.toUpperCase()} 座標相關 r = ${f(r,2)}（t = ${f(tt,2)}，df = ${df}，p ${p<.001?"< 0.001":"= "+f(p,3)}，門檻 |r| ≥ 0.30）`,`板面 ${f(rg,0)} mm 範圍內變化約 ${f(Math.abs(sl*rg),1)} ${u(k)}`],
        cause:ax===(st.sqDir==="X"?"x":"y")?`沿刮刀行程方向（${(st.sqDir||"Y")} 向）：錫膏滾動量沿行程變化、刮刀速度／壓力不穩、脫模不平行或支撐不平`:`垂直刮刀行程方向：刮刀兩端壓力不均或平行度偏差、刮刀刃口局部磨耗、PCB 支撐不平`,conf:"中",action:ACT.grad,ev:(()=>{const raw=P.map(p=>p[ax]),lo=Math.min(...raw),hi=Math.max(...raw),nbin=6,w=(hi-lo)/nbin||1,L=[],V=[];for(let i=0;i<nbin;i++){const q=P.filter(p=>p[ax]>=lo+i*w&&(i===nbin-1?p[ax]<=hi:p[ax]<lo+(i+1)*w));L.push(`${ax.toUpperCase()} ${f(lo+i*w,0)}–${f(lo+(i+1)*w,0)}`);V.push(q.length?mean(q.map(p=>p.res)):NaN)}return evBars(`沿 ${ax.toUpperCase()} 座標的偏差（扣除群組平均）`,L,V,[],u(k),[0])})(),go:{tab:"cross",metric:k,group:"ALL"}})}}

  stage(7,"刮刀與對位");
  // 5. 刮刀前後（優先讀方向欄位，無則依板序奇偶推定，D-61、D-64）/ 6. 擦拭週期（板平均先縮尾，參數式自助法校準，D-64）
  const N=Math.max(2,Math.round(st.wipe||5)),mShape=MS.filter(k=>!isOff(k)),aB=.05/Math.max(1,mShape.length)/4;
  for(const k of mShape){const raw=boardMeans(k);if(nb<8||raw.some(v=>!isFinite(v)))continue;const bm=winsor(raw);
    const rs2=detrend(bm,4),n0=SK.cls.filter(c=>c===0).length,n1=SK.cls.filter(c=>c===1).length;
    const t=SK.insufficient||(!SK.fromField&&figs.length>=2)?null:welch(rs2.filter((_,i)=>SK.cls[i]===0),rs2.filter((_,i)=>SK.cls[i]===1));
    const calS=t&&t.p<0.1?strokeCalP(bm,SK.cls):null,pCal=calS&&isFinite(calS.p)?calS.p:(t?t.p:NaN);
    if(t&&isFinite(pCal)&&pCal<aB){
      // D-61：沒有方向欄位（SK.fromField===false）時，最高只到資訊，標題加「（方向為推定）」，不影響 6.1 整體判定
      const lv=!SK.fromField?"info":(pCal<aB/5?"warn":"info");
      const title=`${lab(k)}在${SK.label[0]}／${SK.label[1]}行程有差異${SK.fromField?"":"（方向為推定）"}`;
      add({lv,cat:"刮刀方向",sig:{t:"stroke",k,d:t.ma-t.mb,fromField:SK.fromField},title,ents:["s:stroke"],score:1.5+(pCal<.01?1:0),
        rule_id:"刮刀方向檢定（D-64 迴歸校準）",rule_name:`${nb} 片板平均扣除趨勢後 ${SK.label[0]} ${n0} 片 vs ${SK.label[1]} ${n1} 片（OLS 二次趨勢＋奇偶指標校準）`,metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
        observed:`${SK.label[0]}比${SK.label[1]}${t.ma-t.mb>0?"高":"低"} ${f(Math.abs(t.ma-t.mb),2)} ${u(k)}`,
        limit:`校準後 p < ${f(aB,5)}（M=${mShape.length} 項目門檻）`,
        z:`Welch t = ${f(t.t,2)}；迴歸 t = ${calS&&isFinite(calS.t)?f(-calS.t,2):"—"}`,   // strokeCalP 以 cls=1 為指標，取負號使方向與 Welch（cls0 − cls1）一致
        p:`名目 p = ${f(t.p,4)}；校正後 p = ${f(pCal,4)}`,
        facts:[
          `${nb} 片板的板平均（全部焊墊），扣除 4 片移動平均趨勢後，${SK.label[0]} ${n0} 片 vs ${SK.label[1]} ${n1} 片，Welch t：${SK.label[0]}比${SK.label[1]}${t.ma-t.mb>0?"高":"低"} ${f(Math.abs(t.ma-t.mb),2)} ${u(k)}（名目 p = ${f(t.p,4)}，校正後 p = ${f(pCal,4)}，Bonferroni 門檻 α = ${f(aB,4)}）`,
          SK.fromField?"行程方向取自資料欄位":"資料沒有刮刀方向欄，依板序奇偶推定；請在匯入時對應方向欄或在「錫膏印刷規格設定」指定印刷方式"
        ],
        cause:"前後刮刀壓力、角度或磨耗不一致",conf:SK.fromField?"中":"低",action:ACT.stroke,ev:evBars(`刮刀方向平均${lab(k)}`,SK.label,[mean(bm.filter((_,i)=>SK.cls[i]===0)),mean(bm.filter((_,i)=>SK.cls[i]===1))],[],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}
    const rw=detrend(bm,N),WS=wipeScan(rw,N);if(!WS||WS.p>0.2)continue;const{r,p:pBonf,p0,ph,slope:sl}=WS,pos=WS.pos;
    const pWipe=wipeCalP(bm,N);if(!(isFinite(pWipe)&&pWipe<aB))continue;
    add({lv:pWipe<aB/5?"warn":"info",cat:"擦拭週期",sig:{t:"wipe",k,sl,ph},title:`${lab(k)}隨擦拭後片數${sl>0?"上升":"下降"}（每 ${N} 片擦拭）`,ents:["s:wipe"],score:1.5+(pWipe<.01?1:0),
      rule_id:"擦拭週期檢定（D-64 自助法校準）",rule_name:`板平均縮尾去趨勢後對 ${N} 個擦拭起點取最大 |r|（參數式自助法 B=${CAL_B} 校準）`,metric:lab(k),
      boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`每多印 1 片變化 ${sgn(sl)}${f(sl,2)} ${u(k)}（r = ${f(r,2)}）`,
      limit:`校準後 p < ${f(aB,5)}（每 ${N} 片週期）`,
      z:`r = ${f(r,2)}`,p:`名目 p = ${f(p0!=null?p0:pBonf/N,4)}；校正後 p = ${f(pWipe,4)}`,
      facts:[`扣除長期趨勢後（全部板／全部焊墊），每多印 1 片變化 ${sgn(sl)}${f(sl,2)} ${u(k)}，r = ${f(r,2)}（名目 p = ${f(p0!=null?p0:pBonf/N,4)}，校正後 p = ${f(pWipe,4)}，參數式自助法 B = ${CAL_B} 校準 ${N} 種擦拭起點）`,`擦拭間隔依「錫膏印刷規格設定」（目前每 ${N} 片）；推定擦拭後第 1 片為 ${boards[ph]}${ph?"（前 "+ph+" 片屬上一個週期）":""}，請對照印刷機擦拭紀錄`],
      cause:k==="area"&&sl>0?"鋼板底面殘錫逐片累積使錫膏外擴（連錫風險上升）；可縮短擦拭間隔或改濕擦／真空擦":"孔壁殘留逐片累積影響脫模",conf:"中",action:ACT.wipe,ev:evBars(`擦拭後第 n 片平均${lab(k)}`,Array.from({length:N},(_,i)=>`第 ${i+1} 片`),Array.from({length:N},(_,i)=>{const v=bm.filter((_,j)=>pos[j]===i);return v.length?mean(v):NaN}),[],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}

  // 7. 對位：平移 / 旋轉 / 伸縮
  const addAl=(arr,title,fact,cause,vf,vt,ty,rId,rName,limTxt,actTxt)=>{if(!arr.length)return;
    const bIdxs=arr.map(x=>boards.indexOf(x.b)).filter(i=>i>=0),bStr=fmtBoards(bIdxs),aRs=arr.flatMap(x=>boardRows(x.b));
    const maxV=Math.max(...arr.map(x=>vf(x.a))),spOx=st.specs.offx,spStr=spOx&&hasAnySpec(spOx)?`（偏移規格 ${fmtSpecSpan(spOx,0)} µm）`:"";
    add({lv:arr.length>1||arr.some(x=>dOf(x.b))?"ng":"warn",cat:"對位",sig:{t:"align",ty,bs:arr.map(x=>x.b)},title,ents:arr.map(x=>"b:"+x.b),score:2.5+arr.length*.3,
      rule_id:rId,rule_name:rName,metric:"X 偏移; Y 偏移",
      boards:bStr,subboard:subOf(aRs),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:topList(arr.map(fact),6),limit:limTxt+spStr,z:`最大 ${f(maxV,1)} µm`,p:"不適用（最小平方法幾何擬合）",
      facts:arr.slice(0,6).map(x=>`${fact(x)}（界限：${limTxt}，全部焊墊）`),cause,conf:"中",action:actTxt,
      ev:evSeries("offx",null,arr.map(x=>x.b),vt,boards.map(b=>{const a=al.find(x=>x.b===b);return a?vf(a.a):NaN})),go:{tab:"adv",board:arr[0].b}})};
  const alTitle=(arr,suffix)=>`${arr.slice(0,5).map(x=>x.b).join("、")}${arr.length>5?` 等 ${arr.length} 片板`:""} ${suffix}`;
  addAl(tr,alTitle(tr,"整板平移"),x=>`${x.b}：平移 X ${f(x.a.tx,1)}、Y ${f(x.a.ty,1)} µm（擬合殘差 ${f(x.a.resid,1)} µm）`,"印刷機對位補償或 Mark 點辨識誤差",a=>Math.hypot(a.tx,a.ty),"各板整板平移量 µm","tr","對位分解：平移 >25 µm","剛體對位最小平方法分解（|tx| 或 |ty| > 25 µm）","|tx| 或 |ty| ≤ 25 µm",ACT.align_tr);
  addAl(ro,alTitle(ro,"旋轉偏移"),x=>`${x.b}：旋轉 ${f(x.a.thDeg,3)}°，板邊位移約 ${f(x.a.rotEdge,0)} µm`,"PCB 定位銷／夾持不正或 Mark 點辨識誤差",a=>a.rotEdge,"各板旋轉造成的板邊位移 µm","ro","對位分解：旋轉板邊位移 >20 µm","剛體對位最小平方法分解（旋轉板邊位移 |θ|·R > 20 µm）","旋轉板邊位移 ≤ 20 µm",ACT.align_ro);
  addAl(sc,alTitle(sc,"伸縮（漲縮）"),x=>`${x.b}：伸縮 X ${f(x.a.ex*1000,0)} / Y ${f(x.a.ey*1000,0)} ppm，板邊約 ${f(x.a.strEdge,0)} µm`,"鋼板張力不足或 PCB 批次漲縮，需鋼板補償",a=>a.strEdge,"各板伸縮造成的板邊位移 µm","sc","對位分解：伸縮板邊位移 >20 µm","剛體對位最小平方法分解（伸縮板邊位移 max(|ex|,|ey|)·R > 20 µm）","伸縮板邊位移 ≤ 20 µm",ACT.align_sc);

  stage(8,"設計與量測");
  // 8. 設計（DFM）：面積比、寬厚比、轉移效率
  for(const g of groups){const grs=gIdx[g]||[],rsAll=padReps(grs);if(!rsAll.length)continue;
    // 只用有真實尺寸（CSV 開孔、群組指定尺寸或資料焊墊尺寸）的焊墊算幾何；全為估算時面積比無法判定（NaN）
    const rs=rsAll.filter(r=>!geomAssumed(r,st)),geo=rs.length>0;
    const ar=geo?Math.min(...rs.map(r=>areaRatio(r,st))):NaN,asp=geo?Math.min(...rs.map(r=>aspectRatio(r,st))):NaN,tmax=geo?Math.min(...rs.map(r=>maxThkForAR(r,st))):NaN,thk=Math.max(...rsAll.map(r=>padThk(r,st)));
    const tv=grs.filter(r=>r.volume!=null).map(r=>r.volume),te=tv.length?mean(tv):NaN,vt=specTgtFallback(st.specs.volume,100),dimNote=geo&&rs.length<rsAll.length?"（尺寸未知的焊墊已排除）":"";
    const worstPads=geo?[...rs].sort((a,b)=>areaRatio(a,st)-areaRatio(b,st)):rsAll;
    if(!geo){if(isFinite(te)&&te<vt*.9)add({lv:"warn",cat:"設計 DFM",sig:{t:"lowte",g,ar,te},title:`${g} 轉移效率偏低（${f(te,1)}%，焊墊尺寸未知，面積比無法判定）`,ents:["g:"+g],score:2.5,
      rule_id:"轉移效率 <90% 目標",rule_name:"群組平均體積轉移效率 < 0.90 × 目標值（缺焊墊尺寸，未判定面積比）",metric:"體積",
      boards:"全部板",subboard:subOf(rsAll),group:g,refdes:refOf(rsAll),pads:topList(rsAll.map(r=>r.pad),10),
      observed:`平均轉移效率 ${f(te,1)}%（面積比：${PENDING_VERIFY_LABEL}，缺焊墊尺寸）`,limit:`目標 ${vt}%（門檻 ≥ ${f(vt*.9,1)}%）`,z:"不適用（群組平均效率）",p:"不適用（群組平均效率）",
      facts:[`全部板（${g} 焊墊 ${rsAll.slice(0,5).map(r=>r.pad).join("、")}${rsAll.length>5?` 等 ${rsAll.length} 個`:""}）：平均轉移效率 ${f(te,1)}%（目標 ${vt}%，門檻 ${f(vt*.9,1)}%）`,`資料沒有焊墊／開孔尺寸，面積比與最大可用厚度無法計算；請在「設計」頁填寫指定 L × W 後再判讀，目前鋼板 ${thk} µm`],
      cause:"面積比未知，無法區分開孔幾何（面積比不足）或非幾何因素（孔壁粗糙、錫膏粒徑、開孔殘留）",conf:"低",action:ACT.lowte,go:{tab:"dfm",group:"ALL",metric:"volume"}});
      continue}
    if(ar<.66||asp<1.5)add({lv:"ng",cat:"設計 DFM",sig:{t:"dfm",g,ar,asp,te},title:`${g} 開孔設計不符 IPC-7525（${ar<.66?"面積比 "+f(ar,2):"寬厚比 "+f(asp,2)}）`,ents:["g:"+g],score:4,
      rule_id:"IPC-7525 開孔幾何（AR<0.66 或 AspR<1.5）",rule_name:"面積比 AR = L·W/(2(L+W)t) ≥ 0.66 且寬厚比 W/t ≥ 1.5",metric:"體積; 面積",
      boards:"全部板",subboard:subOf(rs),group:g,refdes:refOf(rs),pads:topList(worstPads.map(r=>r.pad),10),
      observed:`最小面積比 ${f(ar,2)}、寬厚比 ${f(asp,2)}（目前鋼板 ${thk} µm）`,limit:"IPC-7525 面積比 ≥ 0.66、寬厚比 ≥ 1.5",z:"不適用（幾何設計規則）",p:"不適用（幾何設計規則）",
      facts:[`全部板（${g} 代表焊墊 ${worstPads.slice(0,5).map(r=>r.pad).join("、")}${worstPads.length>5?` 等 ${worstPads.length} 個`:""}）：最小面積比 ${f(ar,2)}（建議 ≥ 0.66）、寬厚比 ${f(asp,2)}（建議 ≥ 1.5）${dimNote}`,`目前鋼板 ${thk} µm；要達 AR 0.66 需 ≤ ${f(tmax,0)} µm`],cause:"設計因素：開孔過小或鋼板過厚，錫膏脫模困難",conf:"高",action:ACT.dfm,ev:evBars("各元件群組最小面積比",groups,groups.map(x=>{const q=padReps(gIdx[x]||[]).filter(r=>!geomAssumed(r,st));return q.length?Math.min(...q.map(r=>areaRatio(r,st))):NaN}),[groups.indexOf(g)],"",[.66]),go:{tab:"dfm",group:"ALL"}});
    else if(isFinite(te)&&te<vt*.9)add({lv:"warn",cat:"設計 DFM",sig:{t:"lowte",g,ar,te},title:`${g} 面積比合格但轉移效率偏低（${f(te,1)}%）`,ents:["g:"+g],score:2.5,
      rule_id:"轉移效率 <90% 目標（AR≥0.66）",rule_name:"面積比 ≥ 0.66 且群組平均體積轉移效率 < 0.90 × 目標值",metric:"體積",
      boards:"全部板",subboard:subOf(rs),group:g,refdes:refOf(rs),pads:topList(worstPads.map(r=>r.pad),10),
      observed:`平均轉移效率 ${f(te,1)}%（最小面積比 ${f(ar,2)}）`,limit:`目標 ${vt}%（門檻 ≥ ${f(vt*.9,1)}%）`,z:"不適用（群組平均效率）",p:"不適用（群組平均效率）",
      facts:[`全部板（${g} 焊墊 ${worstPads.slice(0,5).map(r=>r.pad).join("、")}${worstPads.length>5?` 等 ${worstPads.length} 個`:""}）：平均轉移效率 ${f(te,1)}%（目標 ${vt}%，門檻 ${f(vt*.9,1)}%），最小面積比 ${f(ar,2)}${dimNote}`,`AR 0.66 下最大可用厚度 ${f(tmax,0)} µm，目前 ${thk} µm`],
      cause:"非幾何因素：孔壁粗糙（未拋光或未塗層）、錫膏粒徑過大、開孔角落殘留；可評估奈米塗層、電鑄鋼板或 Type 4/5 錫膏",conf:"中",action:ACT.lowte,ev:evBars("各元件群組平均轉移效率",groups,groups.map(x=>{const v=(gIdx[x]||[]).filter(r=>r.volume!=null).map(r=>r.volume);return v.length?mean(v):NaN}),[groups.indexOf(g)],"%",[vt]),go:{tab:"dfm",group:"ALL",metric:"volume"}})}

  // 9. 量測一致性（N7-5：寫「全部板／全部焊墊」並附體積÷預測值偏離最大的 5 個焊墊）
  const MC=msaCheck(R,st);
  if(MC&&!MC.derived){const r=MC.rW;
    if(r<.75){
      const hv=R.filter(x=>x.height!=null&&x.area!=null&&x.volume!=null&&x.area>0&&x.height>0);
      const devList=hv.map(x=>{const pr=x.area*x.height/padThk(x,st),rt=x.volume/pr;return{r:x,pr,rt,dev:Math.abs(rt-MC.med)}}).sort((a,b)=>b.dev-a.dev);
      const top5=[];const seenP=new Set();for(const d of devList){if(!seenP.has(d.r.pad)){seenP.add(d.r.pad);top5.push(d);if(top5.length>=5)break}}
      const top5Txt=top5.map(d=>`${d.r.board}/${d.r.pad}（實測 ${f(d.r.volume,1)}% vs 預測 ${f(d.pr,1)}%，比值 ${f(d.rt,2)}）`).join("、");
      add({lv:"warn",cat:"量測",sig:{t:"msa",r},title:`體積與高度×面積不一致（組內 r = ${f(r,2)}）`,ents:["s:msa"],score:3,
        rule_id:"量測一致性組內 r<0.75",rule_name:"體積與（高度×面積÷鋼板厚度）扣除元件群組平均後之相關係數 r < 0.75",metric:"體積; 高度%厚; 面積",
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:refOf(top5.map(d=>d.r)),
        pads:`全部焊墊（偏離最大：${top5.map(d=>d.r.pad).join("; ")}）`,
        observed:`組內相關 r = ${f(r,3)}（未扣除群組 r = ${f(MC.r,3)}）；體積÷預測值中位數 ${f(MC.med,3)}`,
        limit:"組內相關 r ≥ 0.75（理論比值 ≈ 1.00）",z:`r = ${f(r,3)}`,p:"不適用（相關門檻檢定）",
        facts:[
          `全部板／全部焊墊：理論上 體積 ≈ 高度 × 面積 ÷ 鋼板厚度；扣除元件群組平均後相關 r = ${f(r,3)} < 界限 0.75（未扣除 r = ${f(MC.r,3)}）`,
          `體積 ÷ 預測值 中位數 ${f(MC.med,3)}；偏離最大的 5 個焊墊：${top5Txt}`
        ],
        cause:"SPI 程式內鋼板厚度（含階梯區）設定與此處不一致，或基準面／翹曲補償問題；先確認再採信其他結論",conf:"中",action:ACT.msa,go:{tab:"data",sub:"stencil-spec"}})}}

  stage(9,"管制圖規則");
  // 10. D-47 Nelson 規則卡（與畫面選擇無關：重用每個量測項目、群組＝全部的 X̄ 圖分析與板別界限）
  {const M=MS.length,zFW=nb>0&&M>0?invPhi(1-0.05/(2*M*nb)):3.5;
    for(const k of MS){
      const sums=new Array(nb).fill(0),counts=new Array(nb).fill(0),cells=Array.from({length:nb},()=>new Map());let total=0,Nx=0;
      for(const row of R){const v=row[k];if(v==null||!isFinite(v))continue;const bi=bPos.get(row.board);if(bi==null)continue;
        total+=v;Nx++;sums[bi]+=v;counts[bi]++;let a=cells[bi].get(row.group);if(!a)cells[bi].set(row.group,a=[]);a.push(v)}
      let ssw=0,dfw=0;for(const cell of cells)for(const vals of cell.values())if(vals.length>1){const cm=mean(vals);for(const v of vals)ssw+=(v-cm)**2;dfw+=vals.length-1}
      const mu=Nx?total/Nx:NaN,sW=dfw>0?Math.sqrt(ssw/dfw):NaN,bm=sums.map((v,i)=>counts[i]?v/counts[i]:NaN);
      if(nb<5||!(sW>0)||bm.some(v=>!isFinite(v)))continue;
      const tw=threeWaySigma(bm,counts,sW);if(!tw.se.every(v=>v>0))continue;
      const pts=bm.map((v,i)=>{const se=tw.se[i];return{lab:boards[i],v,sd:se,ucl:mu+3*se,lcl:mu-3*se,z:(v-mu)/se}}),z=pts.map(p=>p.z),nel=filterFalseNelsonR2(bm,counts,mu,tw.se,nelson(z)),wCap=worstCap(k),sp=st.specs[k];
      for(const r of nel.rules){if(!r.idx.length||r.id===7)continue;
        const hitB=r.idx.map(i=>boards[i]),bStr=fmtBoards(r.idx);
        const zHits=r.idx.map(i=>z[i]),vHits=r.idx.map(i=>bm[i]),zMaxIdx=r.idx.reduce((best,i)=>Math.abs(z[i])>Math.abs(z[best])?i:best,r.idx[0]);
        let lv="info";
        if(r.id===1){
          const hasOos=hitB.some(b=>boardRows(b).some(row=>{const rsp=specFor(row,k,st),v=row[k];return v!=null&&rsp&&((hasLsl(rsp)&&v<rsp.lsl)||(hasUsl(rsp)&&v>rsp.usl))}));
          const lowCpk=!!(wCap&&wCap.cpk<1.33);
          lv=nelson1Level({zMax:Math.max(...zHits.map(Math.abs)),zFW,hasOos,lowCpk});
        }
        const faFact=`預期誤報：${XBAR_FA}`;
        const sigTxt=`σ̂板平均 = ${f(tw.sigmaBM,3)}（板平均 MR̄ ÷ 1.128，三向法），σ̂板間 = ${f(tw.sigmaB,3)}，σ̂組內 = ${f(sW,3)} ${u(k)}`;
        const limTxt=r.id===1?`各板 3σ 界限：${topList(r.idx.map(i=>{const p=pts[i];return `${p.lab} ${f(p.lcl,2)}–${f(p.ucl,2)}（n=${counts[i]}）`}),10)} ${u(k)}（CL = ${f(mu,2)}，${sigTxt}，族系門檻 z_FW = ${f(zFW,2)}）`:`CL = ${f(mu,2)} ${u(k)}；UCL/LCL = CL ± 3σᵢ，σᵢ 為 σ̂板平均依各板焊墊數 nᵢ 比例調整（${sigTxt}）`;
        add({lv,cat:"管制圖規則",sig:{t:"nelson",k,ruleId:r.id,idx:r.idx,boards:hitB},
          title:`${lab(k)} X̄ 圖觸發 Nelson 規則 ${r.id}（${bStr}）`,
          ents:hitB.map(b=>"b:"+b),score:(lv==="ng"?3.5:lv==="warn"?2:1)+Math.abs(z[zMaxIdx])*.1,
          rule_id:`Nelson 規則 ${r.id}`,rule_name:r.name,metric:lab(k),
          boards:bStr,subboard:subOf(R),group:"ALL（全部元件）",refdes:"全部元件",pads:`全部焊墊（${nPads} 個，以每板平均計）`,
          observed:topList(r.idx.map(i=>`${boards[i]} 平均 ${f(bm[i],2)} ${u(k)}`),10),
          limit:limTxt,
          z:topList(r.idx.map(i=>`${boards[i]} z=${f(z[i],2)}`),10),
          p:r.id===1?"每點約 0.27%（10–25 板穩定製程模擬）":"不適用（連串型規則，見預期誤報）",
          aiFacts:[`${boards[zMaxIdx]} 平均 ${f(bm[zMaxIdx],2)} ${u(k)}；z=${f(z[zMaxIdx],2)}；n=${counts[zMaxIdx]}；CL=${f(mu,2)}；LCL=${f(pts[zMaxIdx].lcl,2)}；UCL=${f(pts[zMaxIdx].ucl,2)}`,XBAR_FA_AI],
          facts:[
            `${lab(k)} X̄ 圖（每板平均、群組＝全部）：Nelson 規則 ${r.id}（${r.name}）於 ${bStr} 觸發；最大偏離板 ${boards[zMaxIdx]} 平均 ${f(bm[zMaxIdx],2)} ${u(k)}（z = ${f(z[zMaxIdx],2)}），${limTxt}`,
            ...(faFact?[faFact]:[])
          ],
          cause:r.hint,conf:lv==="ng"?"高":lv==="warn"?"中":"低",action:ACT.nelson,
          ev:evSeries(k,null,hitB,`各板平均${lab(k)}（X̄ 圖 Nelson 規則 ${r.id}）`,bm),go:{tab:"control",chart:"xbars",metric:k,group:"ALL"}})}}}

  stage(10,"進階特徵");
  /* ---- 進階分析特徵問題偵測 (RFC-SPI-2026-001) ---- */
  // 1. 形貌缺陷：橋接餘裕不足
  const bmRows=R.filter(r=>r.bridgemargin!=null&&isFinite(r.bridgemargin));
  if(bmRows.length){
    const badBm=bmRows.filter(r=>r.bridgemargin<25||(r.bridgegap!=null&&r.bridgegap<40));
    if(badBm.length>=3){
      const counts=new Map();for(const r of badBm)counts.set(r.board,(counts.get(r.board)||0)+1);
      const hitB=[...counts.keys()];
      add({lv:"ng",cat:"形貌缺陷",sig:{t:"morph",k:"bridgemargin",boards:hitB},
        title:`焊墊橋接間距餘裕不足（共 ${badBm.length} 處橋接餘裕 < 25%）`,
        ents:hitB.map(b=>"b:"+b),score:3.2,
        rule_id:"形貌缺陷 橋接餘裕",rule_name:"橋接安全裕度不足",metric:"橋接裕度",
        boards:fmtBoards(hitB.map(b=>boards.indexOf(b)).filter(i=>i>=0)),subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:badBm.slice(0,5).map(r=>`${r.board}:${r.pad}(${f(r.bridgemargin,1)}%)`).join("; ")+(badBm.length>5?` 等 ${badBm.length} 處`:""),
        observed:topList(badBm.map(r=>`${r.board} ${r.pad}: 裕度 ${f(r.bridgemargin,1)}%${r.bridgegap!=null?`，間距 ${f(r.bridgegap,1)}µm`:""}`),10),
        limit:"LSL = 25%（或間距 < 40µm）",z:"不適用",p:"不適用",
        facts:[`全批共檢出 ${badBm.length} 處焊墊橋接安全裕度低於 25%（最窄 ${f(Math.min(...badBm.map(r=>r.bridgemargin)),1)}%）`],
        cause:"鋼網開孔邊緣滲錫、開孔與焊墊間隙密封（Gasketing）不良、或下頂針支撐剛性不足導致印刷中下陷",conf:"高",action:"建議檢查鋼板底面清潔、更換擦拭溶劑，並在該元件下方補強頂針支撐",
        ev:evBars("各板橋接風險焊墊數",boards,boards.map(b=>counts.get(b)||0),hitB.map(b=>boards.indexOf(b)),"處"),go:{tab:"adv"}})
    }
  }

  // 2. 形貌缺陷：脫模拉尖
  const pkRows=R.filter(r=>r.peaking!=null&&isFinite(r.peaking));
  if(pkRows.length){
    const badPk=pkRows.filter(r=>r.peaking>35);
    if(badPk.length>=3){
      const counts=new Map();for(const r of badPk)counts.set(r.board,(counts.get(r.board)||0)+1);
      const hitB=[...counts.keys()];
      add({lv:"warn",cat:"形貌缺陷",sig:{t:"morph",k:"peaking",boards:hitB},
        title:`焊墊脫模拉尖超標（共 ${badPk.length} 處 > 35 µm）`,
        ents:hitB.map(b=>"b:"+b),score:2.4,
        rule_id:"形貌缺陷 脫模拉尖",rule_name:"脫模拉尖突起",metric:"拉尖高",
        boards:fmtBoards(hitB.map(b=>boards.indexOf(b)).filter(i=>i>=0)),subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:badPk.slice(0,5).map(r=>`${r.board}:${r.pad}(${f(r.peaking,1)}µm)`).join("; ")+(badPk.length>5?` 等 ${badPk.length} 處`:""),
        observed:topList(badPk.map(r=>`${r.board} ${r.pad}: 拉尖 ${f(r.peaking,1)} µm`),10),
        limit:"USL = 35 µm",z:"不適用",p:"不適用",
        facts:[`全批共檢出 ${badPk.length} 處焊墊拉尖高度超過 35 µm（最高 ${f(Math.max(...badPk.map(r=>r.peaking)),1)} µm）`],
        cause:"鋼網脫模分離速度過快、開孔孔壁粗糙（Laser Burr 未拋光）、或錫膏溶劑過度揮發黏度上升",conf:"中",action:"調降印刷機分離速度（Separation Speed，建議 0.5~1.0 mm/s），或更換新錫膏",
        ev:evBars("各板拉尖超標焊墊數",boards,boards.map(b=>counts.get(b)||0),hitB.map(b=>boards.indexOf(b)),"處"),go:{tab:"adv"}})
    }
  }

  // 3. 停線時效衰退檢定
  const pauseDecayRes=analyzePauseDecay(R,15);
  if(pauseDecayRes&&pauseDecayRes.hasPause&&pauseDecayRes.avgVolumeDropPct>8){
    const postB=pauseDecayRes.events.map(e=>e.postBoard);
    add({lv:"warn",cat:"停線時效",sig:{t:"pause",k:"volume",boards:postB},
      title:`停線後首片印刷品質顯著衰退（平均體積下降 ${pauseDecayRes.avgVolumeDropPct}%）`,
      ents:postB.map(b=>"b:"+b),score:2.6,
      rule_id:"停線時效 PauseDecay",rule_name:"停線首片揮發衰退",metric:"體積 %",
      boards:topList(postB,10),subboard:subOf(R),group:"ALL",refdes:"全部元件",
      pads:`停線後首片板（${topList(postB,10)}），共 ${pauseDecayRes.events.length} 次停線`,
      observed:topList(pauseDecayRes.events.map(e=>`前板 ${e.prevBoard} 停線 ${e.pauseDurationMin} 分鐘 → 首板 ${e.postBoard}`),10),
      limit:`建議安全靜置上限 ≤ ${pauseDecayRes.safeDwellLimitMin} 分鐘`,z:"不適用",p:"不適用",
      facts:[`檢出 ${pauseDecayRes.events.length} 次停線（≥ 15 分鐘），停線後首片焊墊平均體積較正常穩態板下降 ${pauseDecayRes.avgVolumeDropPct}%`],
      cause:"錫膏長時間暴露於鋼網表面，溶劑揮發使黏度上升，導致脫模轉移效率驟降",conf:"高",action:`停線超過 ${pauseDecayRes.safeDwellLimitMin} 分鐘時，強制執行印刷機自動溶劑濕擦（Wet Wipe）與試刮印`,
      ev:evSeries("volume",null,postB,"各板實測平均體積（標示停線後首片）"),go:{tab:"adv"}})
  }

  // 4. 空間自相關與群聚 (LISA)
  const spVol=buildSpatialPoints(R,"volume");
  if(spVol.coordRows.length>=10&&spVol.pts.length>=10){
    const padPoints=spVol.pts;
    const isComp=spVol.coordLevel==="comp";
    const sa=calcMoranAndLISA(padPoints,6);
    if(sa.valid&&sa.isSignificant){   // 只依全域 Moran's I 出卡；LISA 象限只用來標出位置（未校正，個別焊墊約 5% 隨機標示）
      add({lv:"warn",cat:"空間群聚",sig:{t:"spatial",k:"volume"},
        title:`${isComp?"元件":"焊墊"}呈現顯著空間群聚效應（Moran's I = ${sa.moranI}，Z = ${sa.zScore}）`,
        ents:[],score:2.5,
        rule_id:"空間自相關 MoranLISA",rule_name:"局部空間聚集 (LISA)",metric:"體積 %",
        boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:`高錫量熱區 (HH) ${sa.counts.HH} 處，低錫量冷區 (LL) ${sa.counts.LL} 處${isComp?"（依元件中心座標）":""}`,
        observed:`全局 Moran's I = ${sa.moranI} (Z-score = ${sa.zScore} > 2.58，置換檢定 p = ${sa.pPerm})`,
        limit:"Z ≤ 2.58 或置換檢定 p ≥ 0.005（無顯著群聚）",z:String(sa.zScore),p:`置換檢定 p = ${sa.pPerm}`,
        facts:[`${isComp?"元件（依中心座標）":"焊墊"}印刷體積在板面空間非隨機分佈：檢出 ${sa.counts.HH} 處高錫量相鄰熱區與 ${sa.counts.LL} 處低錫量相鄰冷區`],
        cause:"PCB 局部壓合下陷或缺乏下頂針支撐（冷區），或載具局部鼓起/頂針過高頂起 PCB（熱區）",conf:"高",action:"對照進階分析頁之 LISA 空間聚類分佈圖，檢查冷區下方是否懸空未落頂針，或熱區頂針高度是否過高",
         ev:(()=>{const top=padPoints.slice().sort((a,b)=>Math.abs(b.val)-Math.abs(a.val)).slice(0,10);return evBars(`${isComp?"元件":"焊墊"}平均體積殘差（絕對值前 10，未依群聚分類）`,top.map(p=>p.pad),top.map(p=>p.val),[],"%")})(),go:{tab:"adv"}})
    }
  }

  // 5. 階段一／二正交規則：M-22 板序自相關（ACF）、M-23 G 圖高良率不良叢發、M-24 雙行程偏移背隙、M-25 開孔方向效應
  const extCore={acf:{},gChart:null,offsetEllipse:null,orientation:null};
  const acfAlpha=0.0005/Math.max(1,MS.length);
  for(const k of MS){
    const bm=boardMeans(k);
    if(!bm||bm.length<15)continue;
    const acfRes=calcAcfPacf(bm,Math.min(10,Math.floor(bm.length/4)));
    extCore.acf[k]=acfRes;
    if(F.some(x=>x.sig&&x.sig.t==="drift"&&x.sig.k===k))continue;
    if(!acfRes.insufficient&&acfRes.lbP<acfAlpha&&(Math.abs(acfRes.acf[0])>=0.50||acfRes.maxAbsVal>=Math.max(0.58,3.4/Math.sqrt(acfRes.n)))){
      const lagTxt=acfRes.sigLags.length?topList(acfRes.sigLags.map(l=>`Lag ${l}`),10):`Lag ${acfRes.maxAbsLag}`;
      add({lv:"warn",cat:"趨勢漂移",sig:{t:"acf",k},
        title:`${lab(k)}板序具顯著自相關（r₁ = ${f(acfRes.acf[0],2)}，最大峰 Lag ${acfRes.maxAbsLag}）`,
        ents:[],score:2.3,
        rule_id:"M-22 板序自相關",rule_name:"Ljung-Box Q 與 ACF 自相關檢定",metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
        pads:`全板板平均序列（N = ${acfRes.n} 板）`,
        observed:`Ljung-Box Q = ${f(acfRes.lbQ,2)}（p = ${acfRes.lbP<0.001?"<0.001":f(acfRes.lbP,4)}），r₁ = ${f(acfRes.acf[0],3)}，顯著落後期：${lagTxt}`,
        limit:`Ljung-Box p ≥ ${acfAlpha.toExponential(1)} 且無顯著週期峰`,z:"不適用",p:acfRes.lbP<0.001?"<0.001":f(acfRes.lbP,4),
        facts:[`${lab(k)}連續板平均存在顯著時間序列相依（${lagTxt}），違反標準 Shewhart 管制圖獨立性假設`],
        cause:"錫膏滾動黏度緩慢變化、週期性鋼板擦拭未完全恢復，或治具／料架固定週期循環效應",conf:"中",
        action:"至「管制圖 → 自相關」確認週期落後期，搭配 EWMA／CUSUM 監控並檢查擦拭週期與載具編號",
        ev:{type:"series",title:"各板平均值序列",labels:boards.slice(),values:bm.map(v=>+f(v,2)),mark:[],unit:METRICS[k]?METRICS[k].unit:""},go:{tab:"control/acf"}});
    }
  }
  // M-23 高良率不良叢發：先以既有 idx 與規格邊界零配置預篩，僅於良率 ≥ 99% 且不良 ≥ 4 時呼叫 calcGChart
  const maxDefForM23=Math.floor(R.length*0.01);
  let fastDef=0,overM23=false;
  const spCacheM23={};
  for(const g of groups){
    const arr=[];
    for(const k of MS){const sp=specOfGroup(st,g,k);if(sp&&(sp.lsl!=null||sp.usl!=null))arr.push([k,sp.lsl,sp.usl]);}
    spCacheM23[g]=arr;
  }
  outerM23:for(let bi=0;bi<nb;bi++){
    const bg=idx[boards[bi]];if(!bg)continue;
    for(let gi=0;gi<groups.length;gi++){
      const g=groups[gi],rs=bg[g],sps=spCacheM23[g];
      if(!rs||!sps||!sps.length)continue;
      for(let j=0;j<rs.length;j++){
        const r=rs[j];
        for(let si=0;si<sps.length;si++){
          const s=sps[si],v=r[s[0]];
          if(v!=null&&((s[1]!=null&&v<s[1])||(s[2]!=null&&v>s[2]))){
            if(++fastDef>maxDefForM23){overM23=true;break outerM23;}
            break;
          }
        }
      }
    }
  }
  const gcAll=(!overM23&&fastDef>=4)?calcGChart(R,r=>classify(r,st.specs,st),boards):null;
  extCore.gChart=gcAll;
  if(gcAll&&!gcAll.insufficient&&gcAll.yieldPct>=99&&gcAll.defectCount>=4&&gcAll.burstCount>=1&&gcAll.burstP<0.002){
    const burstBoards=[...new Set(gcAll.pts.filter(p=>p.burst).map(p=>p.board))];
    add({lv:"warn",cat:"高良率叢發",sig:{t:"gburst",boards:burstBoards},
      title:`高良率產線出現連續不良叢發（良率 ${f(gcAll.yieldPct,2)}%，叢發 ${gcAll.burstCount} 次）`,
      ents:burstBoards.map(b=>"b:"+b),score:2.4,
      rule_id:"M-23 G 圖不良叢發",rule_name:"高良率幾何間隔連續叢發檢定",metric:"全指標規格",
      boards:topList(burstBoards,10),subboard:subOf(R),group:"ALL",refdes:"全部元件",
      pads:`總焊墊 ${gcAll.totalPads}、不良 ${gcAll.defectCount}，平均間隔 ${f(gcAll.gMean,1)} 焊墊`,
      observed:`檢出 ${gcAll.burstCount} 次連續不良叢發（校正後 p = ${gcAll.burstP<0.001?"<0.001":f(gcAll.burstP,4)}）`,
      limit:"高良率（≥ 99%）下連續不良叢發校正 p ≥ 0.002",z:"不適用",p:gcAll.burstP<0.001?"<0.001":f(gcAll.burstP,4),
      facts:[`整體良率 ${f(gcAll.yieldPct,2)}% 時，不良並非隨機分散，而是在 ${topList(burstBoards,10)} 集中連續發生`],
      cause:"局部鋼板堵孔、異物附著、單次印刷異常或特定連續焊墊脫模失效",conf:"高",
      action:"切換至「管制圖 → G 圖」定位叢發板號與對應 3D 焊墊位置，檢查鋼板開孔清潔度",
      ev:null,go:{tab:"control"}});
  }
  // M-24 雙行程偏移背隙：快速預篩雙行程 X/Y 偏移皆 ≥ 15 筆後，以雙變量 Hotelling T² 檢定
  if(MS.includes("offx")&&MS.includes("offy")){
    let m24F=0,m24R=0;
    for(let i=0;i<R.length;i++){
      const r=R[i];
      if(r.offx==null||r.offy==null||!Number.isFinite(r.offx)||!Number.isFinite(r.offy))continue;
      const stN=_extStrokeNorm(r);
      if(stN==="F")m24F++;else if(stN==="R")m24R++;
      if(m24F>=15&&m24R>=15)break;
    }
    if(m24F>=15&&m24R>=15){
      const offRes=calcOffsetEllipse(R,st.specs,{coreOnly:true});
      extCore.offsetEllipse=offRes;
      if(offRes&&!offRes.insufficient&&offRes.strokeSplit&&offRes.strokeSplit.valid&&offRes.strokeSplit.p!=null){
        const spX=st.specs&&st.specs.offx,spY=st.specs&&st.specs.offy;
        const hwX=spX&&spX.usl!=null&&spX.lsl!=null?Math.abs(spX.usl-spX.lsl)/2:null;
        const hwY=spY&&spY.usl!=null&&spY.lsl!=null?Math.abs(spY.usl-spY.lsl)/2:null;
        const halfW=hwX&&hwY?Math.min(hwX,hwY):(hwX||hwY);
        const thr=halfW?Math.max(8,halfW*0.20):15;
        if(offRes.strokeSplit.p<0.005&&offRes.strokeSplit.backlashUm>=thr){
          const ss=offRes.strokeSplit;
          add({lv:"warn",cat:"對位偏移",sig:{t:"backlash"},
            title:`前／後行程二維偏移具顯著背隙（Δ = ${f(ss.backlashUm,1)} µm）`,
            ents:[],score:2.5,
            rule_id:"M-24 雙行程偏移背隙",rule_name:"雙變量 Hotelling T² 行程背隙檢定",metric:"X／Y 偏移",
            boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
            pads:`前行程 ${ss.fwd.n} 筆、後行程 ${ss.rev.n} 筆`,
            observed:`質心距離 ${f(ss.backlashUm,1)} µm（ΔX = ${f(ss.dx,1)} µm，ΔY = ${f(ss.dy,1)} µm，Hotelling T² = ${f(ss.t2,1)}，p = ${ss.p<0.001?"<0.001":f(ss.p,4)}）`,
            limit:`背隙 < ${f(thr,1)} µm 或雙變量檢定 p ≥ 0.005`,z:"不適用",p:ss.p<0.001?"<0.001":f(ss.p,4),
            facts:[`前行程質心 (${f(ss.fwd.mx,1)}, ${f(ss.fwd.my,1)}) µm 與後行程質心 (${f(ss.rev.mx,1)}, ${f(ss.rev.my,1)}) µm 顯著分離`],
            cause:"鋼板夾持鬆動、網框張力衰退、PCB 夾板背隙或刮刀前後行程機構偏移",conf:"高",
            action:"至「製程跡象 → 空間與偏移」檢視二維偏移靶心圖，檢查鋼板夾具與 PCB 支撐頂針",
            ev:null,go:{tab:"deep/spatial"}});
        }
      }
    }
  }
  // M-25 開孔方向效應（0° 平行 vs 90° 垂直刮刀）：快速預篩是否具開孔／焊墊長寬
  if(MS.includes("volume")){
    let hasDim=false;
    for(let i=0;i<R.length;i++){
      const r=R[i];
      if(padAxisDims(r)){hasDim=true;break;}
    }
    if(hasDim){
      // 不同元件群組的開孔尺寸與轉移率本來就不同，直接合併比較會把群組差異誤判成方向效應：
      // 只比較同一群組內兩種方向都有的焊墊，並先扣掉群組水準（兩方向平均的中點）
      const oriRows=orientationWithinGroups(R,"volume");
      const oriRes=calcApertureOrientation(oriRows.rows,"volume",st.sqDir==="X"?"X":"Y",{stencilUm:st.stencil||120});
      extCore.orientation=oriRes;
      if(oriRes&&!oriRes.insufficient&&!oriRes.singleAxisOnly&&oriRes.parallel.n>=20&&oriRes.perpendicular.n>=20&&oriRes.p!=null&&oriRes.p<0.005&&Math.abs(oriRes.diff)>=3&&Math.abs(oriRes.cohenD)>=0.4){
        const dirWord=oriRes.diff>0?"平行（0°）高於垂直（90°）":"垂直（90°）高於平行（0°）";
        add({lv:"warn",cat:"開孔方向",sig:{t:"orient",k:"volume"},
          title:`開孔方向效應顯著：${dirWord} ${f(Math.abs(oriRes.diff),1)}%`,
          ents:[],score:2.3,
          rule_id:"M-25 開孔方向效應",rule_name:"0° 平行 vs 90° 垂直刮刀 Welch t 檢定",metric:lab("volume"),
          boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
          pads:`0° 平行 ${oriRes.parallel.n} 個焊墊、90° 垂直 ${oriRes.perpendicular.n} 個焊墊（來源：${oriRes.dimSource}）`,
          observed:`0° 平均 ${f(oriRes.parallel.mean,1)}%、90° 平均 ${f(oriRes.perpendicular.mean,1)}%（差值 ${oriRes.diff>=0?"+":""}${f(oriRes.diff,2)}%，Cohen's d = ${f(oriRes.cohenD,2)}，p = ${oriRes.p<0.001?"<0.001":f(oriRes.p,4)}）`,
          limit:"方向差值 < 3% 或 |d| < 0.4 或 p ≥ 0.005",z:"不適用",p:oriRes.p<0.001?"<0.001":f(oriRes.p,4),
          facts:[`刮刀沿 ${oriRes.sqDir} 軸印刷時，長軸平行與垂直開孔的體積轉移率出現顯著差異`,`只比較同一群組內兩種方向都有的焊墊（${topList(oriRows.groups,10)}），已扣除群組間差異；每個焊墊取各板平均`],
          cause:"刮刀刃口挖錫效應（scooping）、刮刀壓力或角度偏高、開孔長邊方向受印刷壓力不均",conf:"中",
          action:"至「製程跡象 → 變異與開孔」檢視開孔方向效應圖與面積比分層，調整刮刀角度／壓力或評估開孔寬度補償",
          ev:null,go:{tab:"deep/var"}});
      }
    }
  }

  stage(11,"佐證整理");
  // D-29 佐證與同一現象：只有來自不同證據族（FAMILY）且非衍生關係的發現才互相佐證；
  // 同期間、同量測項目的 Nelson 卡與趨勢／單板／孤立極端焊墊卡，或同族／衍生關係（MC.derived 為真時的 volume 與 hpct/area）列為 same_phenomenon
  /* 每張卡的涉及板與量測項目只算一次（兩兩比對時問題數上千，不可每對重建） */
  const cbC=new Map(),cmC=new Map();
  const cardBoards=x=>{let s=cbC.get(x);if(s)return s;s=new Set();cbC.set(x,s);if(!x.sig)return s;
    if(x.sig.b)s.add(x.sig.b);
    if(x.sig.bs)x.sig.bs.forEach(b=>s.add(b));
    if(x.sig.boards)x.sig.boards.forEach(b=>s.add(b));
    if(x.sig.t==="drift"&&x.sig.s0!=null)for(let i=x.sig.s0;i<nb;i++)s.add(boards[i]);
    return s};
  const cardMetrics=x=>{let m=cmC.get(x);if(!m){m=!x.sig?[]:x.sig.ks?x.sig.ks:x.sig.k?[x.sig.k]:[];cmC.set(x,m)}return m};
  const isDerivedPair=(a,b)=>{if(!(MC&&MC.derived))return false;const dSet=new Set(["volume","hpct","area"]);
    const ma=cardMetrics(a),mb=cardMetrics(b);if(!ma.length||!mb.length)return false;
    return ma.every(k=>dSet.has(k))&&mb.every(k=>dSet.has(k))&&ma.some(k=>!mb.includes(k))};
  /* 不同證據族的互相佐證需同一（或衍生關係的）量測項目；同族或衍生關係照舊列為同一現象。兩張卡都有量測項目卻沒有共同項目時：否則 offx 的漂移或 Nelson 規則 2／6／8 卡
     （涵蓋整段板、ents 為 b:各板）會和每片板上無關項目（例如體積）的單板卡都「互相佐證」，灌高佐證數與排序 */
  const dSet=new Set(["volume","hpct","area"]);
  const relatedM=(a,b,sameM)=>{const ma=cardMetrics(a),mb=cardMetrics(b);if(!ma.length||!mb.length||sameM)return true;
    return !!(MC&&MC.derived)&&ma.some(k=>dSet.has(k))&&mb.some(k=>dSet.has(k))};
  const shareEnt=(a,b)=>{if(b.ents.some(e=>a.ents.includes(e)))return true;
    const ba=cardBoards(a),bb=cardBoards(b);for(const x of ba)if(bb.has(x))return true;return false};
  const isSameSourceLowte=(a,b)=>{
    const chk=(l,s)=>l&&l.sig&&l.sig.t==="lowte"&&!isFinite(l.sig.ar)&&s&&s.sig&&s.sig.t==="sys"&&s.sig.g===l.sig.g&&s.sig.k==="volume";
    return chk(a,b)||chk(b,a);
  };
  const isNelStroke=(n,s)=>n&&n.sig&&n.sig.t==="nelson"&&n.sig.ruleId===4&&s&&s.sig&&s.sig.t==="stroke";
  F.forEach(a=>{a.corrob=[];a.same_phenomenon=[];a._sameTitles=[]});
  for(let i=0;i<F.length;i++)for(let j=i+1;j<F.length;j++){const a=F[i],b=F[j];
    const fa=a.sig&&FAMILY[a.sig.t],fb=b.sig&&FAMILY[b.sig.t];
    const ma=cardMetrics(a),mb=cardMetrics(b),sameM=ma.some(k=>mb.includes(k));
    const ba=cardBoards(a),bb=cardBoards(b);let overlapB=false;for(const x of ba)if(bb.has(x)){overlapB=true;break}
    // D-47：Nelson 卡與同期間、同量測項目的趨勢卡、單板卡、刮刀行程卡（規則 4）或孤立極端焊墊卡列為 same_phenomenon
    const nelPair=(a.sig&&a.sig.t==="nelson"&&(b.sig&&(b.sig.t==="drift"||b.sig.t==="board"||b.sig.t==="local"||(a.sig.ruleId===1&&b.sig.t==="iso"))))
                ||(b.sig&&b.sig.t==="nelson"&&(a.sig&&(a.sig.t==="drift"||a.sig.t==="board"||a.sig.t==="local"||(b.sig.ruleId===1&&a.sig.t==="iso"))))
                ||isNelStroke(a,b)||isNelStroke(b,a);
    const isStrokePair=isNelStroke(a,b)||isNelStroke(b,a);
    if(nelPair&&sameM&&(overlapB||isStrokePair)){
      a.same_phenomenon.push(b.id);b.same_phenomenon.push(a.id);
      a._sameTitles.push(b.title);b._sameTitles.push(a.title);continue}
    if(!shareEnt(a,b))continue;
    if(fa&&fb&&fa!==fb&&!isDerivedPair(a,b)&&!isSameSourceLowte(a,b)){
      if(relatedM(a,b,sameM)){a.corrob.push(b.id);b.corrob.push(a.id)}
    }else{
      a.same_phenomenon.push(b.id);b.same_phenomenon.push(a.id);
      a._sameTitles.push(b.title);b._sameTitles.push(a.title);
    }}
  const lvR={ng:0,warn:1,info:2};
  F.sort((a,b)=>lvR[a.lv]-lvR[b.lv]||(b.corrob.length-a.corrob.length)||b.score-a.score);
  // 重新編號 1..N，並把 corrob 與 same_phenomenon 的舊 id 映射為排序後的新編號（畫面 #id、CSV no/corroborated_by/same_phenomenon 一致）
  const idMap=new Map();F.forEach((x,i)=>{idMap.set(x.id,i+1);x.id=i+1;x.no=i+1});
  F.forEach(x=>{
    x.corrob=[...new Set(x.corrob.map(old=>idMap.get(old)).filter(Boolean))].sort((a,b)=>a-b);
    x.same_phenomenon=[...new Set(x.same_phenomenon.map(old=>idMap.get(old)).filter(Boolean))].sort((a,b)=>a-b);
    x.corroborated_by=x.corrob.slice();
    x.level=LVL_MAP[x.lv];x.category=x.cat;x.inference=x.cause;x.confidence=x.conf;
  });
  // 6.1 整體判定（與畫面選擇無關：只由卡片嚴重度與最差群組 Cpk / 該群組內 AD 常態性決定）
  const wAll=worstCap(null),ngCards=F.filter(x=>x.lv==="ng"),warnCards=F.filter(x=>x.lv==="warn");
  if(wAll&&wAll._v){const v=wAll._v;wAll.adP=andersonDarling(adSample(v)).p}
  for(const c of capCells)delete c._v;
  const reasons=[];let vLevel="ok";
  if(ngCards.length){vLevel="ng";reasons.push(`有 ${ngCards.length} 張嚴重問題卡（${ngCards.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")}${ngCards.length>3?"…":""}）`)}
  if(wAll&&wAll.cpk<1.00){vLevel="ng";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} < 1.00（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
  if(vLevel!=="ng"){
    if(warnCards.length){vLevel="warn";reasons.push(`有 ${warnCards.length} 張警示問題卡（${warnCards.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")}${warnCards.length>3?"…":""}）`)}
    if(wAll&&wAll.cpk<1.33){vLevel="warn";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} ∈ [1.00, 1.33)（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
    else if(wAll&&wAll.cpk<1.67&&isFinite(wAll.adP)&&wAll.adP<0.05){vLevel="warn";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} ∈ [1.00, 1.67) 且該群組內 AD 常態性檢定 p = ${wAll.adP<.001?"< 0.001":f(wAll.adP,3)} < 0.05（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
  }
  if(!reasons.length)reasons.push(wAll?`無嚴重或警示問題卡，且最差群組 Cpk = ${f(wAll.cpk)} ≥ 1.33（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`:"無嚴重或警示問題卡");
  const verdictLabel={ok:"正常",warn:"警示",ng:"異常"}[vLevel];
  // 多重比較揭露：單板異常每個「板 × 元件群組 × 量測項目」各做一次檢定；門檻已依板數校準（M-19），每次檢定誤報為 2(1−Φ(3.5))；全無異常時的預期誤報數（另有效果量與不良數門檻，實際更少）
  const alpha=ROBZ_A1;
  const problemCases=buildProblemCases(F,st);
  F.meta={tests:nT1,hits:hits.length,alpha,expFA:nT1*alpha,verdict:{level:vLevel,label:verdictLabel,worstCap:wAll,reasons},modes:failureModes(st,F,{R,boards,groups,MS,MC,nb,boardMeans,idx,gIdx}),cases:problemCases,extCore};
  return F}
export { CAL_B, CAL_CACHE, CAL_SEED, FAMILY, FOCUS_DOMAINS, GEN_TABLE, GEN_TABLE_NB, LVL_MAP, MCD_CHI2, MCD_THR, MCD_THR_N, ROBZ_A, ROBZ_A1, ROBZ_N, ROBZ_Q, analyzePauseDecay, boardOverlapAfterS0, buildFocusedProblems, buildProblemCases, buildStatsData, calcMoranAndLISA, calcNonNormalCapability, calcPrinterCorrection, detectIssues, detrend, fastMcd2D, filterFalseNelsonR2, fitBoxCox, fitIsoPercentile, fitJohnson, focusDomainOf, focusedProblemsMd, genRow, inv4, isoScan, isoStat, issueCardBoardSet, issueCardMetrics, issueCaseCounts, mcdThr, med, mulberry, nelson1Level, nelsonAfterS0, normGen, passFailMatrix, passFailMatrix0, poissonLogSumExp, poissonSf, resolutionOf, robZBig, robZThr, robZp, robZpTxt, robZq, robust, selMed, statsDataCsv, statsRows, strokeCalP, winsor, wipeCalP, wipeStat, wipeStatBuf, withScopeCsv };
