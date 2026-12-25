/* ui/records-db.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEFECTS, GERBER, LAYOUT_LAYER_NAME, S, buildLayoutInfo, classify, layoutStatusText, partSpecBodyCheck, safeId } from "../core/core.mjs";
import { renderIssues } from "../render/issues.mjs";
import { PICKER_TAB, RETURN_TAB_AFTER_UPLOAD, __set_RETURN_TAB_AFTER_UPLOAD, openLayoutUploadDialog, recToast, setRecProgress, switchPickerTab } from "../render/problem-map.mjs";
import { T, build3D } from "../render/view3d.mjs";
import { deepClean } from "../next/boot-share.mjs";
import { PLACE, closeConfirmModal, closeModal, curRun, esc, openConfirmModal, readBuf, toast } from "./data-import.mjs";
import { $ } from "../next/dom.mjs";
import { REC_SPECS, measurementLink, openRecDeleteModal, openRecPickerModal, refreshPartList, renderRecPicker } from "./place-proof.mjs";
import { recompute } from "../next/shell.mjs";
/* ---------- 量測紀錄與座標檔資料庫：網站版存在雲端（/api/records，登入者共用）；claude.ai 與本機檔案存在這台電腦的瀏覽器 ---------- */
/* 原始檔只能新增或刪除，不能修改；每筆記錄上傳者、時間與檔案指紋（SHA-256），可隨時驗證檔案與上傳時相同 */
async function sha256Hex(u8){try{if(window.crypto&&crypto.subtle){const h=await crypto.subtle.digest("SHA-256",u8);return[...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,"0")).join("")}}catch(e){}return sha256js(u8)}
/* 瀏覽器不支援內建 SHA-256 時（例如非安全連線）使用的 JS 版本，結果相同 */
function sha256js(d){const K=[],H=[];let n=2,c=0;const fr=x=>(x-Math.floor(x))*4294967296|0;
  while(c<64){let p=true;for(let i=2;i*i<=n;i++)if(n%i===0){p=false;break}if(p){if(c<8)H[c]=fr(Math.pow(n,1/2));K[c]=fr(Math.pow(n,1/3));c++}n++}
  const l=d.length,bl=((l+9+63)>>6)<<6,b=new Uint8Array(bl);b.set(d);b[l]=0x80;const dv=new DataView(b.buffer);dv.setUint32(bl-4,(l*8)>>>0);dv.setUint32(bl-8,Math.floor(l/536870912));const w=new Int32Array(64);
  for(let o=0;o<bl;o+=64){for(let i=0;i<16;i++)w[i]=dv.getInt32(o+i*4);
    for(let i=16;i<64;i++){const a=w[i-15],e=w[i-2],s0=(a>>>7|a<<25)^(a>>>18|a<<14)^(a>>>3),s1=(e>>>17|e<<15)^(e>>>19|e<<13)^(e>>>10);w[i]=w[i-16]+s0+w[i-7]+s1|0}
    let[A,B,C,D,E,F,G,J]=H;
    for(let i=0;i<64;i++){const S1=(E>>>6|E<<26)^(E>>>11|E<<21)^(E>>>25|E<<7),t1=J+S1+(E&F^~E&G)+K[i]+w[i]|0,S0=(A>>>2|A<<30)^(A>>>13|A<<19)^(A>>>22|A<<10),t2=S0+(A&B^A&C^B&C)|0;J=G;G=F;F=E;E=D+t1|0;D=C;C=B;B=A;A=t1+t2|0}
    H[0]=H[0]+A|0;H[1]=H[1]+B|0;H[2]=H[2]+C|0;H[3]=H[3]+D|0;H[4]=H[4]+E|0;H[5]=H[5]+F|0;H[6]=H[6]+G|0;H[7]=H[7]+J|0}
  return H.map(x=>(x>>>0).toString(16).padStart(8,"0")).join("")}
