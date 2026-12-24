/* ui/boot-share.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, S, isAllGrp, normalizeScope, safeId, scopeParts } from "../core/core.mjs";
import { nextFrame, renderTab } from "../render/issues.mjs";
import { openExportCenterModal, toggleDuoMode, triggerDuoHaptic } from "../render/problem-map.mjs";
import { ALL_TABS, setTab } from "../next/comp-scope.mjs";
import { addRun, curRun, esc, saveRunsSoon, snapCfg, switchRun, toast } from "./data-import.mjs";
import { $, $$ } from "../next/dom.mjs";
import { openRecPickerModal } from "./place-proof.mjs";
import { fmtTime } from "./records-db.mjs";
import { openAppSettings } from "../next/report-export.mjs";
import { busy, holdRender, recompute, syncControls } from "./shell.mjs";
/* ---------- 主題變更重繪 ---------- */


/* ---------- 瀏覽體驗：卡片收合、長表格、本頁目錄、黏性頂部收合、回到頂端、更多選單、子分頁 ---------- */
const COLLAPSE_TABS=new Set(["overview","control","capability","sim3d","deep","improve"]);
let COLLAPSED=new Set();
const saveCollapsed=()=>{try{localStorage.setItem("spi-collapsed",JSON.stringify([...COLLAPSED]))}catch(e){}};
const cardTitle=c=>{const h=c.querySelector(":scope>h3");if(!h)return"";for(const n of h.childNodes){const t=(n.nodeType===3?n.textContent:"").trim();if(t)return t}
  /* 標題以元素開頭時：去掉收合按鈕與副標再取文字，鍵值不隨按鈕文字改變 */const k=h.cloneNode(true);k.querySelectorAll(".cbtn,small,select,input,button").forEach(x=>x.remove());return(k.textContent||"").trim().replace(/\s+/g," ").slice(0,40)};
const topCards=pn=>[...pn.querySelectorAll(".card")].filter(c=>!c.parentElement.closest(".card")&&!c.closest("[hidden]")&&c.querySelector(":scope>h3"));
function enhanceCards(pn){if(!COLLAPSE_TABS.has(S.tab))return;
  for(const c of topCards(pn)){const h=c.querySelector(":scope>h3"),key=S.tab+":"+cardTitle(c);c.classList.add("collapsible");
    let b=h.querySelector(":scope>.cbtn");if(!b){b=document.createElement("button");b.className="cbtn";b.type="button";h.appendChild(b);
      h.addEventListener("click",e=>{if(e.target.closest("a,input,select,label")||(e.target.closest("button")&&!e.target.closest(".cbtn")))return;
        const k=S.tab+":"+cardTitle(c),on=!c.classList.contains("collapsed");c.classList.toggle("collapsed",on);if(on)COLLAPSED.add(k);else COLLAPSED.delete(k);saveCollapsed();setCbtn(c);if(!on)renderTab();});}
    c.classList.toggle("collapsed",COLLAPSED.has(key));setCbtn(c)}}
