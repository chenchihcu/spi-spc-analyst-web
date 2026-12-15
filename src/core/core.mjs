/* 統計核心（由原 spi-spc.html 的核心腳本區塊無改動搬出）。分拆為 core/、domain/ 的工作見 docs/spec-p1-restructure.md */
import { EVIDENCE_KINDS, PENDING_VERIFY_LABEL, spatialChartUnavailableText, hasValidSpatialXY, issueFactsEvidenceKind, issueInferenceEvidenceKind, crossEvidenceKind, evidenceKindBadge, reportSpatialExclusionLines, scatterDisplayDisclosure, overviewCpkSnapshotKey, formatOverviewCpkKpi, validateKbRulesPayload, issueMetricLabel, issueCollapsedSummary, REL_CHART_TYPES, relChartAxisKey, relChartDuplicateReason, relChartCollinearityReject, normPadKeyForCoverage, computePadCoverage, parseGeometryPadListCsv, gateKpiPendingVerify, paretoGroupKey, aggregateParetoByVendor, isTwoSidedSpec, computeSidedPpmBlock, formatSidedPpmBlock } from "../../lib/windows-parity.mjs";
import { _extStrokeNorm, calcGChart, calcLaneyUChart, calcAcfPacf, calcCaCpQuadrant, calcRollingCpk, calcVarianceComponents, calcMultiVari, calcOffsetEllipse, calcBoardProfileXY, calcApertureOrientation, calcDoeInteraction } from "../../lib/spi-stats-ext.mjs";
import * as GERBER from "../../lib/gerber-pads.mjs";
import { FIELDS, NUMF, safeId, normH, autoMap, findCol, PLACE_COLS, MEASURE_SIDE_COLS, placementSide, headerPlaceUnit, WIDE_KEY_COLS, wideCols, wideRole, isWide } from "../../lib/import-schema.mjs";
/* ============ 統計核心 ============ */
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
const mean=a=>{let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s/a.length}; /* 迴圈累加（與 reduce 同為由左至右，結果相同）：大量資料時快數倍 */
/* 每個焊墊取第一筆量測當代表（設計值計算用）；不假設每個焊墊在第一片板都有量測 */
function padReps(R){const m=new Map();for(const r of R)if(!m.has(r.pad))m.set(r.pad,r);return[...m.values()]}
/* 最小／最大值：與 Math.min(...a)／Math.max(...a) 相同（含 NaN 傳遞與數值轉型），但不展開大陣列（資料量大時展開會堆疊溢位） */
/* 資料指紋（問題偵測結果快取用）：每列全部欄位（不含衍生的 hpct）混入兩組 32 位元 FNV 雜湊。
   數值以 IEEE-754 位元混入；欄位名與文字值以「首次出現序號」混入，最後再把所有不重複文字依序雜湊一次（同一份資料順序相同，序號就相同） */
const FP_F64=new Float64Array(1),FP_U32=new Uint32Array(FP_F64.buffer);
function rowsFingerprint(rows){let a=2166136261,b=3735928559,x=0;const ids=new Map(),id=t=>{let v=ids.get(t);if(v===undefined){v=ids.size+1;ids.set(t,v)}return v};
  for(const r of rows){for(const k in r){if(k==="hpct")continue;const v=r[k];x=id(k);a=Math.imul(a^x,16777619);b=Math.imul(b^x,2246822519);
      if(typeof v==="number"){FP_F64[0]=v;x=FP_U32[0];a=Math.imul(a^x,16777619);b=Math.imul(b^x,2246822519);x=FP_U32[1]}
      else x=v==null?(v===null?-1:-2):-2-id(typeof v==="object"?JSON.stringify(v):String(v));
      a=Math.imul(a^x,16777619);b=Math.imul(b^x,2246822519)}a=Math.imul(a^-9,16777619);b=Math.imul(b^-9,2246822519)}
  for(const t of ids.keys()){for(let i=0;i<t.length;i++){x=t.charCodeAt(i);a=Math.imul(a^x,16777619);b=Math.imul(b^x,2246822519)}a=Math.imul(a^-7,16777619);b=Math.imul(b^-7,2246822519)}
  return rows.length+":"+(a>>>0).toString(36)+"."+(b>>>0).toString(36)}
function minMax(a,fn){let lo=Infinity,hi=-Infinity;for(const x of a){const v=+fn(x);if(v!==v)return[NaN,NaN];if(v<lo)lo=v;if(v>hi)hi=v}return[lo,hi]}
function sd(a){if(a.length<2)return 0;const m=mean(a);let s=0;for(let i=0;i<a.length;i++)s+=(a[i]-m)**2;return Math.sqrt(s/(a.length-1))}
function quant(sorted,p){const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo)}
function lgamma(z){const g=7,c=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];if(z<0.5)return Math.log(Math.PI/Math.sin(Math.PI*z))-lgamma(1-z);z-=1;let x=c[0];for(let i=1;i<g+2;i++)x+=c[i]/(z+i);const t=z+g+0.5;return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x)}
function c4(n){return n<2?1:Math.sqrt(2/(n-1))*Math.exp(lgamma(n/2)-lgamma((n-1)/2))}
const SQRT_PI=Math.sqrt(Math.PI);
function erfc(x){if(x<0)return 2-erfc(-x);if(x===0)return 1;if(x<1.5){let term=x,sum=x,x2=x*x;for(let k=1;k<50;k++){term*=-x2/k;const add=term/(2*k+1);sum+=add;if(Math.abs(add)<1e-17*Math.abs(sum))break}return 1-(2/SQRT_PI)*sum}let f=x,C=f,D=0;for(let m=1;m<=60;m++){const a=m/2,b=x;D=b+a*D;if(D===0)D=1e-30;C=b+a/C;if(C===0)C=1e-30;D=1/D;const delta=C*D;f*=delta;if(Math.abs(delta-1)<1e-16)break}return(Math.exp(-x*x)/SQRT_PI)/f}
function erf(x){return 1-erfc(x)}
const Phi=z=>z<0?0.5*erfc(-z/Math.SQRT2):1-0.5*erfc(z/Math.SQRT2);
function invPhi(p){const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],c=[-0.007784894002430293,-0.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],d=[0.007784695709041462,0.3224671290700398,2.445134137142996,3.754408661907416],pl=0.02425;let q,r;if(p<pl){q=Math.sqrt(-2*Math.log(p));return(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)}if(p>1-pl){q=Math.sqrt(-2*Math.log(1-p));return-(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)}q=p-0.5;r=q*q;return(((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1)}
function pearson(x,y){const n=x.length;if(n<3)return NaN;const mx=mean(x),my=mean(y);let sxy=0,sxx=0,syy=0;for(let i=0;i<n;i++){const dx=x[i]-mx,dy=y[i]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy}return sxy/Math.sqrt(sxx*syy)}
function adSampleHash(vals){let h=2166136261>>>0;const fin=[];for(const x of vals)if(Number.isFinite(x))fin.push(x);fin.sort((a,b)=>a-b);for(let i=0;i<fin.length;i++){const v=fin[i];h^=(Math.imul(Math.floor(v*1e6)>>>0,2654435761)>>>0);h=Math.imul(h,16777619)>>>0;h^=i>>>0}return (h^fin.length)>>>0}
function adSample(vals,max=4000){if(vals.length<=max)return vals;const fin=[];for(const x of vals)if(Number.isFinite(x))fin.push(x);if(fin.length<=max)return fin.length===vals.length?vals:fin;fin.sort((a,b)=>a-b);const n=fin.length,rng=(a=>()=>{a+=0x6D2B79F5;a=Math.imul(a^a>>>15,a|1);a^=a+Math.imul(a^a>>>7,a|61);return((a^a>>>14)>>>0)/4294967296})(adSampleHash(vals)||1);const idx=new Uint32Array(n);for(let i=0;i<n;i++)idx[i]=i;for(let i=0;i<max;i++){const j=i+Math.floor(rng()*(n-i)),t=idx[i];idx[i]=idx[j];idx[j]=t}const out=new Array(max);for(let i=0;i<max;i++)out[i]=fin[idx[i]];return out}
function andersonDarling(vals){const n=vals.length;if(n<8)return{A:NaN,p:NaN};const s=Float64Array.from(vals);s.sort();const m=mean(s),d=sd(s);if(!d)return{A:NaN,p:NaN};const F=new Float64Array(n),invD=1/d;for(let i=0;i<n;i++)F[i]=Math.min(Math.max(Phi((s[i]-m)*invD),1e-12),1-1e-12);let S=0;for(let i=0;i<n;i++)S+=(2*i+1)*(Math.log(F[i])+Math.log(1-F[n-1-i]));const A=-n-S/n,As=A*(1+0.75/n+2.25/(n*n));let p;if(As>=0.6)p=Math.exp(1.2937-5.709*As+0.0186*As*As);else if(As>=0.34)p=Math.exp(0.9177-4.279*As-1.38*As*As);else if(As>=0.2)p=1-Math.exp(-8.318+42.796*As-59.938*As*As);else p=1-Math.exp(-13.436+101.14*As-223.73*As*As);return{A:As,p:Math.min(Math.max(p,0),1)}}
function skewKurt(a){const n=a.length;if(n<4)return{skew:NaN,kurt:NaN};const m=mean(a),d=sd(a);if(!d)return{skew:NaN,kurt:NaN};let s3=0,s4=0;for(const v of a){const z=(v-m)/d;s3+=z**3;s4+=z**4}const G1=(n/((n-1)*(n-2)))*s3;const G2=((n*(n+1))/((n-1)*(n-2)*(n-3)))*s4-(3*(n-1)*(n-1))/((n-2)*(n-3));return{skew:G1,kurt:G2}}

function poly(cc, nord, x){let ret=cc[0];if(nord>1){let p=x*cc[nord-1];for(let j=nord-2;j>0;j--)p=(p+cc[j])*x;ret+=p}return ret}
function shapiroWilk(vals){
  const n=vals.length;
  if(n<3)return{valid:false,reason:"樣本數需 ≥ 3",w:NaN,W:NaN,p:NaN};
  if(n>5000)return{valid:false,reason:"樣本數超過 5000，請以 Anderson-Darling 為主",w:NaN,W:NaN,p:NaN};
  const x=Float64Array.from(vals);x.sort();const small=1e-19;
  const range=x[n-1]-x[0];if(range<small)return{valid:false,reason:"資料變異為零",w:1,W:1,p:1};
  const g=[-2.273,0.459],c1=[0,0.221157,-0.147981,-2.07119,4.434685,-2.706056],c2=[0,0.042981,-0.293762,-1.752461,5.682633,-3.582633],c3=[0.544,-0.39978,0.025054,-6.714e-4],c4=[1.3822,-0.77857,0.062767,-0.0020322],c5=[-1.5861,-0.31082,-0.083751,0.0038915],c6=[-0.4803,-0.082676,0.0030302];
  const nn2=Math.floor(n/2),a=new Float64Array(nn2+1),an=n;
  if(n===3){a[1]=0.70710678}else{
    const an25=an+0.25;let summ2=0;for(let i=1;i<=nn2;i++){a[i]=invPhi((i-0.375)/an25);summ2+=a[i]*a[i]}summ2*=2;const ssumm2=Math.sqrt(summ2),rsn=1/Math.sqrt(an),a1=poly(c1,6,rsn)-a[1]/ssumm2;
    let i1,fac;if(n>5){i1=3;const a2=-a[2]/ssumm2+poly(c2,6,rsn);fac=Math.sqrt((summ2-2*a[1]*a[1]-2*a[2]*a[2])/(1-2*a1*a1-2*a2*a2));a[2]=a2}else{i1=2;fac=Math.sqrt((summ2-2*a[1]*a[1])/(1-2*a1*a1))}
    a[1]=a1;for(let i=i1;i<=nn2;i++)a[i]/=-fac;
  }
  let sa=-a[1],sx=x[0]/range;for(let i=1,j=n-1;i<n;j--){const xi=x[i]/range;sx+=xi;i++;if(i!==j)sa+=Math.sign(i-j)*a[Math.min(i,j)]}
  sa/=n;sx/=n;let ssa=0,ssx=0,sax=0;for(let i=0,j=n-1;i<n;i++,j--){const asa=(i!==j?Math.sign(i-j)*a[1+Math.min(i,j)]:0)-sa,xsx=x[i]/range-sx;ssa+=asa*asa;ssx+=xsx*xsx;sax+=asa*xsx}
  const ssassx=Math.sqrt(ssa*ssx),w1=((ssassx-sax)*(ssassx+sax))/(ssa*ssx),w=1-w1;
  let pw=1;if(n===3){const pi6=1.90985931710274,stqr=1.0471975511966;pw=pi6*(Math.asin(Math.sqrt(w))-stqr);return{valid:true,reason:"",w,W:w,p:Math.max(0,pw)}}
  const y=Math.log(w1),xx=Math.log(an);let m,s;
  if(n<=11){const gamma=poly(g,2,an);if(y>=gamma)return{valid:true,reason:"",w,W:w,p:1e-99};const yt=-Math.log(gamma-y);m=poly(c3,4,an);s=Math.exp(poly(c4,4,an));pw=1-Phi((yt-m)/s)}
  else{m=poly(c5,4,xx);s=Math.exp(poly(c6,3,xx));pw=1-Phi((y-m)/s)}
  return{valid:true,reason:"",w,W:w,p:Math.min(Math.max(pw,0),1)};
}

function betaInc(x,a,b){
  if(x<=0)return 0;if(x>=1)return 1;if(x>(a+1)/(a+b+2))return 1-betaInc(1-x,b,a);
  const lbeta=lgamma(a)+lgamma(b)-lgamma(a+b),front=Math.exp(Math.log(x)*a+Math.log(1-x)*b-lbeta);
  const TINY=1e-30;let f=1.0,c=1.0,d=0.0;
  for(let m=1;m<=300;m++){
    const m2=2*m;let num=-(a+m-1)*(a+b+m-1)*x/((a+m2-2)*(a+m2-1));
    d=1+num*d;if(Math.abs(d)<TINY)d=TINY;d=1/d;c=1+num/c;if(Math.abs(c)<TINY)c=TINY;f*=c*d;
    num=m*(b-m)*x/((a+m2-1)*(a+m2));d=1+num*d;if(Math.abs(d)<TINY)d=TINY;d=1/d;c=1+num/c;if(Math.abs(c)<TINY)c=TINY;f*=c*d;
    if(Math.abs(c*d-1.0)<1e-15)break;
  }
  return(front/a)*(1/f);
}
function invBeta(q,a,b){let lo=0,hi=1,mid=0.5;for(let i=0;i<80;i++){mid=(lo+hi)/2;if(betaInc(mid,a,b)<q)lo=mid;else hi=mid}return mid}
function invF(q,d1,d2){const x=invBeta(q,d1/2,d2/2);return(d2*x)/(d1*(1-x))}

const AIAG_CONSTANTS={
  2:{A2:1.880,D3:0,D4:3.267,d2:1.128,d3:0.853,A3:2.659,B3:0,B4:3.267,c4:0.7979},
  3:{A2:1.023,D3:0,D4:2.574,d2:1.693,d3:0.888,A3:1.954,B3:0,B4:2.568,c4:0.8862},
  4:{A2:0.729,D3:0,D4:2.282,d2:2.059,d3:0.880,A3:1.628,B3:0,B4:2.266,c4:0.9213},
  5:{A2:0.577,D3:0,D4:2.114,d2:2.326,d3:0.864,A3:1.427,B3:0,B4:2.089,c4:0.9400},
  6:{A2:0.483,D3:0,D4:2.004,d2:2.534,d3:0.848,A3:1.287,B3:0.030,B4:1.970,c4:0.9515},
  7:{A2:0.419,D3:0.076,D4:1.924,d2:2.704,d3:0.833,A3:1.182,B3:0.118,B4:1.882,c4:0.9594},
  8:{A2:0.373,D3:0.136,D4:1.864,d2:2.847,d3:0.820,A3:1.099,B3:0.185,B4:1.815,c4:0.9650},
  9:{A2:0.337,D3:0.184,D4:1.816,d2:2.970,d3:0.808,A3:1.032,B3:0.239,B4:1.761,c4:0.9693},
  10:{A2:0.308,D3:0.223,D4:1.777,d2:3.078,d3:0.797,A3:0.975,B3:0.284,B4:1.716,c4:0.9727}
};

function computeXbarR(st,rows,m,isZeroSd,overallSd){
  const n=Math.round(st.xrSize||4);
  if(n<2||n>10)return{rejected:true,reason:`小子群組 X̄-R 僅支援 n=2~10（目前 n=${n}），n>10 請改用 X̄-S 管制圖`,n,k:0,pts:[],r:[],uclX:NaN,lclX:NaN,uclR:NaN,lclR:NaN,rbar:NaN,sigmaHat:NaN,cl:NaN};
  const mode=st.xrMode||"board",subgroups=[];
  if(mode==="pad"){
    const padMap=new Map();
    for(const r of rows){let a=padMap.get(r.pad);if(!a)padMap.set(r.pad,a=[]);a.push(r)}
    for(const[pad,rs]of padMap){
      for(let i=0;i+n<=rs.length;i+=n){
        const chunk=rs.slice(i,i+n),vs=chunk.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
        subgroups.push({lab:`${pad}-${Math.floor(i/n)+1}`,mean:subMean,r:rVal,n});
      }
    }
  }else{
    const bMap=new Map();
    for(const r of rows){let a=bMap.get(r.board);if(!a)bMap.set(r.board,a=[]);a.push(r)}
    for(const[board,rs]of bMap){
      if(rs.length===n){
        const vs=rs.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
        subgroups.push({lab:board,mean:subMean,r:rVal,n});
      }else{
        for(let i=0;i+n<=rs.length;i+=n){
          const chunk=rs.slice(i,i+n),vs=chunk.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
          const lab=rs.length>n?`${board}-${Math.floor(i/n)+1}`:board;
          subgroups.push({lab,mean:subMean,r:rVal,n});
        }
      }
    }
  }
  const k=subgroups.length,c=AIAG_CONSTANTS[n];
  if(k<5)return{rejected:true,reason:`子群組數不足（需 ≥5，本資料 k=${k}）`,n,k,pts:[],r:[],uclX:NaN,lclX:NaN,uclR:NaN,lclR:NaN,rbar:NaN,sigmaHat:NaN,cl:NaN};
  if(isZeroSd)return{rejected:true,reason:"製程變異為零",n,k,pts:[],r:[],uclX:NaN,lclX:NaN,uclR:NaN,lclR:NaN,rbar:NaN,sigmaHat:NaN,cl:NaN};
  const xbarbar=mean(subgroups.map(g=>g.mean)),rbar=mean(subgroups.map(g=>g.r));
  const uclX=xbarbar+c.A2*rbar,lclX=xbarbar-c.A2*rbar,uclR=c.D4*rbar,lclR=c.D3*rbar,sigmaHat=rbar/c.d2;
  const sigX=(c.A2*rbar)/3;
  const pts=subgroups.map(g=>({lab:g.lab,v:g.mean,ucl:uclX,lcl:lclX,z:sigX>0?(g.mean-xbarbar)/sigX:0}));
  const r=subgroups.map(g=>({lab:g.lab,v:g.r,cl:rbar,ucl:uclR,lcl:lclR}));
  return{rejected:false,reason:"",n,k,cl:xbarbar,rbar,uclX,lclX,uclR,lclR,sigmaHat,pts,r};
}

function matInvAndCond(S){
  const p=S.length;
  if(p===1){const s2=S[0][0];if(s2<=0||!isFinite(s2))return{det:s2,cond:Infinity,inv:null};return{det:s2,cond:1,inv:[[1/s2]]}}
  const A=S.map(row=>[...row]);
  for(let it=0;it<60;it++){
    let maxOff=0,p_idx=0,q_idx=1;
    for(let i=0;i<p;i++){for(let j=i+1;j<p;j++){if(Math.abs(A[i][j])>maxOff){maxOff=Math.abs(A[i][j]);p_idx=i;q_idx=j}}}
    if(maxOff<1e-15)break;
    const phi=0.5*Math.atan2(2*A[p_idx][q_idx],A[p_idx][p_idx]-A[q_idx][q_idx]),c=Math.cos(phi),s=Math.sin(phi);
    const App=c*c*A[p_idx][p_idx]+2*s*c*A[p_idx][q_idx]+s*s*A[q_idx][q_idx];
    const Aqq=s*s*A[p_idx][p_idx]-2*s*c*A[p_idx][q_idx]+c*c*A[q_idx][q_idx];
    A[p_idx][q_idx]=0;A[q_idx][p_idx]=0;A[p_idx][p_idx]=App;A[q_idx][q_idx]=Aqq;
    for(let k=0;k<p;k++)if(k!==p_idx&&k!==q_idx){
      const akp=c*A[k][p_idx]+s*A[k][q_idx],akq=-s*A[k][p_idx]+c*A[k][q_idx];
      A[k][p_idx]=akp;A[p_idx][k]=akp;A[k][q_idx]=akq;A[q_idx][k]=akq;
    }
  }
  const eig=Array.from({length:p},(_,i)=>A[i][i]).sort((a,b)=>b-a);
  let det=1;for(let i=0;i<p;i++)det*=eig[i];
  const maxEig=eig[0],minEig=eig[p-1],cond=(minEig>1e-30&&isFinite(maxEig))?maxEig/minEig:Infinity;
  const M=S.map((row,i)=>[...row,...Array.from({length:p},(_,j)=>i===j?1:0)]);
  for(let i=0;i<p;i++){
    let maxRow=i;for(let k=i+1;k<p;k++)if(Math.abs(M[k][i])>Math.abs(M[maxRow][i]))maxRow=k;
    const tmp=M[i];M[i]=M[maxRow];M[maxRow]=tmp;const pivot=M[i][i];
    if(Math.abs(pivot)<1e-15||!isFinite(pivot))return{det:0,cond:Infinity,inv:null};
    for(let j=0;j<2*p;j++)M[i][j]/=pivot;
    for(let k=0;k<p;k++)if(k!==i){const factor=M[k][i];for(let j=0;j<2*p;j++)M[k][j]-=factor*M[i][j]}
  }
  const inv=M.map(row=>row.slice(p));
  return{det,cond,inv};
}

function hotellingT2(boardsData,opts={}){
  const dims=opts.dims&&opts.dims.length?opts.dims:["area","height"],alpha=opts.alpha||0.0027,p=dims.length;let m=boardsData.length;
  const minM=Math.max(p+2,11);
  if(m<minM&&!opts.skipGate)return{rejected:true,reason:`板數不足（需 ≥${minM}，目前 m=${m}）`,p,m,uclPhase1:NaN,uclPhase2:NaN,pts:[]};
  const X=boardsData.map(b=>dims.map(d=>b[d]));
  // Phase II：平均向量與共變異只用凍結的 Phase I 板估計（新板不可影響自己的基準）；m 為 Phase I 板數。沒有新板時全部即 Phase I
  const baseIdx=boardsData.map((b,i)=>b.isNew?-1:i).filter(i=>i>=0),hasNew=baseIdx.length<boardsData.length&&baseIdx.length>=minM;
  const B0=hasNew?baseIdx.map(i=>X[i]):X;m=B0.length;
  const meanVec=dims.map((_,j)=>B0.reduce((s,row)=>s+row[j],0)/m);
  const S=Array.from({length:p},()=>Array.from({length:p},()=>0));
  for(const row of B0)for(let j=0;j<p;j++)for(let k=0;k<p;k++)S[j][k]+=(row[j]-meanVec[j])*(row[k]-meanVec[k]);
  for(let j=0;j<p;j++)for(let k=0;k<p;k++)S[j][k]/=Math.max(1,m-1);
  const{det,cond,inv}=matInvAndCond(S);
  if(det<=0||cond>1e12||!inv)return{rejected:true,reason:"共變異矩陣接近奇異或非正定（行列式 ≤ 0 或條件數 > 1e12），可能因變數間高度線性相依（如體積＝面積×高度衍生量），已拒絕計算；建議僅選取面積與高度，或體積與高度",p,m,uclPhase1:NaN,uclPhase2:NaN,pts:[]};
  const q=1-alpha,betaQ=invBeta(q,p/2,(m-p-1)/2),uclPhase1=((m-1)*(m-1)/m)*betaQ;
  const fQ=invF(q,p,m-p),uclPhase2=(p*(m+1)*(m-1)/(m*(m-p)))*fQ;
  const pts=boardsData.map((b,i)=>{
    const diff=dims.map((_,j)=>X[i][j]-meanVec[j]);let t2=0;
    for(let j=0;j<p;j++)for(let k=0;k<p;k++)t2+=diff[j]*inv[j][k]*diff[k];
    const isNew=Boolean(b.isNew),ucl=isNew?uclPhase2:uclPhase1;
    return{board:b.board,T2:t2,ucl,isNew,ooc:t2>ucl};
  });
  return{rejected:false,reason:"",p,m,uclPhase1,uclPhase2,pts,meanVec,covMat:S};
}

let SPI_PROCESS_KB_RULES=[
  {id:"R001",type:"Local Issue",desc:"特定位置連續多批次 Volume 偏低且 Heatmap 高亮集中",causes:["① 鋼板堵孔","② 鋼板磨損（局部）","③ Pad 設計尺寸問題"],action:"鋼板清潔記錄 / 目視檢查開口 / 開口尺寸量測"},
  {id:"R002",type:"Global Drift",desc:"全板 Volume 緩慢系統性下降",causes:["① 錫膏消耗未補充","② 刮刀壓力漸增","③ 錫膏黏度上升（老化）"],action:"錫膏補充 Log / 刮刀壓力 Log / 錫膏使用時間"},
  {id:"R003",type:"Global Shift",desc:"Volume 均值在特定時間點後整體偏移",causes:["① 換錫膏批次（黏度差異）","② 換班操作差異","③ 刮刀更換"],action:"換料批號記錄 / IQC 黏度數據 / 班別對應時間軸"},
  {id:"R004",type:"Variation Issue",desc:"Volume 沿 X 方向呈線性梯度分佈",causes:["① 刮刀左右壓力不均","② 刮刀傾角偏斜","③ PCB 固定夾具不平"],action:"刮刀 L/R 壓力感測器差值 / 刮刀傾角校正記錄"},
  {id:"R005",type:"Variation Issue",desc:"Volume 沿 Y 方向（印刷方向）呈梯度",causes:["① 刮刀速度不均（加速/減速段）","② 印刷行程起終點壓力"],action:"刮刀速度 Profile 記錄 / 印刷行程設定"},
  {id:"R006",type:"Variation Issue",desc:"Volume 與 Height 同步波動，無局部集中",causes:["① 刮刀壓力設定偏低（錫膏轉印率不足）","② 刮刀磨損（刮刀面不均勻接觸）"],action:"刮刀壓力設定值 / 刮刀磨耗目視 / 印刷壓力試驗"},
  {id:"R007",type:"Variation Issue",desc:"製程能力 Cpk 下降但均值不變",causes:["① 刮刀速度不穩定","② 鋼板固定鬆動","③ 錫膏局部乾燥"],action:"刮刀速度 Log / 鋼板夾緊確認 / 錫膏表面觀察"},
  {id:"R008",type:"Local Issue",desc:"刮刀到達前端時錫膏量不足",causes:["① 刮刀前端錫膏滾動量不足","② 錫膏補充位置偏後"],action:"刮刀前端目視 / 錫膏補充量與位置"},
  {id:"R009",type:"Variation Issue",desc:"Volume 出現兩種中心值，無固定位置",causes:["① 兩種錫膏黏度混用（未充分攪拌）","② 錫膏新舊交接（剩餘+新補）"],action:"攪拌時間記錄 / 錫膏補充時機 / 同批次黏度量測"},
  {id:"R010",type:"Global Drift",desc:"Volume 下降與溫度上升時間相關",causes:["① 錫膏黏度因溫度下降（流動性增加→轉印率下降）","② 錫膏乾燥加速"],action:"環境溫濕度 Log / 錫膏使用時間 / 印刷間隔時間"},
  {id:"R011",type:"Global Shift",desc:"均值偏低且分佈偏態，開啟新罐後出現",causes:["① 新批次錫膏黏度規格差異","② 錫膏儲存溫度不當（黏度偏高）"],action:"IQC 黏度報告 / 儲存溫度記錄 / 批號差異比對"},
  {id:"R012",type:"Variation Issue",desc:"Volume 隨機高低波動，無趨勢",causes:["① 錫膏攪拌不足（表面乾燥層）","② 錫膏接近使用壽命"],action:"攪拌記錄 / 錫膏開封時間 / 每 2hr 黏度量測"},
  {id:"R013",type:"Global Drift",desc:"X 方向對位系統性偏移，Y 方向正常",causes:["① PCB X 方向熱膨脹","② 視覺對位 X 軸補正漂移"],action:"對位 Log X/Y 補正值 / 溫濕度 Log / PCB 材質膨脹係數"},
  {id:"R014",type:"Global Drift",desc:"對位在兩個方向均有系統性偏移",causes:["① 視覺系統基準點漂移","② PCB 整體熱膨脹（等向性）","③ 視覺 Calibration 過期"],action:"視覺系統 Calibration 日期 / 基準 Fiducial 確認 / 重新對位校正"},
  {id:"R015",type:"Local Issue",desc:"特定角落或中央區域持續對位偏移",causes:["① PCB 翹曲（區域性）","② 鋼板局部變形","③ 特定 Fiducial 污染/損傷"],action:"PCB 翹曲量測 / 鋼板目視 / Fiducial Mark 清潔確認"},
  {id:"R016",type:"Component Issue",desc:"特定元件 Pad 面積轉印不足",causes:["① Pad 氧化（潤濕性下降）","② 鋼板開口對應位置堵塞","③ Pad 尺寸設計偏小"],action:"Pad 表面處理確認 / 鋼板對應開口量測 / Gerber 設計核對"},
  {id:"R017",type:"Global Drift",desc:"對位偏移呈週期性規律",causes:["① PCB 夾持位置每批不一致","② 操作員每班重置習慣差異"],action:"PCB 夾持 SOP 確認 / 每班首件對位記錄"},
  {id:"R018",type:"Global Shift",desc:"對位在某時間點後均值整體偏移",causes:["① 機台振動（附近設備啟動）","② 鋼板重新安裝後未歸零","③ 視覺系統斷線重連"],action:"鋼板安裝記錄 / 視覺系統 Log / 鄰近設備運作記錄"},
  {id:"R019",type:"Global Drift",desc:"Volume 隨環境溫度週期性變化",causes:["① 錫膏黏度溫度敏感性高","② 廠房空調午後效能下降"],action:"空調 Log / 印刷區溫濕度連續監控 / 錫膏溫度補正SOP"},
  {id:"R020",type:"Variation Issue",desc:"量與對位同時變差，無固定方向",causes:["① 環境振動（地面振動源）","② 機台固定螺絲鬆動"],action:"機台振動量測 / 固定螺絲確認 / 振動源排查"},
  {id:"R021",type:"Local Issue",desc:"靠鋼板框邊的 Pad 轉印不足",causes:["① 鋼板張力不足（邊緣翹曲）","② 鋼板貼合壓力不足"],action:"鋼板張力量測 / 鋼板貼合確認 / 邊緣 Pad 目視"},
  {id:"R022",type:"Local Issue",desc:"PCB 上兩個區域高度不同",causes:["① PCB 翹曲（中央鼓起）","② 兩種元件 Pad 高度設計差異"],action:"PCB 翹曲 3D 量測 / 設計圖確認 Pad 高度規格"},
  {id:"R023",type:"Global Shift",desc:"Volume 整體偏高（過量）",causes:["① 刮刀壓力設定過低（錫膏殘留過多）","② 新批次錫膏黏度偏低"],action:"刮刀壓力設定 / 新錫膏黏度量測 / 轉印率計算"},
  {id:"R024",type:"Local Issue",desc:"開口面積與體積同步不足",causes:["① 鋼板開口堵塞（部分堵）","② 鋼板開口變形縮小"],action:"鋼板開口顯微鏡檢查 / 開口尺寸量測 / 鋼板清洗後重測"},
  {id:"R025",type:"Global Drift",desc:"慢速累積性對位偏移",causes:["① 機台導軌熱膨脹","② 長時間運行機械磨損累積"],action:"機台溫度 Log / 導軌磨耗紀錄 / 定期 Calibration 週期"},
  {id:"R026",type:"Component Issue",desc:"特定元件類型 Pad 整列體積偏低",causes:["① 元件 Pad 設計開口比偏小（AR值不足）","② 同排鋼板開口角度問題"],action:"開口比(AR) = 開口面積/孔壁面積計算 / 設計審查"},
  {id:"R027",type:"Global Shift",desc:"量與高度同步突降，非漸進",causes:["① 鋼板重新安裝位置偏移（印刷位置不對）","② 刮刀突然壓力異常"],action:"鋼板安裝紀錄 / 刮刀壓力即時 Log / 首件確認記錄"},
  {id:"R028",type:"Component Issue",desc:"某幾片 PCB 全面體積偏低",causes:["① 特定 PCB 批次 Pad 表面處理不良","② PCB 板厚偏差（影響離板）"],action:"PCB 批號追溯 / Pad 表面 IQC 報告 / 板厚量測"},
  {id:"R029",type:"Global Drift",desc:"對位偏移與溫度具有相關性",causes:["① PCB/機台熱膨脹係數差異","② 視覺系統感測器溫漂"],action:"溫度-偏移相關性分析 / 熱膨脹補正係數設定"},
  {id:"R030",type:"Variation Issue",desc:"少量極端低值拉低 Cpk，主體正常",causes:["① 偶發性鋼板離板不良（Peeling 不順）","② 偶發性氣泡/異物"],action:"離板速度設定 / 鋼板底面清潔頻率 / 異物目視確認"}
];
let SPI_KB_RULES_VERSION="2026.10.29（內建）";
let SPI_KB_RULES_LOAD_ERROR=null;
const SPI_KB_EXPECTED_FP="324914ac9c57c9cb";
async function loadSpiKbRules(){
  try{
    /* 離線版把規則 JSON 內嵌在 window.SPI_KB_RULES，不另外下載 */
    let payload=typeof window!=="undefined"&&window.SPI_KB_RULES?JSON.parse(JSON.stringify(window.SPI_KB_RULES)):null;
    if(!payload){const r=await fetch("vendor/spi-process-kb-rules.json",{cache:"no-cache"});
      if(!r.ok)throw new Error(`HTTP ${r.status}`);
      payload=await r.json()}
    const v=validateKbRulesPayload(payload,SPI_KB_EXPECTED_FP);
    if(!v.ok)throw new Error(v.error);
    SPI_PROCESS_KB_RULES=v.rules;
    SPI_KB_RULES_VERSION=v.version;
    SPI_KB_RULES_LOAD_ERROR=null;
  }catch(e){SPI_KB_RULES_LOAD_ERROR=e.message||String(e)}
  if(typeof S!=="undefined"&&S.tab==="cross"&&typeof renderTab==="function")renderTab();
}
if(typeof window!=="undefined"&&window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{loadSpiKbRules,getSpiKbRules:()=>SPI_PROCESS_KB_RULES,getSpiKbRulesLoadError:()=>SPI_KB_RULES_LOAD_ERROR});

function updatePadCoverageState(){
  if(!S.geometryPads||!S.geometryPads.length){S.padCoverage=null;S.pendingVerify=false;return}
  const meas=[...new Set(S.rows.map(r=>r.pad))];
  S.padCoverage=computePadCoverage(S.geometryPads,meas);
  S.pendingVerify=!!(S.padCoverage&&S.padCoverage.pendingVerify);
}

/* Nelson 8 規則：輸入標準化 z 序列 */
const NELSON=[
 {id:1,name:"1 點超出 3σ",hint:"突發特殊原因：堵孔、刮刀撞擊、單板支撐異常"},
 {id:2,name:"連續 9 點在中心線同側",hint:"製程平均偏移：鋼板張力、錫膏批次或參數改變"},
 {id:3,name:"連續 6 點遞增或遞減",hint:"趨勢漂移：錫膏乾化、刮刀磨耗、擦拭週期過長"},
 {id:4,name:"連續 14 點上下交錯",hint:"兩個來源交替：雙刮刀前後向、兩條軌道混線"},
 {id:5,name:"3 點中 2 點超出 2σ 同側",hint:"中度偏移初期警訊"},
 {id:6,name:"5 點中 4 點超出 1σ 同側",hint:"小幅持續偏移"},
 {id:7,name:"連續 15 點在 1σ 內",hint:"變異異常偏小：管制界限過寬或資料分層混合"},
 {id:8,name:"連續 8 點皆在 1σ 外（兩側）",hint:"混合分布：多台印刷機或多鋼板交替"}];
/* allow：此圖適用的規則編號（計數型、S／MR 圖只用 1–4；EWMA／CUSUM 點彼此不獨立，只用規則 1） */
const XBAR_FA="X̄ 圖界限採板平均移動全距（三向法），已含正常板間變異；穩定製程模擬（10–25 板、每板 30–100 焊墊、含各板焊墊數不等、有無板間變異）下規則 1 每點誤報約 0.21–0.28%（名目 0.27%），規則 1–6、8 合併每點約 1.5–4.7%，低於真 σ 已知時的 2.5–5.9%。";
const XBAR_FA_AI="三向法界限；規則 1 模擬誤報約名目 0.27%";
/* 三向管制圖（Wheeler）：X̄ 圖每板平均的 σ 取自板平均依序移動全距（σ̂板平均 = MR̄/1.128），已含正常的板間變異。
   各板焊墊數 nᵢ 不同時，每個移動全距依相鄰兩板的 hⱼ = (1/nⱼ + 1/nⱼ₋₁)/2 標準化：
   求 σ̂板間² ≥ 0 使 平均 |dⱼ| / √(σ̂板間² + σ̂組內²·hⱼ) = 1.128，σᵢ = √(σ̂板間² + σ̂組內²/nᵢ)；
   σ̂板間² = 0 時仍讓 σᵢ = √k·σ̂組內/√nᵢ（k 由同一等式求出），不以 σ̂組內/√nᵢ 為下限。
   各板 n 相同時 σᵢ 恆等於 MR̄/1.128。不設下限：下限在無板間變異時會讓每點誤報降到名目的 1/10 以下；
   不用相減式 σ̂板平均² + σ̂組內²(1/nᵢ − 1/n̄)：n 不等時大 n 板的 σᵢ 會趨近 0（tests/verdict-sim.test.mjs 三向界限模擬） */
function threeWaySigma(means,ns,sigmaW){
  const m=means.length,d=[],h=[];for(let i=1;i<m;i++){d.push(Math.abs(means[i]-means[i-1]));h.push((1/ns[i]+1/ns[i-1])/2)}
  const sbm=d.length?mean(d)/1.128:NaN,w2=isFinite(sigmaW)?sigmaW*sigmaW:NaN;
  if(!d.length||!(w2>0))return{sigmaBM:sbm,sigmaB:NaN,se:ns.map(()=>NaN)};
  const g=b=>{let t=0;for(let j=0;j<d.length;j++)t+=d[j]/Math.sqrt(b+w2*h[j]);return t/d.length},g0=g(0);
  if(!(g0>1.128)){const k=g0>0?(g0/1.128)**2:1;return{sigmaBM:sbm,sigmaB:0,se:ns.map(n=>Math.sqrt(k*w2/n))}}
  let lo=0,hi=w2;while(g(hi)>1.128)hi*=2;
  for(let it=0;it<60;it++){const mid=(lo+hi)/2;if(g(mid)>1.128)lo=mid;else hi=mid}
  const b2=(lo+hi)/2;return{sigmaBM:sbm,sigmaB:Math.sqrt(b2),se:ns.map(n=>Math.sqrt(b2+w2/n))}}
/* X̄ 圖 σ 來源說明（純文字）：板平均 MR̄ ÷ 1.128 與拆出的板間、組內成分；各板 n 不同時界限依 nᵢ 微調 */
function xbarSigTxt(A,d){const x=A&&A.xs||{},u=A&&METRICS[A.m]?" "+METRICS[A.m].unit:"";
  return `σ̂板平均 ${f(x.sigmaBM,d)}${u}（板平均 MR̄ ÷ 1.128，三向法；σ̂板間 ${f(x.sigmaB,d)}、σ̂組內 ${f(A&&A.sigmaW,d)}）`}
function nelson(z,allow){
  const n=z.length,hits=NELSON.map(r=>({...r,idx:new Set(),na:!!allow&&!allow.includes(r.id)}));
  const add=(k,from,to)=>{for(let j=from;j<=to;j++)hits[k].idx.add(j)};
  for(let i=0;i<n;i++){
    if(Math.abs(z[i])>3)add(0,i,i);
    if(i>=8){const w=z.slice(i-8,i+1);if(w.every(v=>v>0)||w.every(v=>v<0))add(1,i-8,i)}
    if(i>=5){let up=true,dn=true;for(let j=i-4;j<=i;j++){if(!(z[j]>z[j-1]))up=false;if(!(z[j]<z[j-1]))dn=false}if(up||dn)add(2,i-5,i)}
    if(i>=13){
      const w=z.slice(i-13,i+1);let alt=w.length===14&&w.every(Number.isFinite);
      for(let j=i-11;alt&&j<=i;j++){
        const d1=z[j]-z[j-1],d2=z[j-1]-z[j-2];
        if(!Number.isFinite(d1)||!Number.isFinite(d2)||d1===0||d2===0||Math.sign(d1)===Math.sign(d2))alt=false;
      }
      if(alt)add(3,i-13,i)
    }
    if(i>=2){const w=z.slice(i-2,i+1);/* 只標超出 2σ 的點，不標整個視窗 */if(w.filter(v=>v>2).length>=2)for(let j=i-2;j<=i;j++){if(z[j]>2)add(4,j,j)}if(w.filter(v=>v<-2).length>=2)for(let j=i-2;j<=i;j++){if(z[j]<-2)add(4,j,j)}}
    if(i>=4){const w=z.slice(i-4,i+1);/* 只標超出 1σ 的點，不標整個視窗 */if(w.filter(v=>v>1).length>=4)for(let j=i-4;j<=i;j++){if(z[j]>1)add(5,j,j)}if(w.filter(v=>v<-1).length>=4)for(let j=i-4;j<=i;j++){if(z[j]<-1)add(5,j,j)}}
    if(i>=14){if(z.slice(i-14,i+1).every(v=>Math.abs(v)<1))add(6,i-14,i)}
    if(i>=7){const w=z.slice(i-7,i+1);if(w.every(v=>Number.isFinite(v)&&Math.abs(v)>1)&&w.some(v=>v>0)&&w.some(v=>v<0))add(7,i-7,i)}
  }
  if(allow)hits.forEach(h=>{if(h.na)h.idx.clear()});
  const flag=new Set();hits.forEach(h=>{if(h.id!==7)h.idx.forEach(i=>flag.add(i))});
  return{rules:hits.map(h=>({...h,idx:[...h.idx].sort((a,b)=>a-b)})),flag};
}

/* ============ 範例資料：25 片板 × 116 焊墊 ============ */
function buildLayout(){
  const L=[];
  // U1 QFP-48，0.5mm pitch，四邊各 12 pin，本體中心 (16,20)
  const cx=16,cy=20;
  for(let s=0;s<4;s++)for(let k=0;k<12;k++){const o=(k-5.5)*0.5*1.6;let x,y,w,d;
    if(s===0){x=cx+o;y=cy-7;w=0.4;d=1.5}else if(s===1){x=cx+7;y=cy+o;w=1.5;d=0.4}else if(s===2){x=cx-o;y=cy+7;w=0.4;d=1.5}else{x=cx-7;y=cy-o;w=1.5;d=0.4}
    L.push({comp:"U1",group:"U1 QFP",pad:"U1-"+(s*12+k+1),x,y,w,d,shape:"rect"})}
  // U2 BGA 6x6，0.8mm pitch，中心 (42,14)
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)L.push({comp:"U2",group:"U2 BGA",pad:"U2-"+"ABCDEF"[i]+(j+1),x:42+(j-2.5)*1.6,y:14+(i-2.5)*1.6,w:0.55,d:0.55,shape:"round"});
  // C1-C10 0402
  for(let c=0;c<10;c++)for(let p=0;p<2;p++)L.push({comp:"C"+(c+1),group:"C 0402",pad:"C"+(c+1)+"-"+(p+1),x:34+(c%5)*4.6+p*1.0,y:28+Math.floor(c/5)*4.5,w:0.6,d:0.55,shape:"rect"});
  // R1-R6 0603
  for(let r=0;r<6;r++)for(let p=0;p<2;p++)L.push({comp:"R"+(r+1),group:"R 0603",pad:"R"+(r+1)+"-"+(p+1),x:4+(r%3)*5.5+p*1.6,y:33+Math.floor(r/3)*4,w:0.9,d:0.85,shape:"rect"});
  return L;
}
/* 範例資料
   A：原始試產（含 B13 BGA 堵孔、B09 平移、B21 旋轉、B18 起漂移、刮刀梯度、擦拭週期、刮刀前後差）
   B：改版試產（BGA 開孔加大 + 奈米塗層、縮短補錫週期、擦拭改每 3 片）
   DOE：2³ 全因子印刷參數實驗，每組 3 片 */
