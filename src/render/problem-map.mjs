/* render/problem-map.mjs */
import { DEFECTS, FACT, METRICS, RESP, S, adVerdict, boardSeriesOf, calcAcfPacf, calcApertureOrientation, orientationWithinGroups, calcBoardProfileXY, calcCaCpQuadrant, calcGChart, calcLaneyUChart, calcOffsetEllipse, calcRollingCpkByGroup, calcVarianceComponents, classify, doeAnalyze, f, fmtPpm, formatUtc8Date, inScopeS, isAllGrp, isNumLim, mean, metricUnit, overallVerdict, scopeCounts, scopeLabel, scopeSpecGroup, scopedDfmTable, specOfGroup, specSrcText, stabilityText, xbarSigTxt } from "../core/core.mjs";
import { buildBoardProfileCfg, buildOffsetBullseyeCfg, buildVarianceChartCfg } from "./advanced.mjs";
import { resolveReportIdentity, shaCover } from "./report-identity.mjs";
import { buildCaCpChartCfg, buildRollingCpkChartCfg, caCpScopeSpec, histBins } from "./capability.mjs";
import { buildDoeInteractionChartCfg } from "./compare-lab.mjs";
import { LVL, currentAnalysisResult, scopedFindings } from "./issues.mjs";
import { simImage } from "./sim3d-view.mjs";
import { loadScript } from "./view3d.mjs";
import { wrapPdfText } from "./pdf-text.mjs";
import { ctlStatus } from "../app/ctl-status.mts";
import { APP, getExtStats, zoneCounts } from "../next/shell.mjs";

/* 匯出快照（PNG、PDF）：畫目前的板 S.board；場景、圖例與「非掃描影像」標示都由 sim3d-view 產生，和互動 3D 同一份資料 */
async function capture3DImage(o={}){
  if(!S.A||!S.rows||!S.rows.length)return{ok:false,reason:"沒有量測資料"};
  return simImage(S,S.A,S.board,{run:S.source||"",exag:S.exag||20,...o});
}
function safeFn(str){return String(str||"").replace(/[\\/:*?"<>|\s]+/g,"_").replace(/^_+|_+$/g,"")||"NA"}
/* 3D 模擬快照（目前的板 S.board）；runName 為試產回合名稱 */
async function snap3dFile(runName=S.source||"回合"){
  const res=await capture3DImage({run:runName});
  if(!res.ok)return res;
  const board=S.board||"板號";
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return{...res,filename:`SPI-SPC_3D_${safeFn(runName)}_${safeFn(board)}_${ts}.png`};
}

/* 精簡版把圖以白底合成轉 JPEG 真的變小，完整版維持 PNG；回傳的 mime 與 addImage 宣告一致（以前 PNG 以 JPEG 宣告、沒有壓縮） */
function chartDataUrl(cv,extra={}){
  if(!extra.lite)return cv.toDataURL("image/png");
  const out=document.createElement("canvas");
  out.width=cv.width;out.height=cv.height;
  const ctx=out.getContext("2d");
  if(ctx){ctx.fillStyle="#fff";ctx.fillRect(0,0,out.width,out.height);ctx.drawImage(cv,0,0)}
  return out.toDataURL("image/jpeg",extra.quality??0.75);
}
/* 3D 快照（PNG dataUrl）轉 JPEG，供精簡版使用；失敗時由呼叫端照實以 PNG 嵌入 */
function imageToJpeg(dataUrl,quality=0.75){
  return new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>{
      try{
        const cv=document.createElement("canvas");
        cv.width=img.naturalWidth||img.width;cv.height=img.naturalHeight||img.height;
        const ctx=cv.getContext("2d");
        if(ctx){ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0)}
        resolve(cv.toDataURL("image/jpeg",quality));
      }catch(e){reject(e)}
    };
    img.onerror=()=>reject(new Error("快照轉 JPEG 失敗"));
    img.src=dataUrl;
  });
}
/* 畫布比例必須與貼進 PDF 的 mm 比例一致，否則圖被拉伸；預設 1092×348 對應 182×58mm（6px/mm），其他貼入尺寸由呼叫端給同比例畫布 */
function renderOffscreenChart(type,data,options,width=1092,height=348,extra={}){
  const cv=document.createElement("canvas");
  cv.width=width;cv.height=height;
  if(!window.Chart){
    const ctx=cv.getContext("2d");
    if(ctx){ctx.fillStyle="#f5f5f5";ctx.fillRect(0,0,width,height);ctx.fillStyle="#666";ctx.font="20px sans-serif";ctx.fillText("圖表（Chart.js 未載入）",20,40)}
    return chartDataUrl(cv,extra);
  }
  const opts={...options,animation:false,responsive:false};
  const ch=new Chart(cv,{type,data,options:opts,plugins:extra.plugins||[]});
  const url=chartDataUrl(cv,extra);
  ch.destroy();
  return url;
}
/* 直方圖規格線 plugin：以前只有 options.plugins.vlines、沒有註冊 plugin，LSL／USL／T 線根本沒畫 */
const vlinesPlugin={id:"vlines",afterDatasetsDraw(chart,args,opts){
  const lines=(opts&&opts.lines)||[];
  if(!lines.length||!chart.ctx||!chart.chartArea||!chart.scales||!chart.scales.x)return;
  const{ctx,chartArea}=chart;
  ctx.save();
  for(const l of lines){
    const x=chart.scales.x.getPixelForValue(l.v);
    if(!isFinite(x)||x<chartArea.left||x>chartArea.right)continue;
    ctx.strokeStyle=l.c;ctx.lineWidth=1.6;ctx.setLineDash(l.dash||[]);
    ctx.beginPath();ctx.moveTo(x,chartArea.top);ctx.lineTo(x,chartArea.bottom);ctx.stroke();
    ctx.setLineDash([]);ctx.fillStyle=l.c;ctx.font="bold 13px sans-serif";ctx.textAlign="center";
    ctx.fillText(`${l.t} ${f(l.v,0)}`,x,chartArea.top+14);
  }
  ctx.restore();
}};
const metricLbl=A=>`${METRICS[A.m].label}（${metricUnit(A.m,S)}）`;
/* 報告管制圖：固定 X̄ 圖（板平均）與 ±3σ̂板平均界限（三向法），即管制狀態判定（nelX）所用的同一張圖，不隨畫面所選圖種變動（PDF 內文揭露） */
function repCtrlUrl(A,extra={}){const P=A.xs.pts;
  return renderOffscreenChart("line",{labels:P.map(p=>p.lab),datasets:[
    {label:"每板平均",data:P.map(p=>p.v),borderColor:"#2B5A7A",borderWidth:1.8,pointRadius:3},
    {label:"UCL",data:P.map(p=>p.ucl),borderColor:"#c0392b",borderDash:[6,4],borderWidth:1.2,pointRadius:0},
    {label:"LCL",data:P.map(p=>p.lcl),borderColor:"#c0392b",borderDash:[6,4],borderWidth:1.2,pointRadius:0},
    {label:"CL",data:P.map(()=>A.xs.cl),borderColor:"#27ae60",borderWidth:1.2,pointRadius:0}]},
    {scales:{x:{title:{display:true,text:"板號（依板序）"}},y:{title:{display:true,text:`每板平均 ${metricLbl(A)}`}}},plugins:{legend:{display:true}}},1092,360,extra)}
