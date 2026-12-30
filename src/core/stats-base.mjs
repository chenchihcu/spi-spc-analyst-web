/* core/stats-base.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { computePadCoverage, validateKbRulesPayload } from "../../lib/windows-parity.mjs";
import { f } from "./num-fmt.mjs";
import { METRICS, S, metricUnit } from "../domain/state.mjs";
import { betaInc, lgamma, quantSorted } from "../../lib/special-fns.mjs";
/* ============ 統計核心 ============ */
function rng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(r){let u=0,v=0;while(!u)u=r();while(!v)v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)}
/* 全部是同一個值時直接回那個值：逐一累加再除會讓 98.7 變成 98.70000000000536，標準差因此不是 0，零變異的防護全部失效 */
const mean=a=>{const n=a.length,c=a[0];if(typeof c==="number"){let k=1;while(k<n&&a[k]===c)k++;if(k===n)return c}let s=0;for(let i=0;i<a.length;i++)s+=a[i];return s/a.length}; /* 迴圈累加（與 reduce 同為由左至右，結果相同）：大量資料時快數倍 */
/* 每個焊墊取第一筆量測當代表（設計值計算用）；不假設每個焊墊在第一片板都有量測 */
function padReps(R){const m=new Map();for(const r of R){const k=JSON.stringify([r.figure??"",r.pad??""]);if(!m.has(k))m.set(k,r)}return[...m.values()]} // D1：連板同名焊墊在不同子板是不同身分
/* 焊墊位置的身分：連板同名焊墊在不同子板是不同開孔，跨板統計要分開算。回傳的 of(列) 就是畫面顯示的名稱。
   每個子板都要有 PAD_POS_MIN 片以上才分開：焊墊位置的能力至少要 5 片，不足時分開會讓整組規則無聲消失，改沿用合併並以 merged 標明。
   以 st.rows 決定，選群組或單一元件不會改變；選了板範圍時看範圍內的片數。只有一個子板或沒有子板時就是焊墊名稱 */
