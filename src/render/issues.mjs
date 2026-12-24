/* render/issues.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { FACT, METRICS, S, anKey, analyzeBase, analyzeView, buildDiagnosticModel, buildFocusedProblems, buildStatsData, clsSig, compKeyOf, crossEvidenceKind, diagNumber, diagnosticMatch, diagnosticSource, f, fmKbDetailsHtml, fmKbHeadHtml, isAllGrp, issueCollapsedSummary, issueFactsEvidenceKind, issueInferenceEvidenceKind, layoutStatusText, passFailMatrix, realXY, scopeIsNarrow, inScopeS, overallVerdict, scopeLabel, specReady } from "../core/core.mjs";
import { buildAnalysisResult } from "../app/analysis-result.mts";
import { renderAdv, renderBoardProfileXYUI, renderHotellingT2UI, renderOffsetBullseyeUI, renderOrientationUI, renderVarianceUI } from "./advanced.mjs";
import { renderCap } from "./capability.mjs";
import { renderCompare, renderDfm, renderLab } from "./compare-lab.mjs";
import { drawCtrl, renderAcfUI, renderControl } from "./control-charts.mjs";
import { chartName, renderOverview } from "./overview.mjs";
import { renderCross } from "./pareto-cross.mjs";
import { pmapBoardWire, pmapLayout, renderReport, updateDuoThumbDock } from "./problem-map.mjs";
import { focusPad3D, render3D } from "./view3d.mjs";
import { enhancePanel, setSub } from "../next/boot-share.mjs";
import { duoPanelId, setCompFromShortcut, setTab, syncScopeUI } from "../next/comp-scope.mjs";
import { curRun, esc, renderRuns, renderSpecTbl, runPart } from "../ui/data-import.mjs";
import { $, $$, css } from "../next/dom.mjs";
import { RENDER_HOLD, baseOpts, charts, holdRender, mk, perfSpan, recompute, renderAperture, renderZones, syncControls } from "../next/shell.mjs";
/* ---------- 問題偵測 ---------- */
const LVL={ng:"嚴重",warn:"警示",info:"資訊"},GOLAB={sim3d:"看該板 3D",control:"看管制圖",capability:"看製程能力",cross:"看交叉驗證",adv:"看製程跡象",deep:"看製程跡象",stats:"看製程跡象",data:"看規格",improve:"看比較與行動",compare:"看回合比較",dfm:"看設計改善",lab:"看實驗驗證",multi:"看多變量管制圖"};
/* 前往證據頁時記住來源問題，在目標頁顯示來源提示與返回鍵 */
function goto(g,from){if(!g)return;const GT={cross:"issues/cross",adv:"deep",stats:"deep",capability:"capability",multi:"control/multi",compare:"improve/compare",dfm:"improve/dfm",lab:"improve/lab"};if(g.tab&&GT[g.tab])g.tab=GT[g.tab];if(g.metric&&S.metrics.includes(g.metric))S.metric=g.metric;if(g.group!==undefined)S.group=g.group;if(g.chart)S.chart=g.chart;if(g.pad)S.pad=g.pad;if(g.board)S.board=g.board;
  S.ctx=from?{id:from.id,title:from.title,lv:from.lv}:null;
  holdRender(()=>{syncControls();recompute()});if(g.board&&$("#selBoard")){$("#selBoard").value=g.board}if(g.tab==="data")setSub(g.sub||"stencil-spec");if(S.duo&&S.duo.active){S.duo.rightTab=g.tab;if(g.pad)S.duo.pinnedPad=g.pad;updateDuoThumbDock();showPanels(S.tab);renderTab();window.dispatchEvent(new CustomEvent("spc:duo-pad-select",{detail:{pad:g.pad,board:g.board,group:g.group,metric:g.metric,tab:g.tab,issue:from}}))}else{setTab(g.tab);window.scrollTo({top:0,behavior:"smooth"})};if(g.tab==="sim3d"&&g.pad&&typeof focusPad3D==="function"){setTimeout(()=>focusPad3D(g.pad),120)}}
function showCtx(){const c=S.ctx,bar=$("#ctxBar");bar.hidden=!c||S.tab!=="issues"||S.issuesSub!=="cross";if(c)$("#ctxText").innerHTML=`正在查看問題 <b>#${c.id}</b> 的證據：${esc(c.title)}`}


function flashIssue(id){
  if (!S.F.some(x=>x.id===id) || !S.rows.length) return;
  pmapState();
  if (!issueList("all").some(x=>x.id===id) && !issueBoardList("all").some(x=>x.id===id)) pmapSelect({...S.pmapSelection,mode:"all",pad:null});
  const visFocused=buildFocusedProblems(issueList("all")).concat(buildFocusedProblems(issueBoardList("all"))).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const visIds=new Set(visFocused.flatMap(g=>g.ids));
  if (S.issLv!=="all" && !visIds.has(id)) { S.issLv="all"; renderIssues(); } /* 先畫一次讓分頁鍵同步，否則下方加大的 ISS_PG.n 會被 renderIssues 重設 */
  if (!$("#iss-"+id)) {
    const ordered=buildFocusedProblems(issueList("all")).flatMap(g=>g.members);
    let index=ordered.findIndex(x=>x.id===id);
    if(index<0)index=buildFocusedProblems(issueBoardList("all")).flatMap(g=>g.members).findIndex(x=>x.id===id);
    if(index>=0)ISS_PG.n=Math.max(ISS_PG.n,(Math.floor(index/ISS_PAGE)+1)*ISS_PAGE);
    renderIssues();
  }
  const el=$("#iss-"+id);
  if (!el) return;
  const bScope=el.closest("#issBoardScope");
  if(bScope){bScope.open=true;ISS_OPEN.add("board")}
  const fold=el.closest("details.iss-ev-fold");
  if(fold){fold.open=true;if(fold.dataset.focus)ISS_OPEN.add("f:"+fold.dataset.focus)}
  el.open=true;
  ISS_OPEN.add(id);
  issToolsState();
  el.scrollIntoView({behavior:"smooth",block:"center"});
  el.classList.add("flash");
  setTimeout(()=>el.classList.remove("flash"),1600);
}
/* 問題涵蓋的板：直接指向的板，加上漂移起點之後的所有板 */
/* 結果依問題物件快取：板數多（數千片）時，問題地圖每格都會查詢，不可每次重掃全部資料 */
let IB_ROWS=null,IB_B=[],IB_C=new WeakMap();
function issueBoards(x){if(IB_ROWS!==S.rows){IB_ROWS=S.rows;IB_B=[...new Set(S.rows.map(r=>r.board))];IB_C=new WeakMap()}
  let out=IB_C.get(x);if(out)return out;const B=IB_B;out=new Set();x.ents.forEach(e=>{if(e.startsWith("b:"))out.add(e.slice(2));if(e.startsWith("drift:")){const i=B.indexOf(e.slice(6));if(i>=0)B.slice(i).forEach(b=>out.add(b))}});IB_C.set(x,out);return out}
/* 分析範圍下的問題：own＝歸屬到範圍內元件的發現；board＝全板層級（批次、跨板、無法歸屬到零件）的發現。
   其他元件的發現不列入。不重跑偵測，只依元件問題地圖的歸屬篩選既有結果。 */
let ISS_SCOPE={F:null,rows:null,k:null,v:null};
function partFindingIds(part){const ids=new Set(),add=m=>{if(m)for(const k of m.keys())ids.add(k)};
  for(const inst of part.boards.values()){add(inst.hits);add(inst.groupHits)}
  for(const pad of part.pads.values()){add(pad.cross);for(const m of pad.hits.values())add(m)}
  for(const m of part.groups.values())add(m);
  return ids}
function issueScope(){
  if(!S.rows||!S.rows.length||!S.F||S.F.pending||!scopeIsNarrow(S))return null;
  const k=JSON.stringify([S.group,S.comp||null]);
  if(ISS_SCOPE.F===S.F&&ISS_SCOPE.rows===S.rows&&ISS_SCOPE.k===k)return ISS_SCOPE.v;
  const index=pmapState(),own=new Set(),board=new Set(),all=isAllGrp(S.group);
  for(const part of index.parts.values()){
    if(S.comp?part.key!==S.comp:false)continue;
    if(!all&&![...part.boards.values()].some(inst=>inst.groups.has(S.group)))continue;
    for(const id of partFindingIds(part))own.add(id)}
  for(const id of index.globalBatch.keys())board.add(id);
  for(const b of index.boards.values())for(const id of b.batch.keys())board.add(id);
  for(const id of index.unresolved)board.add(id);
  for(const id of own)board.delete(id);
  const v={own,board,label:scopeLabel(S)};
  ISS_SCOPE={F:S.F,rows:S.rows,k,v};return v}
/* 與範圍相關的發現（範圍內元件＋全板層級），供總覽判定、報告、匯出與 AI 使用 */
/* 範圍判定：只用範圍內的問題卡與範圍內分析的 Cpk（目前量測項目）；不重跑偵測，也不沿用全板最差群組 */
function scopeVerdict(F){const A=S.A,cap=A&&A.cap,cpk=cap&&isFinite(cap.cpk)?cap.cpk:null,lab=scopeLabel(S),m=A&&METRICS[A.m]?METRICS[A.m].short:"";
  const ng=F.filter(x=>x.lv==="ng"),warn=F.filter(x=>x.lv==="warn"),reasons=[],list=a=>a.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")+(a.length>3?"…":"");let lv="ok";
  if(ng.length){lv="ng";reasons.push(`範圍內有 ${ng.length} 張嚴重問題卡（${list(ng)}）`)}
  if(cpk!=null&&cpk<1){lv="ng";reasons.push(`${lab} ${m} Cpk = ${f(cpk)} < 1.00`)}
  if(lv!=="ng"){
    if(warn.length){lv="warn";reasons.push(`範圍內有 ${warn.length} 張警示問題卡（${list(warn)}）`)}
    if(cpk!=null&&cpk>=1&&cpk<1.33){lv="warn";reasons.push(`${lab} ${m} Cpk = ${f(cpk)} ∈ [1.00, 1.33)`)}}
  if(!reasons.length)reasons.push(cpk!=null?`範圍內無嚴重或警示問題卡，且 ${m} Cpk = ${f(cpk)} ≥ 1.33`:"範圍內無嚴重或警示問題卡");
  return{level:lv,label:{ok:"正常",warn:"警示",ng:"異常"}[lv],worstCap:null,reasons}}
function scopedFindings(F=S.F){const sc=issueScope();if(!sc||!F)return F||[];
  if(sc.sfF===F&&sc.sfA===S.A)return sc.sf;
  const out=F.filter(x=>sc.own.has(x.id)||sc.board.has(x.id)),keep=new Set(out.map(x=>x.id)),M=F.meta||{};
  const cases=(M.cases||[]).filter(c=>c.card_ids.some(id=>keep.has(id))).map(c=>({...c,card_ids:c.card_ids.filter(id=>keep.has(id)),evidence_card_ids:(c.evidence_card_ids||[]).filter(id=>keep.has(id))}));
  out.meta={...M,cases,verdict:scopeVerdict(out)};
  sc.sfF=F;sc.sfA=S.A;sc.sf=out;return out}
