/* 量測檔與座標檔的純解析（不碰畫面）：檔名面別、座標檔、加工廠橫排轉直排、文字解碼與 .xlsx 讀取。
   從 src/ui/data-import.mjs 原樣搬出，供現行版匯入與新版面的雲端紀錄共用。 */
import { PLACE_COLS, WIDE_KEY_COLS, autoMap, findCol, headerPlaceUnit, normH, placementSide, safeId, wideCols, wideRole } from "../core/core.mjs";
/* ---------- 加工廠 SPI 格式：橫排（每列一焊墊、各板量測橫向排列，如立榮電子）轉成一列一筆；座標檔補位置與封裝 ---------- */
function detectSide(name){const s=String(name||"");return/(^|[^a-z])(bot|bottom|btm)([^a-z]|$)/i.test(s)?"BOT":/(^|[^a-z])top([^a-z]|$)/i.test(s)?"TOP":""}
/* 座標檔（Layout 匯出的元件座標）：位號、X、Y、封裝、面別、角度；單位換算為 mm */
function parsePlacement(t,unit="mm",selectedSide=""){const n=t.head.map(normH),c=al=>findCol(n,al);
  const iR=c(PLACE_COLS.ref),iX=c(PLACE_COLS.x),iY=c(PLACE_COLS.y),iT=c(PLACE_COLS.pkg),iL=c(PLACE_COLS.side),iO=c(PLACE_COLS.rot);
  if(iR<0||iX<0||iY<0)throw new Error("座標檔需要位號（RefDes）與 X、Y 欄位");
  if(!["mm","mil","inch"].includes(unit))throw new Error("請選擇座標單位");
  if(!["TOP","BOT","BOTH"].includes(selectedSide))throw new Error("請選擇座標檔面別");
  const declared=headerPlaceUnit(t.head);
  if(declared==="conflict"||(declared&&declared!==unit))throw new Error(declared==="conflict"?"座標單位與欄名不一致":`欄名標示 ${declared}，與選取的 ${unit} 不一致`);
  if(selectedSide==="BOTH"&&iL<0)throw new Error("雙面座標檔必須有面別欄位");
  const k=unit==="mil"?0.0254:unit==="inch"?25.4:1,items=[],seen=new Map();
  t.data.forEach((r,i)=>{if(r.every(v=>!String(v??"").trim()))return;
    const ref=safeId(r[iR]),sx=String(r[iX]??"").trim(),sy=String(r[iY]??"").trim(),x=+sx,y=+sy;
    if(!ref||!sx||!sy||!r0(x)||!r0(y))throw new Error(`上傳失敗：座標資料不完整（第 ${i+2} 列，${[!ref&&"RefDes",(!sx||!r0(x))&&"X",(!sy||!r0(y))&&"Y"].filter(Boolean).join("、")}）`);
    const side=iL>=0?placementSide(r[iL]):selectedSide;
    if(!side||(selectedSide!=="BOTH"&&side!==selectedSide))throw new Error(`上傳失敗：面別錯誤（第 ${i+2} 列）`);
    const key=side+"\0"+ref;if(seen.has(key))throw new Error(`上傳失敗：重複位號（${side} ${ref}，第 ${seen.get(key)}、${i+2} 列）`);
    seen.set(key,i+2);items.push({ref,x:x*k,y:y*k,pkg:iT>=0?safeId(r[iT])||"":"",side,rot:iO>=0?+r[iO]||0:0});
  });
  if(!items.length)throw new Error("座標檔沒有可用的位號與座標");
  const top=items.filter(p=>p.side==="TOP").length,bot=items.filter(p=>p.side==="BOT").length;
  if(selectedSide==="BOTH"&&(!top||!bot))throw new Error("雙面座標檔必須同時包含 TOP 與 BOT");
  return{items,unit,auto:false,top,bot,controlled:true,warn:placeUnitWarn(items,unit)}}