function sampleData(opt={}){
  const v=opt.variant||"A",r=rng(opt.seed||(v==="A"?20261013:v==="B"?20261020:20261027)),L=buildLayout(),rows=[],NB=v==="DOE"?24:25;
  for(let b=1;b<=NB;b++){
    let drift=b>=18?-(b-17)*1.6:0,shiftX=b===9?58:0,rot=b===21?1.6:0,clog=b===13,wipeK=1;
    const stroke=b%2?2.2:-2.2,wipePos=(b-1)%(v==="B"?3:5);
    let fac=null,dH=0,dA=0,noise=1;
    if(v!=="A"){drift=0;shiftX=0;rot=0;clog=false}
    if(v==="B")wipeK=.4;
    if(v==="DOE"){const c=Math.floor((b-1)/3);fac={pressure:c&1?9:6,speed:c&2?80:40,sep:c&4?3:.5};
      dH=(fac.pressure===9?-5:0)+(fac.speed===80?-3:0);dA=(fac.speed===80?-2:0)+(fac.sep===3?-3:0);noise=fac.sep===3?1.35:1}
    for(const p of L){
      let hMu=120,aMu=100;
      if(p.group==="U2 BGA"){hMu=113;aMu=v==="B"?99:91}
      if(p.group==="R 0603"){hMu=124;aMu=103}
      hMu+=4-(p.x/60)*8;
      let h=hMu+drift+stroke+dH+gauss(r)*5.2*noise,a=aMu+dA+wipePos*wipeK*(p.group==="U1 QFP"?1.5:0.5)+gauss(r)*5.5*noise;
      if(clog&&p.group==="U2 BGA"&&r()<0.45){a=44+r()*16;h-=14}
      if(p.group==="U1 QFP"&&r()<0.004){a=138+r()*10}
      const vol=(h/120)*a*(1+gauss(r)*0.025);
      const row={board:"B"+String(b).padStart(2,"0"),pad:p.pad,comp:p.comp,group:p.group,x:p.x,y:p.y,w:p.w,d:p.d,shape:p.shape,stroke:b%2?"前":"後",
        height:+h.toFixed(1),area:+a.toFixed(1),volume:+vol.toFixed(1),offx:+(shiftX-rot*(p.y-20)+gauss(r)*13).toFixed(1),offy:+(rot*(p.x-30)+gauss(r)*13).toFixed(1)};
      if(fac)Object.assign(row,fac);rows.push(row);
    }
  }
  return rows;
}
/* PHME 2022（Bitron 產線）欄位格式的範例 CSV：拼板 × 子板、偏移以焊墊尺寸 %、含機台判定碼；子板 4 支撐不足（高度偏低） */
function samplePhmeCSV(){const r=rng(424200),L=buildLayout().filter(p=>p.group!=="U2 BGA"),out=["PanelID,FigureID,ComponentID,PinNumber,PadID,Date,Time,PosX(mm),PosY(mm),Volume(%),Height(um),Area(%),OffsetX(%),OffsetY(%),SizeX,SizeY,Result"];
  let t=8*3600;for(let pn=1;pn<=8;pn++)for(let fg=1;fg<=4;fg++){t+=40;const hh=String(Math.floor(t/3600)).padStart(2,"0"),mm=String(Math.floor(t%3600/60)).padStart(2,"0"),ss=String(t%60).padStart(2,"0");
    L.forEach((p,i)=>{let h=120+gauss(r)*5-(fg===4?7:0),a=100+gauss(r)*5.5;if(r()<.004)a=55+r()*10;const v=h/120*a*(1+gauss(r)*.025);
      const ox=gauss(r)*13/(p.w*10),oy=gauss(r)*13/(p.d*10),res=v<70?"W.Insufficient":Math.abs(ox*p.w*10)>60||Math.abs(oy*p.d*10)>60?"E.Position":"OK";
      out.push([`PN${String(pn).padStart(3,"0")}`,fg,p.comp,p.pad.split("-")[1],i+1,"2026/10/12",`${hh}:${mm}:${ss}`,p.x.toFixed(2),p.y.toFixed(2),v.toFixed(1),h.toFixed(1),a.toFixed(1),ox.toFixed(1),oy.toFixed(1),p.w,p.d,res].join(","))})}
  return out.join("\n")}

/* ============ 狀態 ============ */
const METRICS={volume:{label:"體積",short:"體積",unit:"%"},height:{label:"高度",short:"高度",get unit(){return S.heightUnit==="unknown"?"單位未知":"µm"}},hpct:{label:"高度 % 鋼板厚",short:"高度%厚",unit:"%"},area:{label:"面積",short:"面積",unit:"%"},offx:{label:"X 偏移",short:"X 偏移",unit:"µm"},offy:{label:"Y 偏移",short:"Y 偏移",unit:"µm"}};
const DEF_SPECS={volume:{lsl:70,usl:130,tgt:100},height:{lsl:90,usl:150,tgt:120},hpct:{lsl:75,usl:125,tgt:100},area:{lsl:70,usl:130,tgt:100},offx:{lsl:-75,usl:75,tgt:0},offy:{lsl:-75,usl:75,tgt:0}};
const DEFECTS={INS:"少錫（體積 < LSL）",EXC:"多錫（體積 > USL）",BRG:"面積過大（連錫風險，面積 > USL）",LOWH:"高度不足",HIH:"高度過高 / 拉尖",OFF:"印刷偏移"};
const ALL_GRP="__ALL__";
const isAllGrp=g=>g===ALL_GRP||g==="ALL";
/* windows-parity：改由 lib/windows-parity.mjs 匯入 */
/* spi-stats-ext：改由 lib/spi-stats-ext.mjs 匯入 */
/* gerber-pads：改由 lib/gerber-pads.mjs 匯入（GERBER 命名空間） */
/* ---------- 板面圖檔（Gerber）套用到回合：docs/spec-gerber-layout-rfc.md ----------
   只把「零件 → 焊墊索引」與精簡幾何存在 run.info.layout；不改量測列（腳位順序未知，不寫入 x／y） */
const LAYOUT_LAYER_NAME={paste:"錫膏層",copper:"銅箔層",outline:"板框"};
/** 由量測列整理零件：鍵與問題地圖 partMapKey 相同（含子板），座標檔中心（沒有時取該子板實測焊墊座標平均）、焊墊數、腳位名 */
function layoutPartsFromRows(rows){const by=new Map();
  for(const r of rows){if(r.comp==null||r.comp==="")continue;const key=JSON.stringify([r.figure??"","comp",r.comp]);let p=by.get(key);
    if(!p){p={key,ref:String(r.comp),x:NaN,y:NaN,pads:new Set(),real:new Map()};by.set(key,p)}
    if(r.pad!=null)p.pads.add(String(r.pad));
    if(!Number.isFinite(p.x)&&Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){p.x=r.componentX;p.y=r.componentY}
    if(realXY(r)&&!p.real.has(r.pad))p.real.set(r.pad,[r.x,r.y])}
  return[...by.values()].map(p=>{let{x,y}=p;
    if(!Number.isFinite(x)&&p.real.size){x=0;y=0;for(const[a,b]of p.real.values()){x+=a;y+=b}x/=p.real.size;y/=p.real.size}
    const pre=p.ref+"-",pins=[...p.pads].map(s=>s.startsWith(pre)?s.slice(pre.length):s);
    return{key:p.key,ref:p.ref,x,y,n:Math.max(1,p.pads.size),pins}})}
/** 對應用的焊墊：有錫膏層用錫膏層，否則用銅箔層；排除 X2 標為導通孔、導體等非印刷物件 */
function layoutPadSet(layers){const src=layers.paste?"paste":layers.copper?"copper":"";if(!src)return{src,pads:[]};
  const bad=new Set(GERBER.GERBER_NON_PAD_FN);return{src,pads:layers[src].pads.filter(p=>!bad.has(p.fn))}}
const r3=v=>Math.round(v*1000)/1000;
function layoutGeomPads(pads){return pads.map(p=>{const o={x:r3(p.x),y:r3(p.y),w:r3(p.w),h:r3(p.h),s:p.shape};
  if(p.shape==="p"&&p.poly){const st=Math.max(1,Math.ceil(p.poly.length/48));o.poly=p.poly.filter((_,i)=>i%st===0).map(([a,b])=>[r3(a),r3(b)])}
  return o})}
/** 依量測列與已解析圖層建立 run.info.layout；layers：{paste?,copper?,outline?}（parseGerber 結果），ids：[{id,sha256,layer,name}] */
function buildLayoutInfo(rows,layers,ids,source){const{src,pads}=layoutPadSet(layers),parts=layoutPartsFromRows(rows);
  const info={ids,source,src,level:"none",tf:null,rate:0,total:parts.length,matched:{},pinPad:{},unresolved:[],at:{},geom:null};
  if(!src){info.error="需要錫膏層或銅箔層才能標示焊墊";return info}
  /* 座標檔不分子板：各子板同一位號中心相同，只對應一次再展開到各子板，避免被判為焊墊重疊 */
  const groups=new Map();for(const p of parts){const g=`${p.ref}\u0000${p.x}\u0000${p.y}\u0000${p.n}`;let a=groups.get(g);if(!a)groups.set(g,a=[]);a.push(p)}
  const uniq=[...groups.values()].map(a=>({...a[0],id:a[0].key})),members=new Map([...groups.values()].map(a=>[a[0].key,a]));
  const m=GERBER.matchLayoutParts(uniq,pads),matched={},pinPad={},unresolved=[];
  for(const[id,idx]of Object.entries(m.matched))for(const p of members.get(id)){matched[p.key]=idx;if(m.pinPad[id])pinPad[p.key]=m.pinPad[id]}
  for(const u of m.unresolved)for(const p of members.get(u.id)||[])unresolved.push({key:p.key,ref:p.ref,reason:u.reason});
  Object.assign(info,{level:m.level,tf:m.tf,rate:m.rate,matched,pinPad,unresolved,tried:m.tried||null,shared:[...groups.values()].some(a=>a.length>1)});
  if(m.tf)for(const u of unresolved){const p=parts.find(q=>q.key===u.key);if(p&&Number.isFinite(p.x))info.at[u.key]=GERBER.layoutTransform(m.tf,p.x,p.y).map(r3)}
  /* 鋼板開孔（只來自錫膏層）：同一零件全部開孔形狀、尺寸、面積相同才收；尺寸不一（例：QFN 散熱墊）或被清除圖形切除者列出，不猜 */
  info.ap={};info.apMixed=[];
  if(src==="paste")for(const[key,idx]of Object.entries(matched)){const ps=idx.map(k=>pads[k]),p0=ps[0];
    const same=ps.every(p=>!p.complex&&p.shape===p0.shape&&Math.abs(p.L-p0.L)<=1e-3&&Math.abs(p.W-p0.W)<=1e-3&&Math.abs(p.area-p0.area)<=p0.area*.005);
    if(same&&p0.area>0&&p0.perim>0)info.ap[key]=[+p0.L.toFixed(4),+p0.W.toFixed(4),p0.shape,+p0.area.toFixed(5),+p0.perim.toFixed(5)];else info.apMixed.push(key)}
  const outline=layers.outline?layers.outline.draws.map(s=>s.map(r3)):[];
  const bg=src==="paste"&&layers.copper?layoutGeomPads(layers.copper.pads):[];
  const all=[...pads.map(p=>[p.x-p.w/2,p.y-p.h/2,p.x+p.w/2,p.y+p.h/2]),...outline.map(s=>[Math.min(s[0],s[2]),Math.min(s[1],s[3]),Math.max(s[0],s[2]),Math.max(s[1],s[3])])];
  let box=null;for(const b of all)box=box?[Math.min(box[0],b[0]),Math.min(box[1],b[1]),Math.max(box[2],b[2]),Math.max(box[3],b[3])]:b.slice();
  info.geom={pads:layoutGeomPads(pads),bg,outline,box:box&&box.map(r3)};
  return info}
/** 對應結果的一行說明（地圖狀態列、匯入提示共用） */
function layoutStatusText(L){if(!L)return"";const n=Object.keys(L.matched||{}).length,u=(L.unresolved||[]).length,src=LAYOUT_LAYER_NAME[L.src]||"";
  if(L.error)return L.error;
  if(L.level==="none")return`板面圖檔與座標檔對不上（${L.tried?`${L.tried.accepted}／${L.tried.parts} 顆零件對上`:"沒有可對應的零件"}），未套用`;
  const how=L.level==="pad"?"逐焊墊標示":L.level==="ref"?"依圖檔位號標示零件":"依零件標示；無法對應到單一焊墊";
  const tf=L.tf&&(L.tf.o||L.tf.tx||L.tf.ty)?`；已${L.tf.o>=4?"鏡像、":""}${L.tf.o%4?`旋轉 ${(L.tf.o%4)*90}°、`:""}平移 ${L.tf.tx}, ${L.tf.ty} mm`:"";
  return`${src} · ${how} · ${n} 顆零件對上${u?`，${u} 顆對不上`:""}${tf}${L.shared?" · 座標檔不分子板，各子板標在同一份焊墊":""}${L.source==="lookup"?" · 依料號版次套用":""}`}
