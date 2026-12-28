/* domain/scope.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { specFor } from "../core/advanced.mjs";
import { f, hpctOf, specReady } from "../core/analyze.mjs";
import { mean, padPosOf, quant, sd } from "../core/stats-base.mjs";
import { METRICS, S, isAllGrp, padThk } from "./state.mjs";
import { cpkVal } from "../../lib/special-fns.mjs";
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
/* 板序切片（setScope 依板序切列後記在 st.boardFrom／boardTo／boardsTotal）：只揭露，不改變
   scopeIsNarrow 的判定語意（問題歸屬與範圍判定仍只看群組／元件）。全部板或舊狀態沒有欄位時回 ""。 */
function scopeBoardLabel(st){const from=st&&st.boardFrom,to=st&&st.boardTo,total=st&&st.boardsTotal;
  if(!Number.isInteger(from)||!Number.isInteger(to)||!Number.isInteger(total)||total<1)return"";
  if(from<=1&&to>=total)return"";
  return`第 ${Math.max(1,from)}–${Math.min(total,to)} 片板（共 ${total} 片）`}
/* 純文字（供 textContent、報告、匯出與 AI 使用），不含 HTML */
function scopeLabel(st){const p=scopePart(st);
  const base=p?`元件 ${p.label}（${p.groups.length===1?"群組 "+p.groups[0]:"群組混合"}）`
    :isAllGrp(st.group)?"全部元件":`元件群組 ${st.group}`;
  const board=scopeBoardLabel(st);
  return board?`${base}，${board}`:base}
