/* ui/data-import.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEF_ZONES } from "../domain/stencil-view.mjs";
import { parseNumInput } from "../domain/num-parse.mjs";
import { ALL_GRP, AN_STORE, DEF_SPECS, FACT, FIELDS, METRICS, PART_SPEC_METRICS, PLACE_COLS, S, WIDE_KEY_COLS, autoMap, buildRows, csvTable, findCol, guessOpts, headerPlaceUnit, hpctToH, isWide, normH, partSpecBodyCheck, partSpecCanon, partSpecEncode, partSpecToState, placementSide, safeId, sampleData, specWin, stateToPartSpec, wideCols, wideRole } from "../core/core.mjs";
import { __set_pmapCache, renderPmap, renderTab } from "../render/issues.mjs";
import { specDownloadInfo } from "../render/print.mjs";
import { T, build3D, pos3D, updateGrid3dWarn } from "../render/view3d.mjs";
import { setSub, stickyH } from "../next/boot-share.mjs";
import { setTab } from "../next/comp-scope.mjs";
import { PLACE_MAX_MM, PLACE_SPAN_MIN_MM, X, XLSX_ENTRY_MAX, XLSX_LIM, XLSX_TOTAL_MAX, colIdx, decodeBytes, detectSide, inflateCapped, parsePlacement, placeSizeErr, placeUnitWarn, r0, unpivotWide, unzipEntries, xlDate, xlsxTable, xlsxTotal, xmlDoc } from "../domain/measure-file.mjs";
import { $, $$, OFFLINE } from "../next/dom.mjs";
import { partHint, placeSideHolds } from "./place-proof.mjs";
import { LOAD_ERROR, RecDB, __set_LAST_PLACE_SYNC, fmtTime, recWhere, refreshLayoutRow, runSrc, saveBytes, sha256Hex, updateLoadStates } from "./records-db.mjs";
import { __set_F_SIG, __set_detGen, applyStencil, busy, charts, fillSelect, legacyHpct, legacyHpctNote, perfSpan, persist, probeLegacyHpct, recompute, runBusy, syncControls } from "../next/shell.mjs";
/* ---------- 資料與規格 ---------- */
/* ---------- 規格設定：規格一律由使用者定義並存成料號規格（範例資料使用內建示範規格） ---------- */
const SPEC_ROWS=[["volume","體積","%"],["height","高度","µm"],["hpct","高度 % 鋼板厚","%"],["area","面積","%"],["offx","X 偏移","µm"],["offy","Y 偏移","µm"]];
const SPEC_Q=[["tgt","標準值"],["lsl","LSL"],["usl","USL"]];
const SPEC_GL={volume:"體積 %",hpct:"高度 % 鋼板厚",area:"面積 %",offx:"X 偏移 µm",offy:"Y 偏移 µm"};
const runPart=()=>{const s=runSrc(curRun());return s&&s.part||""};
const specDirty=()=>!!(S.specDraft&&S.specDraft.dirty);
/* 表單底稿：已套用版本（全板 5 項＋群組覆寫）；尚未定義時用內建起始值（存檔前不用於判定） */
function specBase(){const on=S.specSrc==="part"&&!!S.partSpec,src=on?S.specs:DEF_SPECS,o={};for(const k of PART_SPEC_METRICS)o[k]=specWin(src[k]);
  return{specs:o,groups:on?clone(S.partSpec.groups||{}):{},fresh:!on}}
function specDraft(){if(!S.specDraft)S.specDraft={...specBase(),pendingNote:"",dirty:false};return S.specDraft}
/* 表單顯示值：草稿優先，其次已套用版本，再其次起始值；高度 µm＝鋼板厚度 × 高度 % */
function specView(){if(S.specSrc==="sample")return{specs:S.specs,groups:{},fresh:false};const d=S.specDraft||specBase(),o={...d.specs};o.height=hpctToH(o.hpct,S.stencil);return{specs:o,groups:d.groups||{},fresh:d.fresh}}
function specWinErr(w){
  const lsl=w.lsl==null?null:w.lsl,usl=w.usl==null?null:w.usl,tgt=w.tgt==null?null:w.tgt;
  if(lsl!==null&&!Number.isFinite(lsl))return"LSL 必須是數字";
  if(usl!==null&&!Number.isFinite(usl))return"USL 必須是數字";
  if(lsl===null&&usl===null)return"至少須設定 LSL 或 USL 之一";
  if(lsl!==null&&usl!==null&&!(lsl<usl))return"LSL 必須小於 USL";
  if(tgt!==null&&!Number.isFinite(tgt))return"標準值必須是數字";
  if(tgt!==null&&lsl!==null&&tgt<lsl)return"標準值不可小於 LSL";
  if(tgt!==null&&usl!==null&&tgt>usl)return"標準值不可大於 USL";
  return"";
}
/* 改草稿的一格（g＝元件群組，null 為全板）；高度 µm 依鋼板厚度換成高度 %。不合格時不寫入，回傳原因 */
function specEdit(k,q,v,g){const d=specDraft(),t=g?(d.groups[g]=d.groups[g]||{}):d.specs;let key=k,val=v===""||v==null?null:v;
  if(k==="height"){key="hpct";val=val===null?null:+(val/S.stencil*100).toFixed(2)}
  const w={...(t[key]||specWin(d.specs[key])),[q]:val},err=specWinErr(w);if(err){if(g&&!Object.keys(t).length)delete d.groups[g];return err}
  t[key]=w;d.dirty=true;saveRunsSoon();return""}
function specFieldErr(i,msg){i.setAttribute("aria-invalid","true");$("#specTblErr").textContent=msg;i.focus()}
function renderSpecTbl(){const sm=S.specSrc==="sample",part=runPart(),v=specView(),ps=S.partSpec,dirty=specDirty();
  const draftPill=dirty?' <span class="pill warn">'+(OFFLINE?"已修改，尚未套用":"已修改，尚未存成新版本")+'</span>':"";
  $("#partSpecBar").innerHTML=sm?'<span class="pill ok">示範規格</span> <span class="note">範例資料使用內建示範規格，僅供操作示範；匯入自己的量測紀錄後，規格須由你定義並存成料號規格。</span>'
    :!part?'<span class="pill ng">此回合沒有產品料號</span> <span class="note">無法定義料號規格，分析已鎖定。請從資料庫重新開啟，或重新匯入並填寫產品料號。</span>'
    :S.specSrc==="part"&&ps&&ps.offline?`料號 <b>${esc(ps.part)}</b> <span class="pill warn">離線規格，未存檔</span>${draftPill}`
    :S.specSrc==="part"&&ps?`料號 <b>${esc(ps.part)}</b> · v${ps.ver}${ps.isDefault?"（預設）":""} · SHA-256 <span class="mono">${esc(String(ps.sha||"").slice(0,12))}</span>… · ${esc(ps.user||"")} · ${esc(fmtTime(ps.created))}${draftPill}`
    :`料號 <b>${esc(part)}</b> <span class="pill warn">尚未定義規格，分析已鎖定</span>${draftPill}`;
  $("#btnSpecSave").disabled=sm||!part||(S.specSrc==="part"&&!!ps&&!dirty);if(OFFLINE)$("#btnSpecSave").textContent="套用到本回合";$("#btnSpecDiscard").disabled=sm||!S.specDraft;$("#btnSpecVers").disabled=sm||!part;
  $("#specSrcNote").textContent=sm?"":OFFLINE?"離線版：修改下表後按「套用到本回合」才會生效，規格不會存檔。":S.specSrc==="part"&&ps?"修改下表後按「儲存為新版本」才會生效；存檔前分析仍使用目前套用的版本。"
    :v.fresh?"下表為內建起始值，尚未存檔、不會用於判定。請確認或修改後按「儲存為新版本」。":"確認下表後按「儲存為新版本」。";
  $("#specTblErr").textContent="";
  const dis=!sm&&!part?" disabled":"";
  $("#specTbl").innerHTML=`<thead><tr><th>項目</th>${SPEC_Q.map(q=>`<th>${q[1]}</th>`).join("")}</tr></thead><tbody>`+SPEC_ROWS.map(([k,l,u])=>`<tr><th scope="row">${l} <span class="note">${k==="height"&&S.heightUnit==="unknown"?"單位未知":u}</span></th>${SPEC_Q.map(([q,ql])=>`<td><input type="number" step="any" id="sp-${k}-${q}" value="${v.specs[k]&&v.specs[k][q]!=null?v.specs[k][q]:""}" data-k="${k}" data-q="${q}" aria-label="${l} ${ql}"${dis}></td>`).join("")}</tr>`).join("")+"</tbody>";
  $$("#specTbl input").forEach(i=>i.onchange=()=>{const k=i.dataset.k,q=i.dataset.q,raw=i.value.trim(),val=raw===""?null:parseNumInput(raw);i.removeAttribute("aria-invalid");
    if(raw!==""&&val===null)return specFieldErr(i,"請輸入數字");
    if(sm){
      if(k==="hpct"&&q!=="tgt"){const cand={...S.specs.hpct,[q]:val},err=specWinErr(cand);if(err)return specFieldErr(i,`高度 % 鋼板厚：${err}`);applyStencil(NaN,q==="lsl"?val:undefined,q==="usl"?val:undefined);return}
      const cand={...S.specs[k],[q]:val},err=specWinErr(cand);if(err)return specFieldErr(i,`${SPEC_ROWS.find(x=>x[0]===k)[1]}：${err}`);
      if(k==="height"){const hv=val===null?null:+(val/S.stencil*100).toFixed(2);const candH={...S.specs.hpct,[q]:hv},errH=specWinErr(candH);if(errH)return specFieldErr(i,`高度：${errH}`);S.specs.hpct=candH;S.htol={lo:candH.lsl,hi:candH.usl};S.specs.height=hpctToH(candH,S.stencil);syncControls();recompute();return}
      S.specs[k]=cand;syncControls();recompute();return;
    }
    const err=specEdit(k,q,val,null);if(err)return specFieldErr(i,`${SPEC_ROWS.find(x=>x[0]===k)[1]}：${err}`);renderSpecTbl()});
  const box=$("#specGrpBox");box.hidden=sm||!part;if(box.hidden)return;
  const rowsG=[];for(const g of Object.keys(v.groups).sort())for(const k of PART_SPEC_METRICS)if(v.groups[g][k])rowsG.push([g,k,v.groups[g][k]]);
  $("#specGrpTbl").innerHTML=`<thead><tr><th>元件群組</th><th>量測項目</th>${SPEC_Q.map(q=>`<th>${q[1]}</th>`).join("")}<th></th></tr></thead><tbody>`+(rowsG.length?rowsG.map(([g,k,w],i)=>`<tr><td><span title="${esc(g)}" style="display:inline-block;max-width:16em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom">${esc(g)}</span></td><td>${SPEC_GL[k]}</td>${SPEC_Q.map(([q,ql])=>`<td><input type="number" step="any" id="spg-${i}-${q}" value="${w[q]!=null?w[q]:""}" data-i="${i}" data-q="${q}" aria-label="${esc(g)} ${SPEC_GL[k]} ${ql}"></td>`).join("")}<td><button type="button" data-delg="${i}" aria-label="移除 ${esc(g)} ${SPEC_GL[k]} 覆寫">移除</button></td></tr>`).join("")
    :'<tr><td colspan="6" class="note">尚無群組覆寫，所有元件群組都用上表全板規格。</td></tr>')+"</tbody>";
  $$("#specGrpTbl input").forEach(i=>i.onchange=()=>{const[g,k]=rowsG[+i.dataset.i],raw=i.value.trim(),val=raw===""?null:parseNumInput(raw);i.removeAttribute("aria-invalid");
    if(raw!==""&&val===null)return specFieldErr(i,"請輸入數字");const err=specEdit(k,i.dataset.q,val,g);if(err)return specFieldErr(i,`${g} ${SPEC_GL[k]}：${err}`);renderSpecTbl()});
  $$("#specGrpTbl [data-delg]").forEach(b=>b.onclick=()=>{const[g,k]=rowsG[+b.dataset.delg],d=specDraft();if(d.groups[g]){delete d.groups[g][k];if(!Object.keys(d.groups[g]).length)delete d.groups[g]}d.dirty=true;saveRunsSoon();renderSpecTbl()});
  fillSelect($("#selSpecGrp"),[...new Set(S.rows.map(r=>r.group))].sort().map(g=>[g,g]),$("#selSpecGrp").value)}

