/* core/advanced.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { strokeOf } from "./runs-compare.mjs";
import { realXY } from "./spatial.mjs";
import { mean, minMax, padPosOf, pearson, quant, sd } from "./stats-base.mjs";
import { betaInc, isFlat, tTwoTailP } from "../../lib/special-fns.mjs";
import { calcCpkVal, compKeyOf, hasAnySpec, scopeFilter, stepHLim, stepHpct } from "../domain/scope.mjs";
import { padThk, specOfGroup } from "../domain/state.mjs";
/* ============ 進階統計 ============ */
/** 正規化不完全 Beta I_x(a,b)（參數順序沿用舊呼叫端 ibeta(a,b,x)；實作共用 lib/special-fns.mjs） */
function ibeta(a,b,x){return betaInc(x,a,b)}
const tP=tTwoTailP;   // 雙尾 p（B24：單一來源 lib/special-fns.mjs）
function welch(a,b){if(a.length<2||b.length<2)return null;const ma=mean(a),mb=mean(b),sa=isFlat(a)?0:sd(a),sb=isFlat(b)?0:sd(b),same=isFlat([ma,mb]),va=sa**2/a.length,vb=sb**2/b.length;
  /* N24：附 Cohen's d 效應量（合併標準差），p 顯著不等於差異大；零變異均值不同 d=±Infinity，不冒充 0 */
  const sp=Math.sqrt(((a.length-1)*sa**2+(b.length-1)*sb**2)/(a.length+b.length-2)),d=sp>0?(ma-mb)/sp:(same?0:(ma>mb?Infinity:-Infinity));
  // B15：兩組皆零變異時 t/df 退化——均值不同是極端顯著 p=0、相同 p=1，揭露零變異，不回 NaN 掩蓋偏移
  if(va+vb===0)return{ma,mb,t:same?0:(ma>mb?Infinity:-Infinity),df:NaN,p:same?1:0,d,note:"組內零變異"};
  const t=(ma-mb)/Math.sqrt(va+vb),df=(va+vb)**2/(va*va/(a.length-1)+vb*vb/(b.length-1));return{ma,mb,t,df,p:tP(Math.abs(t),df),d}}
function specFor(r,m,st){if(m==="height"&&st.heightUnit==="unknown")return null;if(m==="height"&&st.step&&st.step.on){const t=padThk(r,st),h=stepHpct(st,r.group);return{lsl:stepHLim(t,h.lo),usl:stepHLim(t,h.hi),tgt:t}}return specOfGroup(st,r.group,m)}
/* 鋼板檔開孔（板面圖檔錫膏層，docs/spec-gerber-layout-rfc.md）：st.aperture.file 以 compKeyOf（子板＋位號）為鍵，值為 [L, W, 形狀碼, 面積 mm², 周長 mm]；
   只收同一零件全部開孔尺寸相同者，所以不需腳位順序 */
function fileAperture(r,st){const F=st.aperture&&st.aperture.file;if(!F||r.comp==null||r.comp==="")return null;const f=F[compKeyOf(r)];
  /* D14：形狀碼非圓非矩形時 3D 以矩形示意，shapeSimplified 供計數揭露（面積／周長仍用原形狀真值） */
  return f?{L:f[0],W:f[1],shape:f[2]==="c"?"round":"rect",shapeSimplified:f[2]!=null&&f[2]!=="c"&&f[2]!=="r",area:f[3],perim:f[4],src:"鋼板檔"}:null}
