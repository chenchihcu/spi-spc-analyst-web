/* core/issue-cases.mjs：把問題卡歸併成案件與三大重點 */
import { METRICS } from "../domain/state.mjs";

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
/* scopeGroups：目前分析範圍內的元件群組（全部元件時為 null）。範圍內發現會帶到跨群組與全板卡，群組名稱只取範圍內的，避免標題點名範圍外的群組。
   群組順序：由單一群組卡（sig.g）的嚴重度、再由卡片 score 由高到低；跨群組卡只說「有這些群組」，分不出誰最差，排在後面。 */
function buildFocusedProblems(F,scopeGroups=(F&&F.meta&&F.meta.scopeGroups)||null){
  if(!Array.isArray(F)||!F.length)return[];
  const byKey=new Map();
  for(const x of F){if(!x)continue;const k=focusDomainOf(x);if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(x)}
  const lvRank={ng:0,warn:1,info:2};
  const isPh=v=>{const s=String(v||"").trim();return!s||s==="—"||s==="全部"||s==="全部板"||s==="全部元件"||s==="ALL"||s==="ALL（全部元件）"||s==="不適用"||/^全部/.test(s)||/^另\s*\d+\s*(?:個|項|片)/.test(s)};
  const splitTokens=v=>String(v||"").split(/\s*[;；、,，]\s*/).map(s=>s.trim()).filter(s=>!isPh(s));
  const inScope=scopeGroups?new Set(scopeGroups.flatMap(splitTokens)):null,cut=v=>/(?:^|[;；、,，]\s*)另\s*\d+\s*個/.test(String(v||""));
  const out=[];
  for(const d of FOCUS_DOMAINS){
    const raw=byKey.get(d.key);if(!raw||!raw.length)continue;
    const members=raw.slice().sort((a,b)=>(lvRank[a.lv]??3)-(lvRank[b.lv]??3)||(a.id??0)-(b.id??0));
    const lv=members[0].lv,gSet=new Set(),bSet=new Set(),mSet=new Set(),hSet=new Set(),aSet=new Set();
    const worst=new Map();let more=false;
    const addG=v=>{if(!inScope&&cut(v))more=true;for(const t of splitTokens(v))if(!inScope||inScope.has(t))gSet.add(t)},addB=v=>{for(const t of splitTokens(v))bSet.add(t)};
    for(const m of members){
      const s=m.sig||{};
      if(s.g){addG(s.g);const w={r:lvRank[m.lv]??3,sc:Number.isFinite(m.score)?m.score:-Infinity,sys:s.t==="sys",metric:m.metric};
        for(const t of splitTokens(s.g)){const o=worst.get(t);if(gSet.has(t)&&(!o||w.r<o.r||w.r===o.r&&w.sc>o.sc))worst.set(t,w)}}
      if(Array.isArray(s.gs))s.gs.forEach(addG);addG(m.group);
      if(s.b)addB(s.b);if(Array.isArray(s.bs))s.bs.forEach(addB);if(Array.isArray(s.boards))s.boards.forEach(addB);addB(m.boards);
      const met=String(m.metric||"").trim();if(met&&met!=="—")mSet.add(met);
      const ti=String(m.title||"").trim();if(ti&&hSet.size<2)hSet.add(ti);
      const ac=String(m.action||"").trim();if(ac&&aSet.size<2)aSet.add(ac);
    }
    const last={r:9,sc:-Infinity},allB=[...bSet],allG=[...gSet].map((g,i)=>({g,i,w:worst.get(g)||last})).sort((a,b)=>a.w.r-b.w.r||(b.w.sc===a.w.sc?0:b.w.sc-a.w.sc)||a.i-b.i).map(x=>x.g);
    /* 能力領域的 sys 卡 score 由穩健 Cpk 換算，第一名就是 Cpk 最低的群組，才寫「最差」與量測項目 */
    const w0=worst.get(allG[0]),lead=w0&&w0.sys&&Number.isFinite(w0.sc)&&w0.metric?`（${w0.metric}最差）`:"";
    const groups=allG.slice(0,6),moreGroups=Math.max(0,allG.length-6);
    const boards=allB.slice(0,6),moreBoards=Math.max(0,allB.length-6);
    /* 沒有單一群組卡就分不出先後，只寫數量，不點名第一個 */
    const least=more?"至少":"",where=allG.length>1?(w0?`${allG[0]}${lead||" "}等${least} ${allG.length} 群組`:`${least?least+" ":""}${allG.length} 個群組`):allG.length===1?`${allG[0]} `:allB.length>1?`${allB[0]} 等 ${allB.length} 片板`:allB.length===1?`${allB[0]} `:"";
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
export { FAMILY, LVL_MAP, buildProblemCases, FOCUS_DOMAINS, boardOverlapAfterS0, buildFocusedProblems, focusDomainOf, focusedProblemsMd, issueCardBoardSet, issueCardMetrics, issueCaseCounts, nelsonAfterS0 };