async function gzipBytes(u8){return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer())}
async function gunzipBytes(buf,max=100*1048576,expectedBytes=0){
  const isCoarse = window.matchMedia && window.matchMedia("(pointer:coarse)").matches && window.innerWidth <= 1180;
  if(isCoarse && expectedBytes > 50*1048576) throw new Error("此檔案過大（超過 50 MB），請用桌機開啟");
  const rd=new Response(buf).body.pipeThrough(new DecompressionStream("gzip")).getReader();
  const limit = Math.min(max, expectedBytes ? expectedBytes : max);
  let all = expectedBytes && expectedBytes <= max ? new Uint8Array(expectedBytes) : null;
  let parts = all ? null : [];
  let n = 0;
  for(;;){
    const{done,value}=await rd.read();
    if(done)break;
    if(n + value.length > limit){
      try{await rd.cancel();}catch(e){}
      throw new Error("檔案解壓後超過上限，可能已損毀");
    }
    if(all){
      all.set(value, n);
    }else{
      parts.push(value);
    }
    n += value.length;
  }
  if(!all){
    all = new Uint8Array(n);
    let o = 0;
    for(const x of parts){ all.set(x, o); o += x.length; }
  }
  return all;
}
/* 上傳欄位檢查（與後端規則相同） */
/* 存檔時的品質快照：只依使用者定義的料號規格判定；料號尚無規格時不產生 */
function computeQualitySnapshot(res,st){
  if(!res||!res.rows||!res.rows.length||!st)return null;
  const total=res.rows.length;let badCount=0;const defMap={};
  for(const r of res.rows){const d=classify(r,st.specs,st);if(d.length){badCount++;const k=DEFECTS[d[0]]||d[0];defMap[k]=(defMap[k]||0)+1}}
  const yieldPct=total>0?+(((total-badCount)/total)*100).toFixed(1):100;
  let topDefect="無";
  if(badCount>0)topDefect=Object.entries(defMap).sort((a,b)=>b[1]-a[1])[0][0];
  return {yieldPct,defects:badCount,totalDefects:badCount,topDefect};
}
function recCheck(m){const c=(v,n)=>String(v??"").replace(/[<>"'`&\u0000-\u001f\u007f]/g,"").trim().slice(0,n);const o={...m,part:c(m.part,64),name:c(m.name,200),supplierWo:c(m.supplierWo,64),outsourceWo:c(m.outsourceWo,64)};
  if(!o.part)return{error:"請填寫產品料號"};
  if(m.kind==="spi"){
    o.lot=c(m.lot,64);o.rev=c(m.rev,32);o.workOrder=c(m.workOrder,64);o.measuredDate=c(m.measuredDate,10);
    if(!o.rev||!o.workOrder&&!o.measuredDate)return{error:"請填寫正式版次，以及製令工單或量測日期"};
    if(!/^[A-Za-z0-9_-]{22}$/.test(m.placeId||""))return{error:"請選擇受控座標檔"};
    if(m.qualitySnapshot)o.qualitySnapshot=m.qualitySnapshot;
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
/* 重複判定與後端相同：內容與回溯欄位（量測紀錄含工單、面別、格式、座標檔）全部相同才算 */
const recSame=(a,b)=>a.kind===b.kind&&a.sha256===b.sha256&&a.part===b.part&&(a.kind==="spi"?a.lot===b.lot&&(a.supplierWo||"")===(b.supplierWo||"")&&(a.outsourceWo||"")===(b.outsourceWo||"")&&(a.side||"")===(b.side||"")&&(a.vendor||"")===(b.vendor||"")&&(a.placeId||"")===(b.placeId||""):a.rev===b.rev&&(a.side||"")===(b.side||""));
/* 本機版：IndexedDB「spi-records」 */
const LocalRec={db:null,
  open(){if(this.db)return this.db;this.db=new Promise((ok,no)=>{if(!window.indexedDB)return no(new Error("這個瀏覽器無法保存資料庫（可能是無痕模式）"));const q=indexedDB.open("spi-records",1);
    q.onupgradeneeded=()=>{const d=q.result;d.createObjectStore("files");d.createObjectStore("meta",{keyPath:"id"});d.createObjectStore("log",{autoIncrement:true})};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error||new Error("無法開啟資料庫"))});return this.db},
  async tx(stores,mode,fn){const d=await this.open();return new Promise((ok,no)=>{const t=d.transaction(stores,mode);let out;Promise.resolve(fn(t)).then(v=>out=v,no);t.oncomplete=()=>ok(out);t.onerror=()=>no(t.error);t.onabort=()=>no(t.error||new Error("資料庫寫入失敗"))})},
  req(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
  async index(){return this.tx(["meta"],"readonly",t=>this.req(t.objectStore("meta").getAll()))},
  async create(meta,u8,user){const chk=recCheck(meta);if(chk.error)throw new Error(chk.error);
    const{makeDefault,...m0}=chk.meta,rec={...m0,id:newRecId(),bytes:u8.length,sha256:await sha256Hex(u8),user,created:Date.now()};
    if(rec.kind==="spec"){const sc=partSpecBodyCheck(u8,rec);if(sc.error)throw new Error(sc.error);rec.note=sc.spec.note;rec.isDefault=Boolean(makeDefault)} /* 備註一律取自規格檔本體 */
    /* 重複檢查、料號規格的版本號與預設切換都在同一個讀寫交易內讀取與寫入：同時儲存時 IndexedDB 依序執行，後者看得到前者的結果 */
    await this.tx(["files","meta","log"],"readwrite",async t=>{const all=await this.req(t.objectStore("meta").getAll());
      const dup=all.find(r=>recSame(r,rec));if(dup){const e=new Error("這個檔案已經存過（相同內容與相同回溯欄位）");e.existing=dup.id;e.status=409;throw e}
      const same=rec.kind==="spec"?all.filter(r=>r.kind==="spec"&&r.part===rec.part):[];if(rec.kind==="spec")rec.ver=Math.max(0,...same.map(r=>r.ver||0))+1;
      t.objectStore("files").put(u8,rec.id);t.objectStore("meta").put(rec);t.objectStore("log").add({action:"create",at:rec.created,by:user,id:rec.id,kind:rec.kind,lot:rec.lot||"",supplierWo:rec.supplierWo||"",outsourceWo:rec.outsourceWo||"",part:rec.part,rev:rec.rev||"",name:rec.name,sha256:rec.sha256,bytes:rec.bytes});
      if(rec.kind==="spec"&&makeDefault)this.specSwitch(t,same.filter(r=>r.isDefault),rec,user,rec.created);
      if(rec.kind==="place"&&rec.isDefault)this.placeSwitch(t,all,rec,user,rec.created)});return rec},
  /* 在交易 t 內把 to 設為同料號唯一預設版，稽核記錄前後版本（prev 須在同一交易內讀取） */
  specSwitch(t,prev,to,user,at){const from=prev.map(r=>r.id).filter(x=>x!==to.id);for(const r of prev)if(r.id!==to.id){r.isDefault=false;t.objectStore("meta").put(r)}
    t.objectStore("log").add({action:"set_default_spec",at,by:user,id:to.id,kind:"spec",part:to.part,rev:"",name:to.name,sha256:to.sha256,bytes:to.bytes,from,to:to.id});return from},
  /* 座標檔版：同料號、同面別（無面別者兩面通用）只留一個預設；與雲端 placeDefaultStmts 範圍相同 */
  placeSwitch(t,all,to,user,at){const prev=all.filter(r=>r.kind==="place"&&r.part===to.part&&r.id!==to.id&&(!to.side||!r.side||r.side===to.side)&&r.isDefault),from=prev.map(r=>r.id);
    for(const r of prev){r.isDefault=false;t.objectStore("meta").put(r)}
    t.objectStore("log").add({action:"set_default_place",at,by:user,id:to.id,kind:"place",part:to.part,rev:to.rev||"",side:to.side||"",name:to.name,sha256:to.sha256,bytes:to.bytes,from,to:to.id});return from},
  async setDefaultPlace(id,user){
    return this.tx(["meta","log"],"readwrite",async t=>{const all=await this.req(t.objectStore("meta").getAll()),hit=all.find(x=>x.id===id);if(!hit||hit.kind!=="place")throw new Error("找不到指定的座標檔");
      const cur=all.filter(r=>r.kind==="place"&&r.part===hit.part&&(!hit.side||!r.side||r.side===hit.side)&&r.isDefault);if(cur.length===1&&cur[0].id===id)return{success:true,defaultId:id,part:hit.part,side:hit.side||"",unchanged:true};
      hit.isDefault=true;t.objectStore("meta").put(hit);return{success:true,defaultId:id,part:hit.part,side:hit.side||"",from:this.placeSwitch(t,all,hit,user,Date.now())}})},
  async setDefaultSpec(id,user){
    return this.tx(["meta","log"],"readwrite",async t=>{const all=await this.req(t.objectStore("meta").getAll()),hit=all.find(x=>x.id===id);if(!hit||hit.kind!=="spec")throw new Error("找不到指定的料號規格");
      const prev=all.filter(r=>r.kind==="spec"&&r.part===hit.part&&r.isDefault);if(prev.length===1&&prev[0].id===id)return{success:true,defaultId:id,part:hit.part,unchanged:true};
      hit.isDefault=true;t.objectStore("meta").put(hit);return{success:true,defaultId:id,part:hit.part,from:this.specSwitch(t,prev,hit,user,Date.now())}})},
  async get(id){return this.tx(["files"],"readonly",t=>this.req(t.objectStore("files").get(id)))},
  async del(id,user){const all=await this.index(),r=all.find(x=>x.id===id);if(!r)throw new Error("找不到這筆紀錄（可能已被刪除）");if(r.user!==user)throw new Error(`只有上傳者（${r.user}）可以刪除這筆紀錄`);
    await this.tx(["files","meta","log"],"readwrite",t=>{t.objectStore("files").delete(id);t.objectStore("meta").delete(id);t.objectStore("log").add({action:"delete",at:Date.now(),by:user,id,kind:r.kind,lot:r.lot||"",part:r.part,rev:r.rev||"",name:r.name,sha256:r.sha256,bytes:r.bytes,uploaded:r.created})})},
  async audit(){return(await this.tx(["log"],"readonly",t=>this.req(t.objectStore("log").getAll()))).reverse().slice(0,500)}};
function newRecId(){const b=crypto.getRandomValues(new Uint8Array(16));return btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function recordView(r){let meta={};try{meta=typeof r.meta==="string"?JSON.parse(r.meta):r.meta||{}}catch(e){}
  let unmatched=[];try{unmatched=typeof r.unmatched_refs==="string"?JSON.parse(r.unmatched_refs):r.unmatchedRefs||[]}catch(e){}
  return{...r,meta,placeId:r.placeId||r.place_id||"",workOrder:r.workOrder||r.work_order||"",measuredDate:r.measuredDate||r.measured_date||"",supplierWo:r.supplierWo||meta.supplierWo||"",outsourceWo:r.outsourceWo||meta.outsourceWo||"",note:r.note??meta.note??"",unit:r.unit||meta.unit||"",comps:r.comps||meta.comps||0,boards:r.boards||meta.boards||0,pads:r.pads||meta.pads||0,layer:r.layer||meta.layer||"",flashes:r.flashes??meta.flashes??0,regions:r.regions??meta.regions??0,draws:r.draws??meta.draws??0,layoutProof:Array.isArray(meta.layoutProof)?meta.layoutProof:[],qualitySnapshot:r.qualitySnapshot||meta.qualitySnapshot||null,unmatchedRefs:unmatched,placeProof:meta.placeProof&&typeof meta.placeProof==="object"?meta.placeProof:null,specProof:meta.specProof&&typeof meta.specProof==="object"?meta.specProof:null,sourceLegacyId:r.sourceLegacyId||meta.sourceLegacyId||""}}
var RecDB={mode:"local",me:"本機",isAdmin:false,cache:null,ready:null,
  async jfetch(url,opt){const r=await fetch(url,{cache:"no-store",...opt});const j=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(j.error||("HTTP "+r.status));Object.assign(e,{existing:j.existing,status:r.status,code:j.code,missing:j.missing,wrongSide:j.wrongSide,detail:j.detail});throw e}return j},
  async list(){await this.ready;let l;if(this.mode==="cloud"){
      const pages=async kind=>{const rows=[];let cursor="";do{const j=await this.jfetch(`/api/records?kind=${kind}&limit=100${cursor?"&cursor="+encodeURIComponent(cursor):""}`);this.me=j.me||this.me;this.isAdmin=!!j.isAdmin;rows.push(...j.records);cursor=j.next||""}while(cursor);return rows};
      const[j,p,lay]=await Promise.all([pages("spi"),pages("place"),pages("layout").catch(()=>[])]);l=[...j,...p,...lay].sort((a,b)=>b.created-a.created)}else l=(await LocalRec.index()).filter(r=>r.kind!=="spec").sort((a,b)=>b.created-a.created);
    this.cache=l.map(r=>deepClean(recordView(r)));refreshPartList(this.cache);return this.cache},
  /* 對應證明：伺服器從 R2 重算兩份原檔指紋、身分與位號（RFC-SPI-PROOF-20261028 §5.2） */
  async linkCheck(id){await this.ready;if(this.mode!=="cloud")throw new Error("對應證明需要登入雲端資料庫");
    return this.jfetch("/api/records?link_check="+encodeURIComponent(id))},
  async create(meta,bytes){await this.ready;if(this.mode!=="cloud")throw new Error("正式新紀錄必須登入並連線到雲端資料庫；本機舊資料僅供查閱");
    if(!(bytes instanceof Uint8Array)&&!(bytes instanceof ArrayBuffer))throw new Error("未提供原始檔位元組，已停止儲存");
    const u8=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);if(!u8.length)throw new Error("原始檔是空的");const chk=recCheck(meta);if(chk.error)throw new Error(chk.error);this.cache=null;
    if(chk.meta.kind==="spec"){const sc=partSpecBodyCheck(u8,chk.meta);if(sc.error)throw new Error(sc.error)}
    if(this.mode==="cloud"){
      if(!window.CompressionStream)throw new Error("此瀏覽器不支援 CompressionStream，請更新瀏覽器");
      const clientSha=await sha256Hex(u8);
      const gzBody=await gzipBytes(u8);
      if(gzBody.length>4*1048576)throw new Error(`檔案壓縮後 ${(gzBody.length/1048576).toFixed(1)} MB，超過資料庫上限 4 MB`);
      return deepClean(recordView((await this.jfetch("/api/records",{method:"POST",headers:{
        "Content-Type":"application/gzip",
        "X-Rec-Meta":encodeURIComponent(JSON.stringify(chk.meta)),
        "X-Raw-Bytes":String(u8.length),
        "X-Raw-SHA256":clientSha
      },body:gzBody})).record));
    }
    throw new Error("正式新紀錄必須使用雲端資料庫")},
  /* 取回原始檔並重新計算指紋；ok＝與上傳時記錄的指紋相同 */
  async get(rec){await this.ready;let u8;
    if(this.mode==="cloud"){
      if(!window.DecompressionStream)throw new Error("此瀏覽器不支援 DecompressionStream，請更新瀏覽器");
      const r=await fetch("/api/records?id="+encodeURIComponent(rec.id),{cache:"no-store"});
      if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||("HTTP "+r.status))}
      const buf=await r.arrayBuffer();
      u8=await gunzipBytes(buf,100*1048576,rec.bytes);
    }else{
      u8=await LocalRec.get(rec.id);
      if(!u8)throw new Error("找不到這筆紀錄的原始檔");
    }
    const sha=await sha256Hex(u8);return{bytes:u8,sha,ok:sha===rec.sha256}},
  async del(id){await this.ready;this.cache=null;if(this.mode==="cloud")return this.jfetch("/api/records?id="+encodeURIComponent(id),{method:"DELETE"});throw new Error("本機舊資料僅供查閱")},
  async setDefaultPlace(id){
    await this.ready;this.cache=null;
    if(this.mode==="cloud"){
      return this.jfetch("/api/records",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"set_default_place",id})});
    }
    throw new Error("本機舊資料僅供查閱");
  },
  /* 板面圖檔：依料號、版次、面別列出有效檔（新到舊）；本機舊資料沒有板面圖檔 */
  async layoutsFor(part,rev,side){await this.ready;if(this.mode!=="cloud"||!part)return[];
    const j=await this.jfetch(`/api/records?layouts_for=${encodeURIComponent(part)}&rev=${encodeURIComponent(rev||"")}&side=${encodeURIComponent(side||"")}`);this.isAdmin=!!j.isAdmin;
    return(j.layouts||[]).map(r=>deepClean(recordView(r)))},
  /* 料號規格：依料號列出版本（新到舊；欄位 ver、isDefault、note、basedOn） */
  async specsFor(part){await this.ready;if(!part)return[];
    if(this.mode==="cloud"){const j=await this.jfetch("/api/records?specs_for="+encodeURIComponent(part));this.me=j.me||this.me;return(j.specs||[]).map(r=>deepClean(r))}
    return(await LocalRec.index()).filter(r=>r.kind==="spec"&&r.part===part).sort((a,b)=>(b.ver||0)-(a.ver||0)||b.created-a.created||(b.id>a.id?1:-1)).map(r=>deepClean({id:r.id,kind:"spec",part:r.part,name:r.name,user:r.user,created:r.created,bytes:r.bytes,sha256:r.sha256,ver:r.ver||0,isDefault:Boolean(r.isDefault),note:r.note||"",basedOn:r.basedOn||""}))},
  /* 料號規格設為預設：任何登入者都可以；同料號只留一個預設並記錄切換 */
  async setDefaultSpec(id){await this.ready;this.cache=null;
    if(this.mode==="cloud")return this.jfetch("/api/records",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"set_default_spec",id})});
    throw new Error("本機舊資料僅供查閱")},
  async updateMeta(id,patch){
    await this.ready;this.cache=null;
    if(this.mode==="cloud"){
      return this.jfetch("/api/records",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"update_meta",id,...patch})});
    }
    throw new Error("本機舊資料僅供查閱");
  },
  async manage(id,action,targetId,details={}){await this.ready;if(this.mode!=="cloud")throw new Error("本機舊資料僅供查閱");this.cache=null;
    return this.jfetch("/api/records",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,action,targetId,...details})})},
  async batchDelete(ids){await this.ready;if(this.mode!=="cloud")throw new Error("本機舊資料僅供查閱");this.cache=null;return this.jfetch("/api/records/batch-delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids})})},
  async auditDel(seq){await this.ready;if(this.mode!=="cloud")throw new Error("本機舊資料僅供查閱");return this.jfetch("/api/records?audit_seq="+encodeURIComponent(seq),{method:"DELETE"})},
  async audit(before){await this.ready;const pack=(entries,hasMore,next)=>{entries.hasMore=hasMore===true;entries.next=hasMore===true&&next!=null?next:null;return entries};if(this.mode==="cloud"){const q=before!=null&&before!==""?"&before="+encodeURIComponent(before):"";const j=await this.jfetch("/api/records?audit=1"+q);return pack((j.entries||[]).map(x=>deepClean(x)),j.hasMore,j.next)}return pack((await LocalRec.audit()).map(x=>deepClean(x)),false,null)}};

/* 登入狀態確定後才知道是否顯示板面圖檔列；頁面已關閉（document 不在）時略過 */

function recWhere(){return RecDB.mode==="cloud"?"雲端資料庫":"這台電腦的瀏覽器"}
const fmtTime=t=>t?new Date(t).toLocaleString("zh-TW",{hour12:false}):"—";
/* 下載原始檔（位元組不變）：claude.ai 用平台下載；一般瀏覽器直接下載 */
async function saveBytes(filename,u8){const d=window.claude&&await window.claude.use("downloads").catch(()=>null);
  if(d){await d.save({filename,data:new Blob([u8])});return}
  const url=URL.createObjectURL(new Blob([u8],{type:"application/octet-stream"})),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
/* 回合帶的來源資訊（批號、料號、原始檔指紋），顯示在回合清單、列印頁首與報告 */
function srcInfo(r){return{id:r.id,lot:r.lot||"",part:r.part,rev:r.rev||"",workOrder:r.workOrder||r.work_order||"",measuredDate:r.measuredDate||r.measured_date||"",supplierWo:r.supplierWo||"",outsourceWo:r.outsourceWo||"",side:r.side||"",name:r.name,sha256:r.sha256,user:r.user,created:r.created,store:RecDB.mode,lifecycle:r.lifecycle||"legacy",unmatchedRefs:r.unmatchedRefs||[],placeId:r.placeId||r.place_id||"",placePart:PLACE&&PLACE.recId&&(PLACE.recId===r.placeId||PLACE.recId===r.place_id)?PLACE.part:"",placeRev:PLACE&&PLACE.recId&&(PLACE.recId===r.placeId||PLACE.recId===r.place_id)?PLACE.rev:""}}
const runSrc=r=>r&&r.info&&r.info.src||null;
let LOAD_ERROR={spi:"",place:""};
/* 分析設定列兩顆狀態膠囊只描述「目前分析回合」：量測紀錄＝回合的來源紀錄，座標檔＝回合實際用到的座標。
   匯入表單或記錄庫已選取、但沒用到這個回合的座標檔，只寫成「未套用（已選…，原因）」。
   燈號：ok 受控且已用於分析；warn 已用於分析但未受控或狀態待確認；idle 沒有用到；error 失敗。 */
var LAST_PLACE_SYNC=null;
const SPI_LC_TEXT={offline:"離線・未存檔",legacy:"舊資料・未受控（已用於分析）",pending_review:"待管理者判定",superseded:"歷史修正前版本",unavailable:"狀態無法確認"};
function loadStateModel({src,err={},link=null,preview=null,place=null,placeReason=""}){
  const unmatched=src?.unmatchedRefs||[],valid=Boolean(src&&src.lifecycle==="active");
  let spi;
  if(err.spi)spi={state:"error",text:`量測紀錄：${err.spi}`};
  else if(valid)spi={state:"ok",text:`量測紀錄：已套用（受控）${unmatched.length?`・${unmatched.length} 個位號無座標`:""}`};
  else if(src)spi={state:"warn",text:`量測紀錄：${SPI_LC_TEXT[src.lifecycle]||SPI_LC_TEXT.legacy}`};
  else spi={state:"idle",text:"量測紀錄：未套用"};
  const applied=valid&&src.placeId;let pl;
  if(err.place)pl={state:"error",text:`座標檔：${err.place}`};
  else if(applied&&link&&link.v==="missing")pl={state:"error",text:"座標檔：不存在（已連結）"};
  else if(applied&&link&&link.v==="bad")pl={state:"error",text:`座標檔：${link.text}`};
  else if(applied&&link&&link.v==="ok")pl={state:"ok",text:"座標檔：已套用（身分相符）"};
  else if(applied)pl={state:"ok",text:"座標檔：已連結"};
  else if(preview)pl={state:"warn",text:`座標檔：已套用（檢視，未受控）${link&&link.v==="ok"?"，身分相符":""}`};
  else if(place)pl={state:"idle",text:`座標檔：未套用（已選 ${[place.part,place.rev].filter(Boolean).join(" ")}${placeReason?`，${placeReason}`:"，未用於目前回合"}）`};
  else pl={state:"idle",text:"座標檔：未套用"};
  return{spi,place:pl}}
function updateLoadStates(){const run=curRun(),src=runSrc(run),unmatched=src?.unmatchedRefs||[];
  const set=(id,{state,text})=>{const el=$(id);if(!el)return;el.dataset.state=state;el.querySelector("span:last-child").textContent=text;el.setAttribute("aria-label",text)};
  const valid=src&&src.lifecycle==="active";
  const link=valid?measurementLink({kind:"spi",placeId:src.placeId,part:src.part,rev:src.rev,side:src.side},typeof RecDB==="undefined"||!RecDB?null:RecDB.cache):null;
  const applied=valid&&src.placeId;
  const previewApplied=!applied&&Boolean(run&&run.info&&run.info.placePreview&&(!PLACE||!PLACE.recId||PLACE.recId===run.info.placePreview.recId));
  const sync=LAST_PLACE_SYNC&&PLACE&&run&&LAST_PLACE_SYNC.runId===run.id&&LAST_PLACE_SYNC.recId===(PLACE.recId||null)?LAST_PLACE_SYNC:null;
  const m=loadStateModel({src,err:LOAD_ERROR,link,preview:previewApplied,place:PLACE,placeReason:sync?sync.reason:""});
  set("#stateSpi",m.spi);
  const spiEl=$("#stateSpi");
  if(spiEl){const openList=unmatched.length>0&&!LOAD_ERROR.spi;spiEl.classList.toggle("is-action",openList);spiEl.tabIndex=openList?0:-1;spiEl.setAttribute("aria-disabled",openList?"false":"true");spiEl.title=m.spi.text+"。"+(openList?"查看無座標位號":"目前分析回合的量測紀錄。載入請用記錄庫");spiEl.hidden=m.spi.state==="ok"&&!openList}
  set("#statePlace",m.place);
  const placeEl=$("#statePlace");if(placeEl){placeEl.title=m.place.text+"。只描述目前分析回合用到的座標";placeEl.hidden=m.place.state==="ok"}
  const railStates=$(".rail-states");if(railStates&&spiEl&&placeEl)railStates.hidden=spiEl.hidden&&placeEl.hidden;
}

function srcLine(s){return s?`批號 ${s.lot}｜產品料號 ${s.part}${s.supplierWo?"｜廠商工單 "+s.supplierWo:""}${s.outsourceWo?"｜委外工單 "+s.outsourceWo:""}${s.side?"｜"+s.side+" 面":""}｜原始檔 ${s.name}（SHA-256 ${String(s.sha256).slice(0,12)}…，${s.user}，${fmtTime(s.created)}）${s.placePart?`｜座標檔 ${s.placePart} ${s.placeRev}`:""}`:""}
/* ---------- 資料庫頁 ---------- */
let REC_CONFIRM=null,REC_VER={};
/* 管理者帳號：讀取與授予／撤銷（現行版與新版面共用） */
async function adminUsersList(){const j=await RecDB.jfetch("/api/admin/users");return Array.isArray(j.users)?j.users:[]}
async function setAdminRole(user,isAdmin){return RecDB.jfetch("/api/admin/users",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({user,isAdmin:!!isAdmin})})}
async function renderAdminUsers(){const section=$("#adminUsersSection");if(!section)return;section.hidden=RecDB.mode!=="cloud"||!RecDB.isAdmin;if(section.hidden)return;
  const box=$("#adminUsers"),state=$("#adminUsersState");try{const users=await adminUsersList();box.innerHTML=`<table><thead><tr><th>登入帳號</th><th>角色</th><th>操作</th></tr></thead><tbody>${users.map(u=>`<tr><td>${esc(u.user)}</td><td>${u.isAdmin?"管理者":"一般使用者"}</td><td><button type="button" data-role-user="${esc(u.user)}" data-role-grant="${u.isAdmin?"0":"1"}">${u.isAdmin?"撤銷管理者":"授予管理者"}</button></td></tr>`).join("")}</tbody></table>`;state.textContent="";
    box.querySelectorAll("[data-role-user]").forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{await setAdminRole(btn.dataset.roleUser,btn.dataset.roleGrant==="1");await renderAdminUsers()}catch(e){state.textContent=e.message;btn.disabled=false}})}
  catch(e){state.textContent="無法讀取角色："+e.message}}
