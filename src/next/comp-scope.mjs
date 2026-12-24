/* next/（健檢 3-2 自 src/ui 搬入）comp-scope.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { S, isAllGrp, normalizeScope, scopeIsNarrow, scopePart, scopeParts } from "../core/core.mjs";
import { SCROLL, renderTab, showCtx, showPanels } from "../render/issues.mjs";
import { initMailPage, suspendDuoSim3D, updateRailSummary } from "../render/problem-map.mjs";
import { T, stopPlay } from "../render/view3d.mjs";
import { initAiPage } from "../ui/ai.mjs";
import { initSharePage, loadMyShares } from "../next/boot-share.mjs";
import { esc } from "../ui/data-import.mjs";
import { $, $$ } from "./dom.mjs";
import { recompute } from "../next/shell.mjs";
/* ---------- 元件範圍選單：輸入位號即時篩選，鍵盤上下選擇、Enter 套用、Esc 取消 ---------- */
const COMP_MAX=200;let COMP_OPTS=[],COMP_ACT=-1;
function compCandidates(){const P=scopeParts(S.rows),g=S.group,all=isAllGrp(g);return all?P.list:P.list.filter(p=>p.groups.includes(g))}
/* 讓測試可直接驗證篩選結果（不經 DOM） */
function compSearch(q,list=compCandidates()){const t=String(q||"").trim().toLowerCase();return t?list.filter(p=>p.label.toLowerCase().includes(t)):list}
function setComp(key){S.comp=key||null;normalizeScope(S);closeCompList();recompute();syncScopeUI()}
/* 捷徑（問題地圖、焊墊 Cpk 排名）：元件不在目前群組時先改到相容的群組，否則會被範圍檢查清掉 */
function setCompFromShortcut(key){const p=key?scopeParts(S.rows).byKey.get(key):null;
  if(p&&!isAllGrp(S.group)&&!p.groups.includes(S.group)){S.group=p.groups.length===1?p.groups[0]:"ALL";const sg=$("#selGroup");if(sg)sg.value=S.group}
  setComp(key)}
function closeCompList(){const ul=$("#compList"),inp=$("#inComp");if(ul)ul.hidden=true;if(inp){inp.setAttribute("aria-expanded","false");inp.setAttribute("aria-activedescendant","")}COMP_ACT=-1}
function renderCompList(q){const ul=$("#compList"),inp=$("#inComp");if(!ul||!inp)return;
  const hit=compSearch(q),show=hit.slice(0,COMP_MAX);
  COMP_OPTS=[{key:null,label:"全部元件"},...show];
  const opt=(o,i)=>`<li role="option" id="compOpt-${i}" data-i="${i}" aria-selected="${i===COMP_ACT}">${esc(o.label)}${o.key?`<span class="note">${o.pads} 焊墊</span>`:""}</li>`;
  ul.innerHTML=COMP_OPTS.map(opt).join("")+(hit.length?"":'<li class="comp-empty" role="presentation">找不到符合的元件</li>')+(hit.length>COMP_MAX?`<li class="comp-empty" role="presentation">另 ${hit.length-COMP_MAX} 個，請輸入更多字元</li>`:"");
  ul.hidden=false;inp.setAttribute("aria-expanded","true");
  inp.setAttribute("aria-activedescendant",COMP_ACT>=0?"compOpt-"+COMP_ACT:"")}
function compActive(i){COMP_ACT=Math.max(0,Math.min(COMP_OPTS.length-1,i));$$("#compList [role=option]").forEach(li=>li.setAttribute("aria-selected",String(+li.dataset.i===COMP_ACT)));
  const li=$("#compOpt-"+COMP_ACT),inp=$("#inComp");if(li){inp.setAttribute("aria-activedescendant",li.id);if(li.scrollIntoView)li.scrollIntoView({block:"nearest"})}}
/* 範圍提示列、元件欄位顯示與全板區塊提示；所有分頁共用 */
function syncScopeUI(){const fld=$("#compField"),inp=$("#inComp"),P=scopeParts(S.rows||[]),cand=compCandidates();
  if(fld)fld.hidden=!S.rows||!S.rows.length||!P.list.length||P.byRef||!cand.length||!isAnalysisScopeTab();
  const p=scopePart(S);if(inp&&document.activeElement!==inp)inp.value=p?p.label:"";
  const bar=$("#scopeBar");if(bar){bar.hidden=!p;if(p)$("#scopeText").textContent=`範圍：${p.label} · ${p.groups.length===1?p.groups[0]:"群組混合"} · ${p.pads} 焊墊`}
  const narrow=scopeIsNarrow(S);$$(".scope-board-note").forEach(n=>{n.hidden=!narrow});
  if(typeof updateRailSummary==="function")updateRailSummary()}









/* WAI-ARIA 頁籤：關聯面板、方向鍵切換、只有目前頁籤可 Tab 聚焦 */


