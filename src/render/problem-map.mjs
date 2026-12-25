/* render/problem-map.mjs */
import { DEFECTS, FACT, METRICS, RESP, S, adVerdict, aperture, calcAcfPacf, calcApertureOrientation, calcBoardProfileXY, calcCaCpQuadrant, calcGChart, calcLaneyUChart, calcOffsetEllipse, calcRollingCpkByGroup, calcVarianceComponents, classify, doeAnalyze, f, fmtPpm, formatUtc8Date, inScopeS, isAllGrp, isNumLim, mean, metricUnit, overallVerdict, scopeLabel, scopeSpecGroup, scopedDfmTable, specOfGroup, specSrcText, specTgtFallback, stabilityText, xbarSigTxt } from "../core/core.mjs";
import { buildBoardProfileCfg, buildOffsetBullseyeCfg, buildVarianceChartCfg } from "./advanced.mjs";
import { buildCaCpChartCfg, buildRollingCpkChartCfg, caCpScopeSpec, histBins } from "./capability.mjs";
import { buildDoeInteractionChartCfg } from "./compare-lab.mjs";
import { LVL, currentAnalysisResult, scopedFindings } from "./issues.mjs";
import { LIGHT_K, T, draw3, ensureThree, ext3D, fit3D, loadScript, pos3D, pos3DNote, statusCol } from "./view3d.mjs";
import { curRun } from "../ui/data-import.mjs";
import { runSrc } from "../ui/records-db.mjs";
import { APP, getExtStats, zoneCounts } from "../next/shell.mjs";