/* 報告直方圖：與能力頁同一組分箱，規格界限以垂直線標出（vlinesPlugin 隨圖註冊） */
function repHistUrl(A,extra={}){const h=histBins(A),pad=(h.hi-h.lo)*.05;
  return renderOffscreenChart("bar",{datasets:[{label:"實測頻數",data:h.bins.map(b=>({x:b.x,y:b.y})),backgroundColor:"rgba(52,152,219,0.6)",barPercentage:1,categoryPercentage:1,grouped:false}]},
    {scales:{x:{type:"linear",min:h.lo-pad,max:h.hi+pad,title:{display:true,text:metricLbl(A)}},y:{beginAtZero:true,title:{display:true,text:"頻數（筆）"}}},plugins:{legend:{display:false},vlines:{lines:A.hasSpec?[{v:A.sp.lsl,c:"#c0392b",t:"LSL"},{v:A.sp.usl,c:"#c0392b",t:"USL"},{v:A.sp.tgt,c:"#666",t:"目標 T",dash:[2,3]}].filter(l=>isNumLim(l.v)):[]}}},
    1092,348,{...extra,plugins:[vlinesPlugin]})}
/* 報告能力表：混合群組列出 Cpk 最差的前 REP_CAP_MAX 個群組，單一群組列整體；欄位來自 capOf，與能力頁相同 */
const REP_CAP_MAX=30;
const capSummaryMetric=A=>A&&A.cap&&isFinite(A.cap.cpk)?(A.cap.mixed?"最差群組 Cpk":"Cpk"):A&&A.cap&&isFinite(A.cap.ppk)?(A.cap.mixed?"Ppk 最差可估群組":"Ppk"):"Cpk 無法估計";
const capSummaryValue=(A,g)=>{const usePpk=!(A&&A.cap&&isFinite(A.cap.cpk)),v=g&&(usePpk?g.ppk:g.cpk);return isFinite(v)?`${f(v,2)}（${g.g}）`:"—"};
function repCapRows(A){const c=A.cap;if(!c)return{rows:[],total:0};
  const G=c.mixed&&c.groups?c.groups:[{g:S.comp?scopeLabel(S):S.group&&!isAllGrp(S.group)?S.group:"全部",...c}],metric=isFinite(c.cpk)?"cpk":"ppk";
  const ordered=[...G].sort((a,b)=>(isFinite(a[metric])?a[metric]:Infinity)-(isFinite(b[metric])?b[metric]:Infinity));
  return{rows:ordered.slice(0,REP_CAP_MAX),total:ordered.length,metric}}
/** 報告 PDF 的 10 個章節（預設全部輸出） */
const ALL_CHAPTERS=Object.fromEntries(Array.from({length:10},(_,i)=>[i+1,true]));