/* 座標單位合理性（不阻擋）：選 mm 但元件分布超過 1 m，多半是 mil 檔選錯單位（例：X 7486 mm ≈ 190 mm 的 mil 值） */
const PLACE_MAX_MM=1000;
function placeUnitWarn(items,unit){if(unit!=="mm"||!items.length)return"";let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of items){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y}
  const w=x1-x0,h=y1-y0;return Math.max(w,h)>PLACE_MAX_MM?`座標分布 ${w.toFixed(0)} × ${h.toFixed(0)} mm 超過 ${PLACE_MAX_MM} mm，疑似實際單位為 mil（換算約 ${(w*.0254).toFixed(0)} × ${(h*.0254).toFixed(0)} mm），請確認座標單位`:""}
/* 新登錄座標檔的板面尺寸守衛（只在登錄時阻擋；讀取既有紀錄仍只用上面的提示）。門檻與 lib/controlled-import.mjs 的 placementSizeError 相同 */
const PLACE_SPAN_MIN_MM=5;
function placeSizeErr(items,unit){if(!items||items.length<2)return"";let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of items){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y}
  const w=x1-x0,h=y1-y0,span=Math.max(w,h);
  return span>PLACE_MAX_MM||span<PLACE_SPAN_MIN_MM?`座標分布 ${w.toFixed(1)} × ${h.toFixed(1)} mm（依所選單位 ${unit} 換算），${span>PLACE_MAX_MM?`超過 ${PLACE_MAX_MM}`:`小於 ${PLACE_SPAN_MIN_MM}`} mm，座標單位可能選錯，請確認後重新選擇單位`:""}
