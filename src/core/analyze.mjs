/* core/analyze.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { calcGChart, calcLaneyUChart } from "../../lib/spi-stats-ext.mjs";
import { spatialChartUnavailableText } from "../../lib/windows-parity.mjs";
import { laneySigmaZ } from "../../lib/special-fns.mjs";
import { msaCheck } from "./advanced.mjs";
import { analyzePauseDecay, calcMoranAndLISA, calcNonNormalCapability, calcPrinterCorrection, filterFalseNelsonR2 } from "./issues.mjs";
import { buildSpatialPoints, spatialXY } from "./spatial.mjs";
import { NELSON, Phi, andersonDarling, c4, computeXbarR, mean, nelson, padPosOf, pearson, quant, sd, shapiroWilk, skewKurt, threeWaySigma } from "./stats-base.mjs";
import { calcCpkVal, classify, compKeyParse, hasAnySpec, hasLsl, hasTwoSpec, hasUsl, isNumLim, scopeFilter, scopeSpecGroup } from "../domain/scope.mjs";
import { padThk, specOfGroup } from "../domain/state.mjs";
import { f, topList } from "./num-fmt.mjs";
/* ============ 分析 ============ */
/* 分析快取（大檔效能）：同一份資料（rows 陣列）與相同設定直接沿用上次結果，數值與重新計算逐位元相同。
   資料層＝逐列不良分類（只受規格／鋼板設定影響）；量測層＝所選量測項目與群組的統計（最近 8 組）；
   檢視層＝管制圖種類與焊墊，每次重組（很快）。非常態能力、停機衰減、印刷機補償、空間自相關在第一次讀取時才計算 */
const AN_STORE=new WeakMap(),AN_LRU=8;
function anStore(rows){let s=AN_STORE.get(rows);if(!s)AN_STORE.set(rows,s={clsSig:null,cls:null,lru:[],pause:new Map(),printer:undefined});return s}
/* 快取鍵編碼（N26）：JSON.stringify 把 NaN／Infinity 變 null、丟掉 undefined 欄位、-0 與 0 相同，
   不同設定會碰撞到同一份快取（例：stencil Infinity 與 null 的 padThk 不同）；逐值標記型別、鍵排序。 */
function cacheKeyOf(v){
  if(v===undefined)return"u";if(v===null)return"null";
  const t=typeof v;
  if(t==="number")return"n:"+(Number.isNaN(v)?"NaN":v===Infinity?"Inf":v===-Infinity?"-Inf":Object.is(v,-0)?"-0":String(v));
  if(t==="string")return"s:"+JSON.stringify(v);
  if(t==="boolean"||t==="bigint")return t[0]+":"+String(v);
  if(t!=="object")return t+":"+String(v);
  if(Array.isArray(v))return"["+v.map(cacheKeyOf).join(",")+"]";
  return"{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+cacheKeyOf(v[k])).join(",")+"}"}
function clsSig(st){return cacheKeyOf([st.specs,st.specSrc,st.specsG,st.stencil,st.htol,st.step,st.heightUnit])}
/* 逐列不良分類：同一份資料與規格只算一次（回傳的代碼陣列唯讀共用） */
function clsOf(st){const s=anStore(st.rows),sig=clsSig(st);if(s.clsSig!==sig){s.clsSig=sig;s.cls=new Map()}const M=s.cls;
  // N28：分類代碼陣列是快取共用物件，凍結防下游原地 push 污染後續判定（註解原稱唯讀，現強制）
  return r=>{let d=M.get(r);if(d===undefined){d=Object.freeze(classify(r,st.specs,st));M.set(r,d)}return d}}
/* N28：量測層快取 B 交給檢視層後 byBoard/xs/defRows/pareto/nelX 等與快取共用同一物件，
   下游原地修改會污染下次同鍵 analyze。首次組裝檢視（xv 算好）後深凍結 B；
   例外：rows/defSrc 只凍結陣列本身（元素是使用者原始列，仍須可寫 hpct 等）、sp 是使用者規格物件不凍結。
   Set/Map 凍結擋不住 add/delete，另封存變更方法。函式欄位（nonNormalOf 等）不凍結其閉包 memo。 */