/* 分析結果（各頁共用的主數字）：問題數、統計證據數、整體判定與不良 PPM 都從同一份結果取，
   總覽、問題頁、報告、列印與 AI 不再各自計數。範圍內發現沿用 scopedFindings（範圍內元件＋全板層級）。 */
let RESULT_CACHE={F:null,A:null,pv:null,v:null};
function currentAnalysisResult(){const F=scopedFindings(),A=S.A,pv=Boolean(S.pendingVerify);
  if(RESULT_CACHE.v&&RESULT_CACHE.F===F&&RESULT_CACHE.A===A&&RESULT_CACHE.pv===pv)return RESULT_CACHE.v;
  const ready=Boolean(S.rows&&S.rows.length&&F&&!F.pending);
  const v=buildAnalysisResult({findings:ready?F:[],verdict:ready&&A?overallVerdict(S,F):null,defectPads:A&&A.defRows?A.defRows.length:0,scopedPads:S.rows?S.rows.filter(r=>inScopeS(r)).length:0});
  RESULT_CACHE={F,A,pv,v};return v}
function issueBoardList(lv=S.issLv){const sc=issueScope();if(!sc)return[];return S.F.filter(x=>sc.board.has(x.id)&&(lv==="all"||x.lv===lv))}
function issueList(lv=S.issLv){
  if (!S.rows.length || S.F.pending) return [];
  if (ISS_PG.all) return scopedFindings();
  const index=pmapState(), ids=pmapEvidence(index,S.pmapSelection), sc=issueScope();
  return S.F.filter(x=>(ids===null || ids.has(x.id))&&(sc===null||sc.own.has(x.id))&&(lv==="all"||x.lv===lv)&&(!S.issEnt||(S.issEnt.startsWith("b:")?issueBoards(x).has(S.issEnt.slice(2)):x.ents.includes(S.issEnt))))}
/* 證據迷你圖（SVG）：序列＝每板一點，長條＝群組／焊墊／分箱；異常處以嚴重度顏色標示 */
function evSvg(ev,lv,opt){if(!ev||!ev.values||!ev.values.some(isFinite))return"";
  /* 只有繪圖標記放在拉伸的 SVG（viewBox 只含繪圖區）；線用 non-scaling-stroke、點用零長度圓頭線，任何寬度都不變形。
     軸文字放在 HTML，依數值在繪圖區的百分比定位，標籤中心正對所標示的點或長條 */
  const spark=Boolean(opt&&opt.spark),W=300,H=58,V=ev.values,n=V.length,rs=spark?.55:1;
  const fin=V.filter(isFinite).concat((ev.ref||[]).filter(isFinite));let lo=Math.min(...fin),hi=Math.max(...fin);if(ev.type==="bars"&&lo>0&&ev.unit!=="%"&&lo/hi>.5)lo=lo*.9;if(hi===lo){hi+=1;lo-=1}const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
  const y=v=>H-(v-lo)/(hi-lo)*H,col=`var(--${lv==="info"?"series2":lv})`,mut="var(--muted)",hiS=new Set(ev.hi||[]),nss="vector-effect:non-scaling-stroke";let g="";
  const pct=v=>(+v).toFixed(2)+"%";
  (ev.ref||[]).forEach(r=>{if(isFinite(r))g+=`<line x1="0" x2="${W}" y1="${y(r)}" y2="${y(r)}" style="stroke:var(--ng);stroke-dasharray:3 3;stroke-width:1;${nss}"/>`});
  let xs;
  if(ev.type==="series"){const x=i=>n>1?i/(n-1)*W:W/2;xs={first:0,last:W};
    if(ev.mark!=null)g+=`<rect x="${x(ev.mark)}" y="0" width="${W-x(ev.mark)}" height="${H}" style="fill:${col};opacity:.1"/>`;
    const pts=V.map((v,i)=>isFinite(v)?`${x(i).toFixed(1)},${y(v).toFixed(1)}`:null).filter(Boolean).join(" ");g+=`<polyline points="${pts}" style="fill:none;stroke:${mut};stroke-width:1.2;opacity:.7;${nss}"/>`;
    V.forEach((v,i)=>{if(isFinite(v)){const cx=x(i).toFixed(1),cy=y(v).toFixed(1);g+=`<line x1="${cx}" x2="${cx}" y1="${cy}" y2="${cy}" style="stroke:${hiS.has(i)?col:mut};stroke-width:${((hiS.has(i)?7.2:3.6)*rs).toFixed(1)};stroke-linecap:round;${nss}"><title>${esc(ev.labels[i])}：${f(v,1)} ${ev.unit||""}</title></line>`}});}
  else{const bw=W/n;xs={bw};V.forEach((v,i)=>{if(!isFinite(v))return;const y0=y(Math.max(lo,Math.min(0,hi))),yv=y(v),top=Math.min(y0,yv),h=Math.max(1,Math.abs(y0-yv));
    g+=`<rect x="${(i*bw+bw*.15).toFixed(1)}" y="${top.toFixed(1)}" width="${(bw*.7).toFixed(1)}" height="${h.toFixed(1)}" style="fill:${hiS.has(i)?col:mut};opacity:${hiS.has(i)?1:.45}"><title>${esc(ev.labels[i])}：${f(v,2)} ${ev.unit||""}</title></rect>`})}
  const svg=cls=>`<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"${spark?' aria-hidden="true"':` role="img" aria-label="${esc(ev.title)}"`}>${g}</svg>`;
  if(spark)return svg("iss-spark");
  /* y 標籤標示實際資料的最大／最小值，並對齊該值的位置（不標示加了留白的軸端） */
  const vf=V.filter(isFinite),dHi=Math.max(...vf),dLo=Math.min(...vf),yHi=f(dHi,1),yLo=f(dLo,1),yw=Math.max(yHi.length,yLo.length);
  /* 繪圖區 CSS 高度＝H px；兩值太近（參考線拉大刻度時）就以中點對稱推開到一行高，數值仍是實際值 */
  let tH=y(dHi),tL=y(dLo);const gap=15;if(tL-tH<gap){const m=Math.min(H-gap/2,Math.max(gap/2,(tH+tL)/2));tH=m-gap/2;tL=m+gap/2}
  const yax=`<div class="ev-yax" style="width:${yw}ch" aria-hidden="true"><span style="top:${tH.toFixed(1)}px">${esc(yHi)}</span>${dLo<dHi?`<span style="top:${tL.toFixed(1)}px">${esc(yLo)}</span>`:""}</div>`;
  const xl=(txt,st)=>`<span style="${st}">${esc(txt)}</span>`;let xax="";
  if(ev.type==="series")xax=xl(ev.labels[0],"left:0")+(n>1?xl(ev.labels[n-1],"right:0"):"");
  else if(n<=6)xax=ev.labels.map((t,i)=>xl(t,`left:${pct((i+.5)/n*100)};transform:translateX(-50%)`)).join("");
  else xax=xl(ev.labels[0],`left:${pct(.15/n*100)}`)+xl(ev.labels[n-1],`right:${pct(.15/n*100)}`);
  return`<div class="ev-cap">${esc(ev.title)}${ev.unit?`（${esc(ev.unit)}）`:""}</div><div class="ev-wrap">${yax}${svg("ev")}<div class="ev-xax" aria-hidden="true">${xax}</div></div>`}
/* 跨板彙總卡（孤立極端焊墊：sig.rows 每個子項有自己的等級）在地圖上只看命中這片板／這個群組的子項，
   否則一張嚴重的彙總卡會把它碰到的每一格都染成嚴重，看不出哪片板真正嚴重；篩選（issueBoards）不受影響 */
const PM_RANK={ng:0,warn:1,info:2};
function lvOn(x,ent){const R=x.sig&&x.sig.rows;if(!R||!R.length||!R[0].lv)return x.lv;
  const b=ent.startsWith("b:")?ent.slice(2):null,g=ent.startsWith("g:")?ent.slice(2):null;let w=null;
  for(const c of R)if((b!=null&&c.r&&c.r.board===b)||(g!=null&&c.g===g))if(w==null||PM_RANK[c.lv]<PM_RANK[w])w=c.lv;
  return w||x.lv}
