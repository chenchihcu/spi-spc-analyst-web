/* ui/records-db.mjs */
import { partSpecBodyCheck } from "../core/core.mjs";
import { deepClean } from "../next/boot-share.mjs";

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
    this.cache=l.map(r=>deepClean(recordView(r)));return this.cache},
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
const fmtTime=t=>t?new Date(t).toLocaleString("zh-TW",{hour12:false}):"—";
/* 下載原始檔（位元組不變）：claude.ai 用平台下載；一般瀏覽器直接下載 */
async function saveBytes(filename,u8){const d=window.claude&&await window.claude.use("downloads").catch(()=>null);
  if(d){await d.save({filename,data:new Blob([u8])});return}
  const url=URL.createObjectURL(new Blob([u8],{type:"application/octet-stream"})),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const runSrc=r=>r&&r.info&&r.info.src||null;

function srcLine(s){return s?`批號 ${s.lot}｜產品料號 ${s.part}${s.supplierWo?"｜廠商工單 "+s.supplierWo:""}${s.outsourceWo?"｜委外工單 "+s.outsourceWo:""}${s.side?"｜"+s.side+" 面":""}｜原始檔 ${s.name}（SHA-256 ${String(s.sha256).slice(0,12)}…，${s.user}，${fmtTime(s.created)}）${s.placePart?`｜座標檔 ${s.placePart} ${s.placeRev}`:""}`:""}
/* 管理者帳號：讀取與授予／撤銷（現行版與新版面共用） */
async function adminUsersList(){const j=await RecDB.jfetch("/api/admin/users");return Array.isArray(j.users)?j.users:[]}
async function setAdminRole(user,isAdmin){return RecDB.jfetch("/api/admin/users",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({user,isAdmin:!!isAdmin})})}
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
export { adminUsersList, setAdminRole, correctionChoices, layoutQueueError, LocalRec, RecDB, fmtTime, recCheck, recordView, runSrc, saveBytes, sha256Hex, srcLine, upLayInfoText };