function freezeCacheB(B){
  const seen=new WeakSet();
  const walk=v=>{
    if(!v||typeof v!=="object"||seen.has(v)||ArrayBuffer.isView(v))return;
    seen.add(v);
    if(v instanceof Set||v instanceof Map){
      for(const x of v.values())walk(x);
      for(const k of ["add","set","delete","clear"])if(typeof v[k]==="function")
        Object.defineProperty(v,k,{value:()=>{throw new TypeError("分析快取為唯讀，不得原地修改")}});
    }else{
      for(const k of Object.keys(v))walk(v[k]);
    }
    Object.freeze(v);
  };
  for(const k of Object.keys(B)){
    if(k==="sp")continue;
    if(k==="rows"||k==="defSrc"){if(Array.isArray(B[k]))Object.freeze(B[k]);continue}
    walk(B[k]);
  }
  Object.freeze(B);
}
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
function anKey(st){return cacheKeyOf([clsSig(st),st.metric,st.group,st.comp||null,st.cusumCenter,st.sqDir,st.xrSize,st.xrMode])}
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
/* 板序自相關用的各板平均：以板範圍內的全部板排序，沒有這個項目（或這個範圍）量測值的板留 NaN。
   A.boards 只含有值的板，直接拿來算會把缺板兩側當成相鄰板（畫面、PDF、AI 摘要共用）。
   選了某個子板的元件時只看該子板的板：別的子板本來就沒有這顆元件，不算缺板 */