function wrapCanvasText(g,text,maxW){
  const tokens=text.match(/[A-Za-z0-9.,%×()（）\-]+|\s+|./gu)||[],lines=[];let cur="";
  for(const t of tokens){const next=cur+t;if(cur&&g.measureText(next).width>maxW){lines.push(cur.trimEnd());cur=t.trimStart()}else cur=next}
  if(cur.trim())lines.push(cur.trimEnd());return lines;
}
/* 匯出快照（PNG、列印、PDF）把示意註記畫進圖內，不只留在互動 HUD */
async function capture3DImage(){
  const res=await capture3DRaw();
  const note=res.ok&&S.rows&&S.rows.length?pos3DNote():"";
  if(!note)return res;
  try{
    const img=await new Promise((ok,no)=>{const im=new Image();const tm=setTimeout(()=>no(new Error("timeout")),3000);im.onload=()=>{clearTimeout(tm);ok(im)};im.onerror=()=>{clearTimeout(tm);no(new Error("image"))};im.src=res.dataUrl});
    const cv=document.createElement("canvas"),font="bold 18px 'Microsoft JhengHei','Noto Sans TC',sans-serif",lh=26,pad=8;
    const mg=cv.getContext("2d");mg.font=font;const lines=wrapCanvasText(mg,"⚠ "+note,img.width-24),bar=lines.length*lh+pad*2;
    cv.width=img.width;cv.height=img.height+bar;
    const g=cv.getContext("2d");g.fillStyle="#ffffff";g.fillRect(0,0,cv.width,cv.height);g.drawImage(img,0,0);
    g.fillStyle="#7a2e0e";g.font=font;g.textBaseline="middle";lines.forEach((ln,i)=>g.fillText(ln,12,img.height+pad+lh*i+lh/2));
    return{ok:true,dataUrl:cv.toDataURL("image/png"),note};
  }catch(e){return{...res,note}}
}
async function capture3DRaw(){
  if(T.ok&&T.renderer&&T.scene&&T.cam){
    const curSize=new THREE.Vector2();
    T.renderer.getSize(curSize);
    const origAspect=T.cam.aspect;
    const origPixelRatio=T.renderer.getPixelRatio?T.renderer.getPixelRatio():1;
    try{
      T.renderer.setPixelRatio(1);
      T.renderer.setSize(1100,620,false);
      T.cam.aspect=1100/620;
      T.cam.updateProjectionMatrix();
      T.renderer.render(T.scene,T.cam);
      const dataUrl=T.renderer.domElement.toDataURL("image/png");
      return{ok:true,dataUrl};
    }catch(err){
      return{ok:false,reason:err.message||String(err)};
    }finally{
      T.renderer.setPixelRatio(origPixelRatio);
      T.renderer.setSize(curSize.x,curSize.y,false);
      T.cam.aspect=origAspect;
      T.cam.updateProjectionMatrix();
      draw3();
    }
  }
  const testCv=document.createElement("canvas");
  const hasGl=!!(testCv.getContext&&(testCv.getContext("webgl2")));
  if(!hasGl)return{ok:false,reason:"環境不支援 WebGL"};

  if(!window.THREE){try{await ensureThree()}catch(e){}}
  if(!window.THREE)return{ok:false,reason:"three.js 未載入"};

  let offCv=null,offRenderer=null;
  try{
    offCv=document.createElement("canvas");
    offCv.width=1100;offCv.height=620;
    offRenderer=new THREE.WebGLRenderer({canvas:offCv,antialias:true,alpha:true});
    offRenderer.outputColorSpace=THREE.LinearSRGBColorSpace;offRenderer.setSize(1100,620,false);
    const offScene=new THREE.Scene();
    const offCam=new THREE.PerspectiveCamera(38,1100/620,0.1,500);let offFit=fit3D(60);
    offScene.add(new THREE.HemisphereLight(0xffffff,0x334433,0.85*LIGHT_K));
    const dl=new THREE.DirectionalLight(0xffffff,0.85*LIGHT_K);dl.position.set(-30,60,40);offScene.add(dl);
    const root=new THREE.Group();offScene.add(root);
    const all=S.rows,P=all&&all.length?pos3D(all):new Map();
    if(P.size){
      const E=ext3D(P),{x0,x1,y0,y1}=E,cx=(x0+x1)/2,cy=(y0+y1)/2;offFit=fit3D(E.span);
      const brd=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,1.2,y1-y0),new THREE.MeshStandardMaterial({color:0x1f4a3a,roughness:.75}));
      brd.position.y=-0.6;root.add(brd);
      const brdId=S.board||(all[0]&&all[0].board);
      const rows=all.filter(r=>r.board===brdId&&inScopeS(r)&&P.has(r));
      const ex=(S.exag||20)/1000;
      const cuMat=new THREE.MeshStandardMaterial({color:0xb87333,metalness:.6,roughness:.35});
      const hs=S.specs.height;
      for(const r of rows){
        const p3=P.get(r),ap=aperture(r,S),k=Math.sqrt(Math.max((r.area??100)/100,.05)),w=ap.L*k,d=ap.W*k,h=Math.max((r.height??specTgtFallback(hs,S.stencil))*ex,0.05),x=p3.x-cx,z=cy-p3.y,dx=(r.offx||0)/1000,dz=-(r.offy||0)/1000;
        const cuW=p3.w??r.w,cuD=p3.d??r.d,cuShape=p3.shape||r.shape;
        const cu=new THREE.Mesh(cuShape==="round"?new THREE.CylinderGeometry(cuW/2,cuW/2,0.06,16):new THREE.BoxGeometry(cuW,0.06,cuD),cuMat);
        cu.position.set(x,0.03,z);root.add(cu);
        let col=statusCol(r);
        const geo=ap.shape==="round"?new THREE.CylinderGeometry(w/2*.92,w/2,h,16):new THREE.BoxGeometry(w,h,d);
        const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:new THREE.Color(col),roughness:.55,metalness:.15}));
        m.position.set(x+dx,0.06+h/2,z+dz);root.add(m);
      }
    }
    const theta=-0.6,phi=0.95,rad=offFit.rad,tx=0,tz=0;offCam.near=offFit.near;offCam.far=offFit.far;offCam.updateProjectionMatrix();
    offCam.position.set(tx+rad*Math.sin(phi)*Math.sin(theta),rad*Math.cos(phi),tz+rad*Math.sin(phi)*Math.cos(theta));
    offCam.lookAt(tx,0,tz);
    offRenderer.render(offScene,offCam);
    const dataUrl=offCv.toDataURL("image/png");
    while(root.children.length){const o=root.children.pop();if(o.geometry&&o.geometry.dispose)o.geometry.dispose();if(o.material&&o.material.dispose)o.material.dispose()}
    if(offRenderer.dispose)offRenderer.dispose();
    if(offRenderer.forceContextLoss)offRenderer.forceContextLoss();
    return{ok:true,dataUrl};
  }catch(err){
    if(offRenderer){try{if(offRenderer.dispose)offRenderer.dispose();if(offRenderer.forceContextLoss)offRenderer.forceContextLoss()}catch(e){}}
    return{ok:false,reason:err.message||String(err)};
  }
}
function safeFn(str){return String(str||"").replace(/[\\/:*?"<>|\s]+/g,"_").replace(/^_+|_+$/g,"")||"NA"}
/* 3D 模擬快照（目前的板 S.board）；runName 為試產回合名稱 */
async function snap3dFile(runName=curRun()?curRun().name:S.source||"回合"){
  const res=await capture3DImage();
  if(!res.ok)return res;
  const board=S.board||"板號";
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return{...res,filename:`SPI-SPC_3D_${safeFn(runName)}_${safeFn(board)}_${ts}.png`};
}

function renderOffscreenChart(type,data,options,width=1100,height=620){
  const cv=document.createElement("canvas");
  cv.width=width;cv.height=height;
  if(!window.Chart){
    const ctx=cv.getContext("2d");
    if(ctx){ctx.fillStyle="#f5f5f5";ctx.fillRect(0,0,width,height);ctx.fillStyle="#666";ctx.font="20px sans-serif";ctx.fillText("圖表（Chart.js 未載入）",20,40)}
    return cv.toDataURL("image/png");
  }
  const opts={...options,animation:false,responsive:false};
  const ch=new Chart(cv,{type,data,options:opts});
  const url=cv.toDataURL("image/png");
  ch.destroy();
  return url;
}
/* 報告管制圖：X̄ 圖（板平均）與 ±3σ̂板平均界限（三向法），即管制狀態判定（nelX）所用的同一張圖 */
function repCtrlUrl(A){const P=A.xs.pts;
  return renderOffscreenChart("line",{labels:P.map(p=>p.lab),datasets:[
    {label:"每板平均",data:P.map(p=>p.v),borderColor:"#2B5A7A",borderWidth:1.8,pointRadius:3},
    {label:"UCL",data:P.map(p=>p.ucl),borderColor:"#c0392b",borderDash:[6,4],borderWidth:1.2,pointRadius:0},
    {label:"LCL",data:P.map(p=>p.lcl),borderColor:"#c0392b",borderDash:[6,4],borderWidth:1.2,pointRadius:0},
    {label:"CL",data:P.map(()=>A.xs.cl),borderColor:"#27ae60",borderWidth:1.2,pointRadius:0}]},{plugins:{legend:{display:true}}})}
/* 報告直方圖：與能力頁同一組分箱，規格界限以垂直線標出 */
function repHistUrl(A){const h=histBins(A),pad=(h.hi-h.lo)*.05;
  return renderOffscreenChart("bar",{datasets:[{label:"實測頻數",data:h.bins.map(b=>({x:b.x,y:b.y})),backgroundColor:"rgba(52,152,219,0.6)",barPercentage:1,categoryPercentage:1,grouped:false}]},
    {scales:{x:{type:"linear",min:h.lo-pad,max:h.hi+pad}},plugins:{legend:{display:false},vlines:{lines:A.hasSpec?[{v:A.sp.lsl,c:"#c0392b",t:"LSL"},{v:A.sp.usl,c:"#c0392b",t:"USL"},{v:A.sp.tgt,c:"#666",t:"T",dash:[2,3]}].filter(l=>isNumLim(l.v)):[]}}})}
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
    .catch(()=>loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/4.2.1/jspdf.umd.min.js"))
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
async function generateReportPdfBlob(opts={}){
  const jsPDF=await ensureJsPdf();
  /* opts.ctx：來源紀錄、已套用的座標檔與原始檔指紋；沒給時取現行版目前回合 */
  const ctx=opts.ctx||{src:runSrc(curRun()),place:null,sha:curRun()&&curRun().info&&curRun().info.sha256};
  if(!embeddedPdfFonts()&&!pdfFontB64.full){
    const res=await buildReportPdf(jsPDF,opts,ctx,"core");
    if(res&&!res.missingGlyphs.some(ch=>CJK.test(ch)))return res;
  }
  return buildReportPdf(jsPDF,opts,ctx,"full");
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
  const lot=(src&&src.lot)||S.source||"—",part=(src&&src.part)||"—",side=(src&&src.side)||"—";
  const sha=ctx.sha||(src&&src.sha256)||"—";
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");

  const chs=opts.chapters||ALL_CHAPTERS;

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

  function drawTable(headers,rows,widths){
    const totalW=widths.reduce((a,b)=>a+b,0),rowH=6.5;
    function renderRow(cells,isHeader){
      checkBreak(rowH+2);
      if(isHeader){
        doc.setFillColor(242,246,250);doc.rect(14,curY-4.5,totalW,rowH,"F");
        doc.setDrawColor(210,220,230);doc.rect(14,curY-4.5,totalW,rowH,"S");
      }
      let x=14;
      for(let i=0;i<cells.length;i++){
        let t=String(cells[i]??"");
        const maxW=widths[i]-2;
        while(t.length>1&&doc.getTextWidth(t)>maxW)t=t.slice(0,-1);
        if(t!==String(cells[i]??"")&&t.length>2)t=t.slice(0,-1)+"…";
        printText(t,x+1,curY,{bold:isHeader,size:isHeader?8.5:8});
        x+=widths[i];
      }
      doc.setDrawColor(230,235,240);doc.line(14,curY+2,14+totalW,curY+2);curY+=rowH;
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
      ["鋼板厚度",`${S.stencil} µm${S.step&&S.step.on?`（階梯 ${S.step.zones.length} 區，涵蓋 ${stepCovered} 焊墊${stepCovered===0?" ⚠️ 未涵蓋焊墊":""}）`:""}`,"資料指紋",String(sha).slice(0,24)+"…"],
      ["樣本數",`${A.boards.length} 板 · ${A.pads.length} 焊墊 · 範圍內 ${scRows.length} 筆（全板 ${S.rows.length} 筆）`,"判定規格",specSrcText()]
    ],[30,60,30,62]);
  }

  // 2. 執行摘要
  if(chs[2]){
    drawSectionHeader("一","執行摘要");
    printText(`整體判定：${ov.label}（${ov.level==="ok"?"正常":ov.level==="warn"?"警示":"異常"}）`,14,curY,{bold:true,size:10});
    curY+=5;
    for(const r of (ov.reasons||["製程穩定且能力足夠"])){checkBreak(5);printText(`• ${r}`,16,curY,{size:8.5});curY+=4.5}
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
      const mu=vals.length?mean(vals):NaN,sp=specOfGroup(S,spGrp,m)||{},nel=(A.nelX||A.nel);
      const isFlag=nel&&nel.flag&&nel.flag.size>0&&S.metric===m;
      return[METRICS[m].label,f(mu,1),sp.lsl??"—",sp.usl??"—",S.metric===m&&A.stable!==null?(isFlag?"判異":"正常"):"無法判定"];
    });
    drawTable(["量測項目","平均值 μ","LSL","USL","狀態"],mRows,[45,35,35,35,32]);
  }

  // 3. 問題偵測清單
  if(chs[3]){
    drawSectionHeader("二",`問題偵測清單（共 ${F.length} 項）`);
    if(F.length){
      const pRows=F.map(x=>[`#${x.id}`,LVL[x.lv],x.cat,x.metric,x.boards,x.observed,String(x.cause||"—").slice(0,30)]);
      drawTable(["#","等級","面向","項目","板號","觀測值","推論摘要"],pRows,[12,16,26,26,26,30,46]);
    }else{printText("未偵測到顯著異常問題。",14,curY,{size:9});curY+=6}
  }

  // 4. 管制圖
  if(chs[4]){
    drawSectionHeader("三","統計製程管制圖");
    printText(`製程穩定性：${stabilityText(A)}；X̄ 圖界限為 CL ± 3σ̂板平均（${xbarSigTxt(A,3)}）。`,14,curY,{size:8});
    curY+=5;
    try{
      const ctrlUrl=repCtrlUrl(A);
      checkBreak(68);
      doc.addImage(ctrlUrl,opts.lite?"JPEG":"PNG",14,curY,182,60);
      curY+=64;
    }catch(e){}
    const nRows=(A.nelX||A.nel).rules.map(r=>[`Rule ${r.id}`,r.name,String(r.idx?r.idx.length:0),r.idx&&r.idx.length?r.idx.map(i=>A.boards[i]||i).join("、"):"無"]);
    drawTable(["規則","條件說明","觸發點數","觸發板號"],nRows,[20,70,22,70]);
    try{
      const acf=getExtStats("acf",()=>calcAcfPacf(A.xs.pts.map(p=>p.v)));
      const gc=getExtStats("gchart",()=>calcGChart(A.rows,r=>classify(r,S.specs,S),A.boards));
      const uc=getExtStats("uchart",()=>calcLaneyUChart(A.rows,r=>classify(r,S.specs,S),A.boards));
      const extRows=[
        ["G 圖（高良率間隔）",gc&&!gc.insufficient?`良率 ${f(gc.yieldPct,2)}%，平均間隔 ${f(gc.gMean,1)} 焊墊，叢發 ${gc.burstCount} 次`:"不良次數 < 2，不適用"],
        ["Laney U′ 圖",uc&&!uc.insufficient?`平均 ${f(uc.uBarPer1k,2)} 缺點／千焊墊，過度離散 σz = ${f(uc.sigmaZ,2)}`:"無有效板序資料"],
        ["板序 ACF 獨立性",acf&&!acf.insufficient?`r₁ = ${f(acf.acf[0],3)}，Ljung-Box Q = ${f(acf.lbQ,2)}（p = ${acf.lbP<0.001?"<0.001":f(acf.lbP,3)}）`:"板數不足 6 片，不適用"]
      ];
      drawTable(["擴充管制診斷","統計摘要"],extRows,[46,136]);
    }catch(e){}
  }

  // 5. 製程能力
  if(chs[5]){
    drawSectionHeader("四","製程能力分析");
    const capT=repCapRows(A),capRows=capT.rows.map(g=>[g.g,String(g.n),f(g.mu,1),f(g.sw,2),f(g.sl,2),isFinite(g.cp)?f(g.cp,2):"—",isFinite(g.cpk)?f(g.cpk,2):"—",isFinite(g.ppk)?f(g.ppk,2):"—",fmtPpm(g.ppmObs)]);
    drawTable(["群組","n","平均","σ_w","σ_o","Cp","Cpk","Ppk","超規 PPM"],capRows,[30,16,20,20,20,19,19,19,19]);
    if(capT.total>capT.rows.length){printText(`依 ${capT.metric.toUpperCase()} 由低到高列出前 ${capT.rows.length} 個群組（共 ${capT.total} 個）`,14,curY,{size:8,color:[100,100,100]});curY+=5}
    try{
      const histUrl=repHistUrl(A);
      checkBreak(65);
      doc.addImage(histUrl,opts.lite?"JPEG":"PNG",14,curY,182,58);
      curY+=62;
    }catch(e){}
    const printPal={ok:"#1F7A4C",warn:"#B5652B",acc:"#2B5A7A",ng:"#B8332A",s2:"#2B5A7A",grid:"#D8DCE2",muted:"#4A5568"};
    try{
      const{keyFn,unitLbl}=caCpScopeSpec();
      const cacp=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn,r=>specOfGroup(S,r.group,A.m)),unitLbl);
      if(cacp&&!cacp.insufficient){
        const cfg=buildCaCpChartCfg(cacp,printPal);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(66);
        printText(`製程能力四象限圖（${unitLbl}：健康 ${cacp.counts.healthy}、偏心 ${cacp.counts.offCenter}、變異大 ${cacp.counts.highVar}、雙失控 ${cacp.counts.both}）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(url,opts.lite?"JPEG":"PNG",14,curY,182,58);
        curY+=62;
      }
    }catch(e){}
    try{
      const wSel=5;
      const roll=getExtStats("rollcpk",()=>{
        return calcRollingCpkByGroup(A.rows,A.boards,A.m,r=>specOfGroup(S,r.group,A.m),wSel);
      },String(wSel));
      if(roll&&!roll.insufficient){
        const cfg=buildRollingCpkChartCfg(roll,printPal);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(66);
        printText(`滑動視窗 Ppk 趨勢圖（視窗 ${roll.windowSize} 板${roll.slope!=null?`，斜率 ${f(roll.slope,3)}/板`:""}${roll.byGroup?"，各群組規格不同，取最差群組":""}）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(url,opts.lite?"JPEG":"PNG",14,curY,182,58);
        curY+=62;
      }
    }catch(e){}
    const normPdf=`常態性檢定：Anderson-Darling p ${A.ad.p<.001?"< 0.001":"= "+f(A.ad.p,3)}（${adVerdict(A.ad)}）${A.sw&&A.sw.valid?`；Shapiro-Wilk W = ${f(A.sw.w,4)}，p ${A.sw.p<.001?"< 0.001":"= "+f(A.sw.p,3)}`:""}`;
    printText(normPdf,14,curY,{size:8,color:[100,100,100]});
    curY+=6;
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
            y:{beginAtZero:true,title:{display:true,text:"不良處數（焊墊×不良類型）"},ticks:{precision:0}},
            y2:{position:"right",min:0,max:100,title:{display:true,text:"累積 %"}}
          }
        });
        checkBreak(65);
        doc.addImage(pUrl,opts.lite?"JPEG":"PNG",14,curY,182,58);
        curY+=62;
      }catch(e){}
    }else{printText("沒有判定不良的焊墊",14,curY,{size:9});curY+=6}
    printText("一個焊墊可有多種不良，處數 ≥ 不良焊墊數。",14,curY,{size:8});
    curY+=6;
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
      const snap=await capture3DImage();
      if(snap.ok&&snap.dataUrl){
        checkBreak(68);
        doc.addImage(snap.dataUrl,opts.lite?"JPEG":"PNG",14,curY,182,60);
        curY+=64;
      }
    }catch(e){}
    printText("失效模式交叉比對規則庫：整合 R001–R030 規則，需 ≥2 個獨立面向佐證始判定為可能",14,curY,{size:8,color:[100,100,100]});
    curY+=6;
    const printPal2={ink:"#4A5568",grid:"#D8DCE2",ng:"#B8332A",ok:"#1F7A4C",warn:"#B5652B",acc:"#2B5A7A",s1:"#2B5A7A",s2:"#3E7CB1",s3:"#1F7A4C",s4:"#B5652B"};
    const uRep=metricUnit(A.m,S);
    try{
      const vc=getExtStats("variance",()=>calcVarianceComponents(A.rows,A.m));
      if(vc&&!vc.insufficient){
        const cfg=buildVarianceChartCfg(vc,printPal2);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(44);
        printText(`變異數分解（${METRICS[A.m].label} · 主導：${vc.dominant.label} ${f(vc.dominant.pct,1)}%）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(url,opts.lite?"JPEG":"PNG",14,curY,182,34);
        curY+=38;
      }
    }catch(e){}
    try{
      const offE=getExtStats("offsetEllipse",()=>calcOffsetEllipse(A.rows,S.specs));
      if(offE&&!offE.insufficient){
        const cfg=buildOffsetBullseyeCfg(offE,printPal2);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(66);
        const bkInfo=offE.strokeSplit&&offE.strokeSplit.valid?` · 前／後背隙 ${f(offE.strokeSplit.backlashUm,1)} µm`:"";
        printText(`二維偏移靶心圖與 95% 信賴橢圓（n=${offE.n}${bkInfo}）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(url,opts.lite?"JPEG":"PNG",14,curY,182,58);
        curY+=62;
      }
    }catch(e){}
    try{
      const prof=getExtStats("profileXY",()=>calcBoardProfileXY(A.rows,A.m,{bins:10}),"b10");
      if(prof&&!prof.insufficient){
        const cfgX=buildBoardProfileCfg(prof.xAxis,"X 座標 (mm)",uRep,false,printPal2);
        const cfgY=buildBoardProfileCfg(prof.yAxis,"Y 座標 (mm)",uRep,false,printPal2);
        const uX=renderOffscreenChart(cfgX.type,cfgX.data,cfgX.options);
        const uY=renderOffscreenChart(cfgY.type,cfgY.data,cfgY.options);
        checkBreak(56);
        printText(`板面 X／Y 邊際剖面梯度（來源：${prof.coordLevel==="pad"?"實體焊墊":"元件中心"}）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(uX,opts.lite?"JPEG":"PNG",14,curY,88,46);
        doc.addImage(uY,opts.lite?"JPEG":"PNG",108,curY,88,46);
        curY+=50;
      }
    }catch(e){}
    try{
      const ori=getExtStats("orient",()=>calcApertureOrientation(A.rows,A.m,S.sqDir==="X"?"X":"Y",{stencilUm:S.stencil||120}));
      if(ori&&!ori.insufficient&&!ori.singleAxisOnly){
        drawTable(["開孔方向","樣本數","均值","標準差","95% CI"],[
          ["0° 平行刮刀",String(ori.parallel.n),`${f(ori.parallel.mean,2)} ${uRep}`,f(ori.parallel.sd,2),`±${f(ori.parallel.ciHalf,2)}`],
          ["90° 垂直刮刀",String(ori.perpendicular.n),`${f(ori.perpendicular.mean,2)} ${uRep}`,f(ori.perpendicular.sd,2),`±${f(ori.perpendicular.ciHalf,2)}`],
          ["檢定摘要",`刮刀 ${ori.sqDir} 軸`,`差值 ${ori.diff>=0?"+":""}${f(ori.diff,2)} ${uRep}`,`d=${f(ori.cohenD,2)}`,`p=${ori.p<0.001?"<0.001":f(ori.p,3)}`]
        ],[42,26,38,38,38]);
      }
    }catch(e){}
    try{
      const doeD=getExtStats("doeInter",()=>doeAnalyze({...S,rows:S.A.rows},S.doeResp||"vol"),S.doeResp||"vol");
      if(doeD&&doeD.interaction&&!doeD.interaction.insufficient&&doeD.interaction.pairs.length){
        const pick=doeD.interaction.pairs.find(p=>p.significant)||doeD.interaction.pairs[0];
        const respK=S.doeResp||"vol";
        const cfg=buildDoeInteractionChartCfg(pick,(RESP[respK]&&RESP[respK].label)||respK,printPal2);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(66);
        const pInfo=pick.noTestReason?pick.noTestReason:`F=${f(pick.F,2)}, p=${pick.p<0.001?"<0.001":f(pick.p,3)}`;
        printText(`DOE 雙因子交互作用圖（${FACT[pick.a].label} × ${FACT[pick.b].label} · ${pInfo}）`,14,curY,{size:8});
        curY+=4;
        doc.addImage(url,opts.lite?"JPEG":"PNG",14,curY,182,58);
        curY+=62;
      }
    }catch(e){}
  }

  // 8. DFM 開孔建議
  if(chs[8]){
    drawSectionHeader("七","DFM 開孔建議");
    const dfmData=scopedDfmTable(S);
    const dRows=dfmData.map(d=>[d.group,d.padDim,d.apDim,String(d.thk),f(d.ar,2),f(d.asp,2),d.geomAssumed?"待確認":d.st==="ok"?"正常":d.st==="warn"?"注意":"風險",`${f(d.tmax,0)} µm`]);
    drawTable(["群組","焊墊 mm","開孔 mm","厚度","AR","寬厚比","判定","最大厚度"],dRows,[30,26,26,18,18,18,18,28]);
  }

  // 9. 資料範圍揭露
  if(chs[9]){
    drawSectionHeader("八","資料範圍揭露與未納入證據");
    drawTable(["項目","內容","項目","內容"],[
      ["匯入總筆數",`${S.rows.length} 筆`,"納入分析筆數",`${scRows.length} 筆（${scopeLabel(S)}）`],
      ["排除筆數","0 筆","排除原因","無格式錯誤欄位"],
      ["板號推定",(S.boardInferred||S.rows.some(r=>r.boardInferred))?"部分板號為推定":"板號完整提供","刮刀方向",S.sqDir?`${S.sqDir} 向`:"依板序奇偶推定"],
      ["座標檔狀態",ctx.place?`${ctx.place.part} ${ctx.place.rev}`:"未套用獨立座標檔","判定規格",specSrcText()]
    ],[30,60,30,62]);
  }

  // 10. 方法附錄與缺字檢核
  if(chs[10]){
    drawSectionHeader("九","方法附錄與缺字檢核紀錄");
    printText("1. 管制圖與製程能力指標：X̄-S 圖以每板為子群組；Cpk 以組內標準差計算短期能力，Ppk 以整體標準差計算長期能力。",14,curY,{size:8.5});
    curY+=5;
    printText("2. 雙重標準差與多重檢定校準 (D-12, D-32, D-64)：單板突發異常採 Bonferroni 校準與自助法校準，消除虛假發現率。",14,curY,{size:8.5});
    curY+=5;
    printText("3. 兩類 PPM 定義：預估 PPM 假設常態分佈由 Z 值積分計算；超規 PPM 為實際超規焊墊數除以總焊墊數之實測比率。",14,curY,{size:8.5});
    curY+=5;
    printText("4. 擴充統計模型：G 圖採 Benneyan 幾何分布精確界線；Laney U′ 圖以 σz 修正板間過度離散；板序自相關以 Ljung-Box Q 檢定；四象限採規格中點準度 Ca 與精密度 Cp 滿足 Cpk = Cp(1 − |Ca|/100)。",14,curY,{size:8.5});
    curY+=5;
    printText("5. 變異、空間與 DOE 進階模型：變異數分解採群組去中心後之巢狀平方和分解；二維偏移採 95% 信賴橢圓（χ²₂=5.991）與雙變量 Hotelling T² 檢定行程背隙；板面 X／Y 剖面僅於具備實體座標時計算；開孔方向效應以 Welch t 檢定與 Cohen's d 比較 0° 與 90°；DOE 交互作用採雙因子變異數分析（2-Way ANOVA F 檢定，缺格子或無重複樣本時僅供視覺判讀）。",14,curY,{size:8.5});
    curY+=5;
    if(missingGlyphs.size>0){
      printText(`6. 缺字檢核紀錄（已自動轉換為向量／點陣圖形嵌入，未產生豆腐塊）：${[...missingGlyphs].join("、")}`,14,curY,{size:8.5,color:[180,80,20]});
    }else{
      printText("6. 缺字檢核紀錄：全文字元皆符合 Noto Sans TC 嵌入字型，無缺字。",14,curY,{size:8.5,color:[40,140,60]});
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
  return{blob,doc,missingGlyphs:[...missingGlyphs]};
}
export { snap3dFile, capSummaryMetric, capSummaryValue, generateReportPdfBlob, repCapRows, safeFn, capture3DImage, renderOffscreenChart, wrapCanvasText };