const isAgg=x=>!!(x.sig&&x.sig.rows&&x.sig.rows.length&&x.sig.rows[0].lv);
let pmapCache = null;
function partMapKey(row) {
  return JSON.stringify([row.figure ?? "", row.comp ? "comp" : "pad", row.comp || row.pad]);
}
function partMapPut(map, key, create) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key);
}
function partMapRecord(map, card, lv = card.lv) {
  if (!map.has(card.id) || PM_RANK[lv] < PM_RANK[map.get(card.id)]) map.set(card.id, lv);
}
function partMapLevel(...maps) {
  let level = null;
  for (const map of maps) for (const lv of map?.values() || []) {
    if (Object.hasOwn(PM_RANK,lv) && (level === null || PM_RANK[lv] < PM_RANK[level])) level = lv;
  }
  return level;
}
function buildPartProblemIndex(rows, findings) {
  const boards = new Map(), parts = new Map(), byPad = new Map(), byGroup = new Map();
  const unresolved = new Set();
  for (const row of rows) {
    const board = partMapPut(boards, row.board, () => ({parts:new Map(), hits:new Map(), batch:new Map()}));
    if (!row.comp && !row.pad) continue;
    const key = partMapKey(row);
    const part = partMapPut(parts, key, () => ({
      key, comp:row.comp, figure:row.figure, fallback:row.pad, packages:new Set(),
      boards:new Map(), pads:new Map(), groups:new Map(), hits:new Set()
    }));
    const instance = partMapPut(board.parts, key, () => ({
      part, center:null, conflict:false, pads:new Map(), groups:new Set(), hits:new Map(), groupHits:new Map()
    }));
    part.boards.set(row.board, instance);
    if (row.pkg || row.placePkg) part.packages.add(row.pkg || row.placePkg);
    if (row.group) {
      instance.groups.add(row.group);
      partMapPut(byGroup, row.group, () => new Set()).add(part);
    }
    if (Number.isFinite(row.componentX) && Number.isFinite(row.componentY)) {
      const center = [row.componentX, row.componentY];
      if (instance.center && (instance.center[0] !== center[0] || instance.center[1] !== center[1])) {
        instance.conflict = true;
      }
      instance.center ||= center;
    }
    if (!row.pad) continue;
    const pad = partMapPut(part.pads, row.pad, () => ({
      name:row.pad, part, boards:new Map(), cross:new Map(), hits:new Map()
    }));
    const at = partMapPut(instance.pads, row.pad, () => new Set());
    at.add(row.group);
    pad.boards.set(row.board, at);
    partMapPut(byPad, row.pad, () => new Set()).add(pad);
  }
  const order = [...boards.keys()], boardOrder = new Map(order.map((b,i) => [b,i]));
  const globalBatch = new Map();
  const batchTypes = new Set(["fig","unit","board","drift","grad","stroke","wipe","align","msa",
    "nelson","morph","pause","spatial","closedloop"]);
  function direct(card, board, part, pad, lv) {
    const instance = part.boards.get(board);
    part.hits.add(board);
    partMapRecord(instance.hits, card, lv);
    partMapRecord(boards.get(board).hits, card, lv);
    partMapRecord(pad ? partMapPut(pad.hits, board, () => new Map()) : instance.groupHits, card, lv);
  }
  function attachPad(card, name, evidence, scope, lv) {
    const candidates = [...(byPad.get(name) || [])].filter(pad => {
      if (evidence.key && evidence.key !== pad.part.key) return false;
      return [...pad.boards].some(([b, groups]) =>
        (!scope || scope.has(b)) && (!evidence.group || groups.has(evidence.group)));
    });
    if (candidates.length !== 1) {
      if (candidates.length || !scope || [...scope].some(b => boards.has(b))) unresolved.add(card.id);
      return;
    }
    const pad = candidates[0];
    if (!scope) {
      partMapRecord(pad.cross, card, lv);
      return;
    }
    for (const b of scope) {
      const groups = pad.boards.get(b);
      if (groups && (!evidence.group || groups.has(evidence.group))) direct(card,b,pad.part,pad,lv);
    }
  }
  for (const card of findings) {
    const sig = card.sig || {}, entities = card.ents || [];
    const boardTags = entities.filter(e => e.startsWith("b:") || e.startsWith("drift:"));
    const scope = new Set(boardTags.filter(e => e.startsWith("b:")).map(e => e.slice(2)));
    if (sig.b != null && sig.t !== "drift") scope.add(sig.b);
    for (const b of [...(Array.isArray(sig.bs) ? sig.bs : []), ...(Array.isArray(sig.boards) ? sig.boards : [])]) scope.add(b);
    let driftStart = Infinity;
    for (const e of boardTags) if (e.startsWith("drift:")) {
      driftStart = Math.min(driftStart, boardOrder.get(e.slice(6)) ?? Infinity);
    }
    for (let i = driftStart; i < order.length; i++) scope.add(order[i]);
    const limited = boardTags.length > 0 || sig.b != null || Array.isArray(sig.bs) || Array.isArray(sig.boards);
    const namedPads = new Set([...entities.filter(e => e.startsWith("p:")).map(e => e.slice(2)),
      ...(Array.isArray(sig.pads) ? sig.pads : [])]);
    if (sig.t === "iso" || sig.rows?.some(item => item.r && item.lv)) {
      if (!sig.rows?.length) unresolved.add(card.id);
      for (const item of sig.rows || []) {
        const row = item.r;
        if (!row?.pad || row.board == null || !Object.hasOwn(PM_RANK,item.lv)) {
          unresolved.add(card.id);
          continue;
        }
        attachPad(card,row.pad,{key:partMapKey(row),group:row.group || item.g},new Set([row.board]),item.lv);
      }
    } else if (sig.t === "repeated" || sig.padObjs?.length) {
      if (!sig.padObjs?.length) unresolved.add(card.id);
      for (const item of sig.padObjs || []) {
        if (!item.pad || !item.boards?.length) {
          unresolved.add(card.id);
          continue;
        }
        // The representative row is not an identity for all boards. M-09 groups by raw pad.
        attachPad(card,item.pad,{},new Set(item.boards),card.lv);
      }
    } else if (namedPads.size) {
      for (const pad of namedPads) attachPad(card,pad,{group:sig.g},limited ? scope : null,card.lv);
    } else if (["local","sys","dfm","lowte"].includes(sig.t)) {
      if (!sig.g || (sig.t === "local" && sig.b == null)) {
        unresolved.add(card.id);
        continue;
      }
      for (const part of byGroup.get(sig.g) || []) {
        if (sig.t === "local") {
          if (part.boards.get(sig.b)?.groups.has(sig.g)) direct(card,sig.b,part,null,card.lv);
        } else {
          partMapRecord(partMapPut(part.groups,sig.g,() => new Map()),card);
        }
      }
    } else if (batchTypes.has(sig.t)) {
      if (!limited) partMapRecord(globalBatch,card);
      for (const b of scope) if (boards.has(b)) {
        const at = boards.get(b);
        partMapRecord(at.batch,card);
        partMapRecord(at.hits,card);
      }
    } else {
      unresolved.add(card.id);
    }
  }
  let bounds = null, worstBoard = order[0], best = [0,0,0,0], hasBoardHits = false;
  for (const [b, board] of boards) {
    const score = [0,0,0,0];
    for (const lv of board.hits.values()) if (Object.hasOwn(PM_RANK,lv)) score[PM_RANK[lv]]++;
    for (const instance of board.parts.values()) {
      if (instance.hits.size) score[3]++;
      if (!instance.center || instance.conflict) continue;
      const [x,y] = instance.center;
      bounds ||= [x,y,x,y];
      bounds = [Math.min(bounds[0],x),Math.min(bounds[1],y),Math.max(bounds[2],x),Math.max(bounds[3],y)];
    }
    hasBoardHits ||= board.hits.size > 0;
    const different = score.findIndex((v,i) => v !== best[i]);
    if (different >= 0 && score[different] > best[different]) {
      best = score;
      worstBoard = b;
    }
  }
  return {boards,order,parts,unresolved,globalBatch,bounds,worstBoard,hasBoardHits};
}
function pmapState() {
  if (pmapCache?.rows !== S.rows || pmapCache?.findings !== S.F) {
    const old = S.pmapSelection?.board;
    const index = buildPartProblemIndex(S.rows, S.F);
    pmapCache = {rows:S.rows,findings:S.F,index};
    S.pmapSelection = {board:index.boards.has(old) ? old : index.worstBoard, mode:"all"};
  }
  return pmapCache.index;
}
function pmapEvidence(index, selection) {
  const board = index.boards.get(selection.board);
  const instance = board?.parts.get(selection.part);
  if (selection.mode === "all") return null;
  if (selection.mode === "unresolved") return index.unresolved;
  if (selection.mode === "batch") return new Set([...index.globalBatch.keys(), ...board.batch.keys()]);
  if (selection.mode === "group" && instance) {
    return new Set([...instance.groupHits.keys(), ...[...instance.groups].flatMap(g => [...(instance.part.groups.get(g)?.keys() || [])])]);
  }
  if (selection.mode === "pad" && instance?.pads.has(selection.pad)) {
    const pad = instance.part.pads.get(selection.pad);
    return new Set([...pad.cross.keys(), ...(pad.hits.get(selection.board)?.keys() || [])]);
  }
  return new Set();
}
function pmapSelect(selection) {
  S.pmapSelection = selection;
  S.issLv = "all";
  S.issEnt = null;
  renderIssues();
}
function renderPmap() {
  const index = pmapState(), selection = S.pmapSelection;
  const board = index.boards.get(selection.board);
  if (!board) return;
  const root = $("#pmap");
  const active = document.activeElement;
  const oldFocus = root.contains(active) ? active.getAttribute("data-map-focus") : null;
  const oldScroll = root.querySelector(".part-map-plot");
  const scroll = [oldScroll?.scrollLeft || 0, oldScroll?.scrollTop || 0];
  const listOpen = root.querySelector(".part-map-all")?.open;
  const symbols = {ng:"✕",warn:"!",info:"ℹ"};
  const label = p => (p.comp || `${p.fallback}（無位號）`) + (p.figure ? ` · 子板 ${p.figure}` : "");
  const items = [...board.parts.values()].map((instance,i) => {
    const {part} = instance;
    const cross = [...instance.groups].map(g => part.groups.get(g));
    for (const name of instance.pads.keys()) cross.push(part.pads.get(name).cross);
    const level = partMapLevel(instance.hits,...cross);
    return {instance,part,i,level,crossOnly:!!level && !instance.hits.size,label:label(part)};
  });
  const sorted = [...items].sort((a,b) => (PM_RANK[a.level] ?? 3) - (PM_RANK[b.level] ?? 3) ||
    a.label.localeCompare(b.label,"zh-Hant",{numeric:true}) || a.i-b.i);
  const points = sorted.filter(({instance}) => instance.center && !instance.conflict);
  const plain = sorted.filter(({instance}) => !instance.center);
  const conflicts = sorted.filter(({instance}) => instance.conflict);
  const stateText = item => (LVL[item.level] || "無問題") + (item.crossOnly ? " · 跨板問題" : "");
  const list = (entries,source) => `<div class="part-map-list">${entries.map(item =>
    `<button type="button" data-part="${item.i}" data-map-focus="${source}-${item.i}" aria-pressed="${selection.part===item.part.key}"><b>${esc(item.label)}</b><span>${esc(stateText(item))}</span></button>`).join("")}</div>`;
  const section = (title,entries,source) => entries.length ? `<h4>${title}</h4>${list(entries,source)}` : "";
  let chart = "";
  const L = pmapLayout(), Lall = curRun()?.info?.layout;
  const drawn = [];
  if (L) {
    const unmatched = sorted.filter(item => !L.matched[item.part.key]);
    chart = `<div class="pmap-board"><div class="pmap-zoom" role="group" aria-label="縮放"><button type="button" data-zoom="in" aria-label="放大">＋</button><button type="button" data-zoom="out" aria-label="縮小">－</button><button type="button" data-zoom="fit">全板</button></div><canvas class="pmap-canvas" tabindex="0" data-map-focus="board" role="img" aria-label="板面焊墊圖：方向鍵移動、＋－縮放；以零件清單選取零件"></canvas></div>
      <p class="note" role="status">${esc(layoutStatusText(L))}</p>${section("對不上板面圖檔的零件",unmatched,"unmatched")}
      <details class="part-map-all"${listOpen?" open":""}><summary data-map-focus="all-parts">零件清單</summary>${list(sorted,"list")}</details>`;
  } else if (points.length) {
    const [minX,minY,maxX,maxY] = index.bounds;
    const w=640,h=360,dx=maxX-minX,dy=maxY-minY;
    const scale=Math.min(dx ? (w-120)/dx : Infinity,dy ? (h-60)/dy : Infinity);
    const placed = points.map(item => {
      const [x,y] = item.instance.center;
      return {...item,x:w/2+(dx ? (x-minX-dx/2)*scale : 0),y:h/2-(dy ? (y-minY-dy/2)*scale : 0)};
    });
    const priority = [...placed].sort((a,b) => Number(b.part.key===selection.part)-Number(a.part.key===selection.part));
    const occupied=[];
    const labels=priority.map(item => {
      const width=item.label.length*8+8, x=Math.max(4,Math.min(item.x+9,w-width-4)), y=item.y-7;
      if (width>w-8) return "";
      if (occupied.some(b => x<b.x+b.width && x+width>b.x && Math.abs(b.y-y)<15)) return "";
      occupied.push({x,y,width});
      return `<text x="${x}" y="${y}" aria-hidden="true">${esc(item.label)}</text>`;
    });
    for (const item of placed) drawn.push(item);
    chart = `<div class="part-map-plot" tabindex="0" data-map-focus="plot" aria-label="元件中心座標圖，可捲動"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="group" aria-label="元件中心座標圖">${[...placed].reverse().map(item =>
      `<g class="part-map-point ${item.level||"none"}${item.crossOnly?" cross":""}${item.part.key===selection.part?" selected":""}" data-point="${item.i}" ${item.level?`role="button" tabindex="0" data-map-focus="point-${item.i}" aria-pressed="${selection.part===item.part.key}" aria-label="${esc(`${item.label} · ${stateText(item)}`)}"`:""}><title>${esc(`${item.label} · ${stateText(item)}`)}</title><circle cx="${item.x}" cy="${item.y}" r="8"/><text class="symbol" x="${item.x}" y="${item.y}" dominant-baseline="central" text-anchor="middle" aria-hidden="true">${symbols[item.level]||""}</text></g>`).join("")}${labels.join("")}</svg></div><div class="part-map-candidates" hidden></div>
      ${section("沒有座標的零件",plain,"missing")}${section("座標待確認的零件",conflicts,"conflict")}
      <details class="part-map-all"${listOpen?" open":""}><summary data-map-focus="all-parts">零件清單</summary>${list(sorted,"list")}</details>`;
  } else {
    const message = index.bounds || conflicts.length ? "這片板沒有可用的元件中心座標，改以零件列出" : "這批沒有座標，改以零件列出";
    chart = `<p>${message}</p>${list(sorted.filter(item=>!item.instance.conflict),"list")}${section("座標待確認的零件",conflicts,"conflict")}`;
  }
  const selected = board.parts.get(selection.part);
  let detail = "";
  if (selected) {
    const part = selected.part;
    const pkg = part.packages.size > 1 ? "封裝不一致" : [...part.packages][0] || "未提供";
    const groupCount = pmapEvidence(index,{...selection,mode:"group"}).size;
    const hitGroups = [...selected.groups].filter(g => part.groups.has(g) || S.F.some(card => selected.groupHits.has(card.id) && card.sig?.g===g));
    let directPads = 0, namedPads = 0;
    const pads = [...selected.pads.keys()].map(name => {
      const pad = part.pads.get(name), at = pad.hits.get(selection.board);
      if (at?.size) directPads++;
      if (pad.hits.size || pad.cross.size) namedPads++;
      if (!at?.size && !pad.cross.size) {
        return pad.hits.size ? `<p>${esc(name)} · 逐片命中 ${pad.hits.size}／${pad.boards.size} 片</p>` : "";
      }
      const level = partMapLevel(at);
      return `<button type="button" data-pad="${esc(name)}" data-map-focus="pad-${esc(name)}" aria-pressed="${selection.mode==="pad" && selection.pad===name}">${esc(name)}${level?` · 本片${LVL[level]}`:""} · 逐片命中 ${pad.hits.size}／${pad.boards.size} 片${pad.cross.size?` · 跨板問題 ${pad.cross.size} 項`:""}</button>`;
    }).join("");
    detail = `<div class="part-map-detail"><h4>${esc(label(part))} · ${esc(pkg)}</h4>${part.comp!=null&&part.comp!==""?(S.comp===part.key?`<button type="button" class="scope-only" data-scope-comp="" data-map-focus="scope">取消元件範圍</button>`:`<button type="button" class="scope-only primary" data-scope-comp="${esc(part.key)}" data-map-focus="scope">只分析此元件</button>`):""}
      <p>${selected.pads.size} 個焊墊，本片 ${directPads} 個有直接命中</p>
      <p>有量測 ${part.boards.size} 片，其中 ${part.hits.size} 片有逐片問題證據</p>
      ${pads}${selected.pads.size>namedPads?`<p>其餘 ${selected.pads.size-namedPads} 個焊墊未被問題卡點名</p>`:""}
      ${groupCount?`<p>群組 ${esc(hitGroups.join("、"))}</p><button type="button" data-mode="group" data-map-focus="group">群組相關問題 ${groupCount} 項</button>`:""}</div>`;
  }
  const pos=index.order.indexOf(selection.board);
  const hitPartCount=items.filter(item=>item.level).length;
  if($("#pmapSub"))$("#pmapSub").textContent=`${selection.board}（第 ${pos+1}／${index.order.length} 片）· ${hitPartCount} 顆零件有相關問題`;
  const batchCount=pmapEvidence(index,{...selection,mode:"batch"}).size;
  const change=(target,disabled,caption)=>`<button type="button" data-map-move="${target}" data-map-focus="${target}" ${disabled?"disabled":""}>${caption}</button>`;
  root.innerHTML=`<div class="part-map-nav">${change("prev",pos===0,"上一片")}${change("next",pos===index.order.length-1,"下一片")}${change("worst",!index.hasBoardHits || selection.board===index.worstBoard,"最嚴重的一片")}</div>
    <p role="status">${esc(selection.board)} · 第 ${pos+1}／${index.order.length} 片${index.hasBoardHits&&selection.board===index.worstBoard?" · 最嚴重的一片":""} · ${hitPartCount} 顆零件有相關問題${S.boardInferred?" · 推定子群組":""}</p>
    ${Lall&&!L?`<p class="note" role="status">${esc(layoutStatusText(Lall))}</p>`:""}${chart}${detail}<div class="part-map-nav"><button type="button" data-mode="batch" data-map-focus="batch" ${batchCount?"":"disabled"}>整批問題 ${batchCount} 項</button>${index.unresolved.size?`<button type="button" data-mode="unresolved" data-map-focus="unresolved">位置待確認 ${index.unresolved.size} 項</button>`:""}<button type="button" id="pmapClear" data-mode="all" data-map-focus="all">顯示全部問題</button></div>`;
  const focus = key => [...root.querySelectorAll("[data-map-focus]")].find(el=>el.dataset.mapFocus===key);
  function pick(i) {
    pmapSelect({board:selection.board,part:items[i].part.key,mode:"overview"});
  }
  root.onclick = event => {
    const button=event.target.closest("button");
    if (button?.dataset.scopeComp != null) { setCompFromShortcut(button.dataset.scopeComp || null); return; }
    if (button?.dataset.part != null) pick(Number(button.dataset.part));
    if (button?.dataset.pad != null) pmapSelect({...selection,pad:button.dataset.pad,mode:"pad"});
    if (button?.dataset.mode) pmapSelect({...selection,pad:null,mode:button.dataset.mode});
    if (button?.dataset.mapMove) {
      const move=button.dataset.mapMove;
      pmapSelect({board:move==="worst"?index.worstBoard:index.order[pos+(move==="next"?1:-1)],mode:"all"});
    }
  };
  const svg=root.querySelector("svg"), plot=root.querySelector(".part-map-plot");
  const boardCv=root.querySelector(".pmap-canvas");
  if (boardCv && L) pmapBoardWire(boardCv,L,items,selection,pick);
  if (svg) {
    const candidates=root.querySelector(".part-map-candidates");
    svg.onclick=event=>{
      const rect=svg.getBoundingClientRect();
      const near=drawn.map(item=>({item,distance:Math.hypot(event.clientX-rect.left-item.x,event.clientY-rect.top-item.y)}))
        .filter(entry=>entry.distance<=22).sort((a,b)=>a.distance-b.distance).map(entry=>entry.item);
      if (near.length===1) pick(near[0].i);
      if (near.length>1) {
        candidates.hidden=false;
        candidates.innerHTML=list(near,"candidate");
        candidates.querySelector("button").focus();
      }
    };
    svg.onkeydown=event=>{
      const point=event.target.closest("[data-point]");
      if (point && ["Enter"," "].includes(event.key)) {
        event.preventDefault();
        pick(Number(point.dataset.point));
      }
    };
    candidates.onkeydown=event=>{
      if (event.key==="Escape") {
        candidates.hidden=true;
        plot.focus();
      }
    };
    [plot.scrollLeft,plot.scrollTop]=scroll;
  }
  if (oldFocus) {
    const target=focus(oldFocus);
    (target && !target.disabled ? target : focus("plot") || focus("all"))?.focus({preventScroll:true});
  }
}
const ISS_OPEN=new Set(),SCROLL={},ISS_PAGE=150,ISS_PG={F:null,k:"",n:ISS_PAGE,all:false};
function issToolsState(){const all=$$("#issList details.iss-ev-fold, #issList details.iss-card"),open=all.filter(d=>d.open).length;const e=$("#issExpand"),c=$("#issCollapse");if(e)e.disabled=all.length>0&&open===all.length;if(c)c.disabled=open===0}
function renderIssues(){const F0=S.F||[],sc=issueScope(),F=sc?F0.filter(x=>sc.own.has(x.id)):F0,focusedAll=buildFocusedProblems(F),c={ng:0,warn:0,info:0},total=focusedAll.length;focusedAll.forEach(g=>{if(g.lv in c)c[g.lv]++});
  const filterEl=$("#issFilter");
  if(!S.rows||!S.rows.length){
    $("#issHead").textContent="尚未匯入量測資料";
    $("#issSub").textContent="請從「記錄庫」匯入 SPI 量測檔，或開啟量測紀錄。";
    if($("#pmapSub"))$("#pmapSub").textContent="";
    $("#pmap").innerHTML='<p class="note" style="padding:16px 0">尚無焊墊分佈數據</p>';
    filterEl.innerHTML="";filterEl.hidden=true;if($("#pmapDetails"))$("#pmapDetails").hidden=true;
    $("#issList").innerHTML='<div class="note" style="text-align:center;padding:32px 16px"><p>匯入資料後，系統將自動依十個面向進行統計檢定並列出異常問題。</p><div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="primary" data-goto-import>前往匯入</button><button type="button" data-load-sample>載入範例資料</button></div></div>';
    return;
  }
  if($("#pmapDetails"))$("#pmapDetails").hidden=false;
  if(F.pending){$("#issHead").textContent=`正在偵測問題（${S.rows.length.toLocaleString()} 筆）…`;$("#issSub").textContent="資料量大，於背景計算中，完成後會自動顯示結果。";if($("#pmapSub"))$("#pmapSub").textContent="計算中…";filterEl.hidden=true;$("#pmap").innerHTML="";$("#issList").innerHTML='<p class="note">計算中…</p>';return}
  const res=currentAnalysisResult();
  $("#issHead").textContent=(sc?`${sc.label}：`:"")+res.headline;
  const hasMsa=F0.some(x=>x&&x.sig&&x.sig.t==="msa");
  const msaTxt=hasMsa?"量測系統變異偏大，以下判讀可信度降低。":"";
  const baseSub=sc?(sc.board.size?`主數字含全板層級的統計證據 ${sc.board.size} 項，列在清單下方。`:""):(res.problemCount?"":"十個面向皆在正常範圍。");
  $("#issSub").textContent=[msaTxt,baseSub].filter(Boolean).join(" ");
  fmLine();
  renderPmap();
  if(!focusedAll.length&&S.issLv!=="all")S.issLv="all";
  filterEl.hidden=!focusedAll.length||(S.pmapSelection?.mode==="overview"&&Boolean(S.pmapSelection?.part));
  filterEl.innerHTML=[["all","全部 "+total],["ng","嚴重 "+c.ng],["warn","警示 "+c.warn],["info","資訊 "+c.info]].map(([v,t])=>`<button class="chipbtn" data-lv="${v}" aria-pressed="${S.issLv===v}">${t}</button>`).join("")
    +`<span class="iss-tools"><button class="chipbtn" id="issExpand">全部展開</button><button class="chipbtn" id="issCollapse">全部收合</button></span>`;
  $("#issExpand").onclick=()=>{
    $$("#issList details.iss-ev-fold").forEach(d=>{d.open=true;if(d.dataset.focus)ISS_OPEN.add("f:"+d.dataset.focus)});
    $$("#issList details.iss-card").forEach(d=>{d.open=true;if(d.dataset.id)ISS_OPEN.add(+d.dataset.id)});
    issToolsState();
  };
  $("#issCollapse").onclick=()=>{ISS_OPEN.clear();$$("#issList details.iss-ev-fold, #issList details.iss-card").forEach(d=>d.open=false);issToolsState()};
  $$("#issFilter [data-lv]").forEach(button=>button.onclick=()=>{
    const value=button.dataset.lv;
    S.issLv=value;
    renderIssues();
    $$("#issFilter [data-lv]").find(next=>next.dataset.lv===value)?.focus({preventScroll:true});
  });
  const L=ISS_PG.all?F:issueList("all"),byId=Object.fromEntries(F0.map(x=>[x.id,x]));
  /* 卡片預設收合成一行：嚴重度、標題、關鍵數字、迷你趨勢圖；點一下展開事實、推論、佐證與前往按鈕 */
  const keyFact=x=>issueCollapsedSummary(x,METRICS);
  const spark=x=>evSvg(x.ev,x.lv,{spark:true});
  const isBoardInf = Boolean(S.boardInferred || (S.rows && S.rows.some(r=>r.boardInferred)));
  const isBoardCard = x => Boolean(isBoardInf && ((x.cat && (x.cat.includes("X̄") || x.cat.includes("板"))) || (x.boards && x.boards !== "全部" && x.boards !== "—")));
  const card=x=>`<details class="iss-card" id="iss-${x.id}" data-id="${x.id}"${ISS_OPEN.has(x.id)?" open":""}>
    <summary><span class="iss-sum-l"><span class="no">#${x.id}</span><span class="pill ${x.lv}">${LVL[x.lv]}</span></span>
      <span class="iss-sum-t"><b>${esc(x.title)}</b><span>${isBoardCard(x)?'<span class="pill warn" style="font-size:var(--fs-caption);padding:1px 4px;margin-right:4px">推定子群組，僅供參考</span>':""}${esc(x.cat)}｜${esc(keyFact(x))}${x.corrob.length?`｜佐證 ${x.corrob.length}`:""}</span></span>
      ${spark(x)}<span class="iss-chev" aria-hidden="true">▾</span></summary>
    <div class="iss-detail">
    <div class="iss-head"><span class="cat">${esc(x.cat)}</span><span class="pill na">${esc(x.rule_id||"")} · ${esc(x.rule_name||"")}</span>${isBoardCard(x)?'<span class="pill warn">推定子群組，僅供參考</span>':""}${x.corrob.length?`<span class="pill na">佐證 ${x.corrob.length}</span>`:""}${x.same_phenomenon&&x.same_phenomenon.length?`<span class="pill na">同一現象 ${x.same_phenomenon.length}</span>`:""}<span class="pill na">信心 ${esc(x.conf)}</span></div>
    <div class="note" style="margin:4px 0 6px;display:flex;flex-wrap:wrap;gap:6px 14px"><span><b>量測項目：</b>${esc(x.metric)}</span><span><b>板號：</b>${esc(x.boards)}</span><span><b>子板：</b>${esc(x.subboard)}</span><span><b>元件群組：</b>${esc(x.group)}</span><span><b>元件位號：</b>${esc(x.refdes)}</span><span><b>焊墊：</b>${esc(x.pads)}</span><span><b>觀測值：</b>${esc(x.observed)}</span><span><b>界限／規格：</b>${esc(x.limit)}</span><span><b>z／統計量：</b>${esc(x.z)}</span><span><b>p 值：</b>${esc(x.p)}</span><span><b>事實證據：</b>${esc(issueFactsEvidenceKind(x))}</span><span><b>推論證據：</b>${esc(issueInferenceEvidenceKind())}</span></div>
    <div class="iss-body"><div style="display:grid;gap:6px;min-width:0"><div><span class="lbl">事實</span><ul>${x.facts.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></div>
      <p class="inf"><span class="lbl">推論</span>${esc(x.cause)}${String(x.cause||"").includes("需現場驗證")?"":"（需現場驗證）"}</p>
      <p class="inf"><span class="lbl">建議動作</span>${esc(x.action)}</p>
      ${x.explained_pads&&x.explained_pads.length?`<p class="note" style="margin:0"><b>已解釋焊墊（D-30）：</b>${esc(x.explained_pads.join("；"))}</p>`:""}</div>
      <div style="min-width:0">${evSvg(x.ev,x.lv)}</div></div>
    <div class="iss-foot"><span class="note">${x.corrob.length?"相關發現（佐證）："+x.corrob.slice(0,5).map(i=>`<button class="linkbtn" data-jump="${i}">#${i} ${esc(byId[i].title.slice(0,22))}${byId[i].title.length>22?"…":""}</button>`).join("、"):"無跨證據族佐證"}${x.same_phenomenon&&x.same_phenomenon.length?(x.corrob.length?"　｜　":"")+"同一現象："+x.same_phenomenon.slice(0,5).map(i=>`<button class="linkbtn" data-jump="${i}">#${i} ${esc(byId[i].title.slice(0,18))}${byId[i].title.length>18?"…":""}</button>`).join("、"):""}</span>
      <button type="button" class="linkbtn" data-diag-issue="${x.id}">多視角診斷</button><button class="primary" data-go="${x.id}">${GOLAB[x.go&&x.go.tab]||"查看"} →</button></div></div></details>`;
  const renderFocus=(g,fk,showMembers)=>{
    const scParts=[];
    if(g.groups.length)scParts.push(`<span><b>影響群組：</b>${esc(g.groups.join("、"))}${g.moreGroups?` 另 ${g.moreGroups} 個`:""}</span>`);
    if(g.boards.length)scParts.push(`<span><b>影響板號：</b>${esc(g.boards.join("、"))}${g.moreBoards?` 另 ${g.moreBoards} 個`:""}</span>`);
    if(g.metrics.length)scParts.push(`<span><b>量測項目：</b>${esc(g.metrics.join("、"))}</span>`);
    return`<article class="iss-focus" data-domain="${esc(g.key)}">
      <div class="iss-focus-head"><span class="pill ${g.lv}">${LVL[g.lv]}</span><h3>${esc(g.title)}</h3><span class="iss-focus-sub">${esc(g.name)} · ${g.count} 項證據</span></div>
      ${scParts.length?`<p class="iss-focus-meta note" style="display:flex;flex-wrap:wrap;gap:4px 14px">${scParts.join("")}</p>`:""}
      ${g.highlights.length?`<p class="iss-focus-pts"><span class="lbl">重點現象</span>${esc(g.highlights.join("；"))}</p>`:""}
      ${g.actions.length?`<p class="iss-focus-act"><span class="lbl">建議動作</span>${esc(g.actions.join("；"))}</p>`:""}
      <details class="iss-ev-fold" data-focus="${esc(fk)}"${ISS_OPEN.has("f:"+fk)?" open":""}>
        <summary><span>檢視 ${g.count} 項統計證據${showMembers.length<g.count?`（顯示前 ${showMembers.length} 項）`:""}</span><span class="iss-chev" aria-hidden="true">▾</span></summary>
        <div class="iss-ev-list">${showMembers.map(card).join("")}</div>
      </details>
    </article>`;
  };
  /* 分批顯示：問題很多（上千項）時一次畫出全部卡片會讓頁面停住數十秒；先畫前 ISS_PAGE 項，其餘按「再顯示」或列印時才畫 */
  const pgK=[S.issLv,S.issEnt,S.group,S.comp||""].join("|");if(ISS_PG.F!==F0||ISS_PG.k!==pgK){ISS_PG.F=F0;ISS_PG.k=pgK;ISS_PG.n=ISS_PAGE}
  const lim=ISS_PG.all?Infinity:ISS_PG.n;
  const focusedL=buildFocusedProblems(L).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const totalCards=focusedL.reduce((s,g)=>s+g.count,0);
  let left=lim;
  const listHtml=focusedL.map(g=>{const show=g.members.slice(0,Math.max(0,left));left-=show.length;return renderFocus(g,g.key,show)}).join("");
  const emptyNote=(S.pmapSelection?.mode==="overview"&&S.pmapSelection?.part)
    ?'<p class="note">已在問題地圖展開該零件摘要；點選焊墊、群組問題或「顯示全部問題」查看問題卡片。</p>'
    :'<p class="note">此篩選條件下沒有問題。</p>';
  const BL=issueBoardList("all"),focusedBL=buildFocusedProblems(BL).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const totalBoardCards=focusedBL.reduce((s,g)=>s+g.count,0);
  let bLeft=lim;
  const boardHtml=focusedBL.length?`<details class="iss-board-scope" id="issBoardScope"${ISS_OPEN.has("board")?" open":""}><summary><b>全板問題</b> <span class="note">${focusedBL.length} 個焦點問題（${totalBoardCards} 項證據），全板分析，不隨元件範圍變動</span></summary>${focusedBL.map(g=>{const show=g.members.slice(0,Math.max(0,bLeft));bLeft-=show.length;return renderFocus(g,"b-"+g.key,show)}).join("")}</details>`:"";
  const more=Math.max(0,Math.max(totalCards,totalBoardCards)-lim);
  $("#issList").innerHTML=(listHtml||emptyNote)+boardHtml+(more?`<p class="iss-more"><button class="chipbtn" id="issMore">再顯示 ${Math.min(more,ISS_PAGE)} 項（尚有 ${more} 項未顯示）</button></p>`:"");
  if($("#issBoardScope"))$("#issBoardScope").addEventListener("toggle",e=>{if(e.target.open)ISS_OPEN.add("board");else ISS_OPEN.delete("board")});
  if($("#issMore"))$("#issMore").onclick=()=>{ISS_PG.n+=ISS_PAGE;renderIssues()};
  $$("#issList details.iss-ev-fold").forEach(d=>d.addEventListener("toggle",()=>{const fk=d.dataset.focus;if(d.open)ISS_OPEN.add("f:"+fk);else ISS_OPEN.delete("f:"+fk);issToolsState()}));
  $$("#issList details.iss-card").forEach(d=>d.addEventListener("toggle",()=>{const id=+d.dataset.id;if(d.open)ISS_OPEN.add(id);else ISS_OPEN.delete(id);issToolsState()}));
  issToolsState();
  $$("#issList [data-go]").forEach(b=>b.onclick=()=>{const x=byId[+b.dataset.go];goto(x.go,x)});
  $$("#issList [data-jump]").forEach(b=>b.onclick=()=>flashIssue(+b.dataset.jump));
}
function fmLine(){const Me=S.F&&S.F.meta,el=$("#fmLine");if(!el)return;if(!Me||!Me.modes){el.innerHTML="";return}
  const lk=Me.modes.filter(m=>m.verdict==="可能"),cf=Me.modes.filter(m=>m.verdict==="證據矛盾"||m.verdict==="待確認");
  el.innerHTML=`<b>失效模式交叉比對：</b>${lk.length?`<span class="pill ng">可能</span> ${lk.map(m=>esc(m.name.split("（")[0])).join("、")}`:"沒有任何模式同時獲兩個以上獨立面向支持"}${cf.length?`；待確認／矛盾 ${cf.length} 項`:""} <button class="linkbtn" id="fmGo">查看證據 →</button>`;
  $("#fmGo").onclick=()=>setTab("issues/cross")}
function renderFM(){const Me=S.F&&S.F.meta,box=$("#fmCard");if(!box)return;box.hidden=!(Me&&Me.modes&&Me.modes.length);if(box.hidden)return;
  const cls={"可能":"ng","證據矛盾":"warn","待確認":"warn","未見跡象":"ok","資料不足":"na"};
  const kbHead=typeof fmKbHeadHtml==="function"?fmKbHeadHtml():"";
  const ev=(e,ok)=>`<li>${ok?"✓":"✗"} （${esc(crossEvidenceKind({d:e.d,txt:e.txt,st:ok?"ok":"na"}))}） <b>${e.d}</b>：${esc(e.txt)}${e.ref&&e.ref.length?" "+e.ref.slice(0,4).map(i=>`<button class="linkbtn" data-fmjump="${i}">#${i}</button>`).join(" "):""}</li>`;
  const act=Me.modes.filter(m=>m.verdict==="可能"||m.verdict==="證據矛盾"||m.verdict==="待確認"),rest=Me.modes.filter(m=>!act.includes(m));
  $("#fmRest").innerHTML=rest.length?`未見跡象：${rest.filter(m=>m.verdict==="未見跡象").map(m=>esc(m.name.split("（")[0])).join("、")||"—"}${rest.some(m=>m.verdict==="資料不足")?`　｜　資料不足：${rest.filter(m=>m.verdict==="資料不足").map(m=>`${esc(m.name.split("（")[0])}（${esc(m.need)}）`).join("、")}`:""}`:"";
  $("#fmTbl").innerHTML=kbHead+(!act.length?'<p class="note">沒有任何失效模式出現證據</p>':act.map(m=>{
    const ruleBadges = m.rules&&m.rules.length ? ` <span class="mono note" style="font-size:var(--fs-caption)">[${m.rules.join("、")}]</span>` : "";
    const kbDetails = typeof fmKbDetailsHtml==="function"?fmKbDetailsHtml(m.rules):"";
    return `<details class="fm"><summary><span class="pill ${cls[m.verdict]}">${m.verdict}</span><b>${esc(m.name)}</b>${ruleBadges}<span class="note">${m.dims.length?"支持面向："+m.dims.join("、"):""}${m.con.length?"　矛盾 "+m.con.length+" 項":""}</span></summary>
      <div class="fm-body"><p class="note" style="margin:0 0 4px">可能原因：${esc(m.cause)}${m.key?`　｜　必要面向：${m.key}`:""}</p><ul>${m.sup.map(e=>ev(e,1)).join("")}${m.con.map(e=>ev(e,0)).join("")}</ul>${kbDetails}</div></details>`;
  }).join(""));
  $$("#fmTbl [data-fmjump]").forEach(b=>b.onclick=()=>{setTab("issues");setTimeout(()=>flashIssue(+b.dataset.fmjump),60)})}
// issuesMd and fmMd defined in Block 1

function renderStats(){
  if(!(S.rows&&S.rows.length)){
    if($("#statsSub"))$("#statsSub").textContent="";
    if($("#statsTbl"))$("#statsTbl").innerHTML='<tbody><tr><td style="text-align:center;padding:24px;color:var(--muted)">尚未載入量測資料</td></tr></tbody>';
    if($("#matrixSub"))$("#matrixSub").textContent="";
    if($("#matrixTbl"))$("#matrixTbl").innerHTML='<tbody><tr><td style="text-align:center;padding:24px;color:var(--muted)">尚未載入量測資料</td></tr></tbody>';
    return;
  }
  const data=buildStatsData(S);
  if($("#statsSub"))$("#statsSub").textContent=`共 ${data.length} 個異常點`;
  if($("#statsTbl")){
    if(!data.length){
      $("#statsTbl").innerHTML=`<tbody><tr><td colspan="10" style="text-align:center;padding:24px;color:var(--muted)">未檢出統計異常點（無 OOC、偏移、漂移或 |z|≥4 點）</td></tr></tbody>`;
    }else{
      $("#statsTbl").innerHTML=`<thead><tr><th>板號</th><th>位號</th><th>焊墊</th><th>元件群組</th><th>量測項目</th><th>實測值</th><th>中心值</th><th>標準差</th><th>Z-Score</th><th>觸發規則</th></tr></thead><tbody>`+
        data.slice(0,100).map(d=>`<tr><td>${esc(d.board)}</td><td>${esc(d.refdes)}</td><td class="mono">${esc(d.pad)}</td><td>${esc(d.group)}</td><td>${METRICS[d.metric]?METRICS[d.metric].short:d.metric}</td><td class="mono">${f(d.value,2)}</td><td class="mono">${f(d.mean,2)}</td><td class="mono">${f(d.sd,2)}</td><td class="mono">${f(d.z,2)}</td><td><span class="pill warn">${esc(d.rule)}</span></td></tr>`).join("")+
        (data.length>100?`<tr><td colspan="10" class="note" style="text-align:center">僅顯示前 100 筆，其餘請點擊上方匯出 .csv 檢視</td></tr>`:"")+
        `</tbody>`;
    }
  }
  const pfm=passFailMatrix(S);
  if($("#matrixSub"))$("#matrixSub").textContent=`全體不良率 ${(pfm.overallRate*100).toFixed(2)}%（${pfm.totalD} / ${pfm.totalN}）`;
  if($("#matrixTbl")){
    if(!pfm.boards.length){
      $("#matrixTbl").innerHTML=`<tbody><tr><td colspan="10" style="text-align:center;padding:24px;color:var(--muted)">無資料</td></tr></tbody>`;
    }else{
      const head=`<thead><tr><th>板號</th><th>總數</th><th>不良數</th><th>不良率</th>`+
        pfm.groups.map(g=>`<th>${esc(g)} (NG/總數)</th>`).join("")+`</tr></thead>`;
      const body=pfm.matrix.map(b=>{
        const cls=b.defects>0?"warn":"ok";
        return`<tr><td><b>${esc(b.board)}</b></td><td class="mono">${b.total}</td><td class="mono"><span class="pill ${cls}">${b.defects}</span></td><td class="mono">${(b.rate*100).toFixed(1)}%</td>`+
          pfm.groups.map(g=>{
            const cell=b.groups[g];
            return`<td class="mono">${cell.d>0?`<span class="pill warn">${cell.d}/${cell.n}</span>`:`${cell.d}/${cell.n}`}</td>`;
          }).join("")+`</tr>`;
      }).join("");
      const foot=`<tfoot><tr style="font-weight:700;background:var(--surface2)"><td>總計</td><td class="mono">${pfm.totalN}</td><td class="mono">${pfm.totalD}</td><td class="mono">${(pfm.overallRate*100).toFixed(1)}%</td>`+
        pfm.groups.map(g=>{
          const gt=pfm.groupTotals[g];
          return`<td class="mono">${gt.d}/${gt.n} (${(gt.rate*100).toFixed(1)}%)</td>`;
        }).join("")+`</tr></tfoot>`;
      $("#matrixTbl").innerHTML=head+`<tbody>`+body+`</tbody>`+foot;
    }
  }
}
const nextFrame=f=>window.requestAnimationFrame?requestAnimationFrame(f):setTimeout(f,16);
/* 分析鎖定：回合尚未套用使用者定義的料號規格（範例資料除外）時，只開放「資料與規格」與「我的分享」 */
const GATE_OPEN=["data","shares"];
/* 沒有任何資料時不鎖定：各頁顯示自己的空白狀態（「尚未載入分析資料」），而不是「尚未套用料號規格」 */
const gateOn=t=>!!(S.rows&&S.rows.length)&&!specReady(S)&&!GATE_OPEN.includes(t);
function showPanels(t){const lock=gateOn(t);if(lock){$$(".panel").forEach(p=>p.hidden=p.id!=="p-gate");renderGate();return lock}if(S.duo&&S.duo.active){if(t==="report"||S.duo.leftTab==="report"){$$(".panel").forEach(p=>{const isRep=(p.id==="p-report");p.hidden=!isRep;p.classList.toggle("duo-pane-full",isRep);p.classList.remove("duo-pane-left","duo-pane-right")});return false}const lt=duoPanelId(S.duo.leftTab||t),rt=duoPanelId(S.duo.rightTab||"sim3d"),leftId="p-"+lt,rightId=rt===lt?"p-sim3d":"p-"+rt;$$(".panel").forEach(p=>{const isL=(p.id===leftId),isR=(p.id===rightId);p.hidden=!isL&&!isR;p.classList.toggle("duo-pane-left",isL);p.classList.toggle("duo-pane-right",isR);p.classList.remove("duo-pane-full")});return false}$$(".panel").forEach(p=>{p.hidden=p.id!==("p-"+t);p.classList.remove("duo-pane-left","duo-pane-right","duo-pane-full")});return false}
function renderGate(){const part=runPart();$("#gateMsg").textContent=part
  ?`此回合（料號 ${part}）尚未套用你定義的料號規格。好壞判定、製程能力與所有分析都依你定義並存檔的規格計算；請先到「資料與規格 → 錫膏印刷規格設定」確認規格並按「儲存為新版本」。`
  :"此回合沒有產品料號，無法定義料號規格。請從資料庫重新開啟量測紀錄，或重新匯入並填寫產品料號。"}


function renderTab(){if(RENDER_HOLD)return;if(typeof syncScopeUI==="function")syncScopeUI();if(showPanels(S.tab))return;perfSpan("render:"+S.tab,renderTabInner);nextFrame(enhancePanel)}
function renderDeepPanel(){const sub=S.deepSub||"var";if(sub==="var"){renderVarianceUI();renderOrientationUI();renderAdv();}else if(sub==="spatial"){renderOffsetBullseyeUI();renderBoardProfileXYUI();renderAdv();}else{renderAdv();renderStats();}}
function renderImprovePanel(){if(S.improveSub==="compare")renderCompare();else if(S.improveSub==="dfm")renderDfm();else renderLab()}
const DIAG={rows:null,run:null,findings:null,source:null,board:null,entity:null,metric:null,page:0,boardPage:0,boxPage:0,factorPage:0,detailPage:0,matrixBy:"comp",boxBy:"group",factor:"pressure",back:null,cache:null,analysis:null};
function syncDiagnostic(){
  if(DIAG.rows!==S.rows||DIAG.run!==S.runId){Object.assign(DIAG,{rows:S.rows,run:S.runId,source:null,board:null,entity:null,metric:null,page:0,boardPage:0,boxPage:0,factorPage:0,detailPage:0,back:null,cache:null,analysis:null})}
  if(DIAG.findings!==S.F){DIAG.findings=S.F;DIAG.source=null;DIAG.back=null}
}
function diagnosticModel(){
  syncDiagnostic();const key=JSON.stringify([clsSig(S),S.group,S.comp,DIAG.metric||S.metric,DIAG.matrixBy,DIAG.boxBy,DIAG.factor]);
  if(!DIAG.cache||DIAG.cache.key!==key)DIAG.cache={key,model:buildDiagnosticModel(S,{...DIAG,metric:DIAG.metric||S.metric})};
  return DIAG.cache.model;
}
function diagnosticAnalysis(M){
  const requested=DIAG.source?.chart||S.chart;
  const pad=DIAG.source?.pad??S.pad,st={...S,metric:M.metric,chart:requested,pad};
  const key=JSON.stringify([anKey(st),requested,pad]);
  if(DIAG.analysis?.key===key)return DIAG.analysis;
  const base=analyzeBase(st);
  // Some X̄-R points represent subgroups rather than individual boards.
  const subgroupFallback=requested==="xbarr"&&(!base.xr.pts.length||base.xr.pts.some((p,i)=>p.lab!==base.boards[i])||base.xr.pts.length!==base.boards.length);
  const chart=subgroupFallback?"xbars":requested;
  const A=analyzeView({...st,chart},base);
  DIAG.analysis={key,A,chart,subgroupFallback};
  return DIAG.analysis;
}
function diagnosticPage(items,field,size,host,label){
  const count=Math.max(1,Math.ceil(items.length/size));DIAG[field]=Math.max(0,Math.min(DIAG[field],count-1));
  $(host).innerHTML=`<button type="button" data-diag-page="${field}" data-step="-1"${DIAG[field]===0?" disabled":""}>${label}上一頁</button><span role="status">${DIAG[field]+1} / ${count} 頁 · ${items.length} 筆</span><button type="button" data-diag-page="${field}" data-step="1"${DIAG[field]===count-1?" disabled":""}>${label}下一頁</button>`;
  return items.slice(DIAG[field]*size,(DIAG[field]+1)*size);
}
const diagTable=(heads,rows)=>`<thead><tr>${heads.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows.length?rows.join(""):`<tr><td colspan="${heads.length}">沒有可用資料</td></tr>`}</tbody>`;
function selectDiagnostic(board,entity=DIAG.entity){DIAG.board=board;DIAG.entity=entity;DIAG.detailPage=0;renderDiagnostic()}
function openDiagnostic(issue){
  syncDiagnostic();DIAG.source=diagnosticSource(S,issue);DIAG.metric=DIAG.source.metric;DIAG.board=null;DIAG.entity=null;DIAG.page=0;DIAG.boardPage=0;DIAG.detailPage=0;
  DIAG.back={id:issue.id,scroll:window.scrollY,open:new Set(ISS_OPEN),pg:{...ISS_PG},lv:S.issLv,ent:S.issEnt,pmap:S.pmapSelection?{...S.pmapSelection}:null};
  setTab("issues/diagnostic");$("#diagBack").focus();
}
function backDiagnostic(){
  syncDiagnostic();const b=DIAG.back;if(b){S.issLv=b.lv;S.issEnt=b.ent;S.pmapSelection=b.pmap;ISS_OPEN.clear();b.open.forEach(x=>ISS_OPEN.add(x));ISS_OPEN.add(b.id);Object.assign(ISS_PG,b.pg)}
  setTab("issues/list");if(!b)return;
  const el=$("#iss-"+b.id);if(el){const fold=el.closest("details.iss-ev-fold");if(fold){fold.open=true;if(fold.dataset.focus)ISS_OPEN.add("f:"+fold.dataset.focus)}el.open=true;issToolsState();const button=el.querySelector("[data-diag-issue]");if(button)button.focus({preventScroll:true});window.scrollTo(0,b.scroll)}
}
function renderDiagnostic(){
  const focused=document.activeElement,mark=focused?.closest("#diagnosticPanel")?{...focused.dataset}:null;
  renderDiagnosticContent();
  if(mark?.dboard!=null){const candidates=$$("#diagnosticPanel [data-dboard]");const match=candidates.find(b=>b.dataset.dboard===mark.dboard&&b.dataset.dentity===mark.dentity);if(match)match.focus({preventScroll:true})}
  else if(mark?.diagPage){const buttons=$$("#diagnosticPanel [data-diag-page]").filter(b=>b.dataset.diagPage===mark.diagPage);const match=buttons.find(b=>b.dataset.step===mark.step&&!b.disabled)||buttons.find(b=>!b.disabled);if(match)match.focus({preventScroll:true})}
}
function renderDiagnosticContent(){
  const M=diagnosticModel(),metric=METRICS[M.metric],picked=DIAG.board!=null||DIAG.entity!=null||!!DIAG.source;
  $("#diagContext").textContent=DIAG.source?`來源問題 #${DIAG.source.issue} · ${metric.label}`:`${scopeLabel(S)} · ${metric.label}`;
  $("#diagBack").textContent=DIAG.back?"返回來源問題":"返回問題清單";
  $("#diagMetric").innerHTML=(S.metrics||[]).map(m=>`<option value="${m}"${m===M.metric?" selected":""}>${METRICS[m].label}</option>`).join("");
  $("#diagStatus").textContent=!M.rows.length?"尚無範圍內量測資料":`${DIAG.board!=null?`選取板 ${DIAG.board} · `:""}${DIAG.source&&!DIAG.source.boards.length&&!DIAG.source.parts.length&&!DIAG.source.groups.length?"來源無明確歸屬，保留目前全回合範圍。":""}矩陣不良率採既有分類器；分母僅含至少一項可由規格判定的列，多代碼只計一筆。部分量測缺值仍列入可判定分母並另行揭露。`;
  const boardIndex=new Map(M.boards.map((b,i)=>[b,i])),entityIndex=new Map(M.entities.map((e,i)=>[e.key,i])),selectedCells=new Set();if(picked)for(const d of M.details)if(diagnosticMatch(d.row,DIAG))selectedCells.add(JSON.stringify([d.row.board,d.key]));
  const shown=diagnosticPage(M.entities,"page",25,"#diagEntityPages","實體"),boards=diagnosticPage(M.boards,"boardPage",40,"#diagBoardPages","板號");
  $("#diagMatrixSub").textContent=`${M.boards.length} 板 × ${M.entities.length} 實體 · 每頁最多 40 板 × 25 實體`;
  $("#diagMatrix").innerHTML=diagTable(["元件／子板／群組",...boards.map(b=>esc(b))],shown.map(e=>`<tr><th scope="row">${esc(e.label)}</th>`+boards.map(b=>{const c=M.cells.get(b)?.get(e.key),selected=selectedCells.has(JSON.stringify([b,e.key])),detail=c?`不良 ${c.bad}／可判定 ${c.n}；無法判定 ${c.missing+c.noSpec}（缺量測 ${c.missing}、無適用規格 ${c.noSpec}）；部分量測缺值 ${c.partial}`:"沒有量測列";return`<td><button type="button" data-dboard="${boardIndex.get(b)}" data-dentity="${entityIndex.get(e.key)}" aria-pressed="${selected}" title="${esc(detail)}" aria-label="${esc(b)} ${esc(e.label)} ${esc(detail)}" class="${c?.bad?"diag-bad":""}">${selected?"◆ ":""}${c?.rate!=null?`${c.bad?"⚠ ":""}${f(c.rate*100,1)}% · ${c.bad}/${c.n}`:"無法判定"}${c&&(c.missing+c.noSpec+c.partial)?`<small>缺量測 ${c.missing} · 無規格 ${c.noSpec} · 部分缺值 ${c.partial}</small>`:""}</button></td>`}).join("")+"</tr>"));
  const boxes=diagnosticPage(M.box,"boxPage",25,"#diagBoxPages","分層");
  $("#diagBoxSub").textContent=`${metric.label} · 排除 ${M.missingBox} 筆（量測缺值 ${M.missingMetric}${DIAG.boxBy==="stroke"?`、實際刮刀方向缺值 ${M.missingStroke}；不以奇偶板補值`:""}）· 鬚外點不代表不良`;
  $("#diagBox").innerHTML=diagTable(["分層","焊墊筆數","板數","下鬚","第一四分位","中位數","第三四分位","上鬚","鬚外點"],boxes.map(b=>`<tr><th>${esc(b.label)}</th><td>${b.n}</td><td>${b.boards}</td>${[b.lo,b.q1,b.med,b.q3,b.hi].map(v=>`<td>${f(v,2)}</td>`).join("")}<td><details><summary>${b.out.length} 點</summary>${b.out.map(v=>f(v,2)).join("、")||"無"}</details></td></tr>`));
  drawDiagnosticBoxes(boxes,metric);
  const factor=FACT[DIAG.factor],factors=diagnosticPage(M.factors,"factorPage",100,"#diagFactorPages","因素");
  $("#diagFactorSub").textContent=`每點為板 × 元件群組 × 實際因素值的量測平均 · 排除缺值 ${M.missingFactor} 筆 · ${M.factorComparable?"僅呈現關聯，不推定因果":"因素值不足兩種，無法比較"}`;
  $("#diagFactorTable").innerHTML=diagTable(["板號","群組",esc(factor.label),esc(metric.label),"焊墊筆數"],factors.map(p=>`<tr><td><button type="button" data-dboard="${boardIndex.get(p.board)}">${esc(p.board)}</button></td><td>${esc(p.group)}</td><td>${f(p.x,2)}</td><td>${f(p.y,2)}</td><td>${p.n}</td></tr>`));
  $("#diagFactorChart").parentElement.hidden=!M.factors.length;
  mk("diagFactorChart",{type:"scatter",data:{datasets:[{label:"板 × 群組 × 因素值",data:M.factors.map(p=>({x:p.x,y:p.y,p})),pointRadius:4,pointStyle:M.factors.map(p=>p.board===DIAG.board?"rectRot":"circle"),backgroundColor:M.factors.map(p=>p.board===DIAG.board?css("--accent"):css("--series2"))}]},options:baseOpts({onClick:(e,els,ch)=>{const p=ch.getElementsAtEventForMode(e,"nearest",{intersect:true},true)[0];if(p)selectDiagnostic(M.factors[p.index].board,null)},plugins:{tooltip:{callbacks:{label:i=>`${i.raw.p.board} · ${i.raw.p.group} · ${f(i.raw.y,2)} · n=${i.raw.p.n}`}}},scales:{x:{type:"linear",title:{display:true,text:`${factor.label} (${factor.unit})`}},y:{title:{display:true,text:`${metric.label} (${metric.unit})`}}}})});
  const details=M.details.filter(d=>diagnosticMatch(d.row,DIAG)),detailPage=diagnosticPage(details,"detailPage",100,"#diagDetailPages","明細");
  $("#diagDetails").innerHTML=diagTable(["板號","子板","元件","焊墊","量測","判定","座標來源","X","Y"],detailPage.map(d=>`<tr><td><button type="button" data-dboard="${boardIndex.get(d.row.board)}" data-dentity="${entityIndex.get(d.key)}">${esc(d.row.board)}</button></td><td>${esc(d.row.figure??"未提供")}</td><td>${esc(d.row.comp??"未提供")}</td><td>${esc(d.row.pad??"未提供")}</td><td>${d.value==null?"缺值":f(d.value,2)}</td><td>${d.eligible?d.codes.length?`⚠ ${d.codes.join("、")}`:"規格內":"無法判定"}${d.missing?" · 部分量測缺值":""}</td><td>${diagPosition(d.row).label}</td><td>${diagPosition(d.row).x==null?"—":f(diagPosition(d.row).x,3)}</td><td>${diagPosition(d.row).y==null?"—":f(diagPosition(d.row).y,3)}</td></tr>`));
  drawDiagnosticPosition(M,picked);
  if(M.rows.length){
    const {A,chart,subgroupFallback}=diagnosticAnalysis(M),active=new Set(details.map(d=>d.row.board));
    const reason=A.chartReason||({xbars:A.xs,imr:A.imr,ewma:A.ewma,cusum:A.cusum,p:A.pc,xbarr:A.xr}[chart]?.subgroupWarning)||"";
    $("#diagControlSub").textContent=[chartName(chart),metric.label,scopeLabel(S),subgroupFallback?"X̄-R 子群組無法逐板對齊，顯示 X̄-S":"",chart==="imr"?`焊墊 ${A.imr.pad??"無"}`:"",reason].filter(Boolean).join(" · ");
    drawCtrl("diagControl",false,{A,chart,boards:M.boards,selected:picked?active:new Set(),onBoard:b=>selectDiagnostic(b),onPlot:(series,signals)=>{
      $("#diagControlData").innerHTML=diagTable(["板號",...series.map(ds=>esc(ds.label)),"訊號"],M.boards.map((b,i)=>{
        const selected=picked&&active.has(b),values=series.map(ds=>ds.data[i]);
        return `<tr><td><button type="button" data-dboard="${boardIndex.get(b)}" aria-pressed="${selected}">${selected?"◆ ":""}${esc(b)}</button></td>${values.map(v=>`<td>${diagNumber(v)?f(v,3):"—"}</td>`).join("")}<td>${A.chartRejected?"無法判定":!diagNumber(values[0])?"量測缺值":signals.has(b)?"⚠ 觸發既有規則":"未觸發"}</td></tr>`;
      }));
    }});
  }else{$("#diagControlSub").textContent="沒有可用資料";$("#diagControlData").innerHTML="";if(charts.diagControl){charts.diagControl.destroy();delete charts.diagControl}}
}
function drawDiagnosticBoxes(boxes,metric){
  const vals=boxes.flatMap(b=>[b.lo,b.hi,...b.out]);let lo=Infinity,hi=-Infinity;for(const v of vals){lo=Math.min(lo,v);hi=Math.max(hi,v)}const span=hi-lo||1,x=v=>180+(v-lo)/span*590,h=Math.max(80,boxes.length*38+45);
  $("#diagBoxPlot").innerHTML=`<svg viewBox="0 0 800 ${h}" role="img" aria-label="${esc(metric.label)}盒鬚圖；精確值見下方表格"><text x="180" y="18">${diagNumber(lo)?f(lo,2):"無資料"}</text><text x="710" y="18">${diagNumber(hi)?f(hi,2):""}</text>${boxes.map((b,i)=>{const y=40+i*38;return`<g><title>${esc(b.label)}</title><text x="0" y="${y+4}">${esc(b.label.length>20?b.label.slice(0,20)+"…":b.label)}</text><path d="M${x(b.lo)} ${y}H${x(b.hi)}M${x(b.lo)} ${y-7}V${y+7}M${x(b.hi)} ${y-7}V${y+7}"/><rect x="${x(b.q1)}" y="${y-10}" width="${Math.max(1,x(b.q3)-x(b.q1))}" height="20"/><path d="M${x(b.med)} ${y-10}V${y+10}"/>${b.out.map(v=>`<circle cx="${x(v)}" cy="${y}" r="3"/>`).join("")}</g>`}).join("")}</svg>`;
}
function diagPosition(r){return realXY(r)?{x:r.x,y:r.y,kind:"real",label:"實際焊墊座標"}:diagNumber(r.componentX)&&diagNumber(r.componentY)?{x:r.componentX,y:r.componentY,kind:"cad",label:"CAD 元件中心"}:{x:null,y:null,kind:"grid",label:"示意排列（無實際座標）"}}
function drawDiagnosticPosition(M,picked){
  const by=new Map();for(const d of M.details){const r=d.row,k=JSON.stringify([r.figure??"",compKeyOf(r),r.pad]);let p=by.get(k);if(!p){p={...diagPosition(r),label:`${r.comp||"未提供元件"} · ${r.pad||"未提供焊墊"}`,board:r.board,entity:d.key,hit:false,bad:false};by.set(k,p)}if(diagnosticMatch(r,DIAG)){p.hit=true;p.board=r.board;p.bad=p.bad||d.codes.length>0}}
  const all=[...by.values()];all.forEach((p,i)=>p.index=i);const physical=all.filter(p=>p.x!=null),grid=all.filter(p=>p.x==null);let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const p of physical){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)}
  const draw=(ps,schematic)=>ps.map((p,i)=>{const x=schematic?20+i%25*29:20+(p.x-x0)/(x1-x0||1)*720,y=schematic?20+Math.floor(i/25)*24:20+(p.y-y0)/(y1-y0||1)*300;return`<g class="${picked&&p.hit?"diag-selected":""}" data-pos="${p.index}"><title>${esc(p.label)}${p.bad?" · 規格異常":""}</title>${p.bad?`<path d="M${x} ${y-5}L${x+5} ${y+5}H${x-5}Z"/>`:p.kind==="cad"?`<rect x="${x-4}" y="${y-4}" width="8" height="8"/>`:`<circle cx="${x}" cy="${y}" r="${picked&&p.hit?5:3}"/>`}</g>`}).join("");
  $("#diagPositionNote").textContent=`實際焊墊座標 ${physical.filter(p=>p.kind==="real").length} 個位置（圓形）／CAD 元件中心 ${physical.filter(p=>p.kind==="cad").length} 個位置（方形）；無實際座標 ${grid.length} 個位置另以示意排列顯示。CAD 中心可能重疊；三角形表示規格異常，選取加粗。下方明細可用鍵盤操作。`;
  $("#diagPositionPlot").innerHTML=(physical.length?`<svg viewBox="0 0 760 340" role="img" aria-label="實際焊墊座標與 CAD 元件中心位置圖">${draw(physical,false)}</svg>`:"")+(grid.length?`<p>示意排列（無實際座標）</p><svg viewBox="0 0 760 ${Math.ceil(grid.length/25)*24+20}" role="img" aria-label="無實際座標的示意排列">${draw(grid,true)}</svg>`:"");
  $("#diagPositionPlot").onclick=e=>{const g=e.target.closest("[data-pos]");if(!g)return;const p=all[+g.dataset.pos];selectDiagnostic(p.board,p.entity)};
}
function enterDiagnostic(){syncDiagnostic();DIAG.source=null;DIAG.metric=null;DIAG.back=null;DIAG.board=null;DIAG.entity=null;setTab("issues/diagnostic")}






