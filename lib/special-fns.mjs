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
