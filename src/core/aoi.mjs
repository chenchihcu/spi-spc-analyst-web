/* core/aoi.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { normH, safeId } from "../../lib/import-schema.mjs";
import { welch } from "./advanced.mjs";
import { wilson } from "./runs-compare.mjs";
import { mean, minMax, rng } from "./stats-base.mjs";
import { OKCODES, csvTable } from "../domain/import.mjs";
import { hasAnySpec, hasLsl, hasUsl, specTgtFallback } from "../domain/scope.mjs";
import { S } from "../domain/state.mjs";
/* ============ SPI × 回焊後 AOI / X-ray 關聯 ============ */
function normPadKey(k){
  return String(k||"").trim().toUpperCase().replace(/[\s_]/g,"-").replace(/-0+(\d+)/g,"-$1");
}
function parseAOI(textOrTab){const tab=typeof textOrTab==="string"?csvTable(textOrTab):textOrTab,n=tab.head.map(normH),fi=al=>n.findIndex(h=>al.includes(h));
  const ib=fi(["board","boardid","板號","板","pcb","pcbid","barcode","boardbarcode","serial","panel","panelid","boardno"]),ifg=fi(["figure","figureid","子板"]),ip=fi(["pad","padid","焊墊","pinid"]),ic=fi(["comp","component","componentid","元件","refdes","ref","位號","location"]),ipn=fi(["pin","pinnumber","腳位"]);
  const ir=fi(["result","判定","judge","status","結果","aoiresult","xrayresult"]),idf=fi(["defect","defecttype","不良","不良類型","code","defectcode"]);
  if(ib<0||(ip<0&&ic<0)||(ir<0&&idf<0))throw new Error("AOI 檔需包含：板號、焊墊或元件位號、判定或不良類型欄位");
  return tab.data.map(c0=>{const c=c0.map(safeId),res=ir>=0?c[ir]:"",dft=idf>=0?c[idf]:"",resBlank=!String(res).trim(),dftBad=!!String(dft).trim()&&!OKCODES.includes(String(dft).trim().toLowerCase()),
    // N10：判定空白不是 OK。空白且無不良類型標 unknown（不計不良、也不計合格，aoiCorr 另計筆數揭露）；
    // 空白但有不良類型仍判不良。OKCODES 含 "" 是給「只有不良類型欄、空白=無不良」的舊格式，不能用在判定欄。
    ng=resBlank?dftBad:!OKCODES.includes(String(res).trim().toLowerCase()),unknown=resBlank&&!dftBad;
    const comp=ic>=0?c[ic]:null,pin=ipn>=0?c[ipn]:null,board=ifg>=0&&c[ifg]?`${c[ib]}-${c[ifg]}`:c[ib];
    let padStr=ip>=0?c[ip]:null;
    if(comp&&padStr&&!padStr.toUpperCase().startsWith(comp.toUpperCase()+"-")&&!padStr.toUpperCase().startsWith(comp.toUpperCase()))padStr=`${comp}-${padStr}`;
    else if(!padStr&&comp&&pin)padStr=`${comp}-${pin}`;
    return{board,pad:padStr,comp,ng,unknown,code:dft||res}})}
function sampleAOI(st){const r=rng(777),out=["Board,Pad,Component,Result,Defect"];
  for(const x of st.rows){let p=.0008;if(x.volume!=null&&x.volume<78)p+=.05*Math.pow((78-x.volume)/10,1.6);if(x.volume!=null&&x.volume>128)p+=.02*((x.volume-128)/8);
    if(x.area!=null&&x.area>122)p+=.04*((x.area-122)/6);if(Math.abs(x.offx||0)>55||Math.abs(x.offy||0)>55)p+=.03;
    const ng=r()<p,code=!ng?"":x.volume<85?"空焊／少錫":x.area>118?"連錫":"偏移";out.push([x.board,x.pad,x.comp,ng?"NG":"OK",code].join(","))}
  return out.join("\n")}