function setCbtn(c){const b=c.querySelector(":scope>h3>.cbtn");if(!b)return;const col=c.classList.contains("collapsed");b.textContent=col?"展開 ▾":"收合 ▴";b.setAttribute("aria-expanded",String(!col));b.setAttribute("aria-label",(col?"展開":"收合")+" "+cardTitle(c))}
/* 長表格：超過 12 列時先顯示 10 列，可「顯示全部」；表格不需左右捲動時表頭固定在頂端 */
const SHOW_ALL=new Set();
function limitTables(pn){for(const t of pn.querySelectorAll("table")){if(t.closest("[hidden]"))continue;
    const wrap=t.parentElement&&t.parentElement.classList.contains("tbl")?t.parentElement:null;
    if(wrap){
      const over=t.scrollWidth>wrap.clientWidth+1;
      wrap.classList.toggle("sticky-head",!!t.tHead&&!over);
      wrap.classList.toggle("has-overflow",over);
      let hint=wrap.nextElementSibling&&wrap.nextElementSibling.classList&&wrap.nextElementSibling.classList.contains("tbl-scroll-hint")?wrap.nextElementSibling:null;
      if(over){if(!hint){hint=document.createElement("div");hint.className="tbl-scroll-hint";hint.textContent="⇄ 可左右滑動查看完整欄位";wrap.after(hint)}}
      else if(hint){hint.remove()}
    }
    if(t.querySelector("input,select"))continue;
    const rows=[...(t.tBodies[0]||t).rows].filter(r=>!r.querySelector("th")||r.parentElement.tagName==="TBODY"),body=rows.filter(r=>r.parentElement.tagName!=="THEAD"&&!(r.cells[0]&&r.cells[0].tagName==="TH"&&r.parentElement===t.tHead));
    const key=S.tab+":"+(t.id||[...pn.querySelectorAll("table")].indexOf(t));let btn=t.nextElementSibling&&t.nextElementSibling.classList&&t.nextElementSibling.classList.contains("tbl-more")?t.nextElementSibling:null;
    if(body.length<=12){body.forEach(r=>r.classList.remove("more-row"));if(btn)btn.remove();continue}
    body.forEach((r,i)=>r.classList.toggle("more-row",i>=10));t.classList.toggle("show-all",SHOW_ALL.has(key));
    if(!btn){btn=document.createElement("button");btn.type="button";btn.className="tbl-more linkbtn";t.after(btn)}
    /* 每次都以目前的列數重設（表格可能已被部分重畫） */
    const setMore=()=>{btn.textContent=SHOW_ALL.has(key)?"只顯示前 10 列 ▴":`顯示全部 ${body.length} 列 ▾`};
    btn.onclick=()=>{if(SHOW_ALL.has(key))SHOW_ALL.delete(key);else SHOW_ALL.add(key);t.classList.toggle("show-all",SHOW_ALL.has(key));setMore();if(!SHOW_ALL.has(key))t.scrollIntoView({block:"nearest"})};setMore()}}
function stickyH(){const st=$(".sticky");if(!st)return 0;const r=st.getBoundingClientRect();return Math.max(0,r.bottom)}
function enhancePanel(){const pn=$(".panel:not([hidden])");if(!pn)return;enhancing=true;try{enhanceCards(pn);limitTables(pn);updateVars()}finally{nextFrame(()=>{enhancing=false})}}
/* 頁內控制項只重畫部分內容時（例如比較頁的選單、進階分析的板號），也重新套用長表格與卡片設定 */
let enhancing=false,enhT=0;

/* 黏性頂部：往下捲時收起設定列（只留頁籤與目錄），往上捲再出現 */
const railH=()=>{const r=$(".rail");return r?r.offsetHeight:0};
function updateVars(){const st=$(".sticky");if(!st)return;document.documentElement.style.setProperty("--railH",railH()+"px");document.documentElement.style.setProperty("--stickyH",(st.offsetHeight-(st.classList.contains("compact")?railH():0))+"px")}
let lastY=scrollY,HOLD=0;


let csRsT;

const sheetData=$("#moreSheetDataList");

const sheetTools=$("#sheetUserTools");

const USER_MENU_ACTIONS=[
  {desk:"#btnOpenRecModal",mob:"#mBtnOpenRecModal",fn:()=>openRecPickerModal()},
  {desk:"#btnOpenExportModal",mob:"#mBtnOpenExportModal",fn:()=>openExportCenterModal()},
  {desk:"#btnOpenUiSettings",mob:"#mBtnUiSettings",fn:()=>openAppSettings("ui")},
  {desk:"#btnOpenAiSettings",mob:"#mBtnAiSettings",fn:()=>openAppSettings("ai")},
  {desk:"#duoToggleBtn",mob:"#mBtnDuo",fn:()=>{if(typeof triggerDuoHaptic==="function")triggerDuoHaptic();if(S.duo)S.duo.manualOverride=true;toggleDuoMode()}},
  {desk:"#btnShare",mob:"#mBtnShare",syncHidden:true,fn:()=>createShare()},
  {desk:"#btnMyShares",mob:"#mBtnMyShares",syncHidden:true,fn:()=>setTab("shares")},
  {desk:"#offlineLink",mob:"#mOfflineLink",syncHidden:true},
  {desk:"#logoutLink",mob:"#mLogoutLink",syncHidden:true},
];