/* Number.isFinite：空白座標欄解析為 null，全域 isFinite(null) 會當成 0 */
const realXY=r=>Boolean(r&&!r.gridPos&&Number.isFinite(r.x)&&Number.isFinite(r.y));
const compXY=r=>Boolean(r&&Number.isFinite(r.componentX)&&Number.isFinite(r.componentY));
const spatialXY=r=>realXY(r)?{x:r.x,y:r.y,level:"pad"}:compXY(r)?{x:r.componentX,y:r.componentY,level:"comp"}:null;
const hasSpatialXY=r=>Boolean(spatialXY(r));
function buildSpatialPoints(rows,metricKey,preRows){
  const coordRows=preRows||[];
  let hasPad=false;
  if(!preRows){
    for(const r of rows){
      const v=r[metricKey];
      if(v==null||!isFinite(v))continue;
      const xy=spatialXY(r);
      if(!xy)continue;
      if(xy.level==="pad")hasPad=true;
      coordRows.push({r,xy,v});
    }
  }else{
    for(const item of coordRows)if(item.xy.level==="pad"){hasPad=true;break}
  }
  const coordLevel=hasPad?"pad":coordRows.length?"comp":"none";
  const grpMeans={};
  for(const{r,xy,v}of coordRows){
    if(coordLevel==="pad"&&xy.level!=="pad")continue;
    (grpMeans[r.group]=grpMeans[r.group]||[]).push(v);
  }
  for(const g in grpMeans){const a=grpMeans[g];grpMeans[g]=a.reduce((s,x)=>s+x,0)/a.length}
  const ptMap=new Map();
  for(const{r,xy,v}of coordRows){
    if(coordLevel==="pad"&&xy.level!=="pad")continue;
    const key=coordLevel==="pad"?r.pad:(r.comp||r.pad);
    let p=ptMap.get(key);
    if(!p)ptMap.set(key,p={pad:key,x:xy.x,y:xy.y,resSum:0,cnt:0});
    p.resSum+=(v-(grpMeans[r.group]||0));
    p.cnt++;
  }
  let pts=[];
  for(const p of ptMap.values())pts.push({pad:p.pad,x:p.x,y:p.y,val:p.resSum/p.cnt});
  if(pts.length>500){
    const step=Math.ceil(pts.length/500);
    pts=pts.filter((_,idx)=>idx%step===0);
  }
  return{coordRows,coordLevel,pts};
}
const S={rows:[],metrics:[],metric:"volume",group:ALL_GRP,comp:null,chart:"xbars",relChart:"specScatter",pad:null,board:null,specSrc:"sample",partSpec:null,specDraft:null,specsG:null,sqDir:"Y",specs:JSON.parse(JSON.stringify(DEF_SPECS)),stencil:120,heightUnit:"um",htol:{lo:75,hi:125},step:{on:false,zones:[{id:1,name:"BGA 減薄區",mode:"group",group:"U2 BGA",x0:36,y0:8,x1:48,y1:20,t:100}]},selZone:1,wipe:5,aperture:{groups:{}},geometryPads:null,padCoverage:null,pendingVerify:false,runVendor:"generic",ovCapSnap:null,ovCapSnapKey:"",source:"範例資料",tab:"issues",sub:"import",issuesSub:"list",controlSub:"uni",deepSub:"var",improveSub:"compare",F:[],issLv:"all",issEnt:null,pmapSelection:null,ctx:null,colorMode:"status",heatMode:"avg",sim3dMode:"real",comp3dMode:"off",exag:20,ghost:true,bridgeWarn:true,csAxis:"X",selectedPad:null,A:null,ai:"",aiModel:"",duo:{active:false,posture:"folded",mode:"master-detail",leftTab:"issues",rightTab:"sim3d",thumbSide:"right",pinnedPad:null,dockOpen:false}};
function metricUnit(k,st=S){return k==="height"&&st&&st.heightUnit==="unknown"?"單位未知":(METRICS[k]&&METRICS[k].unit)||""}
loadSpiKbRules();

/* 階梯鋼板：由上而下第一個符合的區域生效，否則用基礎厚度 */
function zoneOf(r,st){if(!st.step||!st.step.on)return null;for(const z of st.step.zones){if(!(z.t>0))continue;
  if(z.mode==="group"){if(r.group===z.group)return z}
  else{const xa=Math.min(z.x0,z.x1),xb=Math.max(z.x0,z.x1),ya=Math.min(z.y0,z.y1),yb=Math.max(z.y0,z.y1);if(realXY(r)&&r.x>=xa&&r.x<=xb&&r.y>=ya&&r.y<=yb)return z}}return null}
/* 由高度 % 匯入的回合（立榮格式 Height(%)）：基礎鋼板厚度由 from 改為 to 時，每列依自身有效厚度（階梯區域厚度不隨基礎厚度變）換算 µm 高度，高度 % 不變。回傳換算的列數 */
function rescaleHpct(rows,from,to,st){if(!(from>0)||!(to>0)||from===to)return 0;let n=0;
  for(const r of rows)if(r.height!=null&&isFinite(r.height)){const z=st?zoneOf(r,st):null,k=z?1:to/from;if(k!==1){r.height=r.height*k;n++}}return n}
function padThk(r,st){const z=zoneOf(r,st);return z?z.t:st.stencil||120}
/* 規格一律由使用者定義（料號規格）；範例資料使用內建示範規格。元件群組覆寫存在 specsG（已補齊全板值的完整規格） */
function specOfGroup(st,g,m){if(m==="height"&&st.heightUnit==="unknown")return null;const G=st.specsG&&st.specsG[g];return G&&G[m]?G[m]:st.specs[m]}
/* ---------- 分析範圍：全部元件 → 元件群組 → 單一元件 ----------
   st.comp 為單一元件鍵（與元件問題地圖 partMapKey 同格式：[子板, "comp", 位號]），null 表示不限元件。
   所有讀取量測列的頁面、圖表、報告與匯出一律經 scopeFilter(st) 篩選；全板分析的區塊登記在 SCOPE_BOARD_CARDS 並顯示提示。 */
function compKeyOf(r){return r&&r.comp!=null&&r.comp!==""?JSON.stringify([r.figure??"","comp",r.comp]):null}
function compKeyParse(k){try{const a=JSON.parse(k);return Array.isArray(a)&&a.length===3&&a[1]==="comp"?{figure:a[0],comp:a[2]}:null}catch(e){return null}}
function scopeFilter(st){const g=st.group,all=isAllGrp(g),c=st.comp?compKeyParse(st.comp):null;
  if(!c)return all?()=>true:r=>r.group===g;
  return all?r=>r.comp===c.comp&&(r.figure??"")===c.figure:r=>r.group===g&&r.comp===c.comp&&(r.figure??"")===c.figure}
const SCOPE_PARTS=new WeakMap();
/* 元件清單：每份資料只建一次；依位號自然排序（U2 在 U10 之前） */
function scopeParts(rows){rows=rows||[];let v=SCOPE_PARTS.get(rows);if(v)return v;
  const by=new Map();
  for(const r of rows){const k=compKeyOf(r);if(!k)continue;let p=by.get(k);
    if(!p){p={key:k,comp:r.comp,figure:r.figure??"",groups:new Set(),pads:new Set(),n:0};by.set(k,p)}
    p.groups.add(r.group);if(r.pad!=null)p.pads.add(r.pad);p.n++}
  const list=[...by.values()].map(p=>({key:p.key,comp:p.comp,figure:p.figure,groups:[...p.groups],pads:p.pads.size,n:p.n,
    label:String(p.comp)+(p.figure!==""?` · 子板 ${p.figure}`:"")}));
  list.sort((a,b)=>String(a.comp).localeCompare(String(b.comp),"zh-Hant",{numeric:true})||String(a.figure).localeCompare(String(b.figure),"zh-Hant",{numeric:true}));
  /* 以位號分群時群組就是元件，另一個元件選單只會重複 */
  const byRef=list.length>0&&list.every(p=>p.groups.length===1&&String(p.groups[0])===String(p.comp));
  v={list,byKey:new Map(list.map(p=>[p.key,p])),byRef};SCOPE_PARTS.set(rows,v);return v}
function scopePart(st){return st.comp?scopeParts(st.rows).byKey.get(st.comp)||null:null}
/* 規格查詢用的群組：選了元件且群組為全部時，取該元件所屬群組；元件跨多個群組時用全板規格 */
function scopeSpecGroup(st){if(!isAllGrp(st.group))return st.group;const p=scopePart(st);return p&&p.groups.length===1?p.groups[0]:null}
function scopeIsNarrow(st){return!isAllGrp(st.group)||!!st.comp}
/* 純文字（供 textContent、報告、匯出與 AI 使用），不含 HTML */
function scopeLabel(st){const p=scopePart(st);
  if(p)return`元件 ${p.label}（${p.groups.length===1?"群組 "+p.groups[0]:"群組混合"}）`;
  return isAllGrp(st.group)?"全部元件":`元件群組 ${st.group}`}
/* 範圍失效（換回合、重新匯入、改群組）時退回較寬的範圍，不報錯 */
function normalizeScope(st){if(!st.comp)return false;const p=scopePart(st);
  if(!p||(!isAllGrp(st.group)&&!p.groups.includes(st.group))){st.comp=null;return true}return false}
/* 每個分頁的範圍屬性：scoped＝隨範圍篩選；board＝全板分析（顯示提示）；none＝與範圍無關 */
const SCOPE_PANELS={issues:"scoped",overview:"scoped",control:"scoped",capability:"scoped",sim3d:"scoped",deep:"scoped",improve:"board",ai:"scoped",report:"scoped",gate:"none",data:"none",share:"none",shares:"none",mail:"scoped"};
/* 分頁內仍以全板資料計算的區塊（元素 id）；每個都要有 .scope-board-note */
const SCOPE_BOARD_CARDS=["cardPmap","cardT2","cardMorph","cardMatrix","cardImproveScope"];
const SCOPE_BOARD_NOTE="全板分析，不隨元件範圍變動";
/* 介面端共用的範圍判斷：S.group／S.comp 改變時才重建篩選函式 */
let SCOPE_FN={g:undefined,c:undefined,f:null};
function inScopeS(r){if(SCOPE_FN.g!==S.group||SCOPE_FN.c!==S.comp)SCOPE_FN={g:S.group,c:S.comp,f:scopeFilter(S)};return SCOPE_FN.f(r)}
/* 單邊／雙邊規格共用判別：null／undefined 不可交給全域 isFinite(null)（回傳 true）或作 0 比較 */
const isNumLim=v=>typeof v==="number"&&Number.isFinite(v);
const hasLsl=sp=>!!(sp&&isNumLim(sp.lsl));
const hasUsl=sp=>!!(sp&&isNumLim(sp.usl));
const hasAnySpec=sp=>hasLsl(sp)||hasUsl(sp);
const hasTwoSpec=sp=>hasLsl(sp)&&hasUsl(sp);
const calcCpkVal=(mu,sw,sp)=>{if(!sp||!(sw>0)||!isFinite(sw)||!hasAnySpec(sp))return NaN;if(hasTwoSpec(sp)&&!(sp.usl>sp.lsl))return NaN;const cu=hasUsl(sp)?(sp.usl-mu)/(3*sw):Infinity,cl=hasLsl(sp)?(mu-sp.lsl)/(3*sw):Infinity;return Math.min(cu,cl)};
const fmtLimVal=(v,d=null)=>!isNumLim(v)?"—":d==null?String(v):f(v,d);
const fmtSpecSpan=(sp,d=null)=>!sp||!hasAnySpec(sp)?"—":hasTwoSpec(sp)?`${fmtLimVal(sp.lsl,d)}–${fmtLimVal(sp.usl,d)}`:hasLsl(sp)?`≥ ${fmtLimVal(sp.lsl,d)}`:`≤ ${fmtLimVal(sp.usl,d)}`;
const specTgtFallback=(sp,alt)=>sp&&isNumLim(sp.tgt)?sp.tgt:alt;
/* 階梯鋼板的高度界限（µm）：specFor 與不良分類共用，同一精度，不四捨五入到 0.1 µm */
const stepHLim=(t,p)=>isNumLim(p)?+(t*p/100).toFixed(6):null;
/* 階梯鋼板的高度 % 界限：該群組有覆寫就用群組的，否則用全板（st.htol） */
function stepHpct(st,g){const G=st.specsG&&st.specsG[g];return G&&G.hpct?{lo:G.hpct.lsl,hi:G.hpct.usl}:st.htol}
function classify(r,sp,st){if(st&&st.specsG&&st.specsG[r.group])sp=st.specsG[r.group];return specClassify(r,sp,st)}
function specClassify(r,sp,st){const d=[];let hl=sp&&sp.height?sp.height.lsl:null,hu=sp&&sp.height?sp.height.usl:null;
  if(st&&st.step&&st.step.on&&r.height!=null){const t=padThk(r,st),h=stepHpct(st,r.group);hl=stepHLim(t,h.lo);hu=stepHLim(t,h.hi)}
  if(r.volume!=null&&sp&&sp.volume){if(hasLsl(sp.volume)&&r.volume<sp.volume.lsl)d.push("INS");else if(hasUsl(sp.volume)&&r.volume>sp.volume.usl)d.push("EXC")}
  if(r.area!=null&&sp&&sp.area&&hasUsl(sp.area)&&r.area>sp.area.usl)d.push("BRG");
  if((!st||st.heightUnit!=="unknown")&&r.height!=null){if(isNumLim(hl)&&r.height<hl)d.push("LOWH");else if(isNumLim(hu)&&r.height>hu)d.push("HIH")}
  if(sp&&((sp.offx&&r.offx!=null&&((hasLsl(sp.offx)&&r.offx<sp.offx.lsl)||(hasUsl(sp.offx)&&r.offx>sp.offx.usl)))||(sp.offy&&r.offy!=null&&((hasLsl(sp.offy)&&r.offy<sp.offy.lsl)||(hasUsl(sp.offy)&&r.offy>sp.offy.usl)))))d.push("OFF");
  return d}

/* 診斷純計算：只讀同回合資料，不偵測新問題，不修改列、選取或分析設定。 */
const diagNumber=v=>typeof v==="number"&&Number.isFinite(v);
function diagValue(r,m,st){return m==="hpct"?(diagNumber(r.height)?hpctOf(r.height,padThk(r,st)):null):diagNumber(r[m])?r[m]:null}
function diagEntity(r,by){return by==="comp"?(compKeyOf(r)||JSON.stringify([r.figure??"","unknown",r.group??""])):JSON.stringify([by,r[by]??""])}
function diagLabel(r,by){return by==="comp"?(r.comp||"未分類元件")+(r.figure!=null&&r.figure!==""?` · 子板 ${r.figure}`:""):String(r[by]??"未提供")}
function diagRowClass(r,st){
  const metrics=["volume","height","area","offx","offy"],clean={...r};let eligible=0,missing=0;
  if(!specReady(st))return{codes:[],eligible:false,missing:0,noSpec:true};
  for(const m of metrics){
    const sp=specFor(r,m,st),valid=sp&&(m==="area"?hasUsl(sp):hasAnySpec(sp));
    if(!diagNumber(r[m])){clean[m]=null;if(valid)missing++}else if(valid)eligible++;
  }
  return{codes:eligible?classify(clean,st.specs,st):[],eligible:eligible>0,missing,noSpec:eligible===0&&missing===0};
}
function buildDiagnosticModel(st,selection={}){
  const metric=selection.metric||st.metric,by=selection.matrixBy||"comp",boxBy=selection.boxBy||"group",factor=selection.factor||"pressure";
  const rows=(st.rows||[]).filter(scopeFilter(st)),boards=[],entities=new Map(),cells=new Map(),boxes=new Map(),points=new Map(),details=[],boardSeen=new Set();
  let missingMetric=0,missingFactor=0,missingStroke=0,missingBox=0;
  for(const r of rows){
    if(!boardSeen.has(r.board)){boardSeen.add(r.board);boards.push(r.board);cells.set(r.board,new Map())}
    const key=diagEntity(r,by);if(!entities.has(key))entities.set(key,{key,label:diagLabel(r,by)});
    const cm=cells.get(r.board);let c=cm.get(key);if(!c)cm.set(key,c={board:r.board,key,total:0,n:0,bad:0,missing:0,noSpec:0,partial:0,rate:null});
    const cl=diagRowClass(r,st),v=diagValue(r,metric,st);c.total++;if(cl.eligible){c.n++;if(cl.codes.length)c.bad++;if(cl.missing)c.partial++}else if(cl.noSpec)c.noSpec++;else c.missing++;
    const detail={row:r,key,value:v,...cl};details.push(detail);
    if(v==null)missingMetric++;
    const hasBox=boxBy!=="stroke"||(r.stroke!=null&&String(r.stroke).trim()!=="");
    if(!hasBox)missingStroke++;
    if(v!=null&&hasBox){const bk=diagEntity(r,boxBy);let b=boxes.get(bk);if(!b)boxes.set(bk,b={key:bk,label:diagLabel(r,boxBy),values:[],boards:new Set()});b.values.push(v);b.boards.add(r.board)}else missingBox++;
    if(!diagNumber(r[factor])||v==null||r.board==null||r.group==null||r.group===""){missingFactor++;continue}
    const pk=JSON.stringify([r.board,r.group,r[factor]]);let p=points.get(pk);if(!p)points.set(pk,p={board:r.board,group:r.group,x:r[factor],n:0,sum:0});p.n++;p.sum+=v;
  }
  for(const bm of cells.values())for(const c of bm.values())c.rate=c.n?c.bad/c.n:null;
  const box=[...boxes.values()].map(b=>{const a=b.values.sort((x,y)=>x-y),q1=quant(a,.25),med=quant(a,.5),q3=quant(a,.75),iqr=q3-q1,low=q1-1.5*iqr,high=q3+1.5*iqr,inside=a.filter(x=>x>=low&&x<=high);return{key:b.key,label:b.label,n:a.length,boards:b.boards.size,q1,med,q3,lo:inside[0],hi:inside.at(-1),out:a.filter(x=>x<low||x>high)}});
  const factors=[...points.values()].map(p=>({...p,y:p.sum/p.n}));
  return{rows,boards,entities:[...entities.values()],cells,box,factors,details,metric,by,boxBy,factor,missingMetric,missingFactor,missingStroke,missingBox,factorComparable:new Set(factors.map(p=>p.x)).size>1};
}
/* 僅解析結構化欄位；不從標題猜位號、板號或量測。模糊焊墊保留全回合。 */
function diagnosticSource(st,issue){
  const rows=(st.rows||[]).filter(scopeFilter(st)),bs=[...new Set(rows.map(r=>r.board))],boards=new Set(),parts=new Set(),groups=new Set(),pads=new Set();
  for(const e of issue?.ents||[]){if(e.startsWith("b:"))boards.add(e.slice(2));if(e.startsWith("g:"))groups.add(e.slice(2));if(e.startsWith("p:"))pads.add(e.slice(2));if(e.startsWith("drift:")){const at=bs.indexOf(e.slice(6));if(at>=0)bs.slice(at).forEach(b=>boards.add(b))}}
  if(issue?.go?.board!=null)boards.add(issue.go.board);
  if(issue?.go?.pad!=null)pads.add(String(issue.go.pad));
  if(issue?.go?.group&&!isAllGrp(issue.go.group))groups.add(issue.go.group);
  for(const p of pads){const matches=rows.filter(r=>String(r.pad)===p&&(!groups.size||groups.has(r.group))&&(!boards.size||boards.has(r.board))),keys=new Set(matches.map(compKeyOf).filter(Boolean));if(keys.size===1)for(const k of keys)parts.add(k)}
  const metrics=[issue?.go?.metric,issue?.sig?.k,...(issue?.sig?.ks||[])].filter(m=>METRICS[m]);
  return{issue:issue?.id??null,metric:metrics[0]||st.metric,chart:issue?.go?.tab==="control"?issue.go.chart:null,pad:issue?.go?.pad??null,boards:[...boards].filter(b=>bs.includes(b)),parts:[...parts],groups:[...groups].filter(g=>rows.some(r=>r.group===g))};
}
function diagnosticMatch(r,selection={}){
  if(selection.board!=null&&r.board!==selection.board)return false;
  if(selection.entity!=null&&diagEntity(r,selection.matrixBy||"comp")!==selection.entity)return false;
  if(selection.board!=null||selection.entity!=null)return true;
  const s=selection.source;if(!s)return true;
  return(!s.boards.length||s.boards.includes(r.board))&&(!s.parts.length?s.groups.length===0||s.groups.includes(r.group):s.parts.includes(compKeyOf(r)));
}

/* ============ 分析 ============ */
/* 分析快取（大檔效能）：同一份資料（rows 陣列）與相同設定直接沿用上次結果，數值與重新計算逐位元相同。
   資料層＝逐列不良分類（只受規格／鋼板設定影響）；量測層＝所選量測項目與群組的統計（最近 8 組）；
   檢視層＝管制圖種類與焊墊，每次重組（很快）。非常態能力、停機衰減、印刷機補償、空間自相關在第一次讀取時才計算 */
const AN_STORE=new WeakMap(),AN_LRU=8;
function anStore(rows){let s=AN_STORE.get(rows);if(!s)AN_STORE.set(rows,s={clsSig:null,cls:null,lru:[],pause:new Map(),printer:undefined});return s}
function clsSig(st){return JSON.stringify([st.specs,st.specSrc,st.specsG,st.stencil,st.htol,st.step,st.heightUnit])}
/* 逐列不良分類：同一份資料與規格只算一次（回傳的代碼陣列唯讀共用） */
function clsOf(st){const s=anStore(st.rows),sig=clsSig(st);if(s.clsSig!==sig){s.clsSig=sig;s.cls=new Map()}const M=s.cls;
  return r=>{let d=M.get(r);if(d===undefined){d=classify(r,st.specs,st);M.set(r,d)}return d}}
/* 延遲欄位：第一次讀取才計算並存成一般欄位；可列舉，JSON／展開／結構化複製都會取得計算後的值 */
function lazy(o,k,fn){const def=v=>Object.defineProperty(o,k,{value:v,writable:true,enumerable:true,configurable:true});
  Object.defineProperty(o,k,{enumerable:true,configurable:true,get(){const v=fn();def(v);return v},set:def})}
function analyze(st){
  for(const r of st.rows){if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct}
  const s=anStore(st.rows),key=anKey(st);
  const i=s.lru.findIndex(e=>e.key===key);let B;
  if(i>=0){B=s.lru[i].B;if(i>0)s.lru.unshift(s.lru.splice(i,1)[0])}
  else{B=analyzeBase(st);s.lru.unshift({key,B});if(s.lru.length>AN_LRU)s.lru.pop()}
  return analyzeView(st,B)}
function anKey(st){return JSON.stringify([clsSig(st),st.metric,st.group,st.comp||null,st.cusumCenter,st.sqDir,st.xrSize,st.xrMode])}
function anHas(st){const s=AN_STORE.get(st.rows),k=anKey(st);return!!(s&&s.lru.some(e=>e.key===k))}
/* 背景預算的量測層結果放進快取（排在最舊的位置，不擠掉使用者正在看的結果） */
function anPutKey(rows,key,B){const s=anStore(rows);if(s.lru.some(e=>e.key===key))return;if(s.lru.length>=AN_LRU)return;s.lru.push({key,B})}
/* 背景執行緒端：算出量測層結果並打包成可結構化複製的形式——列物件改成列索引、延遲欄位先算好（非常態能力保留原始值供其他模式重算） */
function anWork(st){for(const r of st.rows){if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct}
  const B=analyzeBase(st),pos=new Map();st.rows.forEach((r,i)=>pos.set(r,i));const m=B.m,mode=st.capDistMode||"auto";
  const P={};for(const k in B)if(typeof B[k]!=="function"&&k!=="rows"&&k!=="defRows"&&k!=="defSrc")P[k]=B[k];
  P.rowsIdx=Int32Array.from(B.rows,r=>pos.get(r));
  P.def={i:Int32Array.from(B.defSrc,r=>pos.get(r)),codes:B.defRows.map(d=>d.codes),h:Float64Array.from(B.defRows,d=>d.hpct===undefined?NaN:d.hpct)};
  P.ewmaMeta={rejected:B.ewma.rejected,reason:B.ewma.reason,subgroupWarning:B.ewma.subgroupWarning};
  P.all=Float64Array.from(B.rows,r=>r[m]);P.nnMode=mode;P.nn=B.nonNormalOf(mode);P.sa=B.spatialOf();return P}
/* 主執行緒端：依列索引還原成與 analyzeBase 相同的量測層結果（缺陷列副本的 hpct 用背景端算當下的值，與同步計算相同） */
const AN_PACKED=new Set(["rowsIdx","def","ewmaMeta","all","nnMode","nn","sa"]);
function anUnpack(P,st){const R=st.rows,B={};for(const k in P)if(!AN_PACKED.has(k))B[k]=P[k];
  B.rows=Array.from(P.rowsIdx,i=>R[i]);B.defSrc=Array.from(P.def.i,i=>R[i]);
  B.defRows=B.defSrc.map((r,j)=>{const o={...r};if(r.height!=null)o.hpct=P.def.h[j];o.codes=P.def.codes[j];return o});
  for(const k in P.ewmaMeta)if(P.ewmaMeta[k]!==undefined)B.ewma[k]=P.ewmaMeta[k];   // 陣列上的附加欄位，結構化複製不會保留
  const all=Array.from(P.all),S0=anStore(R),nnMemo=new Map([[P.nnMode,P.nn]]);
  B.nonNormalOf=mode=>{if(!nnMemo.has(mode))nnMemo.set(mode,B.mixed?NN_MIXED:B.hasSpec&&all.length>=10?calcNonNormalCapability(all,B.sp.lsl,B.sp.usl,mode):null);return nnMemo.get(mode)};
  B.pauseOf=th=>{if(!S0.pause.has(th))S0.pause.set(th,analyzePauseDecay(R,th));return S0.pause.get(th)};
  B.printerOf=()=>S0.printer!==undefined?S0.printer:(S0.printer=calcPrinterCorrection(R));
  B.spatialOf=()=>P.sa;B.xv=null;return B}