/* 對話框：焦點移入、Esc＝取消（最上層先關閉）、背景點擊關閉，關閉後焦點回到開啟它的按鈕 */
function openModal(id,focusSel){const m=$("#"+id);if(!m)return;m._ret=document.activeElement;m.hidden=false;m.classList.add("open");document.body.style.overflow="hidden";
  m.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>closeModal(id));
  if(!m._bdWired){m._bdWired=true;m.addEventListener("click",e=>{if(e.target===m&&!m.hidden)closeModal(id)})}
  m.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeModal(id)}else if(e.key==="Tab"){const f=[...m.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);if(f.length>0){const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){last.focus();e.preventDefault()}else if(!e.shiftKey&&document.activeElement===last){first.focus();e.preventDefault()}}}};;
  const el=m.querySelector(focusSel||"button,input,textarea,select");if(el)setTimeout(()=>el.focus(),0)}
function closeModal(id){const m=$("#"+id);if(!m||m.hidden)return;m.classList.remove("open");m.hidden=true;if(!document.querySelector(".open[role=dialog],.db-modal.open,.rec-sheet-overlay.open"))document.body.style.overflow="";const cb=m._onClose;m._onClose=null;if(cb)cb();if(m._ret&&m._ret.focus)m._ret.focus()}
function closeConfirmModal(){closeModal("confirmModal")}
function openConfirmModal(opts={}){
  const m=$("#confirmModal");if(!m)return;
  const panel=$("#confirmPanel"),titleEl=$("#confirmTitle"),bodyEl=$("#confirmBody"),warnEl=$("#confirmWarnBox"),riskEl=$("#confirmRiskList"),exBtn=$("#confirmExcludeRisk"),stEl=$("#confirmState"),okBtn=$("#confirmOk"),cancelBtn=$("#confirmCancel"),closeBtn=$("#confirmClose");
  m.classList.toggle("rec-dialog-themed",!!opts.themed);
  if(panel){panel.className="db-modal-panel db-modal-panel--"+(opts.size||"sm")}
  if(titleEl)titleEl.textContent=opts.title||"確認操作";
  if(bodyEl)bodyEl.textContent=opts.body||"";
  if(warnEl){warnEl.hidden=!opts.warnBox;warnEl.textContent=opts.warnBox||""}
  if(riskEl){riskEl.hidden=!opts.riskList;riskEl.textContent=opts.riskList||""}
  if(exBtn){exBtn.hidden=!opts.onExcludeRisk;if(opts.excludeRiskLabel)exBtn.textContent=opts.excludeRiskLabel;exBtn.onclick=opts.onExcludeRisk||null}
  if(stEl)stEl.textContent="";
  if(okBtn){okBtn.disabled=!!opts.okDisabled;okBtn.textContent=opts.okLabel||"確定執行";okBtn.classList.toggle("rec-btn-danger",!!opts.danger)}
  if(cancelBtn)cancelBtn.disabled=false;
  if(closeBtn)closeBtn.disabled=false;
  m._onClose=opts.onClose||null;
  if(okBtn)okBtn.onclick=opts.onOk||null;
  openModal("confirmModal",opts.focusSel||(opts.danger?"#confirmCancel":"#confirmOk"));
}
function askConfirm(title,msg,okText){return new Promise(ok=>{let done=false;
  openConfirmModal({title,body:msg,okLabel:okText,size:"xs",focusSel:"[data-close]",
    onClose:()=>{if(!done){done=true;ok(false)}},
    onOk:()=>{done=true;closeConfirmModal();ok(true)}})
})}
const askDiscard=msg=>askConfirm("放棄未儲存的規格修改？",msg,"放棄修改並繼續");
/* 套用一個已存檔的料號規格版本（rec 來自資料庫紀錄，spec 為已驗證的規格檔） */
const partSpecInfo=(rec,spec,groups)=>({id:rec.id,part:rec.part,ver:rec.ver||0,sha:rec.sha256,isDefault:!!rec.isDefault,user:rec.user||"",created:rec.created||0,note:spec.note||"",stencilRef:spec.stencilRef,groups,...(rec.offline?{offline:true}:{})});
function gotoSpecCard(){setSub("paste-spec","spec");const el=$("#partSpecBar");if(el&&el.scrollIntoView){el.closest(".card").scrollIntoView({block:"start"});scrollBy(0,-stickyH()-8)}}
function useSpec(rec,spec){const st=partSpecToState(spec,S.stencil);S.specSrc="part";S.specs=st.specs;S.htol=st.htol;S.specsG=st.specsG;
  S.partSpec=partSpecInfo(rec,spec,st.groups);S.specDraft=null;
  saveRunsSoon();syncControls();recompute()}
/* 取回版本並驗證指紋與內容 */
async function loadSpecRec(rec){const g=await RecDB.get(rec);if(!g.ok)throw new Error(`規格 v${rec.ver} 的指紋與存檔時不同，已停止套用`);
  const sc=partSpecBodyCheck(g.bytes,{part:rec.part});if(sc.error)throw new Error(sc.error);return sc.spec}
async function defaultSpecFor(part){if(!part||OFFLINE)return null;const def=(await RecDB.specsFor(part)).find(x=>x.isDefault);return def?{rec:def,spec:await loadSpecRec(def)}:null}
/* 清單外高 #10：舊版開啟紀錄也要用存檔時保存的規格快照（specProof），與新版判定一致；
   驗證方式同新版 cloud.mts savedSpecOf：canon 後重算指紋＋內容檢查，不符就拋出不套用。
   回傳 null＝紀錄沒有保存快照（呼叫端才用目前預設並註明）。 */
async function savedSpecFor(rec){
  let proof=rec&&rec.specProof;
  if(!proof||proof.state!=="captured")return null;
  /* 清單不帶快照內容，單筆查詢才帶：缺 snapshot 時補抓完整 meta */
  if(!proof.snapshot){
    const j=await RecDB.jfetch("/api/records?id="+encodeURIComponent(rec.id)+"&meta=1");
    const meta=j.record&&(typeof j.record.meta==="string"?JSON.parse(j.record.meta):j.record.meta)||{};
    proof=meta.specProof;
    if(!proof||proof.state!=="captured"||!proof.snapshot)throw new Error("找不到存檔時保存的規格內容");
  }
  const bytes=new TextEncoder().encode(partSpecCanon(proof.snapshot??null));
  const sc=partSpecBodyCheck(bytes,{part:rec.part});
  if(sc.error)throw new Error(sc.error);
  if((await sha256Hex(bytes))!==String(proof.sha256||""))throw new Error("指紋與存檔時不同");
  return{rec:{id:String(proof.id||""),part:rec.part,ver:Number(proof.ver)||0,sha256:String(proof.sha256||""),isDefault:false,user:String(proof.user||""),created:Number(proof.created)||0},spec:sc.spec,saved:true};
}
async function savePartSpec(note,makeDefault){const part=runPart(),d=specDraft();
  const enc=partSpecEncode(stateToPartSpec(part,d,S.stencil,note));if(enc.error)throw new Error(enc.error);
  if(OFFLINE){const sha=await sha256Hex(enc.bytes),rec={id:"offline-spec-"+sha.slice(0,16),part,ver:0,sha256:sha,isDefault:false,user:"離線",created:Date.now(),offline:true};
    useSpec(rec,enc.spec);return`已套用料號 ${part} 規格到本回合（離線，未存檔）`}
  let rec;try{rec=await RecDB.create({kind:"spec",part,name:`規格_${part}.json`,note:enc.spec.note,basedOn:S.partSpec?S.partSpec.id:"",makeDefault},enc.bytes)}
  catch(e){if(!e.existing)throw e;const hit=(await RecDB.specsFor(part)).find(x=>x.id===e.existing);if(!hit)throw e;
    if(makeDefault&&!hit.isDefault){await RecDB.setDefaultSpec(hit.id);hit.isDefault=true}
    useSpec(hit,enc.spec);return`內容與 v${hit.ver} 相同，已改為套用 v${hit.ver}${makeDefault?"（預設）":""}`}
  useSpec(rec,enc.spec);return`已儲存料號 ${part} 規格 v${rec.ver}${rec.isDefault?"（預設）":""}，分析已套用`}