let jspdfP=null;
function ensureJsPdf(){
  if(window.jspdf&&window.jspdf.jsPDF)return Promise.resolve(window.jspdf.jsPDF);
  return jspdfP||(jspdfP=loadScript("vendor/jspdf-4.2.1.umd.min.js")
    .catch(()=>loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js", 2500, "sha512-plOdviVmws4Y3JAvbnpfKb2hVxKM1lCwsi3vmElYRj+tiDLffZ4FVUj5a8vyKJ9pIgl8JCAHEJ4D1iUKBecswg=="))
    .then(()=>{
      if(window.jspdf&&window.jspdf.jsPDF)return window.jspdf.jsPDF;
      throw new Error("jsPDF 未就緒");
    })
    .catch(e=>{jspdfP=null;throw e}));
}

/* PDF 中文字型兩套：精簡（系統用字與常見名稱，約 0.8 MB）先載；內容有精簡以外的字才載完整（約 6.3 MB）。字形同一來源，版面不變。
   字集與建置方式見 tools/build-font.md */
const PDF_FONTS={
  core:["vendor/NotoSansTC-400-core.c90b27ac.ttf","vendor/NotoSansTC-700-core.4d2a974c.ttf"],
  full:["vendor/NotoSansTC-400.5b3c86b4.ttf","vendor/NotoSansTC-700.8a7ba365.ttf"]
};
const pdfFontB64={};
function arrayBufferToBase64(buffer){
  let binary="";
  const bytes=new Uint8Array(buffer),len=bytes.byteLength;
  for(let i=0;i<len;i+=8192)binary+=String.fromCharCode.apply(null,bytes.subarray(i,Math.min(i+8192,len)));
  return btoa(binary);
}
async function fetchFontAsBase64(url){
  const resp=await fetch(url);
  if(!resp.ok)throw new Error(`HTTP ${resp.status} fetching ${url}`);
  const buf=await resp.arrayBuffer();
  return arrayBufferToBase64(buf);
}
/* 離線版的完整字型以 base64 內嵌在 window.SPI_PDF_FONTS */
function embeddedPdfFonts(){const e=typeof window!=="undefined"&&window.SPI_PDF_FONTS;return e&&e.reg&&e.bold?[e.reg,e.bold]:null}
async function ensurePdfFonts(doc,set="full"){
  if(!pdfFontB64[set])pdfFontB64[set]=(set==="full"&&embeddedPdfFonts())||await Promise.all(PDF_FONTS[set].map(fetchFontAsBase64));
  const [reg,bold]=pdfFontB64[set];
  doc.addFileToVFS("NotoSansTC-Regular.ttf",reg);
  doc.addFont("NotoSansTC-Regular.ttf","NotoSansTC","normal");
  doc.addFileToVFS("NotoSansTC-Bold.ttf",bold);
  doc.addFont("NotoSansTC-Bold.ttf","NotoSansTC","bold");
  doc.setFont("NotoSansTC","normal");
}

/* 使用者自己的文字（回合、工單、座標檔、焊墊與元件名稱、AI 結果）；產生前先看有沒有精簡字型以外的字 */
function* pdfUserTexts(ctx){
  yield S.source;yield S.ai;
  for(const o of [ctx.src,ctx.place])if(o)for(const v of Object.values(o))if(typeof v==="string"&&v.length<2000)yield v;
  for(const z of (S.step&&S.step.zones)||[])yield z.name;
  for(const r of S.rows||[]){yield r.board;yield r.pad;yield r.group;yield r.comp}
}
/* 精簡與完整字型只差在漢字與假名；缺的是其他符號時換完整字型也沒有，維持逐字補圖 */
const CJK=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
function fontLacks(codeMap,text,cjkOnly){
  if(!codeMap||typeof text!=="string")return false;
  for(const ch of text){const cp=ch.codePointAt(0);if(cp>126&&!(String(cp) in codeMap)&&(!cjkOnly||CJK.test(ch)))return true}
  return false;
}
const LITE_LIMIT=5*1024*1024;
async function generateReportPdfBlob(opts={}){
  const jsPDF=await ensureJsPdf();
  /* opts.ctx：來源紀錄、已套用的座標檔、原始檔指紋與讀檔紀錄（readNotes）；沒有來源紀錄時留空 */
  const ctx=opts.ctx||{src:null,place:null,sha:""};
  const produce=async(o)=>{
    if(!embeddedPdfFonts()&&!pdfFontB64.full){
      const res=await buildReportPdf(jsPDF,o,ctx,"core");
      if(res&&!res.missingGlyphs.some(ch=>CJK.test(ch)))return res;
    }
    return buildReportPdf(jsPDF,o,ctx,"full");
  };
  if(!opts.lite)return produce(opts);
  /* 精簡版大小檢查：圖檔轉 JPEG 後仍超過 5MB 就依序降低品質重產；最低品質仍超過照實回報 overLimit，不宣稱小於 5MB */
  const limit=Number.isFinite(opts.liteLimit)&&opts.liteLimit>0?opts.liteLimit:LITE_LIMIT;
  let res=null;
  for(const quality of [0.75,0.55,0.4]){
    res=await produce({...opts,jpegQuality:quality});
    if(res.blob.size<=limit)return{...res,lite:{bytes:res.blob.size,limit,overLimit:false,quality}};
  }
  return{...res,lite:{bytes:res.blob.size,limit,overLimit:true,quality:0.4}};
}
/* 精簡字型缺字時回傳 null（產生前就看得出來）或 missingGlyphs 含漢字或假名，由上面改用完整字型重做 */
async function buildReportPdf(jsPDF,opts,ctx,fontSet){
  const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
  await ensurePdfFonts(doc,fontSet);
  if(fontSet==="core"){
    const cm=doc.getFont()?.metadata?.cmap?.unicode?.codeMap;
    for(const t of pdfUserTexts(ctx))if(fontLacks(cm,t,true))return null;
  }

  const missingGlyphs=new Set();
  const A=S.A,F=scopedFindings(),res=currentAnalysisResult(),ov=res.verdict||overallVerdict(S,F),src=ctx.src;
  const zCnt=S.step&&S.step.on?zoneCounts():null;
  const stepCovered=zCnt?Object.values(zCnt.c).reduce((a,b)=>a+b,0):0;
  const scRows=S.rows.filter(inScopeS),spGrp=scopeSpecGroup(S);
  // 料號／批號與檔名共用同一識別解析（缺值封面顯示「—」、檔名 NA）
  const id=resolveReportIdentity(src, S),lot=id.lot||"—",part=id.part||"—",side=(src&&src.side)||"—";
  const sha=shaCover(ctx.sha||(src&&src.sha256));
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");

  const chs=opts.chapters||ALL_CHAPTERS;
  const imgExtra={lite:!!opts.lite,quality:opts.jpegQuality??0.75},imgFmt=opts.lite?"JPEG":"PNG";
  /* 圖或表畫不出來時在原位寫明，讀報告的人才知道少了什麼；其餘章節照常產生 */
  const missingParts=[];
  function missing(name,why){
    const reason=why instanceof Error?why.message:String(why||"原因不明");
    missingParts.push(name);
    printPara(`${name}無法產生（${reason}），本報告未包含。`,14,{size:8,color:[184,51,42]});
    curY+=1.5;
  }

  let curY=22;
  function checkBreak(needed=10){
    if(curY+needed>275){doc.addPage();curY=22;return true}
    return false;
  }
  function printText(str,x,y,pOpts={}){
    const text=String(str??"");if(!text)return;
    const isBold=pOpts.bold||false;
    doc.setFont("NotoSansTC",isBold?"bold":"normal");
    if(pOpts.size)doc.setFontSize(pOpts.size);
    if(pOpts.color){
      if(Array.isArray(pOpts.color))doc.setTextColor(pOpts.color[0],pOpts.color[1],pOpts.color[2]);
      else doc.setTextColor(pOpts.color);
    }else doc.setTextColor(30,30,30);

    const codeMap=doc.getFont()?.metadata?.cmap?.unicode?.codeMap;
    if(!codeMap){doc.text(text,x,y,pOpts);return}
    let hasMissing=false;
    for(const ch of text){const cp=ch.codePointAt(0);if(cp>32&&!(String(cp) in codeMap)){hasMissing=true;break}}
    if(!hasMissing){doc.text(text,x,y,pOpts);return}

    const fontSizePt=pOpts.size||doc.getFontSize()||10;
    const fontSizeMm=fontSizePt*0.352778;
    let curX=x,run="";
    for(const ch of text){
      const cp=ch.codePointAt(0);
      if(cp>32&&!(String(cp) in codeMap)){
        if(run){doc.text(run,curX,y);curX+=doc.getTextWidth(run);run=""}
        missingGlyphs.add(ch);
        try{
          const cv=document.createElement("canvas");cv.width=64;cv.height=64;
          const ctx=cv.getContext("2d");
          if(ctx){ctx.fillStyle="#1e1e1e";ctx.font=isBold?"bold 48px sans-serif":"48px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(ch,32,32)}
          const dataUrl=cv.toDataURL("image/png");
          doc.addImage(dataUrl,"PNG",curX,y-fontSizeMm*0.8,fontSizeMm,fontSizeMm);
          curX+=fontSizeMm*0.9;
        }catch(e){curX+=fontSizeMm*0.8}
      }else run+=ch;
    }
    if(run)doc.text(run,curX,y);
  }

  /* 長文換行（C7）：doc.text 不自動換行，長段落以前衝出右邊界。依目前字型量測寬度換行，
     逐行 checkBreak 跨頁，並自行推進 curY（呼叫端不再手加行高）。右邊界 196mm。 */
  function printPara(str,x,pOpts={}){
    const size=pOpts.size||8.5,lineH=size*0.352778*1.45;
    doc.setFont("NotoSansTC",pOpts.bold?"bold":"normal");doc.setFontSize(size);
    for(const line of wrapPdfText(str,196-x,t=>doc.getTextWidth(t))){
      checkBreak(lineH+2);
      printText(line,x,curY,pOpts);
      curY+=lineH;
    }
  }

  /* 表格（C7）：儲存格換行不截斷、列高依最多行數；資料列跨頁時在新頁重複表頭。 */
  function drawTable(headers,rows,widths){
    const totalW=widths.reduce((a,b)=>a+b,0);
    function cellLines(cells,isHeader){
      doc.setFont("NotoSansTC",isHeader?"bold":"normal");doc.setFontSize(isHeader?8.5:8);
      return cells.map((c,i)=>wrapPdfText(String(c??""),widths[i]-2,t=>doc.getTextWidth(t)));
    }
    function renderRow(cells,isHeader){
      const wrapped=cellLines(cells,isHeader);
      const nLines=Math.max(1,...wrapped.map(w=>w.length));
      const rowH=Math.max(6.5,nLines*4.2+2.3);
      if(curY+rowH>275&&!isHeader){doc.addPage();curY=22;renderRow(headers,true)}
      else checkBreak(rowH+2);
      if(isHeader){
        doc.setFillColor(242,246,250);doc.rect(14,curY-4.5,totalW,rowH,"F");
        doc.setDrawColor(210,220,230);doc.rect(14,curY-4.5,totalW,rowH,"S");
      }
      let x=14;
      for(let i=0;i<cells.length;i++){
        wrapped[i].forEach((line,k)=>printText(line,x+1,curY+k*4.2,{bold:isHeader,size:isHeader?8.5:8}));
        x+=widths[i];
      }
      doc.setDrawColor(230,235,240);doc.line(14,curY+rowH-4.5,14+totalW,curY+rowH-4.5);curY+=rowH;
    }
    renderRow(headers,true);
    for(const r of rows)renderRow(r,false);
    curY+=3;
  }

  function drawSectionHeader(num,title){
    checkBreak(14);
    doc.setDrawColor(43,90,122);doc.setLineWidth(0.6);doc.line(14,curY-1,196,curY-1);
    printText(`${num}、${title}`,14,curY+4,{bold:true,size:12,color:[43,90,122]});
    curY+=10;
  }

  // 1. 封面
  if(chs[1]){
    printText("SPI·SPC 錫膏印刷統計製程管制分析報告",14,curY,{bold:true,size:16});
    curY+=8;
    printText(`產生時間：${nowStr} (UTC+8)  ｜  系統版本：${APP.ver} · ${APP.built}`,14,curY,{size:9,color:[120,120,120]});
    curY+=8;
    const swo=src&&src.supplierWo?src.supplierWo:"—",owo=src&&src.outsourceWo?src.outsourceWo:"—";
    drawTable(["項目","內容","項目","內容"],[
      ["試產回合",S.source,"批號",lot],
      ["產品料號",part,"面別",side],
      ["廠商工單",swo,"外包工單",owo],
      ["鋼板厚度",`${S.stencil} µm${S.step&&S.step.on?`（階梯 ${S.step.zones.length} 區，涵蓋 ${stepCovered} 焊墊${stepCovered===0?" ⚠️ 未涵蓋焊墊":""}）`:""}`,sha.label,sha.text],
      ["樣本數",`${A.boards.length} 板 · ${A.pads.length} 焊墊 · 範圍內 ${scRows.length} 筆（匯入共 ${S.rowsTotal ?? S.rows.length} 筆）`,"判定規格",specSrcText()]
    ],[30,60,30,62]);
  }

  // 2. 執行摘要
  if(chs[2]){
    drawSectionHeader("一","執行摘要");
    printText(`整體判定：${ov.label}（${ov.level==="ok"?"正常":ov.level==="warn"?"警示":"異常"}）`,14,curY,{bold:true,size:10});
    curY+=5;
    for(const r of (ov.reasons||["製程穩定且能力足夠"]))printPara(`• ${r}`,16,{size:8.5});
    curY+=2;
    const pL=res.problemLevels;
    const worstGrp=repCapRows(A).rows[0];
    drawTable(["焦點問題","其中嚴重","統計證據","不良 PPM",capSummaryMetric(A)],[
      [`${res.problemCount} 個`,`${pL.ng} 個`,`${res.evidenceCount} 項`,res.defectPpm==null?"—":fmtPpm(res.defectPpm),capSummaryValue(A,worstGrp)]
    ],[34,34,34,34,46]);

    printText("五大判定項目 X̄ 管制狀態",14,curY,{bold:true,size:9});
    curY+=4;
    const mRows=["volume","hpct","area","offx","offy"].map(m=>{
      const vals=scRows.filter(r=>r[m]!=null).map(r=>r[m]);
      const mu=vals.length?mean(vals):NaN,sp=specOfGroup(S,spGrp,m)||{};
      return[METRICS[m].label,f(mu,1),sp.lsl??"—",sp.usl??"—",ctlStatus(S,m)];
    });
    drawTable(["量測項目","平均值 μ","LSL","USL","狀態"],mRows,[40,30,30,30,52]);
  }

  // 3. 問題偵測清單
  if(chs[3]){
    drawSectionHeader("二",`問題偵測清單（共 ${F.length} 項）`);
    if(F.length){
      const pRows=F.map(x=>[`#${x.id}`,LVL[x.lv],x.cat,x.metric,x.boards,x.observed,String(x.cause||"—")]);
      drawTable(["#","等級","面向","項目","板號","觀測值","推論摘要"],pRows,[12,16,26,26,26,30,46]);
    }else{printText("未偵測到顯著異常問題。",14,curY,{size:9});curY+=6}
  }

  // 4. 管制圖
  if(chs[4]){
    drawSectionHeader("三","統計製程管制圖");
    printPara(`製程穩定性：${stabilityText(A)}；本圖固定為 X̄ 圖（每板平均，項目：${metricLbl(A)}），不隨畫面所選管制圖種類變動。與管制狀態判定同一張圖；界限為 CL ± 3σ̂板平均（${xbarSigTxt(A,3,S)}）。`,14,{size:8});
    curY+=1;
    try{
      const ctrlUrl=repCtrlUrl(A,imgExtra);
      checkBreak(68);
      doc.addImage(ctrlUrl,imgFmt,14,curY,182,60);
      curY+=64;
    }catch(e){missing("X̄ 管制圖",e)}
    const nRows=(A.nelX||A.nel).rules.map(r=>[`Rule ${r.id}`,r.name,String(r.idx?r.idx.length:0),r.idx&&r.idx.length?r.idx.map(i=>A.boards[i]||i).join("、"):"無"]);
    drawTable(["規則","條件說明","觸發點數","觸發板號"],nRows,[20,70,22,70]);
    try{
      const acf=getExtStats("acf",()=>calcAcfPacf(boardSeriesOf(S,A)));
      const gc=getExtStats("gchart",()=>calcGChart(A.rows,r=>classify(r,S.specs,S),A.boards));
      const uc=getExtStats("uchart",()=>calcLaneyUChart(A.rows,r=>classify(r,S.specs,S),A.boards));
      const extRows=[
        ["G 圖（高良率間隔）",gc&&!gc.insufficient?`良率 ${f(gc.yieldPct,2)}%，平均間隔 ${f(gc.gMean,1)} 焊墊，叢發 ${gc.burstCount} 次；${gc.censorNote||""}`:"不良次數 < 2，不適用"],
        ["Laney U′ 圖",uc&&!uc.insufficient?`平均 ${f(uc.uBarPer1k,2)} 缺點／千焊墊，過度離散 σz = ${f(uc.sigmaZ,2)}`:"無有效板序資料"],
        ["板序 ACF 獨立性",acf&&!acf.insufficient?`r₁ = ${f(acf.acf[0],3)}，Ljung-Box Q = ${f(acf.lbQ,2)}（p = ${acf.lbP<0.001?"<0.001":f(acf.lbP,3)}）${acf.missingN?`；缺板 ${acf.missingN} 片，lag 以板序距離計`:""}`:"板數不足 6 片，不適用"]
      ];
      drawTable(["擴充管制診斷","統計摘要"],extRows,[46,136]);
    }catch(e){missing("擴充管制診斷",e)}
  }

  // 5. 製程能力
  if(chs[5]){
    drawSectionHeader("四","製程能力分析");
    const capT=repCapRows(A),capRows=capT.rows.map(g=>[g.g,String(g.n),f(g.mu,1),f(g.sw,2),f(g.sl,2),isFinite(g.cp)?f(g.cp,2):"—",isFinite(g.cpk)?f(g.cpk,2):"—",isFinite(g.ppk)?f(g.ppk,2):"—",fmtPpm(g.ppmObs)]);
    drawTable(["群組","n","平均","σ_w","σ_o","Cp","Cpk","Ppk","超規 PPM"],capRows,[30,16,20,20,20,19,19,19,19]);
    if(capT.total>capT.rows.length)printPara(`依 ${capT.metric.toUpperCase()} 由低到高列出前 ${capT.rows.length} 個群組（共 ${capT.total} 個）`,14,{size:8,color:[100,100,100]});
    try{
      const histUrl=repHistUrl(A,imgExtra);
      checkBreak(69);
      printPara(`直方圖（項目：${metricLbl(A)}，n=${A.rows.length}；${A.hasSpec?"紅線 LSL／USL、灰虛線為目標 T":"無規格界限"}）`,14,{size:8});
      doc.addImage(histUrl,imgFmt,14,curY,182,58);
      curY+=62;
    }catch(e){missing("直方圖",e)}
    const printPal={ok:"#1F7A4C",warn:"#B5652B",acc:"#2B5A7A",ng:"#B8332A",s2:"#2B5A7A",grid:"#D8DCE2",muted:"#4A5568"};
    try{
      const{keyFn,unitLbl}=caCpScopeSpec();
      const cacp=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn,r=>specOfGroup(S,r.group,A.m)),unitLbl);
      if(cacp&&!cacp.insufficient){
        const cfg=buildCaCpChartCfg(cacp,printPal);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options,1092,348,imgExtra);
        checkBreak(66);
        printPara(`製程能力四象限圖（${unitLbl}：健康 ${cacp.counts.healthy}、偏心 ${cacp.counts.offCenter}、變異大 ${cacp.counts.highVar}、雙失控 ${cacp.counts.both}）`,14,{size:8});
        doc.addImage(url,imgFmt,14,curY,182,58);
        curY+=62;
      }
    }catch(e){missing("製程能力四象限圖",e)}
    try{
      const wSel=5;
      const roll=getExtStats("rollcpk",()=>{
        return calcRollingCpkByGroup(A.rows,A.boards,A.m,r=>specOfGroup(S,r.group,A.m),wSel);
      },String(wSel));
      if(roll&&!roll.insufficient){
        const cfg=buildRollingCpkChartCfg(roll,printPal);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options,1092,348,imgExtra);
        checkBreak(66);
        printPara(`滑動視窗 Ppk 趨勢圖（視窗 ${roll.windowSize} 板${roll.slope!=null?`，斜率 ${f(roll.slope,3)}/板`:""}${roll.byGroup?"，逐群組計算、取最差群組":""}）`,14,{size:8});
        doc.addImage(url,imgFmt,14,curY,182,58);
        curY+=62;
      }
    }catch(e){missing("滑動視窗 Ppk 趨勢圖",e)}
    const normPdf=`常態性檢定：Anderson-Darling p ${A.ad.p<.001?"< 0.001":"= "+f(A.ad.p,3)}（${adVerdict(A.ad)}）${A.sw&&A.sw.valid?`；Shapiro-Wilk W = ${f(A.sw.w,4)}，p ${A.sw.p<.001?"< 0.001":"= "+f(A.sw.p,3)}`:""}`;
    printPara(normPdf,14,{size:8,color:[100,100,100]});
    curY+=2;
  }

  // 6. 不良柏拉圖
  if(chs[6]){
    drawSectionHeader("五","不良類型柏拉圖");
    const P=Object.entries(S.A.pareto||{}).sort((a,b)=>b[1]-a[1]);
    if(P.length>0){
      try{
        const tot=P.reduce((s,p)=>s+p[1],0);let cum=0;
        const pUrl=renderOffscreenChart("bar",{
          labels:P.map(p=>DEFECTS[p[0]].replace(/（.*）/,"")),
          datasets:[
            {label:"不良處數",data:P.map(p=>p[1]),backgroundColor:"#B5652B",yAxisID:"y",order:2},
            {type:"line",label:"累積 %",data:P.map((p,idx)=>idx===P.length-1?100:Math.round(((cum+=p[1])/tot*100)*10)/10),borderColor:"#2B5A7A",borderWidth:1.8,yAxisID:"y2",order:1}
          ]
        },{
          scales:{
            x:{title:{display:true,text:"不良類型"}},
            y:{beginAtZero:true,title:{display:true,text:"不良處數（焊墊×不良類型）"},ticks:{precision:0}},
            y2:{position:"right",min:0,max:100,title:{display:true,text:"累積 %"}}
          }
        },1092,348,imgExtra);
        checkBreak(65);
        doc.addImage(pUrl,imgFmt,14,curY,182,58);
        curY+=62;
      }catch(e){missing("柏拉圖",e)}
    }else{printText("沒有判定不良的焊墊",14,curY,{size:9});curY+=6}
    printPara("一個焊墊可有多種不良，處數 ≥ 不良焊墊數。",14,{size:8});
    curY+=2;
  }

  // 7. 交叉驗證與 3D 快照
  if(chs[7]){
    drawSectionHeader("六","交叉驗證與 3D 錫膏模擬");
    const Me=F.meta,modes=(Me&&Me.modes)||[];
    if(modes.length){
      const mRows=modes.map(m=>[m.name,m.verdict,m.dims?m.dims.join("、"):"—",m.sup?m.sup.map(e=>e.d).join("、"):"—"]);
      drawTable(["失效模式","判定","支持面向","證據來源"],mRows,[50,24,45,63]);
    }
    try{
      const snap=await capture3DImage({w:1400,h:560});
      if(snap.ok&&snap.dataUrl){
        const ih=182*snap.h/snap.w; /* 依原圖比例，不壓扁 */
        let snapUrl=snap.dataUrl,snapFmt="PNG";
        if(opts.lite){try{snapUrl=await imageToJpeg(snap.dataUrl,imgExtra.quality);snapFmt="JPEG"}catch{/* 轉碼失敗照實以 PNG 嵌入，不以 JPEG 宣告 */}}
        checkBreak(ih+8);
        doc.addImage(snapUrl,snapFmt,14,curY,182,ih);
        curY+=ih+4;
      }else missing("3D 快照",snap.reason);
    }catch(e){missing("3D 快照",e)}
    printPara("失效模式交叉比對規則庫：整合 R001–R030 規則，需 ≥2 個獨立面向佐證始判定為可能",14,{size:8,color:[100,100,100]});
    curY+=2;
    const printPal2={ink:"#4A5568",grid:"#D8DCE2",ng:"#B8332A",ok:"#1F7A4C",warn:"#B5652B",acc:"#2B5A7A",s1:"#2B5A7A",s2:"#3E7CB1",s3:"#1F7A4C",s4:"#B5652B"};
    const uRep=metricUnit(A.m,S);
    try{
      const vc=getExtStats("variance",()=>calcVarianceComponents(A.rows,A.m));
      if(vc&&!vc.insufficient){
        const cfg=buildVarianceChartCfg(vc,printPal2);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options,1092,204,imgExtra);
        checkBreak(44);
        printPara(`平方和佔比（${METRICS[A.m].label} · 佔比最大：${vc.dominant.label} ${f(vc.dominant.pct,1)}% · 非變異成分估計，自由度未校正）`,14,{size:8});
        doc.addImage(url,imgFmt,14,curY,182,34);
        curY+=38;
      }
    }catch(e){missing("平方和佔比圖",e)}
    try{
      const offE=getExtStats("offsetEllipse",()=>calcOffsetEllipse(A.rows,S.specs));
      if(offE&&!offE.insufficient){
        const cfg=buildOffsetBullseyeCfg(offE,printPal2);
        /* A12：靶心兩軸同尺度，渲染與放置皆正方形（舊版 1092×348 寬幅把橢圓壓扁，與畫面 SVG 不一致） */
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options,560,560,imgExtra);
        checkBreak(100);
        const bk=offE.strokeSplit&&offE.strokeSplit.valid?offE.strokeSplit:null;
        const bkInfo=bk?` · 前／後背隙 ${f(bk.backlashUm,1)} µm，p=${bk.p!=null&&isFinite(bk.p)?(bk.p<0.001?"<0.001":f(bk.p,3)):"—"}${bk.p!=null&&isFinite(bk.p)?(bk.p<0.05?"（有顯著差異）":"（差異不顯著）"):""}`:"";
        printPara(`二維偏移靶心圖與 95% 預測橢圓（約涵蓋 95% 焊墊，散點全量 n=${offE.n}${bkInfo}${offE.overall&&offE.overall.singular?" · 偏移共線，橢圓無法繪製":""}）`,14,{size:8});
        doc.addImage(url,imgFmt,59,curY,92,92);
        curY+=96;
      }
    }catch(e){missing("二維偏移靶心圖",e)}
    try{
      const prof=getExtStats("profileXY",()=>calcBoardProfileXY(A.rows,A.m,{bins:10}),"b10");
      if(prof&&!prof.insufficient){
        const cfgX=buildBoardProfileCfg(prof.xAxis,"X 座標 (mm)",uRep,false,printPal2);
        const cfgY=buildBoardProfileCfg(prof.yAxis,"Y 座標 (mm)",uRep,false,printPal2);
        const uX=renderOffscreenChart(cfgX.type,cfgX.data,cfgX.options,528,276,imgExtra);
        const uY=renderOffscreenChart(cfgY.type,cfgY.data,cfgY.options,528,276,imgExtra);
        checkBreak(56);
        const slP=ax=>!ax||ax.degenerate?"—":`${ax.slopePer100mm>=0?"+":""}${f(ax.slopePer100mm,2)} ${uRep}/100mm（p=${ax.p<0.001?"<0.001":f(ax.p,3)}，r²=${f((ax.r2||0)*100,1)}%）`;
        printPara(`板面 X／Y 邊際剖面梯度（來源：${prof.coordLevel==="pad"?"實體焊墊":"元件中心"}；PDF 固定 10 區帶，畫面可選 8／10／15；X 斜率 ${slP(prof.xAxis)} · Y 斜率 ${slP(prof.yAxis)}；樣本單位為逐列 ${prof.n} 列＝${prof.nBoards} 板 × ${prof.nPads} 焊墊，同一焊墊跨板重複使 p 偏小，判讀以斜率與 r² 為主）`,14,{size:8});
        doc.addImage(uX,imgFmt,14,curY,88,46);
        doc.addImage(uY,imgFmt,108,curY,88,46);
        curY+=50;
      }
    }catch(e){missing("板面剖面梯度圖",e)}
    try{
      const ori=getExtStats("orient",()=>calcApertureOrientation(orientationWithinGroups(A.rows,A.m).rows,A.m,S.sqDir==="X"?"X":"Y",{stencilUm:S.stencil||120})); /* B10：與偵測/畫面同一口徑 */
      if(ori&&!ori.insufficient&&!ori.singleAxisOnly){
        drawTable(["開孔方向","樣本數","均值","標準差","95% CI"],[
          ["0° 平行刮刀",String(ori.parallel.n),`${f(ori.parallel.mean,2)} ${uRep}`,f(ori.parallel.sd,2),`±${f(ori.parallel.ciHalf,2)}`],
          ["90° 垂直刮刀",String(ori.perpendicular.n),`${f(ori.perpendicular.mean,2)} ${uRep}`,f(ori.perpendicular.sd,2),`±${f(ori.perpendicular.ciHalf,2)}`],
          ["檢定摘要",`刮刀 ${ori.sqDir} 軸`,`差值 ${ori.diff>=0?"+":""}${f(ori.diff,2)} ${uRep}`,`d=${f(ori.cohenD,2)}`,`p=${ori.p<0.001?"<0.001":f(ori.p,3)}`]
        ],[42,26,38,38,38]);
        printPara("樣本單位為焊墊：每焊墊跨板取平均、只比較同一群組內兩種方向都有的焊墊並扣除群組水準（與問題偵測及畫面同一口徑，均值為扣除群組水準後之值）",14,{size:8});
      }
    }catch(e){missing("開孔方向比較",e)}
    try{
      const doeD=getExtStats("doeInter",()=>doeAnalyze({...S,rows:S.A.rows},S.doeResp||"vol"),S.doeResp||"vol");
      if(doeD&&doeD.interaction&&!doeD.interaction.insufficient&&doeD.interaction.pairs.length){
        const pick=doeD.interaction.pairs.find(p=>p.significant)||doeD.interaction.pairs[0];
        const respK=S.doeResp||"vol";
        const cfg=buildDoeInteractionChartCfg(pick,(RESP[respK]&&RESP[respK].label)||respK,printPal2);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options,1092,348,imgExtra);
        checkBreak(66);
        const pInfo=pick.noTestReason?pick.noTestReason:`F=${f(pick.F,2)}, p=${pick.p<0.001?"<0.001":f(pick.p,3)}`;
        printPara(`DOE 雙因子交互作用圖（${FACT[pick.a].label} × ${FACT[pick.b].label} · ${pInfo}；共 ${doeD.interaction.pairs.length} 組，PDF 僅顯示${pick.significant?"第一組顯著交互":"第一組（無顯著交互）"}，畫面顯示全部；虛線為 ±1 SE）`,14,{size:8});
        doc.addImage(url,imgFmt,14,curY,182,58);
        curY+=62;
      }
    }catch(e){missing("DOE 交互作用圖",e)}
  }

  // 8. DFM 開孔建議
  if(chs[8]){
    drawSectionHeader("七","DFM 開孔建議");
    const dfmData=scopedDfmTable(S);
    const dRows=dfmData.map(d=>[d.group,d.sizeKinds>1?`${d.padDim}（共${d.sizeKinds}種）`:d.padDim,d.apDim,String(d.thk),f(d.ar,2),f(d.asp,2),d.st==="na"?"無法判定":d.geomAssumed?"待確認":d.st==="ok"?"正常":d.st==="warn"?"注意":"風險",`${f(d.tmax,0)} µm`]);
    drawTable(["群組","代表焊墊 mm","代表開孔 mm","厚度","AR","寬厚比","判定","最大厚度"],dRows,[30,26,26,18,18,18,18,28]);
  }

  // 9. 資料範圍揭露：排除筆數照實際範圍與缺值計算（以前硬寫 0 筆／無格式錯誤欄位，與實際不符）
  if(chs[9]){
    drawSectionHeader("八","資料範圍揭露與未納入證據");
    /* 匯入總筆數用板序切片前的總數（rowsTotal）；排除＝不在分析範圍（板序／群組／元件）＋範圍內無該項目量測值 */
    const cnt=scopeCounts(S,A,METRICS[A.m].label);
    drawTable(["項目","內容","項目","內容"],[
      ["匯入總筆數",`${cnt.total} 筆`,"納入分析筆數",`${cnt.used} 筆（${scopeLabel(S)}，${METRICS[A.m].label}有值）`],
      ["排除筆數",`${cnt.excluded} 筆`,"排除原因",cnt.reasons.length?cnt.reasons.join("；"):"無，匯入筆數皆納入分析"],
      ["板號推定",(S.boardInferred||S.rows.some(r=>r.boardInferred))?"部分板號為推定":"板號完整提供","刮刀方向",S.sqDir?`${S.sqDir} 向`:"依板序奇偶推定"],
      ["座標檔狀態",ctx.place?`${ctx.place.part} ${ctx.place.rev}`:"未套用獨立座標檔","判定規格",specSrcText()]
    ],[30,60,30,62]);
    /* 讀檔時略過／覆蓋的筆數不在讀入筆數裡，照讀檔紀錄（readNotes）列出；沒有紀錄就明示無法計算，不以 0 筆呈現 */
    const readNotes=Array.isArray(ctx.readNotes)?ctx.readNotes:null;
    if(readNotes===null){
      printPara("匯入時略過筆數無法計算：此回合沒有讀檔紀錄（範例資料或分享連結還原），讀檔時略過／覆蓋多少無從得知，不以 0 筆呈現。",14,{size:8.5,color:[184,51,42]});
      curY+=2;
    }else if(readNotes.length){
      printPara("讀檔時略過／覆蓋／推定（照讀檔紀錄，未計入讀入筆數）：",14,{bold:true,size:8.5});
      for(const n of readNotes)printPara(`• ${n}`,16,{size:8.5});
      curY+=1;
    }else{
      printPara("讀檔紀錄：沒有略過、覆蓋或推定。",14,{size:8.5});
      curY+=2;
    }
  }

  // 10. 方法附錄與缺字檢核
  if(chs[10]){
    drawSectionHeader("九","方法附錄與缺字檢核紀錄");
    printPara("1. 管制圖與製程能力指標：X̄-S 圖以每板為子群組；Cpk 以組內標準差計算短期能力，Ppk 以整體標準差計算長期能力。",14,{size:8.5});
    printPara("2. 雙重標準差與多重檢定校準 (D-12, D-32, D-64)：單板突發異常採 Bonferroni 校準與自助法校準，消除虛假發現率。",14,{size:8.5});
    printPara("3. 兩類 PPM 定義：預估 PPM 假設常態分佈由 Z 值積分計算；超規 PPM 為實際超規焊墊數除以總焊墊數之實測比率。",14,{size:8.5});
    printPara("4. 擴充統計模型：G 圖採 Benneyan 幾何分布精確界線；Laney U′ 圖以 σz 修正板間過度離散；板序自相關以 Ljung-Box Q 檢定；四象限採規格中點準度 Ca 與精密度 Cp 滿足 Cpk = Cp(1 − |Ca|/100)。",14,{size:8.5});
    printPara("5. 變異、空間與 DOE 進階模型：平方和佔比採群組去中心後之巢狀平方和分解（非變異成分估計，自由度未校正）；二維偏移採 95% 預測橢圓（約涵蓋 95% 焊墊，χ²₂=5.991，未除 n）與雙變量 Hotelling T² 檢定行程背隙；板面 X／Y 剖面僅於具備實體座標時計算；開孔方向效應以 Welch t 檢定與 Cohen's d 比較 0° 與 90°；DOE 交互作用採雙因子變異數分析（2-Way ANOVA F 檢定，缺格子或無重複樣本時僅供視覺判讀）。",14,{size:8.5});
    if(missingGlyphs.size>0){
      printPara(`6. 缺字檢核紀錄（已自動轉換為向量／點陣圖形嵌入，未產生豆腐塊）：${[...missingGlyphs].join("、")}`,14,{size:8.5,color:[180,80,20]});
    }else{
      printPara("6. 缺字檢核紀錄：全文字元皆符合 Noto Sans TC 嵌入字型，無缺字。",14,{size:8.5,color:[40,140,60]});
    }
    curY+=6;
  }

  const totalPages=doc.getNumberOfPages();
  for(let i=1;i<=totalPages;i++){
    doc.setPage(i);
    doc.setFont("NotoSansTC","normal");
    doc.setFontSize(8);
    doc.setTextColor(130,130,130);
    if(i>1){
      doc.text("SPI·SPC 製程分析報告",14,10);
      /* 有缺字時由 printText 逐字補圖（靠右位置以字數估算） */
      const srcLine=`回合：${S.source}`;
      if(fontLacks(doc.getFont()?.metadata?.cmap?.unicode?.codeMap,srcLine))printText(srcLine,Math.max(80,196-[...srcLine].length*8*0.352778),10,{size:8,color:[130,130,130]});
      else doc.text(srcLine,196,10,{align:"right"});
      doc.setDrawColor(220,225,230);doc.line(14,12,196,12);
    }
    doc.setDrawColor(220,225,230);doc.line(14,287,196,287);
    doc.text(`列印時間：${nowStr} (UTC+8)`,14,292);
    doc.text(`第 ${i} 頁，共 ${totalPages} 頁`,105,292,{align:"center"});
    doc.text(`系統版本 ${APP.ver}`,196,292,{align:"right"});
  }

  const blob=doc.output("blob");
  return{blob,doc,missingGlyphs:[...missingGlyphs],missingParts};
}
export { snap3dFile, capSummaryMetric, capSummaryValue, generateReportPdfBlob, repCapRows, safeFn, capture3DImage, renderOffscreenChart };