/* 匯出檔開頭的分析範圍（CSV 與 Excel 共用）：全部元件且全部板時回 ""，不加註 */
function scopeNote(st){return scopeIsNarrow(st)||scopeBoardLabel(st)?scopeLabel(st):""}
/* 報告「資料範圍揭露」的筆數（PDF 與 Markdown 共用）：總筆數用板序切片前的 rowsTotal，納入＝範圍內且該項目有量測值（A.rows） */
function scopeCounts(st,A,metricLabel){const total=st.rowsTotal??st.rows.length,inScope=st.rows.filter(scopeFilter(st)).length,used=A.rows.length,reasons=[];
  if(total-inScope)reasons.push(`不在分析範圍（板序／群組／元件） ${total-inScope} 筆`);
  if(inScope-used)reasons.push(`範圍內 ${inScope-used} 筆無「${metricLabel}」量測值`);
  return{total,used,excluded:total-used,reasons}}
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
const calcCpkVal=(mu,sw,sp)=>{if(!sp||!hasAnySpec(sp))return NaN;if(hasTwoSpec(sp)&&!(sp.usl>sp.lsl))return NaN;return cpkVal(mu,sw,hasLsl(sp)?sp.lsl:null,hasUsl(sp)?sp.usl:null)}; /* B24：Cpk 核心單一來源 */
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
  /* B2：面積雙邊判定與能力計算（雙邊 ppm/Cpk）一致；<LSL 報 LOWA、>USL 報 BRG，不放寬任一邊 */
  if(r.area!=null&&sp&&sp.area){if(hasLsl(sp.area)&&r.area<sp.area.lsl)d.push("LOWA");else if(hasUsl(sp.area)&&r.area>sp.area.usl)d.push("BRG")}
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
    const sp=specFor(r,m,st),valid=sp&&hasAnySpec(sp);
    if(!diagNumber(r[m])){clean[m]=null;if(valid)missing++}else if(valid)eligible++;
  }
  return{codes:eligible?classify(clean,st.specs,st):[],eligible:eligible>0,missing,noSpec:eligible===0&&missing===0};
}
function buildDiagnosticModel(st,selection={}){
  /* 盒子的 Ppk 只供排序：同一盒的群組規格相同才算；界限相同的規格共用同一個物件，可直接比對 */
  const specOf=new Map(),specBy=new Map(),boxSpec=r=>{const g=r.group;if(!specOf.has(g)){const q=specFor(r,selection.metric||st.metric,st)||null,k=q?`${q.lsl}|${q.usl}`:"";if(!specBy.has(k))specBy.set(k,q);specOf.set(g,specBy.get(k))}return specOf.get(g)};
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
    if(v!=null&&hasBox){const bk=diagEntity(r,boxBy);let b=boxes.get(bk);if(!b)boxes.set(bk,b={key:bk,label:diagLabel(r,boxBy),values:[],boards:new Set(),spec:boxSpec(r)});else if(b.spec&&b.spec!==boxSpec(r))b.spec=null;b.values.push(v);b.boards.add(r.board)}else missingBox++;
    if(!diagNumber(r[factor])||v==null||r.board==null||r.group==null||r.group===""){missingFactor++;continue}
    const pk=JSON.stringify([r.board,r.group,r[factor]]);let p=points.get(pk);if(!p)points.set(pk,p={board:r.board,group:r.group,x:r[factor],n:0,sum:0});p.n++;p.sum+=v;
  }
  for(const bm of cells.values())for(const c of bm.values())c.rate=c.n?c.bad/c.n:null;
  const box=[...boxes.values()].map(b=>{const a=b.values.sort((x,y)=>x-y),q1=quant(a,.25),med=quant(a,.5),q3=quant(a,.75),iqr=q3-q1,low=q1-1.5*iqr,high=q3+1.5*iqr,inside=a.filter(x=>x>=low&&x<=high);return{key:b.key,label:b.label,n:a.length,boards:b.boards.size,ppk:b.spec?calcCpkVal(mean(a),sd(a),b.spec):NaN,q1,med,q3,lo:inside[0],hi:inside.at(-1),out:a.filter(x=>x<low||x>high)}});
  const factors=[...points.values()].map(p=>({...p,y:p.sum/p.n}));
  return{rows,boards,entities:[...entities.values()],cells,box,factors,details,metric,by,boxBy,factor,missingMetric,missingFactor,missingStroke,missingBox,factorComparable:new Set(factors.map(p=>p.x)).size>1};
}
/* 僅解析結構化欄位；不從標題猜位號、板號或量測。模糊焊墊保留全回合。 */
function diagnosticSource(st,issue){
  const rows=(st.rows||[]).filter(scopeFilter(st)),bs=[...new Set(rows.map(r=>r.board))],boards=new Set(),parts=new Set(),groups=new Set(),pads=new Set(),pos=padPosOf(st.rows||[]).of;
  for(const e of issue?.ents||[]){if(e.startsWith("b:"))boards.add(e.slice(2));if(e.startsWith("g:"))groups.add(e.slice(2));if(e.startsWith("p:"))pads.add(e.slice(2));if(e.startsWith("drift:")){const at=bs.indexOf(e.slice(6));if(at>=0)bs.slice(at).forEach(b=>boards.add(b))}}
  if(issue?.go?.board!=null)boards.add(issue.go.board);
  if(issue?.go?.pad!=null)pads.add(String(issue.go.pad));
  if(issue?.go?.group&&!isAllGrp(issue.go.group))groups.add(issue.go.group);
  for(const p of pads){const matches=rows.filter(r=>String(pos(r))===p&&(!groups.size||groups.has(r.group))&&(!boards.size||boards.has(r.board))),keys=new Set(matches.map(compKeyOf).filter(Boolean));if(keys.size===1)for(const k of keys)parts.add(k)}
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

export { SCOPE_BOARD_CARDS, SCOPE_BOARD_NOTE, SCOPE_FN, SCOPE_PANELS, SCOPE_PARTS, buildDiagnosticModel, calcCpkVal, classify, compKeyOf, compKeyParse, diagEntity, diagLabel, diagNumber, diagRowClass, diagValue, diagnosticMatch, diagnosticSource, fmtLimVal, fmtSpecSpan, hasAnySpec, hasLsl, hasTwoSpec, hasUsl, inScopeS, isNumLim, normalizeScope, scopeBoardLabel, scopeCounts, scopeFilter, scopeIsNarrow, scopeLabel, scopeNote, scopePart, scopeParts, scopeSpecGroup, specClassify, specTgtFallback, stepHLim, stepHpct };