async function renderSpecVers(){const part=runPart(),st=$("#specVerState"),tb=$("#specVerTbl");st.textContent="讀取中…";tb.innerHTML="";let list;
  try{list=await RecDB.specsFor(part)}catch(e){st.textContent="無法讀取版本清單："+e.message;return}
  st.textContent=list.length?`料號 ${part} 共 ${list.length} 個版本`:`料號 ${part} 尚無料號規格版本`;const cur=S.partSpec&&S.partSpec.id;
  tb.innerHTML=list.length?`<thead><tr><th>版本</th><th>備註</th><th>建立者</th><th>時間</th><th></th></tr></thead><tbody>`+list.map(r=>`<tr${cur===r.id?' style="background:var(--accent-soft)"':""}><td class="mono" style="white-space:nowrap">v${r.ver}${r.isDefault?' <span class="pill ok">預設</span>':""}</td><td>${esc(r.note||"—")}</td><td>${esc(r.user)}</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(r.created))}</td><td><div class="rec-act">${cur===r.id?'<span class="pill ok">目前套用</span>':`<button type="button" data-vuse="${esc(r.id)}">套用</button>`}${r.isDefault?"":`<button type="button" data-vdef="${esc(r.id)}">設為預設</button>`}<button type="button" data-vdl="${esc(r.id)}">匯出 JSON</button>${specCanDel(r)?`<button type="button" data-vdel="${esc(r.id)}">刪除</button>`:""}</div></td></tr>`).join("")+"</tbody>":"";
  $$("#specVerTbl [data-vdl]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vdl);if(!r)return;b.disabled=true;
    try{st.textContent=await exportSpecVersion(r)}catch(e){st.textContent="無法匯出："+e.message}finally{b.disabled=false}});
  $$("#specVerTbl [data-vdel]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vdel);if(!r)return;
    try{if(await deleteSpecVersion(r)){toast(`已刪除料號 ${r.part} 規格 v${r.ver}`);renderSpecVers()}}catch(e){st.textContent="無法刪除："+e.message;if(e.status===404)renderSpecVers()}});
  $$("#specVerTbl [data-vuse]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vuse);if(!r)return;
    if(specDirty()&&!(await askDiscard(`套用 v${r.ver} 會清除表單中未儲存的規格修改。`)))return;
    try{useSpec(r,await loadSpecRec(r));closeModal("specVerModal");toast(`已套用料號 ${r.part} 規格 v${r.ver}`)}catch(e){st.textContent=e.message}});
  $$("#specVerTbl [data-vdef]").forEach(b=>b.onclick=async()=>{b.disabled=true;
    try{await RecDB.setDefaultSpec(b.dataset.vdef);if(S.partSpec){S.partSpec.isDefault=S.partSpec.id===b.dataset.vdef;saveRunsSoon()}renderSpecVers();renderSpecTbl()}catch(e){st.textContent="無法設為預設："+e.message;b.disabled=false}})}
/* 料號規格版本的檔案管理：匯出到本機、刪除雲端版本（伺服器限原建立者，稽核紀錄保留） */
const specCanDel=r=>RecDB.mode==="cloud"&&!!r&&r.user===RecDB.me;
async function exportSpecVersion(r){const g=await RecDB.get(r),dl=specDownloadInfo(r);await saveBytes(dl.filename,g.bytes);
  return`已匯出 ${dl.filename}${g.ok?"":"（注意：檔案指紋與存檔時不同）"}${dl.warning?"；"+dl.warning:""}`}
/* 套用中的版本被刪除：規格值轉成未儲存的修改，分析鎖定到另存或改套其他版本（o 為 S 或回合設定） */
function specDetach(o){if(!o||o.specSrc!=="part"||!o.partSpec)return;
  const d=o.specDraft||{specs:Object.fromEntries(PART_SPEC_METRICS.map(k=>[k,specWin(o.specs[k])])),groups:clone(o.partSpec.groups||{}),pendingNote:""};
  o.specDraft={...d,fresh:false,dirty:true};o.specSrc="none";o.partSpec=null;o.specsG=null}
async function deleteSpecVersion(r){const isCur=!!(S.partSpec&&S.partSpec.id===r.id),
    others=(S.runs||[]).filter(x=>x.id!==S.runId&&x.cfg&&x.cfg.partSpec&&x.cfg.partSpec.id===r.id),n=(isCur?1:0)+others.length;
  const msg="雲端的規格檔會永久移除，無法復原；稽核紀錄會保留。"+(r.isDefault?`這是預設版本，刪除後料號 ${r.part} 沒有預設版本，之後匯入不會自動套用規格。`:"")
    +(n?`有 ${n} 個回合正在套用這一版，刪除後規格值會留在表單成為未儲存的修改，分析會鎖定，直到另存新版本或套用其他版本。`:"");
  if(!(await askConfirm(`刪除料號 ${r.part} 規格 v${r.ver}？`,msg,"刪除")))return false;
  await RecDB.del(r.id);
  if(n){if(isCur){specDetach(S);const c=curRun();if(c)c.cfg=snapCfg()}for(const x of others)specDetach(x.cfg);saveRunsSoon();syncControls();recompute();renderSpecTbl()}
  return true}
/* ---------- 試產回合 ---------- */
const esc=x=>String(x??"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
const clone=o=>JSON.parse(JSON.stringify(o));
const withHpct=m=>m.includes("height")&&!m.includes("hpct")?[...m.slice(0,m.indexOf("height")+1),"hpct",...m.slice(m.indexOf("height")+1)]:m;
const runMetrics=(metrics,heightUnit)=>heightUnit==="unknown"?metrics.filter(k=>k!=="height"&&k!=="hpct"):withHpct(metrics);
/* 預設階梯設定由 domain/stencil-view.mjs 提供（新版面範例資料同一份） */
function snapCfg(){return clone({specs:S.specs,specSrc:S.specSrc,partSpec:S.partSpec,specDraft:S.specDraft,specsG:S.specsG,sqDir:S.sqDir,stencil:S.stencil,htol:S.htol,step:S.step,aperture:S.aperture,wipe:S.wipe,geometryPads:S.geometryPads})}
/* 範例資料的回合設定：內建示範規格（不需使用者定義即可分析） */
function sampleCfg(){const c=snapCfg();c.specSrc="sample";c.partSpec=null;c.specDraft=null;c.specsG=null;if(S.specSrc!=="sample"){c.specs=clone(DEF_SPECS);c.stencil=120;c.htol={lo:75,hi:125}}return c}
function curRun(){return (S.runs&&S.runs.find(r=>r.id===S.runId))||null}
function runHeightUnit(run){return run&&((run.sample)||run.info&&run.info.heightUnit==="um")?"um":"unknown"}
function runState(run){const heightUnit=runHeightUnit(run);return run.id===S.runId?{...S}:{...S,rows:run.rows,metrics:runMetrics(run.metrics,heightUnit),heightUnit,...clone(run.cfg)}}
function addRun(name,rows,metrics,cfg,info){name=safeId(name)||"未命名回合";const id=Math.max(0,...S.runs.map(r=>r.id))+1,heightUnit=info&&info.heightUnit||S.heightUnit||"unknown",runInfo={...(info||{}),heightUnit};S.runs.push({id,name,rows,metrics:runMetrics(metrics,heightUnit),cfg:cfg||snapCfg(),info:runInfo,aoi:null,_rawRows:rows});return id}
function switchRun(id){const c=curRun();if(c)c.cfg=snapCfg();const n=S.runs.find(r=>r.id===id);if(!n)return;
  S.runId=id;S.rows=n.rows;S._rawRows=n._rawRows||n.rows;S.metrics=runMetrics(n.metrics,runHeightUnit(n));S.heightUnit=runHeightUnit(n);S.source=n.name;S.issEnt=null;S.ctx=null;S.specSrc="none";S.partSpec=null;S.specDraft=null;S.specsG=null;S.sqDir="Y";Object.assign(S,clone(n.cfg));S.heightUnit=runHeightUnit(n);delete S.specsCustom;S.group="ALL";S.comp=null;S.board=null;S.pad=null;
  LOAD_ERROR.spi="";
  /* 規格一律由使用者定義：舊版的機台推估、自訂、工單、AOI 建議窗回合一律視為未定義（鎖定到套用料號規格為止）；範例資料用示範規格 */
  if(n.sample)S.specSrc="sample";else if(S.specSrc!=="part"||!S.partSpec||!S.partSpec.id){S.specSrc="none";S.partSpec=null;S.specsG=null}
  if(!S.metrics.includes(S.metric))S.metric=S.metrics[0];syncControls();recompute();saveRunsSoon();syncPlaceToCurrentRun({notify:false});updateLoadStates();
}
/* ---------- 回合不保存：每次開啟頁面都從空白開始，已載入的資料只在這個分頁 ---------- */
const RUN_NOTE=OFFLINE?"離線版不保存回合資料，關閉或重新整理分頁後資料即消失":"已載入的資料只在這個分頁，重新整理或重新登入後會清空";
function saveRunsSoon(){const n=$("#runSaveNote");if(n)n.textContent=RUN_NOTE}
/* 舊版留在瀏覽器的資料：回合資料庫 spi-spc、問題偵測快取 spi-spc-cache、鋼板設定、座標檔、上次料號。失敗一律略過，因為已不再讀取 */
function purgeLegacyData(){
  try{for(const k of["spi-stencil","spi-place","spi-last-part"])localStorage.removeItem(k)}catch(e){}
  const jobs=[];
  if(!OFFLINE&&typeof window!=="undefined"&&window.indexedDB){
    for(const name of["spi-spc","spi-spc-cache"])jobs.push(new Promise(ok=>{try{const q=indexedDB.deleteDatabase(name);q.onsuccess=q.onerror=q.onblocked=()=>ok()}catch(e){ok()}}));
  }
  return Promise.all(jobs).then(()=>true);
}
function toast(msg,ms=3800){let t=$("#toast");if(!t){t=document.createElement("div");t.id="toast";t.setAttribute("role","status");document.body.appendChild(t)}t.innerHTML=`<span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-close" aria-label="關閉提示">✕</button>`;const btn=t.querySelector(".toast-close");if(btn)btn.onclick=()=>{clearTimeout(t._h);t.classList.remove("on")};t.classList.add("on");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("on"),Math.min(4000,Math.max(1000,ms)))}
/* 空白狀態：沒有回合、不分析；資料相關設定回到出廠預設（開啟頁面與刪除最後一個回合時） */
function clearRuns(){S.runs=[];S.runId=null;S.cmpA=null;S.cmpB=null;
  S.rows=[];S._rawRows=[];S.metrics=[];S.metric="volume";S.heightUnit="um";S.source="";S.A=null;S.F=[];__set_F_SIG(null);S.issEnt=null;S.ctx=null;
  S.specSrc="none";S.partSpec=null;S.specDraft=null;S.specsG=null;S.specs=clone(DEF_SPECS);S.stencil=120;S.htol={lo:75,hi:125};S.step=DEF_ZONES();S.selZone=1;S.aperture={groups:{}};S.geometryPads=null;S.wipe=5;
  S.group=ALL_GRP;S.comp=null;S.board=null;S.pad=null;S.sqDir="Y";LOAD_ERROR.spi="";
  /* 刪除最後一個回合時，已畫好的圖表不可留在空白頁上 */
  for(const id of Object.keys(charts)){try{charts[id].destroy()}catch(e){}delete charts[id]}
  $$(".panel canvas").forEach(c=>{if(c.closest("#view3d"))return;const x=c.getContext&&c.getContext("2d");if(x)x.clearRect(0,0,c.width,c.height)});
  syncControls();recompute();saveRunsSoon();updateLoadStates()}