function syncMoreTools(){
  USER_MENU_ACTIONS.forEach(({desk,mob,syncHidden})=>{
    if(!syncHidden)return;
    const d=$(desk),m=$(mob);
    if(d&&m)m.hidden=d.hidden;
  });
}
function updateMore(){
  const any=["#userChip","#duoToggleBtn","#btnShare","#logoutLink"].some(q=>$(q)&&!$(q).hidden);
  $("#moreWrap").hidden=!any;
  syncMoreTools();
}
function closeMore(){$("#moreMenu").hidden=true;$("#btnMore").setAttribute("aria-expanded","false")}





/* 資料與規格子分頁 */
/* 舊鍵與錨點對照：規格設定拆成「鋼板規格設定」（stencil-spec）與「錫膏印刷規格設定」（paste-spec） */
const SETTINGS_LEGACY={settings:"spec",specs:"spec",stencil:"stencil","ai-cfg":"ai",records:"import"};
const ANCHOR_SUB={spec:"paste-spec",stencil:"stencil-spec",thk:"stencil-spec"};
function scrollSettingsAnchor(anchor){
  const id={ui:"settingsAnchorUi",spec:"settingsAnchorSpec",stencil:"settingsAnchorStencil",thk:"settingsAnchorThk",ai:"aiSettingsCard"}[anchor];
  if(!id)return;
  const el=$("#"+id);
  if(el&&el.scrollIntoView){el.scrollIntoView({block:"start"});scrollBy(0,-stickyH()-8)}
}
function updateSettingsUi(){
  const note=$("#duoStateNote");
  if(note)note.textContent="雙欄模式："+(S.duo&&S.duo.active?"開啟":"關閉");
}
function setSub(k,anchor){
  if(k==="import"||k==="records"){
    if(typeof openRecPickerModal==="function"){openRecPickerModal(k==="records"?"spi":"import");return}
  }
  let sub=k,scrollA=anchor||null;
  if(SETTINGS_LEGACY[k]){scrollA=scrollA||SETTINGS_LEGACY[k];sub=null}
  if(scrollA==="ai"||scrollA==="ui"){openAppSettings(scrollA);if(!sub)return}
  if(!sub||sub==="import")sub=ANCHOR_SUB[scrollA]||"stencil-spec";
  S.sub=sub;
  $$("#p-data .subtab").forEach(b=>{const on=b.dataset.sub===sub;b.setAttribute("aria-selected",String(on));b.tabIndex=on?0:-1});
  /* 窄螢幕子分頁列可橫向捲動：選取中的子分頁捲入可見範圍（只動子分頁列，不動整頁） */
  const bar=$("#p-data .subtabs"),cur=bar&&bar.querySelector(".subtab[aria-selected=true]");
  if(bar&&cur&&bar.scrollWidth>bar.clientWidth){const l=cur.offsetLeft-bar.offsetLeft,r=l+cur.offsetWidth;if(l<bar.scrollLeft)bar.scrollLeft=l-8;else if(r>bar.scrollLeft+bar.clientWidth)bar.scrollLeft=r-bar.clientWidth+8}
  $$("#p-data [data-sub]:not(.subtab)").forEach(el=>el.hidden=el.dataset.sub!==sub);
  if(S.tab==="data")renderTab();
  if(scrollA&&ANCHOR_SUB[scrollA]===sub)nextFrame(()=>scrollSettingsAnchor(scrollA));
}