/* 多個元件群組合併的資料是混合分布，對它做 Box-Cox／Johnson 沒有意義，也和卡片上「最差群組」的 Cpk 不是同一母體 */
const NN_MIXED={valid:false,reason:"元件群組混合，非常態能力不適用；請選單一元件群組"};
function analyzeBase(st){
  const m=st.metric,sp=specOfGroup(st,scopeSpecGroup(st),m),inS=scopeFilter(st);
  const rows=st.rows.filter(r=>inS(r)&&r[m]!=null&&isFinite(r[m]));
  const boards=[...new Set(rows.map(r=>r.board))];
  const bIdx=new Map();for(const r of rows){let a=bIdx.get(r.board);if(!a)bIdx.set(r.board,a=[]);a.push(r)}   // 板索引：避免每板重掃全部資料
  const cls=clsOf(st);
  const byBoard=boards.map(b=>{const rs=bIdx.get(b),v=rs.map(r=>r[m]),s=[...v].sort((a,c)=>a-c);
    const defs=rs.filter(r=>cls(r).length>0).length;
    return{board:b,n:v.length,mean:mean(v),sd:sd(v),min:s[0],q1:quant(s,.25),med:quant(s,.5),q3:quant(s,.75),max:s[s.length-1],defects:defs,p:defs/v.length}});
  const all=rows.map(r=>r[m]),N=all.length;
  const gMean=mean(all),overallSd=sd(all);
  // 組內 σ（短期）：同一片板、同一元件群組內的合併標準差。不同元件的設計差異不是製程變異，不算進 σ（全部元件模式也正確）
  const nbar=mean(byBoard.map(b=>b.n)),gList=[...new Set(rows.map(r=>r.group))],mixed=gList.length>1;
  const cellsB=new Map(),gRowMap=new Map();
  for(const r of rows){
    let bm=cellsB.get(r.board);if(!bm)cellsB.set(r.board,bm=new Map());let a=bm.get(r.group);if(!a)bm.set(r.group,a=[]);a.push(r[m]);
    let ga=gRowMap.get(r.group);if(!ga)gRowMap.set(r.group,ga=[]);ga.push(r[m]);
  }
  let ssw=0,dfw=0;const bPool=new Map();
  for(const[b,bm]of cellsB){let ss=0,df=0;for(const v of bm.values())if(v.length>1){const mu=mean(v);for(let vi=0;vi<v.length;vi++)ss+=(v[vi]-mu)**2;df+=v.length-1}bPool.set(b,{s:df>0?Math.sqrt(ss/df):0,df});ssw+=ss;dfw+=df}
  const sigmaW=dfw>0?Math.sqrt(ssw/dfw):NaN;
  // 長期 σ：扣除各群組平均後的整體標準差（只有一個群組時即整體標準差）
  const gStat=gList.map(g=>{const v=gRowMap.get(g)||[];return{g,v,mu:mean(v)}});
  const sigmaLT=mixed?Math.sqrt(gStat.reduce((s,x)=>s+x.v.reduce((t,y)=>t+(y-x.mu)**2,0),0)/Math.max(1,N-gList.length)):overallSd;
  // 三向圖：X̄ 的每板界限用板平均移動全距估計的 σ（含板間變異，threeWaySigma）；EWMA/CUSUM 同樣使用板平均 MR 估計的跨板尺度。
  const isZeroSd=overallSd===0;
  const hasWithinSigma=isFinite(sigmaW)&&sigmaW>0;
  const bmr=byBoard.slice(1).map((b,i)=>Math.abs(b.mean-byBoard[i].mean)),sB=isZeroSd?NaN:(bmr.length?mean(bmr):0)/1.128||sigmaW/Math.sqrt(nbar);
  // S 圖：每板的組內合併標準差；中心線 c4(n)·σ̂、界限 ±3σ̂√(1−c4²)，依每板自由度調整
  // X̄ 圖中心線是整體總平均（依每板有效量測數加權）；Nelson 問題卡沿用相同 grand mean。
  const tw=threeWaySigma(byBoard.map(b=>b.mean),byBoard.map(b=>b.n),hasWithinSigma?sigmaW:NaN);
  const xs={cl:gMean,sB,sigmaBM:tw.sigmaBM,sigmaB:tw.sigmaB,rejected:false,reason:"",subgroupWarning:"",pts:byBoard.map((b,bi)=>{const se=hasWithinSigma&&tw.se[bi]>0?tw.se[bi]:NaN;return{lab:b.board,v:b.mean,sd:se,ucl:isZeroSd||!hasWithinSigma?NaN:gMean+3*se,lcl:isZeroSd||!hasWithinSigma?NaN:gMean-3*se,z:isZeroSd?0:(b.mean-gMean)/se}}),
    s:byBoard.map(b=>{const bp=bPool.get(b.board)||{s:b.sd,df:b.n-1};if(!(bp.df>=1)||!hasWithinSigma||isZeroSd)return{lab:b.board,v:isZeroSd?0:NaN,cl:NaN,ucl:NaN,lcl:NaN};const c=c4(bp.df+1),cl=c*sigmaW,h=3*sigmaW*Math.sqrt(Math.max(1-c*c,0));return{lab:b.board,v:bp.s,cl,ucl:cl+h,lcl:Math.max(0,cl-h)}})};
  if(boards.length<5){
    xs.rejected=true;xs.reason=`子群組（板數）不足（需 ≥5，本資料 n=${boards.length}）`;
    xs.pts.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});xs.s.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});
  }else if(boards.length<20){
    xs.subgroupWarning="子群組少於 20，界限僅供參考";
  }
  if(!hasWithinSigma){
    xs.rejected=true;xs.reason=isFinite(sigmaW)?"組內變異為零，X̄ 界限無法估計":"組內自由度不足，X̄ 界限無法估計";
    xs.pts.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.sd=NaN;p.z=NaN;});xs.s.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});
  }
  if(isZeroSd){
    xs.rejected=true;xs.reason="製程變異為零";
    xs.pts.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.z=0;});xs.s.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});
  }
  const pads=[...new Set(rows.map(r=>r.pad))];   // I-MR 的焊墊清單；所選焊墊的 I-MR 在檢視層計算
  // P' 圖（Laney）：每板焊墊數多、板與板之間本來就有額外變異時，二項式界限會過窄；以標準化值的移動全距估計放大倍數 σz
  const totD=byBoard.reduce((s,b)=>s+b.defects,0),totN=byBoard.reduce((s,b)=>s+b.n,0),pbar=totN?totD/totN:0;
  const pz=byBoard.map(b=>{const sg=Math.sqrt(pbar*(1-pbar)/b.n)||1e-9;return(b.p-pbar)/sg}),pmr=pz.slice(1).map((z,i)=>Math.abs(z-pz[i])),sigZ=pmr.length&&pbar>0&&pbar<1?mean(pmr)/1.128:1;
  const pc={cl:pbar,sigZ,pts:byBoard.map(b=>{const sg=(Math.sqrt(pbar*(1-pbar)/b.n)||1e-9)*(sigZ||1);return{lab:b.board,v:b.p,ucl:Math.min(1,pbar+3*sg),lcl:Math.max(0,pbar-3*sg),z:(b.p-pbar)/sg}})};
  // EWMA（λ=0.2, L=3）與 CUSUM（k=0.5σx̄, h=5σx̄），以每板平均為輸入
  // σ 取自板平均的移動全距（三向管制圖法），避免每板上百焊墊時界限過窄
  const lam=0.2;let zp=gMean;
  const ewma=byBoard.map((b,i)=>{const z=lam*b.mean+(1-lam)*zp;zp=z;const s=isZeroSd?NaN:sB*Math.sqrt(lam/(2-lam)*(1-(1-lam)**(2*(i+1))));return{lab:b.board,raw:b.mean,v:z,ucl:isZeroSd?NaN:gMean+3*s,lcl:isZeroSd?NaN:gMean-3*s,z:isZeroSd?0:(z-gMean)/s}});
  if(boards.length<5){ewma.rejected=true;ewma.reason=xs.reason;ewma.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});}
  else if(boards.length<20)ewma.subgroupWarning="子群組少於 20，界限僅供參考";
  if(isZeroSd){ewma.rejected=true;ewma.reason="製程變異為零";ewma.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.z=0;});}
  const sx=sB,hc=5*sx;let cp=0,cm=0;
  const hasTarget=isNumLim(sp?.tgt);
  // 中心預設為整批平均（與問題偵測「持續漂移」同一基準）：以規格目標為中心時，製程固定偏離目標會讓 C+ 每板線性累加、整條都是訊號，那是偏離目標（看 Cpk／Ca）而非漂移。只有明確指定 cusumCenter="target" 才用規格目標。
  const useTarget=st.cusumCenter==="target"&&hasTarget;
  let cusumTarget=useTarget?sp.tgt:gMean;
  let cusumFallback=false;
  let cusumFallbackReason="";
  if(useTarget){
    if(overallSd>0&&Math.abs(sp.tgt-gMean)>10*overallSd){
      cusumFallback=true;
      cusumFallbackReason="規格目標偏離資料平均 >10σ，已回退為整批平均";
      cusumTarget=gMean;
    }
  }
  const cusumMu0=cusumTarget;
  const cusum={h:isZeroSd?NaN:hc/sx,sB,center:cusumMu0,centerType:cusumFallback?"fallback":(useTarget?"target":"mean"),centerFallback:cusumFallback,centerReason:cusumFallbackReason,pts:byBoard.map(b=>{const u=isZeroSd?0:(b.mean-cusumMu0)/sx;cp=Math.max(0,u-0.5+cp);cm=Math.max(0,-u-0.5+cm);return{lab:b.board,cp,cm,u}})};
  if(boards.length<5){cusum.rejected=true;cusum.reason=xs.reason;}
  else if(boards.length<20)cusum.subgroupWarning="子群組少於 20，界限僅供參考";
  if(isZeroSd){cusum.rejected=true;cusum.reason="製程變異為零";}
  // 判異規則：顯示用依所選管制圖與其適用規則（檢視層）；管制狀態一律以 X̄ 圖（8 條規則）判斷，不受所選圖影響
  const cuz=cusum.pts.map(p=>({lab:p.lab,z:isZeroSd?0:(p.cp>=p.cm?1:-1)*Math.max(p.cp,p.cm)/cusum.h*3}));
  const xr=computeXbarR(st,rows,m,isZeroSd,overallSd);
  const nelX=isZeroSd||xs.rejected?nelZero():filterFalseNelsonR2(byBoard.map(b=>b.mean),byBoard.map(b=>b.n),gMean,tw.se,nelson(xs.pts.map(p=>p.z)));
  const stable=xs.rejected?null:!nelX.rules.some(r=>r.idx.length&&r.id!==7);
  // 能力：Cp/Cpk 用組內 σ，Pp/Ppk 用長期 σ；混合多個元件群組時逐群組計算，整體取最差群組，預估 PPM 為各群組加權；單邊規格下僅計算 Cpk/Ppk（Cp/Pp 為 NaN）
  const hasSpec=Boolean(sp&&hasAnySpec(sp)&&(!hasTwoSpec(sp)||sp.usl>sp.lsl));
  let capReason=null;
  if(!sp||!hasAnySpec(sp))capReason="無規格";
  else if(hasTwoSpec(sp)&&sp.usl<=sp.lsl)capReason="規格上限小於或等於規格下限（USL ≤ LSL）";
  else if(isZeroSd)capReason="製程變異為零，Cp/Cpk 無法定義";
  else if(!mixed&&N<10)capReason=`樣本數不足（需 ≥10，本群組 n=${N}）`;

  // Cpk 信賴區間（NIST）：同一片板的焊墊彼此不獨立，有效樣本數取板數（保守），不用焊墊數
  const capOf=(mu,sw,sl,n,nb,q=sp)=>{
    if(n<10)return{n,nb:Math.min(n,nb||n),mu,lsl:q.lsl,usl:q.usl,cp:NaN,cpk:NaN,pp:NaN,ppk:NaN,ci:[NaN,NaN],ppmExp:NaN,reason:`樣本數不足（需 ≥10，本群組 n=${n}）`};
    const two=hasTwoSpec(q),ne=Math.min(n,nb||n),slValid=sl>0&&isFinite(sl),withinValid=sw>0&&isFinite(sw);
    const pp=slValid&&two?(q.usl-q.lsl)/(6*sl):NaN,ppk=slValid?calcCpkVal(mu,sl,q):NaN;
    const ppmExp=slValid?((hasLsl(q)?Phi((q.lsl-mu)/sl):0)+(hasUsl(q)?1-Phi((q.usl-mu)/sl):0))*1e6:NaN;
    if(!withinValid)return{n,nb:ne,mu,sw,sl,lsl:q.lsl,usl:q.usl,cp:NaN,cpk:NaN,pp,ppk,ci:[NaN,NaN],ppmExp,reason:isFinite(sw)?"組內變異為零，Cp/Cpk 無法估計":"組內自由度不足，Cp/Cpk 無法估計"};
    if(!slValid)return{n,nb:ne,mu,sw,sl,lsl:q.lsl,usl:q.usl,cp:two?(q.usl-q.lsl)/(6*sw):NaN,cpk:calcCpkVal(mu,sw,q),pp:NaN,ppk:NaN,ci:[NaN,NaN],ppmExp:NaN,reason:"整體變異為零，Pp/Ppk 無法估計"};
    const cpk=calcCpkVal(mu,sw,q),se=ne>1?Math.sqrt(1/(9*ne)+cpk*cpk/(2*(ne-1))):NaN;
    return{n,nb:ne,mu,sw,sl,lsl:q.lsl,usl:q.usl,cp:two?(q.usl-q.lsl)/(6*sw):NaN,cpk,pp,ppk,ci:[cpk-1.96*se,cpk+1.96*se],ppmExp};
  };
  let cap=null;
  const gq=g=>mixed?specOfGroup(st,g,m):sp;
  if(hasSpec&&!isZeroSd){
    const ppmObs=rows.filter(r=>{const q=gq(r.group);return q&&((hasLsl(q)&&r[m]<q.lsl)||(hasUsl(q)&&r[m]>q.usl))}).length/N*1e6;
    if(!mixed){
      const c=capOf(gMean,sigmaW,overallSd,N,boards.length,sp);
      cap={...c,ppmObs,mixed:false,stable,reason:c.reason||capReason};
    }else{
      const G=gStat.map(x=>{
        let ss=0,df=0;
        for(const bm of cellsB.values()){
          const v=bm.get(x.g);
          if(v&&v.length>1){const mu=mean(v);ss+=v.reduce((s,y)=>s+(y-mu)**2,0);df+=v.length-1}
        }
        const sw=df>0?Math.sqrt(ss/df):NaN,sl=sd(x.v),q=gq(x.g);
        let nbG=0;for(const bm of cellsB.values())if(bm.has(x.g))nbG++;   // 該群組出現的板數（與逐列篩選計數相同）
        const c=capOf(x.mu,sw,sl,x.v.length,nbG,q);
        return{g:x.g,...c,ppmObs:x.v.filter(v=>q&&((hasLsl(q)&&v<q.lsl)||(hasUsl(q)&&v>q.usl))).length/x.v.length*1e6};
      });
      const validG=G.filter(x=>isFinite(x.cpk));
      const validP=G.filter(x=>isFinite(x.ppk));
      if(validG.length){
        const worst=validG.reduce((w,x)=>!w||x.cpk<w.cpk?x:w,null);
        const wp=validG.reduce((w,x)=>!w||x.ppk<w.ppk?x:w,null);
        // 能力卡上的 Cp/Cpk/Pp/Ppk/PPM/比值全部取同一個最差 Cpk 群組，彼此可互相推算；全部群組的加權結果另列 *All
        const nV=validG.reduce((s,x)=>s+x.n,0);
        cap={cp:worst.cp,cpk:worst.cpk,pp:worst.pp,ppk:worst.ppk,ci:worst.ci,n:worst.n,nb:worst.nb,mu:worst.mu,sw:worst.sw,sl:worst.sl,lsl:worst.lsl,usl:worst.usl,perGroupSpec:!!st.specsG,worst:worst.g,worstP:wp.g,ppkMin:wp.ppk,
          ppmExp:worst.ppmExp,ppmObs:worst.ppmObs,ppmExpAll:validG.reduce((s,x)=>s+x.ppmExp*x.n,0)/nV,ppmExpAllN:nV,ppmExpAllExcl:G.length-validG.length,ppmObsAll:ppmObs,
          mixed:true,groups:G.sort((a,b)=>(isFinite(a.cpk)?a.cpk:1e9)-(isFinite(b.cpk)?b.cpk:1e9)),stable,ratio:worst.sw/worst.sl};
      }else if(validP.length){
        const worstP=validP.reduce((w,x)=>!w||x.ppk<w.ppk?x:w,null),nV=validP.reduce((s,x)=>s+x.n,0),gReasons=[...new Set(G.map(g=>g.reason).filter(Boolean))];
        cap={cp:NaN,cpk:NaN,pp:worstP.pp,ppk:worstP.ppk,ci:[NaN,NaN],n:worstP.n,nb:worstP.nb,mu:worstP.mu,sw:worstP.sw,sl:worstP.sl,lsl:worstP.lsl,usl:worstP.usl,perGroupSpec:!!st.specsG,worst:worstP.g,worstP:worstP.g,ppkMin:worstP.ppk,
          ppmExp:worstP.ppmExp,ppmObs:worstP.ppmObs,ppmExpAll:validP.reduce((s,x)=>s+x.ppmExp*x.n,0)/nV,ppmExpAllN:nV,ppmExpAllExcl:G.length-validP.length,ppmObsAll:ppmObs,
          mixed:true,groups:G.sort((a,b)=>(isFinite(a.cpk)?a.cpk:1e9)-(isFinite(b.cpk)?b.cpk:1e9)),stable,ratio:NaN,reason:gReasons.join("；")||"組內變異不可用，Cpk 無法估計"};
      }else{
        const gReasons=[...new Set(G.map(g=>g.reason).filter(Boolean))];
        cap={cp:NaN,cpk:NaN,pp:NaN,ppk:NaN,ci:[NaN,NaN],n:N,nb:boards.length,mu:gMean,lsl:sp.lsl,usl:sp.usl,perGroupSpec:!!st.specsG,worst:G[0]?.g||"-",worstP:G[0]?.g||"-",ppmExp:NaN,ppmObs,ppmObsAll:ppmObs,mixed:true,groups:G,stable,ratio:NaN,reason:gReasons.join("；")||"樣本數不足（需 ≥10）"};
      }
    }
    if(cap&&!cap.mixed)cap.ratio=isFinite(cap.cpk)&&overallSd>0?sigmaW/overallSd:NaN;
  }else{
    const G=mixed?gStat.map(x=>({g:x.g,n:x.v.length,mu:x.mu,lsl:sp?.lsl,usl:sp?.usl,cp:NaN,cpk:NaN,pp:NaN,ppk:NaN,ci:[NaN,NaN],ppmExp:NaN,ppmObs:NaN,reason:capReason})):null;
    const ppmObsZ=isZeroSd&&hasSpec&&N?rows.filter(r=>{const q=gq(r.group);return q&&((hasLsl(q)&&r[m]<q.lsl)||(hasUsl(q)&&r[m]>q.usl))}).length/N*1e6:NaN;   // 零變異：值全相同，超規就是 100%，不可寫死 0
    cap={cp:NaN,cpk:NaN,pp:NaN,ppk:NaN,ci:[NaN,NaN],n:N,nb:boards.length,mu:gMean,lsl:sp?.lsl,usl:sp?.usl,ppmExp:NaN,ppmObs:ppmObsZ,mixed,groups:G,stable,reason:capReason};
  }

  const specCenter=hasSpec?(hasTwoSpec(sp)?(sp.usl+sp.lsl)/2:isNumLim(sp.tgt)?sp.tgt:NaN):NaN;
  const specOut10=hasSpec&&!isFinite(specCenter)&&((hasLsl(sp)&&(overallSd>0?gMean<sp.lsl-10*overallSd:gMean<sp.lsl))||(hasUsl(sp)&&(overallSd>0?gMean>sp.usl+10*overallSd:gMean>sp.usl)));
  const cpkExtreme=!!(cap&&((isFinite(cap.cpk)&&Math.abs(cap.cpk)>50)||(Array.isArray(cap.groups)&&cap.groups.some(g=>isFinite(g.cpk)&&Math.abs(g.cpk)>50))));
  const unitMismatch=Boolean(hasSpec&&(cpkExtreme||(isFinite(specCenter)&&((overallSd>0&&Math.abs(specCenter-gMean)>10*overallSd)||(overallSd===0&&Math.abs(specCenter-gMean)>0)))||specOut10));
  const ad=andersonDarling(all);
  ad.sampled=null;
  const sk=skewKurt(all);
  const sw=(all.length>=3&&all.length<=5000)?shapiroWilk(all):{W:NaN,p:NaN};
  // 群組
  const groups=gList.map(g=>{const v=gRowMap.get(g);return{g,n:v.length,mean:mean(v),sd:sd(v)}});
  let eta2=NaN;if(groups.length>1){const ssb=groups.reduce((s,g)=>s+g.n*(g.mean-gMean)**2,0),sst=all.reduce((s,v)=>s+(v-gMean)**2,0);eta2=ssb/sst}
  // 不良
  const pareto={};const defRows=[],defSrc=[];
  for(const r of st.rows.filter(scopeFilter(st))){const d=cls(r);if(d.length){defRows.push({...r,codes:d});defSrc.push(r);d.forEach(c=>pareto[c]=(pareto[c]||0)+1)}}
  // 交叉
  const hv=st.rows.filter(r=>inS(r)&&r.height!=null&&r.area!=null);
  const msa=msaCheck(hv,st),rHA=msa?(msa.derived?msa.r:msa.rW):NaN;
  const coordItems=[];
  let coordHasPad=false;
  for(const r of rows){
    const v=r[m];
    if(v==null||!isFinite(v))continue;
    const xy=spatialXY(r);
    if(!xy)continue;
    if(xy.level==="pad")coordHasPad=true;
    coordItems.push({r,xy,v});
  }
  const coordLevel=coordHasPad?"pad":coordItems.length?"comp":"none";
  const coordFiltered=coordLevel==="pad"?coordItems.filter(x=>x.xy.level==="pad"):coordItems;
  const coordN=coordFiltered.length;
  const coordV=coordFiltered.map(x=>x.v);   // 先取值：空間自相關延後計算時不受之後改寫 hpct 影響
  const rX=coordN>=3?pearson(coordFiltered.map(x=>x.xy.x),coordV):NaN;
  const rY=coordN>=3?pearson(coordFiltered.map(x=>x.xy.y),coordV):NaN;
  const xOut=new Set(xs.pts.filter(p=>Math.abs(p.z)>3).map(p=>p.lab));
  const pOut=new Set(pc.pts.filter(p=>p.v>p.ucl||p.v<p.lcl).map(p=>p.lab));
  const worst=byBoard.reduce((w,b)=>!w||b.p>w.p||(b.p===w.p&&Math.abs(b.mean-gMean)>Math.abs(w.mean-gMean))?b:w,null);

  // 進階統計與物理因果模型計算：讀取時才計算（延遲欄位），同一組量測層結果只算一次
  const S0=anStore(st.rows),nnMemo=new Map();
  const nonNormalOf=mode=>{if(!nnMemo.has(mode))nnMemo.set(mode,mixed?NN_MIXED:hasSpec&&all.length>=10?calcNonNormalCapability(all,sp.lsl,sp.usl,mode):null);return nnMemo.get(mode)};
  const pauseOf=th=>{if(!S0.pause.has(th))S0.pause.set(th,analyzePauseDecay(st.rows,th));return S0.pause.get(th)};
  const printerOf=()=>S0.printer!==undefined?S0.printer:(S0.printer=calcPrinterCorrection(st.rows));
  let saMemo=null;
  const spatialOf=()=>{if(saMemo)return saMemo;
  let spatialAutocorr = { valid: false, reason: "有效座標數不足（需 ≥10）", coordLevel };
  if (coordN >= 10) {
    const { pts } = buildSpatialPoints(null, m, coordFiltered);
    spatialAutocorr = calcMoranAndLISA(pts, 6);
    spatialAutocorr.coordLevel = coordLevel;
  }
  return saMemo=spatialAutocorr};

  return{m,sp,rows,boards,byBoard,N,gMean,overallSd,sigmaW,sigmaLT,mixed,nbar,xs,xr,pc,ewma,cusum,cuz,nelX,stable,cap,hasSpec,unitMismatch,ad,sw,sk,groups,eta2,pareto,defRows,defSrc,rHA,msa,rX,rY,coordN,coordLevel,xOut,pOut,worst,pads,isZeroSd,
    nonNormalOf,pauseOf,printerOf,spatialOf,xv:null};
}
const nelZero=()=>({flag:new Set(),rules:NELSON.map(r=>({id:r.id,name:r.name,hint:r.hint,idx:[]}))});
/* 檢視層：依所選管制圖與焊墊組出完整結果（量測層共用不重算）；欄位順序與內容和整批計算時完全相同 */
function analyzeView(st,B){
  const{m,rows,boards,xs,xr,pc,ewma,cuz,isZeroSd}=B;
  // I-MR（單一焊墊）
  const pads=B.pads,pad=pads.includes(st.pad)?st.pad:pads[0];
  const padAt=new Map();for(const r of rows)if(r.pad===pad&&!padAt.has(r.board))padAt.set(r.board,r);
  const pv=boards.map(b=>{const r=padAt.get(b);return r?{lab:b,v:r[m]}:null}).filter(Boolean);
  const mr=pv.slice(1).map((p,i)=>Math.abs(p.v-pv[i].v)),mrbar=mr.length?mean(mr):0,iMean=pv.length?mean(pv.map(p=>p.v)):0,sI=isZeroSd?0:mrbar/1.128||1e-9;
  const imr={pad,cl:iMean,rejected:false,reason:"",subgroupWarning:"",ucl:isZeroSd?NaN:iMean+3*sI,lcl:isZeroSd?NaN:iMean-3*sI,mrbar,mrucl:isZeroSd?NaN:3.267*mrbar,pts:pv.map(p=>({...p,z:isZeroSd?0:(p.v-iMean)/sI})),mr:mr.map((v,i)=>({lab:pv[i+1].lab,v}))};
  if(pv.length<5){
    imr.rejected=true;imr.reason=`點數不足（需 ≥5，本資料 n=${pv.length}）`;
    imr.ucl=NaN;imr.lcl=NaN;imr.mrucl=NaN;imr.pts.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});
  }else if(pv.length<20){
    imr.subgroupWarning="子群組少於 20，界限僅供參考";
  }
  if(isZeroSd){
    imr.rejected=true;imr.reason="製程變異為零";
    imr.ucl=NaN;imr.lcl=NaN;imr.mrucl=NaN;imr.pts.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.z=0;});
  }
  // 判異規則：顯示用依所選管制圖與其適用規則；X̄ 圖與量測層的 nelX 相同
  const RULES={xbars:null,xbarr:null,imr:null,p:[1,2,3,4],u:[1,2,3,4],g:[1],ewma:[1],cusum:[1]};
  const clsRow=r=>classify(r,st.specs,st);
  const uc=st.chart==="u"?calcLaneyUChart(rows,clsRow,boards):null;
  const gc=st.chart==="g"?calcGChart(rows,clsRow,boards):null;
  const series=st.chart==="imr"?imr.pts:st.chart==="p"?pc.pts:st.chart==="u"?(uc?uc.pts:[]):st.chart==="g"?(gc?gc.pts:[]):st.chart==="ewma"?ewma:st.chart==="cusum"?cuz:st.chart==="xbarr"?xr.pts:xs.pts;
  const chartRejected=st.chart==="g"?(!gc||gc.insufficient):st.chart==="u"?(!uc||uc.insufficient||boards.length<5):isZeroSd||(st.chart==="imr"?imr.rejected:st.chart==="xbarr"?xr.rejected:["p","ewma","cusum"].includes(st.chart)?boards.length<5:xs.rejected);
  const chartReason=chartRejected?(st.chart==="g"?(gc&&gc.reason||"不良次數不足"):st.chart==="u"?(uc&&uc.insufficient?uc.reason:"子群組（板數）不足（需 ≥5）"):isZeroSd?"製程變異為零":st.chart==="imr"?imr.reason:st.chart==="xbarr"?xr.reason:["p","ewma","cusum"].includes(st.chart)?"子群組（板數）不足（需 ≥5）":xs.reason):"";
  let nel;
  if(st.chart==="xbars"||!RULES.hasOwnProperty(st.chart))nel=B.nelX;
  else if(st.chart==="g"){
    const base=nelson([],RULES.g);
    if(!chartRejected&&gc&&gc.pts){
      const idx=[];
      for(let i=0;i<gc.pts.length;i++)if(gc.pts[i].belowLcl||gc.pts[i].aboveUcl||gc.pts[i].burst)idx.push(i);
      const r1=base.rules.find(r=>r.id===1);
      if(r1){r1.idx=idx;idx.forEach(i=>base.flag.add(i));}
    }
    nel=base;
  }
  else{nel=chartRejected?nelZero():nelson(series.map(p=>p.z),RULES[st.chart]||null)}
  const mode=st.capDistMode||"auto",th=st.pauseThreshold||15,cap=Object.assign({},B.cap);
  lazy(cap,"nonNormal",()=>B.nonNormalOf(mode));
  const A={m,sp:B.sp,rows,boards,byBoard:B.byBoard,N:B.N,gMean:B.gMean,overallSd:B.overallSd,sigmaW:B.sigmaW,sigmaLT:B.sigmaLT,mixed:B.mixed,nbar:B.nbar,xs,xr,imr,pc,uc,gc,ewma,cusum:B.cusum,series,nel,chartRejected,chartReason,nelX:B.nelX,stable:B.stable,cap,hasSpec:B.hasSpec,unitMismatch:B.unitMismatch,
    ad:B.ad,sw:B.sw,sk:B.sk,groups:B.groups,eta2:B.eta2,pareto:B.pareto,defRows:B.defRows,rHA:B.rHA,msa:B.msa,rX:B.rX,rY:B.rY,coordN:B.coordN,coordLevel:B.coordLevel,xOut:B.xOut,pOut:B.pOut,worst:B.worst,pads,sqDir:st.sqDir==="X"?"X":"Y"};
  lazy(A,"nonNormal",()=>B.nonNormalOf(mode));lazy(A,"pauseDecay",()=>B.pauseOf(th));lazy(A,"printerCorr",B.printerOf);lazy(A,"spatialAutocorr",B.spatialOf);
  A.xv=B.xv||(B.xv=crossValidate(A));   // 交叉驗證只讀量測層欄位（管制狀態用 nelX），與所選管制圖無關
  return A;
}
function crossValidate(A){
  const X=[],NX=A.nelX||A.nel,ruleHits=NX.rules.filter(r=>r.idx.length&&r.id!==7),stabilityUnavailable=A.stable===null||!A.xs||A.xs.rejected;
  const unstable=ruleHits.length>0,rule7=NX.rules.find(r=>r.id===7),rule7Hit=!!(rule7&&rule7.idx.length);
  X.push({k:"管制狀態",src:"管制圖 + Nelson 規則",st:stabilityUnavailable?"na":unstable?(ruleHits.some(r=>r.id===1)?"ng":"warn"):rule7Hit?"warn":"ok",
    ev:stabilityUnavailable?`無法判定：${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}`:(unstable?`X̄ 圖觸發 ${ruleHits.map(r=>"規則"+r.id).join("、")}，共 ${NX.flag.size} 點`:rule7Hit?"X̄ 圖僅觸發規則 7（連續 15 點落在 ±1σ 內）":"X̄ 圖 8 條規則皆未觸發")
      +(rule7Hit?`；規則 7 為低變異訊號，不列為製程失穩`:"")
      +(A.pc&&A.pc.sigZ>1.5?`；P' 圖 σz = ${A.pc.sigZ.toFixed(1)}（板間不良率變異為二項式預期的 ${A.pc.sigZ.toFixed(1)} 倍，已放寬界限）`:"")});
  if(A.cap&&!(isFinite(A.cap.cpk)&&isFinite(A.cap.ppk))){
    // 分開揭露可估與不可估的指標，例如組內 σ 為零時仍保留 Ppk。
    const ppkAvailable=isFinite(A.cap.ppk),cpkUnavailable=!isFinite(A.cap.cpk);
    X.push({k:"製程能力",src:"Cpk / Ppk",st:"na",ev:ppkAvailable&&cpkUnavailable?`Cpk 無法估計：${A.cap.reason||"組內變異不可用"}；Ppk ${A.cap.ppk.toFixed(2)} 仍依整體 σ 計算`:`無法計算：${A.cap.reason||"樣本不足"}`});
    X.push({k:"短期 vs 長期變異",src:"Ppk ÷ Cpk",st:"na",ev:ppkAvailable&&cpkUnavailable?"無法計算（Cpk 無法估計）":"無法計算（無 Cpk / Ppk）"});
    if(cpkUnavailable)X.push({k:"能力指標可信度",src:"管制狀態 × 能力",st:stabilityUnavailable?"na":"warn",ev:stabilityUnavailable?`製程穩定性無法判定（${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}）`:"Cpk 無法估計；Ppk 僅代表當期長期變異"});
  }else if(A.cap){const ratio=A.cap.ratio!=null?A.cap.ratio:A.cap.ppk/A.cap.cpk,c=A.cap.ppk;
    X.push({k:"製程能力",src:A.cap.mixed?"Cpk / Ppk（逐元件群組，取最差）":"Cpk / Ppk",st:c>=1.33?"ok":c>=1?"warn":"ng",ev:`${A.cap.mixed?`最差群組 ${A.cap.worst}：`:""}Cpk ${A.cap.cpk.toFixed(2)}（95% 信賴區間 ${A.cap.ci[0].toFixed(2)} – ${A.cap.ci[1].toFixed(2)}，以板數計）、Ppk ${A.cap.ppk.toFixed(2)}；預估 ${fmtPpm(A.cap.ppmExp)} PPM${A.cap.mixed&&isFinite(A.cap.ppmExpAll)?`；全部群組加權預估 ${fmtPpm(A.cap.ppmExpAll)} PPM`:""}`});
    X.push({k:"短期 vs 長期變異",src:A.cap.mixed?`Ppk ÷ Cpk（最差群組 ${A.cap.worst}）`:"Ppk ÷ Cpk",st:!isFinite(ratio)?"na":ratio>=.9?"ok":ratio>=.75?"warn":"ng",ev:!isFinite(ratio)?"無法計算":`比值 ${ratio.toFixed(2)}，${A.stable===null?"製程穩定性無法判定":ratio<.9?"板與板之間存在額外變異，與管制圖"+(unstable?"判異結果一致":"未判異結果不一致，建議檢查子群組定義"):"板間變異不顯著"+(unstable?"，但管制圖判異：可能為少數板的局部異常":"")}`});
    X.push({k:"能力指標可信度",src:"管制狀態 × 能力",st:stabilityUnavailable?"na":unstable?"warn":"ok",ev:stabilityUnavailable?`製程穩定性無法判定（${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}），能力指標僅代表當期資料` :unstable?"製程未在統計管制下，Cpk 僅代表當期資料，不宜作為長期能力承諾":"製程穩定，能力指標可用於預測"});
  }
  if(A.mixed&&A.eta2>=.06)X.push({k:"常態性",src:"Anderson-Darling + Q-Q",st:"na",ev:`不適用：目前為全部元件（${A.groups.length} 個群組混合，群組差異解釋 ${(A.eta2*100).toFixed(0)}% 變異），混合分布本來就不是常態；請在上方選單一元件群組再判讀常態性`});
  else X.push({k:"常態性",src:"Anderson-Darling + Q-Q",st:isNaN(A.ad.p)?"na":A.ad.p>=.05?"ok":A.ad.p>=.005?"warn":"ng",
    ev:isNaN(A.ad.p)?"樣本不足":`A² = ${A.ad.A.toFixed(2)}，p ${A.ad.p<.001?"< 0.001":"= "+A.ad.p.toFixed(3)}；偏態 ${A.sk.skew.toFixed(2)}、峰度 ${A.sk.kurt.toFixed(2)}`});
  if(!isNaN(A.eta2))X.push({k:"資料分層",src:"元件群組 η²",st:A.eta2<.06?"ok":A.eta2<.14?"warn":"ng",
    ev:`群組差異解釋 ${(A.eta2*100).toFixed(1)}% 變異${A.eta2>=.06?"；混合群組會使分布失真，建議按元件群組分開管制":""}${A.ad.p<.05&&A.eta2>=.06?"（可解釋常態性不佳）":""}`});
  if(A.msa&&A.msa.derived)X.push({k:"量測一致性",src:"體積 vs 高度×面積",st:"na",ev:`不適用：每個焊墊的 體積 ÷（面積 × 高度 ÷ 厚度）中位數 ${A.msa.med.toFixed(3)}、離散 ${(A.msa.spread*100).toFixed(2)}%，機台的體積是由面積與高度計算而得，三者不是獨立量測，無法互相佐證；量測可信度請改以 GR&R 評估`});
  else if(!isNaN(A.rHA))X.push({k:"量測一致性",src:"體積 vs 高度×面積（扣除群組平均）",st:A.rHA>=.9?"ok":A.rHA>=.75?"warn":"ng",
    ev:`組內殘差 r = ${A.rHA.toFixed(3)}（未扣除群組 r = ${A.msa.r.toFixed(3)}）${A.rHA<.9?"；三項量測相互不吻合，先確認 SPI 程式內的鋼板厚度（含階梯區）設定是否與此處一致，再確認基準面校正與 GR&R":"，三項量測互相佐證"}`});
  if(!isNaN(A.rX)&&!isNaN(A.rY))X.push({k:"空間分布",src:"熱圖 + 位置相關",st:Math.max(Math.abs(A.rX),Math.abs(A.rY||0))<.15?"ok":"warn",
    ev:`與 X 座標 r = ${A.rX.toFixed(2)}、Y 座標 r = ${(A.rY||0).toFixed(2)}${[["X",A.rX],["Y",A.rY||0]].filter(([,r])=>Math.abs(r)>=.15).map(([ax])=>`；${ax} 方向有梯度（${ax===A.sqDir?"沿刮刀行程":"垂直刮刀行程"}）`).join("")}；使用筆數 n=${A.coordN}${A.coordLevel==="comp"?"（依元件中心座標）":""}；未扣除元件群組差異，以問題偵測的空間分析為準`});
  else X.push({k:"空間分布",src:"熱圖 + 位置相關",st:"na",ev:spatialChartUnavailableText().short});
  const inter=[...A.xOut].filter(b=>A.pOut.has(b)),uni=new Set([...A.xOut,...A.pOut]);
  X.push({k:"板別交叉",src:"X̄ 圖 vs P′ 圖",st:uni.size===0?"ok":inter.length===uni.size?"ok":inter.length?"warn":"warn",
    ev:uni.size===0?"兩圖皆無越界板":`X̄ 異常：${[...A.xOut].join("、")||"無"}；P′ 圖越界：${[...A.pOut].join("、")||"無"}；重疊 ${inter.length} 片`});
  const ng=X.filter(x=>x.st==="ng").length,wn=X.filter(x=>x.st==="warn").length;
  return{rows:X,level:ng?"ng":wn?"warn":"ok",ng,wn};
}
/* AD 檢定結論：p 為 NaN（樣本不足或零變異）時不可寫成「偏離常態」 */
const adVerdict=ad=>!ad||!isFinite(ad.p)?"樣本不足":ad.p>=.05?"未拒絕常態":"偏離常態";
const fmtPpm=v=>!isFinite(v)?"—":v>=1000?Math.round(v).toLocaleString():v>=1?v.toFixed(0):v.toFixed(2);
const f=(v,d=2)=>v==null||!isFinite(v)?"—":(+v).toFixed(d);
const stabilityText=A=>A&&A.stable===null?`無法判定${A.xs&&A.xs.reason?`：${A.xs.reason}`:""}`:A&&A.stable?"穩定":"未穩定";
const stabilityCaveat=A=>A&&A.stable===null?`製程穩定性${stabilityText(A)}，能力僅供參考 · `:A&&A.stable===false?"製程未穩定，僅供參考 · ":"";