const PAD_POS_MIN=5,PAD_POS=new WeakMap();
function padPosOf(rows){let v=PAD_POS.get(rows);if(v)return v;
  const by=new Map();for(const r of rows){const k=r.figure??"";let b=by.get(k);if(!b)by.set(k,b=new Set());b.add(r.board)}
  const multi=by.size>1,split=multi&&[...by.values()].every(b=>b.size>=PAD_POS_MIN);
  v={of:split?r=>r.figure==null||r.figure===""?r.pad:`${r.pad} · 子板 ${r.figure}`:r=>r.pad,split,merged:multi&&!split};
  PAD_POS.set(rows,v);return v}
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
const quant=quantSorted; /* B24：分位數單一來源 lib/special-fns.mjs */
function c4(n){return n<2?1:Math.sqrt(2/(n-1))*Math.exp(lgamma(n/2)-lgamma((n-1)/2))}
const SQRT_PI=Math.sqrt(Math.PI);
function erfc(x){if(x<0)return 2-erfc(-x);if(x===0)return 1;if(x<1.5){let term=x,sum=x,x2=x*x;for(let k=1;k<50;k++){term*=-x2/k;const add=term/(2*k+1);sum+=add;if(Math.abs(add)<1e-17*Math.abs(sum))break}return 1-(2/SQRT_PI)*sum}let f=x,C=f,D=0;for(let m=1;m<=60;m++){const a=m/2,b=x;D=b+a*D;if(D===0)D=1e-30;C=b+a/C;if(C===0)C=1e-30;D=1/D;const delta=C*D;f*=delta;if(Math.abs(delta-1)<1e-16)break}return(Math.exp(-x*x)/SQRT_PI)/f}
function erf(x){return 1-erfc(x)}
const Phi=z=>z<0?0.5*erfc(-z/Math.SQRT2):1-0.5*erfc(z/Math.SQRT2);
function invPhi(p){const a=[-39.69683028665376,220.9460984245205,-275.9285104469687,138.357751867269,-30.66479806614716,2.506628277459239],b=[-54.47609879822406,161.5858368580409,-155.6989798598866,66.80131188771972,-13.28068155288572],c=[-0.007784894002430293,-0.3223964580411365,-2.400758277161838,-2.549732539343734,4.374664141464968,2.938163982698783],d=[0.007784695709041462,0.3224671290700398,2.445134137142996,3.754408661907416],pl=0.02425;let q,r;if(p<pl){q=Math.sqrt(-2*Math.log(p));return(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)}if(p>1-pl){q=Math.sqrt(-2*Math.log(1-p));return-(((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5])/((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1)}q=p-0.5;r=q*q;return(((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*q/(((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1)}
function pearson(x,y){const n=x.length;if(n<3)return NaN;const mx=mean(x),my=mean(y);let sxy=0,sxx=0,syy=0;for(let i=0;i<n;i++){const dx=x[i]-mx,dy=y[i]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy}return sxy/Math.sqrt(sxx*syy)}
function adSampleHash(vals){let h=2166136261>>>0;const fin=[];for(const x of vals)if(Number.isFinite(x))fin.push(x);fin.sort((a,b)=>a-b);for(let i=0;i<fin.length;i++){const v=fin[i];h^=(Math.imul(Math.floor(v*1e6)>>>0,2654435761)>>>0);h=Math.imul(h,16777619)>>>0;h^=i>>>0}return (h^fin.length)>>>0}
function adSample(vals,max=4000){if(vals.length<=max)return vals;const fin=[];for(const x of vals)if(Number.isFinite(x))fin.push(x);if(fin.length<=max)return fin.length===vals.length?vals:fin;fin.sort((a,b)=>a-b);const n=fin.length,rng=(a=>()=>{a+=0x6D2B79F5;a=Math.imul(a^a>>>15,a|1);a^=a+Math.imul(a^a>>>7,a|61);return((a^a>>>14)>>>0)/4294967296})(adSampleHash(vals)||1);const idx=new Uint32Array(n);for(let i=0;i<n;i++)idx[i]=i;for(let i=0;i<max;i++){const j=i+Math.floor(rng()*(n-i)),t=idx[i];idx[i]=idx[j];idx[j]=t}const out=new Array(max);for(let i=0;i<max;i++)out[i]=fin[idx[i]];return out}
/* p 值近似式（D'Agostino & Stephens 1986，表 4.9）的二次項會讓 p 在 A²* 約 153 後反轉上升、約 306 後變成 1。
   轉折點之後一律用轉折點的 p（約 1e-190，畫面顯示 < 0.001）；轉折點之前的值不變 */
const AD_P_TURN=5.709/(2*0.0186);
function andersonDarling(vals){const n=vals.length;if(n<8)return{A:NaN,p:NaN};const s=Float64Array.from(vals);s.sort();const m=mean(s),d=sd(s);if(!d)return{A:NaN,p:NaN};const F=new Float64Array(n),invD=1/d;for(let i=0;i<n;i++)F[i]=Math.min(Math.max(Phi((s[i]-m)*invD),1e-12),1-1e-12);let S=0;for(let i=0;i<n;i++)S+=(2*i+1)*(Math.log(F[i])+Math.log(1-F[n-1-i]));const A=-n-S/n,As=A*(1+0.75/n+2.25/(n*n));let p;if(As>=0.6){const a=Math.min(As,AD_P_TURN);p=Math.exp(1.2937-5.709*a+0.0186*a*a)}else if(As>=0.34)p=Math.exp(0.9177-4.279*As-1.38*As*As);else if(As>=0.2)p=1-Math.exp(-8.318+42.796*As-59.938*As*As);else p=1-Math.exp(-13.436+101.14*As-223.73*As*As);return{A:As,p:Math.min(Math.max(p,0),1)}}
function skewKurt(a){const n=a.length;if(n<4)return{skew:NaN,kurt:NaN};const m=mean(a),d=sd(a);if(!d)return{skew:NaN,kurt:NaN};let s3=0,s4=0;for(const v of a){const z=(v-m)/d,z2=z*z;s3+=z2*z;s4+=z2*z2}/* 乘法而非 z**3/z**4：** 為實作近似，Windows/Linux pow 可差 1ulp 使 baseline 跨平台不一致；IEEE 乘法逐位元確定 */const G1=(n/((n-1)*(n-2)))*s3;const G2=((n*(n+1))/((n-1)*(n-2)*(n-3)))*s4-(3*(n-1)*(n-1))/((n-2)*(n-3));return{skew:G1,kurt:G2}}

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

function computeXbarR(st,rows,m,isZeroSd){
  const n=Math.round(st.xrSize||4);
  if(n<2||n>10)return{rejected:true,reason:`小子群組 X̄-R 僅支援 n=2~10（目前 n=${n}），n>10 請改用 X̄-S 管制圖`,n,k:0,pts:[],r:[],uclX:NaN,lclX:NaN,uclR:NaN,lclR:NaN,rbar:NaN,sigmaHat:NaN,cl:NaN};
  const mode=st.xrMode||"board",subgroups=[];
  if(mode==="pad"){
    const padMap=new Map(),pos=padPosOf(st.rows||rows).of;
    for(const r of rows){const p=pos(r);let a=padMap.get(p);if(!a)padMap.set(p,a=[]);a.push(r)}
    for(const[pad,rs]of padMap){
      for(let i=0;i+n<=rs.length;i+=n){
        const chunk=rs.slice(i,i+n),vs=chunk.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
        subgroups.push({lab:`${pad}-${Math.floor(i/n)+1}`,mean:subMean,r:rVal,n});
      }
    }
  }else{
    // 以「板 × 元件群組」為合理子群組（健檢 M7）：同一子群組只含同類元件，避免不同元件的差異被算進組內全距而放寬管制界限
    const bMap=new Map(),groups=new Set();
    for(const r of rows){const g=r.group==null?"":String(r.group),key=r.board+"\u0000"+g;groups.add(g);let a=bMap.get(key);if(!a)bMap.set(key,a={board:r.board,group:g,rs:[]});a.rs.push(r)}
    const multi=groups.size>1;
    for(const{board,group,rs}of bMap.values()){
      const base=multi?`${board}·${group}`:String(board);
      if(rs.length===n){
        const vs=rs.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
        subgroups.push({lab:base,mean:subMean,r:rVal,n});
      }else{
        for(let i=0;i+n<=rs.length;i+=n){
          const chunk=rs.slice(i,i+n),vs=chunk.map(r=>r[m]),subMean=mean(vs),rVal=Math.max(...vs)-Math.min(...vs);
          const lab=rs.length>n?`${base}-${Math.floor(i/n)+1}`:base;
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
/** 套用已取得的製程知識庫規則（驗證格式與指紋後才替換）；成功回 true。
 *  統計核心不做網路讀取（健檢 M12）：下載由基礎設施層 src/infra/kb-rules.mjs 負責。 */
function applySpiKbRules(payload){
  try{
    const v=validateKbRulesPayload(payload,SPI_KB_EXPECTED_FP);
    if(!v.ok)throw new Error(v.error);
    SPI_PROCESS_KB_RULES=v.rules;
    SPI_KB_RULES_VERSION=v.version;
    SPI_KB_RULES_LOAD_ERROR=null;
    return true;
  }catch(e){SPI_KB_RULES_LOAD_ERROR=e.message||String(e);return false}
}
/** 下載失敗時記下原因（沿用內建規則） */
function setSpiKbRulesLoadError(msg){SPI_KB_RULES_LOAD_ERROR=String(msg||"未知錯誤")}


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
function xbarSigTxt(A,d,st=S){const x=A&&A.xs||{},u=A&&METRICS[A.m]?" "+metricUnit(A.m,st):""; // N27：依傳入 st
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

export { AIAG_CONSTANTS, FP_F64, FP_U32, NELSON, Phi, SPI_KB_EXPECTED_FP, SPI_KB_RULES_LOAD_ERROR, SPI_KB_RULES_VERSION, SPI_PROCESS_KB_RULES, SQRT_PI, XBAR_FA, XBAR_FA_AI, adSample, adSampleHash, andersonDarling, betaInc, c4, computeXbarR, erf, erfc, gauss, hotellingT2, invBeta, invF, invPhi, lgamma, applySpiKbRules, setSpiKbRulesLoadError, matInvAndCond, mean, minMax, nelson, padPosOf, padReps, pearson, poly, quant, rng, rowsFingerprint, sd, shapiroWilk, skewKurt, threeWaySigma, updatePadCoverageState, xbarSigTxt };
