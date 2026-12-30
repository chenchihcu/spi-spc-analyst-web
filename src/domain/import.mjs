/* domain/import.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { NUMF, autoMap, normH, safeId } from "../../lib/import-schema.mjs";
import { orderRows, unwrapMidnight } from "./board-order.mjs";
import { ALL_GRP, S } from "./state.mjs";
import { parseNumInput } from "./num-parse.mjs";
/* ============ CSV ============ */
/* ============ 匯入：欄位對應與機台格式設定 ============ */
/* import-schema：改由 lib/import-schema.mjs 匯入 */
const OKCODES=["ok","pass","good","0","","g","合格","正常"];
function csvTable(text){
  const clean=String(text||"").replace(/^\uFEFF/,"");
  let inQ=false,counts={",":0,"\t":0,";":0};
  for(let i=0;i<clean.length;i++){
    const ch=clean[i];
    if(ch==='"'){if(inQ&&clean[i+1]==='"')i++;else inQ=!inQ}
    else if(!inQ&&(ch==="\r"||ch==="\n"))break;
    else if(!inQ&&ch in counts)counts[ch]++;
  }
  const delim=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0][0]||",";

  const rows=[];let row=[],field="",inQuote=false,quoteRow=0,line=1; // line：檔案的實際列號，空白列與引號內的換行都算
  for(let i=0;i<clean.length;i++){
    const ch=clean[i];
    if(ch==="\r"||(ch==="\n"&&clean[i-1]!=="\r"))line++;
    if(inQuote){
      if(ch==='"'){
        if(i+1<clean.length&&clean[i+1]==='"'){field+='"';i++}
        else inQuote=false;
      }else field+=ch;
    }else{
      if(ch==='"'){inQuote=true;quoteRow=line}
      else if(ch===delim){row.push(field.trim());field=""}
      else if(ch==="\r"){
        if(i+1<clean.length&&clean[i+1]==="\n")i++;
        row.push(field.trim());field="";
        if(row.some(c=>c!==""))rows.push(row);
        row=[];
      }else if(ch==="\n"){
        row.push(field.trim());field="";
        if(row.some(c=>c!==""))rows.push(row);
        row=[];
      }else field+=ch;
    }
  }
  if(inQuote)throw new Error(`CSV 第 ${quoteRow} 列引號未關閉（未閉合引號），後段資料無法可靠解析，請修正檔案後重新匯入`);
  if(field!==""||row.length>0){row.push(field.trim());if(row.some(c=>c!==""))rows.push(row)}
  if(rows.length<2)throw new Error("至少需要標題列與 1 列資料");
  return{head:rows[0],data:rows.slice(1),delim};
}
function guessOpts(head,map){const raw=i=>i!=null?String(head[i]||""):"",h=raw(map.height),off=raw(map.offx),heightUnit=/mm/i.test(h)?"mm":/(?:um|µm|μm)/i.test(h)?"um":"unknown";return{offUnit:/%/.test(off)?"pct":/mm/i.test(off)&&!/(?:um|µm|μm)/i.test(off)?"mm":"um",heightUnit,volBasis:"aperture"}}
const GROUP_BASIS_LABELS={package:"封裝",refdes:"位號",prefix:"位號前綴",other:"其他",mixed:"封裝／位號混合"};
function groupBasisOfRow(r){
  if(r&&["package","refdes","prefix","other"].includes(r.groupBasis))return r.groupBasis;
  if(r&&r.pkg)return"package";
  if(r&&r.groupInferred)return"refdes";
  if(r&&r.comp)return r.group&&r.group!==r.comp?"prefix":"refdes";
  return"other";
}
function groupBasisForRows(rows){const b=new Set((rows||[]).map(groupBasisOfRow));return b.size>1?"mixed":b.values().next().value||"other"}
function groupBasisLabel(basis){return GROUP_BASIS_LABELS[basis]||"其他"}
function currentGroupBasis(){return groupBasisForRows(S&&S.rows||[])}
const MONTHS=["january","february","march","april","may","june","july","august","september","october","november","december"];
/** 月份寫英文的日期（1-Dec-2026、01/DEC/26、Dec 1, 2026、2026-Dec-01，後面可接時刻）→「YYYY-MM-DD 其餘」；不是這種寫法回 null。
    交給瀏覽器的 Date.parse 會用使用者電腦的時區，這裡先換成數字日期，和其他寫法一樣固定以台北時區解讀 */