function formatUtc8Date(date, fmt="YYYY/MM/DD HH:mm:ss"){
  const t = typeof date === "number" ? date : (date ? date.getTime() : Date.now());
  const d = new Date(t + 8 * 3600 * 1000);
  const YYYY=String(d.getUTCFullYear()),MM=String(d.getUTCMonth()+1).padStart(2,"0"),DD=String(d.getUTCDate()).padStart(2,"0");
  const HH=String(d.getUTCHours()).padStart(2,"0"),mm=String(d.getUTCMinutes()).padStart(2,"0"),ss=String(d.getUTCSeconds()).padStart(2,"0");
  return fmt.replace("YYYY",YYYY).replace("MM",MM).replace("DD",DD).replace("HH",HH).replace("mm",mm).replace("ss",ss);
}
function fmtNowUtc8(d=new Date()){
  return formatUtc8Date(d, "YYYY-MM-DD HH:mm:ss") + " UTC+8";
}
/* 料號規格（kind:"spec"）本體：驗證與標準化序列化（鍵排序、無空白）。與伺服器端 lib/part-spec-core.mjs 同一套規則（測試會核對兩邊一致） */
const PART_SPEC_SCHEMA="spi-part-spec/1",PART_SPEC_METRICS=["volume","hpct","area","offx","offy"],PART_SPEC_MAX_GROUPS=500;
const PART_SPEC_LABEL={volume:"體積",hpct:"高度 %",area:"面積",offx:"X 偏移",offy:"Y 偏移"};
const specClean=(v,n)=>String(v??"").replace(/[<>"'`&\u0000-\u001f\u007f]/g,"").trim().slice(0,n);
function partSpecWin(w,where){if(!w||typeof w!=="object"||Array.isArray(w))return{error:`${where} 格式不正確`};
  const lsl=w.lsl==null?null:(typeof w.lsl==="number"?w.lsl:NaN),usl=w.usl==null?null:(typeof w.usl==="number"?w.usl:NaN);
  if(lsl!==null&&!Number.isFinite(lsl))return{error:`${where} 的 LSL 必須是數字`};
  if(usl!==null&&!Number.isFinite(usl))return{error:`${where} 的 USL 必須是數字`};
  if(lsl===null&&usl===null)return{error:`${where} 至少須設定 LSL 或 USL 之一`};
  if(lsl!==null&&usl!==null&&!(lsl<usl))return{error:`${where} 的 LSL 必須小於 USL`};
  let tgt=null;if(w.tgt!=null){tgt=typeof w.tgt==="number"?w.tgt:NaN;if(!Number.isFinite(tgt))return{error:`${where} 的目標必須是數字`};if(lsl!==null&&tgt<lsl)return{error:`${where} 的目標不可小於 LSL`};if(usl!==null&&tgt>usl)return{error:`${where} 的目標不可大於 USL`}}
  return{w:{lsl,tgt,usl}}}
function partSpecCheck(o){if(!o||typeof o!=="object"||Array.isArray(o))return{error:"規格檔格式不正確"};
  if(o.schema!==PART_SPEC_SCHEMA)return{error:`規格檔版本必須是 ${PART_SPEC_SCHEMA}`};
  const part=specClean(o.part,64);if(!part)return{error:"規格檔缺少產品料號"};
  if(!o.specs||typeof o.specs!=="object")return{error:"規格檔缺少全板規格"};
  const specs={};for(const k of PART_SPEC_METRICS){const r=partSpecWin(o.specs[k],`全板 ${PART_SPEC_LABEL[k]}`);if(r.error)return r;specs[k]=r.w}
  const groups={};
  if(o.groups!=null){if(typeof o.groups!=="object"||Array.isArray(o.groups))return{error:"群組覆寫格式不正確"};
    const keys=Object.keys(o.groups);if(keys.length>PART_SPEC_MAX_GROUPS)return{error:`群組覆寫最多 ${PART_SPEC_MAX_GROUPS} 個`};
    for(const g0 of keys){const g=specClean(g0,64),src=o.groups[g0];if(!g)return{error:"群組覆寫的群組名稱不可空白"};
      if(g!==g0)return{error:`群組名稱「${g}」含不支援的字元、前後空白或超過 64 字`}; /* 須與量測資料的群組完全相同才會套用，只驗證不改寫 */
      if(!src||typeof src!=="object"||Array.isArray(src))return{error:`群組 ${g} 格式不正確`};
      const ov={};for(const k of Object.keys(src)){if(!PART_SPEC_METRICS.includes(k))return{error:`群組 ${g} 的量測項目 ${specClean(k,32)} 不支援`};const r=partSpecWin(src[k],`群組 ${g} ${PART_SPEC_LABEL[k]}`);if(r.error)return r;ov[k]=r.w}
      if(!Object.keys(ov).length)continue;groups[g]=ov}}
  const sr=typeof o.stencilRef==="number"&&Number.isFinite(o.stencilRef)&&o.stencilRef>=30&&o.stencilRef<=300?o.stencilRef:null;
  return{spec:{schema:PART_SPEC_SCHEMA,part,stencilRef:sr,specs,groups,note:specClean(o.note,200)}}}
function partSpecCanon(v){if(Array.isArray(v))return"["+v.map(partSpecCanon).join(",")+"]";
  if(v&&typeof v==="object")return"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+partSpecCanon(v[k])).join(",")+"}";return JSON.stringify(v)}
/* 由規格物件產生要存入資料庫的位元組（標準化 JSON 的 UTF-8）；不合格時回傳 error */
function partSpecEncode(o){const chk=partSpecCheck(o);if(chk.error)return chk;return{spec:chk.spec,bytes:new TextEncoder().encode(partSpecCanon(chk.spec))}}
/* 存檔前核對本體（同伺服器 checkSpecBody）：可解析、通過驗證、已標準化、料號與紀錄欄位相同 */
function partSpecBodyCheck(u8,meta){if(!u8||u8.length>256*1024)return{error:"規格檔超過上限 256 KB"};let text,o;
  try{text=new TextDecoder("utf-8",{fatal:true}).decode(u8);o=JSON.parse(text)}catch(e){return{error:"規格檔不是有效的 JSON"}}
  const chk=partSpecCheck(o);if(chk.error)return chk;if(partSpecCanon(chk.spec)!==text)return{error:"規格檔必須是標準化格式（請由系統產生）"};
  if(chk.spec.part!==meta.part)return{error:"規格檔的產品料號與紀錄欄位不同"};return{spec:chk.spec}}
/* 料號規格 → 分析狀態：全板 6 項（高度 µm＝鋼板厚度 × 高度 %）、高度 % 界限（htol）、群組覆寫補齊成完整規格（specsG） */
const specWin=x=>{const lsl=isNumLim(x.lsl)?x.lsl:null,usl=isNumLim(x.usl)?x.usl:null;return{lsl,usl,tgt:isNumLim(x.tgt)?x.tgt:(lsl!==null&&usl!==null?+((lsl+usl)/2).toFixed(3):null)}};
/* 高度 µm → 高度 %：保留完整精度（不四捨五入到 0.1，否則與以 µm 比較的不良分類在界限上不一致），只在 1e-6 去除浮點誤差（例：102 不會變成 101.99999999999999） */
const hpctOf=(h,t)=>Math.round(h*1e8/t)/1e6;
/* 高度 % 界限換算 µm：不四捨五入到 0.1 µm（否則不良分類與以高度 % 計算的能力頁在界限上判定不一致），toFixed(6) 只去除浮點誤差 */
const hpctToH=(h,t)=>({lsl:isNumLim(h.lsl)?+(t*h.lsl/100).toFixed(6):null,usl:isNumLim(h.usl)?+(t*h.usl/100).toFixed(6):null,tgt:isNumLim(h.tgt)?+(t*h.tgt/100).toFixed(6):null});
function buildPartSpecsG(specs,groups,stencil){const ks=Object.keys(groups||{});if(!ks.length)return null;const out={};
  for(const g of ks){const o=groups[g],m=JSON.parse(JSON.stringify(specs));for(const k of Object.keys(o))m[k]=specWin(o[k]);if(o.hpct)m.height=hpctToH(m.hpct,stencil);out[g]=m}
  return out}
function partSpecToState(spec,stencil){const specs={};for(const k of PART_SPEC_METRICS)specs[k]=specWin(spec.specs[k]);specs.height=hpctToH(specs.hpct,stencil);
  const groups={};for(const g of Object.keys(spec.groups||{})){groups[g]={};for(const k of Object.keys(spec.groups[g]))groups[g][k]=specWin(spec.groups[g][k])}
  return{specs,htol:{lo:specs.hpct.lsl,hi:specs.hpct.usl},groups,specsG:buildPartSpecsG(specs,groups,stencil)}}
/* 表單草稿（全板 5 項＋群組覆寫）→ 要存檔的規格物件（再交給 partSpecEncode 驗證與標準化） */
function stateToPartSpec(part,draft,stencil,note){const specs={};for(const k of PART_SPEC_METRICS)specs[k]={...draft.specs[k]};
  return{schema:PART_SPEC_SCHEMA,part,stencilRef:stencil,specs,groups:JSON.parse(JSON.stringify(draft.groups||{})),note:note||""}}
/* 可以分析：範例資料（示範規格），或已套用使用者存檔的料號規格版本 */
const specReady=st=>!!st&&(st.specSrc==="sample"||(st.specSrc==="part"&&!!(st.partSpec&&st.partSpec.id)));

/* ============ CSV ============ */
/* ============ 匯入：欄位對應與機台格式設定 ============ */
/* import-schema：改由 lib/import-schema.mjs 匯入 */
const OKCODES=["ok","pass","good","0","","g","合格","正常"];
function csvTable(text){
  const clean=String(text||"").replace(/^\uFEFF/,"");
  let inQ=false,counts={",":0,"\t":0,";":0};
  for(let i=0;i<clean.length;i++){
    const ch=clean[i];
    if(ch==='"'){if(inQ&&clean[i+1]==='"')i++;else inQ=!inQ}
    else if(!inQ&&(ch==="\r"||ch==="\n"))break;
    else if(!inQ&&ch in counts)counts[ch]++;
  }
  const delim=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]||",";

  const rows=[];let row=[],field="",inQuote=false;
  for(let i=0;i<clean.length;i++){
    const ch=clean[i];
    if(inQuote){
      if(ch==='"'){
        if(i+1<clean.length&&clean[i+1]==='"'){field+='"';i++}
        else inQuote=false;
      }else field+=ch;
    }else{
      if(ch==='"')inQuote=true;
      else if(ch===delim){row.push(field.trim());field=""}
      else if(ch==="\r"){
        if(i+1<clean.length&&clean[i+1]==="\n")i++;
        row.push(field.trim());field="";
        if(row.some(c=>c!==""))rows.push(row);
        row=[];
      }else if(ch==="\n"){
        row.push(field.trim());field="";
        if(row.some(c=>c!==""))rows.push(row);
        row=[];
      }else field+=ch;
    }
  }
  if(field!==""||row.length>0){row.push(field.trim());if(row.some(c=>c!==""))rows.push(row)}
  if(rows.length<2)throw new Error("至少需要標題列與 1 列資料");
  return{head:rows[0],data:rows.slice(1),delim};
}
function guessOpts(head,map){const raw=i=>i!=null?String(head[i]||""):"",h=raw(map.height),off=raw(map.offx),heightUnit=/mm/i.test(h)?"mm":/(?:um|µm|μm)/i.test(h)?"um":"unknown";return{offUnit:/%/.test(off)?"pct":/mm/i.test(off)&&!/(?:um|µm|μm)/i.test(off)?"mm":"um",heightUnit,volBasis:"aperture"}}
const GROUP_BASIS_LABELS={package:"封裝",refdes:"位號",prefix:"位號前綴",other:"其他",mixed:"封裝／位號混合"};
function groupBasisOfRow(r){
  if(r&&["package","refdes","prefix","other"].includes(r.groupBasis))return r.groupBasis;
  if(r&&r.pkg)return"package";
  if(r&&r.groupInferred)return"refdes";
  if(r&&r.comp)return r.group&&r.group!==r.comp?"prefix":"refdes";
  return"other";
}
function groupBasisForRows(rows){const b=new Set((rows||[]).map(groupBasisOfRow));return b.size>1?"mixed":b.values().next().value||"other"}
function groupBasisLabel(basis){return GROUP_BASIS_LABELS[basis]||"其他"}
function currentGroupBasis(){const r=typeof curRun==="function"?curRun():null;return r&&r.info&&r.info.groupBasis||groupBasisForRows(S&&S.rows||[])}
function buildRows(tab,map,opts={},sub=5){
  const o={offUnit:"um",heightUnit:"unknown",volBasis:"aperture",dupMode:"last",dateFormat:"auto",groupFallback:"comp",...opts},col=k=>map[k];
  const mets=["height","area","volume","offx","offy"].filter(k=>col(k)!=null);
  if(!mets.length){const ni=(tab.data[0]||[]).findIndex((v,i)=>v!==""&&isFinite(+v)&&!Object.values(map).includes(i));if(ni<0)throw new Error("找不到數值欄位（高度 / 面積 / 體積 / 偏移），請在欄位對應中指定");map={...map,volume:ni};mets.push("volume")}

  const isSemi=tab.delim===";";
  const activeNumFields=NUMF.filter(k=>col(k)!=null);
  const numColModes={};
  for(const k of activeNumFields){
    const cIdx=col(k);
    let hasCommaDec=false;
    if(!isSemi){
      let checked=0;
      for(let i=0;i<tab.data.length&&checked<200;i++){
        const row=tab.data[i];
        if(!row||row[cIdx]==null)continue;
        const v=String(row[cIdx]).trim();
        if(!v)continue;
        checked++;
        if(/^-?\d+,\d{1,2}$/.test(v)||/^-?\d+,\d{4,}$/.test(v)){
          hasCommaDec=true;
          break;
        }
      }
    }
    numColModes[k]=isSemi||hasCommaDec;
  }
  const unparsed=[];

  let detectedDateFmt=o.dateFormat;
  let ambiguousDate=false;
  if(detectedDateFmt==="auto"&&(col("date")!=null||col("time")!=null)){
    let hasYMD=false,hasDMY=false,hasMDY=false,hasAmb=false,checked=0;
    for(let i=0;i<tab.data.length&&checked<200;i++){
      const r=tab.data[i];if(!r)continue;
      const d=col("date")!=null?r[col("date")]:null;
      const t=col("time")!=null?r[col("time")]:null;
      const s=d||t;if(!s)continue;
      checked++;
      const seg=String(s).trim().split(/[ T]/)[0];
      const pts=seg.split(/[\/\-\.]/);
      if(pts.length>=3){
        const[p1,p2,p3]=pts;
        const n1=parseInt(p1,10),n2=parseInt(p2,10);
        if(p1.length===4)hasYMD=true;
        else if(p3.length===4){
          if(n1>12)hasDMY=true;
          else if(n2>12)hasMDY=true;
          else hasAmb=true;
        }
      }
    }
    if(hasYMD)detectedDateFmt="YMD";
    else if(hasDMY)detectedDateFmt="DMY";
    else if(hasMDY)detectedDateFmt="MDY";
    else if(hasAmb){ambiguousDate=true;detectedDateFmt="YMD";}
    else detectedDateFmt="YMD";
  }

  const parseDt=(d,t)=>{
    if(!d&&!t)return null;
    let full="";
    if(t&&(/\d{4}[\/\-\.]/.test(t)||/T\d/.test(t)))full=String(t).trim();
    else if(d){full=String(d).trim();if(t)full+=" "+String(t).trim();}
    else full="1970-01-01 "+String(t).trim();
    const parts=full.split(/[ T]/);
    const dPart=parts[0],tPart=parts.slice(1).join(" ")||"00:00:00";
    const dTokens=dPart.split(/[\/\-\.]/);
    let isoD=dPart;
    if(dTokens.length===3){
      let y,m,day;
      if(detectedDateFmt==="DMY"){day=dTokens[0].padStart(2,"0");m=dTokens[1].padStart(2,"0");y=dTokens[2];}
      else if(detectedDateFmt==="MDY"){m=dTokens[0].padStart(2,"0");day=dTokens[1].padStart(2,"0");y=dTokens[2];}
      else{y=dTokens[0];m=dTokens[1].padStart(2,"0");day=dTokens[2].padStart(2,"0");}
      isoD=`${y}-${m}-${day}`;
    }
    let cleanT=tPart.replace(/上午|am/ig,"").trim();
    const isPM=/下午|pm/i.test(tPart);
    cleanT=cleanT.replace(/下午|pm/ig,"").trim();
    const tTokens=cleanT.split(":");
    if(tTokens.length>=2){
      let h=parseInt(tTokens[0],10);
      if(isPM&&h<12)h+=12;
      tTokens[0]=String(h).padStart(2,"0");
      cleanT=tTokens.join(":");
    }
    const ts=Date.parse(`${isoD}T${cleanT}`);
    return isFinite(ts)?ts:Date.parse(full);
  };

  const hasBoardCol=col("board")!=null||col("panel")!=null;
  const rawRows=[];
  const cBoard=col("board"),cPanel=col("panel"),cFig=col("figure");
  const cComp=col("comp"),cPin=col("pin"),cPad=col("pad"),cRawComp=tab.head.findIndex(h=>normH(h)==="rawcomponentid");
  const cPkg=col("pkg"),cStrk=col("stroke"); /* 機台判定欄（Result／判定）讀入後忽略：好壞一律依使用者定義的料號規格 */
  const cDate=col("date"),cTime=col("time");
  const numGetters=activeNumFields.map(k=>{
    const cIdx=col(k),isComma=numColModes[k],colName=tab.head[cIdx];
    return isComma?(c,i)=>{
      const v=c[cIdx];if(v==null)return null;let s=String(v).trim();if(s==="")return null;
      if(s.endsWith("%"))s=s.slice(0,-1).trim();s=s.replace(/,/g,".");
      const n=+s;if(isFinite(n))return n;
      unparsed.push({col:k,colName,rowIdx:i+1,val:v});return null;
    }:(c,i)=>{
      const v=c[cIdx];if(v==null)return null;let s=String(v).trim();if(s==="")return null;
      if(s.endsWith("%"))s=s.slice(0,-1).trim();
      if(!isSemi&&/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s))s=s.replace(/,/g,"");
      const n=+s;if(isFinite(n))return n;
      unparsed.push({col:k,colName,rowIdx:i+1,val:v});return null;
    };
  });
  const numMets=mets.map(k=>col(k));

  for(let i=0;i<tab.data.length;i++){
    const c=tab.data[i];
    let panel=cPanel!=null?safeId(c[cPanel]):undefined;
    let figure=cFig!=null?safeId(c[cFig]):undefined;
    let board=cBoard!=null?safeId(c[cBoard]):undefined;
    if(hasBoardCol){
      if(board==null||board===""){
        board=panel!=null&&figure!=null?`${panel}-${figure}`:panel!=null?panel:"B01";
      }else if(figure!=null&&figure!=="")board=`${board}-${figure}`;
    }
    let comp=cComp!=null?safeId(c[cComp]):null;
    let pin=cPin!=null?safeId(c[cPin]):undefined,padId=cPad!=null?safeId(c[cPad]):undefined;
    const effFig=figure!=null&&figure!==""?figure:null;
    let pad;
    if(padId!=null&&padId!==""){
      pad=comp&&pin!=null&&pin!==""?`${comp}-${pin}`:(comp&&!String(padId).startsWith(comp)?`${comp}-${padId}`:String(padId));
    }else if(comp!=null&&comp!==""){
      pad=pin!=null&&pin!==""?`${comp}-${pin}`:String(comp);
    }else{
      pad="P"+(hasBoardCol?i+1:(i%sub)+1);
    }
    const r={board:board!=null?String(board):null,pad,comp};
    if(cRawComp>=0)r.rawComponentId=String(c[cRawComp]??"");
    if(panel!=null)r.panel=String(panel);
    if(effFig!=null)r.figure=String(effFig);
    if(cPkg!=null&&c[cPkg]!=null)r.pkg=String(safeId(c[cPkg]));
    for(let j=0;j<activeNumFields.length;j++)r[activeNumFields[j]]=numGetters[j](c,i);
    if(r.height!=null&&o.heightUnit==="mm")r.height=+(r.height*1000).toFixed(2);
    if(cStrk!=null&&c[cStrk]!=null&&c[cStrk]!=="")r.stroke=String(safeId(c[cStrk]));
    const d=cDate!=null?c[cDate]:null,t=cTime!=null?c[cTime]:null;
    if(d||t){
      const ts=parseDt(d,t);
      if(isFinite(ts))r.ts=ts;
    }
    let hasAnyMet=false;
    for(let j=0;j<numMets.length;j++){if(c[numMets[j]]!=null&&c[numMets[j]]!==""){hasAnyMet=true;break}}
    if(!hasAnyMet)continue;
    rawRows.push(r);
  }

  if(!rawRows.length)throw new Error("沒有可用的數值列");

  if(!hasBoardCol){
    if(rawRows.some(r=>r.ts!=null))rawRows.sort((a,b)=>(a.ts??0)-(b.ts??0));
    let curB=1,seen=new Set();
    for(const r of rawRows){
      if(seen.has(r.pad)){curB++;seen.clear();}
      seen.add(r.pad);
      r.board="B"+String(curB).padStart(2,"0")+"（推定）";
      r.boardInferred=true;
    }
    const nPerBoard = curB > 0 ? Math.round(rawRows.length / curB) : rawRows.length;
    rawRows.forEach(r => { r.boardInferredN = nPerBoard; });
    if(typeof curRun === "function" && curRun()) curRun().boardInferred = nPerBoard;
    S.boardInferred = nPerBoard;
  } else {
    S.boardInferred = null;
  }

  let rows=rawRows;
  let dupCount=0;
  if(hasBoardCol&&o.dupMode!=="keepAll"){
    const mapLast=new Map();
    for(const r of rawRows){
      const k=`${r.board}\0${r.figure||""}\0${r.pad}\0${r.pkg||r.comp||""}`;
      mapLast.set(k,r);
    }
    dupCount=rawRows.length-mapLast.size;
    rows=[...mapLast.values()];
  }

  if(rows.some(r=>r.ts!=null)){
    const first={};
    rows.forEach(r=>{if(r.ts!=null&&(first[r.board]==null||r.ts<first[r.board]))first[r.board]=r.ts;});
    rows.sort((a,b)=>(first[a.board]??0)-(first[b.board]??0));
  }

  let placeInfo=null;
  if(o.place&&o.place.items){
    const byRef=new Map(),dupCoords=[],matchedRefs=new Set(),unmatchRefs=new Set(),otherRefs=new Set();
    for(const it of o.place.items){
      const key=it.side+"\0"+it.ref;
      if(byRef.has(key))dupCoords.push(it);
      else byRef.set(key,it);
    }
    const side=o.side||"";
    for(const r of rows){
      const ref=r.comp||r.pad;
      const it=byRef.get(side+"\0"+ref);
      if(it){
        matchedRefs.add(ref);
        r.componentX=it.x;r.componentY=it.y;
        if(Number.isFinite(+it.rot))r.componentRot=+it.rot;
        if(!r.pkg&&it.pkg)r.pkg=it.pkg;
      }else if(ref){
        unmatchRefs.add(ref);
        if(byRef.has((side==="TOP"?"BOT":"TOP")+"\0"+ref))otherRefs.add(ref);
      }
    }
    placeInfo={matched:matchedRefs.size,unmatched:unmatchRefs.size,missing:[...unmatchRefs],other:[...otherRefs],duplicates:dupCoords};
  }

  const pads=[...new Set(rows.map(r=>r.pad))],side=Math.ceil(Math.sqrt(pads.length));
  const padIdx=new Map(pads.map((p,i)=>[p,i]));

  rows.forEach(r=>{
    if(r.pkg){r.group=r.pkg;r.groupBasis="package";}
    else if(r.comp){
      if(o.groupFallback==="prefix"){
        const m=String(r.comp).match(/^[A-Za-z]+/);
        r.group=m?m[0]:String(r.comp);r.groupBasis="prefix";
      }else{
        r.group=String(r.comp);r.groupBasis="refdes";
        r.groupInferred=true;
      }
    }else{r.group="全部";r.groupBasis="other";}
    if(r.group===ALL_GRP)r.group="ALL_USER";

    const pi=padIdx.get(r.pad);
    if((r.x==null||r.y==null)&&!o.place?.controlled){
      r.x=4+(pi%side)*(52/Math.max(side-1,1));
      r.y=4+Math.floor(pi/side)*(32/Math.max(side-1,1));
      r.gridPos=true;
    }
    if(r.padl!=null&&r.padw!=null){r.w=r.padl;r.d=r.padw;}
    else{r.w=r.apl??0.7;r.d=r.apw??0.7;r.dimAssumed=r.apl==null;}
    r.apL=r.apl;r.apW=r.apw;r.shape="rect";

    for(const[k,dim]of[["offx","w"],["offy","d"]]){
      if(r[k]!=null){
        if(o.offUnit==="pct")r[k]=+(r[k]/100*r[dim]*1000).toFixed(1);
        else if(o.offUnit==="mm")r[k]=+(r[k]*1000).toFixed(1);
      }
    }
    if(o.volBasis==="pad"&&r.volume!=null&&r.apl&&r.apw&&r.padl&&r.padw){
      r.volume=+(r.volume*(r.padl*r.padw)/(r.apl*r.apw)).toFixed(1);
    }
    delete r.padl;delete r.padw;delete r.apl;delete r.apw;
  });

  const bSet=new Set(),pnlSet=new Set(),figSet=new Set();
  let hasPressure=false,hasSpeed=false,hasSep=false,hasStroke=false,hasTs=false;
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    bSet.add(r.board);
    if(r.panel)pnlSet.add(r.panel);
    if(r.figure)figSet.add(r.figure);
    if(r.pressure!=null)hasPressure=true;
    if(r.speed!=null)hasSpeed=true;
    if(r.sep!=null)hasSep=true;
    if(r.stroke!=null)hasStroke=true;
    if(r.ts!=null)hasTs=true;
  }
  const factors=[];
  if(hasPressure)factors.push("pressure");
  if(hasSpeed)factors.push("speed");
  if(hasSep)factors.push("sep");
  const info={
    boards:bSet.size,
    pads:pads.length,
    panels:pnlSet.size,
    figures:figSet.size,
    factors,
    stroke:hasStroke,
    ts:hasTs,
    unparsed,
    duplicates:dupCount,
    ambiguousDate,
    detectedDateFmt,
    noBoardCol:!hasBoardCol,
    place:placeInfo,
    groupBasis:groupBasisForRows(rows),
    heightUnit:o.heightUnit==="mm"||o.heightUnit==="um"?"um":"unknown"
  };
  return{rows,metrics:mets,info}}