/* 範例資料只在使用者按下「載入範例資料」時載入 */
function loadSample(){initRuns(true);setTab("issues");toast("已載入範例資料")}
function initRuns(reset){S.runs=[];S.runId=null;
  if(reset){S.specSrc="sample";S.partSpec=null;S.specDraft=null;S.specsG=null;S.specs=clone(DEF_SPECS);S.stencil=120;S.htol={lo:75,hi:125};S.step=DEF_ZONES();S.selZone=1;S.aperture={groups:{}};S.wipe=5;persist()}
  const a=addRun("試產 1 · 鋼板 V1",sampleData(),["volume","height","area","offx","offy"],sampleCfg());S.runs[0].sample=true;
  const cb=sampleCfg();cb.aperture={groups:{"U2 BGA":{red:-8}}};cb.wipe=3;
  addRun("試產 2 · V2 BGA 加大＋奈米塗層",sampleData({variant:"B"}),["volume","height","area","offx","offy"],cb);S.runs[1].sample=true;
  S.cmpA=1;S.cmpB=2;switchRun(a)}
function renderRuns(){if(!S.runs)return;const rail=$(".rail");if(rail)rail.classList.toggle("rail--empty",!S.runs.length);fillSelect($("#selRun"),S.runs.map(r=>[String(r.id),r.name]),String(S.runId));
  $("#runTbl").innerHTML=`<thead><tr><th>回合名稱</th><th>批號／產品料號</th><th class="num">板</th><th class="num">焊墊</th><th class="num">鋼板 µm</th><th></th></tr></thead><tbody>`+(S.runs.length?S.runs.map(r=>{const cfg=r.id===S.runId?snapCfg():r.cfg;
    return`<tr${r.id===S.runId?' style="background:var(--accent-soft)"':""}><td><input type="text" id="rn-${r.id}" data-rid="${r.id}" value="${esc(r.name)}" style="min-width:180px" aria-label="回合名稱"></td><td>${runSrc(r)?`<b>${esc(runSrc(r).lot||"未提供")}</b><br><span class="note">${esc(runSrc(r).part)}${runSrc(r).side?" · "+esc(runSrc(r).side):""}</span>${runSrc(r).lifecycle!=="active"?'<br><span class="pill warn">歷史／未驗證</span>':""}`:'<span class="note">'+(r.sample?"範例資料":"未連結資料庫")+"</span>"}</td><td class="num mono">${new Set(r.rows.map(x=>x.board)).size}</td><td class="num mono">${new Set(r.rows.map(x=>x.pad)).size}</td><td class="num mono">${cfg.stencil}${cfg.step&&cfg.step.on?"·階梯":""}${legacyHpct(r)?'<br><span class="pill warn" title="舊版匯入的高度 % 資料，換算厚度未記錄">高度需重新匯入</span>':""}</td>
    <td style="white-space:nowrap">${r.id===S.runId?'<span class="pill ok">目前</span>':`<button data-use="${r.id}">設為目前</button>`} <button data-delrun="${r.id}">刪除</button></td></tr>`}).join("")
    :'<tr class="empty-row"><td colspan="6" class="empty-cell"><span class="empty-msg">目前尚無試產回合。請切換至「匯入資料」上傳量測檔、從頂部「記錄庫」開啟紀錄，或展開下方「範例資料」載入示範回合。</span></td></tr>')+"</tbody>";
  $$("#runTbl [data-rid]").forEach(el=>el.onchange=()=>{const r=S.runs.find(x=>x.id===+el.dataset.rid);r.name=safeId(el.value)||r.name;saveRunsSoon();if(r.id===S.runId)S.source=r.name;syncControls();renderTab()});
  $$("#runTbl [data-use]").forEach(b=>b.onclick=()=>switchRun(+b.dataset.use));
  legacyHpctNote($("#runLegacy"),S.runs);probeLegacyHpct();
  $$("#runTbl [data-delrun]").forEach(b=>b.onclick=()=>{const id=+b.dataset.delrun;S.runs=S.runs.filter(r=>r.id!==id);saveRunsSoon();if(!S.runs.length){clearRuns();renderRuns();return}if(id===S.runId){S.runId=null;switchRun(S.runs[0].id)}else{syncControls();renderTab()}})}




/* ---------- 匯入：欄位對應與機台格式設定檔 ---------- */
let IMP=null;
function profiles(){try{return JSON.parse(localStorage.getItem("spi-profiles")||"[]")}catch(e){return[]}}
function saveProfiles(p){try{localStorage.setItem("spi-profiles",JSON.stringify(p))}catch(e){}}
function profileOpts(sel){fillSelect($("#selProfile"),[["auto","自動辨識"],["phme","PHME／Bitron 型（拼板 × 子板、偏移 %）"],...profiles().map((p,i)=>["u"+i,p.name])],sel)}
function setOpts(o){
  if(o.offUnit)$("#optOff").value=o.offUnit;
  if(o.heightUnit)$("#optH").value=o.heightUnit;
  if(o.volBasis)$("#optVol").value=o.volBasis;
  if(o.dateFormat&&$("#optDateFmt"))$("#optDateFmt").value=o.dateFormat;
  if(o.dupMode&&$("#optDupMode"))$("#optDupMode").value=o.dupMode;
  if(o.groupFallback&&$("#optGrpFallback"))$("#optGrpFallback").value=o.groupFallback;
}
function impOpts(){
  return{
    offUnit:$("#optOff").value,
    heightUnit:$("#optH").value,
    volBasis:$("#optVol").value,
    dateFormat:($("#optDateFmt")||{}).value||"auto",
    dupMode:($("#optDupMode")||{}).value||"last",
    groupFallback:($("#optGrpFallback")||{}).value||"comp",
    side:$("#selSide").value,
    place:PLACE&&!(IMP&&IMP.noPlace)?PLACE.res:null
  };
}
/* 加工廠格式與座標檔設定（記在這台電腦，下次自動帶入） */
let PLACE=null;
/* 座標檔不寫入瀏覽器：每次開啟頁面都要重新從資料庫選取 */
function placeLoad(){PLACE=null}
function placeSave(){}
function placeShow(){const st=$("#placeState");$("#placeClear").hidden=!PLACE;refreshLayoutRow();if(!PLACE){st.textContent="未套用受控座標檔";return}
  const r=PLACE.res,declared=headerPlaceUnit(PLACE.tab.head),declaredText=declared==="conflict"?"（欄名單位互相衝突）":declared?`（欄名標示 ${declared}）`:"（登錄時選擇）";st.textContent=`料號 ${PLACE.part} 版次 ${PLACE.rev} · ${PLACE.name}：${r.items.length} 個元件（TOP ${r.top}、BOT ${r.bot}），單位 ${r.unit}${declaredText}；無焊墊座標${r.warn?`；⚠️ ${r.warn}`:""}`}