const AN_TABS=new Set(["overview","control","capability","sim3d","deep","ai"]);
function isAnalysisScopeTab(){return AN_TABS.has(S.tab)||(S.tab==="control"&&S.controlSub!=="multi")}
function applyScope(){const analOn=isAnalysisScopeTab();const chartOn=S.tab==="control"&&S.controlSub==="uni";
$$("[data-scope=a]").forEach(el=>{el.hidden=!analOn});
$$("[data-scope=c]").forEach(el=>{
  if(el.id==="padField")el.hidden=!chartOn||S.chart!=="imr";
  else if(el.id==="gScaleField")el.hidden=!chartOn||S.chart!=="g";
  else if(el.id==="xrSizeField"||el.id==="xrModeField")el.hidden=!chartOn||S.chart!=="xbarr";
  else el.hidden=!chartOn;
});
}
/* 選取的頁籤捲到可見範圍（平板直式時頁籤列放不下）；並依可捲動方向顯示淡出提示 */
function tabIntoView(t){const bar=$(".tabs"),el=$(`.tab[data-tab="${t}"]`);if(!bar||!el)return;const l=el.offsetLeft-bar.offsetLeft,r=l+el.offsetWidth;
  if(l<bar.scrollLeft+24)bar.scrollLeft=Math.max(0,l-24);else if(r>bar.scrollLeft+bar.clientWidth-24)bar.scrollLeft=r-bar.clientWidth+24;tabFade()}
function tabFade(){const bar=$(".tabs");if(!bar)return;const canL=bar.scrollLeft>2,canR=bar.scrollLeft+bar.clientWidth<bar.scrollWidth-2;
  bar.classList.toggle("fl",canL);bar.classList.toggle("fr",canR);
  const bL=$("#tabScrollL"),bR=$("#tabScrollR");if(bL)bL.hidden=!canL;if(bR)bR.hidden=!canR}