function parseCSV(text,sub=5){const tab=csvTable(text),map=autoMap(tab.head);return buildRows(tab,map,guessOpts(tab.head,map),sub)}
/* ============ 進階統計 ============ */
function betacf(a,b,x){const T=1e-300;let qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap;if(Math.abs(d)<T)d=T;d=1/d;let h=d;
  for(let m=1;m<=200;m++){const m2=2*m;let aa=m*(b-m)*x/((qam+m2)*(a+m2));d=1+aa*d;if(Math.abs(d)<T)d=T;c=1+aa/c;if(Math.abs(c)<T)c=T;d=1/d;h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2));d=1+aa*d;if(Math.abs(d)<T)d=T;c=1+aa/c;if(Math.abs(c)<T)c=T;d=1/d;const del=d*c;h*=del;if(Math.abs(del-1)<3e-14)break}return h}
function ibeta(a,b,x){if(x<=0)return 0;if(x>=1)return 1;const bt=Math.exp(lgamma(a+b)-lgamma(a)-lgamma(b)+a*Math.log(x)+b*Math.log(1-x));return x<(a+1)/(a+b+2)?bt*betacf(a,b,x)/a:1-bt*betacf(b,a,1-x)/b}
const tP=(t,df)=>!isFinite(t)||df<=0?NaN:ibeta(df/2,.5,df/(df+t*t));   // 雙尾 p
function welch(a,b){if(a.length<2||b.length<2)return null;const ma=mean(a),mb=mean(b),va=sd(a)**2/a.length,vb=sd(b)**2/b.length,t=(ma-mb)/Math.sqrt(va+vb),df=(va+vb)**2/(va*va/(a.length-1)+vb*vb/(b.length-1));return{ma,mb,t,df,p:tP(Math.abs(t),df)}}
function specFor(r,m,st){if(m==="height"&&st.heightUnit==="unknown")return null;if(m==="height"&&st.step&&st.step.on){const t=padThk(r,st),h=stepHpct(st,r.group);return{lsl:stepHLim(t,h.lo),usl:stepHLim(t,h.hi),tgt:t}}return specOfGroup(st,r.group,m)}
/* 鋼板檔開孔（板面圖檔錫膏層，docs/spec-gerber-layout-rfc.md）：st.aperture.file 以 compKeyOf（子板＋位號）為鍵，值為 [L, W, 形狀碼, 面積 mm², 周長 mm]；
   只收同一零件全部開孔尺寸相同者，所以不需腳位順序 */
function fileAperture(r,st){const F=st.aperture&&st.aperture.file;if(!F||r.comp==null||r.comp==="")return null;const f=F[compKeyOf(r)];
  return f?{L:f[0],W:f[1],shape:f[2]==="c"?"round":"rect",area:f[3],perim:f[4],src:"鋼板檔"}:null}
/* 鋼板開孔：優先序 CSV 逐焊墊開孔尺寸 > 鋼板檔 > 群組指定尺寸 > 焊墊尺寸 ×（1 − 線性縮減%） */
function aperture(r,st){if(r.apL!=null&&r.apW!=null)return{L:r.apL,W:r.apW,shape:r.shape==="round"&&r.apL===r.apW?"round":"rect",src:"CSV"};
  const fa=fileAperture(r,st);if(fa)return fa;
  const g=(st.aperture&&st.aperture.groups&&st.aperture.groups[r.group])||{},shape=g.shape&&g.shape!=="pad"?g.shape:r.shape;
  if(g.L>0&&(g.W>0||shape==="round"))return{L:g.L,W:shape==="round"?g.L:g.W,shape,src:"指定尺寸"};
  const k=1-(g.red||0)/100;return{L:r.w*k,W:(shape==="round"?r.w:r.d)*k,shape,src:g.red?"縮減 "+g.red+"%":"同焊墊"}}
function areaRatio(r,st){const a=aperture(r,st),T=padThk(r,st)/1000;return a.perim>0?a.area/(a.perim*T):a.shape==="round"?a.L/(4*T):(a.L*a.W)/(2*(a.L+a.W)*T)}
function aspectRatio(r,st){const a=aperture(r,st);return Math.min(a.L,a.W)/(padThk(r,st)/1000)}
function maxThkForAR(r,st,ar=0.66){const a=aperture(r,st);return(a.perim>0?a.area/(a.perim*ar):a.shape==="round"?a.L/(4*ar):(a.L*a.W)/(2*(a.L+a.W)*ar))*1000}
/* 開孔幾何是否只是 0.7 mm 預設估算：估算值不可拿來判定面積比合格或不合格 */
function geomAssumed(r,st){
  if(!r.dimAssumed)return false;
  // CSV 開孔與群組指定尺寸是真實值；「同焊墊」「縮減 N%」仍建立在 0.7 mm 估算焊墊上
  const src=aperture(r,st).src;return src!=="CSV"&&src!=="指定尺寸"&&src!=="鋼板檔"}
function apVolNL(r,st){const a=aperture(r,st),T=padThk(r,st)/1000;return(a.area>0?a.area:a.shape==="round"?Math.PI*a.L*a.L/4:a.L*a.W)*T*1000}
function solve3(M,b){const A=M.map((r,i)=>[...r,b[i]]);for(let i=0;i<3;i++){let p=i;for(let k=i+1;k<3;k++)if(Math.abs(A[k][i])>Math.abs(A[p][i]))p=k;[A[i],A[p]]=[A[p],A[i]];if(Math.abs(A[i][i])<1e-12)return null;
  for(let k=0;k<3;k++)if(k!==i){const f=A[k][i]/A[i][i];for(let j=i;j<4;j++)A[k][j]-=f*A[i][j]}}return A.map((r,i)=>r[3]/r[i])}
/* 對位分解：dx = tx − θ·v + ex·u ； dy = ty + θ·u + ey·v（u,v 為相對板中心 mm；θ、e 單位 µm/mm） */
function alignFit(rs){
  const offRows=rs.filter(r=>r.offx!=null&&r.offy!=null);
  if(!offRows.length)return null;
  const tx=mean(offRows.map(r=>r.offx)),ty=mean(offRows.map(r=>r.offy));
  const real=offRows.filter(realXY);
  const xMM=minMax(real,r=>r.x),yMM=minMax(real,r=>r.y);
  const xSpan=real.length?xMM[1]-xMM[0]:0;
  const ySpan=real.length?yMM[1]-yMM[0]:0;
  if(real.length<6||xSpan<5||ySpan<5){
    return{tx,ty,th:0,ex:0,ey:0,R:0,xc:real.length?mean(real.map(r=>r.x)):0,yc:real.length?mean(real.map(r=>r.y)):0,thDeg:0,rotEdge:0,strEdge:0,resid:0,noCoords:true};
  }
  const xc=mean(real.map(r=>r.x)),yc=mean(real.map(r=>r.y));let Suu=0,Svv=0,Suv=0,Sxu=0,Sxv=0,Syu=0,Syv=0,R=0;
  for(const r of real){const u=r.x-xc,v=r.y-yc,dx=r.offx-tx,dy=r.offy-ty;Suu+=u*u;Svv+=v*v;Suv+=u*v;Sxu+=dx*u;Sxv+=dx*v;Syu+=dy*u;Syv+=dy*v;R=Math.max(R,Math.hypot(u,v))}
  const s=solve3([[Suu+Svv,-Suv,Suv],[Suv,-Suu,0],[-Suv,0,-Svv]],[Syu-Sxv,-Sxu,-Syv]);if(!s)return{tx,ty,th:0,ex:0,ey:0,R:0,xc,yc,thDeg:0,rotEdge:0,strEdge:0,resid:0,noCoords:true};
  const[th,ex,ey]=s;
  let rss=0;for(const r of real){const u=r.x-xc,v=r.y-yc,px=tx-th*v+ex*u,py=ty+th*u+ey*v;rss+=(r.offx-px)**2+(r.offy-py)**2}
  return{tx,ty,th,ex,ey,R,xc,yc,thDeg:th/1000*180/Math.PI,rotEdge:Math.abs(th)*R,strEdge:Math.max(Math.abs(ex),Math.abs(ey))*R,resid:Math.sqrt(rss/(2*real.length)),noCoords:false};
}
/* 擦拭週期相位掃描：第一次擦拭在哪片板通常未知，逐一假設「第 φ+1 片為擦拭後第 1 片」，取相關最強者；
   p 值乘以相位數（Bonferroni）以抵銷多試的機會 */
function wipeScan(v,N){let best=null;const n=v.length;if(n<4)return null;
  for(let ph=0;ph<N;ph++){const pos=v.map((_,i)=>((i-ph)%N+N)%N),r=pearson(pos,v);if(!isFinite(r))continue;
    if(!best||Math.abs(r)>Math.abs(best.r)){const t=r*Math.sqrt((n-2)/Math.max(1e-12,1-r*r));best={ph,pos,r,p0:tP(Math.abs(t),n-2)}}}
  if(!best)return null;const mp=mean(best.pos),mv=mean(v);let sxy=0,sxx=0;best.pos.forEach((x,i)=>{sxy+=(x-mp)*(v[i]-mv);sxx+=(x-mp)**2});
  return{...best,p:Math.min(1,best.p0*N),slope:sxx?sxy/sxx:NaN,N}}
/* 量測一致性：體積 ≈ 面積 × 高度 ÷ 鋼板厚度。若每個焊墊的比值都幾乎正好 1，代表機台的體積是由面積×高度算出來的，
   三者並非獨立量測，相關係數必然接近 1，不能拿來佐證量測可信度。否則以「扣除群組平均後」的殘差相關判斷，
   避免不同元件尺寸差異把相關係數撐高 */
function msaCheck(rows,st){const hv=rows.filter(r=>r.height!=null&&r.area!=null&&r.volume!=null&&r.area>0&&r.height>0);if(hv.length<30)return null;
  const pred=hv.map(r=>r.area*r.height/padThk(r,st)),ratio0=hv.map((r,i)=>r.volume/pred[i]),ratio=ratio0.every(isFinite)?Float64Array.from(ratio0).sort():ratio0.sort((a,b)=>a-b),med=quant(ratio,.5),spread=(quant(ratio,.95)-quant(ratio,.05))/med;
  const derived=spread<.02; /* 比值幾乎固定（不論是否為 1：鋼板厚度輸入不同時比值會偏離 1）＝體積由面積×高度算出 */
  const gm=new Map();hv.forEach((r,i)=>{let g=gm.get(r.group);if(!g)gm.set(r.group,g={p:0,v:0,n:0});g.p+=pred[i];g.v+=r.volume;g.n++});
  const rp=hv.map((r,i)=>{const g=gm.get(r.group);return pred[i]-g.p/g.n}),rv=hv.map(r=>{const g=gm.get(r.group);return r.volume-g.v/g.n});
  return{n:hv.length,derived,med,spread,r:pearson(pred,hv.map(r=>r.volume)),rW:pearson(rp,rv)}}