/* ---------- 啟動 ---------- */


/* 部署在 Cloudflare Workers（有登入保護）時顯示登出；claude.ai 與本機檔案不顯示 */
/* 本機開發（沒有登入後端）時也開放分享，方便測試 */
const HAS_API=/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
/* 是否有登入後端：以 /__me 實際回應判斷（自訂網域也適用），不依網址名稱 */
const ME_PROBE=typeof fetch==="function"&&!window.SPI_OFFLINE&&/^https?:$/.test(location.protocol)&&!/(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname);
const meP=ME_PROBE?fetch("/__me",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>j&&j.user?j:null).catch(()=>null):Promise.resolve(null);

/* ---------- 分享連結：壓縮後上傳到本網站（Cloudflare D1＋R2），連結需登入才能開啟，30 天失效 ---------- */
async function apiFetch(url,opts){const r=await fetch(url,opts);if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||("HTTP "+r.status))}return r}
async function apiFetchJson(url,opts){return(await apiFetch(url,opts)).json().catch(()=>({}))}
async function gzipJSON(o){return new Uint8Array(await new Response(new Response(JSON.stringify(o)).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer())}
const SHARE_MAX=4*1048576,SHARE_RAW_MAX=200*1048576;
/* 解壓時累計大小，超過上限就中止，避免異常的壓縮資料讓分頁記憶體爆掉 */
async function gunzipJSON(buf,max=SHARE_RAW_MAX){const rd=new Response(buf).body.pipeThrough(new DecompressionStream("gzip")).getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;if(n>max){rd.cancel();throw new Error("分享資料解壓後超過 200 MB，已停止開啟")}parts.push(value)}
  const all=new Uint8Array(n);let o=0;for(const x of parts){all.set(x,o);o+=x.length}return JSON.parse(new TextDecoder().decode(all))}
/* 分享內容來自別人：所有字串都過濾，數值必須有限，避免注入 */
function deepClean(v,d=0){if(d>12||v==null)return null;if(typeof v==="string")return safeId(v);if(typeof v==="number")return isFinite(v)?v:null;if(typeof v==="boolean")return v;
  if(Array.isArray(v))return v.map(x=>deepClean(x,d+1));if(typeof v==="object"){const o={};for(const k of Object.keys(v)){if(k==="__proto__"||k==="constructor"||k==="prototype")continue;o[safeId(k)]=deepClean(v[k],d+1)}return o}return null}
let CURRENT_SHARE_ID=null,SHARE_FROM_TAB="overview";
function sharePack(){const c=curRun();if(c)c.cfg=snapCfg();
  const srcTab=(S.tab==="share"||S.tab==="shares")?SHARE_FROM_TAB:S.tab;
  const cmp=srcTab==="improve"&&(S.improveSub||"compare")==="compare";
  const pick=cmp?[S.cmpA,S.cmpB].map(id=>S.runs.find(r=>r.id===id)).filter(Boolean):[c];
  const runs=[...new Set(pick)].map(r=>({name:r.name,rows:r.rows,metrics:r.metrics,cfg:r.cfg&&r.cfg.aperture&&r.cfg.aperture.file?{...r.cfg,aperture:(({file,...rest})=>rest)(r.cfg.aperture)}:r.cfg,info:r.info&&r.info.layout?(({layout,...rest})=>rest)(r.info):r.info,aoi:r.aoi})); /* 板面圖檔幾何與鋼板檔開孔不隨分享連結外流 */
  return{kind:"spi-share",v:1,created:Date.now(),app:$("#appVer").textContent,runs,view:{tab:srcTab,metric:S.metric,group:S.group,comp:S.comp||null,board:S.board,cur:pick.indexOf(c),cmp}}}
