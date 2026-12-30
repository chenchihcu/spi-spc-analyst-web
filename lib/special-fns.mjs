// 共用特殊函數（健檢：不完全 Beta 原本有 3 份、參數順序不同；lgamma 有 3 份，其中 2 份在同一檔）。
// 不匯入任何模組，src/core 與 lib 都可直接使用，不會造成循環匯入。

/** ln Γ(z)：Lanczos 近似（g=7，9 項係數），z<0.5 用反射公式 */
export function lgamma(z){const g=7,c=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];if(z<0.5)return Math.log(Math.PI/Math.sin(Math.PI*z))-lgamma(1-z);z-=1;let x=c[0];for(let i=1;i<g+2;i++)x+=c[i]/(z+i);const t=z+g+0.5;return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x)}

/** 正規化不完全 Beta 函數 I_x(a, b)：Lentz 連分式，x 較大時用對稱式 1 − I_{1−x}(b, a) */
export function betaInc(x,a,b){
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

/* B24：同一公式只留一份。以下四式原本在 src/core 與 lib 各自實作、邊界語意漂移
   （t 尾：tP 回 NaN、_extTwoTailTP 回 1；quant：空陣列 undefined vs null；
   Laney σz 三份、Cpk 兩份），一律收斂到這裡，舊入口改委派。 */

/** t 分布雙尾 p：P(|T| > t) = I_{df/(df+t²)}(df/2, 1/2)。非有限 t 或 df<=0 回 NaN（fail-closed，不以 1 掩蓋退化） */
export function tTwoTailP(t,df){
  if(!Number.isFinite(t)||!(df>0))return NaN;
  return Math.max(0,Math.min(1,betaInc(df/(df+t*t),df/2,0.5)));
}

/** 已排序陣列的線性內插分位數（type 7）。空陣列回 NaN */
export function quantSorted(sorted,p){
  if(!sorted||!sorted.length)return NaN;
  const i=(sorted.length-1)*p,lo=Math.floor(i),hi=Math.ceil(i);
  return sorted[lo]+(sorted[hi]-sorted[lo])*(i-lo);
}

/** Laney σz：標準化值移動全距平均 ÷ d2(2)=1.128，下限 1（只放寬不收窄，避免 σz<1 製造假 OOC）。
    少於 2 點或結果非有限/非正回 1 */
export function laneySigmaZ(zs){
  if(!zs||zs.length<2)return 1;
  let s=0;for(let i=1;i<zs.length;i++)s+=Math.abs(zs[i]-zs[i-1]);
  const v=(s/(zs.length-1))/1.128;
  return Number.isFinite(v)&&v>0?Math.max(1,v):1;
}

/** Cpk/Ppk 核心：min((USL−μ)/3σ, (μ−LSL)/3σ)；單邊規格只取有界側；σ 非正有限或無規格回 NaN。
    規格物件的合法性（雙邊需 USL>LSL 等）由呼叫端先驗證 */
export function cpkVal(mu,s,lsl,usl){
  if(!(s>0)||!Number.isFinite(s)||!Number.isFinite(mu))return NaN;
  const cu=usl!=null&&Number.isFinite(usl)?(usl-mu)/(3*s):Infinity;
  const cl=lsl!=null&&Number.isFinite(lsl)?(mu-lsl)/(3*s):Infinity;
  const v=Math.min(cu,cl);
  return Number.isFinite(v)?v:NaN;
}

/* 零變異判定：小數常數（100.1、0.1…）的平均與平方和會留下約 1e-16 倍的捨入誤差，用 ===0 判不出來，
   會把「完全相同」算成極大的 t／F／ndc。全距不到數值本身的 1e-10 倍就視為全部相同；
   量測值只有 6～7 位有效數字，真實變異不會落在這個範圍。 */
export const FLAT_REL=1e-10;
/** 全部值相同（只差浮點捨入）。有 NaN 回 false、空陣列回 true；scale 可指定比較用的數值大小，預設取最大絕對值 */
export function isFlat(vals,scale){
  let lo=Infinity,hi=-Infinity,m=0;
  for(let i=0;i<vals.length;i++){const v=vals[i];if(v!==v)return false;if(v<lo)lo=v;if(v>hi)hi=v;const a=Math.abs(v);if(a>m)m=a}
  return!(hi-lo>FLAT_REL*(scale===undefined?m:scale));
}

const T95=new Map();
/** t 分布雙尾 95% 臨界值（97.5% 分位數）：平均值信賴區間用，df 大時趨近 1.96。df<=0 或非有限回 NaN */
export function tCrit95(df){
  if(!(df>0)||!Number.isFinite(df))return NaN;
  let v=T95.get(df);if(v!==undefined)return v;
  let lo=0,hi=2;while(tTwoTailP(hi,df)>0.05)hi*=2;
  for(let i=0;i<80;i++){const mid=(lo+hi)/2;if(tTwoTailP(mid,df)>0.05)lo=mid;else hi=mid}
  v=(lo+hi)/2;if(T95.size>5000)T95.clear();T95.set(df,v);return v;
}