function syncMobileTabs(t){
  const primaryTabs=["issues","overview","control","capability","data"];
  $$(".mtab [data-tab]").forEach(b=>{
    const isSel=b.dataset.tab===t;
    b.setAttribute("aria-selected",isSel?"true":"false");
    if(isSel)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
  const moreBtn=$("#mtabMore");
  if(moreBtn){
    const inMore=!primaryTabs.includes(t);
    moreBtn.classList.toggle("active",inMore);
    moreBtn.setAttribute("aria-selected",inMore?"true":"false");
    if(inMore)moreBtn.setAttribute("aria-current","page");else moreBtn.removeAttribute("aria-current");
  }
}
const ALL_TABS=["issues","overview","control","capability","sim3d","deep","improve","ai","report","mail","data","share","shares"];
const LEGACY_ROOTS=new Set(["cross","adv","stats","compare","dfm","lab"]);
function parseTabTarget(raw){
  const s=String(raw||"").replace(/^#/,"").trim();
  if(!s)return{tab:"issues"};
  const parts=s.split("/"),root=parts[0],sub=parts[1]||null;
  if(root==="issues"){const issuesSub=sub&&["list","cross","diagnostic"].includes(sub)?sub:"list";return{tab:"issues",issuesSub}}
  if(root==="control"){const controlSub=sub&&["uni","multi","acf"].includes(sub)?sub:"uni";return{tab:"control",controlSub}}
  if(root==="deep"){if(sub==="cross")return{tab:"issues",issuesSub:"cross"};const deepSub=sub&&["var","spatial","morph"].includes(sub)?sub:"var";return{tab:"deep",deepSub}}
  if(root==="improve"){const improveSub=sub&&["compare","dfm","lab"].includes(sub)?sub:"compare";return{tab:"improve",improveSub}}
  if(LEGACY_ROOTS.has(root)){
    if(root==="cross")return{tab:"issues",issuesSub:"cross"};
    if(root==="compare"||root==="dfm"||root==="lab")return{tab:"improve",improveSub:root};
    return{tab:root==="adv"||root==="stats"?"deep":"issues",issuesSub:"list",deepSub:root==="stats"?"morph":"var"};
  }
  if(!ALL_TABS.includes(root))return{tab:"issues"};
  return{tab:root}
}
function tabHashFor(tab,issuesSub,controlSub,improveSub,deepSub){
  if(tab==="issues")return issuesSub==="diagnostic"?"issues/diagnostic":issuesSub==="cross"?"issues/cross":"issues";
  if(tab==="control")return controlSub==="multi"?"control/multi":controlSub==="acf"?"control/acf":"control";
  if(tab==="improve")return"improve/"+(improveSub||"compare");
  if(tab==="deep")return deepSub&&deepSub!=="var"?"deep/"+deepSub:"deep";
  return tab;
}
function duoPanelId(tab){
  const base=String(tab||"").split("/")[0];
  if(base==="issues"||base==="cross")return"issues";
  if(base==="improve"||["compare","dfm","lab"].includes(base))return"improve";
  if(["deep","adv","stats"].includes(base))return"deep";
  return base;
}
function applyIssuesControlImproveSubnav(){
  const syncBar=(barSel,attr,val)=>{$$(`${barSel} [${attr}]`).forEach(b=>{const on=b.getAttribute(attr)===val;b.tabIndex=on?0:-1;if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")})};
  if(S.tab==="issues"){$$("#p-issues [data-issues-sub]").forEach(el=>{el.hidden=el.dataset.issuesSub!==(S.issuesSub||"list")});syncBar("#p-issues .subtabs","data-subnav-issues",S.issuesSub||"list")}
  if(S.tab==="control"){$$("#p-control [data-control-sub]").forEach(el=>{el.hidden=el.dataset.controlSub!==(S.controlSub||"uni")});syncBar("#p-control .subtabs","data-subnav-control",S.controlSub||"uni")}
  if(S.tab==="deep"){$$("#p-deep [data-deep-sub]").forEach(el=>{el.hidden=el.dataset.deepSub!==(S.deepSub||"var")});syncBar("#p-deep .subtabs","data-subnav-deep",S.deepSub||"var")}
  if(S.tab==="improve"){$$("#p-improve [data-subview]").forEach(el=>{el.hidden=el.dataset.subview!==(S.improveSub||"compare")});syncBar("#p-improve .subtabs","data-subnav-improve",S.improveSub||"compare")}
}
function applyDeepImproveSubnav(){applyIssuesControlImproveSubnav()}
function setTab(t,fromHistory=false){
  let parsed=typeof t==="string"&&t.includes("/")?parseTabTarget(t):parseTabTarget(t);
  let tab=parsed.tab;
  if(parsed.issuesSub)S.issuesSub=parsed.issuesSub;
  if(parsed.controlSub)S.controlSub=parsed.controlSub;
  if(parsed.deepSub)S.deepSub=parsed.deepSub;
  if(parsed.improveSub)S.improveSub=parsed.improveSub;
  if(tab==="issues"&&!parsed.issuesSub)S.issuesSub=S.issuesSub||"list";
  if(tab==="control"&&!parsed.controlSub)S.controlSub=S.controlSub||"uni";
  if(tab==="deep"&&!parsed.deepSub)S.deepSub=S.deepSub||"var";
  if(tab==="improve"&&!parsed.improveSub)S.improveSub=S.improveSub||"compare";
  if(S.tab&&S.tab!==tab)SCROLL[S.tab]=scrollY;
  const changed=S.tab!==tab||(tab==="issues"&&parsed.issuesSub)||(tab==="control"&&parsed.controlSub)||(tab==="deep"&&parsed.deepSub)||(tab==="improve"&&parsed.improveSub);
  S.tab=tab;
  $$(".tab").forEach(x=>{const sel=x.dataset.tab===tab;x.setAttribute("aria-selected",sel);x.tabIndex=sel?0:-1});
  applyDeepImproveSubnav();
  syncMobileTabs(tab);
  tabIntoView(tab);
  const locked=showPanels(tab);
  const is3DOn=(tab==="sim3d")||(S.duo&&S.duo.active&&(S.duo.leftTab==="sim3d"||S.duo.rightTab==="sim3d"));if(!is3DOn&&typeof suspendDuoSim3D==="function")suspendDuoSim3D();else if(!is3DOn){stopPlay();if(T&&T.raf)T.raf=0}
  applyScope();
  showCtx();
  if(locked){/* 面板鎖定中，不切換頁面 */}
  else if(tab==="share")initSharePage();
  else if(tab==="shares")loadMyShares();
  else if(tab==="mail")initMailPage();
  else if(tab==="ai")initAiPage();
  else renderTab();
  if(changed)scrollTo(0,Math.min(SCROLL[tab]||0,document.documentElement.scrollHeight));
  if(!fromHistory){const h=tabHashFor(tab,S.issuesSub,S.controlSub,S.improveSub,S.deepSub);try{if(location.hash!=="#"+h){history.pushState({tab:h}, "", "#"+h);location.hash="#"+h}}catch(e){}}
}
function __set_COMP_ACT(v){COMP_ACT=v;return v}
export { ALL_TABS, AN_TABS, COMP_ACT, COMP_MAX, COMP_OPTS, LEGACY_ROOTS, __set_COMP_ACT, applyDeepImproveSubnav, applyIssuesControlImproveSubnav, applyScope, closeCompList, compActive, compCandidates, compSearch, duoPanelId, isAnalysisScopeTab, parseTabTarget, renderCompList, setComp, setCompFromShortcut, setTab, syncMobileTabs, syncScopeUI, tabFade, tabHashFor, tabIntoView };