async function renderRecords(force){await renderRecPicker(force);}
function auditFp(e){
  if(!e.sha256)return'<td class="note" style="color:var(--muted)">舊紀錄未記錄</td>';
  return`<td class="mono" title="${esc(e.sha256)}">${esc(String(e.sha256).slice(0,10))}…</td>`;
}
function auditVer(id){if(!id)return"—";const sp=REC_SPECS[id];if(sp)return`v${sp.ver}`;const r=(RecDB.cache||[]).find(x=>x.id===id);if(r)return r.kind==="place"?`${r.rev}${r.side?" "+r.side:""}`:r.lot;return id.slice(0,6)+"…"}
function auditSwitch(e){const from=Array.isArray(e.from)?(e.from.length?e.from.map(auditVer).join("、"):"無"):"舊紀錄未記錄";
  return`<div class="note" style="white-space:nowrap">前一版：${esc(from)} → 新版：${esc(auditVer(e.to||e.target_id||e.id))}</div>`}
let AUDIT_ROWS=new Map();
let AUDIT_PAGE={rows:[],hasMore:false,next:null};
const REF_UPLOAD_SUBMIT={};
const auditActName=a=>a==="delete"?"刪除":a==="migrate_exclude"?"遷移時排除":a==="set_default_spec"||a==="set_default_place"?"設為預設":a==="update_meta"?"修改":a==="audit_delete"?"刪除稽核":"新增";
const auditKind=(e)=>e.kind||(e.action==="set_default_place"?"place":e.action==="set_default_spec"?"spec":"");
const auditKindName=k=>k==="place"?"座標檔":k==="spec"?"料號規格":k==="layout"?"板面圖檔":"量測紀錄";
async function renderAudit(opt){
  const box=$("#recAudit");
  const append=!!(opt&&opt.append);
  if(append&&AUDIT_PAGE.next==null)return;
  try{
    const before=append?AUDIT_PAGE.next:undefined;
    const batch=await RecDB.audit(before);
    const incoming=Array.isArray(batch)?batch:[];
    let rows,hasMore,next;
    if(append){
      const seen=new Set(AUDIT_PAGE.rows.map(e=>e.seq).filter(s=>s!=null));
      const add=incoming.filter(e=>e.seq==null||!seen.has(e.seq));
      rows=AUDIT_PAGE.rows.concat(add);
      next=add.length&&batch.hasMore===true&&batch.next!=null&&Number(batch.next)<Number(before)?batch.next:null;
      hasMore=next!=null;
    }else{
      rows=incoming.slice();
      next=batch.hasMore===true&&batch.next!=null?batch.next:null;
      hasMore=next!=null;
    }
    AUDIT_PAGE={rows,hasMore,next};
    const es=rows,canDel=RecDB.mode==="cloud"&&!!RecDB.isAdmin;
    AUDIT_ROWS=new Map();
    const table=es.length?`<table><thead><tr><th>時間</th><th>動作</th><th>類型</th><th>批號</th><th>產品料號</th><th>版本</th><th>原始檔</th><th>執行者</th><th>檔案指紋</th>${canDel?"<th>操作</th>":""}</tr></thead><tbody>`+es.map(e=>{const tomb=e.action==="audit_delete",src=tomb?(e.deleted||{}):e,isDef=src.action==="set_default_spec"||src.action==="set_default_place",kind=auditKind(src);
    let act=tomb?`<span class="pill na">刪除稽核</span><div class="note">已刪除：${esc(auditActName(src.action))} · ${esc(fmtTime(src.at))} · ${esc(src.by||"—")}</div>`:e.action==="delete"?'<span class="pill ng">刪除</span>':e.action==="migrate_exclude"?'<span class="pill warn">遷移時排除</span>':isDef?'<span class="pill na">設為預設</span>'+auditSwitch(e):e.action==="update_meta"?'<span class="pill na">修改</span>':'<span class="pill ok">新增</span>';let st="";if(!tomb&&(e.ok===false||(e.detail&&e.detail.done===false)||e.done===false)){st=' <span class="pill warn" title="動作前已記錄，但未完成（已撤回）">未完成</span>'}else if(e.target_type==="record"&&e.status&&e.status.includes("目標已不在本站")){st=' <span class="note" style="color:var(--muted)">目標已不在本站</span>'}
    let op="";if(canDel){if(!tomb&&e.seq!=null){AUDIT_ROWS.set(String(e.seq),e);op=`<td><button type="button" data-audit-del="${esc(String(e.seq))}">刪除</button></td>`}else op="<td></td>"}
    return `<tr><td class="mono" style="white-space:nowrap">${esc(fmtTime(e.at))}</td><td>${act}${st}</td><td>${auditKindName(kind)}</td><td>${esc(src.lot||"—")}</td><td>${esc(src.part||"")}</td><td>${esc(kind==="spec"&&!tomb?auditVer(e.to||e.target_id||e.id):(src.rev||"—"))}</td><td>${esc(src.name||"")}</td><td>${esc(e.by)}</td>${tomb&&!src.sha256?'<td class="note" style="color:var(--muted)">—</td>':auditFp(src)}${op}</tr>`}).join("")+"</tbody></table>":'<p class="note">尚無紀錄</p>';
    const note=RecDB.mode==="cloud"&&hasMore?(es.length<=50?'<p class="note" id="auditTrunc">只顯示最新 50 筆紀錄</p>':`<p class="note" id="auditTrunc">已載入 ${es.length} 筆，尚有更早的紀錄</p>`):"";
    const more=RecDB.mode==="cloud"&&hasMore?'<p class="mt-8"><button type="button" id="auditMore">載入更多</button></p>':"";
    box.innerHTML=table+note+more;
    box.querySelectorAll("[data-audit-del]").forEach(b=>b.onclick=()=>openAuditDeleteModal(AUDIT_ROWS.get(b.dataset.auditDel)));
    const moreBtn=box.querySelector("#auditMore");
    if(moreBtn)moreBtn.onclick=()=>{moreBtn.disabled=true;moreBtn.textContent="載入中…";renderAudit({append:true})};
  }catch(e){
    if(append&&AUDIT_PAGE.rows.length&&box){
      const moreBtn=box.querySelector("#auditMore");
      if(moreBtn){moreBtn.disabled=false;moreBtn.textContent="載入更多"}
      const p=document.createElement("p");p.className="err";p.textContent="無法載入更多稽核紀錄："+(e&&e.message?e.message:String(e));box.appendChild(p);
      return;
    }
    AUDIT_PAGE={rows:[],hasMore:false,next:null};
    if(box)box.innerHTML=`<p class="err">無法讀取稽核紀錄：${esc(e.message)}</p>`;
  }
}
function openAuditDeleteModal(e){if(!e)return;const kind=auditKind(e);
  openConfirmModal({title:"刪除稽核紀錄",okLabel:"刪除",danger:true,themed:true,focusSel:"#confirmOk",
    body:[`時間 ${fmtTime(e.at)} · 動作 ${auditActName(e.action)}`,`類型 ${auditKindName(kind)} · 料號 ${e.part||"—"}${e.lot?" · 批號 "+e.lot:""}`,`原始檔 ${e.name||"—"} · 執行者 ${e.by||"—"}`,"刪除後無法復原，會留下一筆刪除紀錄。"].join("\n"),
    onOk:async()=>{const okBtn=$("#confirmOk"),cancelBtn=$("#confirmCancel"),closeBtn=$("#confirmClose"),st=$("#confirmState");
      if(okBtn){okBtn.disabled=true;okBtn.textContent="正在刪除…"}if(cancelBtn)cancelBtn.disabled=true;if(closeBtn)closeBtn.disabled=true;if(st)st.textContent="";
      try{await RecDB.auditDel(e.seq);closeConfirmModal();await renderAudit();const box=$("#recAudit");if(box){box.setAttribute("tabindex","-1");box.focus()}recToast("已刪除 1 筆稽核紀錄")}
      catch(err){if(st)st.innerHTML=`<span class="err">${esc(err.message||String(err))}</span>`;if(okBtn){okBtn.disabled=false;okBtn.textContent="刪除"}if(cancelBtn)cancelBtn.disabled=false;if(closeBtn)closeBtn.disabled=false;if(err.status===404)await renderAudit()}}})}
