/* render/issues.mjs */
import { METRICS, S, f, isAllGrp, scopeIsNarrow, inScopeS, overallVerdict, scopeLabel, padPosOf } from "../core/core.mjs";
import { buildAnalysisResult } from "../app/analysis-result.mts";

/* ---------- 問題偵測 ---------- */
const LVL={ng:"嚴重",warn:"警示",info:"資訊"};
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
  out.meta={...M,cases,verdict:scopeVerdict(out),scopeGroups:[...new Set(S.rows.filter(r=>inScopeS(r)).map(r=>r.group))]};
  sc.sfF=F;sc.sfA=S.A;sc.sf=out;return out}
/* 分析結果（各頁共用的主數字）：問題數、統計證據數、整體判定與不良 PPM 都從同一份結果取，
   總覽、問題頁、報告、列印與 AI 不再各自計數。範圍內發現沿用 scopedFindings（範圍內元件＋全板層級）。 */
let RESULT_CACHE={F:null,A:null,pv:null,v:null};
function currentAnalysisResult(){const F=scopedFindings(),A=S.A,pv=Boolean(S.pendingVerify);
  if(RESULT_CACHE.v&&RESULT_CACHE.F===F&&RESULT_CACHE.A===A&&RESULT_CACHE.pv===pv)return RESULT_CACHE.v;
  const ready=Boolean(S.rows&&S.rows.length&&F&&!F.pending);
  const v=buildAnalysisResult({findings:ready?F:[],scopeGroups:(ready&&F.meta&&F.meta.scopeGroups)||null,verdict:ready&&A?overallVerdict(S,F):null,defectPads:A&&A.defRows?A.defRows.length:0,scopedPads:S.rows?S.rows.filter(r=>inScopeS(r)).length:0});
  RESULT_CACHE={F,A,pv,v};return v}
/* 跨板彙總卡（孤立極端焊墊：sig.rows 每個子項有自己的等級）在地圖上只看命中這片板／這個群組的子項，
   否則一張嚴重的彙總卡會把它碰到的每一格都染成嚴重，看不出哪片板真正嚴重；篩選（issueBoards）不受影響 */
const PM_RANK={ng:0,warn:1,info:2};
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
function buildPartProblemIndex(rows, findings) {
  const boards = new Map(), parts = new Map(), byPad = new Map(), byGroup = new Map(), pos = padPosOf(rows).of;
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
    partMapPut(byPad, pos(row), () => new Set()).add(pad);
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
        attachPad(card,pos(row),{key:partMapKey(row),group:row.group || item.g},new Set([row.board]),item.lv);
      }
    } else if (sig.t === "repeated" || sig.padObjs?.length) {
      if (!sig.padObjs?.length) unresolved.add(card.id);
      for (const item of sig.padObjs || []) {
        if (!item.pad || !item.boards?.length) {
          unresolved.add(card.id);
          continue;
        }
        // The representative row is not an identity for all boards. M-09 groups by pad position (padPosOf).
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
export { currentAnalysisResult, LVL, issueScope, scopedFindings, PM_RANK, buildPartProblemIndex, partMapKey, pmapState };