/* ---------- 舊資料／未綁定回合的受控座標檢視套用 ---------- */
function runHasGridPos(run){
  return Boolean(run&&Array.isArray(run.rows)&&run.rows.some(r=>r&&r.gridPos));
}
function runHasAppliedPlace(run,placeId){
  if(!run||!placeId||runHasGridPos(run))return false;
  const src=runSrc(run);
  if(run.info&&run.info.placePreview&&run.info.placePreview.recId===placeId)return true;
  if(src&&src.lifecycle==="active"&&src.placeId===placeId)return true;
  return false;
}
function resolvePlaceSideForRun(run,place){
  const src=runSrc(run);
  const rawSide=String(src?.side||"").toUpperCase();
  if(rawSide==="TOP"||rawSide==="BOT")return{ok:true,side:rawSide};
  const nameSide=detectSide(run?.name||src?.name||"");
  if(nameSide==="TOP"||nameSide==="BOT")return{ok:true,side:nameSide};
  if(place&&place.res&&Array.isArray(place.res.items)){
    const sides=new Set(place.res.items.map(it=>it.side).filter(s=>s==="TOP"||s==="BOT"));
    if(sides.size===1)return{ok:true,side:[...sides][0]};
    if(sides.size===2&&run&&Array.isArray(run.rows)){
      const bySide={TOP:new Set(),BOT:new Set()};
      for(const it of place.res.items){
        if(it.side==="TOP"||it.side==="BOT"){
          bySide[it.side].add(it.ref);
          bySide[it.side].add(String(it.ref).toUpperCase());
        }
      }
      let topHits=0,botHits=0;
      const seen=new Set();
      for(const r of run.rows){
        const rawComp=r.comp||r.pad;
        const cleanRef=String(rawComp).replace(/_\d+$/,"").replace(/-[^-]+$/,"").trim();
        const key=cleanRef||String(rawComp);
        if(!key||seen.has(key))continue;
        seen.add(key);
        const up=key.toUpperCase(),rawUp=String(rawComp).toUpperCase();
        if(bySide.TOP.has(rawComp)||bySide.TOP.has(key)||bySide.TOP.has(rawUp)||bySide.TOP.has(up))topHits++;
        if(bySide.BOT.has(rawComp)||bySide.BOT.has(key)||bySide.BOT.has(rawUp)||bySide.BOT.has(up))botHits++;
      }
      if(topHits!==botHits&&Math.max(topHits,botHits)>0){
        return{ok:true,side:topHits>botHits?"TOP":"BOT"};
      }
      return{ok:false,reason:`此回合未標示面別，且雙面座標檔 TOP（${topHits}）與 BOT（${botHits}）對上的元件數無法區分，請先確認量測面別`};
    }
  }
  return{ok:true,side:"TOP"};
}
function runTargetSide(run){
  return resolvePlaceSideForRun(run,null).side||"TOP";
}
function canApplyPlacePreview(run){
  if(!run||run.sample)return false;
  const src=runSrc(run);
  if(src&&src.lifecycle==="active"&&src.placeId&&!runHasGridPos(run))return false;
  return true;
}
function clearPlacePreviewFromRun(run){
  if(!run||!run.info||!run.info.placePreview)return false;
  delete run.info.placePreview;
  const allRows=[run.rows,run._rawRows].filter(Boolean);
  const seenRows=new Set();
  const pads=[...new Set(run.rows.map(r=>r.pad))],side=Math.ceil(Math.sqrt(pads.length));
  const padIdx=new Map(pads.map((p,i)=>[p,i]));
  for(const rows of allRows){
    for(const r of rows){
      if(seenRows.has(r))continue;
      seenRows.add(r);
      delete r.componentX;
      delete r.componentY;
      delete r.componentRot;
      delete r.placePkg;
      const pi=padIdx.get(r.pad);
      r.x=4+(pi%side)*(52/Math.max(side-1,1));
      r.y=4+Math.floor(pi/side)*(32/Math.max(side-1,1));
      r.gridPos=true;
    }
  }
  __set_pmapCache(null);
  if(typeof T!=="undefined")T.pos=null;
  return true;
}
function applyPlacePreviewToRun(run,place){
  if(!canApplyPlacePreview(run))return{ok:false,reason:"此回合不支援套用檢視座標"};
  if(!place||!place.res||!place.res.items)return{ok:false,reason:"座標檔未解析或無元件"};
  const src=runSrc(run);
  const impPart=(typeof IMP!=="undefined"&&IMP&&$("#mapBox")&&!$("#mapBox").hidden)?safeId($("#inPart")?.value):"";
  const part=src?.part||run.info?.part||impPart||"";
  if(part&&place.part&&place.part!==part){
    return{ok:false,reason:`料號不符（目前回合 ${part}，座標檔 ${place.part}）`};
  }
  const sideRes=resolvePlaceSideForRun(run,place);
  if(!sideRes.ok)return sideRes;
  const side=sideRes.side;
  const itemsOnSide=place.res.items.filter(it=>it.side===side);
  if(!itemsOnSide.length){
    return{ok:false,reason:`座標檔不包含目前回合的 ${side} 面座標`};
  }
  const byRef=new Map(),byRefUpper=new Map();
  for(const it of itemsOnSide){
    byRef.set(it.ref,it);
    const up=String(it.ref).toUpperCase();
    if(!byRefUpper.has(up))byRefUpper.set(up,it);
  }
  const allRows=[run.rows,run._rawRows].filter(Boolean);
  const seenRows=new Set();
  const matchedEntries=[],unmatchedGridRows=[];
  for(const rows of allRows){
    for(const r of rows){
      if(seenRows.has(r))continue;
      seenRows.add(r);
      const rawComp=r.comp||r.pad;
      const cleanRef=String(rawComp).replace(/_\d+$/,"").replace(/-[^-]+$/,"").trim();
      const it=byRef.get(rawComp)||byRef.get(cleanRef)||byRefUpper.get(String(rawComp).toUpperCase())||byRefUpper.get(cleanRef.toUpperCase());
      if(it)matchedEntries.push([r,it]);
      else if(r.gridPos)unmatchedGridRows.push(r);
    }
  }
  const matchedCount=matchedEntries.length;
  const unmatchedCount=seenRows.size-matchedCount;
  if(matchedCount===0){
    return{ok:false,reason:`座標檔 ${place.part} ${place.rev} 在 ${side} 面找不到與目前量測相符的位號`};
  }
  for(const [r,it] of matchedEntries){
    r.componentX=it.x;
    r.componentY=it.y;
    if(Number.isFinite(+it.rot))r.componentRot=+it.rot;
    if(!r.pkg&&it.pkg)r.placePkg=it.pkg;
    delete r.x;
    delete r.y;
    delete r.gridPos;
  }
  for(const r of unmatchedGridRows){
    delete r.x;
    delete r.y;
    delete r.gridPos;
  }
  run.info=run.info||{};
  run.info.placePreview={
    recId:place.recId||null,
    part:place.part,
    rev:place.rev,
    name:place.name,
    side,
    matched:matchedCount,
    unmatched:unmatchedCount
  };
  __set_pmapCache(null);
  if(typeof T!=="undefined")T.pos=null;
  return{ok:true,matched:matchedCount,unmatched:unmatchedCount,side};
}
function syncPlaceToCurrentRun(opts={}){
  const run=curRun();
  if(!run)return{ok:false,reason:"目前沒有可套用的分析回合"};
  const isPre=Boolean(run.info&&run.info.placePreview);
  if(!PLACE){
    if(isPre){
      clearPlacePreviewFromRun(run);
      AN_STORE.delete(run.rows);
      if(run.rows===S.rows){__set_F_SIG(null);__set_detGen(-1);recompute()}
      T.pos=null;
      if(T.ok&&typeof build3D==="function")build3D();
      else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
      if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
      updateLoadStates();
      saveRunsSoon();
    }
    return{ok:true,cleared:true};
  }
  const res=applyPlacePreviewToRun(run,PLACE);
  __set_LAST_PLACE_SYNC(res.ok?null:{runId:run.id,recId:PLACE.recId||null,reason:res.reason||""});
  if(res.ok){
    AN_STORE.delete(run.rows);
    if(run.rows===S.rows){__set_F_SIG(null);__set_detGen(-1);recompute()}
    T.pos=null;
    if(T.ok&&typeof build3D==="function")build3D();
    else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
    if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
    updateLoadStates();
    saveRunsSoon();
    if(opts.notify){
      const extra=res.unmatched?`（另 ${res.unmatched} 個焊墊無座標未繪出）`:"";
      toast(`已套用座標檔 ${PLACE.part} ${PLACE.rev} 檢視（${res.side} 面對應 ${res.matched} 個焊墊${extra}）`);
    }
  }else{
    if(isPre){
      clearPlacePreviewFromRun(run);
      T.pos=null;
      if(T.ok&&typeof build3D==="function")build3D();
      else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
      if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
      saveRunsSoon();
    }
    updateLoadStates();
    syncIdentityHints();
    if(opts.notify){
      toast(`座標檔未套用至目前回合：${res.reason}`);
    }
  }
  return res;
}


function vendorUI(){
  const v=$("#selVendor").value,isWideV=v==="lirong"||v==="zsf";
  $("#sideField").hidden=false;$("#placeRow").hidden=false;$("#vendorNote").hidden=!isWideV;
  if(v==="zsf")$("#vendorNote").textContent="振順豐格式每列是一個焊墊，Height(mm)1、Volume(mm)1…為絕對值。系統會依座標檔或開孔設定換算為體積 %、高度 µm、面積 %。缺開孔尺寸或鋼板厚度時將拒絕換算。";
  else $("#vendorNote").textContent="立榮格式每列是一個焊墊，Height(%)1、Volume(%)1…分別是第 1、2…片板。高度 % 依鋼板厚度換算；座標檔只提供元件中心，沒有實際焊墊座標時不產生位置推估。";
  placeShow();
  syncIdentityHints();
}


/* 量測面別：使用者選的優先；未選時依檔名（TOP／BOT），再不行由 unpivotWide 依座標檔推定 */
function impSideOpt(){const el=$("#selSide"),v=el.value;if((v==="TOP"||v==="BOT")&&el.dataset.auto!==v)return{side:v,sideSrc:"select"};const f=detectSide(IMP.name);return f?{side:f,sideSrc:"file"}:{side:""}}
/* 推定出的面別寫回下拉（只在未選時），使用者仍可改選 */
/* data-auto 記下系統填入的值：換檔時重新推定，不當成使用者的選擇 */
function fillImpSide(info){const el=$("#selSide");if(!el)return;const wasAuto=!!el.dataset.auto&&el.dataset.auto===el.value;
  if((!el.value||wasAuto)&&(info.sideSrc==="file"||info.sideSrc==="place")){el.value=info.side;el.dataset.auto=info.side;el.removeAttribute("aria-invalid");IMP.sideAuto={side:info.side,src:info.sideSrc,hits:info.sideHits}}
  else if(wasAuto&&!info.side){el.value="";delete el.dataset.auto}
  showSideAuto()}
/* 推定面別的提醒：留到使用者自己選面別或換檔為止 */
function showSideAuto(){const el=$("#selSide"),box=$("#selSideAuto");if(!el||!box)return;const a=IMP&&IMP.sideAuto&&el.value===IMP.sideAuto.side?IMP.sideAuto:null;
  el.classList.toggle("inferred",!!a);box.hidden=!a;
  box.innerHTML=a?`<b>系統推定為 ${a.side} 面</b>：${a.src==="place"?`受控座標檔 ${a.side} 面對得上 ${a.hits.n}/${a.hits.total} 個元件`:"檔名含 "+a.side}。請確認是否正確，錯了請改選。`:""}
function convertImp(keepMap){
  const v=$("#selVendor").value;IMP.conv=null;
  const wide=isWide(IMP.raw.head),hasMm=wide&&IMP.raw.head.some(h=>/\(mm\)/i.test(h));
  if(v==="zsf"||(wide&&hasMm)){
    if(v!=="zsf"){$("#selVendor").value="zsf";vendorUI();IMP.autoV=true}
    const res=unpivotWide(IMP.raw,{...impSideOpt(),place:!IMP.noPlace&&PLACE?PLACE.res:null,stencil:thkOk(impThk())?impThk():S.stencil,st:S});
    IMP.tab=res.tab;IMP.conv=res.info;fillImpSide(res.info);
  } else if(v==="lirong"||wide){
    if(v!=="lirong"){$("#selVendor").value="lirong";vendorUI();IMP.autoV=true}
    const res=unpivotWide(IMP.raw,{...impSideOpt(),place:!IMP.noPlace&&PLACE?PLACE.res:null,stencil:thkOk(impThk())?impThk():S.stencil});
    IMP.tab=res.tab;IMP.conv=res.info;fillImpSide(res.info);
  } else IMP.tab=IMP.raw;
  if(!keepMap){IMP.map=autoMap(IMP.tab.head);setOpts(guessOpts(IMP.tab.head,IMP.map))}}