async function recFind(id,fresh){
  if(RecDB.mode==="cloud"){
    try{
      const j=await RecDB.jfetch("/api/records?id="+encodeURIComponent(id)+"&meta=1");
      if(j&&j.record)return deepClean(recordView(j.record));
    }catch(e){}
  }
  return REC_SPECS[id]||((!fresh&&RecDB.cache)||await RecDB.list()).find(r=>r.id===id);
}
/* 從資料庫載入座標檔（不重新存檔） */
/* ---------- 板面圖檔（Gerber）：登錄、匯入時查詢、套用到回合（docs/spec-gerber-layout-rfc.md） ---------- */
/* var：placeShow() 可能在本段執行前呼叫 refreshLayoutRow，避免 let／const 暫時死區 */
var PICKER_FOCUS_LAYOUT=false,LAYOUT_SEL=null,LAYOUT_SEL_GEN=0,UP_LAY_FILE=null,UP_LAY_PARSED=null,UP_LAY_BYTES=null,LAYOUT_PARSED=new Map();
function layoutKey(part,rev,side){return`${part}\u0000${rev}\u0000${side}`}
/* 匯入步驟 ①：所選受控座標（料號、版次）與量測面別已登錄的板面圖檔 */
async function refreshLayoutRow(){const row=$("#layoutRow"),st=$("#layoutState");if(!row||!st)return;
  /* 頁面初始化時 placeShow() 可能早於 RecDB 指派（var 提升後仍是 undefined） */
  const cloud=!!RecDB&&RecDB.mode==="cloud",side=$("#selSide")?.value||"",want=PLACE&&cloud&&(side==="TOP"||side==="BOT")?{part:PLACE.part,rev:PLACE.rev,side}:null;
  row.hidden=!cloud;
  if(!want){LAYOUT_SEL=null;LAYOUT_SEL_GEN=(LAYOUT_SEL_GEN||0)+1;st.textContent=cloud?"選取受控座標檔與面別後，顯示已登錄的圖層":"";return}
  const key=layoutKey(want.part,want.rev,want.side);
  if(LAYOUT_SEL&&LAYOUT_SEL.key===key){st.textContent=layoutRowText(LAYOUT_SEL.recs);return}
  const gen=LAYOUT_SEL_GEN=(LAYOUT_SEL_GEN||0)+1;st.textContent="正在查詢板面圖檔…";
  try{const recs=await RecDB.layoutsFor(want.part,want.rev,want.side);if(gen!==LAYOUT_SEL_GEN)return;LAYOUT_SEL={key,...want,recs};st.textContent=layoutRowText(recs)}
  catch(e){if(gen!==LAYOUT_SEL_GEN)return;LAYOUT_SEL=null;st.textContent="無法查詢板面圖檔："+e.message}}