function boardSeriesOf(st,A){const at=new Map(A.xs.pts.map(p=>[p.lab,p.v])),fig=st.comp?compKeyParse(st.comp).figure:"",seen=new Set(),out=[];
  for(const r of st.rows)if(fig===""||(r.figure??"")===fig)seen.add(r.board);
  for(const b of seen)out.push(at.has(b)?at.get(b):NaN);return out}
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
  const isZeroSd=N>1&&overallSd===0;   // 只有 1 筆時 sd() 回 0，但那是資料不足，不是變異為零（健檢 Low）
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
  const pads=[...new Set(rows.map(padPosOf(st.rows).of))];   // I-MR 的焊墊清單；所選焊墊的 I-MR 在檢視層計算
  // P' 圖（Laney）：每板焊墊數多、板與板之間本來就有額外變異時，二項式界限會過窄；以標準化值的移動全距估計放大倍數 σz
  const totD=byBoard.reduce((s,b)=>s+b.defects,0),totN=byBoard.reduce((s,b)=>s+b.n,0),pbar=totN?totD/totN:0;
  const pz=byBoard.map(b=>{const sg=Math.sqrt(pbar*(1-pbar)/b.n)||1e-9;return(b.p-pbar)/sg}),sigZ=pbar>0&&pbar<1?laneySigmaZ(pz):1; // B3/B24：Laney σz 單一來源，下限 1 只放寬不收窄
  const pc={cl:pbar,sigZ,pts:byBoard.map(b=>{const sg=(Math.sqrt(pbar*(1-pbar)/b.n)||1e-9)*(sigZ||1);return{lab:b.board,v:b.p,ucl:Math.min(1,pbar+3*sg),lcl:Math.max(0,pbar-3*sg),z:(b.p-pbar)/sg}})};
  // EWMA（λ=0.2, L=3）與 CUSUM（k=0.5σx̄, h=5σx̄），以每板平均為輸入
  // σ 取自板平均的移動全距（三向管制圖法），避免每板上百焊墊時界限過窄
  const lam=0.2;let zp=gMean;
  const ewma=byBoard.map((b,i)=>{const z=lam*b.mean+(1-lam)*zp;zp=z;const s=isZeroSd?NaN:sB*Math.sqrt(lam/(2-lam)*(1-(1-lam)**(2*(i+1))));return{lab:b.board,raw:b.mean,v:z,ucl:isZeroSd?NaN:gMean+3*s,lcl:isZeroSd?NaN:gMean-3*s,z:isZeroSd?0:(z-gMean)/s}});
  if(boards.length<5){ewma.rejected=true;ewma.reason=xs.reason;ewma.forEach(p=>{p.ucl=NaN;p.lcl=NaN;});}
  else if(boards.length<20)ewma.subgroupWarning="子群組少於 20，界限僅供參考";
  if(isZeroSd){ewma.rejected=true;ewma.reason="製程變異為零";ewma.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.z=0;});}
  else if(!(sB>0)||!isFinite(sB)){ewma.rejected=true;ewma.reason="EWMA σ 不可用（組內自由度不足），界限無法估計";ewma.forEach(p=>{p.ucl=NaN;p.lcl=NaN;p.z=NaN;});}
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
  else if((!(sB>0)||!isFinite(sB))&&!cusum.rejected){cusum.rejected=true;cusum.reason="CUSUM σ 不可用（組內自由度不足），界限無法估計";}
  // 判異規則：顯示用依所選管制圖與其適用規則（檢視層）；管制狀態一律以 X̄ 圖（8 條規則）判斷，不受所選圖影響
  const cuz=cusum.pts.map(p=>({lab:p.lab,z:isZeroSd?0:(p.cp>=p.cm?1:-1)*Math.max(p.cp,p.cm)/cusum.h*3}));
  const xr=computeXbarR(st,rows,m,isZeroSd);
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
          ppmExp:worst.ppmExp,ppmObs:worst.ppmObs,ppmExpAll:validG.reduce((s,x)=>s+x.ppmExp*x.n,0)/nV,ppmExpAllN:nV,ppmExpAllExcl:G.length-validG.length,excludedGroups:G.filter(x=>!isFinite(x.cpk)).map(x=>x.g),ppmObsAll:ppmObs,
          mixed:true,groups:G.sort((a,b)=>(isFinite(a.cpk)?a.cpk:1e9)-(isFinite(b.cpk)?b.cpk:1e9)),stable,ratio:worst.sw/worst.sl};
      }else if(validP.length){
        const worstP=validP.reduce((w,x)=>!w||x.ppk<w.ppk?x:w,null),nV=validP.reduce((s,x)=>s+x.n,0),gReasons=[...new Set(G.map(g=>g.reason).filter(Boolean))];
        cap={cp:NaN,cpk:NaN,pp:worstP.pp,ppk:worstP.ppk,ci:[NaN,NaN],n:worstP.n,nb:worstP.nb,mu:worstP.mu,sw:worstP.sw,sl:worstP.sl,lsl:worstP.lsl,usl:worstP.usl,perGroupSpec:!!st.specsG,worst:worstP.g,worstP:worstP.g,ppkMin:worstP.ppk,
          ppmExp:worstP.ppmExp,ppmObs:worstP.ppmObs,ppmExpAll:validP.reduce((s,x)=>s+x.ppmExp*x.n,0)/nV,ppmExpAllN:nV,ppmExpAllExcl:G.length-validP.length,excludedGroups:G.filter(x=>!isFinite(x.ppk)).map(x=>x.g),ppmObsAll:ppmObs,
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
  const sw=shapiroWilk(all);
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
    const { pts, sampled, sampledN, totalN } = buildSpatialPoints(null, m, coordFiltered);
    spatialAutocorr = calcMoranAndLISA(pts, 6);
    spatialAutocorr.coordLevel = coordLevel;
    // B9：抽樣揭露以建點階段的總數為準（Moran 只看到抽樣後 pts）
    spatialAutocorr.sampled = sampled || spatialAutocorr.sampled;
    spatialAutocorr.sampledN = spatialAutocorr.n ?? sampledN;
    spatialAutocorr.totalN = totalN;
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
  const pads=B.pads,pad=pads.includes(st.pad)?st.pad:pads[0],pos=padPosOf(st.rows).of;
  const padAt=new Map();for(const r of rows)if(pos(r)===pad&&!padAt.has(r.board))padAt.set(r.board,r);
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
  const chartRejected=st.chart==="g"?(!gc||gc.insufficient):st.chart==="u"?(!uc||uc.insufficient||boards.length<5):isZeroSd||(st.chart==="imr"?imr.rejected:st.chart==="xbarr"?xr.rejected:st.chart==="p"?boards.length<5:st.chart==="ewma"?boards.length<5||!!ewma.rejected:st.chart==="cusum"?boards.length<5||!!B.cusum.rejected:xs.rejected);
  const chartReason=chartRejected?(st.chart==="g"?(gc&&gc.reason||"不良次數不足"):st.chart==="u"?(uc&&uc.insufficient?uc.reason:"子群組（板數）不足（需 ≥5）"):isZeroSd?"製程變異為零":st.chart==="imr"?imr.reason:st.chart==="xbarr"?xr.reason:st.chart==="ewma"?(ewma.reason||"子群組（板數）不足（需 ≥5）"):st.chart==="cusum"?(B.cusum.reason||"子群組（板數）不足（需 ≥5）"):st.chart==="p"?"子群組（板數）不足（需 ≥5）":xs.reason):"";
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
  if(!Object.isFrozen(B))freezeCacheB(B);   // N28：xv 就位後凍結快取，防原地污染（見 freezeCacheB）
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
    // N8：CI 無法估計（有效板數不足）不得判 ok，也不得印 NaN
    const ciOk=isFinite(A.cap.ci[0])&&isFinite(A.cap.ci[1]);
    X.push({k:"製程能力",src:A.cap.mixed?"Cpk / Ppk（逐元件群組，取最差）":"Cpk / Ppk",st:c>=1.33?(ciOk?"ok":"warn"):c>=1?"warn":"ng",ev:`${A.cap.mixed?`最差群組 ${A.cap.worst}：`:""}Cpk ${A.cap.cpk.toFixed(2)}（${ciOk?`95% 信賴區間 ${A.cap.ci[0].toFixed(2)} – ${A.cap.ci[1].toFixed(2)}，以板數計`:"95% 信賴區間無法估計，板數不足"}）、Ppk ${A.cap.ppk.toFixed(2)}；預估 ${fmtPpm(A.cap.ppmExp)} PPM${A.cap.mixed&&isFinite(A.cap.ppmExpAll)?`；全部群組加權預估 ${fmtPpm(A.cap.ppmExpAll)} PPM`:""}${A.cap.excludedGroups&&A.cap.excludedGroups.length?`；排除未納入群組 ${topList(A.cap.excludedGroups,10)}（能力不可估）`:""}`});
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
  const crossNA=!A.N||!A.boards||A.boards.length<5||stabilityUnavailable;
  X.push({k:"板別交叉",src:"X̄ 圖 vs P′ 圖",st:crossNA?"na":uni.size===0?"ok":inter.length===uni.size?"ok":"warn",
    ev:crossNA?`X̄ 無法判定（${A.xs&&A.xs.reason||(!A.N?"無資料":"X̄ 圖界限不可用")}）；P′ 圖越界：${[...A.pOut].join("、")||"無"}`:uni.size===0?"兩圖皆無越界板":`X̄ 異常：${[...A.xOut].join("、")||"無"}；P′ 圖越界：${[...A.pOut].join("、")||"無"}；重疊 ${inter.length} 片`});
  const ng=X.filter(x=>x.st==="ng").length,wn=X.filter(x=>x.st==="warn").length;
  return{rows:X,level:ng?"ng":wn?"warn":"ok",ng,wn};
}
/* AD 檢定結論：p 為 NaN（樣本不足或零變異）時不可寫成「偏離常態」 */
const adVerdict=ad=>!ad||!isFinite(ad.p)?"樣本不足":ad.p>=.05?"未拒絕常態":"偏離常態";
const fmtPpm=v=>!isFinite(v)?"—":v>=1000?Math.round(v).toLocaleString("zh-Hant"):v>=1?v.toFixed(0):v.toFixed(2);
const stabilityText=A=>A&&A.stable===null?`無法判定${A.xs&&A.xs.reason?`：${A.xs.reason}`:""}`:A&&A.stable?"穩定":"未穩定";
const stabilityCaveat=A=>A&&A.stable===null?`製程穩定性${stabilityText(A)}，能力僅供參考 · `:A&&A.stable===false?"製程未穩定，僅供參考 · ":"";

function formatUtc8Date(date, fmt="YYYY/MM/DD HH:mm:ss"){
  /* N23：無效日期（NaN／Infinity／Invalid Date／null）fail-visible 回「—」，不輸出 NaN-NaN-NaN 冒充日期 */
  const t = typeof date === "number" ? date : (date instanceof Date ? date.getTime() : NaN);
  if(!Number.isFinite(t))return "—";
  const d = new Date(t + 8 * 3600 * 1000);
  const YYYY=String(d.getUTCFullYear()),MM=String(d.getUTCMonth()+1).padStart(2,"0"),DD=String(d.getUTCDate()).padStart(2,"0");
  const HH=String(d.getUTCHours()).padStart(2,"0"),mm=String(d.getUTCMinutes()).padStart(2,"0"),ss=String(d.getUTCSeconds()).padStart(2,"0");
  return fmt.replace("YYYY",YYYY).replace("MM",MM).replace("DD",DD).replace("HH",HH).replace("mm",mm).replace("ss",ss);
}
function fmtNowUtc8(d=new Date()){
  const s=formatUtc8Date(d, "YYYY-MM-DD HH:mm:ss");
  return s==="—"?"—":s + " UTC+8";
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
/* N13：目標空白保留 null，不合成 LSL/USL 中點冒充使用者規格（下游需要基準時各自以 specTgtFallback 明示替代值；Ca 的規格中心另以中點計算，不受影響） */
const specWin=x=>{const lsl=isNumLim(x.lsl)?x.lsl:null,usl=isNumLim(x.usl)?x.usl:null;return{lsl,usl,tgt:isNumLim(x.tgt)?x.tgt:null}};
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

export { AN_LRU, cacheKeyOf, AN_PACKED, AN_STORE, NN_MIXED, PART_SPEC_LABEL, PART_SPEC_MAX_GROUPS, PART_SPEC_METRICS, PART_SPEC_SCHEMA, adVerdict, anHas, anKey, anPutKey, anStore, anUnpack, anWork, analyze, analyzeBase, analyzeView, boardSeriesOf, buildPartSpecsG, clsOf, clsSig, crossValidate, f, fmtNowUtc8, fmtPpm, formatUtc8Date, hpctOf, hpctToH, lazy, nelZero, partSpecBodyCheck, partSpecCanon, partSpecCheck, partSpecEncode, partSpecToState, partSpecWin, specClean, specReady, specWin, stabilityCaveat, stabilityText, stateToPartSpec };