function r0(v){return typeof v==="number"&&isFinite(v)}
/* 橫排轉一列一筆。o：{side, place（parsePlacement 結果）, stencil（µm，高度 % 換算用）, st, apertures} */
function unpivotWide(tab,o={}){const w=wideCols(tab.head),R={};
  if(w)for(const b of w.bases){const r=wideRole(b);if(r&&!R[r])R[r]={b,pct:/%/.test(b),mm:/\(mm\)/i.test(b)}}
  const isZsf=w&&w.bases.some(b=>/\(mm\)/i.test(b));
  const isLr=w&&w.bases.some(b=>/\(%\)/i.test(b));
  if(isZsf&&isLr)throw new Error("同一檔案同時包含振順豐 (mm) 與立榮 (%) 橫排欄位，無法判斷格式");
  if(!w||!(R.h||R.v||R.a))throw new Error("不是立榮格式（或振順豐格式）：找不到 Height(%)1、Volume(%)1 或 Volume(mm)1… 這類各板橫排的欄位。請改選「通用格式」，或確認選對檔案");
  const n=tab.head.map(normH),compAliases=WIDE_KEY_COLS.comp,iComp=findCol(n,compAliases),iPad=findCol(n,WIDE_KEY_COLS.pad);
  if(iComp<0){
    const detected=tab.head.slice(0,10).map(h=>`"${h}"`).join(", ");
    throw new Error(`找不到 Component ID（元件位號）欄位。系統支援的別名包括：${compAliases.join(", ")}。目前檔案前 10 個欄位為：[${detected}]。請確認欄位名稱或點擊「下載立榮範本 CSV」比對。`);
  }
  const idx=[...new Set(Object.values(R).flatMap(x=>Object.keys(w.m[x.b]).map(Number)))].sort((a,b)=>a-b),thk=o.stencil||120;
  const split=s=>{const v=safeId(s)||"",m=v.match(/^(.*?)_(\d+)$/);return m?[m[1],m[2]]:[v,""]};
  const sufs=new Set(tab.data.map(c=>split(c[iComp])[1]).filter(Boolean)),useFig=sufs.size>1;
  let shifted=0;const i1=R.h&&w.m[R.h.b][idx[0]],v1=R.v&&w.m[R.v.b][idx[0]],a1=R.a&&w.m[R.a.b][idx[0]];
  const rowsIn=tab.data.map(c=>{if(iPad<0||i1==null||String(c[iPad]??"").trim()!=="")return c;const hv=String(c[i1]??"").trim();
    if(/^\d{1,4}$/.test(hv)&&(v1==null||String(c[v1]??"").trim()==="")&&(a1==null||String(c[a1]??"").trim()==="")){const d=c.slice();d[iPad]=hv;d[i1]="";shifted++;return d}return c});
  tab={head:tab.head,data:rowsIn};
  const P=o.place;let side=o.side==="TOP"||o.side==="BOT"?o.side:"",sideSrc=side?(o.sideSrc||"select"):"",sideHits=null;
  /* 面別未選且檔名無 TOP／BOT：依座標檔兩面各能對上的位號數推定；平手或都對不上維持未知 */
  /* 只用至少有一格高度／體積／面積量測的列投票（錯位的焊墊編號已取回，不算量測） */
  const measured=c=>idx.some(i=>["h","v","a"].some(k=>R[k]&&w.m[R[k].b][i]!=null&&String(c[w.m[R[k].b][i]]??"").trim()!==""));
  if(!side&&P){const refs=new Set(tab.data.filter(measured).map(c=>split(c[iComp])[0]).filter(Boolean)),hit={TOP:new Set(),BOT:new Set()};
    for(const it of P.items)if(refs.has(it.ref)&&hit[it.side])hit[it.side].add(it.ref);
    const t=hit.TOP.size,b=hit.BOT.size;if(t!==b&&Math.max(t,b)>0){side=t>b?"TOP":"BOT";sideSrc="place";sideHits={n:Math.max(t,b),total:refs.size}}}
  const byRef=new Map();if(P&&side)for(const it of P.items)if(it.side===side)byRef.set(it.ref,it);

  const resolveZsfAp=(ref,it)=>{
    let apL=null,apW=null;
    if(it&&(it.apL!=null||it.w!=null)){apL=it.apL||it.w;apW=it.apW||it.d;}
    const grps=o.st&&o.st.aperture&&o.st.aperture.groups;
    if((!apL||!apW)&&grps){
      const g=grps[ref]||(it&&it.pkg&&grps[it.pkg]);
      if(g&&g.L&&g.W){apL=g.L;apW=g.W;}
    }
    if((!apL||!apW)&&o.apertures){
      const oa=o.apertures[ref]||(it&&it.pkg&&o.apertures[it.pkg]);
      if(oa){apL=oa.L;apW=oa.W;}
    }
    return[apL,apW];
  };
  if(isZsf){
    const missing=new Map();
    for(const c of tab.data){
      const[ref]=split(c[iComp]);
      const it=P?byRef.get(ref):null;
      const[apL,apW]=resolveZsfAp(ref,it);
      if(!apL||!apW||!(thk>0)){const pkg=(it&&it.pkg)||"";const key=pkg||ref;if(!missing.has(key))missing.set(key,{ref,pkg,key});}
    }
    if(missing.size>0){
      const list=[...missing.values()];
      throw Object.assign(new Error(`振順豐格式缺少開孔尺寸，請提供開孔長／寬（缺少：${list.slice(0,10).map(x=>x.pkg?`${x.pkg}（${x.ref}）`:x.ref).join("、")}${list.length>10?` 等 ${list.length} 項`:""}）`),{code:"aperture",missing:list});
    }
  }

  const WIDE_SUM_RE=/^(?:min|max|avg|average|mean|median|std|stdev|stddev|sd|total|sum|count|range|cp|cpk)\.?$/i;
  const wideData=tab.data.filter(c=>{const raw=safeId(c[iComp]),p=iPad>=0?safeId(c[iPad]):"";return raw&&!(!p&&WIDE_SUM_RE.test(raw))});
  const padsOf={};wideData.forEach(c=>{const[ref]=split(c[iComp]),p=iPad>=0?safeId(c[iPad]):"";(padsOf[ref]=padsOf[ref]||[]);if(!padsOf[ref].includes(p))padsOf[ref].push(p)});
  const head=["Board",...(useFig?["Figure"]:[]),"Component ID","Raw Component ID","PAD ID",...(P?["X","Y","Package"]:[]),...(R.h?["Height(um)"]:[]),...(R.v?["Volume(%)"]:[]),...(R.a?["Area(%)"]:[]),...(R.ox?["Offset X(um)"]:[]),...(R.oy?["Offset Y(um)"]:[]),...(R.r?["Result"]:[])];
  const data=[],missing=new Set(),other=new Set(),matched=new Set();
  for(const c of wideData){const[ref,fig]=split(c[iComp]),pad=iPad>=0?safeId(c[iPad]):"";if(!ref)continue;
    let xy=null,pkg="",it=null;
    if(P){
      it=byRef.get(ref)||null;
      if(!side)pkg=(ref.match(/^[A-Za-z]+/)||[ref])[0];
      else if(it){
        matched.add(ref);
        // 元件中心不是焊墊座標。X/Y 欄保持空白，精確位置圖會顯示無焊墊座標。
        pkg=it.pkg;
      } else {
        missing.add(ref);
        if(P.items.some(x=>x.ref===ref&&x.side!==side))other.add(ref);
        pkg=(ref.match(/^[A-Za-z]+/)||[ref])[0];
      }
    }
    const[apL,apW]=resolveZsfAp(ref,it);
    for(const i of idx){const v=x=>R[x]&&w.m[R[x].b][i]!=null?String(c[w.m[R[x].b][i]]??"").trim():"";
      let h=v("h"),vol=v("v"),area=v("a");
      if(isZsf){
        if(h!==""&&isFinite(+h)) h=String(+(+h*1000).toFixed(2));
        if(area!==""&&isFinite(+area)&&apL&&apW) area=String(+(+area/(apL*apW)*100).toFixed(2));
        if(vol!==""&&isFinite(+vol)&&apL&&apW&&thk) vol=String(+(+vol/(apL*apW*(thk/1000))*100).toFixed(2));
      } else {
        if(h!==""&&isFinite(+h)&&R.h&&R.h.pct) h=String(+(+h/100*thk).toFixed(2));
      }
      data.push(["B"+String(i).padStart(2,"0"),...(useFig?[fig]:[]),ref,String(c[iComp]??""),pad,...(P?[xy?String(xy[0]):"",xy?String(xy[1]):"",pkg]:[]),...(R.h?[h]:[]),...(R.v?[vol]:[]),...(R.a?[area]:[]),...(R.ox?[v("ox")]:[]),...(R.oy?[v("oy")]:[]),...(R.r?[v("r")]:[])])}}
  if(!data.length)throw new Error("轉換後沒有資料列");
  return{tab:{head,data},info:{side,sideSrc,sideHits,boards:idx.length,pads:tab.data.length,comps:Object.keys(padsOf).length,shifted,hPct:!!(R.h&&R.h.pct),thk,fig:useFig?sufs.size:0,isZsf,
    place:P?{matched:matched.size,missing:[...missing].sort(),other:[...other].sort(),pending:!side}:null}}}