function layoutRowText(recs){if(!recs.length)return"未登錄板面圖檔";
  const names=["paste","copper","outline"].filter(l=>recs.some(r=>r.meta.layer===l)).map(l=>LAYOUT_LAYER_NAME[l]);
  return`已登錄：${names.join("、")}`+(recs.some(r=>r.meta.layer!=="outline")?"":"；標示焊墊需要錫膏層或銅箔層")}
/* 新量測上傳時引用的板面圖檔（伺服器核對後寫入 layoutProof） */
function layoutIdsFor(part,rev,side){return LAYOUT_SEL&&LAYOUT_SEL.key===layoutKey(part,rev,side)?LAYOUT_SEL.recs.map(r=>r.id):[]}
/* 下載並解析圖層（同一筆紀錄只解析一次）；同一圖層只取第一份 */
async function loadLayoutLayers(recs){const layers={},ids=[];
  for(const rec of recs){const layer=rec.meta&&rec.meta.layer;if(!LAYOUT_LAYER_NAME[layer]||layers[layer])continue;
    let parsed=LAYOUT_PARSED.get(rec.id);
    if(!parsed){const g=await RecDB.get(rec);if(!g.ok)throw new Error(`${LAYOUT_LAYER_NAME[layer]}指紋與登錄時不同`);
      parsed=GERBER.parseGerber(g.bytes,{keepDraws:layer==="outline"});if(parsed.error)throw new Error(`${LAYOUT_LAYER_NAME[layer]}：${parsed.error}`);LAYOUT_PARSED.set(rec.id,parsed)}
    layers[layer]=parsed;ids.push({id:rec.id,sha256:rec.sha256,layer,name:rec.name})}
  return{layers,ids}}