function advAnalyze(st,A){const m=A.m,G=st.rows.filter(scopeFilter(st));
  // 焊墊 Cpk 排行
  const bp={};for(const r of A.rows)(bp[r.pad]=bp[r.pad]||{pad:r.pad,group:r.group,r,v:[]}).v.push(r[m]);
  const padCpk=Object.values(bp).filter(p=>p.v.length>=5).map(p=>{const sp=specFor(p.r,m,st);if(!sp||!hasAnySpec(sp))return null;const mu=mean(p.v),s=sd(p.v);return{pad:p.pad,group:p.group,n:p.v.length,mean:mu,sd:s,cpk:s?calcCpkVal(mu,s,sp):NaN}}).filter(p=>p&&isFinite(p.cpk)).sort((a,b)=>a.cpk-b.cpk);
  // 面積比 × 轉移效率
  const tp={};for(const r of G)if(r.volume!=null)(tp[r.pad]=tp[r.pad]||{pad:r.pad,group:r.group,r,v:[]}).v.push(r.volume);
  const arPads=Object.values(tp).map(p=>{const a=aperture(p.r,st);return{pad:p.pad,group:p.group,ar:areaRatio(p.r,st),asp:aspectRatio(p.r,st),tmax:maxThkForAR(p.r,st),vol:apVolNL(p.r,st),ap:a,te:mean(p.v),cv:sd(p.v)/mean(p.v)*100,thk:padThk(p.r,st),assumed:geomAssumed(p.r,st),apL:a.L,apW:a.W}});
  /* 開孔幾何只是 0.7 mm 估算的焊墊（geomAssumed）不計入面積比、寬厚比、最大厚度與開孔體積，與 detectIssues 同一規則；全群組皆為估算時為 NaN（顯示「—」） */
  const arGroups=[...new Set(arPads.map(p=>p.group))].map(g=>{const ps=arPads.filter(p=>p.group===g),gs=ps.filter(p=>!p.assumed),geo=gs.length>0,gm=k=>geo?mean(gs.map(p=>p[k])):NaN;
    return{g,n:ps.length,nGeo:gs.length,ar:gm("ar"),arMin:geo?Math.min(...gs.map(p=>p.ar)):NaN,asp:gm("asp"),tmax:geo?Math.min(...gs.map(p=>p.tmax)):NaN,vol:gm("vol"),
    te:mean(ps.map(p=>p.te)),cv:mean(ps.map(p=>p.cv)),thk:[...new Set(ps.map(p=>p.thk))].join("/"),src:geo?[...new Set(gs.map(p=>p.ap.src))].join("、"):"未提供尺寸",apL:gm("apL"),apW:gm("apW"),shape:(geo?gs:ps)[0].ap.shape,assumed:ps.some(p=>p.assumed),allAssumed:!geo}});
  // 對位
  const GB=new Map();for(const r of G){let l=GB.get(r.board);if(!l)GB.set(r.board,l=[]);l.push(r)}
  const align=A.boards.map(b=>({board:b,...(alignFit(GB.get(b)||[])||{})})).filter(a=>a.tx!=null);
  // 刮刀前 / 後（依板序奇偶）
  // 與問題偵測一致：資料有刮刀方向欄位時依欄位分組，沒有才依板序奇偶推定
  const SK=strokeOf(st),skIdx=new Map(),skB=[...new Set(st.rows.map(r=>r.board))];skB.forEach((b,i)=>skIdx.set(b,SK.cls[i]));
  const bm=A.byBoard.map(b=>b.mean),odd=A.byBoard.filter(b=>skIdx.get(b.board)===0).map(b=>b.mean),even=A.byBoard.filter(b=>skIdx.get(b.board)===1).map(b=>b.mean),stroke=SK.insufficient?null:welch(odd,even);
  // 擦拭週期
  const N=Math.max(2,Math.round(st.wipe||5)),WS=wipeScan(bm,N),ph=WS?WS.ph:0,pos=A.byBoard.map((b,i)=>((i-ph)%N+N)%N);
  const wipe=Array.from({length:N},(_,k)=>{const bs=A.byBoard.filter((_,i)=>pos[i]===k);return{k:k+1,n:bs.length,mean:bs.length?mean(bs.map(b=>b.mean)):NaN,sd:bs.length>1?sd(bs.map(b=>b.mean)):0,p:bs.length?mean(bs.map(b=>b.p)):NaN}});
  const wr=WS?WS.r:NaN,wp=WS?WS.p:1,ws=WS?WS.slope:NaN,first=A.byBoard[ph]?A.byBoard[ph].board:null;
  // 相關矩陣
  const ms=st.metrics.filter(k=>G.some(r=>r[k]!=null)),cr=G.filter(r=>ms.every(k=>r[k]!=null));
  const corr=ms.map(a=>ms.map(b=>a===b?1:pearson(cr.map(r=>r[a]),cr.map(r=>r[b]))));
  return{padCpk,arPads,arGroups,align,stroke,odd,even,strokeLabel:SK.label,strokeFromField:SK.fromField,strokeWhy:SK.insufficient?SK.why:null,wipe:{N,rows:wipe,r:wr,p:wp,slope:ws,ph,first},corr:{ms,m:corr,n:cr.length}};
}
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
  const transform = (x) => (x <= 0 ? -10 : (Math.abs(bestLambda) < 1e-4 ? Math.log(x) : (Math.pow(x, bestLambda) - 1) / bestLambda));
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

  // 大數據抽樣守衛（與 Anderson-Darling 4000 點策略一致），防止超大型資料集計算逾時
  const fitClean = clean.length > 4000
    ? clean.filter((_, i) => i % Math.ceil(clean.length / 4000) === 0)
    : clean;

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
  const stage=(i,t)=>{if(onStage)try{onStage(i,11,t)}catch(e){}};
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
      if((r.apl>0&&r.apw>0)||(r.padl>0&&r.padw>0)){hasDim=true;break;}
    }
    if(hasDim){
      const oriRes=calcApertureOrientation(R,"volume",st.sqDir==="X"?"X":"Y",{stencilUm:st.stencil||120});
      extCore.orientation=oriRes;
      if(oriRes&&!oriRes.insufficient&&!oriRes.singleAxisOnly&&oriRes.parallel.n>=20&&oriRes.perpendicular.n>=20&&oriRes.p!=null&&oriRes.p<0.005&&Math.abs(oriRes.diff)>=3&&Math.abs(oriRes.cohenD)>=0.4){
        const dirWord=oriRes.diff>0?"平行（0°）高於垂直（90°）":"垂直（90°）高於平行（0°）";
        add({lv:"warn",cat:"開孔方向",sig:{t:"orient",k:"volume"},
          title:`開孔方向效應顯著：${dirWord} ${f(Math.abs(oriRes.diff),1)}%`,
          ents:[],score:2.3,
          rule_id:"M-25 開孔方向效應",rule_name:"0° 平行 vs 90° 垂直刮刀 Welch t 檢定",metric:lab("volume"),
          boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
          pads:`0° 平行 ${oriRes.parallel.n} 筆、90° 垂直 ${oriRes.perpendicular.n} 筆（來源：${oriRes.dimSource}）`,
          observed:`0° 平均 ${f(oriRes.parallel.mean,1)}%、90° 平均 ${f(oriRes.perpendicular.mean,1)}%（差值 ${oriRes.diff>=0?"+":""}${f(oriRes.diff,2)}%，Cohen's d = ${f(oriRes.cohenD,2)}，p = ${oriRes.p<0.001?"<0.001":f(oriRes.p,4)}）`,
          limit:"方向差值 < 3% 或 |d| < 0.4 或 p ≥ 0.005",z:"不適用",p:oriRes.p<0.001?"<0.001":f(oriRes.p,4),
          facts:[`刮刀沿 ${oriRes.sqDir} 軸印刷時，長軸平行與垂直開孔的體積轉移率出現顯著差異`],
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
/* ============ 失效模式交叉比對 ============
   錫膏印刷的失效通常是多因素的：每個候選失效模式列出「支持」與「矛盾」的證據，證據分屬六個獨立面向
   （形狀＝體積／面積／高度的組合、時間＝板序、空間＝座標、設計＝開孔、對位、量測）。
   至少兩個面向支持且無矛盾才判「可能」；只有一個面向為「待確認」；同時有支持與矛盾為「證據矛盾」 */
const FM_DIMS=["形狀","時間","空間","設計","對位","量測"];
function failureModes(st,F,c){
  if(!st)st=S;
  if(!F)F=[];
  if(!c){
    const R=(st&&st.rows)||[];
    const boards=[...new Set(R.map(r=>r.board))];
    const groups=[...new Set(R.map(r=>r.group))];
    const MS=(st&&st.metrics)||["volume","area","height"];
    c={R,boards,groups,MS,MC:groups,nb:boards.length,boardMeans:{},idx:{},gIdx:{}};
  }
  const{R,boards,groups,MS,nb}=c,sg=t=>F.filter(x=>x.sig&&x.sig.t===t).map(x=>({...x.sig,id:x.id})),gRows=g=>(c.gIdx&&c.gIdx[g])||R.filter(r=>r.group===g);
  const tg=st.specs,has=k=>MS.includes(k),hasXY=R.some(hasSpatialXY),f1=v=>f(v,1),gmed=(g,k)=>{const v=gRows(g).filter(r=>r[k]!=null).map(r=>r[k]);return v.length?med(v):NaN};
  const ar={};for(const g of groups){const rs=padReps(gRows(g)).filter(r=>!geomAssumed(r,st));ar[g]=rs.length?Math.min(...rs.map(r=>areaRatio(r,st))):NaN}
  const lowAR=groups.filter(g=>ar[g]<.66),tightAR=groups.filter(g=>ar[g]<.75);
  const GM={};for(const g of groups)GM[g]={v:gmed(g,"volume"),a:gmed(g,"area"),h:gmed(g,"hpct"),n:gRows(g).length};
  const tv=specTgtFallback(tg.volume,100),ta=specTgtFallback(tg.area,100);
  // C4 坍塌外擴：面積 ≥ 110%、高度 ≤ 92% 厚度、體積在目標 ±10 內（錫量正常但攤開）
  const slump=groups.filter(g=>GM[g].a>=ta+10&&GM[g].h<=92&&Math.abs(GM[g].v-tv)<=10);
  // C3 堵孔：開孔緊（AR < 0.75）的群組，各板平均體積隨擦拭後片數下降（鋸齒）
  const N=Math.max(2,Math.round(st.wipe||5)),clog=[];
  if(nb>=2*N&&has("volume"))for(const g of tightAR){const bm=boards.map(b=>{const v=((c.idx[b]||{})[g]||[]).map(r=>r.volume).filter(v=>v!=null);return v.length?mean(v):NaN});if(bm.some(v=>!isFinite(v)))continue;
    const w=wipeScan(detrend(winsor(bm),N),N);if(w&&w.slope<0&&-w.slope*(N-1)>=5&&w.p<.01/Math.max(1,tightAR.length))clog.push({g,p:w.p,sl:w.slope,b:boards[w.ph]})}
  // 支撐／密合：焊墊體積殘差（扣群組平均）若與「鄰近其他元件群組焊墊」的殘差相關，代表偏差跟著位置走（局部縫隙、支撐不足、鋼板變形），
  // 而不是同一封裝內的設計差異（那種差異只會在同群組內重複，不會傳到旁邊的其他元件）
  let persist=null;
  if(hasXY&&has("volume")){const hasPadXY=R.some(realXY);const acc={};for(const r of R)if(r.volume!=null){const xy=hasPadXY?(realXY(r)?{x:r.x,y:r.y}:null):spatialXY(r);if(!xy)continue;const k=hasPadXY?r.pad:(r.comp||r.pad);const a=acc[k]||(acc[k]={g:r.group,x:xy.x,y:xy.y,s:0,n:0});a.s+=r.volume;a.n++}
    let P=Object.values(acc).map(a=>({g:a.g,x:a.x,y:a.y,m:a.s/a.n}));
    if(P.length>=30&&groups.length>=3){const gm={};for(const p of P){const q=gm[p.g]||(gm[p.g]={s:0,n:0});q.s+=p.m;q.n++}P.forEach(p=>p.res=p.m-gm[p.g].s/gm[p.g].n);
      if(P.length>500){const st2=Math.ceil(P.length/500);P=P.filter((_,i)=>i%st2===0)}
      const K=5,own=[],nbr=[];for(const p of P){const ds=[];for(const q of P)if(q.g!==p.g){const d=(q.x-p.x)**2+(q.y-p.y)**2;if(ds.length<K){ds.push([d,q.res]);ds.sort((a,b)=>a[0]-b[0])}else if(d<ds[K-1][0]){ds[K-1]=[d,q.res];ds.sort((a,b)=>a[0]-b[0])}}
        if(ds.length===K){own.push(p.res);nbr.push(mean(ds.map(x=>x[1])))}}
      if(own.length>=30){const r=pearson(own,nbr),t=r*Math.sqrt((own.length-2)/Math.max(1e-12,1-r*r));persist={r,p:tP(Math.abs(t),own.length-2),n:own.length}}}}
  const D=sg("drift"),W=sg("wipe"),SK=sg("stroke"),GR=sg("grad"),AL=sg("align"),LOC=sg("local"),BRD=sg("board"),SYS=sg("sys"),DFM=sg("dfm"),LTE=sg("lowte"),MSA=sg("msa"),FIG=sg("fig");
  const ids=a=>a.map(x=>x.id);
  // key：此失效模式的必要面向；沒有它，其他面向再多也只到「待確認」（避免共用的趨勢、梯度證據被重複計入其他模式）
  const modes=[];const M=(name,cause,ev,need,key,rules=[])=>{const sup=ev.filter(e=>e.s===1),con=ev.filter(e=>e.s===-1),dims=[...new Set(sup.map(e=>e.d))],hasKey=!key||dims.includes(key);
    const v=need?"資料不足":dims.length>=2?(con.length?"證據矛盾":hasKey?"可能":"待確認"):dims.length===1?(con.length?"證據矛盾":"待確認"):"未見跡象";
    modes.push({name,cause,verdict:v,dims,sup,con,need:need||null,key:key||null,rules,kbRules:rules})};
  const E=(d,s,txt,ref)=>({d,s,txt,ref:ref||[]});
  // 1 開孔設計
  {const ev=[];if(lowAR.length)ev.push(E("設計",1,`${lowAR.join("、")} 面積比 < 0.66（IPC-7525）`,ids(DFM)));
    const lowV=lowAR.filter(g=>GM[g].v<tv*.9);if(lowV.length)ev.push(E("形狀",1,`${lowV.join("、")} 體積中位 ${lowV.map(g=>f1(GM[g].v)).join("／")}%，低於目標 90%`,ids(SYS.filter(x=>lowV.includes(x.g)))));
    const okV=lowAR.filter(g=>GM[g].v>=tv*.95);if(okV.length)ev.push(E("形狀",-1,`${okV.join("、")} 面積比低但體積正常（${okV.map(g=>f1(GM[g].v)).join("／")}%）`));
    const lteAR=LTE.filter(x=>isFinite(x.ar));   // 焊墊尺寸未知的群組不能當成「面積比合格」的設計證據
    if(lteAR.length)ev.push(E("設計",1,`${lteAR.map(x=>x.g).join("、")} 面積比合格但轉移效率偏低（孔壁品質）`,ids(lteAR)));
    M("開孔設計（面積比／寬厚比不足）","開孔過小或鋼板過厚，脫模不完全",ev,groups.every(g=>!isFinite(ar[g]))?"缺焊墊尺寸，無法計算面積比":null,"設計",["R016","R026"])}
  // 2 堵孔
  {const ev=[],lteG=LTE.map(x=>x.g).filter(g=>!tightAR.includes(g)),cand=[...tightAR,...lteG];if(tightAR.length)ev.push(E("設計",1,`${tightAR.join("、")} 面積比 < 0.75，屬易堵孔開孔`));
    if(lteG.length)ev.push(E("設計",1,`${lteG.join("、")} 轉移效率偏低（孔壁殘留傾向）`,ids(LTE)));
    if(clog.length)ev.push(E("時間",1,`${clog.map(x=>`${x.g} 擦拭後體積逐片下降 ${f(x.sl,2)}%/片（p = ${f(x.p,4)}）`).join("；")}`));
    const lc=LOC.filter(x=>x.low&&cand.includes(x.g));if(lc.length)ev.push(E("形狀",1,`${lc.map(x=>x.b+" "+x.g).join("、")} 局部體積／面積偏低`,ids(lc)));
    const hiT=tightAR.filter(g=>GM[g].v>=tv);if(tightAR.length&&hiT.length===tightAR.length)ev.push(E("形狀",-1,"易堵孔群組體積中位數皆達目標以上"));
    M("開孔堵塞（Clogging）","細間距開孔孔壁殘錫累積，擦拭後逐片少錫",ev,!has("volume")?"缺體積欄位":null,null,["R001","R024"])}
  // 3 擦拭不足／底面污染
  {const ev=[],wa=W.filter(x=>(x.k==="area"||x.k==="volume")&&x.sl>0),wd=W.filter(x=>x.k==="area"&&x.sl<0);
    if(wa.length)ev.push(E("時間",1,`擦拭後${wa.map(x=>METRICS[x.k].short).join("、")}逐片上升`,ids(wa)));
    if(wa.some(x=>x.k==="area")&&!W.some(x=>x.k==="hpct"&&x.sl>0))ev.push(E("形狀",1,"面積隨擦拭後片數增加、高度未增加：錫膏在鋼板底面外擴，而非錫量增加"));if(wd.length)ev.push(E("時間",-1,"擦拭後面積逐片下降（與底面殘錫外擴相反）",ids(wd)));
    const brg=R.filter(r=>tg.area&&hasUsl(tg.area)&&r.area!=null&&r.area>tg.area.usl).length/Math.max(1,R.filter(r=>r.area!=null).length);
    if(has("area")&&brg>.005)ev.push(E("形狀",1,`面積超上限（連錫風險）比例 ${f(brg*100,2)}%`));
    M("擦拭不足／鋼板底面污染","底面殘錫使錫膏外擴、連錫風險隨片數升高",ev,nb<2*N?`板數少於 2 個擦拭週期（${2*N} 片）`:null,"時間",["R008","R021"])}
  // 4 密合不良／支撐
  {const ev=[];if(persist&&persist.r>=.3&&persist.p<.001)ev.push(E("空間",1,`焊墊體積偏差與鄰近其他元件的偏差相關 r = ${f(persist.r,2)}（${persist.n} 個焊墊）：偏差跟著板上位置走`));
    else if(persist&&persist.r<.1)ev.push(E("空間",-1,`焊墊偏差與鄰近其他元件無關（r = ${f(persist.r,2)}），屬各封裝自身差異`));
    if(FIG.length)ev.push(E("空間",1,"拼板子板位置效應",ids(FIG)));
    const lh=LOC.filter(x=>x.high&&!x.off);if(lh.length)ev.push(E("形狀",1,`${lh.slice(0,4).map(x=>x.b+" "+x.g).join("、")}${lh.length>4?" 等 "+lh.length+" 處":""} 局部體積／面積偏高（溢錫）`,ids(lh)));
    M("鋼板密合不良／PCB 支撐不足","局部縫隙使錫膏溢出、位置固定重複",ev,!hasXY?"缺座標，無法做空間分析":null,"空間",["R015","R022","R028"])}
  // 5 錫膏過多
  {const ev=[],hv=groups.filter(g=>GM[g].v>tv+10&&GM[g].a>ta+5);if(hv.length)ev.push(E("形狀",1,`${hv.join("、")} 體積與面積皆高於目標（體積 ${hv.map(g=>f1(GM[g].v)).join("／")}%）`));
    const du=D.filter(x=>x.k==="volume"&&x.dir>0);if(du.length)ev.push(E("時間",1,`體積自 ${du[0].b} 起上升`,ids(du)));
    const dd=D.filter(x=>x.k==="volume"&&x.dir<0);if(dd.length)ev.push(E("時間",-1,"體積呈下降趨勢",ids(dd)));
    M("錫膏過多（開孔過大／鋼板過厚）","整體錫量偏高，連錫風險",ev,!has("volume")?"缺體積欄位":null,"形狀",["R023"])}
  // 6 坍塌外擴（C4）
  {const ev=[];if(slump.length)ev.push(E("形狀",1,`${slump.join("、")} 面積 ≥ ${ta+10}%、高度 ≤ 92% 厚度、體積正常：錫膏攤開`));
    const da=D.filter(x=>x.k==="area"&&x.dir>0),dh=D.filter(x=>x.k==="hpct"&&x.dir<0);if(da.length||dh.length)ev.push(E("時間",1,`隨板序${da.length?"面積上升":""}${da.length&&dh.length?"、":""}${dh.length?"高度下降":""}（錫膏吸濕／回溫過久）`,ids([...da,...dh])));
    const hh=groups.filter(g=>GM[g].h>=105&&GM[g].a>=ta+10);if(hh.length)ev.push(E("形狀",-1,`${hh.join("、")} 面積大但高度也高，屬錫量多而非坍塌`));
    M("錫膏坍塌外擴（Slump）","黏度下降、吸濕或溫度過高使錫膏攤開",ev,!(has("area")&&has("hpct"))?"缺面積或高度欄位":null,"形狀",["R010","R019"])}
  // 7 刮刀方向
  {const ev=[];if(SK.length)ev.push(E("時間",1,`前後刮刀行程差異（${SK.map(x=>METRICS[x.k].short).join("、")}）`,ids(SK)));
    const ga=GR.filter(x=>x.along),gx=GR.filter(x=>!x.along&&x.k!=="offx"&&x.k!=="offy");if(ga.length)ev.push(E("空間",1,`沿刮刀行程（${st.sqDir||"Y"} 向）有梯度：錫膏滾動量沿行程變化`,ids(ga)));
    if(gx.length)ev.push(E("空間",1,`垂直刮刀行程有梯度（${gx.map(x=>METRICS[x.k].short).join("、")}）：刮刀兩端壓力不均或平行度`,ids(gx)));
    M("刮刀（壓力／角度／磨耗）","前後刮刀不一致或沿行程錫膏滾動不均",ev,nb<6?"板數太少":null,null,["R004","R005","R006","R007"])}
  // 8 錫膏老化／漂移
  {const ev=[],dv=D.filter(x=>x.k==="volume"||x.k==="hpct");if(dv.length)ev.push(E("時間",1,`${dv.map(x=>`${METRICS[x.k].short}自 ${x.b} 起${x.dir>0?"上升":"下降"}`).join("；")}`,ids(dv)));
    const dirs=[...new Set(dv.map(x=>x.dir))];if(dv.length>=2&&dirs.length===1)ev.push(E("形狀",1,"體積與高度同向漂移（錫膏流變性改變）"));else if(dirs.length>1)ev.push(E("形狀",-1,"體積與高度漂移方向相反"));
    M("錫膏老化／黏度漂移","錫膏乾化、滾動量變化或補錫時點",ev,nb<8?"板數少於 8 片":null,"時間",["R002","R003","R009","R011","R012"])}
  // 9 對位平移
  {const ev=[],tr=AL.filter(x=>x.ty==="tr");if(tr.length)ev.push(E("對位",1,`整板平移：${tr[0].bs.join("、")}`,ids(tr)));
    const ob=BRD.filter(x=>x.off);if(ob.length)ev.push(E("時間",1,`單板突發偏移：${ob.map(x=>x.b).join("、")}`,ids(ob)));
    const sh=tr.length?LOC.concat(BRD).filter(x=>tr[0].bs.includes(x.b)&&!x.off&&x.nd):[];if(sh.length)ev.push(E("形狀",1,"偏移板同時有錫量／面積異常與不良",ids(sh)));
    M("對位平移","印刷機對位補償或 Mark 點辨識誤差",ev,!(has("offx")&&has("offy"))?"缺 X／Y 偏移欄位":null,"對位",["R013","R014","R018"])}
  // 10 旋轉／伸縮
  {const ev=[],rs=AL.filter(x=>x.ty==="ro"||x.ty==="sc");if(rs.length)ev.push(E("對位",1,rs.map(x=>`${x.ty==="ro"?"旋轉":"伸縮"}：${x.bs.join("、")}`).join("；"),ids(rs)));
    const dO=D.filter(x=>x.k==="offx"||x.k==="offy");if(dO.length)ev.push(E("時間",1,"偏移量隨板序漂移",ids(dO)));
    const gO=GR.filter(x=>x.k==="offx"||x.k==="offy");if(gO.length)ev.push(E("空間",1,"偏移量隨座標變化",ids(gO)));
    M("旋轉／伸縮（PCB 漲縮、鋼板張力）","夾持不正、鋼板張力不足或 PCB 批次漲縮",ev,!(has("offx")&&has("offy")&&hasXY)?"缺偏移或座標欄位":null,"對位",["R017","R025","R029"])}
  // 11 鋼板厚度／磨耗
  {const ev=[],hs=groups.filter(g=>isFinite(GM[g].h)),lo=hs.filter(g=>GM[g].h<90),hi=hs.filter(g=>GM[g].h>110);
    if(hs.length&&(lo.length>=hs.length*.7||hi.length>=hs.length*.7))ev.push(E("形狀",1,`${lo.length>=hi.length?lo.length:hi.length}/${hs.length} 個群組高度中位 ${lo.length>=hi.length?"< 90%":"> 110%"} 鋼板厚度`));
    const gh=GR.filter(x=>x.k==="hpct");if(gh.length)ev.push(E("空間",1,"高度有空間梯度",ids(gh)));
    const dh=D.filter(x=>x.k==="hpct");if(dh.length)ev.push(E("時間",1,"高度隨板序漂移",ids(dh)));
    M("鋼板厚度不符／磨耗","實際厚度與設定不同、局部磨耗或階梯區設定錯誤",ev,!has("hpct")?"缺高度欄位":null,"形狀",["R027","R030"])}
  // 12 量測假象
  {const ev=[];if(MSA.length)ev.push(E("量測",1,`體積與高度×面積組內相關 r = ${f(MSA[0].r,2)}`,ids(MSA)));
    else if(c.MC&&!c.MC.derived)ev.push(E("量測",-1,`體積與高度×面積組內相關 r = ${f(c.MC.rW,2)}，三項量測互相吻合`));
    const allM=BRD.filter(x=>x.ks.length>=3);if(allM.length)ev.push(E("時間",1,`${allM.map(x=>x.b).join("、")} 多個量測項目同時整板偏移（基準面／翹曲）`,ids(allM)));
    M("量測假象（基準面、翹曲、程式設定）","SPI 基準面校正、PCB 翹曲或程式厚度設定",ev,c.MC&&c.MC.derived&&!BRD.length?"機台體積由面積×高度計算，無法以內部一致性檢驗；請以 GR&R 評估":null,"量測",["R014","R020","R022"])}
  const ord={"可能":0,"證據矛盾":1,"待確認":2,"未見跡象":3,"資料不足":4};
  return modes.sort((a,b)=>ord[a.verdict]-ord[b.verdict]||b.dims.length-a.dims.length)}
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

/* ============ DFM 開孔修改建議 ============ */
/* DFM 建議表：同一份資料、規格與開孔設定沿用上次結果（回傳新陣列，項目唯讀共用） */
function dfmTable(st){const R=st.rows;if(!R.length)return[];const s=anStore(R),sig=clsSig(st)+JSON.stringify(st.aperture||null);
  if(!(s.dfm&&s.dfm.sig===sig))s.dfm={sig,res:dfmTable0(st,R,clsOf(st))};return s.dfm.res.slice()}
function scopedDfmTable(st=S){const D=dfmTable(st);if(!scopeIsNarrow(st))return D;const gs=new Set(st.rows.filter(scopeFilter(st)).map(r=>r.group));return D.filter(d=>gs.has(d.group))}
function dfmTable0(st,R,clsF){const b0=R[0].board,groups=[...new Set(R.map(r=>r.group))],sp=st.specs.volume,vt=specTgtFallback(sp,100);
  return groups.map(g=>{const all=R.filter(r=>r.group===g),one=padReps(all);if(!one.length)return null;
    /* 0.7 mm 估算幾何不計入面積比／寬厚比（與 detectIssues 同一規則）；全群組皆為估算時為 NaN，風險分數不計幾何項 */
    const geo=one.filter(r=>!geomAssumed(r,st)),noGeo=!geo.length,gx=noGeo?one:geo;
    const ar=noGeo?NaN:Math.min(...geo.map(r=>areaRatio(r,st))),asp=noGeo?NaN:Math.min(...geo.map(r=>aspectRatio(r,st))),tmax=noGeo?NaN:Math.min(...geo.map(r=>maxThkForAR(r,st))),thk=Math.max(...one.map(r=>padThk(r,st))),ap=aperture(gx[0],st);
    const tv=all.map(r=>r.volume).filter(v=>v!=null),te=tv.length?mean(tv):NaN,cv=tv.length>1?sd(tv)/te*100:NaN;
    const pads={};all.forEach(r=>{if(r.volume!=null)(pads[r.pad]=pads[r.pad]||[]).push(r.volume)});
    const cpks=Object.values(pads).filter(v=>v.length>=5).map(v=>{const{m,s}=robust(v);return calcCpkVal(m,s,sp)}).filter(isFinite),cpk=cpks.length?med(cpks):NaN;
    const cls=all.map(clsF),nd=cls.filter(c=>c.length).length,ppm=nd/all.length*1e6,brg=cls.filter(c=>c.includes("BRG")).length,ins=cls.filter(c=>c.includes("INS")).length;
    const sc={ar:isFinite(ar)?Math.max(0,(.8-ar)/.14)*3:0,asp:isFinite(asp)?Math.max(0,(1.7-asp)/.2)*2:0,te:isFinite(te)?Math.abs(te-vt)/10:0,cv:isFinite(cv)?Math.max(0,(cv-8)/4):0,cpk:isFinite(cpk)?Math.max(0,1.33-cpk)*3:0,d:Math.log10(1+ppm)/2};
    const score=Object.values(sc).reduce((a,b)=>a+b,0),acts=[],pct=x=>f(x*100,0);
    if(noGeo)acts.push({act:"於「設計」頁填寫指定 L × W",why:"缺焊墊／開孔尺寸，面積比與寬厚比無法判定",exp:"可判讀 IPC-7525 面積比與寬厚比"});
    if(ar<.66){acts.push({act:`階梯減薄至 ≤ ${f(tmax,0)} µm`,why:`面積比 ${f(ar,2)} < 0.66`,exp:"面積比達 0.66 以上，脫模改善"});
      acts.push({act:`或開孔線性加大 ${pct(.66/ar-1)}%`,why:"不改鋼板厚度時的替代方案",exp:`面積比 ${f(ar,2)} → 0.66；需確認不超出焊墊與相鄰間距（連錫風險）`})}
    if(asp<1.5)acts.push({act:`開孔短邊加寬至 ≥ ${f(1.5*thk/1000,3)} mm，或減薄鋼板`,why:`寬厚比 ${f(asp,2)} < 1.5`,exp:"降低堵孔風險"});
    if(isFinite(te)&&te<vt*.9&&ar>=.66){if(ap.shape==="round")acts.push({act:"圓形開孔改為圓角方形（邊長 = 原直徑）",why:`轉移效率 ${f(te,1)}% 偏低`,exp:"開孔面積約 +27%、面積比不變，錫量約 +27%"});
      acts.push({act:`開孔線性加大約 ${pct(Math.sqrt(vt/te)-1)}%`,why:`錫量補足至目標 ${vt}%`,exp:`預估錫量 ${f(te,1)}% → ${vt}%`});
      acts.push({act:"評估奈米塗層或電鑄鋼板、Type 4/5 錫膏",why:"非幾何因素：孔壁脫模",exp:"轉移效率上升、變異下降"})}
    if(isFinite(te)&&(te>vt*1.05||brg>0)){const k=Math.sqrt(vt/Math.max(te,vt*1.02));acts.push({act:`開孔縮減約 ${pct(1-k)}%${/^(C|R|L)\b/.test(g)?"，或改 Home-plate／倒 U 形":""}`,why:brg?`連錫風險 ${brg} 處`:`錫量 ${f(te,1)}% 偏多`,exp:`預估錫量 → ${vt}%，降低連錫`})}
    if(isFinite(cv)&&cv>12)acts.push({act:"檢查開孔孔壁品質、擦拭頻率與 PCB 支撐",why:`錫量變異 CV ${f(cv,1)}%`,exp:"降低變異"});
    if(!acts.length)acts.push({act:"維持現有設計",why:"各項指標正常",exp:"—"});
    const padDim=noGeo?"未提供":gx[0].shape==="round"?"Ø"+f(gx[0].w,3):f(gx[0].w,3)+"×"+f(gx[0].d,3),apDim=noGeo?"未提供":ap.shape==="round"?"Ø"+f(ap.L,3):f(ap.L,3)+"×"+f(ap.W,3),stLvl=score>=4?"ng":score>=2?"warn":"ok";
    return{g,group:g,padDim,apDim,st:stLvl,geomAssumed:noGeo,ap,thk,ar,asp,tmax,te,cv,cpk,ppm,brg,ins,score,sc,lvl:score>=4?"高":score>=2?"中":"低",acts,n:one.length}}).filter(Boolean).sort((a,b)=>b.score-a.score)}

/* ============ SPI × 回焊後 AOI / X-ray 關聯 ============ */
function normPadKey(k){
  return String(k||"").trim().toUpperCase().replace(/[\s_]/g,"-").replace(/-0+(\d+)/g,"-$1");
}
function parseAOI(textOrTab){const tab=typeof textOrTab==="string"?csvTable(textOrTab):textOrTab,n=tab.head.map(normH),fi=al=>n.findIndex(h=>al.includes(h));
  const ib=fi(["board","boardid","板號","板","pcb","pcbid","barcode","boardbarcode","serial","panel","panelid","boardno"]),ifg=fi(["figure","figureid","子板"]),ip=fi(["pad","padid","焊墊","pinid"]),ic=fi(["comp","component","componentid","元件","refdes","ref","位號","location"]),ipn=fi(["pin","pinnumber","腳位"]);
  const ir=fi(["result","判定","judge","status","結果","aoiresult","xrayresult"]),idf=fi(["defect","defecttype","不良","不良類型","code","defectcode"]);
  if(ib<0||(ip<0&&ic<0)||(ir<0&&idf<0))throw new Error("AOI 檔需包含：板號、焊墊或元件位號、判定或不良類型欄位");
  return tab.data.map(c0=>{const c=c0.map(safeId),res=ir>=0?c[ir]:"",dft=idf>=0?c[idf]:"",ng=ir>=0?!OKCODES.includes(String(res).trim().toLowerCase()):!!dft&&!OKCODES.includes(String(dft).trim().toLowerCase());
    const comp=ic>=0?c[ic]:null,pin=ipn>=0?c[ipn]:null,board=ifg>=0&&c[ifg]?`${c[ib]}-${c[ifg]}`:c[ib];
    let padStr=ip>=0?c[ip]:null;
    if(comp&&padStr&&!padStr.toUpperCase().startsWith(comp.toUpperCase()+"-")&&!padStr.toUpperCase().startsWith(comp.toUpperCase()))padStr=`${comp}-${padStr}`;
    else if(!padStr&&comp&&pin)padStr=`${comp}-${pin}`;
    return{board,pad:padStr,comp,ng,code:dft||res}})}
function sampleAOI(st){const r=rng(777),out=["Board,Pad,Component,Result,Defect"];
  for(const x of st.rows){let p=.0008;if(x.volume!=null&&x.volume<78)p+=.05*Math.pow((78-x.volume)/10,1.6);if(x.volume!=null&&x.volume>128)p+=.02*((x.volume-128)/8);
    if(x.area!=null&&x.area>122)p+=.04*((x.area-122)/6);if(Math.abs(x.offx||0)>55||Math.abs(x.offy||0)>55)p+=.03;
    const ng=r()<p,code=!ng?"":x.volume<85?"空焊／少錫":x.area>118?"連錫":"偏移";out.push([x.board,x.pad,x.comp,ng?"NG":"OK",code].join(","))}
  return out.join("\n")}
function aoiCorr(st,aoi,m,bw){
  if(Array.isArray(st)&&!aoi){aoi=st;st=S;}
  else if(Array.isArray(st)&&Array.isArray(aoi)){
    const isStAOI=st.some(x=>x.ng!=null||x.code!=null);
    if(isStAOI){const actualAoi=st;st={rows:aoi};aoi=actualAoi;}
    else{st={rows:st};}
  }
  const aoiList=Array.isArray(aoi)?aoi:[];
  const rows=(st&&st.rows)||(Array.isArray(st)?st:[]);
  const boardsA=new Set(aoiList.map(a=>String(a.board||"").trim())),boardsSPI=new Set(rows.map(r=>String(r.board||"").trim()));
  const boardsIntersect=new Set([...boardsA].filter(b=>boardsSPI.has(b)));
  const boardsAOI=boardsA.size,boardsMatched=boardsIntersect.size;

  const padNG=new Set(),compNG=new Set(),codes={};
  aoi.forEach(a=>{if(a.ng){
    const bStr=String(a.board||"").trim();
    if(a.pad)padNG.add(bStr+"|"+normPadKey(a.pad));
    if(a.comp)compNG.add(bStr+"|"+String(a.comp).trim().toUpperCase());
    codes[a.code||"NG"]=(codes[a.code||"NG"]||0)+1;
  }});

  const matchedBoardRows=(st.rows||[]).filter(r=>boardsIntersect.has(String(r.board||"").trim()));
  const spiPadsInMatchedBoards=matchedBoardRows.length;
  const aoiPadSet=new Set(aoi.filter(a=>boardsIntersect.has(String(a.board||"").trim())&&a.pad).map(a=>String(a.board||"").trim()+"|"+normPadKey(a.pad)));
  const padsMatched=aoiPadSet.size;

  const R=matchedBoardRows.filter(r=>r[m]!=null).map(r=>{
    const bStr=String(r.board||"").trim();
    const isNG=padNG.has(bStr+"|"+normPadKey(r.pad))||(r.comp&&compNG.has(bStr+"|"+String(r.comp).trim().toUpperCase()));
    return{v:r[m],ng:isNG};
  });

  if(R.length<30)return{n:R.length,matched:boardsMatched,boardsAOI,boardsMatched,padsMatched,spiPadsInMatchedBoards,aoiCount:aoi.length};
  const vs=R.map(r=>r.v),[vLo,vHi]=minMax(vs,v=>v),lo=Math.floor(vLo/bw)*bw,hi=Math.ceil(vHi/bw)*bw,bins=[];
  for(let x=lo;x<hi;x+=bw){const inb=R.filter(r=>r.v>=x&&r.v<x+bw),k=inb.filter(r=>r.ng).length;bins.push({lo:x,hi:x+bw,n:inb.length,k,rate:inb.length?k/inb.length:NaN,ci:wilson(k,inb.length)})}
  const sp=st.specs[m],tgt=specTgtFallback(sp,mean(vs)),ci=bins.findIndex(b=>tgt>=b.lo&&tgt<b.hi);
  const cen=bins.filter((b,i)=>Math.abs(i-ci)<=1),cn=cen.reduce((s,b)=>s+b.n,0),ck=cen.reduce((s,b)=>s+b.k,0),base=cn?ck/cn:NaN,thr=Math.max(3*base,base+.005);
  let L=ci,H=ci;while(L>0&&bins[L-1].n>=20&&bins[L-1].rate<=thr)L--;while(H<bins.length-1&&bins[H+1].n>=20&&bins[H+1].rate<=thr)H++;
  const ngv=R.filter(r=>r.ng).map(r=>r.v),okv=R.filter(r=>!r.ng).map(r=>r.v),inSpec=sp&&hasAnySpec(sp)?R.filter(r=>r.ng&&(!hasLsl(sp)||r.v>=sp.lsl)&&(!hasUsl(sp)||r.v<=sp.usl)).length:NaN;
  return{n:R.length,matched:boardsMatched,boardsAOI,boardsMatched,padsMatched,spiPadsInMatchedBoards,aoiCount:aoi.length,bins,base,thr,win:ci>=0?[bins[L].lo,bins[H].hi]:null,nNG:ngv.length,ngMean:ngv.length?mean(ngv):NaN,okMean:okv.length?mean(okv):NaN,escape:ngv.length?inSpec/ngv.length:NaN,codes,welch:welch(ngv,okv)}}

/* ============ 印刷參數 DOE ============ */
const FACT={pressure:{label:"刮刀壓力",unit:"kg"},speed:{label:"印刷速度",unit:"mm/s"},sep:{label:"分離速度",unit:"mm/s"}};
const RESP={vol:{label:"板平均體積 %",goal:"接近目標"},cv:{label:"板內體積 CV %",goal:"越小越好"},def:{label:"板不良率 %",goal:"越小越好"},hp:{label:"板平均高度 % 厚",goal:"接近 100"}};
function doeAnalyze(st,resp){const R=st.rows,facs=Object.keys(FACT).filter(k=>R.some(r=>r[k]!=null));if(!facs.length)return null;
  for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],tv=specTgtFallback(st.specs.volume,100);
  const RB=new Map();for(const r of R){let l=RB.get(r.board);if(!l)RB.set(r.board,l=[]);l.push(r)}
  const B=boards.map(b=>{const rs=RB.get(b)||[],fv={};facs.forEach(k=>{const x=rs.find(r=>r[k]!=null);fv[k]=x?x[k]:null});
    const v=rs.map(r=>r.volume).filter(v=>v!=null),hp=rs.map(r=>r.hpct).filter(v=>v!=null);
    const y={vol:v.length?mean(v):NaN,cv:v.length>1?sd(v)/mean(v)*100:NaN,def:rs.filter(r=>classify(r,st.specs,st).length).length/rs.length*100,hp:hp.length?mean(hp):NaN};return{b,fv,y}})
    .filter(x=>facs.every(k=>x.fv[k]!=null));
  const ok=B.filter(x=>isFinite(x.y[resp]));if(ok.length<4)return null;
  const eff=facs.map(k=>{const lv=[...new Set(ok.map(x=>x.fv[k]))].sort((a,b)=>a-b),grp=lv.map(l=>ok.filter(x=>x.fv[k]===l).map(x=>x.y[resp]));const a=anova1(grp);
    return{k,lv,means:grp.map(mean),n:grp.map(g=>g.length),F:a.F,p:a.p,effect:mean(grp[grp.length-1])-mean(grp[0])}}).sort((a,b)=>Math.abs(b.effect)-Math.abs(a.effect));
  const cmb={};ok.forEach(x=>{const key=facs.map(k=>x.fv[k]).join("|");(cmb[key]=cmb[key]||{fv:x.fv,ys:[]}).ys.push(x.y)});
  const combos=Object.values(cmb).map(c=>{const g=k=>mean(c.ys.map(y=>y[k]));const vol=g("vol"),cv=g("cv"),def=g("def");
    return{fv:c.fv,n:c.ys.length,vol,cv,def,hp:g("hp"),resp:mean(c.ys.map(y=>y[resp])),score:Math.abs(vol-tv)/10+(isFinite(cv)?cv/5:0)+def}}).sort((a,b)=>a.score-b.score);
  return{facs,eff,combos,n:ok.length,interaction:calcDoeInteraction(ok,resp,facs)}}

/* ============ 簡易 GR&R（交叉 ANOVA 法） ============ */
function parseGRR(text){const tab=csvTable(text),n=tab.head.map(normH),fi=al=>n.findIndex(h=>al.includes(h));
  const ib=fi(["board","板號","板","pcb"]),ip=fi(["part","pad","padid","焊墊","零件","sample"]),io=fi(["operator","op","appraiser","操作員","人員","reload"]),it=fi(["trial","repeat","rep","次數","重複","measurement"]);
  if(ip<0||it<0)throw new Error("GR&R 檔需包含：焊墊（或零件）、重複次數欄位，以及至少一個量測值欄位");
  const mets=["volume","height","area"].map(k=>[k,n.findIndex(h=>FIELDS.find(x=>x[0]===k)[2].includes(h))]).filter(x=>x[1]>=0);if(!mets.length)throw new Error("找不到體積、高度或面積欄位");
  return{rows:tab.data.map(c=>{const o={part:safeId((ib>=0?c[ib]+"|":"")+c[ip]),op:io>=0?safeId(c[io]):"A",trial:safeId(c[it])};mets.forEach(([k,i])=>{const v=+c[i];o[k]=c[i]!==""&&isFinite(v)?v:null});return o}),metrics:mets.map(x=>x[0])}}
function sampleGRR(st){const r=rng(9090),R=st.rows,b0=R[0].board,ps=[...new Set(R.filter(x=>x.board===b0).map(x=>x.group))].flatMap(g=>R.filter(x=>x.board===b0&&x.group===g).slice(0,3)).slice(0,10);
  const ops=["A","B","C"],bias={A:0,B:.6,C:-.4},out=["Board,Pad,Operator,Trial,Volume,Height,Area"];
  ps.forEach(p=>ops.forEach(o=>{for(let t=1;t<=3;t++){out.push([b0,p.pad,o,t,(p.volume+bias[o]+gauss(r)*1.1).toFixed(2),(p.height+bias[o]*.5+gauss(r)*.9).toFixed(2),(p.area+bias[o]*.6+gauss(r)*1).toFixed(2)].join(","))}}));return out.join("\n")}
function grrAnalyze(rows,m,tol,opts={}){const R=rows.filter(r=>r[m]!=null),parts=[...new Set(R.map(r=>r.part))],ops=[...new Set(R.map(r=>r.op))];
  const cell={};R.forEach(r=>(cell[r.part+"§"+r.op]=cell[r.part+"§"+r.op]||[]).push(r[m]));
  const n=Math.min(...parts.flatMap(p=>ops.map(o=>(cell[p+"§"+o]||[]).length)));const a=parts.length,b=ops.length;
  if(a<2||n<2)return{err:"需要至少 2 個焊墊、每個焊墊（每位操作員）至少重複 2 次，且資料需平衡"};
  let truncated=0,truncCells=[];
  parts.forEach(p=>ops.forEach(o=>{const l=(cell[p+"§"+o]||[]).length;if(l>n){truncated+=l-n;truncCells.push({part:p,op:o,dropped:l-n})}}));
  const y=parts.map(p=>ops.map(o=>cell[p+"§"+o].slice(0,n))),gm=mean(y.flat(2));
  const pm=y.map(row=>mean(row.flat())),om=ops.map((_,j)=>mean(y.map(row=>row[j]).flat())),cm=y.map(row=>row.map(c=>mean(c)));
  const SSP=b*n*pm.reduce((s,v)=>s+(v-gm)**2,0),SSO=a*n*om.reduce((s,v)=>s+(v-gm)**2,0);
  let SSPO=0,SSE=0;y.forEach((row,i)=>row.forEach((c,j)=>{SSPO+=n*(cm[i][j]-pm[i]-om[j]+gm)**2;c.forEach(v=>SSE+=(v-cm[i][j])**2)}));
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
      model="合併交互作用模型（p > 0.25）";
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
  return{a,b,n,ev:s(vRep),av:s(vOp),inter:s(vInt),grr:s(vGRR),pv:s(vPart),tv:s(vTV),
    pctTV:100*s(vGRR/vTV),pctTol:tol>0?100*6*s(vGRR)/tol:NaN,ndc:Math.floor(1.41*s(vPart/vGRR)),
    pInt,pooled,model,truncated,truncCells};
}
/* 匯出 CSV：文字以 = + - @ 或定位／換行字元開頭時前面加 '，避免在 Excel 開啟時被當成公式執行；純數值（含 -1.5、+3%）維持數值 */
function toCSV(rows){return rows.map(r=>r.map(v=>{let s=v==null?"":String(v);if(typeof v==="string"&&/^[=+\-@\t\r]/.test(s)&&!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i.test(s))s="'"+s;return/[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}).join(",")).join("\n")}

function overallVerdict(st,F){
  if(!F)F=detectIssues(st);
  if(F&&F.meta&&F.meta.verdict){
    const v=F.meta.verdict,A=st&&st.A;
    if(A&&A.stable===null){const reason=`X̄ 管制穩定性無法判定：${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}`,reasons=(v.reasons||[]).slice();if(!reasons.includes(reason))reasons.push(reason);const level=v.level==="ok"?"warn":v.level,label={ok:"正常",warn:"警示",ng:"異常"}[level];return{verdict:label,level,label,worst:v.worstCap,worstCap:v.worstCap,reasons}}
    return{verdict:v.label,level:v.level,label:v.label,worst:v.worstCap,worstCap:v.worstCap,reasons:v.reasons};
  }
  const ngCards=F.filter(x=>x.lv==="ng"||x.level==="嚴重"),warnCards=F.filter(x=>x.lv==="warn"||x.level==="警示");
  let vLevel="ok",reasons=[];
  if(ngCards.length){vLevel="ng";reasons.push(`有 ${ngCards.length} 張嚴重問題卡`);}
  else if(warnCards.length){vLevel="warn";reasons.push(`有 ${warnCards.length} 張警示問題卡`);}
  const A=st&&st.A;if(A&&A.stable===null){vLevel=vLevel==="ok"?"warn":vLevel;reasons.push(`X̄ 管制穩定性無法判定：${A.xs&&A.xs.reason||"X̄ 圖界限不可用"}`)}
  const label={ok:"正常",warn:"警示",ng:"異常"}[vLevel]||"正常";
  return{verdict:label,level:vLevel,label,worst:null,worstCap:null,reasons};
}

/* 判定規格來源（報告、PDF、AI 資料與各匯出檔共用同一段文字） */
function specSrcText(){
  if(S.specSrc==="sample")return"示範規格（範例資料，非使用者定義）";
  const p=S.partSpec;if(S.specSrc==="part"&&p&&p.offline)return`離線規格 ${p.part}（未存檔，SHA-256 ${String(p.sha||"").slice(0,12)}）`;
  if(S.specSrc==="part"&&p)return`料號規格 ${p.part} v${p.ver}（SHA-256 ${String(p.sha||"").slice(0,12)}）${p.stencilRef&&p.stencilRef!==S.stencil?`；規格存檔時鋼板厚度 ${p.stencilRef} µm，本回合 ${S.stencil} µm`:""}${(rp=>rp&&rp!==p.part?`；⚠ 規格料號 ${p.part} 與本回合料號 ${rp} 不同`:"")(typeof runPart==="function"?runPart():"")}`;   // runPart 屬 UI 區段；核心單獨載入（Worker／測試）時不存在
  return"尚未套用料號規格";
}
const ISS_CSV_COLS=["no","level","category","title","rule_id","rule_name","metric","boards","subboard","group","group_basis","refdes","pads","observed","limit","z","p","facts","inference","confidence","action","corroborated_by","same_phenomenon","explained_pads","spec_source","case_id","case_title"];
function issuesCsv(F,groupBasis=currentGroupBasis()){
  const toS=v=>v==null?"":Array.isArray(v)?v.join("; "):String(v);
  return toCSV([
    ISS_CSV_COLS,
    ...F.map(x=>[
      x.no!=null?x.no:x.id,
      x.level||(LVL_MAP&&LVL_MAP[x.lv])||x.lv,
      x.category||x.cat,
      x.title,
      x.rule_id||"不適用",
      x.rule_name||"不適用",
      x.metric||"不適用",
      toS(x.boards)||"不適用",
      toS(x.subboard)||"不適用",
      toS(x.group)||"不適用",
      groupBasis,
      toS(x.refdes)||"不適用",
      toS(x.pads)||"不適用",
      toS(x.observed)||"不適用",
      toS(x.limit)||"不適用",
      x.z!=null?x.z:"不適用",
      x.p!=null?x.p:"不適用",
      toS(x.facts)||"不適用",
      x.inference||x.cause||"不適用",
      x.confidence||x.conf||"不適用",
      x.action||"不適用",
      toS(x.corroborated_by!=null?x.corroborated_by:x.corrob),
      toS(x.same_phenomenon),
      toS(x.explained_pads),
      specSrcText(),
      x.case_id!=null?x.case_id:"",
      x.case_title||""
    ])
  ]);
}

const CRC32_TABLE = new Uint32Array(256);
for(let i=0; i<256; i++){
  let c = i;
  for(let k=0; k<8; k++) c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
  CRC32_TABLE[i] = c >>> 0;
}
function crc32(bytes){
  let c = 0xFFFFFFFF;
  for(let i=0; i<bytes.length; i++) c = (c >>> 8) ^ CRC32_TABLE[(c ^ bytes[i]) & 0xFF];
  return ((c ^ 0xFFFFFFFF) >>> 0);
}
function createZipStored(files){
  const te = typeof TextEncoder !== "undefined" ? new TextEncoder() : { encode: s => new Uint8Array(Buffer.from(s, "utf8")) };
  const entries = files.map(f => {
    const data = typeof f.data === "string" ? te.encode(f.data) : f.data;
    const name = te.encode(f.name);
    const crc = crc32(data);
    return { name, data, crc, len: data.length };
  });
  let totalLocal = 0;
  for(const e of entries) totalLocal += 30 + e.name.length + e.len;
  let totalCD = 0;
  for(const e of entries) totalCD += 46 + e.name.length;
  const out = new Uint8Array(totalLocal + totalCD + 22);
  const dv = new DataView(out.buffer);
  let p = 0;
  const offsets = [];
  for(const e of entries){
    offsets.push(p);
    dv.setUint32(p, 0x04034b50, true); p += 4;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 0x0800, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, e.crc, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint16(p, e.name.length, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    out.set(e.name, p); p += e.name.length;
    out.set(e.data, p); p += e.len;
  }
  const cdStart = p;
  for(let i=0; i<entries.length; i++){
    const e = entries[i];
    dv.setUint32(p, 0x02014b50, true); p += 4;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 20, true); p += 2;
    dv.setUint16(p, 0x0800, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, e.crc, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint32(p, e.len, true); p += 4;
    dv.setUint16(p, e.name.length, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint32(p, 0, true); p += 4;
    dv.setUint32(p, offsets[i], true); p += 4;
    out.set(e.name, p); p += e.name.length;
  }
  const cdSize = p - cdStart;
  dv.setUint32(p, 0x06054b50, true); p += 4;
  dv.setUint16(p, 0, true); p += 2;
  dv.setUint16(p, 0, true); p += 2;
  dv.setUint16(p, entries.length, true); p += 2;
  dv.setUint16(p, entries.length, true); p += 2;
  dv.setUint32(p, cdSize, true); p += 4;
  dv.setUint32(p, cdStart, true); p += 4;
  dv.setUint16(p, 0, true); p += 2;
  return out;
}
function issuesXlsx(F,groupBasis=currentGroupBasis()){
  const toS=v=>v==null?"":Array.isArray(v)?v.join("; "):String(v);
  const rows = [
    ISS_CSV_COLS,
    ...F.map(x=>[
      x.no!=null?x.no:x.id,
      x.level||(LVL_MAP&&LVL_MAP[x.lv])||x.lv,
      x.category||x.cat,
      x.title,
      x.rule_id||"不適用",
      x.rule_name||"不適用",
      x.metric||"不適用",
      toS(x.boards)||"不適用",
      toS(x.subboard)||"不適用",
      toS(x.group)||"不適用",
      groupBasis,
      toS(x.refdes)||"不適用",
      toS(x.pads)||"不適用",
      toS(x.observed)||"不適用",
      toS(x.limit)||"不適用",
      x.z!=null?x.z:"不適用",
      x.p!=null?x.p:"不適用",
      toS(x.facts)||"不適用",
      x.inference||x.cause||"不適用",
      x.confidence||x.conf||"不適用",
      x.action||"不適用",
      toS(x.corroborated_by!=null?x.corroborated_by:x.corrob),
      toS(x.same_phenomenon),
      toS(x.explained_pads),
      specSrcText(),
      x.case_id!=null?x.case_id:"",
      x.case_title||""
    ])
  ];
  function colRef(idx){
    let s = "";
    idx++;
    while(idx > 0){
      const m = (idx - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      idx = Math.floor((idx - m) / 26);
    }
    return s;
  }
  const escXml = s => String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  let sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>`;
  for(let r=0; r<rows.length; r++){
    const rowNum = r + 1;
    sheetXml += `<row r="${rowNum}">`;
    const row = rows[r];
    for(let c=0; c<row.length; c++){
      const val = row[c];
      const cellRef = colRef(c) + rowNum;
      if(val == null || val === ""){
      } else if(r > 0 && typeof val === "string" && /^[+-]?\d+(?:\.\d+)?%$/.test(val.trim())){
        const num = parseFloat(val) / 100;
        sheetXml += `<c r="${cellRef}" s="1"><v>${num}</v></c>`;
      } else if(typeof val === "number" && isFinite(val)){
        sheetXml += `<c r="${cellRef}"><v>${val}</v></c>`;
      } else {
        sheetXml += `<c r="${cellRef}" t="inlineStr"><is><t>${escXml(val)}</t></is></c>`;
      }
    }
    sheetXml += `</row>`;
  }
  sheetXml += `</sheetData></worksheet>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="10" formatCode="0.00%"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Issues" sheetId="1" r:id="rId1"/></sheets></workbook>`;

  return createZipStored([
    { name: "[Content_Types].xml", data: contentTypesXml },
    { name: "_rels/.rels", data: relsXml },
    { name: "xl/_rels/workbook.xml.rels", data: wbRelsXml },
    { name: "xl/workbook.xml", data: wbXml },
    { name: "xl/styles.xml", data: stylesXml },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml }
  ]);
}

function fmKbEsc(s){return String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}
function fmKbHeadHtml(){
  if(typeof SPI_KB_RULES_LOAD_ERROR!=="undefined"&&SPI_KB_RULES_LOAD_ERROR)return `<p class="pill warn" style="margin:0 0 8px">SPI 製程對應知識庫規則無法載入：${fmKbEsc(SPI_KB_RULES_LOAD_ERROR)}</p>`;
  const ver=typeof SPI_KB_RULES_VERSION!=="undefined"?SPI_KB_RULES_VERSION:"";
  return `<p class="note" style="margin:0 0 8px">SPI 製程對應知識庫規則 <span class="mono">v${fmKbEsc(ver)}</span></p>`;
}
function fmKbDetailsHtml(ruleIds){
  if(!ruleIds||!ruleIds.length)return "";
  const body=ruleIds.map(rid=>{const rObj=SPI_PROCESS_KB_RULES.find(x=>x.id===rid);
    if(!rObj)return `<div><b class="mono">${fmKbEsc(rid)}</b></div>`;
    return `<div style="margin:4px 0"><b class="mono">${fmKbEsc(rid)}</b>（${fmKbEsc(rObj.type)}）：${fmKbEsc(rObj.desc)}<br><span style="color:var(--muted)">原因：${rObj.causes.map(fmKbEsc).join("；")}｜建議：${fmKbEsc(rObj.action)}</span></div>`}).join("");
  return `<div style="margin-top:6px;padding:6px 10px;background:var(--surface2);border-radius:4px;font-size:var(--fs-caption)"><b style="color:var(--ink)">SPI 製程對應知識庫規則：</b>${body}</div>`;
}

function issuesMd(F, st){
  if(!F)F=(st&&st.F)||S.F||[];
  if(!st)st=S;
  const ver=typeof document!=="undefined"?((document.querySelector("#appVer")||{}).textContent||""):(typeof APP!=="undefined"?APP.ver:"");
  const built=typeof document!=="undefined"?((document.querySelector("#appBuilt")||{}).textContent||""):(typeof APP!=="undefined"?APP.built:"");
  const src=st.source||"";
  const sten=st.stencil||"";
  const stepOn=st.step&&st.step.on;
  return `# SPI 問題偵測清單

- 版本：${ver} · 系統更新 ${built} · 產生時間：${fmtNowUtc8()}
- 資料來源：${src}；鋼板 ${sten} µm${stepOn?"（階梯）":""}
- 分析範圍：${typeof scopeLabel==="function"?scopeLabel(st):"全部元件"}

`+focusedProblemsMd(F,"##")+`## 統計發現清單

`+F.map(x=>`## #${x.no!=null?x.no:x.id}［${x.level||(typeof LVL_MAP!=="undefined"&&LVL_MAP[x.lv])||x.lv}］${x.title}

- 面向：${x.category||x.cat}｜規則：${x.rule_id}（${x.rule_name}）｜量測項目：${x.metric}
- 板號：${x.boards}｜子板：${x.subboard}｜元件群組：${x.group}｜元件位號：${x.refdes}｜焊墊：${x.pads}
- 觀測值：${x.observed}｜界限／規格：${x.limit}｜z：${x.z}｜p：${x.p}
- 事實：
${(x.facts||[]).map(t=>"  - "+t).join("\n")}
- 推論（信心 ${x.confidence||x.conf}）：${x.inference||x.cause}
- 建議動作：${x.action}
- 跨面向佐證：${(x.corroborated_by||x.corrob||[]).length?(x.corroborated_by||x.corrob).map(i=>"#"+i).join("、"):"無"}${(x.same_phenomenon||[]).length?`；同一現象：${x.same_phenomenon.map(i=>"#"+i).join("、")}`:""}${(x.explained_pads||[]).length?`；已解釋焊墊：${x.explained_pads.join("；")}`:""}
`).join("\n")+fmMd(F,st);
}
function fmMd(F, st){
  if(!F)F=(st&&st.F)||S.F||[];
  const Me=F.meta||(S.F&&S.F.meta);if(!Me||!Me.modes)return"";
  return `\n## 失效模式交叉比對

規則：至少兩個獨立面向支持、含必要面向且無矛盾，才判「可能」。單板異常共 ${Me.tests} 次檢定（門檻依板數校準），全無異常時預期約 ${f(Me.expFA,1)} 次誤報；此數字只涵蓋單板異常。

| 候選失效模式 | 判讀 | 支持面向 | 證據與製程知識庫規則 |
|---|---|---|---|
`+Me.modes.map(m=>`| ${m.name} | ${m.verdict} | ${(m.dims||[]).join("、")||"—"} | ${[m.need||"",...(m.sup||[]).map(e=>"✓ "+e.d+"："+e.txt),...(m.con||[]).map(e=>"✗ "+e.d+"："+e.txt),...(m.rules&&m.rules.length?[`規則來源：${m.rules.join("、")}`]:[])].filter(Boolean).join("<br>").replace(/\|/g,"／")} |`).join("\n")+"\n";
}
const HIGH_DENSITY_3D_THRESHOLD=2500;
function densityColor(d){
  const v=Math.max(0,Math.min(1,Number.isFinite(+d)?+d:0));
  const c0=[16,185,129],c1=[245,158,11],c2=[239,68,68];
  const t=v<=0.25?v/0.25:(v-0.25)/0.75,a=v<=0.25?c0:c1,b=v<=0.25?c1:c2;
  const h=x=>Math.round(x).toString(16).padStart(2,"0");
  return "#"+h(a[0]+(b[0]-a[0])*t)+h(a[1]+(b[1]-a[1])*t)+h(a[2]+(b[2]-a[2])*t);
}
function computeLocalOosDensity(rows,coordGetter,clsFn){
  const out=new Map();
  if(!Array.isArray(rows)||!rows.length)return out;
  const getC=typeof coordGetter==="function"?coordGetter:(r=>realXY(r)?r:null);
  const getCls=typeof clsFn==="function"?clsFn:clsOf(S);
  const byXY=new Map();
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<rows.length;i++){
    const r=rows[i],p=getC(r);
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
    if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;
    if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y;
    const key=p.x+"\0"+p.y;
    let node=byXY.get(key);
    if(!node)byXY.set(key,node={x:p.x,y:p.y,tot:0,bad:0,rows:[]});
    node.tot++;
    const codes=getCls(r);
    if(codes&&codes.length)node.bad++;
    node.rows.push(r);
  }
  const nodes=[...byXY.values()];
  if(!nodes.length)return out;
  let R=5;
  if(nodes.length>1){
    const area=Math.max(1,(maxX-minX)*(maxY-minY));
    const cs0=Math.max(0.5,Math.sqrt(area/nodes.length)*2);
    const grid0=new Map();
    for(const n of nodes){
      const k=Math.floor(n.x/cs0)+","+Math.floor(n.y/cs0);
      let b=grid0.get(k);if(!b)grid0.set(k,b=[]);b.push(n);
    }
    const nn=[],step=Math.max(1,Math.floor(nodes.length/200));
    for(let i=0;i<nodes.length;i+=step){
      const u=nodes[i],gx=Math.floor(u.x/cs0),gy=Math.floor(u.y/cs0);
      let best=Infinity;
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const b=grid0.get((gx+dx)+","+(gy+dy));
        if(!b)continue;
        for(const v of b){
          if(v===u)continue;
          const d2=(v.x-u.x)**2+(v.y-u.y)**2;
          if(d2>0&&d2<best)best=d2;
        }
      }
      if(!Number.isFinite(best)&&nodes.length<=400){
        for(const v of nodes){
          if(v===u)continue;
          const d2=(v.x-u.x)**2+(v.y-u.y)**2;
          if(d2>0&&d2<best)best=d2;
        }
      }
      if(Number.isFinite(best))nn.push(Math.sqrt(best));
    }
    if(nn.length){
      nn.sort((a,b)=>a-b);
      const medP=nn[Math.floor(nn.length/2)];
      R=Math.max(3,Math.min(12,3*medP));
    }else{
      const span=Math.hypot(maxX-minX,maxY-minY);
      R=span>0?Math.max(3,Math.min(12,0.1*span)):5;
    }
  }
  const grid=new Map();
  for(const n of nodes){
    const k=Math.floor(n.x/R)+","+Math.floor(n.y/R);
    let b=grid.get(k);if(!b)grid.set(k,b=[]);b.push(n);
  }
  const R2=R*R+1e-9;
  for(const u of nodes){
    const gx=Math.floor(u.x/R),gy=Math.floor(u.y/R);
    let tot=0,bad=0;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const b=grid.get((gx+dx)+","+(gy+dy));
      if(!b)continue;
      for(const v of b){
        if((v.x-u.x)**2+(v.y-u.y)**2<=R2){tot+=v.tot;bad+=v.bad;}
      }
    }
    const dens=tot>0?bad/tot:0;
    for(const r of u.rows)out.set(r,dens);
  }
  return out;
}

export { _extStrokeNorm, AIAG_CONSTANTS, ALL_GRP, AN_LRU, AN_PACKED, AN_STORE, CAL_B, CAL_CACHE, CAL_SEED, CRC32_TABLE, DEFECTS, DEF_SPECS, EVIDENCE_KINDS, FACT, FAMILY, FIELDS, FM_DIMS, FOCUS_DOMAINS, FP_F64, FP_U32, GEN_TABLE, GEN_TABLE_NB, GERBER, GROUP_BASIS_LABELS, HIGH_DENSITY_3D_THRESHOLD, ISS_CSV_COLS, LAYOUT_LAYER_NAME, LVL_MAP, MCD_CHI2, MCD_THR, MCD_THR_N, MEASURE_SIDE_COLS, METRICS, NELSON, NN_MIXED, NUMF, OKCODES, PART_SPEC_LABEL, PART_SPEC_MAX_GROUPS, PART_SPEC_METRICS, PART_SPEC_SCHEMA, PENDING_VERIFY_LABEL, PLACE_COLS, Phi, REL_CHART_TYPES, RESP, ROBZ_A, ROBZ_A1, ROBZ_N, ROBZ_Q, S, SCOPE_BOARD_CARDS, SCOPE_BOARD_NOTE, SCOPE_FN, SCOPE_PANELS, SCOPE_PARTS, SPI_KB_EXPECTED_FP, SPI_KB_RULES_LOAD_ERROR, SPI_KB_RULES_VERSION, SPI_PROCESS_KB_RULES, SQRT_PI, WIDE_KEY_COLS, XBAR_FA, XBAR_FA_AI, adSample, adSampleHash, adVerdict, advAnalyze, aggregateParetoByVendor, alignFit, anHas, anKey, anPutKey, anStore, anUnpack, anWork, analyze, analyzeBase, analyzePauseDecay, analyzeView, andersonDarling, anova1, aoiCorr, apVolNL, aperture, areaRatio, aspectRatio, autoMap, betaInc, betacf, boardOverlapAfterS0, buildDiagnosticModel, buildFocusedProblems, buildLayout, buildLayoutInfo, buildPartSpecsG, buildProblemCases, buildRows, buildSpatialPoints, buildStatsData, c4, calcAcfPacf, calcApertureOrientation, calcBoardProfileXY, calcCaCpQuadrant, calcCpkVal, calcDoeInteraction, calcGChart, calcLaneyUChart, calcMoranAndLISA, calcMultiVari, calcNonNormalCapability, calcOffsetEllipse, calcPrinterCorrection, calcRollingCpk, calcVarianceComponents, classify, clsOf, clsSig, compKeyOf, compKeyParse, compXY, compareRuns, computeLocalOosDensity, computePadCoverage, computeSidedPpmBlock, computeXbarR, crc32, createZipStored, crossEvidenceKind, crossValidate, csvTable, currentGroupBasis, densityColor, detectIssues, detrend, dfmTable, dfmTable0, diagEntity, diagLabel, diagNumber, diagRowClass, diagValue, diagnosticMatch, diagnosticSource, doeAnalyze, erf, erfc, evidenceKindBadge, f, failureModes, fastMcd2D, fileAperture, filterFalseNelsonR2, findCol, fitBoxCox, fitIsoPercentile, fitJohnson, fmKbDetailsHtml, fmKbEsc, fmKbHeadHtml, fmMd, fmtLimVal, fmtNowUtc8, fmtPpm, fmtSpecSpan, focusDomainOf, focusedProblemsMd, formatOverviewCpkKpi, formatSidedPpmBlock, formatUtc8Date, gateKpiPendingVerify, gauss, genRow, geomAssumed, groupBasisForRows, groupBasisLabel, groupBasisOfRow, grrAnalyze, guessOpts, hasAnySpec, hasLsl, hasSpatialXY, hasTwoSpec, hasUsl, hasValidSpatialXY, headerPlaceUnit, hotellingT2, hpctOf, hpctToH, ibeta, inScopeS, inv4, invBeta, invF, invPhi, isAllGrp, isNumLim, isTwoSidedSpec, isWide, isoScan, isoStat, issueCardBoardSet, issueCardMetrics, issueCaseCounts, issueCollapsedSummary, issueFactsEvidenceKind, issueInferenceEvidenceKind, issueMetricLabel, issuesCsv, issuesMd, issuesXlsx, layoutGeomPads, layoutPadSet, layoutPartsFromRows, layoutStatusText, lazy, lgamma, loadSpiKbRules, matInvAndCond, maxThkForAR, mcdThr, mean, med, metricUnit, minMax, msaCheck, mulberry, nelZero, nelson, nelson1Level, nelsonAfterS0, normGen, normH, normPadKey, normPadKeyForCoverage, normalizeScope, overallVerdict, overviewCpkSnapshotKey, padReps, padThk, paretoGroupKey, parseAOI, parseCSV, parseGRR, parseGeometryPadListCsv, partSpecBodyCheck, partSpecCanon, partSpecCheck, partSpecEncode, partSpecToState, partSpecWin, passFailMatrix, passFailMatrix0, pearson, placementSide, poissonLogSumExp, poissonSf, poly, quant, r3, realXY, relChartAxisKey, relChartCollinearityReject, relChartDuplicateReason, reportSpatialExclusionLines, rescaleHpct, resolutionOf, rng, robZBig, robZThr, robZp, robZpTxt, robZq, robust, rowsFingerprint, runGroupStats, safeId, sampleAOI, sampleData, sampleGRR, samplePhmeCSV, scatterDisplayDisclosure, scopeFilter, scopeIsNarrow, scopeLabel, scopePart, scopeParts, scopeSpecGroup, scopedDfmTable, sd, selMed, shapiroWilk, skewKurt, solve3, spatialChartUnavailableText, spatialXY, specClassify, specClean, specFor, specOfGroup, specReady, specSrcText, specTgtFallback, specWin, stabilityCaveat, stabilityText, stateToPartSpec, statsDataCsv, statsRows, stepHLim, stepHpct, strokeCalP, strokeOf, tP, threeWaySigma, toCSV, updatePadCoverageState, validateKbRulesPayload, welch, wideCols, wideRole, wilson, winsor, wipeCalP, wipeScan, wipeStat, wipeStatBuf, withScopeCsv, xbarSigTxt, zoneOf };