/* 文字解碼：先以 UTF-8 解碼，出現亂碼時改用 Big5（台灣廠商機台常見的 CSV 編碼） */
function decodeBytes(b){const u=new TextDecoder("utf-8").decode(b);if(!u.includes("\uFFFD"))return u;try{return new TextDecoder("big5").decode(b)}catch(e){return u}}
/* ---------- Excel（.xlsx）讀取：不需外部函式庫；解 zip（瀏覽器內建解壓）＋讀取工作表 XML ---------- */
/* 解壓 .xlsx 內的單一檔案，累計大小超過上限即中止（防止惡意壓縮檔讓分頁記憶體爆掉） */
/* 上限可由測試注入較小的值（window.SPI_TEST_LIMITS），正式環境為 150／300 MB */
const XLSX_LIM=(typeof window!=="undefined"&&window.SPI_TEST_LIMITS)||{},XLSX_ENTRY_MAX=XLSX_LIM.xlsxEntry||150*1048576,XLSX_TOTAL_MAX=XLSX_LIM.xlsxTotal||300*1048576;let xlsxTotal=0;
async function inflateCapped(raw){const rd=new Response(raw).body.pipeThrough(new DecompressionStream("deflate-raw")).getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;xlsxTotal+=value.length;
    if(n>XLSX_ENTRY_MAX||xlsxTotal>XLSX_TOTAL_MAX){rd.cancel();throw new Error("Excel 檔解壓後過大（超過 150 MB），請改用 CSV 或分割檔案")}parts.push(value)}
  const all=new Uint8Array(n);let o=0;for(const x of parts){all.set(x,o);o+=x.length}return new TextDecoder().decode(all)}