/* 套用到回合：有 layoutProof 用當時的檔；沒有時依料號、版次、面別查有效檔（標示「依料號版次套用」）。不改量測列 */
async function attachLayoutToRun(run,src){if(!run||!src||RecDB.mode!=="cloud"||!src.part||!src.rev||!(src.side==="TOP"||src.side==="BOT"))return;
  let L=null;
  try{const proof=Array.isArray(src.meta&&src.meta.layoutProof)?src.meta.layoutProof:null;let recs,source;
    if(proof&&proof.length){source="proof";recs=(await Promise.all(proof.map(p=>recFind(p.id,true)))).filter(Boolean);
      const same=recs.length===proof.length&&recs.every(r=>{const p=proof.find(q=>q.id===r.id);return p&&p.sha256===r.sha256});
      if(!same)L={level:"none",source,ids:proof,error:"當時使用的板面圖檔已刪除或內容不同，未套用"}}
    else{source="lookup";recs=await RecDB.layoutsFor(src.part,src.rev,src.side)}
    if(!L){if(!recs.length){if(run.info)delete run.info.layout;if(typeof T!=="undefined")T.pos=null;applyLayoutAperture(run,null);if(run===curRun()&&S.tab==="sim3d"&&typeof T!=="undefined"&&T.ok)build3D();return}
      const{layers,ids}=await loadLayoutLayers(recs);L=buildLayoutInfo(run.rows,layers,ids,source)}}
  catch(e){L={level:"none",source:"error",ids:[],error:"板面圖檔無法套用："+e.message}}
  run.info=run.info||{};run.info.layout=L;
  if(typeof T!=="undefined")T.pos=null;
  const apApplied=applyLayoutAperture(run,L);
  if(run===curRun()){S.pmapView=null;if(!apApplied){if(S.tab==="issues")renderIssues();else if(S.tab==="sim3d"&&typeof T!=="undefined"&&T.ok)build3D()}toast("板面圖檔："+layoutStatusText(L))}}
/* 鋼板檔開孔寫入回合設定（S.aperture.file）：分析、問題偵測、面積比表、報告與 3D 都經 aperture() 讀取；沒有時移除。回傳是否已重新計算 */
function applyLayoutAperture(run,L){const file=L&&L.ap&&Object.keys(L.ap).length?L.ap:null;
  const put=a=>{const o={groups:{},...(a||{})};if(file)o.file=file;else delete o.file;return o};
  const had=!!(run.cfg&&run.cfg.aperture&&run.cfg.aperture.file);if(!file&&!had)return false;
  run.cfg=run.cfg||{};run.cfg.aperture=put(run.cfg.aperture);
  if(run===curRun()){S.aperture=put(S.aperture);recompute();return true}return false}

/* 剛登錄的板面圖檔與目前回合同料號、版次、面別時立即套用；回合已有當時引用的圖檔（layoutProof）則維持不變 */
function syncLayoutToCurrentRun(rec){const run=curRun(),src=run&&runSrc(run);
  if(!src||src.part!==rec.part||src.rev!==rec.rev||src.side!==rec.side)return;
  const L=run.info&&run.info.layout;if(L&&L.source==="proof")return;
  attachLayoutToRun(run,src)}
/* 匯入步驟 ① 的「登錄板面圖檔」：開啟「板面圖檔」分頁並開啟專用上傳對話框 */
function openLayoutRegister(){if(typeof openRecPickerModal!=="function")return;
  const fromImport=PICKER_TAB==="import";
  const side=$("#selSide")?.value||"";
  openRecPickerModal("layout");
  if(typeof openLayoutUploadDialog==="function"){
    openLayoutUploadDialog({
      part:PLACE?PLACE.part:safeId($("#inPart")?.value||""),
      rev:PLACE?PLACE.rev:($("#inRev")?.value||"").trim(),
      side:(side==="TOP"||side==="BOT")?side:"",
      returnToImport:fromImport
    });
  }else renderLayoutList()}