function impName(){let s=IMP.name.replace(/\.(csv|txt|tsv|xlsx)$/i,"").replace(/[_\s]+$/,"");const sd=IMP.conv&&IMP.conv.side;if(sd&&!new RegExp(sd==="BOT"?"bot":"top","i").test(s))s+=" "+sd;return s}
let IMP_NEXT=null,IMPORT_FLOW_COMPLETE=false,IMPORT_FLOW_PHASE="",IMPORT_FLOW_RESULT="",IMPORT_FLOW_ERROR_TARGET=null; /* 開啟資料庫來源時帶入設定；匯入進度只呈現既有驗證結果 */
function startImport(text,name,tab0,bytes){IMPORT_FLOW_COMPLETE=false;IMPORT_FLOW_PHASE="parse";IMPORT_FLOW_RESULT="";if($("#impDoneBanner"))$("#impDoneBanner").hidden=true;clearImportValidationError();try{const raw=tab0||csvTable(text),nx=IMP_NEXT||{};IMP_NEXT=null;IMP={raw,name,bytes:bytes||new TextEncoder().encode(text),rec:nx.rec||null,noPlace:!!nx.noPlace,reimportOf:nx.reimportOf||null};convertImp(false);const tab=IMP.tab;profileOpts("auto");
    const ps=profiles(),hit=ps.findIndex(p=>Object.values(p.cols).every(c=>tab.head.includes(c)));if(hit>=0){$("#selProfile").value="u"+hit;applyProfile("u"+hit)}
    $("#inRunName").value=impName();$("#mapBox").hidden=false;$("#parseErr").textContent="";recFields();renderMap();IMPORT_FLOW_PHASE="";renderImportSourceSummary();updateImportWorkflow()}
  catch(e){$("#parseErr").textContent=e.message;$("#mapBox").hidden=true;IMP=null;IMPORT_FLOW_PHASE="";showImportValidationError(e.message,name==="貼上資料.csv"||name==="PHME 格式範例"?$("#pasteIn"):$("#fileIn"));updateImportWorkflow()}}
/* 批號、產品料號欄位：一般匯入為必填；從資料庫開啟時帶入且不可改；範例資料不需要 */
function recFields(){if(!IMP)return;const rec=IMP.rec,demo=IMP.demo;$("#recRow").hidden=!!demo;["inLot","inPart","inRev","inWorkOrder","inMeasuredDate","inSupplierWo","inOutsourceWo"].forEach(id=>{const el=$("#"+id);if(el)el.readOnly=!!rec});
  if(rec){$("#inLot").value=rec.lot||"";$("#inPart").value=rec.part;$("#inRev").value=rec.rev||"";$("#inWorkOrder").value=rec.work_order||rec.workOrder||"";$("#inMeasuredDate").value=rec.measured_date||rec.measuredDate||"";if($("#inSupplierWo"))$("#inSupplierWo").value=rec.supplierWo||"";if($("#inOutsourceWo"))$("#inOutsourceWo").value=rec.outsourceWo||""}
  else if(IMP.reimportOf){const o=IMP.reimportOf;$("#inLot").value=o.lot||"";$("#inPart").value=o.part||"";$("#inRev").value="";$("#inWorkOrder").value="";$("#inMeasuredDate").value="";if($("#inSupplierWo"))$("#inSupplierWo").value=o.supplierWo||"";if($("#inOutsourceWo"))$("#inOutsourceWo").value=o.outsourceWo||""}
  else{$("#inLot").value="";$("#inRev").value=PLACE?.rev||"";$("#inWorkOrder").value="";$("#inMeasuredDate").value="";if($("#inSupplierWo"))$("#inSupplierWo").value="";if($("#inOutsourceWo"))$("#inOutsourceWo").value="";if(!$("#inPart").value){$("#inPart").value=(PLACE&&PLACE.part)||""}}
  const thkSrc=rec||IMP.reimportOf;$("#inImpStencil").removeAttribute("aria-invalid");$("#inImpStencil").value=thkSrc&&thkOk(+thkSrc.stencil)?thkSrc.stencil:"";if(!demo)prefillImpThk();
  recPartNote()}
/* 料號已有預設規格時，以規格存檔時的鋼板厚度預填（仍可修改；不覆蓋使用者已填的值） */
let THK_SEQ=0;
async function prefillImpThk(){const el=$("#inImpStencil"),part=safeId($("#inPart").value),seq=++THK_SEQ;if(!el||el.value||!part)return;
  try{const def=(await RecDB.specsFor(part)).find(x=>x.isDefault);if(seq!==THK_SEQ||el.value||!def)return;const sp=await loadSpecRec(def);
    if(seq===THK_SEQ&&!el.value&&thkOk(sp.stencilRef)){el.value=sp.stencilRef;if(IMP&&IMP.conv&&IMP.conv.hPct)reconvertThk();updateImportWorkflow()}}catch(e){}}
function reconvertThk(){if(!IMP||!IMP.conv||!IMP.conv.hPct||!thkOk(impThk())||IMP.conv.thk===impThk())return;try{convertImp(true);previewImport()}catch(e){$("#parseErr").textContent=e.message}}
function recPartNote(){const n=$("#recNote");if(!IMP||IMP.demo){n.textContent="";return}if(IMP.rec){n.textContent=`來自資料庫的原始檔（${IMP.rec.user}，${fmtTime(IMP.rec.created)}），套用時不會重複存檔`;return}
  partHint("#inPart","#inPartHint");
  if(IMP.reimportOf){const o=IMP.reimportOf,p=safeId($("#inPart").value);n.innerHTML=`重新匯入舊紀錄 ${esc(o.lot||o.part)}：請選擇受控座標並填寫工單或日期；原始檔不變，舊紀錄保留`+(PLACE&&PLACE.part&&p&&p!==PLACE.part?`<br><span class="err">座標檔料號為 ${esc(PLACE.part)}，與量測料號不同</span>`:"");return}
  if(OFFLINE){n.textContent="離線版：套用後只在記憶體分析，不保存原始檔；產品料號與鋼板厚度必填，其餘選填。";syncIdentityHints();return}
  const p=safeId($("#inPart").value);n.innerHTML=PLACE&&PLACE.part&&p&&p!==PLACE.part?`<span class="err">座標檔料號為 ${esc(PLACE.part)}，與量測料號不同</span>`:`正式匯入會保存原始檔與受控座標引用；${recWhere()}`;
  syncIdentityHints()}
function renderPlaceChoices(){const box=$("#placeChoices");if(!box)return;
  const part=safeId($("#inPart")?.value||""),rev=($("#inRev")?.value||"").trim(),side=$("#selSide")?.value||"";
  const all=((typeof RecDB==="undefined"||!RecDB?null:RecDB.cache)||[]).filter(p=>p.kind==="place"&&p.lifecycle==="active"&&p.validation_source==="server_verified");
  const nextHtml=(!part||!rev||!side)
    ?`<span class="note">填好料號、版次與面別後，這裡列出符合的座標檔。</span>`
    :(rows=>{return rows.length?rows.map(p=>`<button type="button" data-pick-place="${esc(p.id)}">${esc(p.part)} ${esc(p.rev)} ${esc(p.side==="BOTH"?"TOP＋BOT":p.side)}${PLACE&&PLACE.recId===p.id?"（已選）":""}</button>`).join(""):`<span class="note">沒有符合 ${esc(part)} ${esc(rev)} ${esc(side)} 的有效座標檔。</span>`})(all.filter(p=>p.part===part&&p.rev===rev&&placeSideHolds(p.side,side)));
  if(box.dataset.renderedHtml===nextHtml)return;
  box.dataset.renderedHtml=nextHtml;
  box.innerHTML=nextHtml}
function syncIdentityHints(){const set=(id,msg)=>{const hint=$("#"+id+"Error"),el=$("#"+id);if(!hint||!el)return;
  if(!msg){if(hint.dataset.pair==="1"){hint.textContent="";hint.classList.remove("err");hint.dataset.pair="";el.removeAttribute("aria-invalid")}return}
  hint.dataset.pair="1";hint.classList.add("err");hint.textContent=msg;el.setAttribute("aria-invalid","true")};
  if(!PLACE){set("inPart","");set("inRev","");set("selSide","");renderPlaceChoices();return}
  const part=safeId($("#inPart")?.value||""),rev=($("#inRev")?.value||"").trim(),side=$("#selSide")?.value||"";
  set("inPart",part&&part!==PLACE.part?`與所選座標料號 ${PLACE.part} 不同`:"");
  set("inRev",rev&&rev!==PLACE.rev?`與所選座標版次 ${PLACE.rev} 不同`:"");
  set("selSide",side&&!placeSideHolds(PLACE.side,side)?`量測面不在座標面別 ${PLACE.side==="BOTH"?"TOP＋BOT":PLACE.side} 內`:"");
  renderPlaceChoices()}




/* 加工廠格式、面別、座標檔變更時，若已讀取檔案就重新轉換 */
function reconvert(){if(!IMP||!IMP.raw)return;try{convertImp(false);$("#inRunName").value=impName();$("#parseErr").textContent="";renderMap();renderImportSourceSummary();updateImportWorkflow()}catch(e){$("#parseErr").textContent=e.message;$("#mapBox").hidden=true;IMP=null;showImportValidationError(e.message);updateImportWorkflow()}}




/* 3D 示意網格警示：一鍵開啟座標檔庫，選取後套用至目前回合 */




async function saveControlledPlacement(fl,part,rev,side,unit){
  if(RecDB.mode!=="cloud")throw new Error("請先登入並連線到雲端資料庫");
  if(!RecDB.isAdmin){await RecDB.list();if(!RecDB.isAdmin)throw new Error("只有管理者可以上傳座標檔")}
  if(!part||!rev||!side||!unit)throw new Error("請填寫正式料號與版次，並選擇面別與單位");
  if(!/\.csv$/i.test(fl.name))throw new Error("目前受控上傳只接受 CSV 原始檔");
  const u8=new Uint8Array(await readBuf(fl)),tab=csvTable(decodeBytes(u8)),res=parsePlacement(tab,unit,side);
  const sizeErr=placeSizeErr(res.items,unit);if(sizeErr)throw new Error(sizeErr);
  const rec=await RecDB.create({kind:"place",part,rev,side,unit,name:safeId(fl.name),comps:res.items.length},u8);
  return{rec,tab,res,u8};
}
function applyProfile(v){const head=IMP.tab.head;
  if(v==="auto"){IMP.map=autoMap(head);setOpts(guessOpts(head,IMP.map))}
  else if(v==="phme"){IMP.map=autoMap(head);delete IMP.map.board;setOpts({offUnit:"pct",heightUnit:"um",volBasis:"aperture"})}
  else{const p=profiles()[+v.slice(1)],m={};Object.entries(p.cols).forEach(([k,n])=>{const i=head.indexOf(n);if(i>=0)m[k]=i});IMP.map=m;setOpts(p.opts)}}