/* 鋼板開孔：優先序 CSV 逐焊墊開孔尺寸 > 鋼板檔 > 群組指定尺寸 > 焊墊尺寸 ×（1 − 線性縮減%） */
function aperture(r,st){if(r.apL!=null&&r.apW!=null)return{L:r.apL,W:r.apW,shape:r.shape==="round"&&r.apL===r.apW?"round":"rect",src:"CSV"};
  const fa=fileAperture(r,st);if(fa)return fa;
  const g=(st.aperture&&st.aperture.groups&&st.aperture.groups[r.group])||{},shape=g.shape&&g.shape!=="pad"?g.shape:r.shape;
  if(g.L>0&&(g.W>0||shape==="round"))return{L:g.L,W:shape==="round"?g.L:g.W,shape,src:"指定尺寸"};
  const k=1-(g.red||0)/100;return{L:r.w*k,W:(shape==="round"?r.w:r.d)*k,shape,src:g.red?"縮減 "+g.red+"%":"同焊墊"}}
/* B16：厚度/開孔非正有限值（0、負、NaN、Infinity）一律回 NaN（顯示「—」、不參與判定），不產出 Infinity/負的假幾何值 */
const posFin=v=>typeof v==="number"&&isFinite(v)&&v>0;
function geomOk(a,T){return posFin(T)&&posFin(a.L)&&posFin(a.W)&&(a.perim==null||(posFin(a.perim)&&posFin(a.area)))}
function areaRatio(r,st){const a=aperture(r,st),T=padThk(r,st)/1000;if(!geomOk(a,T))return NaN;return a.perim>0?a.area/(a.perim*T):a.shape==="round"?a.L/(4*T):(a.L*a.W)/(2*(a.L+a.W)*T)}
function aspectRatio(r,st){const a=aperture(r,st),T=padThk(r,st)/1000;if(!geomOk(a,T))return NaN;return Math.min(a.L,a.W)/T}
function maxThkForAR(r,st,ar=0.66){const a=aperture(r,st);if(!geomOk(a,1)||!posFin(ar))return NaN;return(a.perim>0?a.area/(a.perim*ar):a.shape==="round"?a.L/(4*ar):(a.L*a.W)/(2*(a.L+a.W)*ar))*1000}
/* 開孔幾何是否只是 0.7 mm 預設估算：估算值不可拿來判定面積比合格或不合格 */
function geomAssumed(r,st){
  if(!r.dimAssumed)return false;
  // CSV 開孔與群組指定尺寸是真實值；「同焊墊」「縮減 N%」仍建立在 0.7 mm 估算焊墊上
  const src=aperture(r,st).src;return src!=="CSV"&&src!=="指定尺寸"&&src!=="鋼板檔"}
function apVolNL(r,st){const a=aperture(r,st),T=padThk(r,st)/1000;if(!geomOk(a,T))return NaN;return(a.area>0?a.area:a.shape==="round"?Math.PI*a.L*a.L/4:a.L*a.W)*T*1000}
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
function msaCheck(rows,st){const hv=rows.filter(r=>r.height!=null&&r.area!=null&&r.volume!=null&&r.area>0&&r.height>0&&posFin(padThk(r,st)));if(hv.length<30)return null;
  const pred=hv.map(r=>r.area*r.height/padThk(r,st)),ratio0=hv.map((r,i)=>r.volume/pred[i]);
  // B16：比值中位數非正/非有限（體積異常）不得 derived 判定，標 invalid 揭露
  if(!ratio0.every(isFinite))return{n:hv.length,derived:false,invalid:true,med:NaN,spread:NaN,r:NaN,rW:NaN,note:"體積/面積/高度比值異常，無法判定量測一致性"};
  const ratio=Float64Array.from(ratio0).sort(),med=quant(ratio,.5);
  if(!(med>0))return{n:hv.length,derived:false,invalid:true,med,spread:NaN,r:NaN,rW:NaN,note:"體積/面積/高度比值中位數非正值，無法判定量測一致性"};
  const spread=(quant(ratio,.95)-quant(ratio,.05))/med;
  const derived=spread<.02; /* 比值幾乎固定（不論是否為 1：鋼板厚度輸入不同時比值會偏離 1）＝體積由面積×高度算出 */
  const gm=new Map();hv.forEach((r,i)=>{let g=gm.get(r.group);if(!g)gm.set(r.group,g={p:0,v:0,n:0});g.p+=pred[i];g.v+=r.volume;g.n++});
  const rp=hv.map((r,i)=>{const g=gm.get(r.group);return pred[i]-g.p/g.n}),rv=hv.map(r=>{const g=gm.get(r.group);return r.volume-g.v/g.n});
  return{n:hv.length,derived,med,spread,r:pearson(pred,hv.map(r=>r.volume)),rW:pearson(rp,rv)}}