/* 紀錄庫：登錄板面圖檔（管理者，支援多圖層拖放自動配對） */
var UP_LAY_QUEUE=[];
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
  const n=p.padCount?`${p.padCount.toLocaleString()} 個焊墊`:`${p.draws.length.toLocaleString()} 條線段`;
  return[n,size,`單位 ${p.unit}`,...p.warnings].filter(Boolean).join("，")}
function renderLayoutQueue(){
  const box=$("#upLayQueueBox");if(!box)return;
  if(!UP_LAY_QUEUE.length){box.hidden=true;box.innerHTML="";return}
  box.hidden=false;
  box.innerHTML=UP_LAY_QUEUE.map((q,i)=>`<div class="rec-lay-slot ${q.error?"":"has-file"}" data-lay-q="${i}">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><b class="mono" style="font-size:var(--fs-caption);overflow-wrap:anywhere">${esc(q.file.name)}</b><button type="button" class="btn-sm" data-lay-q-rm="${i}" aria-label="移除 ${esc(q.file.name)}">✕</button></div>
    ${q.error?`<span class="err" style="font-size:var(--fs-caption)">${esc(q.error)}</span>`:`<span class="note" style="font-size:var(--fs-caption)">${esc(upLayInfoText(q.parsed))}</span>
    <select data-lay-q-layer="${i}" aria-label="圖層 ${esc(q.file.name)}">
      <option value="">選擇圖層</option>
      <option value="paste"${q.layer==="paste"?" selected":""}>錫膏層（鋼板）</option>
      <option value="copper"${q.layer==="copper"?" selected":""}>銅箔層</option>
      <option value="outline"${q.layer==="outline"?" selected":""}>板框</option>
    </select>`}
  </div>`).join("");
}
async function renderLayoutList(){const box=$("#upLayList");if(!box)return;
  const part=($("#upLayPart")?.value||"").trim(),rev=($("#upLayRev")?.value||"").trim();
  if(!part||RecDB.mode!=="cloud"){box.innerHTML="";return}
  let recs;try{recs=await RecDB.layoutsFor(part,rev,"")}catch(e){box.innerHTML=`<p class="note"><span class="err">無法讀取板面圖檔：${esc(e.message)}</span></p>`;return}
  if(!recs.length){box.innerHTML=`<p class="note">料號 <span class="mono">${esc(part)}</span>${rev?" "+esc(rev):""} 尚未登錄板面圖檔</p>`;return}
  box.innerHTML=`<div class="tbl"><table><thead><tr><th>版次</th><th>面別</th><th>圖層</th><th>原始檔</th><th>登錄</th>${RecDB.isAdmin?"<th></th>":""}</tr></thead><tbody>${recs.map(r=>`<tr><td>${esc(r.rev)}</td><td>${esc(r.side)}</td><td>${esc(LAYOUT_LAYER_NAME[r.meta.layer]||"—")}</td><td class="mono" style="overflow-wrap:anywhere">${esc(r.name)}</td><td>${esc(r.user)}<br><span class="note">${esc(fmtTime(r.created))}</span></td>${RecDB.isAdmin?`<td><button type="button" class="btn-sm" data-del-layout="${esc(r.id)}" aria-label="刪除 ${esc(r.rev)} ${esc(r.side)} ${esc(LAYOUT_LAYER_NAME[r.meta.layer]||"")}">刪除</button></td>`:""}</tr>`).join("")}</tbody></table></div>`;
  box.onclick=e=>{const b=e.target.closest("[data-del-layout]");if(!b)return;const r=recs.find(x=>x.id===b.dataset.delLayout);if(!r)return;
    openRecDeleteModal(r,{afterDelete:()=>{LAYOUT_PARSED.delete(r.id);LAYOUT_SEL=null;refreshLayoutRow();if($("#upLayState"))$("#upLayState").innerHTML=`<span class="ok">✓ 已刪除 ${esc(r.name)}</span>`;renderLayoutList();}})}}