function renderMap(){const{tab,map}=IMP,opts=['<option value="">（無）</option>',...tab.head.map((h,i)=>`<option value="${i}">${esc(h)}</option>`)].join("");
  $("#mapTbl").innerHTML=`<thead><tr><th>系統欄位</th><th>CSV 欄位</th><th>第一列的值</th></tr></thead><tbody>`+FIELDS.map(([k,lab])=>`<tr><td>${lab}</td><td><select data-k="${k}" id="map-${k}" aria-label="${lab} 對應欄位">${opts}</select></td><td class="mono note">${map[k]!=null?esc(tab.data[0][map[k]]):""}</td></tr>`).join("")+"</tbody>";
  FIELDS.forEach(([k])=>{const el=$("#map-"+k);el.value=map[k]!=null?String(map[k]):"";el.onchange=()=>{if(el.value==="")delete IMP.map[k];else IMP.map[k]=+el.value;renderMap()}});
  previewImport()}
function previewImport(){try{const{rows,metrics,info}=perfSpan("buildRows",()=>buildRows(IMP.tab,IMP.map,impOpts(),Math.max(2,+$("#inSub").value||5)));IMP.res={rows,metrics,info};IMP.err="";
    const warn=[];if(info.heightUnit==="unknown"&&IMP.map.height!=null)warn.push("來源未標示高度單位；請於欄位設定選擇 µm 或 mm，確認前不得套用分析");if(IMP.map.offx!=null&&$("#optOff").value==="pct"&&rows.some(r=>r.dimAssumed))warn.push("偏移為焊墊 % 但缺焊墊／開孔尺寸欄位，以 0.7 mm 換算");
    if(info.noBoardCol)warn.push(`沒有板號欄位：焊墊再次出現推定為新板；重測會被當成新的一片板，請提供板號欄`);
    if(info.duplicates>0)warn.push(`重複 ${info.duplicates} 筆，已保留最後一筆`);
    if(info.unparsed&&info.unparsed.length>0)warn.push(`${info.unparsed.length} 格數值無法解析`);
    if(info.ambiguousDate&&$("#optDateFmt").value==="auto")warn.push(`日期第三欄為年份且前兩欄 ≤12，無法自動判定 DMY 或 MDY，請手動選擇日期格式後再套用`);
    if(rows.some(r=>r.groupInferred))warn.push("無封裝／群組欄：群組為推定（以位號為群組）");
    let conv="";const cv=IMP.conv;
    if(cv){const pl=cv.place,vNameAuto=cv.isZsf?"振順豐（絕對值橫排）":"立榮（各板橫排）",vNameManual=cv.isZsf?"振順豐（絕對值橫排）":"立榮";
      conv=`<b>${IMP.autoV?`偵測到${vNameAuto}格式，已自動切換：`:`${vNameManual}格式已轉換：`}</b>${cv.boards} 片板 × ${cv.pads.toLocaleString()} 個焊墊（${cv.comps} 個元件）${cv.side?(cv.sideSrc==="place"?`，面別依座標檔推定為 ${cv.side}（${cv.sideHits.n}/${cv.sideHits.total} 個元件對得上），請確認`:cv.sideSrc==="file"?`，${cv.side} 面（依檔名判定）`:`，${cv.side} 面`):"，面別未知（檔名沒有 TOP／BOT，請在上方選擇）"}${cv.fig?`，${cv.fig} 個子板`:""}${cv.hPct?`；高度 % 以鋼板厚度 ${cv.thk} µm 換算`:""}`
        +(pl?(pl.pending?"；面別未選，尚未對應座標":`；座標檔對應 ${pl.matched}/${cv.comps} 個元件（只有元件中心，無焊墊座標）`):"；尚未選取受控座標檔")+"<br>";
      if(cv.shifted)warn.push(`${cv.shifted} 列的焊墊編號錯放在第 1 片板的高度欄（PAD ID 空白），已取回焊墊編號，這些焊墊的第 1 片板視為未量測`);
      if(pl&&pl.missing.length)warn.push(`座標檔找不到 ${pl.missing.length} 個位號：${pl.missing.join("、")}（匯入時須確認；位置分析不使用）`);
      if(pl&&pl.other.length)warn.push(`${pl.other.length} 個位號在座標檔屬於另一面（${pl.other.slice(0,6).join("、")}${pl.other.length>6?"…":""}），請確認面別是否選對`);
    } else if(info.place){
      const pl=info.place;
      conv=`<b>座標檔已套用</b>：對應 ${pl.matched} 個位號${pl.unmatched?`、未對應 ${pl.unmatched} 個位號（${pl.missing.slice(0,10).join("、")}）`:""}`+"<br>";
      if(pl.duplicates&&pl.duplicates.length)warn.push(`座標檔有重複位號：已取第一筆，忽略 ${pl.duplicates.map(d=>`${d.ref}(${d.x},${d.y})`).slice(0,5).join("、")}`);
    }
    const r0=rows[0];
    $("#mapPrev").innerHTML=conv+`預覽：${rows.length.toLocaleString()} 筆、${info.boards} 片板、${info.pads} 個焊墊位置${info.panels?`（${info.panels} 個拼板 × ${info.figures} 子板）`:""}；量測項目 ${metrics.map(k=>METRICS[k].short).join("、")}${info.factors.length?`；參數欄位 ${info.factors.map(k=>FACT[k].label).join("、")}`:""}${info.stroke?"；含刮刀方向":""}${info.ts?"；已依日期時間排序":""}`
      +`<br>第一筆換算後：板 ${esc(r0.board)}、焊墊 ${esc(r0.pad)}${r0.offx!=null?`、X 偏移 ${r0.offx} µm`:""}${r0.offy!=null?`、Y 偏移 ${r0.offy} µm`:""}${r0.height!=null?`、高度 ${r0.height}${info.heightUnit==="unknown"?"（單位未確認）":" µm"}`:""}${r0.volume!=null?`、體積 ${r0.volume}%`:""}`
      +(warn.length?`<br><span class="err">${warn.join("；")}</span>`:"");
    $("#btnApply").disabled=Boolean(info.ambiguousDate&&$("#optDateFmt").value==="auto"||info.heightUnit==="unknown"&&IMP.map.height!=null);updateImportWorkflow()}
  catch(e){IMP.res=null;IMP.err=e.message;$("#mapPrev").innerHTML=`<span class="err">${esc(e.message)}</span>`;$("#btnApply").disabled=true;updateImportWorkflow()}}