function monthNameDate(s){
  const t=String(s??"").trim();
  if(!/[A-Za-z]{3}/.test(t))return null;
  let m,y,mon,d;
  if((m=/^(\d{1,2})[\s\-/.]+([A-Za-z]{3,9})\.?[\s\-/.,]+(\d{4}|\d{2})(?=$|[\sT,])/.exec(t)))[,d,mon,y]=m;
  else if((m=/^([A-Za-z]{3,9})\.?[\s\-/.]+(\d{1,2})[\s\-/.,]+(\d{4})(?=$|[\sT,])/.exec(t)))[,mon,d,y]=m;
  else if((m=/^(\d{4})[\s\-/.]+([A-Za-z]{3,9})\.?[\s\-/.]+(\d{1,2})(?=$|[\sT,])/.exec(t)))[,y,mon,d]=m;
  else return null;
  const w=mon.toLowerCase(),mi=MONTHS.findIndex(x=>x.startsWith(w))+1;
  if(!mi)return null;
  const rest=t.slice(m[0].length).replace(/^[\sT,]+/,"");
  return `${y.length===2?"20"+y:y}-${String(mi).padStart(2,"0")}-${d.padStart(2,"0")}${rest?" "+rest:""}`}
function buildRows(tab,map,opts={},sub=5){
  const o={offUnit:"um",heightUnit:"unknown",volBasis:"aperture",dupMode:"last",dateFormat:"auto",groupFallback:"comp",decimalSep:"auto",...opts},col=k=>map[k];
  const mets=["height","area","volume","offx","offy"].filter(k=>col(k)!=null);
  let guessedVolume=null;
  if(!mets.length){const ni=(tab.data[0]||[]).findIndex((v,i)=>v!==""&&isFinite(+v)&&!Object.values(map).includes(i));if(ni<0)throw new Error("找不到數值欄位（高度 / 面積 / 體積 / 偏移），請在欄位對應中指定");map={...map,volume:ni};mets.push("volume");guessedVolume=String(tab.head[ni]??"")||`第 ${ni+1} 欄`}

  const isSemi=tab.delim===";";
  const activeNumFields=NUMF.filter(k=>col(k)!=null);
  const numColModes={};
  /* 逗號是小數點還是千分位：「0,125」「1,5」「1,2345」只可能是小數；「1,234,567」「1,234.5」只可能是千分位；
     整欄只有「125,000」這種一組三位數時兩種都說得通，不猜，丟出 code="decimal_sep" 請使用者選（健檢 H2：
     以前一律當千分位，mm 三位小數 0,125 會變成 125000，放大 1000 倍且沒有警告）。 */
  const ambiguousDec=[];
  for(const k of activeNumFields){
    const cIdx=col(k);
    let hasCommaDec=false,hasThousands=false,amb=null;
    if(!isSemi&&o.decimalSep==="auto"){
      let checked=0;
      for(let i=0;i<tab.data.length&&checked<2000;i++){
        const row=tab.data[i];
        if(!row||row[cIdx]==null)continue;
        const v=String(row[cIdx]).trim().replace(/%$/,"").trim();
        if(!v)continue;
        checked++;
        if(/^-?\d+,\d{1,2}$/.test(v)||/^-?\d+,\d{4,}$/.test(v)||/^-?0,\d+$/.test(v)){
          hasCommaDec=true;
          break;
        }
        if(/^-?\d{1,3}(,\d{3}){2,}(\.\d+)?$/.test(v)||/^-?\d{1,3}(,\d{3})+\.\d+$/.test(v))hasThousands=true;
        else if(amb==null&&/^-?\d{1,3},\d{3}$/.test(v))amb=v;
      }
      if(!hasCommaDec&&!hasThousands&&amb!=null)ambiguousDec.push({col:k,colName:tab.head[cIdx],sample:amb});
    }
    numColModes[k]=isSemi||hasCommaDec||(!isSemi&&o.decimalSep==="comma");
  }
  if(ambiguousDec.length){
    const a=ambiguousDec[0];
    throw Object.assign(new Error(`「${a.colName}」欄的「${a.sample}」可能是小數（${a.sample.replace(",",".")}）也可能是千分位（${a.sample.replace(",","")}），請選逗號的意思`),{code:"decimal_sep",cols:ambiguousDec});
  }
  const unparsed=[];

  let detectedDateFmt=o.dateFormat;
  let ambiguousDate=false,ambiguousSample="",dateConflict=null;
  if(detectedDateFmt==="auto"&&(col("date")!=null||col("time")!=null)){
    const seenFmt=new Map();let hasAmb=false,ambSample="";
    /* 掃完整個檔案找日期順序的證據：只掃前段會漏掉後段才出現的另一種順序，靜默用先看到的那種讀全部。
       同時有兩種順序的證據（或年月日混著分不清日月的年尾寫法）就是格式衝突，標 ambiguous 請使用者選，
       不以優先序默默決定；確認衝突後可提早停。 */
    for(let i=0;i<tab.data.length&&seenFmt.size<2;i++){
      const r=tab.data[i];if(!r)continue;
      const d=col("date")!=null?r[col("date")]:null;
      const t=col("time")!=null?r[col("time")]:null;
      const s=d||t;if(!s)continue;
      if(monthNameDate(s))continue;   /* 1-Dec-2026：月份寫英文，本身就分得清日月 */
      const seg=String(s).trim().split(/[ T]/)[0];
      const pts=seg.split(/[\/\-\.]/);
      if(pts.length>=3&&/^\d+$/.test(pts[0])&&/^\d+$/.test(pts[1])){
        const[p1,p2,p3]=pts;
        const n1=parseInt(p1,10),n2=parseInt(p2,10);
        if(p1.length===4){if(!seenFmt.has("YMD"))seenFmt.set("YMD",seg)}
        else if(p3.length===4){
          if(n1>12){if(!seenFmt.has("DMY"))seenFmt.set("DMY",seg)}
          else if(n2>12){if(!seenFmt.has("MDY"))seenFmt.set("MDY",seg)}
          else{if(!hasAmb)ambSample=seg;hasAmb=true}
        }
      }
    }
    if(seenFmt.size>1||(seenFmt.has("YMD")&&hasAmb)){
      ambiguousDate=true;detectedDateFmt="YMD";
      dateConflict=[...seenFmt.values(),...(seenFmt.size>1?[]:[ambSample])];
      ambiguousSample=dateConflict.join(" 與 ");
    }
    else if(seenFmt.size===1)detectedDateFmt=seenFmt.keys().next().value;
    else if(hasAmb){ambiguousDate=true;detectedDateFmt="YMD";ambiguousSample=ambSample;}
    else detectedDateFmt="YMD";
  }

  let badDates=0;   /* N23：日期/時刻無效（2/30、13 月、25 時…）筆數，計入 read 揭露，不靜默丟棄 */
  let badDateFmt=0,fmtUnknown=false;   /* 讀不懂的寫法（非英文月份等）另計，不說成日期無效 */
  const parseDt=(d,t)=>{
    fmtUnknown=false;
    if(!d&&!t)return null;
    let full="";
    if(t&&(/\d{4}[\/\-\.]/.test(t)||/T\d/.test(t)||monthNameDate(t)))full=String(t).trim();
    else if(d){full=String(d).trim();if(t)full+=" "+String(t).trim();}
    else full="1970-01-01 "+String(t).trim();
    full=monthNameDate(full)||full;
    const parts=full.split(/[ T]/);
    const dPart=parts[0],tPart=parts.slice(1).join(" ")||"00:00:00";
    const dTokens=dPart.split(/[\/\-\.]/);
    let isoD=dPart;
    if(dTokens.length===3){
      let y,m,day;
      /* 年在前（四位數開頭）本身就分得出來，不受使用者選的日月順序影響 */
      if(dTokens[0].length===4){y=dTokens[0];m=dTokens[1].padStart(2,"0");day=dTokens[2].padStart(2,"0");}
      else if(detectedDateFmt==="DMY"){day=dTokens[0].padStart(2,"0");m=dTokens[1].padStart(2,"0");y=dTokens[2];}
      else if(detectedDateFmt==="MDY"){m=dTokens[0].padStart(2,"0");day=dTokens[1].padStart(2,"0");y=dTokens[2];}
      else{y=dTokens[0];m=dTokens[1].padStart(2,"0");day=dTokens[2].padStart(2,"0");}
      isoD=`${y}-${m}-${day}`;
      /* N23：無效日曆日（2026-02-30、2026-13-01）Date.parse 會滾動成別天或 NaN；
         先驗證月/日（含閏年），無效直接回 NaN 由呼叫端計數揭露，不滾動、不冒充別天 */
      const yi=parseInt(y,10),mi=parseInt(m,10),di=parseInt(day,10);
      if(!Number.isFinite(yi)||!Number.isFinite(mi)||!Number.isFinite(di)){fmtUnknown=true;return NaN}
      const dim=[31,(yi%4===0&&yi%100!==0)||yi%400===0?29:28,31,30,31,30,31,31,30,31,30,31][mi-1];
      if(!(mi>=1&&mi<=12)||!(di>=1&&di<=dim))return NaN;
    }
    let cleanT=tPart.replace(/上午|am/ig,"").trim();
    const isPM=/下午|pm/i.test(tPart),isAM=/上午|am/i.test(tPart);
    cleanT=cleanT.replace(/下午|pm/ig,"").trim();
    const tTokens=cleanT.split(":");
    if(tTokens.length>=2){
      let h=parseInt(tTokens[0],10);
      if(isPM&&h<12)h+=12;
      else if(isAM&&h===12)h=0;   /* 12 小時制的上午 12 點是 0 點 */
      tTokens[0]=String(h).padStart(2,"0");
      /* 分鐘／秒未補零（8:5、8:5:3）也要補零，否則 ISO 解析失敗走備援、改用瀏覽器時區而非 Asia/Taipei */
      for(let i=1;i<=2&&i<tTokens.length;i++){const m=tTokens[i].match(/^(\d+)(\.\d+)?$/);if(m)tTokens[i]=m[1].padStart(2,"0")+(m[2]||"");}
      cleanT=tTokens.join(":");
      /* N23：無效時刻（25:00、08:60）同樣不滾動成別天/別時 */
      const mi2=parseInt(tTokens[1],10),si2=tTokens.length>2?parseFloat(tTokens[2]):0;
      if(!(h>=0&&h<=23)||!(mi2>=0&&mi2<=59)||!(si2>=0&&si2<60))return NaN;
    }
    const hasTz=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(cleanT);
    const ts=Date.parse(`${isoD}T${cleanT}${hasTz?"":"+08:00"}`);
    if(isFinite(ts))return ts;
    const alt=Date.parse(full);if(!isFinite(alt))fmtUnknown=true;
    return alt;
  };

  const hasBoardCol=col("board")!=null||col("panel")!=null;
  const rawRows=[];let skippedRows=0,noPadRows=0;   /* 沒有任何量測值而略過的列、沒有焊墊編號的列 */
  const noPadSet=new Set();   /* 沒有焊墊編號的列（覆蓋歸因分開計用） */
  const cBoard=col("board"),cPanel=col("panel"),cFig=col("figure");
  const cComp=col("comp"),cPin=col("pin"),cPad=col("pad"),cRawComp=tab.head.findIndex(h=>normH(h)==="rawcomponentid");
  const cPkg=col("pkg"),cStrk=col("stroke"); /* 機台判定欄（Result／判定）讀入後忽略：好壞一律依使用者定義的料號規格 */
  const cDate=col("date"),cTime=col("time");
  const numGetters=activeNumFields.map(k=>{
    const cIdx=col(k),isComma=numColModes[k],colName=tab.head[cIdx];
    /* 數值解析統一走 parseNumInput（健檢 1-3）：整欄逗號模式照舊（commaDecimal），
       千分位照舊；差異是十六進位（0x10）與部分解析不再被當數字，改列未解析。 */
    return (c,i)=>{
      const v=c[cIdx];if(v==null||String(v).trim()==="")return null;
      const n=parseNumInput(String(v),{commaDecimal:isComma});
      if(n!==null)return n;
      unparsed.push({col:k,colName,rowIdx:i+1,val:v});return null;
    };
  });
  const numMets=mets.map(k=>col(k));

  for(let i=0;i<tab.data.length;i++){
    const c=tab.data[i];
    let panel=cPanel!=null?safeId(c[cPanel]):undefined;
    let figure=cFig!=null?safeId(c[cFig]):undefined;
    let board=cBoard!=null?safeId(c[cBoard]):undefined;
    if(hasBoardCol){
      if(board==null||board===""){
        board=panel!=null&&figure!=null?`${panel}-${figure}`:panel!=null?panel:"B01";
      }else if(figure!=null&&figure!=="")board=`${board}-${figure}`;
    }
    let comp=cComp!=null?safeId(c[cComp]):null;
    let pin=cPin!=null?safeId(c[cPin]):undefined,padId=cPad!=null?safeId(c[cPad]):undefined;
    const effFig=figure!=null&&figure!==""?figure:null;
    let pad;
    if(padId!=null&&padId!==""){
      pad=comp&&pin!=null&&pin!==""?`${comp}-${pin}`:(comp&&!String(padId).startsWith(comp)?`${comp}-${padId}`:String(padId));
    }else if(comp!=null&&comp!==""){
      pad=pin!=null&&pin!==""?`${comp}-${pin}`:String(comp);
    }else{
      pad="P"+(hasBoardCol?i+1:(i%sub)+1);
    }
    const r={board:board!=null?String(board):null,pad,comp};
    if(cRawComp>=0)r.rawComponentId=String(c[cRawComp]??"");
    if(panel!=null)r.panel=String(panel);
    if(effFig!=null)r.figure=String(effFig);
    if(cPkg!=null&&c[cPkg]!=null)r.pkg=String(safeId(c[cPkg]));
    const unparsedBefore=unparsed.length;
    for(let j=0;j<activeNumFields.length;j++)r[activeNumFields[j]]=numGetters[j](c,i);
    if(r.height!=null&&o.heightUnit==="mm")r.height=+(r.height*1000).toFixed(2);
    if(cStrk!=null&&c[cStrk]!=null&&c[cStrk]!=="")r.stroke=String(safeId(c[cStrk]));
    const d=cDate!=null?c[cDate]:null,t=cTime!=null?c[cTime]:null;
    let rowBadDate=false;
    if(d||t){
      const ts=parseDt(d,t);
      if(isFinite(ts))r.ts=ts;else{rowBadDate=true;if(fmtUnknown)badDateFmt++;else badDates++}
    }
    let hasAnyMet=false;
    for(let j=0;j<numMets.length;j++){if(c[numMets[j]]!=null&&c[numMets[j]]!==""){hasAnyMet=true;break}}
    /* 空白或整列都不是數字（N/A、ERR）：沒有量到，不建立量測列，才不會算進不良 PPM 的分母。
       這列已計入 skippedRows，它的非數字格不再計入 unparsed，同一列不重複呈報。 */
    if(!hasAnyMet||!mets.some(k=>r[k]!=null)){unparsed.length=unparsedBefore;if(rowBadDate){if(fmtUnknown)badDateFmt--;else badDates--}skippedRows++;continue}
    if((padId==null||padId==="")&&(pin==null||pin==="")){noPadRows++;noPadSet.add(r)}
    rawRows.push(r);
  }

  if(!rawRows.length)throw new Error("沒有可用的數值列");
  /* 只有時間、沒有日期（parseDt 補成 1970-01-01）：跨過午夜的往後算一天，先後與間隔才對 */
  const midnight=rawRows.every(r=>r.ts==null||Math.abs(r.ts)<172800000)&&unwrapMidnight(rawRows);

  if(!hasBoardCol){
    if(rawRows.some(r=>r.ts!=null))rawRows.sort((a,b)=>(a.ts??0)-(b.ts??0));
    let curB=1,seen=new Set();
    for(const r of rawRows){
      if(seen.has(r.pad)){curB++;seen.clear();}
      seen.add(r.pad);
      r.board="B"+String(curB).padStart(2,"0")+"（推定）";
      r.boardInferred=true;
    }
    const nPerBoard = curB > 0 ? Math.round(rawRows.length / curB) : rawRows.length;
    rawRows.forEach(r => { r.boardInferredN = nPerBoard; });
    S.boardInferred = nPerBoard;
  } else {
    S.boardInferred = null;
  }

  let rows=rawRows;
  let dupCount=0,dupNoPadRows=0,dupPadRows=0;
  if(hasBoardCol&&o.dupMode!=="keepAll"){
    const mapLast=new Map();
    for(const r of rawRows){
      const k=`${r.board}\0${r.figure||""}\0${r.pad}\0${r.pkg||r.comp||""}`;
      /* 被蓋掉的是先前那一列：依它有沒有焊墊編號分開計，混合情境不把全部歸因給沒有編號 */
      const prev=mapLast.get(k);
      if(prev){if(noPadSet.has(prev))dupNoPadRows++;else dupPadRows++}
      mapLast.set(k,r);
    }
    dupCount=rawRows.length-mapLast.size;
    rows=[...mapLast.values()];
  }

  /* 板序由整個檔案決定一次；有時間就依時間 */
  rows=orderRows(rows,mets,rows.some(r=>r.ts!=null));

  let placeInfo=null;
  if(o.place&&o.place.items){
    const byRef=new Map(),dupCoords=[],matchedRefs=new Set(),unmatchRefs=new Set(),otherRefs=new Set();
    for(const it of o.place.items){
      const key=it.side+"\0"+it.ref;
      if(byRef.has(key))dupCoords.push(it);
      else byRef.set(key,it);
    }
    const side=o.side||"";
    for(const r of rows){
      const ref=r.comp||r.pad;
      const it=byRef.get(side+"\0"+ref);
      if(it){
        matchedRefs.add(ref);
        r.componentX=it.x;r.componentY=it.y;
        if(Number.isFinite(+it.rot))r.componentRot=+it.rot;
        if(!r.pkg&&it.pkg)r.pkg=it.pkg;
      }else if(ref){
        unmatchRefs.add(ref);
        if(byRef.has((side==="TOP"?"BOT":"TOP")+"\0"+ref))otherRefs.add(ref);
      }
    }
    placeInfo={matched:matchedRefs.size,unmatched:unmatchRefs.size,missing:[...unmatchRefs],other:[...otherRefs],duplicates:dupCoords};
  }

  const pads=[...new Set(rows.map(r=>r.pad))],side=Math.ceil(Math.sqrt(pads.length));
  const padIdx=new Map(pads.map((p,i)=>[p,i]));

  rows.forEach(r=>{
    if(r.pkg){r.group=r.pkg;r.groupBasis="package";}
    else if(r.comp){
      if(o.groupFallback==="prefix"){
        const m=String(r.comp).match(/^[A-Za-z]+/);
        r.group=m?m[0]:String(r.comp);r.groupBasis="prefix";
      }else{
        r.group=String(r.comp);r.groupBasis="refdes";
        r.groupInferred=true;
      }
    }else{r.group="全部";r.groupBasis="other";}
  });
  /* 群組名與全部元件哨兵（ALL／__ALL__）同名時改名，改名前先找未被本檔其他群組使用的名稱，
     不與原有 ALL_USER 等群組合併；改名寫入讀檔紀錄（read.renamedGroups）供畫面揭露 */
  const renamedGroups=[],usedGroups=new Set(rows.map(r=>r.group)),renameOf=new Map();
  for(const from of [ALL_GRP,"ALL"]){
    if(!usedGroups.has(from))continue;
    const base=from==="ALL"?"ALL_USER":from+"_USER";
    let to=base,n=2;
    while(usedGroups.has(to))to=`${base}_${n++}`;
    usedGroups.add(to);renameOf.set(from,to);renamedGroups.push({from,to});
  }
  if(renameOf.size)rows.forEach(r=>{if(renameOf.has(r.group))r.group=renameOf.get(r.group)});
  rows.forEach(r=>{

    const pi=padIdx.get(r.pad);
    if((r.x==null||r.y==null)&&!o.place?.controlled){
      r.x=4+(pi%side)*(52/Math.max(side-1,1));
      r.y=4+Math.floor(pi/side)*(32/Math.max(side-1,1));
      r.gridPos=true;
    }
    if(r.padl!=null&&r.padw!=null){r.w=r.padl;r.d=r.padw;r.dimAssumed=false;}
    else{r.w=r.apl??0.7;r.d=r.apw??0.7;r.dimAssumed=r.apl==null;}
    r.apL=r.apl;r.apW=r.apw;r.shape="rect";

    for(const[k,dim]of[["offx","w"],["offy","d"]]){
      if(r[k]!=null){
        if(o.offUnit==="pct")r[k]=+(r[k]/100*r[dim]*1000).toFixed(1);
        else if(o.offUnit==="mm")r[k]=+(r[k]*1000).toFixed(1);
      }
    }
    if(o.volBasis==="pad"&&r.volume!=null&&r.apl&&r.apw&&r.padl&&r.padw){
      r.volume=+(r.volume*(r.padl*r.padw)/(r.apl*r.apw)).toFixed(1);
    }
    delete r.padl;delete r.padw;delete r.apl;delete r.apw;
  });

  const bSet=new Set(),pnlSet=new Set(),figSet=new Set();
  let hasPressure=false,hasSpeed=false,hasSep=false,hasStroke=false,hasTs=false;
  for(let i=0;i<rows.length;i++){
    const r=rows[i];
    bSet.add(r.board);
    if(r.panel)pnlSet.add(r.panel);
    if(r.figure)figSet.add(r.figure);
    if(r.pressure!=null)hasPressure=true;
    if(r.speed!=null)hasSpeed=true;
    if(r.sep!=null)hasSep=true;
    if(r.stroke!=null)hasStroke=true;
    if(r.ts!=null)hasTs=true;
  }
  const factors=[];
  if(hasPressure)factors.push("pressure");
  if(hasSpeed)factors.push("speed");
  if(hasSep)factors.push("sep");
  const info={
    boards:bSet.size,
    pads:pads.length,
    panels:pnlSet.size,
    figures:figSet.size,
    factors,
    stroke:hasStroke,
    ts:hasTs,
    unparsed,
    duplicates:dupCount,
    ambiguousDate,
    detectedDateFmt,
    noBoardCol:!hasBoardCol,
    place:placeInfo,
    groupBasis:groupBasisForRows(rows),
    heightUnit:o.heightUnit==="mm"||o.heightUnit==="um"?"um":"unknown"
  };
  /* read：只給畫面說明用的讀檔統計，不屬於分析輸入 */
  return{rows,metrics:mets,info,read:{midnight,skippedRows,noPadRows,dupNoPadRows,dupPadRows,guessedVolume,ambiguousSample,dateConflict,renamedGroups,badDates,badDateFmt}}}
function parseCSV(text,sub=5,extra={}){const tab=csvTable(text),map=autoMap(tab.head);return buildRows(tab,map,{...guessOpts(tab.head,map),...extra},sub)}
export { GROUP_BASIS_LABELS, OKCODES, buildRows, csvTable, currentGroupBasis, groupBasisForRows, groupBasisLabel, groupBasisOfRow, guessOpts, parseCSV };