function advAnalyze(st,A){const m=A.m,G=st.rows.filter(scopeFilter(st));
  // 焊墊 Cpk 排行
  const padPos=padPosOf(st.rows).of,bp={};for(const r of A.rows){const pad=padPos(r);(bp[pad]=bp[pad]||{pad,group:r.group,r,v:[]}).v.push(r[m])}
  const padCpk=Object.values(bp).filter(p=>p.v.length>=5).map(p=>{const sp=specFor(p.r,m,st);if(!sp||!hasAnySpec(sp))return null;const mu=mean(p.v),s=sd(p.v);return{pad:p.pad,group:p.group,n:p.v.length,mean:mu,sd:s,cpk:s?calcCpkVal(mu,s,sp):NaN}}).filter(p=>p&&isFinite(p.cpk)).sort((a,b)=>a.cpk-b.cpk);
  // 面積比 × 轉移效率
  const tp={};for(const r of G)if(r.volume!=null){const pad=padPos(r);(tp[pad]=tp[pad]||{pad,group:r.group,r,v:[]}).v.push(r.volume)}
  const arPads=Object.values(tp).map(p=>{const a=aperture(p.r,st);return{pad:p.pad,group:p.group,ar:areaRatio(p.r,st),asp:aspectRatio(p.r,st),tmax:maxThkForAR(p.r,st),vol:apVolNL(p.r,st),ap:a,te:mean(p.v),cv:sd(p.v)/mean(p.v)*100,thk:padThk(p.r,st),assumed:geomAssumed(p.r,st),apL:a.L,apW:a.W}});
  /* 開孔幾何只是 0.7 mm 估算的焊墊（geomAssumed）不計入面積比、寬厚比、最大厚度與開孔體積，與 detectIssues 同一規則；全群組皆為估算時為 NaN（顯示「—」） */
  const arGroups=[...new Set(arPads.map(p=>p.group))].map(g=>{const ps=arPads.filter(p=>p.group===g),gs=ps.filter(p=>!p.assumed),geo=gs.length>0,
    // B16：異常幾何（NaN）不進平均/最小值，另計 nInvalidGeo 揭露；全異常時 NaN 顯示「—」
    fin=k=>gs.map(p=>p[k]).filter(isFinite),gm=k=>{const v=fin(k);return v.length?mean(v):NaN},gmin=k=>{const v=fin(k);return v.length?Math.min(...v):NaN};
    return{g,n:ps.length,nGeo:gs.length,nInvalidGeo:gs.filter(p=>!isFinite(p.ar)).length,ar:gm("ar"),arMin:gmin("ar"),asp:gm("asp"),tmax:gmin("tmax"),vol:gm("vol"),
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
  // B16：零變異欄的相關係數是 NaN，標出欄名供畫面揭露「零變異無法計算」，不留空白格誤讀
  const zeroVar=ms.filter(k=>cr.length<3||!(sd(cr.map(r=>r[k]))>0));
  return{padCpk,arPads,arGroups,align,stroke,odd,even,strokeLabel:SK.label,strokeFromField:SK.fromField,strokeWhy:SK.insufficient?SK.why:null,wipe:{N,rows:wipe,r:wr,p:wp,slope:ws,ph,first},corr:{ms,m:corr,n:cr.length,zeroVar}};
}
export { advAnalyze, alignFit, apVolNL, aperture, areaRatio, aspectRatio, fileAperture, geomAssumed, ibeta, maxThkForAR, msaCheck, solve3, specFor, tP, welch, wipeScan };