function clearImportValidationError(){const box=$("#impValidationSummary");if(!box)return;box.hidden=true;box.querySelector("[data-import-error]").textContent="";box.querySelector("[data-import-error-jump]").hidden=true;IMPORT_FLOW_ERROR_TARGET=null}
function showImportValidationError(message,target=document.activeElement){const box=$("#impValidationSummary");if(!box||!message)return;box.querySelector("[data-import-error]").textContent=String(message);const jump=box.querySelector("[data-import-error-jump]");IMPORT_FLOW_ERROR_TARGET=target&&target!==document.body?target:null;jump.hidden=!IMPORT_FLOW_ERROR_TARGET;box.hidden=false;box.focus()}
function clearImportFieldErrors(onlyId){(onlyId?[onlyId]:["inPart","inRev","inWorkOrder","inMeasuredDate","inImpStencil","selSide","btnSelectPlace"]).forEach(id=>{const el=$("#"+id),hint=$("#"+id+"Error");if(el)el.removeAttribute("aria-invalid");if(hint){hint.textContent="";hint.classList.remove("err")}})}
function showImportFieldError(id,message){const el=$("#"+id),hint=$("#"+id+"Error");if(el)el.setAttribute("aria-invalid","true");if(hint){hint.textContent=message;hint.classList.add("err")}}
function importSearchMatch(record,query){const q=String(query||"").trim().toLowerCase();return !q||[record.lot,record.part,record.rev,record.workOrder,record.work_order,record.measuredDate,record.measured_date,record.supplierWo,record.outsourceWo,record.name,record.user,record.note].some(v=>String(v||"").toLowerCase().includes(q))}
function renderImportSourceSummary(){const box=$("#impSourceSummary");if(!box)return;const current=IMP,source=current&&(current.rec||current.reimportOf);if(!current||!current.raw){box.hidden=true;box.innerHTML="";return}
  const file=source?.name||current.name||"未命名檔案",fingerprint=source?.sha256?"SHA-256 "+String(source.sha256)+"（資料庫來源）":"伺服器指紋會在保存時建立並驗證";
  const placeId=source&&(source.placeId||source.place_id),place=current.reimportOf?
    (placeId?"原紀錄座標引用 "+placeId:"原紀錄未記錄座標引用")+"；"+(PLACE?.recId?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（本次重新受控匯入使用）":"本次尚未選取受控座標檔"):
    placeId?(PLACE?.recId===placeId?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（已載入原引用）":"來源紀錄有座標引用，但原檔目前未載入或無法驗證；不套用目前選取座標"):source?"原紀錄未記錄座標引用；不套用目前選取座標":PLACE?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（目前選取）":"尚未選取受控座標檔";
  const identity=source?[source.lot?"批號 "+source.lot:"",source.part?"料號 "+source.part:"",source.rev?"版次 "+source.rev:"",source.side?source.side+" 面":""].filter(Boolean).join("｜")||"歷史資料來源":"料號 "+($("#inPart")?.value||"待填")+"｜版次 "+($("#inRev")?.value||"待填");
  const lifecycle=source?(source.lifecycle==="active"?"有效":source.lifecycle==="pending_review"?"待管理者判定":source.lifecycle==="superseded"?"已被修正":source.lifecycle==="offline"?"離線・未存檔":"舊資料・未受控"):"尚未保存";
  const historicalSpec=source?"未保存歷史規格版本 ID／指紋，原始規格來源未知。":"尚未形成歷史規格快照。";
  box.innerHTML="<b>來源與資料脈絡</b><dl class=\"imp-source-grid\"><dt>紀錄識別</dt><dd>"+esc(identity)+"｜"+esc(lifecycle)+"</dd><dt>原始檔</dt><dd>"+esc(file)+"</dd><dt>檔案指紋</dt><dd>"+esc(fingerprint)+"</dd><dt>座標引用</dt><dd>"+esc(place)+"</dd><dt>歷史規格</dt><dd>"+esc(historicalSpec)+"</dd><dt>本次規格</dt><dd>套用時依現有規則查詢；結果另見「錫膏印刷規格設定」，不代表歷史原值。</dd></dl>";box.hidden=false}
function updateImportWorkflow(){
  const root=$("#impFlowSteps"),summary=$("#impFlowStatus");
  if(!root||!summary)return;
  const I=IMP,demo=!!(I&&I.demo),record=I&&I.rec,part=($("#inPart")?.value||"").trim(),rev=($("#inRev")?.value||"").trim(),
    wo=($("#inWorkOrder")?.value||"").trim(),date=$("#inMeasuredDate")?.value||"",
    side=((I&&I.conv&&I.conv.side)||$("#selSide")?.value||"").toUpperCase(),
    thickness=Number($("#inImpStencil")?.value),thicknessReady=demo||Number.isFinite(thickness)&&thickness>=30&&thickness<=300,
    placeReady=OFFLINE||!!record||!!(PLACE&&PLACE.recId&&PLACE.part===part&&PLACE.rev===rev&&PLACE.res?.items?.some(x=>x.side===side)),
    sideReady=OFFLINE||!!record||["TOP","BOT"].includes(side),identityReady=demo||!!record||(OFFLINE?!!part:!!(part&&rev&&(wo||date))),
    cloudReady=OFFLINE||demo||!!record||RecDB.mode==="cloud",fileReady=!!(I&&I.raw&&I.tab),
    previewReady=!!(I&&I.res&&!$("#mapBox").hidden),heightUnitReady=!(I&&I.map&&I.map.height!=null)||!!(I.res&&I.res.info.heightUnit!=="unknown"),metadataReady=identityReady&&sideReady&&thicknessReady,
    applyReady=previewReady&&heightUnitReady&&metadataReady&&placeReady&&cloudReady&&!$("#btnApply").disabled;
  const set=(key,state,message)=>{const el=root.querySelector('[data-flow-step="'+key+'"]');if(!el)return;el.dataset.state=state;el.querySelector("[data-flow-state]").textContent=message};
  if(IMPORT_FLOW_COMPLETE){["file","metadata","apply"].forEach(key=>set(key,"done","已完成"));summary.textContent=IMPORT_FLOW_RESULT||"匯入資料已完成。";return}
  const parseError=$("#parseErr")?.textContent||"",previewError=I&&I.err||"",previewWarning=$("#mapPrev")?.querySelector(".err")?.textContent||"";
  set("file",parseError?"error":fileReady?"done":IMPORT_FLOW_PHASE==="read"?"current":"pending",
    IMPORT_FLOW_PHASE==="read"?"正在讀取與解析檔案…":fileReady?"已讀取 "+(I.name||"資料")+"（"+($("#selVendor")?.selectedOptions?.[0]?.textContent||"")+(side?" · "+side+" 面":"")+"）":parseError?"檔案無法讀取，請更換檔案或修正格式":"選擇或拖放量測資料檔");
  const placeText=record?"沿用來源座標":OFFLINE?"離線不需座標":placeReady?"受控座標已就緒":"待選取符合料號、版次與面別的座標";
  const metadataMessage=demo?"範例資料不需正式中繼資料":!heightUnitReady?"來源未標示高度單位；請於「進階設定」選擇 µm 或 mm":!identityReady?(OFFLINE?"請填產品料號":"請填產品料號、版次，以及製令工單或量測日期"):
    !sideReady?"請選擇量測面別":!thicknessReady?"請確認鋼板厚度（30–300 µm）":!placeReady?placeText:
      record?"沿用資料庫紀錄的產品資訊":OFFLINE?"產品料號與鋼板厚度已填":"座標與料號資訊已就緒";
  set("metadata",(metadataReady&&placeReady&&heightUnitReady)?"done":fileReady?"current":"pending",metadataMessage);
  const note=$("#recNote")?.querySelector(".err")?.textContent||"",pending=record&&record.lifecycle==="pending_review",
    state=IMPORT_FLOW_PHASE==="apply"?"current":previewError?"error":note||pending||(!cloudReady&&!demo&&!record)?"attention":applyReady?"current":"pending",
    message=IMPORT_FLOW_PHASE==="apply"?"正在依既有規則驗證與保存…":previewError?previewError:note||(OFFLINE&&applyReady?"可套用；資料只在記憶體分析，不會存檔":"")||
      (pending?"待判定紀錄不能套用至正式分析":!cloudReady&&!demo&&!record?"正式匯入需登入並連線至雲端資料庫":
        applyReady?"可套用（"+I.res.rows.length.toLocaleString()+" 筆）；系統仍會執行正式驗證":"完成前置步驟後即可套用");
  set("apply",state,message);
  summary.textContent=IMPORT_FLOW_PHASE==="read"?"正在讀取資料檔；完成後會顯示預覽與套用。":
    IMPORT_FLOW_PHASE==="apply"?"正在依既有規則驗證並保存，請稍候。":
      note?"需要修正："+note:parseError?"需要修正："+parseError:previewError?"需要修正："+previewError:
        !cloudReady&&!demo&&!record?"正式匯入需登入並連線至雲端資料庫。":
          previewReady?"請確認摘要後按「套用匯入」；必要時可展開進階設定。":"請依序完成 3 個步驟；套用時會再執行正式驗證。";
}

const impFlowHost=$("#boxPickImport")||$("#impFlowSteps")?.closest(".card");





/* 匯入：鋼板厚度必填（不再預設）；高度 % 依「套用當下」填寫的厚度換算 */
const impThk=()=>parseNumInput(($("#inImpStencil")||{}).value)??NaN;
const thkOk=t=>isFinite(t)&&t>=30&&t<=300;
/* 新回合的設定：料號有預設版就套用；沒有就鎖定到使用者定義並儲存為止 */
function newRunCfg(thk,ps){const c=snapCfg();c.stencil=thk;c.specDraft=null;
  if(ps){const st=partSpecToState(ps.spec,thk);Object.assign(c,{specSrc:"part",specs:st.specs,htol:st.htol,specsG:st.specsG,partSpec:partSpecInfo(ps.rec,ps.spec,st.groups)})}
  else Object.assign(c,{specSrc:"none",partSpec:null,specsG:null});return c}






function readImportFile(fl){IMPORT_FLOW_PHASE="read";updateImportWorkflow();busy(true,`正在讀取 ${fl.name}…`);const fail=er=>{busy(false);IMPORT_FLOW_PHASE="";$("#parseErr").textContent="無法讀取檔案："+er.message;$("#mapBox").hidden=true;showImportValidationError($("#parseErr").textContent,$("#fileIn"));updateImportWorkflow()};
  if(/\.xls$/i.test(fl.name))return fail(new Error("舊版 Excel（.xls）不支援，請在 Excel 另存為 .xlsx 或 CSV"));
  if(/\.xlsx$/i.test(fl.name))return readBuf(fl).then(b=>{const raw=new Uint8Array(b.slice(0));return xlsxTable(b).then(x=>runBusy(`正在解析 ${fl.name}…`,()=>{startImport("",fl.name,x.tab,raw);if(x.note)toast(x.note)}))}).catch(fail);
  readBuf(fl).then(b=>runBusy(`正在解析 ${fl.name}…`,()=>startImport(decodeBytes(b),fl.name,null,new Uint8Array(b)))).catch(fail)}
function readText(fl){return readBuf(fl).then(decodeBytes)}
function readBuf(fl){if(fl.arrayBuffer)return fl.arrayBuffer();return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsArrayBuffer(fl)})}
const drop=$("#drop");
function __set_IMP(v){IMP=v;return v}
function __set_PLACE(v){PLACE=v;return v}
function __set_IMP_NEXT(v){IMP_NEXT=v;return v}
function __set_IMPORT_FLOW_COMPLETE(v){IMPORT_FLOW_COMPLETE=v;return v}
function __set_IMPORT_FLOW_PHASE(v){IMPORT_FLOW_PHASE=v;return v}
function __set_IMPORT_FLOW_RESULT(v){IMPORT_FLOW_RESULT=v;return v}
export { DEF_ZONES, IMP, IMPORT_FLOW_COMPLETE, IMPORT_FLOW_ERROR_TARGET, IMPORT_FLOW_PHASE, IMPORT_FLOW_RESULT, IMP_NEXT, PLACE, PLACE_MAX_MM, PLACE_SPAN_MIN_MM, RUN_NOTE, SPEC_GL, SPEC_Q, SPEC_ROWS, THK_SEQ, X, XLSX_ENTRY_MAX, XLSX_LIM, XLSX_TOTAL_MAX, __set_IMP, __set_IMPORT_FLOW_COMPLETE, __set_IMPORT_FLOW_PHASE, __set_IMPORT_FLOW_RESULT, __set_IMP_NEXT, __set_PLACE, addRun, applyPlacePreviewToRun, applyProfile, askConfirm, askDiscard, canApplyPlacePreview, clearImportFieldErrors, clearImportValidationError, clearPlacePreviewFromRun, clearRuns, clone, closeConfirmModal, closeModal, colIdx, convertImp, curRun, decodeBytes, defaultSpecFor, savedSpecFor, deleteSpecVersion, detectSide, drop, esc, exportSpecVersion, fillImpSide, gotoSpecCard, impFlowHost, impName, impOpts, impSideOpt, impThk, importSearchMatch, inflateCapped, initRuns, loadSample, loadSpecRec, newRunCfg, openConfirmModal, openModal, parsePlacement, partSpecInfo, placeLoad, placeSave, placeShow, placeSizeErr, placeUnitWarn, prefillImpThk, previewImport, profileOpts, profiles, purgeLegacyData, r0, readBuf, readImportFile, readText, recFields, recPartNote, reconvert, reconvertThk, renderImportSourceSummary, renderMap, renderPlaceChoices, renderRuns, renderSpecTbl, renderSpecVers, resolvePlaceSideForRun, runHasAppliedPlace, runHasGridPos, runHeightUnit, runMetrics, runPart, runState, runTargetSide, sampleCfg, saveControlledPlacement, savePartSpec, saveProfiles, saveRunsSoon, setOpts, showImportFieldError, showImportValidationError, showSideAuto, snapCfg, specBase, specCanDel, specDetach, specDirty, specDraft, specEdit, specFieldErr, specView, specWinErr, startImport, switchRun, syncIdentityHints, syncPlaceToCurrentRun, thkOk, toast, unpivotWide, unzipEntries, updateImportWorkflow, useSpec, vendorUI, withHpct, xlDate, xlsxTable, xlsxTotal, xmlDoc };