async function unzipEntries(buf){xlsxTotal=0;const u=new Uint8Array(buf),dv=new DataView(buf);let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw new Error("不是有效的 .xlsx 檔（找不到壓縮目錄）");
  const n=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const out={},td=new TextDecoder();
  for(let k=0;k<n;k++){if(dv.getUint32(p,true)!==0x02014b50)throw new Error(".xlsx 壓縮目錄損毀");
    const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),lo=dv.getUint32(p+42,true);
    const name=td.decode(u.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    out[name]=async()=>{const ds=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true),raw=u.subarray(ds,ds+csize);
      if(method===0){xlsxTotal+=raw.length;if(raw.length>XLSX_ENTRY_MAX||xlsxTotal>XLSX_TOTAL_MAX)throw new Error("Excel 檔解壓後過大（超過 150 MB），請改用 CSV 或分割檔案");return td.decode(raw)}if(method!==8)throw new Error("不支援的 .xlsx 壓縮方式");
      return inflateCapped(raw)}}
  return out}
const X=(doc,tag)=>[...doc.getElementsByTagNameNS("*",tag)];
const xmlDoc=t=>{const d=new DOMParser().parseFromString(t,"application/xml");if(d.getElementsByTagName("parsererror").length)throw new Error(".xlsx 內容格式錯誤");return d};
function colIdx(ref){let n=0;for(const ch of ref){const c=ch.charCodeAt(0);if(c<65||c>90)break;n=n*26+c-64}return n-1}
function xlDate(v){const ms=Math.round((v-25569)*86400000),d=new Date(ms),p=x=>String(x).padStart(2,"0");
  const day=`${d.getUTCFullYear()}-${p(d.getUTCMonth()+1)}-${p(d.getUTCDate())}`;return v%1?`${day} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`:day}