function aoiCorr(st,aoi,m,bw){
  // B23：分箱寬度非正有限值會讓 bins 迴圈無限/退化，入口 fail-closed 回 err；舊呼叫未傳 bw/m 用預設（volume/10），不誤擋交集比對
  if(bw===undefined)bw=10;
  if(m===undefined)m="volume";
  if(!(typeof bw==="number"&&isFinite(bw)&&bw>0))return{err:"分箱寬度須為正數",n:0,matched:0,boardsAOI:0,boardsMatched:0};
  if(Array.isArray(st)&&!aoi){aoi=st;st=S;}
  else if(Array.isArray(st)&&Array.isArray(aoi)){
    const isStAOI=st.some(x=>x.ng!=null||x.code!=null);
    if(isStAOI){const actualAoi=st;st={rows:aoi};aoi=actualAoi;}
    else{st={rows:st};}
  }
  const aoiList=Array.isArray(aoi)?aoi:[];
  const rows=(st&&st.rows)||(Array.isArray(st)?st:[]);
  const boardsA=new Set(aoiList.map(a=>String(a.board||"").trim())),boardsSPI=new Set(rows.map(r=>String(r.board||"").trim()));
  const boardsIntersect=new Set([...boardsA].filter(b=>boardsSPI.has(b)));
  const boardsAOI=boardsA.size,boardsMatched=boardsIntersect.size;

  /* 有焊墊就只算那個焊墊；只有元件位號時才擴大到整顆元件（compOnlyNG 記幾筆，畫面要說明） */
  const padNG=new Set(),compNG=new Set(),codes={};let compOnlyNG=0;
  aoi.forEach(a=>{if(a.ng){
    const bStr=String(a.board||"").trim();
    if(a.pad)padNG.add(bStr+"|"+normPadKey(a.pad));
    else if(a.comp){compNG.add(bStr+"|"+String(a.comp).trim().toUpperCase());if(boardsIntersect.has(bStr))compOnlyNG++}
    codes[a.code||"NG"]=(codes[a.code||"NG"]||0)+1;
  }});

  const matchedBoardRows=(st.rows||[]).filter(r=>boardsIntersect.has(String(r.board||"").trim()));
  const spiPadsInMatchedBoards=matchedBoardRows.length;
  const aoiPadSet=new Set(aoi.filter(a=>boardsIntersect.has(String(a.board||"").trim())&&a.pad).map(a=>String(a.board||"").trim()+"|"+normPadKey(a.pad)));
  const padsMatched=aoiPadSet.size;

  // N10：判定空白（unknown）的焊墊不計入分母——不知道合格與否，不能當 OK 稀釋不良率
  const unknownPads=new Set(aoiList.filter(a=>a.unknown&&a.pad).map(a=>String(a.board||"").trim()+"|"+normPadKey(a.pad)));
  const aoiUnknown=aoiList.filter(a=>a.unknown).length;
  const R=matchedBoardRows.filter(r=>r[m]!=null&&!unknownPads.has(String(r.board||"").trim()+"|"+normPadKey(r.pad))).map(r=>{
    const bStr=String(r.board||"").trim();
    const isNG=padNG.has(bStr+"|"+normPadKey(r.pad))||(r.comp&&compNG.has(bStr+"|"+String(r.comp).trim().toUpperCase()));
    return{v:r[m],ng:isNG};
  });

  /* 不良的焊墊在同一片板的 SPI 資料裡找不到：不猜，回報筆數 */
  const spiPads=new Set(matchedBoardRows.map(r=>String(r.board||"").trim()+"|"+normPadKey(r.pad)));
  const ngUnmatched=aoiList.filter(a=>a.ng&&a.pad&&boardsIntersect.has(String(a.board||"").trim())&&!spiPads.has(String(a.board||"").trim()+"|"+normPadKey(a.pad))).length;

  if(R.length<30)return{compOnlyNG,ngUnmatched,aoiUnknown,n:R.length,matched:boardsMatched,boardsAOI,boardsMatched,padsMatched,spiPadsInMatchedBoards,aoiCount:aoi.length};
  const vs=R.map(r=>r.v),[vLo,vHi]=minMax(vs,v=>v),lo=Math.floor(vLo/bw)*bw,hi=Math.ceil(vHi/bw)*bw,bins=[];
  for(let x=lo;x<hi;x+=bw){const inb=R.filter(r=>r.v>=x&&r.v<x+bw),k=inb.filter(r=>r.ng).length;bins.push({lo:x,hi:x+bw,n:inb.length,k,rate:inb.length?k/inb.length:NaN,ci:wilson(k,inb.length)})}
  const sp=st.specs[m],tgt=specTgtFallback(sp,mean(vs)),ci=bins.findIndex(b=>tgt>=b.lo&&tgt<b.hi);
  /* 門檻只由目標值附近 3 箱推算。目標值在資料範圍外時 ci 為 -1，用它應在的箱位 tc 找相鄰箱，不從最低的箱外推；附近沒有樣本時 thr 為 NaN（無法計算） */
  const tc=ci>=0?ci:Math.floor((tgt-lo)/bw),cen=bins.filter((b,i)=>Math.abs(i-tc)<=1),cn=cen.reduce((s,b)=>s+b.n,0),ck=cen.reduce((s,b)=>s+b.k,0),base=cn?ck/cn:NaN,thr=Math.max(3*base,base+.005);
  /* 建議窗口：從目標值所在的箱往兩側延伸，每一箱（含目標值那一箱）都要至少 20 筆且不良率不超過門檻。
     目標值那一箱不合格就沒有窗口，winNA 記原因：thr 門檻算不出來、range 目標值在資料範圍外、n 樣本不足、thr100 門檻達 100% 分不出好壞、rate 不良率超過門檻 */
  const okBin=b=>b.n>=20&&b.rate<=thr,cb=bins[ci];
  const why=!isFinite(thr)?"thr":!cb?"range":cb.n<20?"n":thr>=1?"thr100":!okBin(cb)?"rate":null;
  const winNA=!why?null:cb?{why,lo:cb.lo,hi:cb.hi,n:cb.n,rate:cb.rate}:{why};
  let L=ci,H=ci;if(!why){while(L>0&&okBin(bins[L-1]))L--;while(H<bins.length-1&&okBin(bins[H+1]))H++}
  const ngv=R.filter(r=>r.ng).map(r=>r.v),okv=R.filter(r=>!r.ng).map(r=>r.v),inSpec=sp&&hasAnySpec(sp)?R.filter(r=>r.ng&&(!hasLsl(sp)||r.v>=sp.lsl)&&(!hasUsl(sp)||r.v<=sp.usl)).length:NaN;
  return{compOnlyNG,ngUnmatched,aoiUnknown,n:R.length,matched:boardsMatched,boardsAOI,boardsMatched,padsMatched,spiPadsInMatchedBoards,aoiCount:aoi.length,bins,base,thr,win:why?null:[bins[L].lo,bins[H].hi],winNA,nNG:ngv.length,ngMean:ngv.length?mean(ngv):NaN,okMean:okv.length?mean(okv):NaN,escape:ngv.length?inSpec/ngv.length:NaN,codes,welch:welch(ngv,okv)}}

export { aoiCorr, normPadKey, parseAOI, sampleAOI };