function initSharePage(){
  const c=curRun(),rName=c?c.name:"未命名回合",cnt=S.rows.length,kb=Math.max(1,Math.round(cnt*0.045));
  $("#shareRunName").textContent=rName;$("#shareRowCount").textContent=cnt+" 筆";$("#shareEstSize").textContent="~"+kb+" KB";
  $("#sharePreBox").hidden=false;$("#sharePostBox").hidden=true;$("#shareRow").hidden=true;$("#shareRevokeMsg").textContent="";$("#revokeConfirmSpan").hidden=true;$("#btnRevokeCurrent").hidden=false;CURRENT_SHARE_ID=null;
}
async function confirmCreateShare(){
  const c=curRun();if(!c||!S.rows.length){toast("目前沒有量測資料可供分享");return}
  busy(true,"正在壓縮並上傳…");
  try{const body=await gzipJSON(sharePack());if(body.length>SHARE_MAX)throw new Error(`壓縮後仍有 ${(body.length/1048576).toFixed(1)} MB，超過分享上限 4 MB`);
    const j=await apiFetchJson("/api/share",{method:"POST",headers:{"Content-Type":"application/gzip","x-share-name":encodeURIComponent(c.name||"試產回合")},body});
    CURRENT_SHARE_ID=j.id;const url=`${location.origin}/?share=${j.id}`;$("#shareUrl").value=url;$("#sharePreBox").hidden=true;$("#sharePostBox").hidden=false;$("#shareRow").hidden=false;
    $("#shareMsg").textContent=`連結已建立（${(body.length/1024).toFixed(0)} KB），${new Date(j.expires).toLocaleDateString("zh-TW")} 前有效。`;$("#shareUrl").select()}
  catch(e){toast("無法建立分享連結："+e.message)}
  finally{busy(false)}
}
async function revokeCurrentShare(){
  if(!CURRENT_SHARE_ID)return;busy(true,"正在撤銷…");
  try{await apiFetchJson("/api/share?id="+encodeURIComponent(CURRENT_SHARE_ID),{method:"DELETE"});
    $("#revokeConfirmSpan").hidden=true;$("#btnRevokeCurrent").hidden=true;$("#shareRow").hidden=true;$("#shareRevokeMsg").textContent="✓ 此分享連結已撤銷失效。";toast("已撤銷分享連結")}
  catch(e){$("#shareRevokeMsg").textContent="撤銷失敗："+e.message;toast("撤銷失敗："+e.message)}
  finally{busy(false)}
}
async function loadMyShares(){
  const tb=$("#mySharesBody");if(!tb)return;tb.innerHTML='<tr><td colspan="6" class="note">載入中…</td></tr>';
  try{const {shares=[]}=await apiFetchJson("/api/share?mine=1");if(!shares.length){tb.innerHTML='<tr><td colspan="6" class="note">目前沒有分享紀錄。</td></tr>';return}
    const now=Date.now();
    tb.innerHTML=shares.map(s=>{
      const isRev=!!s.revoked_at,isExp=s.exp<now;
      let st='<span class="pill ok">有效</span>';if(isRev)st='<span class="pill ng">已撤銷</span>';else if(isExp)st='<span class="pill warn">已過期</span>';
      const act=(!isRev&&!isExp)?`<div class="rec-act" id="act-share-${esc(s.id)}"><button class="chipbtn danger" data-sact="rev" data-id="${esc(s.id)}">撤銷</button></div>`:"—";
      return`<tr><td class="mono" style="white-space:nowrap">${esc(fmtTime(s.created))}</td><td><b>${esc(s.name)}</b></td><td class="num mono">${(s.bytes/1024).toFixed(0)} KB</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(s.exp))}</td><td>${st}</td><td>${act}</td></tr>`}).join("")}
  catch(e){tb.innerHTML=`<tr><td colspan="6" class="err">無法載入分享清單：${esc(e.message)}</td></tr>`}
}
function createShare(){
  if(ALL_TABS.includes(S.tab)&&S.tab!=="share"&&S.tab!=="shares")SHARE_FROM_TAB=S.tab;
  setTab("share");
}
async function openShareFromUrl(){const id=new URLSearchParams(location.search).get("share");if(!id)return;
  const u=new URL(location.href);u.searchParams.delete("share");history.replaceState(null,"",u.pathname+u.search+u.hash);
  if(!/^[A-Za-z0-9_-]{22}$/.test(id)){toast("分享連結格式不正確");return}
  try{toast("正在開啟分享的回合…");const r=await apiFetch("/api/share?id="+id);
    const d=await gunzipJSON(await r.arrayBuffer());if(!d||d.kind!=="spi-share"||!Array.isArray(d.runs)||!d.runs.length)throw new Error("內容不是分享資料");
    const ids=d.runs.slice(0,4).map(r0=>{const r1=deepClean(r0);if(!Array.isArray(r1.rows)||!r1.rows.length)throw new Error("分享資料沒有量測值");
      const mets=(r1.metrics||[]).filter(m=>METRICS[m]&&m!=="hpct");const id=addRun("分享 · "+(r1.name||"回合"),r1.rows,mets.length?mets:["volume"],r1.cfg&&typeof r1.cfg==="object"?{...snapCfg(),specSrc:"none",partSpec:null,specDraft:null,specsG:null,...r1.cfg}:{...snapCfg(),specSrc:"none",partSpec:null,specDraft:null,specsG:null},r1.info||null);
      const run=S.runs.find(x=>x.id===id);run.aoi=r1.aoi||null;run.sample=!!(r1.cfg&&r1.cfg.specSrc==="sample"&&!(r1.info&&r1.info.src));return id});
    const v=deepClean(d.view||{});if(v.cmp&&ids.length>1){S.cmpA=ids[0];S.cmpB=ids[1]}
    holdRender(()=>{switchRun(ids[Math.max(0,Math.min(ids.length-1,v.cur|0))]);
    if(v.metric&&S.metrics.includes(v.metric))S.metric=v.metric;if(v.group&&(isAllGrp(v.group)||S.rows.some(x=>x.group===v.group)))S.group=v.group;S.comp=v.comp&&scopeParts(S.rows).byKey.has(v.comp)?v.comp:null;normalizeScope(S);
    syncControls();recompute()});const bOk=v.board&&S.A&&S.A.boards.includes(v.board);if(bOk){S.board=v.board;$("#selBoard").value=v.board}
    if(v.tab&&$(`.tab[data-tab="${v.tab}"]`))setTab(v.tab);else renderTab();saveRunsSoon();
    toast(`已開啟分享的 ${ids.length} 個回合`)}
  catch(e){toast("無法開啟分享連結："+e.message)}}
function __set_COLLAPSED(v){COLLAPSED=v;return v}
function __set_enhT(v){enhT=v;return v}
function __set_lastY(v){lastY=v;return v}
function __set_csRsT(v){csRsT=v;return v}
export { ANCHOR_SUB, COLLAPSED, COLLAPSE_TABS, CURRENT_SHARE_ID, HAS_API, HOLD, ME_PROBE, SETTINGS_LEGACY, SHARE_FROM_TAB, SHARE_MAX, SHARE_RAW_MAX, SHOW_ALL, USER_MENU_ACTIONS, __set_COLLAPSED, __set_csRsT, __set_enhT, __set_lastY, apiFetch, apiFetchJson, cardTitle, closeMore, confirmCreateShare, createShare, csRsT, deepClean, enhT, enhanceCards, enhancePanel, enhancing, gunzipJSON, gzipJSON, initSharePage, lastY, limitTables, loadMyShares, meP, openShareFromUrl, railH, revokeCurrentShare, saveCollapsed, scrollSettingsAnchor, setCbtn, setSub, sharePack, sheetData, sheetTools, stickyH, syncMoreTools, topCards, updateMore, updateSettingsUi, updateVars };
