/* ui/records-db.mjs */
import { partSpecBodyCheck } from "../core/core.mjs";
import { apiJson, fetchRecordFile, jsonBody, postRecord, sha256Hex } from "../infra/record-api.mjs";
import { deepClean } from "../next/boot-share.mjs";

/* ---------- 量測紀錄與座標檔資料庫：網站版存在雲端（/api/records，登入者共用）；claude.ai 與本機檔案存在這台電腦的瀏覽器 ---------- */
/* 原始檔只能新增或刪除，不能修改；每筆記錄上傳者、時間與檔案指紋（SHA-256），可隨時驗證檔案與上傳時相同 */
/* 品質快照驗證（與 lib/records-core.mjs checkMeta 同規則）：壞值回 null，不零填假快照；null／未提供＝沒有快照 */
function qualitySnapshotOf(q){if(!q||typeof q!=="object"||Array.isArray(q)||typeof q.yieldPct!=="number"||!Number.isFinite(q.yieldPct)||q.yieldPct<0||q.yieldPct>100||!Number.isInteger(q.defects)||q.defects<0||typeof q.cpkMean!=="number"||!Number.isFinite(q.cpkMean)||typeof q.topDefect!=="string")return null;
  return{yieldPct:Math.round(q.yieldPct*10)/10,defects:q.defects,cpkMean:Math.round(q.cpkMean*100)/100,topDefect:String(q.topDefect).replace(/[<>"'`&\u0000-\u001f\u007f]/g,"").trim().slice(0,32)}}
function recCheck(m){const c=(v,n)=>String(v??"").replace(/[<>"'`&\u0000-\u001f\u007f]/g,"").trim().slice(0,n);const o={...m,part:c(m.part,64),name:c(m.name,200),supplierWo:c(m.supplierWo,64),outsourceWo:c(m.outsourceWo,64)};
  if(!o.part)return{error:"請填寫產品料號"};
  if(m.kind==="spi"){
    o.lot=c(m.lot,64);o.rev=c(m.rev,32);o.workOrder=c(m.workOrder,64);o.measuredDate=c(m.measuredDate,10);
    if(!o.rev||!o.workOrder&&!o.measuredDate)return{error:"請填寫正式版次，以及製令工單或量測日期"};
    if(!/^[A-Za-z0-9_-]{22}$/.test(m.placeId||""))return{error:"請選擇受控座標檔"};
    if(m.qualitySnapshot==null)delete o.qualitySnapshot;else{const q=qualitySnapshotOf(m.qualitySnapshot);if(!q)return{error:"品質快照（qualitySnapshot）格式不正確"};o.qualitySnapshot=q}
    if(/^[A-Za-z0-9_-]{22}$/.test(m.sourceLegacyId||""))o.sourceLegacyId=m.sourceLegacyId;
  }else if(m.kind==="spec"){
    o.name=o.name||"料號規格.json";o.note=c(m.note,200);o.basedOn=/^[A-Za-z0-9_-]{22}$/.test(m.basedOn||"")?m.basedOn:"";o.makeDefault=Boolean(m.makeDefault);
  }else if(m.kind==="layout"){
    o.rev=c(m.rev,32);if(!o.rev)return{error:"請填寫版次"};
    o.side=m.side==="TOP"||m.side==="BOT"?m.side:"";if(!o.side)return{error:"請選擇面別（TOP 或 BOT）"};
    o.layer=["paste","copper","outline"].includes(m.layer)?m.layer:"";if(!o.layer)return{error:"請選擇圖層"};
  }else{
    o.rev=c(m.rev,32);if(!o.rev)return{error:"請填寫座標檔版本"};
    o.side=["TOP","BOT","BOTH"].includes(m.side)?m.side:"";
    o.comps=Number.isFinite(+m.comps)&&+m.comps>=0?Math.floor(+m.comps):0;
    o.unit=["mil","mm","inch"].includes(m.unit)?m.unit:"";
    o.isDefault=Boolean(m.isDefault);
  }
  return{meta:o}}
/* 這台瀏覽器的舊資料：IndexedDB「spi-records」，只讀（新紀錄一律存雲端） */
const LocalRec={db:null,
  open(){if(this.db)return this.db;this.db=new Promise((ok,no)=>{if(!window.indexedDB)return no(new Error("這個瀏覽器無法保存資料庫（可能是無痕模式）"));const q=indexedDB.open("spi-records",1);
    q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore("files");d.createObjectStore("meta",{keyPath:"id"});d.createObjectStore("log",{autoIncrement:true})};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error||new Error("無法開啟資料庫"))});return this.db},
  async tx(stores,mode,fn){const d=await this.open();return new Promise((ok,no)=>{const t=d.transaction(stores,mode);let out;Promise.resolve(fn(t)).then(v=>out=v,no);t.oncomplete=()=>ok(out);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error||new Error("資料庫寫入失敗"))})},
  req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
  async index(){return this.tx(["meta"],"readonly",t=>this.req(t.objectStore("meta").getAll()))},
  async get(id){return this.tx(["files"],"readonly",t=>this.req(t.objectStore("files").get(id)))}};
function recordView(r){let meta={};try{meta=typeof r.meta==="string"?JSON.parse(r.meta):r.meta||{}}catch(e){/* 欄位損毀：以空白顯示，紀錄本身仍可開啟 */}
  let unmatched=[];try{unmatched=typeof r.unmatched_refs==="string"?JSON.parse(r.unmatched_refs):r.unmatchedRefs||[]}catch(e){/* 同上 */}
  return{...r,meta,placeId:r.placeId||r.place_id||"",workOrder:r.workOrder||r.work_order||"",measuredDate:r.measuredDate||r.measured_date||"",supplierWo:r.supplierWo||meta.supplierWo||"",outsourceWo:r.outsourceWo||meta.outsourceWo||"",note:r.note??meta.note??"",unit:r.unit||meta.unit||"",comps:r.comps||meta.comps||0,boards:r.boards||meta.boards||0,pads:r.pads||meta.pads||0,layer:r.layer||meta.layer||"",flashes:r.flashes??meta.flashes??0,regions:r.regions??meta.regions??0,draws:r.draws??meta.draws??0,layoutProof:Array.isArray(meta.layoutProof)?meta.layoutProof:[],qualitySnapshot:qualitySnapshotOf(r.qualitySnapshot||meta.qualitySnapshot),unmatchedRefs:unmatched,placeProof:meta.placeProof&&typeof meta.placeProof==="object"?meta.placeProof:null,specProof:meta.specProof&&typeof meta.specProof==="object"?meta.specProof:null,sourceLegacyId:r.sourceLegacyId||meta.sourceLegacyId||""}}
/* 記錄庫連線：mode 由登入狀態決定（engine.recordsDb），沒登入時不送出任何請求 */
const RecDB={mode:"local",me:"本機",isAdmin:false,ready:null,
  jfetch(url,opt){return apiJson((u,o)=>fetch(u,o),url,opt)},
  async cloud(){await this.ready;if(this.mode!=="cloud")throw new Error("需要登入雲端資料庫；這台瀏覽器的舊資料僅供查閱")},
  async patch(data){await this.cloud();return this.jfetch("/api/records",jsonBody("PATCH",data))},
  /* 權限以伺服器為準：每次登錄前重新確認，不用畫面上次記住的值 */
  async checkAdmin(){await this.cloud();const j=await this.jfetch("/api/records?counts=1");this.me=j.me||this.me;this.isAdmin=!!j.isAdmin;return this.isAdmin},
  async create(meta,bytes){await this.cloud();
    if(!(bytes instanceof Uint8Array)&&!(bytes instanceof ArrayBuffer))throw new Error("未提供原始檔位元組，已停止儲存");
    const u8=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes),chk=recCheck(meta);if(chk.error)throw new Error(chk.error);
    if(chk.meta.kind==="spec"){const sc=partSpecBodyCheck(u8,chk.meta);if(sc.error)throw new Error(sc.error)}
    return deepClean(recordView(await postRecord((u,o)=>fetch(u,o),chk.meta,u8)))},
  /* 取回原始檔並重新計算指紋；ok＝與上傳時記錄的指紋相同 */
  async get(rec){await this.cloud();return fetchRecordFile((u,o)=>fetch(u,o),rec)},
  async del(id){await this.cloud();return this.jfetch("/api/records?id="+encodeURIComponent(id),{method:"DELETE"})},
  /* 板面圖檔：依料號、版次、面別列出有效檔（新到舊） */
  async layoutsFor(part,rev,side){await this.ready;if(this.mode!=="cloud"||!part)return[];
    const j=await this.jfetch(`/api/records?layouts_for=${encodeURIComponent(part)}&rev=${encodeURIComponent(rev||"")}&side=${encodeURIComponent(side||"")}`);this.isAdmin=!!j.isAdmin;
    return(j.layouts||[]).map(r=>deepClean(recordView(r)))},
  async updateMeta(id,patch){return this.patch({action:"update_meta",id,...patch})},
  async manage(id,action,targetId,details={}){return this.patch({id,action,targetId,...details})},
  async batchDelete(ids){await this.cloud();return this.jfetch("/api/records/batch-delete",jsonBody("POST",{ids}))},
  async auditDel(seq){await this.cloud();return this.jfetch("/api/records?audit_seq="+encodeURIComponent(seq),{method:"DELETE"})},
  async audit(before){await this.cloud();const j=await this.jfetch("/api/records?audit=1"+(before!=null&&before!==""?"&before="+encodeURIComponent(before):""));
    const entries=(j.entries||[]).map(x=>deepClean(x));entries.hasMore=j.hasMore===true;entries.next=entries.hasMore&&j.next!=null?j.next:null;return entries}};
/* 下載原始檔（位元組不變）：claude.ai 用平台下載；一般瀏覽器直接下載 */
async function saveBytes(filename,u8){const d=window.claude&&await window.claude.use("downloads").catch(()=>null);
  if(d){await d.save({filename,data:new Blob([u8])});return}
  const url=URL.createObjectURL(new Blob([u8],{type:"application/octet-stream"})),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}

/* 報告的來源追溯：只列出有值的欄位 */
function srcLine(s){return[s.lot&&"批號 "+s.lot,s.part&&"產品料號 "+s.part,s.supplierWo&&"廠商工單 "+s.supplierWo,s.outsourceWo&&"委外工單 "+s.outsourceWo,s.side&&s.side+" 面",s.id&&"紀錄 "+s.id].filter(Boolean).join("｜")}
/* 管理者帳號：讀取與授予／撤銷（現行版與新版面共用） */
async function adminUsersList(){const j=await RecDB.jfetch("/api/admin/users");if(!Array.isArray(j.users))throw new Error("管理者清單格式不正確");return j.users}
async function setAdminRole(user,isAdmin){return RecDB.jfetch("/api/admin/users",jsonBody("PATCH",{user,isAdmin:!!isAdmin}))}
/* 板面圖檔批次存入前的檢查（現行版登錄表單與新版面記錄庫共用）：ready 為已解析且選了圖層的檔案；回傳錯誤文字，沒有問題回 "" */
function layoutQueueError(ready){
  if(!ready.length)return"請為每個有效圖檔指定圖層（錫膏／銅箔／板框）";
  const dupLayers=ready.map(x=>x.layer);
  if(new Set(dupLayers).size!==dupLayers.length)return"佇列中每個圖層最多只能有一份檔案";
  for(const it of ready){
    if(it.layer!=="outline"&&!it.parsed.padCount)return`${it.file.name} 沒有焊墊，不能選錫膏層或銅箔層`;
    if(it.layer==="outline"&&!it.parsed.draws.length)return`${it.file.name} 沒有板框線段，不能選板框`;
  }
  return"";
}
/* 「修正既有」可取代的對象：同料號、版次、面別的其他有效量測紀錄（現行版與新版面共用） */
function correctionChoices(all,rec){return(all||[]).filter(x=>x.kind==="spi"&&x.lifecycle==="active"&&x.part===rec.part&&x.rev===rec.rev&&x.side===rec.side&&x.id!==rec.id)}
function upLayInfoText(p){if(!p)return"";if(p.error)return"";
  const b=p.bbox,size=b?`範圍 ${(b[2]-b[0]).toFixed(1)} × ${(b[3]-b[1]).toFixed(1)} mm`:"";
  const n=p.padCount?`${p.padCount.toLocaleString("zh-Hant")} 個焊墊`:`${p.draws.length.toLocaleString("zh-Hant")} 條線段`;
  return[n,size,`單位 ${p.unit}`,...p.warnings].filter(Boolean).join("，")}
export { adminUsersList, setAdminRole, correctionChoices, layoutQueueError, LocalRec, RecDB, recCheck, recordView, saveBytes, sha256Hex, srcLine, upLayInfoText };