function initLayoutForm(){const file=$("#upLayFile");if(!file)return;
  const state=$("#upLayState"),info=$("#upLayInfo"),drop=$("#upLayMultiDrop");
  const guessPartRevFromFilename=fn=>{const clean=String(fn||"").replace(/\.[^.]+$/,"");const m=clean.match(/^([A-Za-z0-9_-]+?)[-_]([Vv]\d+(?:\.\d+)?)(?:[-_]|$)/);return m?{part:m[1],rev:m[2]}:null};
  async function handleLayFiles(filesList){
    const files=[...filesList||[]].filter(Boolean);
    if(!files.length)return;
    UP_LAY_QUEUE=[];UP_LAY_FILE=null;UP_LAY_PARSED=null;UP_LAY_BYTES=null;
    info.textContent="";
    if(files.length===1){
      const f=files[0];UP_LAY_FILE=f;$("#upLayFileName").textContent=f.name;state.textContent="正在解析…";
      const pr=guessPartRevFromFilename(f.name);
      if(pr){if(!$("#upLayPart").value)$("#upLayPart").value=pr.part;if(!$("#upLayRev").value)$("#upLayRev").value=pr.rev;}
      if(f.size>GERBER.GERBER_LIMITS.maxRawBytes){state.innerHTML=`<span class="err">檔案 ${(f.size/1048576).toFixed(1)} MB，超過上限 ${GERBER.GERBER_LIMITS.maxRawBytes/1048576} MB：請只輸出單一圖層</span>`;renderLayoutQueue();return}
      try{const u8=new Uint8Array(await readBuf(f)),p=GERBER.parseGerber(u8,{keepDraws:true});
        if(p.error){state.innerHTML=`<span class="err">${esc(p.error)}</span>`;renderLayoutQueue();return}
        UP_LAY_PARSED=p;UP_LAY_BYTES=u8;
        const guess=p.layerGuess||GERBER.gerberLayerFromName(f.name);if(guess&&!$("#upLayLayer").value)$("#upLayLayer").value=guess;
        if(p.sideGuess&&!$("#upLaySide").value)$("#upLaySide").value=p.sideGuess;
        info.textContent=upLayInfoText(p);state.textContent=guess||p.sideGuess?"已依檔案預選圖層與面別；請確認後存入":"";
        renderLayoutQueue();renderLayoutList()}
      catch(e){state.innerHTML=`<span class="err">無法讀取檔案：${esc(e.message)}</span>`}
      return;
    }
    $("#upLayFileName").textContent=`已選取 ${files.length} 個 Gerber 檔案，正在批次解析…`;state.textContent="正在解析多層 Gerber…";
    for(const f of files){
      const pr=guessPartRevFromFilename(f.name);
      if(pr){if(!$("#upLayPart").value)$("#upLayPart").value=pr.part;if(!$("#upLayRev").value)$("#upLayRev").value=pr.rev;}
      if(f.size>GERBER.GERBER_LIMITS.maxRawBytes){UP_LAY_QUEUE.push({file:f,error:`檔案超過 ${GERBER.GERBER_LIMITS.maxRawBytes/1048576} MB 上限`});continue}
      try{
        const u8=new Uint8Array(await readBuf(f)),p=GERBER.parseGerber(u8,{keepDraws:true});
        if(p.error){UP_LAY_QUEUE.push({file:f,error:p.error});continue}
        const layer=p.layerGuess||GERBER.gerberLayerFromName(f.name)||"";
        if(p.sideGuess&&!$("#upLaySide").value)$("#upLaySide").value=p.sideGuess;
        UP_LAY_QUEUE.push({file:f,bytes:u8,parsed:p,layer});
      }catch(e){UP_LAY_QUEUE.push({file:f,error:e.message||"無法讀取"});}
    }
    const okCount=UP_LAY_QUEUE.filter(x=>!x.error).length;
    state.textContent=`已完成 ${okCount}/${files.length} 個檔案解析，請確認各檔圖層與料號後存入`;
    renderLayoutQueue();renderLayoutList();
  }
  file.onchange=()=>{if(file.files&&file.files.length)handleLayFiles(file.files)};
  if(drop){
    drop.addEventListener("dragover",e=>{e.preventDefault();drop.classList.add("is-over")});
    drop.addEventListener("dragleave",()=>drop.classList.remove("is-over"));
    drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("is-over");if(e.dataTransfer?.files?.length)handleLayFiles(e.dataTransfer.files)});
    drop.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();file.click()}});
  }
  const qBox=$("#upLayQueueBox");
  if(qBox){
    qBox.addEventListener("change",e=>{const s=e.target.closest("[data-lay-q-layer]");if(!s)return;const idx=+s.dataset.layQLayer;if(UP_LAY_QUEUE[idx])UP_LAY_QUEUE[idx].layer=s.value});
    qBox.addEventListener("click",e=>{const b=e.target.closest("[data-lay-q-rm]");if(!b)return;const idx=+b.dataset.layQRm;UP_LAY_QUEUE.splice(idx,1);renderLayoutQueue()});
  }
  for(const id of["#upLayPart","#upLayRev"]){const el=$(id);if(el)el.addEventListener("change",renderLayoutList)}
  REF_UPLOAD_SUBMIT.layout=async()=>{
    const part=($("#upLayPart").value||"").trim(),rev=($("#upLayRev").value||"").trim(),side=$("#upLaySide").value,layer=$("#upLayLayer").value;
    if(!part||!rev||!side){state.innerHTML='<span class="err">請填寫料號、版次與面別</span>';return}
    const btn=$("#btnSubmitRef");
    if(UP_LAY_QUEUE.length){
      const ready=UP_LAY_QUEUE.filter(x=>!x.error&&x.parsed&&x.layer);
      const qErr=layoutQueueError(ready);
      if(qErr){state.innerHTML=`<span class="err">${esc(qErr)}</span>`;return}
      if(btn)btn.disabled=true;
      if(typeof setRecProgress==="function")setRecProgress(true);
      const savedNames=[];const errs=[];
      try{
        for(let i=0;i<ready.length;i++){
          const it=ready[i];state.textContent=`正在存入 (${i+1}/${ready.length})：${it.file.name}…`;
          try{
            const rec=await RecDB.create({kind:"layout",part,rev,side,layer:it.layer,name:safeId(it.file.name)||"板面圖檔.gbr"},it.bytes);
            LAYOUT_PARSED.set(rec.id,it.parsed);savedNames.push(rec.name);syncLayoutToCurrentRun(rec);
          }catch(er){errs.push(`${it.file.name}: ${er.message}`)}
        }
        if(errs.length){state.innerHTML=`<span class="err">部分上傳失敗（成功 ${savedNames.length}）：${esc(errs.join("；"))}</span>`}
        else{
          state.innerHTML=`<span class="ok">✓ 已批次存入 ${savedNames.length} 份板面圖檔</span>`;
          UP_LAY_QUEUE=[];file.value="";$("#upLayFileName").textContent="選檔後自動解析圖層類型與範圍並預填下列欄位";info.textContent="";renderLayoutQueue();
        }
        LAYOUT_SEL=null;refreshLayoutRow();renderLayoutList();
        if(typeof renderRecPicker==="function")await renderRecPicker(true);
      }finally{if(btn)btn.disabled=false;if(typeof setRecProgress==="function")setRecProgress(false)}
      return;
    }
    if(!UP_LAY_PARSED){state.innerHTML='<span class="err">請先選取 Gerber 檔</span>';return}
    if(!layer){state.innerHTML='<span class="err">請選擇圖層</span>';return}
    if(layer!=="outline"&&!UP_LAY_PARSED.padCount){state.innerHTML='<span class="err">這個檔案沒有焊墊；只有線段時請選圖層「板框」</span>';return}
    if(layer==="outline"&&!UP_LAY_PARSED.draws.length){state.innerHTML='<span class="err">這個檔案沒有板框線段；請改選錫膏層或銅箔層</span>';return}
    if(btn)btn.disabled=true;state.textContent="正在存入資料庫…";
    if(typeof setRecProgress==="function")setRecProgress(true);
    try{const rec=await RecDB.create({kind:"layout",part,rev,side,layer,name:safeId(UP_LAY_FILE.name)||"板面圖檔.gbr"},UP_LAY_BYTES);
      LAYOUT_PARSED.set(rec.id,UP_LAY_PARSED);
      state.innerHTML=`<span class="ok">✓ 已存入板面圖檔 <span class="mono">${esc(rec.part)}</span> ${esc(rec.rev)}（${esc(rec.side)}，${esc(LAYOUT_LAYER_NAME[layer])}）</span>`;
      UP_LAY_FILE=UP_LAY_PARSED=UP_LAY_BYTES=null;file.value="";$("#upLayFileName").textContent="選檔後自動解析圖層類型與範圍並預填下列欄位";info.textContent="";$("#upLayLayer").value="";
      LAYOUT_SEL=null;refreshLayoutRow();renderLayoutList();syncLayoutToCurrentRun(rec);
      if(typeof renderRecPicker==="function")await renderRecPicker(true);
      if(RETURN_TAB_AFTER_UPLOAD==="import"&&typeof switchPickerTab==="function"){__set_RETURN_TAB_AFTER_UPLOAD(null);closeModal("uploadRefModal");switchPickerTab("import",false);toast("已存入板面圖檔，可繼續匯入步驟")}
    }
    catch(e){state.innerHTML=`<span class="err">上傳失敗：${esc(e.message)}</span>`}
    finally{if(btn)btn.disabled=false;if(typeof setRecProgress==="function")setRecProgress(false)}}
}
function __set_LAST_PLACE_SYNC(v){LAST_PLACE_SYNC=v;return v}
function __set_REC_CONFIRM(v){REC_CONFIRM=v;return v}
function __set_REC_VER(v){REC_VER=v;return v}
function __set_LAYOUT_SEL(v){LAYOUT_SEL=v;return v}
function __set_UP_LAY_FILE(v){UP_LAY_FILE=v;return v}
function __set_UP_LAY_PARSED(v){UP_LAY_PARSED=v;return v}
function __set_UP_LAY_BYTES(v){UP_LAY_BYTES=v;return v}
function __set_UP_LAY_QUEUE(v){UP_LAY_QUEUE=v;return v}
export { adminUsersList, setAdminRole, correctionChoices, layoutQueueError, AUDIT_PAGE, AUDIT_ROWS, LAST_PLACE_SYNC, LAYOUT_PARSED, LAYOUT_SEL, LAYOUT_SEL_GEN, LOAD_ERROR, LocalRec, PICKER_FOCUS_LAYOUT, REC_CONFIRM, REC_VER, REF_UPLOAD_SUBMIT, RecDB, SPI_LC_TEXT, UP_LAY_BYTES, UP_LAY_FILE, UP_LAY_PARSED, UP_LAY_QUEUE, __set_LAST_PLACE_SYNC, __set_LAYOUT_SEL, __set_REC_CONFIRM, __set_REC_VER, __set_UP_LAY_BYTES, __set_UP_LAY_FILE, __set_UP_LAY_PARSED, __set_UP_LAY_QUEUE, applyLayoutAperture, attachLayoutToRun, auditActName, auditFp, auditKind, auditKindName, auditSwitch, auditVer, computeQualitySnapshot, fmtTime, gunzipBytes, gzipBytes, initLayoutForm, layoutIdsFor, layoutKey, layoutRowText, loadLayoutLayers, loadStateModel, newRecId, openAuditDeleteModal, openLayoutRegister, recCheck, recFind, recSame, recWhere, recordView, refreshLayoutRow, renderAdminUsers, renderAudit, renderLayoutList, renderLayoutQueue, renderRecords, runSrc, saveBytes, sha256Hex, sha256js, srcInfo, srcLine, syncLayoutToCurrentRun, upLayInfoText, updateLoadStates };