function renderIssuesPanel(){if(S.issuesSub==="cross"){renderCross();renderFM()}else if(S.issuesSub==="diagnostic")renderDiagnostic();else renderIssues()}
function renderControlPanel(){if(S.controlSub==="multi")renderHotellingT2UI();else if(S.controlSub==="acf")renderAcfUI();else renderControl()}
function renderTabByName(k){const fn=({issues:renderIssuesPanel,overview:renderOverview,control:renderControlPanel,capability:renderCap,sim3d:render3D,deep:renderDeepPanel,improve:renderImprovePanel,ai:()=>{},report:renderReport,data:()=>{renderSpecTbl();renderZones();renderAperture();renderRuns()}})[k];if(fn)fn()} function renderTabInner(){if(S.duo&&S.duo.active){if(S.tab==="report"||S.duo.leftTab==="report"||S.duo.rightTab==="report"){renderTabByName("report");return}renderTabByName(S.duo.leftTab||S.tab);if(S.duo.rightTab&&S.duo.rightTab!==S.duo.leftTab)renderTabByName(S.duo.rightTab)}else renderTabByName(S.tab)}
function __set_pmapCache(v){pmapCache=v;return v}
export { DIAG, currentAnalysisResult, GATE_OPEN, GOLAB, IB_B, IB_C, IB_ROWS, ISS_OPEN, ISS_PAGE, ISS_PG, ISS_SCOPE, LVL, PM_RANK, SCROLL, __set_pmapCache, backDiagnostic, buildPartProblemIndex, diagPosition, diagTable, diagnosticAnalysis, diagnosticModel, diagnosticPage, drawDiagnosticBoxes, drawDiagnosticPosition, enterDiagnostic, evSvg, flashIssue, fmLine, gateOn, goto, isAgg, issToolsState, issueBoardList, issueBoards, issueList, issueScope, lvOn, nextFrame, openDiagnostic, partFindingIds, partMapKey, partMapLevel, partMapPut, partMapRecord, pmapCache, pmapEvidence, pmapSelect, pmapState, renderControlPanel, renderDeepPanel, renderDiagnostic, renderDiagnosticContent, renderFM, renderGate, renderImprovePanel, renderIssues, renderIssuesPanel, renderPmap, renderStats, renderTab, renderTabByName, renderTabInner, scopeVerdict, scopedFindings, selectDiagnostic, showCtx, showPanels, syncDiagnostic };