async function xlsxTable(buf){if(!window.DecompressionStream)throw new Error("此瀏覽器不支援讀取 .xlsx，請另存為 CSV");
  const z=await unzipEntries(buf),get=async n=>z[n]?z[n]():null;
  const wb=await get("xl/workbook.xml");if(!wb)throw new Error("不是有效的 Excel 檔（缺少活頁簿）");
  const wd=xmlDoc(wb),sheets=X(wd,"sheet"),rels=xmlDoc(await get("xl/_rels/workbook.xml.rels")||"<r/>");
  const tgt=id=>{const r=X(rels,"Relationship").find(x=>x.getAttribute("Id")===id);if(!r)return null;const t=r.getAttribute("Target");return t.startsWith("/")?t.slice(1):"xl/"+t.replace(/^\.\//,"")};
  const sst=await get("xl/sharedStrings.xml"),strs=sst?X(xmlDoc(sst),"si").map(si=>X(si,"t").map(t=>t.textContent).join("")):[];
  // 日期格式：內建 14–22、45–47，或自訂格式含年月日時分秒；百分比格式：內建 9/10 或自訂格式含 %
  const sty=await get("xl/styles.xml"),dateXf=[],pctXf=[];
  let pctCount=0;
  if(sty){const sd=xmlDoc(sty),custom={};X(sd,"numFmt").forEach(f=>custom[f.getAttribute("numFmtId")]=f.getAttribute("formatCode")||"");
    const xfs=X(sd,"cellXfs")[0];if(xfs)X(xfs,"xf").forEach((xf,i)=>{const id=+xf.getAttribute("numFmtId")||0,code=(custom[id]||"").replace(/"[^"]*"|\[[^\]]*\]|\\./g,"");dateXf[i]=(id>=14&&id<=22)||(id>=45&&id<=47)||/[ymdhs]/i.test(code);pctXf[i]=id===9||id===10||/%/.test(code)})}
  /* 依標題列能自動對應的欄位數（板號、焊墊、元件、量測項目）選工作表：分數最高者優先，同分取較前面的；
     因此第一個工作表只會被「辨識欄位更多」的工作表取代，說明頁或只有一個通用欄名的摘要頁不會勝出 */
  let pick=null,name="",fallback=null;
  for(const sh of sheets){const path=tgt(sh.getAttribute("r:id")||sh.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id"));const t=path&&await get(path);if(!t)continue;
    const rows=X(xmlDoc(t),"row");if(rows.length<2)continue;const g=sheetGrid(rows);if(g.length<2)continue;
    const m=autoMap(g[0].map(h=>h.trim())),sc=["board","pad","comp","volume","height","area","offx","offy"].filter(k=>m[k]!=null).length;
    if(!fallback||sc>fallback[2])fallback=[g,sh.getAttribute("name")||"",sc]}
  if(fallback)[pick,name]=fallback;
  if(!pick)throw new Error("Excel 檔中找不到有資料的工作表（至少需要標題列與 1 列資料）");
  const grid=pick;
  function sheetGrid(rowsEl){const grid=[];for(let ri=0;ri<rowsEl.length;ri++){const row=rowsEl[ri],line=[];const cells=row.children||X(row,"c");for(let ci=0;ci<cells.length;ci++){const c=cells[ci];if(c.nodeName&&!c.nodeName.endsWith("c")&&c.nodeName!=="c")continue;const ref=c.getAttribute("r"),i=ref?colIdx(ref):line.length,t=c.getAttribute("t");let val="",vEl=null;if(c.children)for(let k=0;k<c.children.length;k++){const nn=c.children[k].nodeName;if(nn==="v"||nn.endsWith(":v")){vEl=c.children[k];break}}else vEl=X(c,"v")[0];
      if(t==="s")val=vEl?strs[+vEl.textContent]??"":"";else if(t==="inlineStr"){const tEls=X(c,"t");val=tEls.map(x=>x.textContent).join("");}else if(t==="b")val=vEl&&vEl.textContent==="1"?"TRUE":"FALSE";
      else if(vEl){val=vEl.textContent;const sIdx=+c.getAttribute("s")||0;if(t!=="str"&&t!=="e"){if(dateXf[sIdx]&&isFinite(+val))val=xlDate(+val);else if(pctXf[sIdx]&&isFinite(+val)){val=String(+(+val*100).toFixed(6));pctCount++;}}}
      line[i]=safeId(String(val).replace(/[\r\n\t]+/g," "));}
    if(line.some(x=>x!=null&&x!==""))grid.push(Array.from(line,x=>x??""));}return grid;}
  if(grid.length<2)throw new Error("至少需要標題列與 1 列資料");
  const w=grid[0].length,head=grid[0].map(h=>h.trim()),data=grid.slice(1).map(r=>{const o=r.slice(0,w);while(o.length<w)o.push("");return o.map(x=>x.trim())});
  const notes=[];if(sheets.length>1)notes.push(`已依標題列可辨識欄位數選取工作表「${safeId(name)}」（共 ${sheets.length} 個工作表）`);
  if(pctCount>0)notes.push(`已依 Excel 百分比格式換算 ${pctCount} 格`);
  return{tab:{head,data},note:notes.join("；"),pctCount}}
export { PLACE_MAX_MM, PLACE_SPAN_MIN_MM, X, XLSX_ENTRY_MAX, XLSX_LIM, XLSX_TOTAL_MAX, colIdx, decodeBytes, detectSide, inflateCapped, parsePlacement, placeSizeErr, placeUnitWarn, r0, unpivotWide, unzipEntries, xlDate, xlsxTable, xlsxTotal, xmlDoc };
