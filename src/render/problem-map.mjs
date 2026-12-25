/* render/problem-map.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEFECTS, FACT, FOCUS_DOMAINS, METRICS, RESP, S, adVerdict, aperture, buildFocusedProblems, calcAcfPacf, calcApertureOrientation, calcBoardProfileXY, calcCaCpQuadrant, calcGChart, calcLaneyUChart, calcOffsetEllipse, calcRollingCpk, calcVarianceComponents, classify, computeSidedPpmBlock, csvTable, currentGroupBasis, doeAnalyze, f, fmtPpm, formatSidedPpmBlock, formatUtc8Date, groupBasisLabel, hasSpatialXY, hasValidSpatialXY, inScopeS, isAllGrp, isNumLim, issuesCsv, issuesMd, issuesXlsx, mean, metricUnit, overallVerdict, reportSpatialExclusionLines, scopeIsNarrow, scopeLabel, scopePart, scopeSpecGroup, scopedDfmTable, specOfGroup, specSrcText, specTgtFallback, stabilityText, statsDataCsv, toCSV, xbarSigTxt } from "../core/core.mjs";
import { buildBoardProfileCfg, buildOffsetBullseyeCfg, buildVarianceChartCfg, exportCorrectionJson } from "./advanced.mjs";
import { buildCaCpChartCfg, buildRollingCpkChartCfg, caCpScopeSpec, histBins, renderCap } from "./capability.mjs";
import { buildDoeInteractionChartCfg, exportCompareMd, exportDfmCsv, exportDfmMd } from "./compare-lab.mjs";
import { renderControl } from "./control-charts.mjs";
import { ISS_OPEN, ISS_PG, LVL, currentAnalysisResult, issToolsState, issueScope, renderIssues, renderTab, scopedFindings, showPanels } from "./issues.mjs";
import { capCls, hasData, kpi } from "./overview.mjs";
import { pdfFileName } from "./print.mjs";
import { issuesCsvFile, issuesMdFile, issuesXlsxFile, statsCsvFile } from "./export-data.mjs";
import { LIGHT_K, T, draw3, ensureThree, ext3D, fit3D, loadScript, pos3D, pos3DNote, render3D, selectPadForProfile, statusCol, stopPlay } from "./view3d.mjs";
import { effectiveModelOf, exportAiMd, loadAiCfg, mdLite } from "../ui/ai.mjs";
import { updateSettingsUi } from "../next/boot-share.mjs";
import { setTab } from "../next/comp-scope.mjs";
import { IMP, PLACE, __set_IMP_NEXT, __set_PLACE, clearImportFieldErrors, clearImportValidationError, curRun, decodeBytes, esc, openModal, parsePlacement, placeSave, placeShow, recFields, renderImportSourceSummary, startImport, syncIdentityHints, toast, updateImportWorkflow, vendorUI, xlsxTable } from "../ui/data-import.mjs";
import { $, $$ } from "../next/dom.mjs";
import { openRecPickerModal } from "../ui/place-proof.mjs";
import { LOAD_ERROR, REF_UPLOAD_SUBMIT, RecDB, __set_UP_LAY_BYTES, __set_UP_LAY_FILE, __set_UP_LAY_PARSED, __set_UP_LAY_QUEUE, recFind, renderLayoutList, renderLayoutQueue, runSrc, srcLine, updateLoadStates } from "../ui/records-db.mjs";
import { NO_DATA_MSG, exportBoardStatsCsv, exportDefectPadsCsv, exportReportMd, needData, needSpec, save } from "../next/report-export.mjs";
import { APP, busy, chartCaptionFontPx, getExtStats, recompute, zoneCounts } from "../next/shell.mjs";
/* ---------- 問題地圖：板面焊墊圖（canvas，可縮放、拖曳） ---------- */
function pmapLayout(){const L=curRun()&&curRun().info&&curRun().info.layout;return L&&L.geom&&L.geom.box&&L.level!=="none"&&!L.error?L:null}
function pmapPadPath(g,p,X,Y,k){const w=Math.max(p.w*k,1.5),h=Math.max(p.h*k,1.5),cx=X(p.x),cy=Y(p.y);g.beginPath();
  if(p.s==="c")g.arc(cx,cy,Math.max(w,h)/2,0,Math.PI*2);
  else if(p.poly&&p.w*k>=3){p.poly.forEach(([a,b],i)=>i?g.lineTo(X(a),Y(b)):g.moveTo(X(a),Y(b)));g.closePath()}
  else g.rect(cx-w/2,cy-h/2,w,h)}
function pmapFit(L,W,H){const b=L.geom.box,bw=Math.max(b[2]-b[0],1),bh=Math.max(b[3]-b[1],1),k=Math.min((W-16)/bw,(H-16)/bh);return{k,cx:(b[0]+b[2])/2,cy:(b[1]+b[3])/2,fit:k}}
function pmapPartCentre(L,key){const idx=L.matched[key];if(!idx||!idx.length){const a=L.at&&L.at[key];return a?{x:a[0],y:a[1],est:true}:null}
  let x=0,y=0;for(const k of idx){x+=L.geom.pads[k].x;y+=L.geom.pads[k].y}return{x:x/idx.length,y:y/idx.length}}
function pmapBoardWire(cv,L,items,selection,pick){
  const key=L.ids.map(x=>x.id).join(",");
  const view=()=>{const r=cv.getBoundingClientRect(),W=Math.max(1,r.width),H=Math.max(1,r.height),f=pmapFit(L,W,H);
    if(!S.pmapView||S.pmapView.key!==key)S.pmapView={key,...f};S.pmapView.fit=f.k;return{W,H,v:S.pmapView}};
  const symbols={ng:"✕",warn:"!",info:"ℹ"};
  function draw(){const{W,H,v}=view(),dpr=window.devicePixelRatio||1;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
    const g=cv.getContext("2d");if(!g)return;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    const X=x=>W/2+(x-v.cx)*v.k,Y=y=>H/2-(y-v.cy)*v.k,css=getComputedStyle(document.documentElement),tok=n=>css.getPropertyValue(n).trim()||"#888";
    const col={ng:tok("--ng"),warn:tok("--warn"),info:tok("--series2")};
    if(L.geom.outline.length){g.strokeStyle=tok("--muted");g.lineWidth=1;g.beginPath();for(const s of L.geom.outline){g.moveTo(X(s[0]),Y(s[1]));g.lineTo(X(s[2]),Y(s[3]))}g.stroke()}
    g.fillStyle=tok("--line");for(const p of L.geom.bg){pmapPadPath(g,p,X,Y,v.k);g.fill()}
    g.globalAlpha=.55;g.fillStyle=tok("--muted");for(const p of L.geom.pads){pmapPadPath(g,p,X,Y,v.k);g.fill()}g.globalAlpha=1;
    const marks=[];
    for(const it of items){const key=it.part.key,c=pmapPartCentre(L,key);if(!c)continue;
      const sel=selection.part===key,idx=L.matched[key];
      if(it.level&&idx){g.fillStyle=col[it.level];for(const k of idx){pmapPadPath(g,L.geom.pads[k],X,Y,v.k);g.fill()}}
      if(sel&&idx){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const k of idx){const p=L.geom.pads[k];x0=Math.min(x0,X(p.x-p.w/2));x1=Math.max(x1,X(p.x+p.w/2));y0=Math.min(y0,Y(p.y+p.h/2));y1=Math.max(y1,Y(p.y-p.h/2))}
        g.strokeStyle=tok("--ink");g.lineWidth=2;g.setLineDash([]);g.strokeRect(x0-4,y0-4,x1-x0+8,y1-y0+8)}
      if(it.level||sel)marks.push({it,c,sel})}
    g.font=`700 12px ${tok("--f-mono")||"monospace"}`;g.textAlign="center";g.textBaseline="middle";
    for(const{it,c,sel}of marks){const x=X(c.x),y=Y(c.y);if(x<-20||y<-20||x>W+20||y>H+20)continue;
      if(it.level){g.beginPath();g.arc(x,y,9,0,Math.PI*2);g.fillStyle=col[it.level];g.fill();g.lineWidth=sel?3:1.5;g.strokeStyle=sel?tok("--ink"):tok("--surface");if(c.est||it.crossOnly)g.setLineDash([3,2]);g.stroke();g.setLineDash([]);g.fillStyle=tok("--on-strong");g.fillText(symbols[it.level],x,y)}
      if(sel){g.textAlign="left";g.fillStyle=tok("--ink");g.fillText(it.label,x+13,y-12);g.textAlign="center"}}}
  let raf=0;const redraw=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;draw()})};
  draw();
  const toBoard=(px,py)=>{const{W,H,v}=view();return[v.cx+(px-W/2)/v.k,v.cy-(py-H/2)/v.k]};
  const zoomAt=(f,px,py)=>{const{W,H,v}=view(),k=Math.min(v.fit*80,Math.max(v.fit*.8,v.k*f));if(px==null){px=W/2;py=H/2}
    const[bx,by]=toBoard(px,py);v.k=k;v.cx=bx-(px-W/2)/k;v.cy=by+(py-H/2)/k;redraw()};
  const pts=new Map();let moved=0,pinch=null;
  cv.onpointerdown=e=>{cv.setPointerCapture&&cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);moved=0;
    if(pts.size===2){const[a,b]=[...pts.values()];pinch={d:Math.hypot(a[0]-b[0],a[1]-b[1]),k:view().v.k}}};
  cv.onpointermove=e=>{const p=pts.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];pts.set(e.pointerId,[e.clientX,e.clientY]);moved+=Math.abs(dx)+Math.abs(dy);
    if(pts.size===2&&pinch){const[a,b]=[...pts.values()],r=cv.getBoundingClientRect();zoomAt(pinch.k*Math.hypot(a[0]-b[0],a[1]-b[1])/pinch.d/view().v.k,(a[0]+b[0])/2-r.left,(a[1]+b[1])/2-r.top);return}
    const v=view().v;v.cx-=dx/v.k;v.cy+=dy/v.k;redraw()};
  cv.onpointerup=cv.onpointercancel=e=>{const single=pts.size===1;pts.delete(e.pointerId);if(pts.size<2)pinch=null;
    if(e.type!=="pointerup"||!single||moved>6)return;
    const r=cv.getBoundingClientRect(),px=e.clientX-r.left,py=e.clientY-r.top,[bx,by]=toBoard(px,py),v=view().v,tol=8/v.k;let best=null;
    for(const it of items){const idx=L.matched[it.part.key];if(!idx)continue;
      for(const k of idx){const p=L.geom.pads[k];if(Math.abs(bx-p.x)<=p.w/2+tol&&Math.abs(by-p.y)<=p.h/2+tol){const d=Math.hypot(bx-p.x,by-p.y);if(!best||d<best.d)best={it,d}}}}
    if(!best)for(const it of items){const c=pmapPartCentre(L,it.part.key);if(!c)continue;const d=Math.hypot(bx-c.x,by-c.y)*v.k;if(d<=16&&(!best||d<best.d))best={it,d}}
    if(best)pick(best.it.i)};
  cv.onwheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();const r=cv.getBoundingClientRect();zoomAt(e.deltaY<0?1.2:1/1.2,e.clientX-r.left,e.clientY-r.top)};
  cv.onkeydown=e=>{const v=view().v,step=40/v.k,map={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]};
    if(map[e.key]){e.preventDefault();v.cx+=map[e.key][0];v.cy+=map[e.key][1];redraw()}
    else if(e.key==="+"||e.key==="="){e.preventDefault();zoomAt(1.4)}else if(e.key==="-"){e.preventDefault();zoomAt(1/1.4)}
    else if(e.key==="0"){e.preventDefault();S.pmapView=null;redraw()}};
  const root=cv.closest(".pmap-board");
  for(const b of root.querySelectorAll("[data-zoom]"))b.onclick=()=>{const z=b.dataset.zoom;if(z==="fit"){S.pmapView=null;redraw()}else zoomAt(z==="in"?1.5:1/1.5)};
  /* 選取的零件在畫面外時移到中央 */
  const selItem=items.find(it=>it.part.key===selection.part),sc=selItem&&pmapPartCentre(L,selItem.part.key);
  if(sc){const{W,H,v}=view(),x=W/2+(sc.x-v.cx)*v.k,y=H/2-(sc.y-v.cy)*v.k;if(x<0||y<0||x>W||y>H){v.cx=sc.x;v.cy=sc.y;redraw()}}
  const host=cv.closest("#pmap")||cv;if(host._ro)host._ro.disconnect();if(window.ResizeObserver){host._ro=new ResizeObserver(()=>redraw());host._ro.observe(cv)}}



async function usePlaceRec(rec){const g=await RecDB.get(rec);if(!g.ok)throw new Error("座標檔指紋與上傳時不同，已停止使用");
  const tab=/\.xlsx$/i.test(rec.name)?(await xlsxTable(g.bytes.buffer.slice(g.bytes.byteOffset,g.bytes.byteOffset+g.bytes.length))).tab:csvTable(decodeBytes(g.bytes));
  const unit=rec.unit||rec.meta?.unit,side=rec.side;
  if(!unit||!side)throw new Error("歷史座標缺少已驗證的單位或面別，不能用於新匯入");
  __set_PLACE({recId:rec.id,part:rec.part,rev:rec.rev,name:rec.name,tab,unit,side,res:parsePlacement(tab,unit,side)});placeSave();placeShow();clearImportValidationError();clearImportFieldErrors("btnSelectPlace");renderImportSourceSummary();updateImportWorkflow();syncIdentityHints();LOAD_ERROR.place="";updateLoadStates()}
async function openRecord(rec, opt = {}){busy(true,"正在從資料庫取回原始檔…");
  try{const g=await RecDB.get(rec);if(!g.ok)throw new Error("原始檔指紋與上傳時不同，已停止開啟");
    /* 只用當時的座標檔重現；沒有連結座標檔（或已刪除）時，這次匯入不套用目前的座標檔，避免位置與分群和當初不同 */
    let note="",noPlace=false;const reimport=!!opt.reimport;
    if(reimport){
      if(rec.kind!=="spi"||rec.validation_source!=="legacy")throw new Error("只有舊量測紀錄可以重新受控匯入");
      note="請選擇受控座標並填寫工單或日期，存入後會建立新的受控紀錄"
    }else if(rec.placeId){
      const pr=await recFind(rec.placeId,true);let okp=false;
      if(pr){try{await usePlaceRec(pr);okp=true}catch(er){}}
      if(!okp){noPlace=true;note="當時的座標檔無法取回或缺少已驗證設定，這次不套用座標檔"}
    }else{
      noPlace=true;note="當時沒有使用座標檔，這次也不套用"
    }

    $("#selVendor").value=[...$("#selVendor").options].some(o=>o.value===rec.vendor)?rec.vendor:"generic";S.runVendor=$("#selVendor").value;$("#selSide").value=rec.side||"";delete $("#selSide").dataset.auto;vendorUI();
    if(!opt.autoApply&&typeof openRecPickerModal==="function")await openRecPickerModal("import");busy(false);
    /* 來源紀錄只交給緊接著的這一次匯入；讀檔失敗時不留給下一次手動匯入 */
    if(/\.xlsx$/i.test(rec.name)){
      const x=await xlsxTable(g.bytes.buffer.slice(g.bytes.byteOffset,g.bytes.byteOffset+g.bytes.length));
      __set_IMP_NEXT(reimport?{reimportOf:rec}:{rec,noPlace});
      startImport("",rec.name,x.tab,g.bytes);
    }else{
      __set_IMP_NEXT(reimport?{reimportOf:rec}:{rec,noPlace});
      startImport(decodeBytes(g.bytes),rec.name,null,g.bytes);
    }
    if(IMP)recFields();
    if(opt.autoApply && !reimport && IMP && !IMP.err){
      await $("#btnApply").onclick(); /* 套用完成後由套用流程決定頁面：有料號規格→問題偵測；沒有→規格設定 */
      ;
    }else{
      const mb=$("#mapBox");if(mb&&!mb.hidden&&mb.scrollIntoView)mb.scrollIntoView({block:"start"});
    }
    toast(`已開啟批號 ${rec.lot||"未提供"} 的原始檔（指紋驗證相同）${note?"；"+note:""}`);
  }
  catch(e){__set_IMP_NEXT(null);busy(false);LOAD_ERROR.spi=e.message;updateLoadStates();const notice=$("#recPickerNotice");if(notice)notice.innerHTML='<span class="err">無法開啟紀錄：'+esc(e.message)+'</span>';toast("無法開啟："+e.message)}}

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
      const hs=S.specs.height,vs=S.specs.volume;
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

let prTheme=null,prOpenPrev=null,origDocTitle="";
function safeFn(str){return String(str||"").replace(/[\\/:*?"<>|\s]+/g,"_").replace(/^_+|_+$/g,"")||"NA"}
const MITCORP_SVG_PATH="M13.8,-0.0L28.5,-0.1L29.2,0.0L30.6,1.0L31.5,2.9L34.7,29.0L35.0,29.8L36.2,30.2L37.5,29.8L38.3,28.2L46.9,3.5L48.0,1.5L48.8,0.8L50.5,-0.1L66.3,0.0L67.6,1.0L68.4,3.2L68.4,30.8L68.3,32.2L67.7,33.8L66.0,34.8L62.8,35.0L59.2,34.8L57.7,33.8L57.3,31.5L57.3,5.8L56.7,4.5L55.2,4.0L53.0,4.7L52.0,6.5L43.5,31.5L42.2,33.3L41.2,34.1L38.2,34.8L28.8,34.8L26.0,34.0L24.6,32.5L24.0,29.8L20.9,5.8L20.2,4.5L18.5,4.0L17.0,4.5L16.5,5.2L12.3,26.8L11.3,30.0L10.5,31.5L8.4,33.8L6.3,35.0L2.2,35.7L1.2,35.7L0.0,35.0L0.0,30.2L1.2,29.6L4.5,28.9L5.4,28.0L6.2,26.2L10.7,3.0L11.9,1.0L13.8,-0.0ZM73.2,-0.0L83.8,0.0L84.6,1.3L84.5,4.2L83.8,5.4L82.8,5.7L75.5,5.8L73.2,5.5L72.7,4.8L72.5,2.8L72.6,1.0L73.2,-0.0ZM90.0,1.7L95.5,1.6L97.2,2.1L97.8,2.8L98.2,4.0L98.3,8.5L98.6,9.2L99.3,9.7L109.8,9.8L110.9,10.2L111.4,12.0L110.9,13.2L110.2,13.6L99.8,13.7L98.8,14.1L98.2,15.5L98.3,27.0L99.0,29.8L100.5,30.9L104.2,31.1L112.5,30.9L113.1,31.5L113.2,33.0L113.0,33.8L112.2,34.6L110.5,35.0L104.5,35.3L95.8,35.1L92.0,33.9L89.9,32.2L88.9,30.5L88.4,27.5L88.4,5.5L88.6,3.0L89.2,2.1L90.0,1.7ZM130.5,9.2L135.5,9.3L144.3,10.0L145.5,10.4L146.1,11.0L146.2,13.2L145.7,14.0L145.0,14.3L140.3,13.8L133.0,13.6L129.5,13.9L127.0,14.9L125.1,17.0L124.3,20.0L124.3,24.0L125.1,27.8L127.0,29.8L130.0,30.9L137.5,31.1L145.2,30.4L146.0,31.0L146.3,32.0L146.2,33.5L145.5,34.3L142.5,35.0L135.2,35.4L129.5,35.4L124.0,34.9L120.5,33.9L118.2,32.8L116.1,30.8L115.1,29.2L114.0,25.5L113.9,20.0L115.0,15.8L116.1,14.0L118.2,12.0L120.5,10.8L124.2,9.8L130.5,9.2ZM161.8,9.5L168.5,9.3L174.8,9.9L178.2,10.8L180.2,11.8L182.8,14.0L183.9,15.8L184.7,18.8L184.9,24.5L184.7,26.2L183.8,29.2L181.8,32.0L178.8,33.9L175.5,34.9L166.0,35.7L156.8,34.8L153.8,33.8L152.0,32.9L150.4,31.5L149.2,30.0L148.3,28.0L147.9,25.5L148.0,18.2L149.1,15.0L151.0,12.8L154.0,11.0L158.0,9.8L161.8,9.5ZM203.0,9.5L209.8,9.4L210.7,10.5L210.8,11.8L210.5,12.8L209.5,13.6L201.8,13.9L200.2,14.2L199.2,14.8L198.7,16.0L198.7,31.0L198.3,33.5L197.5,34.5L196.2,34.9L190.5,34.8L189.1,33.8L188.8,32.0L188.7,15.2L189.2,12.5L190.0,11.7L191.9,10.8L197.2,9.8L203.0,9.5ZM224.0,9.5L230.5,9.3L237.9,9.8L242.2,10.9L244.2,12.0L246.2,14.0L247.0,15.2L247.8,17.3L247.8,27.8L246.9,30.0L245.9,31.5L244.8,32.6L242.8,33.8L240.0,34.8L232.2,35.5L223.2,35.4L222.6,36.0L222.4,36.8L222.2,43.5L221.3,44.8L213.5,44.8L212.6,43.5L212.4,41.8L212.6,13.0L213.2,11.7L214.6,10.8L218.5,9.9L224.0,9.5ZM75.5,9.9L79.0,9.8L81.5,10.0L82.8,10.8L83.4,12.0L83.5,32.2L83.0,33.8L81.5,34.8L75.5,34.8L74.1,34.0L73.7,33.2L73.6,12.0L74.0,10.8L75.5,9.9ZM163.2,13.0L160.8,14.0L159.4,15.2L158.3,18.8L158.1,22.5L158.3,26.5L159.2,29.2L160.5,30.8L162.8,31.8L166.0,32.1L169.8,31.8L172.0,30.8L173.0,29.8L173.9,28.2L174.4,25.0L174.4,21.8L173.9,16.5L173.0,15.0L171.9,14.0L168.5,12.9L163.2,13.0ZM226.0,13.0L223.5,13.5L222.7,14.0L222.4,14.5L222.5,30.5L224.0,31.6L227.5,31.9L232.5,31.9L235.0,31.0L236.0,30.1L237.0,28.7L237.7,25.5L237.8,20.8L237.0,16.2L235.3,14.0L233.0,13.1L230.2,12.8L226.0,13.0Z";
function buildPrintHeadHtml(tabName){
  const parts=[];
  parts.push(`<svg viewBox="0 0 248 45" width="77" height="14" fill="#04273F" fill-rule="evenodd" aria-hidden="true" style="vertical-align:-2px;margin-right:8px"><path d="${MITCORP_SVG_PATH}"/></svg><b>SPI·SPC 分析台 · ${esc(tabName)}</b>`);
  if(S.source)parts.push(`回合：${esc(S.source)}`);
  const metLabel=(METRICS[S.metric]||{}).label||S.metric;
  if(metLabel)parts.push(`量測項目：${esc(metLabel)}`);
  parts.push(`分析範圍：${esc(scopeLabel(S))}`);
  if(S.stencil)parts.push(`鋼板 ${S.stencil} µm${S.step&&S.step.on?"（階梯）":""}`);
  parts.push(`規格來源：${esc(specSrcText())}`);
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");
  parts.push(`列印時間 ${nowStr}`);
  const ver=$("#appVer")?$("#appVer").textContent:"";
  const built=$("#appBuilt")?$("#appBuilt").textContent:"";
  if(ver||built)parts.push(`系統 ${esc(ver)} · ${esc(built)}`);
  const spans=parts.map((p,i)=>`<span style="white-space:nowrap">${p}${i<parts.length-1?"｜":""}</span>`);
  let html=spans.join("");
  const src=runSrc(curRun());
  if(src)html+=`<br><span style="white-space:nowrap">${esc(srcLine(src))}</span>`;
  return html;
}
function beforePrint(){
  origDocTitle=document.title;
  document.title=pdfFileName().replace(/\.pdf$/i,"");
  prOpenPrev=new Set(ISS_OPEN);
  (S.F||[]).forEach(x=>ISS_OPEN.add(x.id));
  ISS_OPEN.add("board");
  FOCUS_DOMAINS.forEach(d=>{ISS_OPEN.add("f:"+d.key);ISS_OPEN.add("f:b-"+d.key)});
  if(S.tab==="issues" && S.rows.length && !S.F.pending){
    ISS_PG.all=true;
    renderIssues();
  }
  $$("#issList details.iss-board-scope, #issList details.iss-ev-fold, #issList details.iss-card").forEach(d=>d.open=true);
  const ht=document.documentElement;
  prTheme=ht.getAttribute("data-theme");
  if(prTheme!=="light")ht.setAttribute("data-theme","light");
  const tabName=($(`.tab[data-tab="${S.tab}"]`)||{}).textContent
    ||($(`[data-mtab="${S.tab}"]`)||{}).textContent
    ||($(`[data-mtab="${S.tab}"][data-mtab-sub="${S.improveSub||""}"]`)||{}).textContent?.trim()
    ||(S.tab==="issues"&&S.issuesSub==="cross"?"交叉驗證":null)
    ||(S.tab==="control"&&S.controlSub==="multi"?"多變量管制圖":null)
    ||(S.tab==="control"&&S.controlSub==="acf"?"板序自相關分析":null)
    ||(S.tab==="deep"&&S.deepSub==="spatial"?"空間與偏移":null)
    ||(S.tab==="deep"&&S.deepSub==="morph"?"形貌與異常":null)
    ||({share:"分享設定",shares:"我的分享",mail:"轉寄報告",deep:"製程跡象",improve:"回合比較",ai:"AI 診斷"}[S.tab])
    ||S.tab||"";
  const ph=$("#printHead");
  if(ph)ph.innerHTML=buildPrintHeadHtml(tabName);
  if(S.tab==="sim3d"){
    const el=$("#view3d");
    if(el){
      let img=$("#print3dImg");
      if(!img){img=document.createElement("img");img.id="print3dImg";img.className="print3d";img.alt="3D 錫膏模擬畫面";img.setAttribute("aria-hidden","true");el.appendChild(img)}
      if(!img.src&&T.ok&&T.renderer&&T.renderer.domElement){try{img.src=T.renderer.domElement.toDataURL("image/png")}catch(e){}}
    }
  }
  if(S.tab==="report")renderReport();
}
function afterPrint(){
  if(origDocTitle)document.title=origDocTitle;
  if(prOpenPrev){
    ISS_OPEN.clear();prOpenPrev.forEach(i=>ISS_OPEN.add(i));
    $$("#issList details.iss-board-scope").forEach(d=>d.open=ISS_OPEN.has("board"));
    $$("#issList details.iss-ev-fold").forEach(d=>d.open=ISS_OPEN.has("f:"+d.dataset.focus));
    $$("#issList details.iss-card").forEach(d=>d.open=ISS_OPEN.has(+d.dataset.id));
    issToolsState();
    prOpenPrev=null;
  }
  if(ISS_PG.all){ISS_PG.all=false;renderIssues()}
  const ht=document.documentElement;
  if(prTheme===null)ht.removeAttribute("data-theme");
  else if(prTheme!=="light")ht.setAttribute("data-theme",prTheme);
  prTheme=null;
}



let update3DTimer=null;
function scheduleUpdatePrint3D(){clearTimeout(update3DTimer);update3DTimer=setTimeout(updatePrint3D,300)}
async function updatePrint3D(){
  const el=$("#view3d");if(!el)return;
  let img=$("#print3dImg");
  if(!img){
    img=document.createElement("img");
    img.id="print3dImg";img.className="print3d";img.alt="3D 錫膏模擬畫面";img.setAttribute("aria-hidden","true");
    el.appendChild(img);
  }
  let errEl=el.querySelector(".print3d-err");
  const res=await capture3DImage();
  if(res.ok&&res.dataUrl){
    img.src=res.dataUrl;
    try{if(img.decode)await img.decode()}catch(e){}
    if(errEl)errEl.remove();
  }else{
    if(!errEl){errEl=document.createElement("p");errEl.className="print3d-err";el.appendChild(errEl)}
    errEl.textContent=`3D 圖無法擷取（原因：${res.reason||"未知錯誤"}）`;
  }
}

async function triggerAppPrint(){
  if(!needData())return;
  busy(true,"準備列印中…");
  try{
    if(S.tab==="sim3d")await updatePrint3D();
    else if(S.tab==="report")renderReport();
  }catch(e){}
  finally{busy(false)}
  window.print();
}
/* 3D 模擬快照（目前的板 S.board）；runName 為試產回合名稱 */
async function snap3dFile(runName=curRun()?curRun().name:S.source||"回合"){
  const res=await capture3DImage();
  if(!res.ok)return res;
  const board=S.board||"板號";
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return{...res,filename:`SPI-SPC_3D_${safeFn(runName)}_${safeFn(board)}_${ts}.png`};
}
async function export3dSnapshot(){
  if(!needData())return;
  busy(true,"產生 3D 快照中…");
  try{
    const res=await snap3dFile();
    if(!res.ok){toast("無法匯出 3D 快照："+(res.reason||"未知錯誤"));return}
    const fn=res.filename;
    const a=document.createElement("a");
    a.href=res.dataUrl;a.download=fn;
    document.body.appendChild(a);a.click();a.remove();
    toast(`已匯出 3D 模擬圖 ${fn}`);
  }catch(e){toast("匯出失敗："+e.message)}
  finally{busy(false)}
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

const REPORT_CHAPTERS=[
  {n:1,title:"封面"},
  {n:2,title:"執行摘要"},
  {n:3,title:"問題清單"},
  {n:4,title:"管制圖"},
  {n:5,title:"製程能力"},
  {n:6,title:"不良柏拉圖"},
  {n:7,title:"交叉驗證與失效模式"},
  {n:8,title:"DFM建議"},
  {n:9,title:"資料範圍揭露"},
  {n:10,title:"方法附錄"}
];
function getReportChapters(){
  const chs={};
  for(let i=1;i<=10;i++){
    const el=$("#chkRep"+i);
    chs[i]=el?el.checked:true;
  }
  return chs;
}
function onReportChapterChange(){
  syncReportVisibility();
  renderMailChapterSummary();
  if(S.tab==="mail")updateMailPdf();
}
function buildReportChapterCheckboxes(){
  const host=$("#repChapterChkRow");
  if(!host)return;
  host.innerHTML=REPORT_CHAPTERS.map(ch=>`<label for="chkRep${ch.n}"><input type="checkbox" id="chkRep${ch.n}" checked aria-label="${ch.n}. ${esc(ch.title)}"> ${ch.n}. ${esc(ch.title)}</label>`).join("");
  for(let i=1;i<=10;i++){
    const chk=$("#chkRep"+i);
    if(chk)chk.onchange=onReportChapterChange;
  }
  renderMailChapterSummary();
}
function renderMailChapterSummary(){
  const el=$("#mailChapterSummary");
  if(!el)return;
  const names=REPORT_CHAPTERS.filter(ch=>{
    const c=$("#chkRep"+ch.n);
    return c?c.checked:false;
  }).map(ch=>`${ch.n}. ${ch.title}`);
  el.textContent=names.length
    ?`與分析報告相同，目前勾選：${names.join("、")}`
    :"與分析報告相同，目前未勾選任何章節。";
}
function syncReportVisibility(){
  for(let i=1;i<=10;i++){
    const chk=$("#chkRep"+i),sec=$("#repSec"+i);
    if(chk&&sec)sec.hidden=!chk.checked;
  }
}

function renderReport(){
  const p=$("#p-report");if(!p)return;
  const prev=$("#reportPreview");if(!prev)return;
  if(!hasData()){
    prev.innerHTML='<div style="text-align:center;padding:40px 20px;color:var(--muted)"><h3 style="margin-bottom:8px">尚未載入分析資料</h3><p>請從「記錄庫」匯入 SPI 量測檔，或開啟量測紀錄。</p>'+(S.rows&&S.rows.length?"":'<div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="primary" data-goto-import>前往匯入</button><button type="button" data-load-sample>載入範例資料</button></div>')+'</div>';
    return;
  }
  const A=S.A,res=currentAnalysisResult(),F=scopedFindings(),ov=res.verdict||overallVerdict(S,F);
  const src=runSrc(curRun());
  const lot=(src&&src.lot)||S.source||"—",part=(src&&src.part)||"—",side=(src&&src.side)||"—";
  const sha=(curRun()&&curRun().info&&curRun().info.sha256)||(src&&src.sha256)||"—";
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");
  const pL=res.problemLevels;
  const zCnt=S.step&&S.step.on?zoneCounts():null;
  const stepCovered=zCnt?Object.values(zCnt.c).reduce((a,b)=>a+b,0):0;
  const stepHtml=S.step&&S.step.on?`（階梯 ${S.step.zones.length} 區，涵蓋 ${stepCovered} 焊墊${stepCovered===0?' · <span style="color:var(--ng)">⚠️ 階梯區域未涵蓋任何焊墊</span>':""}）`:"";
  const _repAiCfg=loadAiCfg();
  const aiRepModel=S.aiModel||effectiveModelOf(_repAiCfg.providers[_repAiCfg.activeProvider],_repAiCfg.activeProvider);

  const s1=`<div class="rep-sec" id="repSec1">
    <div style="border-bottom:2px solid var(--ink);padding-bottom:12px;margin-bottom:20px">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px">
        <svg class="mitcorp-logo" viewBox="0 0 248 45" width="121" height="22" fill="currentColor" fill-rule="evenodd" role="img" aria-label="Mitcorp" style="height:22px"><path d="${MITCORP_SVG_PATH}"/></svg>
        <span style="width:1px;height:20px;background:var(--line)"></span>
        <h1 style="font-size:var(--fs-title);margin:0">SPI·SPC 錫膏印刷統計製程管制分析報告</h1>
      </div>
      <div style="font-size:var(--fs-caption);color:var(--muted);display:flex;flex-wrap:wrap;gap:6px 16px">
        <span>產生時間：${nowStr} (UTC+8)</span><span>系統版本：${esc(APP.ver)} · ${esc(APP.built)}</span>
      </div>
    </div>
    <div class="tbl" style="margin-bottom:20px"><table><tbody>
      <tr><th>試產回合</th><td><b>${esc(S.source)}</b></td><th>批號</th><td><b>${esc(lot)}</b></td></tr>
      <tr><th>產品料號</th><td>${esc(part)}</td><th>面別</th><td>${esc(side)}</td></tr>
      <tr><th>鋼板厚度</th><td>${S.stencil} µm${stepHtml}</td><th>資料指紋 SHA-256</th><td class="mono" style="font-size:var(--fs-caption)">${esc(sha)}</td></tr>
      <tr><th>分析樣本</th><td>${A.boards.length} 片板 · ${A.pads.length} 焊墊 · 範圍內 ${S.rows.filter(inScopeS).length.toLocaleString()} 筆（全板 ${S.rows.length.toLocaleString()} 筆 · ${esc(scopeLabel(S))}）</td><th>判定規格來源</th><td>${esc(specSrcText())}</td></tr>
    </tbody></table></div></div>`;

  const worstGrp=repCapRows(A).rows[0];
  const act5=F.slice(0,5);
  const s2=`<div class="rep-sec" id="repSec2">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">一、執行摘要</h2>
    <div style="padding:12px 16px;border-radius:8px;margin-bottom:16px;background:${ov.level==='ng'?'var(--ng-soft,#fee)':ov.level==='warn'?'var(--warn-soft,#fff8e6)':'var(--ok-soft,#eef9f2)'};border:1px solid ${ov.level==='ng'?'var(--ng)':ov.level==='warn'?'var(--warn)':'var(--ok)'}">
      <div style="font-size:var(--fs-heading);font-weight:700;margin-bottom:4px">整體判定：${ov.label}</div>
      <ul style="margin:0;padding-left:20px;font-size:var(--fs-ui)">${(ov.reasons||["製程穩定且能力足夠"]).map(r=>`<li>${esc(r)}</li>`).join("")}</ul>
    </div>
    <div class="kpis" style="margin-bottom:16px">
      ${kpi("焦點問題",res.problemCount+" 個",`嚴重 ${pL.ng}、警示 ${pL.warn}、資訊 ${pL.info}`,pL.ng?"ng":pL.warn?"warn":"ok")}
      ${kpi("統計證據",res.evidenceCount+" 項",`其中嚴重 ${res.evidenceLevels.ng} 項`,"na")}
      ${kpi("不良 PPM",res.defectPpm==null?"—":fmtPpm(res.defectPpm),`不良焊墊 ${res.defectPads} 處`,res.defectPads?"warn":"ok")}
      ${kpi(capSummaryMetric(A),capSummaryValue(A,worstGrp),worstGrp?worstGrp.g:"—",worstGrp&&capCls(isFinite(A.cap.cpk)?worstGrp.cpk:worstGrp.ppk))}
    </div>
    <h3 style="font-size:var(--fs-ui);margin:12px 0 6px">五大判定項目 X̄ 管制狀態表</h3>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>量測項目</th><th class="num">平均值 μ</th><th class="num">LCL</th><th class="num">UCL</th><th class="num">規格窗</th><th>狀態判定</th></tr></thead>
      <tbody>${(()=>{const scRows=S.rows.filter(inScopeS),spGrp=scopeSpecGroup(S);return ["volume","hpct","area","offx","offy"].map(m=>{
        const vals=scRows.filter(r=>r[m]!=null).map(r=>r[m]);
        const mu=vals.length?mean(vals):NaN,sp=specOfGroup(S,spGrp,m)||{},nel=(A.nelX||A.nel);
        const isFlag=nel&&nel.flag&&nel.flag.size>0&&S.metric===m;
        const curLcl=A.xs&&!A.xs.rejected&&A.xs.pts&&A.xs.pts[0]?A.xs.pts[0].lcl:NaN,curUcl=A.xs&&!A.xs.rejected&&A.xs.pts&&A.xs.pts[0]?A.xs.pts[0].ucl:NaN;
        const assessable=S.metric===m&&A.stable!==null,status=assessable?(isFlag?"判異":"正常"):"無法判定";
        return `<tr><td>${METRICS[m].label} <span class="note">${METRICS[m].unit}</span></td><td class="num mono">${f(mu,1)}</td><td class="num mono">${isFinite(curLcl)&&S.metric===m?f(curLcl,1):"—"}</td><td class="num mono">${isFinite(curUcl)&&S.metric===m?f(curUcl,1):"—"}</td><td class="num mono">${sp.lsl??"—"} ~ ${sp.usl??"—"}</td><td><span class="pill ${status==="判異"?"ng":status==="正常"?"ok":"na"}">${status}</span></td></tr>`
      }).join("")})()}</tbody>
    </table></div>
    <h3 style="font-size:var(--fs-ui);margin:12px 0 6px">優先處理問題摘要（前 5 項）</h3>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>#</th><th>嚴重度</th><th>問題標題</th><th>核心事實</th><th>推論原因與建議動作</th></tr></thead>
      <tbody>${act5.length?act5.map(x=>`<tr><td class="mono">#${x.id}</td><td><span class="pill ${x.lv}">${LVL[x.lv]}</span></td><td><b>${esc(x.title)}</b><div class="note">${esc(x.cat)}</div></td><td style="font-size:var(--fs-caption)">${esc(x.facts[0]||"—")}</td><td style="font-size:var(--fs-caption)"><b>推論：</b>${esc(x.cause)}<br><b>動作：</b>${esc(x.action)}</td></tr>`).join(""):'<tr><td colspan="5" class="note">未偵測到需優先處置之問題</td></tr>'}</tbody>
    </table></div>${S.ai?`<h3 style="font-size:var(--fs-ui);margin:12px 0 6px">AI 品質工程診斷摘要（${esc(aiRepModel)}）</h3><div class="ai-out" style="padding:10px 14px;background:var(--surface2);border-radius:8px;border:1px solid var(--line);margin-bottom:16px">${mdLite(S.ai)}</div>`:""}</div>`;

  const focusedRep=buildFocusedProblems(F),hasMsaRep=F.some(x=>x&&x.sig&&x.sig.t==="msa");
  const focusedRepHtml=focusedRep.length?`<h3 style="font-size:var(--fs-ui);margin:8px 0 6px">焦點問題摘要（共 ${focusedRep.length} 項）</h3>${hasMsaRep?'<p class="note" style="margin:0 0 6px;color:var(--warn)">量測系統變異偏大，以下判讀可信度降低</p>':""}<div class="tbl" style="margin-bottom:14px"><table><thead><tr><th>嚴重度</th><th>焦點問題</th><th>影響範圍</th><th>建議動作</th><th>統計證據</th></tr></thead><tbody>${focusedRep.map(g=>{const sc=[];if(g.groups.length)sc.push("群組："+g.groups.join("、")+(g.moreGroups?` 另 ${g.moreGroups} 個`:""));if(g.boards.length)sc.push("板號："+g.boards.join("、")+(g.moreBoards?` 另 ${g.moreBoards} 個`:""));if(!sc.length&&g.metrics.length)sc.push("項目："+g.metrics.join("、"));const ev=g.ids.slice(0,10).map(i=>"#"+i).join("、")+(g.ids.length>10?` 另 ${g.ids.length-10} 項`:"");return`<tr><td><span class="pill ${g.lv}">${LVL[g.lv]}</span></td><td><b>${esc(g.title)}</b><div class="note">${esc(g.name)}</div></td><td style="font-size:var(--fs-caption)">${esc(sc.join("；")||"全板")}</td><td style="font-size:var(--fs-caption)">${esc(g.actions.join("；")||"—")}</td><td class="mono" style="font-size:var(--fs-caption)">${esc(ev)}</td></tr>`}).join("")}</tbody></table></div>`:"";
  const s3=`<div class="rep-sec" id="repSec3">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">二、問題偵測清單（共 ${F.length} 項）</h2>
    ${focusedRepHtml}<div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>#</th><th>等級</th><th>面向</th><th>規則 ID 與名稱</th><th>量測項目</th><th>板號／群組</th><th>焊墊</th><th>觀測值與界限</th><th>統計量 (z, p)</th><th>事實與推論</th><th>佐證／已解釋</th></tr></thead>
      <tbody>${F.length?F.map(x=>`<tr>
        <td class="mono">#${x.id}</td><td><span class="pill ${x.lv}">${LVL[x.lv]}</span></td><td>${esc(x.cat)}</td>
        <td style="font-size:var(--fs-caption)"><b>${esc(x.rule_id||"—")}</b><br>${esc(x.rule_name||"—")}</td><td>${esc(x.metric)}</td>
        <td style="font-size:var(--fs-caption)">${esc(x.boards)}<br>${esc(x.group)}</td><td class="mono" style="font-size:var(--fs-caption)">${esc(x.pads)}</td>
        <td style="font-size:var(--fs-caption)">觀測：${esc(x.observed)}<br>界限：${esc(x.limit)}</td><td class="mono" style="font-size:var(--fs-caption)">z: ${esc(x.z)}<br>p: ${esc(x.p)}</td>
        <td style="font-size:var(--fs-caption)"><b>事實：</b>${esc(x.facts.join("；"))}<br><b>推論：</b>${esc(x.cause)}<br><b>建議：</b>${esc(x.action)}</td>
        <td style="font-size:var(--fs-caption)">佐證：${x.corrob&&x.corrob.length?x.corrob.map(i=>"#"+i).join("、"):"無"}${x.explained_pads&&x.explained_pads.length?`<br>已解釋：${esc(x.explained_pads.join("；"))}`:""}</td>
      </tr>`).join(""):'<tr><td colspan="11" class="note">無偵測到問題</td></tr>'}</tbody>
    </table></div></div>`;

  let ctrlImgUrl="";
  try{ctrlImgUrl=repCtrlUrl(A)}catch(e){}

  const s4=`<div class="rep-sec" id="repSec4">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">三、統計製程管制圖</h2>
    <p class="note">管制圖類型：X̄ 圖（板平均，界限 ±3σ̂板平均；${xbarSigTxt(A,2)}） · 量測項目：${METRICS[A.m].short} · CL = ${f(A.xs.cl,2)} ${METRICS[A.m].unit}</p>
    ${ctrlImgUrl?`<div style="text-align:center;margin-bottom:16px"><img src="${ctrlImgUrl}" style="width:100%;max-width:760px;height:auto;border:1px solid var(--line);border-radius:6px" alt="管制圖"></div>`:""}
    <h3 style="font-size:var(--fs-ui);margin:12px 0 6px">Nelson 判異規則檢核表</h3>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>規則編號</th><th>規則名稱與條件</th><th class="num">觸發點數</th><th>觸發板號清單</th></tr></thead>
      <tbody>${(A.nelX||A.nel).rules.map(r=>`<tr><td class="mono">Rule ${r.id}</td><td>${esc(r.name)}</td><td class="num mono">${r.idx?r.idx.length:0}</td><td class="mono" style="font-size:var(--fs-caption)">${r.idx&&r.idx.length?r.idx.map(i=>A.boards[i]||i).join("、"):"無"}</td></tr>`).join("")}</tbody>
    </table></div></div>`;

  let histImgUrl="";const capT=repCapRows(A);
  try{histImgUrl=repHistUrl(A)}catch(e){}

  const s5=`<div class="rep-sec" id="repSec5">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">四、製程能力分析</h2>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>元件群組</th><th class="num">樣本數 n</th><th class="num">板數</th><th class="num">平均 μ</th><th class="num">組內 σ_w</th><th class="num">整體 σ_o</th><th class="num">Cp</th><th class="num">Cpk</th><th class="num">Pp</th><th class="num">Ppk</th><th class="num">超規 PPM</th></tr></thead>
      <tbody>${capT.rows.map(g=>`<tr><td><b>${esc(g.g)}</b></td><td class="num mono">${g.n}</td><td class="num mono">${g.nb??"—"}</td><td class="num mono">${f(g.mu,1)}</td><td class="num mono">${f(g.sw,2)}</td><td class="num mono">${f(g.sl,2)}</td><td class="num mono">${isFinite(g.cp)?f(g.cp,2):"—"}</td><td class="num mono"><b>${isFinite(g.cpk)?f(g.cpk,2):"—"}</b></td><td class="num mono">${isFinite(g.pp)?f(g.pp,2):"—"}</td><td class="num mono">${isFinite(g.ppk)?f(g.ppk,2):"—"}</td><td class="num mono">${fmtPpm(g.ppmObs)}</td></tr>`).join("")||'<tr><td colspan="11" class="note">無規格或資料不足，無法計算</td></tr>'}</tbody>
    </table></div>${capT.total>capT.rows.length?`<p class="note">依 ${capT.metric.toUpperCase()} 由低到高列出前 ${capT.rows.length} 個群組（共 ${capT.total} 個）</p>`:""}
    ${histImgUrl?`<div style="text-align:center;margin-bottom:16px"><h4 style="font-size:var(--fs-ui);margin:0 0 6px">實測直方圖分佈</h4><img src="${histImgUrl}" style="width:100%;max-width:760px;height:auto;border:1px solid var(--line);border-radius:6px" alt="直方圖"></div>`:""}
    <p class="note">常態性檢定：Anderson-Darling A² = ${f(A.ad.A,3)}，p ${A.ad.p<.001?"< 0.001":"= "+f(A.ad.p,3)}（${adVerdict(A.ad)}）${A.sw&&A.sw.valid?`；Shapiro-Wilk W = ${f(A.sw.w,4)}，p ${A.sw.p<.001?"< 0.001":"= "+f(A.sw.p,3)}`:""}。</p>
    ${(()=>{const curSp=A.sp,rows=S.rows.filter(r=>inScopeS(r)),sided=computeSidedPpmBlock(rows,curSp,A.m,{boards:A.boards}),fmt=formatSidedPpmBlock(sided,fmtPpm);return`<div class="tbl" style="margin-top:12px"><table><tbody>
      <tr><th>低於下限 PPM</th><td class="num mono">${fmt.belowLslPpm}</td><th>高於上限 PPM</th><td class="num mono">${fmt.aboveUslPpm}</td></tr>
      <tr><th>合併事件 DPMO</th><td class="num mono">${fmt.eventDpmo}</td><th>合併板 DPMO</th><td class="num mono">${fmt.boardDpmo}</td></tr>
      ${fmt.note?`<tr><th>說明</th><td colspan="3">${esc(fmt.note)}</td></tr>`:""}
    </tbody></table></div>`})()}</div>`;

  const P=Object.entries(S.A.pareto||{}).sort((a,b)=>b[1]-a[1]);
  let paretoImgUrl="";
  if(P.length>0){
    try{
      const tot=P.reduce((s,p)=>s+p[1],0);let cum=0;
      paretoImgUrl=renderOffscreenChart("bar",{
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
    }catch(e){}
  }

  const s6=`<div class="rep-sec" id="repSec6">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">五、不良類型柏拉圖</h2>
    ${P.length>0&&paretoImgUrl?`<div style="text-align:center;margin-bottom:12px"><img src="${paretoImgUrl}" style="width:100%;max-width:760px;height:auto;border:1px solid var(--line);border-radius:6px" alt="不良柏拉圖"></div>`:`<p class="note" style="padding:16px;background:var(--surface2);border-radius:6px">沒有判定不良的焊墊</p>`}
    <p class="note" style="margin-top:4px">一個焊墊可有多種不良，處數 ≥ 不良焊墊數。</p>
</div>`;

  const Me=F.meta,modes=(Me&&Me.modes)||[];
  const s7=`<div class="rep-sec" id="repSec7">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">六、交叉驗證與失效模式比對</h2>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>候選失效模式</th><th>綜合判定</th><th>支持面向</th><th>支持與矛盾證據摘要</th></tr></thead>
      <tbody>${modes.length?modes.map(m=>`<tr><td><b>${esc(m.name)}</b></td><td><span class="pill ${m.verdict==='可能'?'ng':m.verdict==='未見跡象'?'ok':'warn'}">${esc(m.verdict)}</span></td><td>${esc(m.dims?m.dims.join("、"):"—")}</td><td style="font-size:var(--fs-caption)">${m.sup?m.sup.map(e=>`✓ ${esc(e.d)}：${esc(e.txt)}`).join("<br>"):""}${m.con&&m.con.length?`<br><span style="color:var(--warn)">✗ ${m.con.map(e=>`${esc(e.d)}：${esc(e.txt)}`).join("<br>")}</span>`:""}</td></tr>`).join(""):'<tr><td colspan="4" class="note">無失效模式資料</td></tr>'}</tbody>
    </table></div>
    <p class="note">失效模式交叉比對規則庫：整合 R001–R030 製程知識庫規則；維持 ≥2 個獨立面向佐證始判定為可能失效模式。</p></div>`;

  const dfmData=scopedDfmTable(S);
  const s8=`<div class="rep-sec" id="repSec8">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">七、DFM 開孔建議</h2>
    <div class="tbl" style="margin-bottom:16px"><table>
      <thead><tr><th>元件群組</th><th class="num">焊墊尺寸 mm</th><th class="num">開孔尺寸 mm</th><th class="num">鋼板 µm</th><th class="num">面積比 AR</th><th class="num">寬厚比</th><th>IPC-7525 判定</th><th class="num">AR≥0.66 最大厚度</th></tr></thead>
      <tbody>${dfmData.map(d=>`<tr><td><b>${esc(d.group)}</b></td><td class="num mono">${esc(d.padDim)}</td><td class="num mono">${esc(d.apDim)}</td><td class="num mono">${d.thk}</td><td class="num mono">${f(d.ar,2)}</td><td class="num mono">${f(d.asp,2)}</td><td><span class="pill ${d.geomAssumed?'na':d.st}">${d.geomAssumed?'待確認':d.st==='ok'?'正常':d.st==='warn'?'注意':'風險'}</span></td><td class="num mono">${f(d.tmax,0)} µm</td></tr>`).join("")}</tbody>
    </table></div></div>`;

  const hasXY=hasValidSpatialXY(S.rows,hasSpatialXY),spEx=reportSpatialExclusionLines(hasXY);
  const s9=`<div class="rep-sec" id="repSec9">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">八、資料範圍揭露與未納入證據</h2>
    <div class="tbl" style="margin-bottom:16px"><table><tbody>
      <tr><th>匯入總筆數</th><td class="num mono">${S.rows.length.toLocaleString()} 筆</td><th>納入分析筆數</th><td class="num mono">${S.rows.filter(inScopeS).length.toLocaleString()} 筆（${esc(scopeLabel(S))}）</td></tr>
      <tr><th>無效/排除筆數</th><td class="num mono">0 筆</td><th>資料排除原因</th><td>無格式錯誤或遺漏關鍵欄位之資料</td></tr>
      <tr><th>板號推定狀態</th><td colspan="3">${(S.boardInferred||S.rows.some(r=>r.boardInferred))?`板號為推定（每 ${S.boardInferred||Math.round(S.rows.length/(A.boards.length||1))} 筆）`:"板號完整，無推定缺失"}</td></tr>
      <tr><th>刮刀方向狀態</th><td colspan="3">${S.sqDir?`刮刀方向設定為 ${S.sqDir} 向`:"依板序奇偶推定"}</td></tr>
      <tr><th>焊墊座標狀態</th><td colspan="3">${PLACE?`已套用元件中心座標檔：${esc(PLACE.part)} ${esc(PLACE.rev)}；無焊墊座標`:"未套用獨立座標檔（採用資料內建座標或相對位置）"}</td></tr>
      ${spEx.length?`<tr><th>空間證據</th><td colspan="3">${spEx.map(l=>esc(l)).join("<br>")}</td></tr>`:""}
      ${S.scatterDisclosure?`<tr><th>散佈抽樣揭露</th><td colspan="3">${esc(S.scatterDisclosure.reportText)}</td></tr>`:""}
    </tbody></table></div></div>`;

  const s10=`<div class="rep-sec" id="repSec10">
    <h2 style="font-size:var(--fs-heading);border-bottom:1px solid var(--line);padding-bottom:6px;margin:20px 0 12px">九、方法附錄與統計檢驗說明</h2>
    <div style="font-size:var(--fs-ui);line-height:1.7">
      <p><b>1. 管制圖與製程能力指標：</b>X̄-S 圖以每片板為子群組；Cpk 以組內標準差 σ_w 計算短期能力，Ppk 以整體標準差 σ_o 計算長期能力。Nelson 判異規則涵蓋點超出 3σ（Rule 1）、連續 9 點在中心線同側（Rule 2）等 8 項標準檢驗。</p>
      <p><b>2. 雙重標準差與多重檢定校準 (D-12, D-32, D-64)：</b>單板突發異常採 Bonferroni 校準與參數式自助法校準，消除虛假發現率；刮刀方向與擦拭週期採用去趨勢迴歸檢定。</p>
      <p><b>3. 兩類 PPM 定義：</b>預估 PPM 假設常態分佈，由規範邊界距中心線之 Z 值積分計算；超規 PPM 為實際檢測超規焊墊數除以總焊墊數之實測計數比率。</p>
      <p><b>4. 缺字檢核紀錄：</b>全文字元皆符合 Noto Sans TC 嵌入字型，無缺字。</p>
    </div></div>`;

  const p1=`<div class="rep-page rep-page-left" id="repPageLeft">${s1}${s2}${s3}${s4}${s5}</div>`;
  const p2=`<div class="rep-page rep-page-right" id="repPageRight">${s6}${s7}${s8}${s9}${s10}</div>`;
  prev.innerHTML=`<div class="rep-book-spread" id="repBookSpread">${p1}${p2}</div>`;
  syncReportVisibility();
}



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
  const ctx=opts.ctx||{src:runSrc(curRun()),place:PLACE,sha:curRun()&&curRun().info&&curRun().info.sha256};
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

  const chs=opts.chapters||getReportChapters();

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
      const wSel=+$("#selRollWin")?.value||5;
      const roll=getExtStats("rollcpk",()=>{
        const byB=new Map();
        for(const r of A.rows){let l=byB.get(r.board);if(!l){l=[];byB.set(r.board,l)}l.push(r[A.m])}
        return calcRollingCpk(A.boards.map(b=>({lab:b,vals:byB.get(b)||[]})),A.sp,wSel);
      },String(wSel));
      if(roll&&!roll.insufficient){
        const cfg=buildRollingCpkChartCfg(roll,printPal);
        const url=renderOffscreenChart(cfg.type,cfg.data,cfg.options);
        checkBreak(66);
        printText(`滑動視窗 Cpk 趨勢圖（視窗 ${roll.windowSize} 板${roll.slope!=null?`，斜率 ${f(roll.slope,3)}/板`:""}）`,14,curY,{size:8});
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


function isAppleDevice(){
  if(typeof navigator==="undefined")return false;
  const ua=navigator.userAgent||"";
  const pt=navigator.platform||"";
  return /iPad|iPhone|iPod/.test(ua)||(pt==="MacIntel"&&navigator.maxTouchPoints>1);
}

const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function validateEmailList(str){
  if(!str||!str.trim())return true;
  const parts=str.split(/[,;]+/).map(s=>s.trim()).filter(Boolean);
  return parts.every(p=>EMAIL_RE.test(p));
}

function buildMailSummary(s){
  /* 目前畫面的狀態（S）依分析範圍取相關問題；傳入其他狀態物件時沿用其 F */
  const F=s===S?scopedFindings():(s.F||[]);
  const ov=overallVerdict(s,F);
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");
  const issues=F.slice(0,3);
  const lines=[];
  lines.push("【SPI·SPC 製程分析報告摘要】");
  lines.push(`• 試產回合：${s.source||"—"}`);
  if(s.rows&&scopeIsNarrow(s))lines.push(`• 分析範圍：${scopeLabel(s)}`);
  lines.push(`• 整體判定：${ov.label}（${ov.level==="ok"?"正常":ov.level==="warn"?"警示":"異常"}）`);
  lines.push(`• 產生時間：${nowStr} (UTC+8)`);
  if(issues.length>0){
    lines.push(`• 主要問題（前 ${issues.length} 項）：`);
    issues.forEach((x,idx)=>lines.push(`  ${idx+1}. [${x.cat}] ${x.title} (${x.lv==="ng"?"異常":"警示"})`));
  }else if(s.A&&s.A.stable===null){
    lines.push(`• 製程穩定性無法判定：${s.A.xs&&s.A.xs.reason||"X̄ 圖界限不可用"}。`);
  }else{
    lines.push("• 製程穩定且能力充足，無異常問題。");
  }
  if(s.shareUrl){
    lines.push(`• 線上分享連結：${s.shareUrl}（30 天有效，需登入）`);
  }
  lines.push("");
  lines.push("（完整 10 章節結構化圖表與數據請參閱附件 PDF 報告）");
  return lines.join("\n");
}

function buildMailtoUrl(to, cc, subject, body){
  const toClean=String(to||"").trim();
  const ccClean=String(cc||"").trim();
  const base=`mailto:${encodeURIComponent(toClean).replace(/%40/g,"@").replace(/%2C/g,",")}`;
  const params=[];
  if(ccClean)params.push(`cc=${encodeURIComponent(ccClean).replace(/%40/g,"@").replace(/%2C/g,",")}`);
  if(subject)params.push(`subject=${encodeURIComponent(subject)}`);
  const prefix=base+(params.length?"?"+params.join("&")+"&body=":"?body=");
  const limit=1800;
  const full=prefix+encodeURIComponent(body||"");
  if(full.length<=limit)return full;

  const truncMsg="\n\n（內容過長已截斷，完整內容見 PDF 或分享連結）";
  let cur=String(body||"");
  while(cur.length>0){
    const candidate=prefix+encodeURIComponent(cur+truncMsg);
    if(candidate.length<=limit)return candidate;
    const lastBreak=Math.max(cur.lastIndexOf("\n"),cur.lastIndexOf("。"),cur.lastIndexOf("."),cur.lastIndexOf(";"),cur.lastIndexOf("；"));
    if(lastBreak>0&&lastBreak<cur.length-1){
      cur=cur.slice(0,lastBreak);
    }else{
      cur=cur.slice(0,Math.max(0,cur.length-25));
    }
  }
  return prefix+encodeURIComponent(truncMsg.trim());
}

function getMailChapters(){
  return getReportChapters();
}

let mailBlob=null, mailFile=null, mailIsGenerating=false;
async function updateMailPdf(){
  if(mailIsGenerating)return;
  if(!(S.rows&&S.rows.length)){mailBlob=null;mailFile=null;for(const id of["#btnSharePdf","#btnSharePdfWithSummary"])if($(id))$(id).disabled=true;const st0=$("#mailStatusText");if(st0)st0.textContent=NO_DATA_MSG;return}
  mailIsGenerating=true;
  if($("#btnSharePdf"))$("#btnSharePdf").disabled=true;
  if($("#btnSharePdfWithSummary"))$("#btnSharePdfWithSummary").disabled=true;
  const stText=$("#mailStatusText");
  if(stText)stText.innerHTML='<span style="color:var(--ink)">正在產生 PDF…</span>';
  try{
    const res=await generateReportPdfBlob({chapters:getMailChapters()});
    mailBlob=res.blob;
    const fn=pdfFileName();
    try{mailFile=new File([mailBlob],fn,{type:"application/pdf"})}catch(e){mailFile=mailBlob}
    const mb=mailBlob.size/(1024*1024);

    const canShareFiles=(typeof navigator!=="undefined"&&navigator.canShare)?navigator.canShare({files:[mailFile]}):false;
    if(canShareFiles){
      if($("#btnSharePdf"))$("#btnSharePdf").disabled=false;
      if($("#btnSharePdfWithSummary"))$("#btnSharePdfWithSummary").disabled=false;
    }else{
      if($("#btnSharePdf"))$("#btnSharePdf").disabled=true;
      if($("#btnSharePdfWithSummary"))$("#btnSharePdfWithSummary").disabled=true;
    }

    if(stText){
      if(mb>5){
        stText.innerHTML=`<span class="warn">PDF 大小為 ${mb.toFixed(1)} MB（超過 5 MB），附件可能過大；請 <button type="button" class="linkbtn" id="btnMailEditChaptersWarn">前往分析報告</button> 減少勾選章節或匯出精簡版。</span>`;
        $("#btnMailEditChaptersWarn")?.addEventListener("click",()=>setTab("report"));
      }else{
        stText.innerHTML=`<span style="color:var(--ok)">PDF 已產生 (${mb.toFixed(2)} MB)，已就緒。</span>`;
      }
    }
  }catch(err){
    if(stText)stText.innerHTML=`<span class="bad">產生 PDF 失敗：${esc(err.message||String(err))}</span>`;
  }finally{
    mailIsGenerating=false;
  }
}

function syncMailLength(){
  const body=$("#mailBody")?$("#mailBody").value:"";
  const to=$("#mailTo")?$("#mailTo").value:"";
  const cc=$("#mailCc")?$("#mailCc").value:"";
  const sub=$("#mailSubject")?$("#mailSubject").value:"";
  if($("#mailBodyLen"))$("#mailBodyLen").textContent=`字數：${body.length} 字`;
  const url=buildMailtoUrl(to,cc,sub,body);
  if($("#mailUrlLen")){
    $("#mailUrlLen").textContent=`mailto 網址長度：${url.length} / 1800 字元`;
    $("#mailUrlLen").style.color=url.length>1800?"var(--ng)":"var(--muted)";
  }
  if($("#mailToErr")){
    const okTo=validateEmailList(to);
    $("#mailToErr").style.display=okTo?"none":"block";
  }
  if($("#mailCcErr")){
    const okCc=validateEmailList(cc);
    $("#mailCcErr").style.display=okCc?"none":"block";
  }
}

function initMailPage(){
  const src=runSrc(curRun());
  const part=(src&&src.part)||S.part||"SAMPLE";
  const lot=(src&&src.lot)||S.lot||S.source||"LOT";
  const verdict=overallVerdict(S,scopedFindings()).label;
  const subEl=$("#mailSubject"),bodyEl=$("#mailBody");
  if(subEl&&!subEl.value.trim())subEl.value=`SPI·SPC 分析報告｜${part} ${lot}｜${verdict}`;
  if(bodyEl&&!bodyEl.value.trim())bodyEl.value=buildMailSummary(S);
  renderMailChapterSummary();
  const apple=isAppleDevice();
  if($("#lblAppleNote"))$("#lblAppleNote").style.display=apple?"inline":"none";
  syncMailLength();
  updateMailPdf();
}





















const anonCheck=$("#aiAnon");


/* 開啟頁面一律從空白開始：不自動載入範例、不還原上次的回合。bootSample 只供自動測試沿用範例開局 */


const PHONE_MQ = "(max-width:600px), (pointer:coarse) and (max-height:500px)";
const TABLET_MQ = "(max-width:1279.98px), (pointer:coarse)";
function updateLayout() {
  if (typeof window === "undefined" || !window.matchMedia) return;
  const phone = window.matchMedia(PHONE_MQ).matches;
  if (phone) {
    document.documentElement.dataset.layout = "phone";
  } else {
    const tablet = window.matchMedia(TABLET_MQ).matches;
    document.documentElement.dataset.layout = tablet ? "tablet" : "desktop";
  }
}


function updateRailSummary(){
  const chip=$("#railChipSummary");if(!chip)return;
  if(!(S.runs&&S.runs.length)){chip.textContent="尚未載入資料 ▾";return}
  const runOpt=$("#selRun");
  const runText=(runOpt&&runOpt.selectedIndex>=0&&runOpt.options[runOpt.selectedIndex])?runOpt.options[runOpt.selectedIndex].text:(S.runs?.find(r=>String(r.id)===String(S.runId))?.name||"範例資料");
  const metricText=(METRICS&&METRICS[S.metric])?(METRICS[S.metric].short||METRICS[S.metric].label):"體積";
  const scP=scopePart(S),grpText=scP?scP.label:isAllGrp(S.group)?"全部元件":(S.group||"全部元件");
  const basis=groupBasisLabel(currentGroupBasis()),basisText=`分組依據：${basis}`;
  const sg=$("#selGroup");if(sg){sg.title=basisText;sg.setAttribute("aria-label",basisText)}
  const inferredText=(S.boardInferred||(S.rows&&S.rows.some(r=>r.boardInferred)))?` · 板號為推定（每 ${S.boardInferred||Math.round(S.rows.length/((S.A&&S.A.boards&&S.A.boards.length)||1))} 筆）`:"";
  chip.textContent=`${runText} · ${metricText} · ${grpText} · ${basisText}${inferredText} ▾`;
}
function setupModalSheet(sheetId,triggerId,closeId,backdropId){
  const sheet=$(sheetId),trig=$(triggerId),cls=$(closeId),bd=$(backdropId);
  if(!sheet||!trig)return null;
  function open(){
    sheet.hidden=false;
    sheet.classList.add("open");
    trig.setAttribute("aria-expanded","true");
    const focusable=[...sheet.querySelectorAll("button:not([disabled]):not([hidden]),[href]:not([hidden]),select:not([disabled]):not([hidden]),input:not([disabled]):not([hidden]),[tabindex]:not([tabindex='-1'])")];
    if(focusable.length)focusable[0].focus();
  }
  function close(){
    sheet.classList.remove("open");
    sheet.hidden=true;
    trig.setAttribute("aria-expanded","false");
    trig.focus();
  }
  trig.onclick=open;
  if(cls)cls.onclick=close;
  if(bd)bd.onclick=close;
  document.addEventListener("keydown",e=>{
    if(e.key==="Escape"&&!sheet.hidden&&sheet.classList.contains("open")){
      close();
    }
  });
  const handle=sheet.querySelector(".sheet-handle")||sheet.querySelector(".sheet-head");
  if(handle){
    let startY=0,currentY=0,isDrag=false;
    handle.addEventListener("touchstart",e=>{
      if(e.touches.length===1){startY=e.touches[0].clientY;currentY=startY;isDrag=true;}
    },{passive:true});
    handle.addEventListener("touchmove",e=>{
      if(!isDrag)return;currentY=e.touches[0].clientY;
    },{passive:true});
    handle.addEventListener("touchend",()=>{
      if(isDrag&&(currentY-startY>50)){close();}
      isDrag=false;
    },{passive:true});
  }
  sheet.addEventListener("keydown",e=>{
    if(e.key==="Escape"){e.stopPropagation();close();return}
    if(e.key==="Tab"){
      const focusable=[...sheet.querySelectorAll("button:not([disabled]):not([hidden]),[href]:not([hidden]),select:not([disabled]):not([hidden]),input:not([disabled]):not([hidden]),[tabindex]:not([tabindex='-1'])")];
      if(!focusable.length)return;
      const first=focusable[0],last=focusable[focusable.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
    }
  });
  return {open,close};
}
const moreSheetCtrl=setupModalSheet("#moreSheet","#mtabMore","#moreSheetClose","#moreBackdrop");
const railSheetCtrl=setupModalSheet("#railSheet","#btnRailChip","#railSheetClose","#railBackdrop");


function applyMobileChartFont(){
  if(typeof window!=="undefined"&&window.matchMedia&&window.matchMedia(PHONE_MQ).matches){
    if(window.Chart&&window.Chart.defaults){
      if(!window.Chart.defaults.font)window.Chart.defaults.font={};
      window.Chart.defaults.font.size=12;
    }
  }
}
// chartCaptionFontPx hoisted to baseOpts section
function applyChartFontDefaults(){
  if(window.Chart&&window.Chart.defaults){
    if(!window.Chart.defaults.font)window.Chart.defaults.font={};
    window.Chart.defaults.font.size=chartCaptionFontPx();
  }
}







function applyTheme(t, save){
  const mode=t==="dark"?"dark":"light";
  document.documentElement.setAttribute("data-theme",mode);
  const tc=mode==="dark"?"#0F1311":"#F2F4F0";
  document.querySelectorAll('meta[name="theme-color"]').forEach(m=>{m.content=tc});
  const lbl=mode==="dark"?"主題：深色（明亮模式）":"主題：明亮（深色模式）";
  if($("#btnThemeSettings"))$("#btnThemeSettings").textContent=lbl;
  if(save){try{localStorage.setItem("spi-theme",mode)}catch(e){}}
}
function toggleTheme(){
  const cur=document.documentElement.getAttribute("data-theme")==="dark"?"dark":"light";
  applyTheme(cur==="dark"?"light":"dark",true);
}


function setDuoTab(pane, tab){if(!S.duo)return;if(pane==="left"){S.duo.leftTab=tab;S.tab=tab}else if(pane==="right"){S.duo.rightTab=tab;updateDuoThumbDock()}renderTab()}
function swapDuoPanes(){if(!S.duo||!S.duo.active)return;const t=S.duo.leftTab;S.duo.leftTab=S.duo.rightTab;S.duo.rightTab=t;S.tab=S.duo.leftTab;updateDuoThumbDock();renderTab()}
function toggleDuoMode(forceState){if(!S.duo)return;const next=(typeof forceState==="boolean")?forceState:!S.duo.active;S.duo.active=next;document.body.classList.toggle("duo-mode",next);const btn=$("#duoToggleBtn");if(btn){btn.setAttribute("aria-pressed",next?"true":"false");btn.classList.toggle("active",next)}const mDuo=$("#mBtnDuo");if(mDuo){mDuo.setAttribute("aria-pressed",next?"true":"false");mDuo.classList.toggle("active",next)}const dock=$("#duoThumbDock");if(dock)dock.hidden=!next;updateDuoThumbDock();updateSettingsUi();showPanels(S.tab);renderTab()}
function updateDuoThumbDock(){const dock=$("#duoThumbDock");if(!dock)return;const rTab=S.duo?.rightTab||"sim3d",rLabels={sim3d:"3D",control:"管制圖",capability:"能力",issues:"問題","issues/cross":"交叉驗證",deep:"製程跡象","control/multi":"多變量"};const lbl=$("#duoRightTabLabel");if(lbl)lbl.textContent=rLabels[rTab]||rTab;const bList=(S.rows&&S.rows.length)?[...new Set(S.rows.map(r=>r.board))].sort((a,b)=>a-b):[];const tot=bList.length||1,curIdx=S.board!=null?Math.max(1,bList.indexOf(S.board)+1):1;const curEl=$("#duoCurBoard"),totEl=$("#duoTotBoards");if(curEl)curEl.textContent=String(curIdx);if(totEl)totEl.textContent=String(tot)}
function changeDuoBoard(delta){if(!S.rows||!S.rows.length)return;const bList=[...new Set(S.rows.map(r=>r.board))].sort((a,b)=>a-b);if(!bList.length)return;let idx=S.board!=null?bList.indexOf(S.board):0;if(idx<0)idx=0;idx=Math.max(0,Math.min(bList.length-1,idx+delta));S.board=bList[idx];updateDuoThumbDock();recompute()}
function cycleDuoRightTab(){const cycle=["sim3d","issues/cross","control","capability","deep"];const cur=S.duo?.rightTab||"sim3d";let idx=cycle.indexOf(cur);setDuoTab("right",cycle[(idx+1)%cycle.length])}
function triggerDuoHaptic(){if(typeof navigator!=="undefined"&&navigator.vibrate){try{navigator.vibrate(10)}catch(e){}}}
function setDuoPosture(posture){if(!S.duo)return;S.duo.posture=posture;const isTabletop=(posture==="tabletop");document.body.classList.toggle("duo-tabletop",isTabletop);if(S.duo.active){showPanels(S.tab)}}
function setupDuoPostureDetector(){const duoMq=window.matchMedia&&window.matchMedia("(horizontal-viewport-segments: 2)");const tableMq=window.matchMedia&&window.matchMedia("(vertical-viewport-segments: 2)");const check=()=>{const isTabletop=Boolean(tableMq&&tableMq.matches),isDuo=Boolean(duoMq&&duoMq.matches)||isTabletop;if(isDuo&&S.duo&&!S.duo.active&&!S.duo.manualOverride){toggleDuoMode(true)}else if(!isDuo&&S.duo&&S.duo.active&&!S.duo.manualOverride){toggleDuoMode(false)}if(S.duo&&S.duo.active)setDuoPosture(isTabletop?"tabletop":"book")};if(duoMq&&duoMq.addEventListener)duoMq.addEventListener("change",check);if(tableMq&&tableMq.addEventListener)tableMq.addEventListener("change",check);check()}




function suspendDuoSim3D(){if(typeof stopPlay==="function")stopPlay();if(T&&T.raf){if(typeof cancelAnimationFrame==="function")cancelAnimationFrame(T.raf);else if(typeof window!=="undefined"&&window.cancelAnimationFrame)window.cancelAnimationFrame(T.raf);T.raf=0}}
function setupDuoEventBus(){window.addEventListener("spc:duo-pad-select",e=>{const d=e.detail;if(!d)return;if(d.issue&&d.issue.id){$$(".iss-card").forEach(el=>el.classList.remove("duo-selected"));const c=$("#iss-"+d.issue.id);if(c)c.classList.add("duo-selected")}const sched=window.requestIdleCallback?requestIdleCallback:(fn=>setTimeout(fn,16));sched(()=>{if(S.duo&&S.duo.active){const rTab=S.duo.rightTab;if(rTab==="sim3d"&&typeof render3D==="function"){render3D()}else if(rTab==="cross"&&typeof selectPadForProfile==="function"){const row=S.rows.find(r=>(!d.pad||r.pad===d.pad)&&(!d.board||r.board===d.board));if(row)selectPadForProfile(row)}else if(rTab==="control"&&typeof renderControl==="function"){renderControl()}else if(rTab==="capability"&&typeof renderCap==="function"){renderCap()}}})})}




let openExportCenterModal = null;
let closeExportCenterModal = null;

async function exportRepPdf({ lite = false } = {}) {
  if (!needData()) return;
  if (typeof generateReportPdfBlob !== "function") {
    toast("PDF 報告產生器尚未就緒");
    return;
  }
  const label = lite ? "精簡版 PDF" : "PDF";
  busy(true, `產生${label}報告中…`);
  try {
    const res = await generateReportPdfBlob(lite ? { lite: true } : undefined);
    const base = typeof pdfFileName === "function" ? pdfFileName() : "SPI-SPC-Report.pdf";
    const fn = lite ? base.replace(/\.pdf$/i, "_lite.pdf") : base;
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement("a");
    a.href = url; a.download = fn;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    const mb = res.blob.size / (1024 * 1024);
    toast(!lite && mb > 5 ? `已匯出 PDF 報告 ${fn}（${mb.toFixed(1)} MB，可改匯精簡版）` : `已匯出${label}報告 ${fn}`);
  } catch (err) {
    toast(`${label} 產生失敗：` + (err.message || err));
  } finally {
    busy(false);
  }
}


function exportIssuesMd(){if(!needSpec())return;const x=issuesMdFile();save(x.filename,x.data)}
function exportIssuesCsv(){if(!needSpec())return;const x=issuesCsvFile();save(x.filename,x.data)}
async function exportIssuesXlsx(){if(!needSpec())return;const x=await issuesXlsxFile();save(x.filename,x.data)}
function exportStatsCsv(){if(!needSpec())return;const x=statsCsvFile();save(x.filename,x.data)}

async function triggerExportByType(type){
  switch(type){
    case "rep-pdf":await exportRepPdf({lite:false});break;
    case "rep-pdf-lite":await exportRepPdf({lite:true});break;
    case "ai-md":if(!S.ai)toast("尚未執行 AI 診斷，請至 AI 分析分頁產生報告");else exportAiMd();break;
    case "rep-md":exportReportMd();break;
    case "iss-xlsx":await exportIssuesXlsx();break;
    case "iss-csv":exportIssuesCsv();break;
    case "correction-json":exportCorrectionJson();break;
    case "stats-csv":exportStatsCsv();break;
    case "board-csv":exportBoardStatsCsv();break;
    case "def-csv":exportDefectPadsCsv();break;
    case "cmp-md":exportCompareMd();break;
    case "dfm-csv":exportDfmCsv();break;
    case "dfm-md":exportDfmMd();break;
    case "snap-3d":await export3dSnapshot();break;
    default:console.warn("未知匯出項目：",type);throw new Error("未知匯出項目："+type);
  }
}

async function downloadDeliverablesQueue(types, exportItem = triggerExportByType) {
  if (!types || !types.length) return;
  if (!needData()) return;
  const statusEl = $("#exportQueueStatus");
  const failures = [];
  let idx = 0;
  for (const t of types) {
    idx++;
    if (statusEl) statusEl.textContent = "佇列匯出中 (" + idx + "/" + types.length + ")…";
    try {
      await exportItem(t);
    } catch (e) {
      failures.push(t);
      console.warn("Export item error:", t, e);
    }
    if (idx < types.length) {
      await new Promise(r => setTimeout(r, 450));
    }
  }
  if (statusEl) {
    statusEl.textContent = failures.length
      ? "匯出完成 " + (types.length - failures.length) + "/" + types.length + " 項；失敗 " + failures.length + " 項（" + failures.join("、") + "）"
      : "已完成 " + types.length + " 項交付物匯出";
    setTimeout(() => { if (statusEl) statusEl.textContent = ""; }, 4000);
  }
}

let PICKER_TAB = "spi";
let PICKER_SIDE_FILTER = "";
let PICKER_QUALITY_FILTER = "all";
let PICKER_LINK_FILTER = "";
let PICKER_LIFECYCLE_FILTER = "";
let PICKER_SORT = "newest";
let PICKER_GROUP_PART = false;
let PICKER_ONLY_UNREF = false;
let PICKER_SHOW_LEGACY = true;
const PICKER_SELECTED = new Set();
let PICKER_FOR_RUN_PLACE = false;
let PICKER_AUTO_PART_FILTER = null;
let RETURN_IMPORT_AFTER_PLACE = false;
let RETURN_TAB_AFTER_UPLOAD = null;
let PLACE_DROP_WIRED = false;
let REC_ADJ_ID = null;
let REC_BATCH_PENDING_IDS = [];
let REC_BATCH_RISK_IDS = new Set();
const PAIR_CITE_OPEN = new Set();
let EDITING_REC_ID = null;
let UP_PLACE_FILE_OBJ = null, UP_PLACE_SOURCE_ID = null;
let closeRecPickerModal = null, switchPickerTab = null;

function setRecProgress(on) {
  const el = $("#recPickerProgress");
  if (el) el.hidden = !on;
}
function recToast(msg, ms = 3800) {
  const box = $("#recPickerToast"), span = $("#recPickerToastMsg");
  if (box && span && !$("#recPickerModal")?.hidden) {
    span.textContent = msg;
    box.hidden = false;
    clearTimeout(box._t);
    box._t = setTimeout(() => { box.hidden = true; }, Math.min(5000, Math.max(1500, ms)));
  }
  toast(msg, ms);
}
function openUploadRefModal(mode, opts = {}) {
  const m = $("#uploadRefModal");
  if (!m) return;
  const isLay = mode === "layout";
  m.dataset.mode = mode;
  if ($("#uploadRefTitle")) $("#uploadRefTitle").textContent = isLay ? "登錄板面圖檔（Gerber）" : "登錄受控座標檔";
  if ($("#upPlaceFields")) $("#upPlaceFields").hidden = isLay;
  if ($("#upLayFields")) $("#upLayFields").hidden = !isLay;
  const btn = $("#btnSubmitRef");
  if (btn) {
    btn.dataset.confirmPart = "";
    btn.textContent = isLay ? "存入圖檔" : "存入資料庫";
    btn.disabled = false;
    btn.onclick = () => REF_UPLOAD_SUBMIT[mode]?.();
  }
  RETURN_TAB_AFTER_UPLOAD = opts.returnToImport ? "import" : null;
  if (isLay) {
    __set_UP_LAY_QUEUE([]); __set_UP_LAY_FILE(__set_UP_LAY_PARSED(__set_UP_LAY_BYTES(null)));
    if ($("#upLayFile")) $("#upLayFile").value = "";
    if ($("#upLayFileName")) $("#upLayFileName").textContent = "選檔後自動解析圖層類型與範圍並預填下列欄位";
    if ($("#upLayInfo")) $("#upLayInfo").textContent = "";
    if ($("#upLayState")) $("#upLayState").textContent = "";
    if ($("#upLayPart")) $("#upLayPart").value = opts.part || "";
    if ($("#upLayRev")) $("#upLayRev").value = opts.rev || "";
    if ($("#upLaySide")) $("#upLaySide").value = opts.side || "";
    if ($("#upLayLayer")) $("#upLayLayer").value = opts.layer || "";
    renderLayoutQueue();
    renderLayoutList();
    openModal("uploadRefModal", "#upLayMultiDrop");
    return;
  }
  UP_PLACE_FILE_OBJ = opts.file || null;
  UP_PLACE_SOURCE_ID = opts.sourceId || null;
  RETURN_IMPORT_AFTER_PLACE = false;
  if ($("#upPlaceFile")) $("#upPlaceFile").value = "";
  if ($("#upPlaceFileName")) {
    $("#upPlaceFileName").textContent = opts.fileName || (opts.file ? opts.file.name : "尚未選取檔案，選檔後會自動辨識單位與料號提示");
  }
  const partEl = $("#upPlacePart"), revEl = $("#upPlaceRev"), sideEl = $("#upPlaceSide"), unitEl = $("#upPlaceUnit");
  if (partEl) { partEl.value = opts.part || ""; partEl.placeholder = opts.partPlaceholder || "例：301-0011001123"; }
  if (revEl) { revEl.value = opts.rev || ""; revEl.placeholder = opts.revPlaceholder || "例：V1"; }
  if (sideEl) sideEl.value = opts.side || "";
  if (unitEl) unitEl.value = opts.unit || "";
  if ($("#upPlacePartHint")) $("#upPlacePartHint").textContent = "";
  if ($("#upPlaceState")) $("#upPlaceState").textContent = opts.stateText || "";
  openModal("uploadRefModal", partEl && !partEl.value ? "#upPlacePart" : "#upPlaceDrop");
}
const openPlaceUploadDialog = (opts = {}) => openUploadRefModal("place", opts);
const openLayoutUploadDialog = (opts = {}) => openUploadRefModal("layout", opts);
function __set_openExportCenterModal(v){openExportCenterModal=v;return v}
function __set_closeExportCenterModal(v){closeExportCenterModal=v;return v}
function __set_PICKER_TAB(v){PICKER_TAB=v;return v}
function __set_PICKER_SIDE_FILTER(v){PICKER_SIDE_FILTER=v;return v}
function __set_PICKER_QUALITY_FILTER(v){PICKER_QUALITY_FILTER=v;return v}
function __set_PICKER_LINK_FILTER(v){PICKER_LINK_FILTER=v;return v}
function __set_PICKER_LIFECYCLE_FILTER(v){PICKER_LIFECYCLE_FILTER=v;return v}
function __set_PICKER_SORT(v){PICKER_SORT=v;return v}
function __set_PICKER_GROUP_PART(v){PICKER_GROUP_PART=v;return v}
function __set_PICKER_ONLY_UNREF(v){PICKER_ONLY_UNREF=v;return v}
function __set_PICKER_SHOW_LEGACY(v){PICKER_SHOW_LEGACY=v;return v}
function __set_PICKER_FOR_RUN_PLACE(v){PICKER_FOR_RUN_PLACE=v;return v}
function __set_PICKER_AUTO_PART_FILTER(v){PICKER_AUTO_PART_FILTER=v;return v}
function __set_RETURN_IMPORT_AFTER_PLACE(v){RETURN_IMPORT_AFTER_PLACE=v;return v}
function __set_RETURN_TAB_AFTER_UPLOAD(v){RETURN_TAB_AFTER_UPLOAD=v;return v}
function __set_PLACE_DROP_WIRED(v){PLACE_DROP_WIRED=v;return v}
function __set_REC_ADJ_ID(v){REC_ADJ_ID=v;return v}
function __set_REC_BATCH_PENDING_IDS(v){REC_BATCH_PENDING_IDS=v;return v}
function __set_REC_BATCH_RISK_IDS(v){REC_BATCH_RISK_IDS=v;return v}
function __set_EDITING_REC_ID(v){EDITING_REC_ID=v;return v}
function __set_UP_PLACE_FILE_OBJ(v){UP_PLACE_FILE_OBJ=v;return v}
function __set_UP_PLACE_SOURCE_ID(v){UP_PLACE_SOURCE_ID=v;return v}
function __set_closeRecPickerModal(v){closeRecPickerModal=v;return v}
function __set_switchPickerTab(v){switchPickerTab=v;return v}
export { snap3dFile, EDITING_REC_ID, EMAIL_RE, MITCORP_SVG_PATH, PAIR_CITE_OPEN, PHONE_MQ, PICKER_AUTO_PART_FILTER, PICKER_FOR_RUN_PLACE, PICKER_GROUP_PART, PICKER_LIFECYCLE_FILTER, PICKER_LINK_FILTER, PICKER_ONLY_UNREF, PICKER_QUALITY_FILTER, PICKER_SELECTED, PICKER_SHOW_LEGACY, PICKER_SIDE_FILTER, PICKER_SORT, PICKER_TAB, PLACE_DROP_WIRED, REC_ADJ_ID, REC_BATCH_PENDING_IDS, REC_BATCH_RISK_IDS, REPORT_CHAPTERS, REP_CAP_MAX, RETURN_IMPORT_AFTER_PLACE, RETURN_TAB_AFTER_UPLOAD, TABLET_MQ, UP_PLACE_FILE_OBJ, UP_PLACE_SOURCE_ID, __set_EDITING_REC_ID, __set_PICKER_AUTO_PART_FILTER, __set_PICKER_FOR_RUN_PLACE, __set_PICKER_GROUP_PART, __set_PICKER_LIFECYCLE_FILTER, __set_PICKER_LINK_FILTER, __set_PICKER_ONLY_UNREF, __set_PICKER_QUALITY_FILTER, __set_PICKER_SHOW_LEGACY, __set_PICKER_SIDE_FILTER, __set_PICKER_SORT, __set_PICKER_TAB, __set_PLACE_DROP_WIRED, __set_REC_ADJ_ID, __set_REC_BATCH_PENDING_IDS, __set_REC_BATCH_RISK_IDS, __set_RETURN_IMPORT_AFTER_PLACE, __set_RETURN_TAB_AFTER_UPLOAD, __set_UP_PLACE_FILE_OBJ, __set_UP_PLACE_SOURCE_ID, __set_closeExportCenterModal, __set_closeRecPickerModal, __set_openExportCenterModal, __set_switchPickerTab, afterPrint, anonCheck, applyChartFontDefaults, applyMobileChartFont, applyTheme, arrayBufferToBase64, beforePrint, buildMailSummary, buildMailtoUrl, buildPrintHeadHtml, buildReportChapterCheckboxes, capSummaryMetric, capSummaryValue, capture3DImage, capture3DRaw, changeDuoBoard, closeExportCenterModal, closeRecPickerModal, cycleDuoRightTab, downloadDeliverablesQueue, ensureJsPdf, ensurePdfFonts, export3dSnapshot, exportIssuesCsv, exportIssuesMd, exportIssuesXlsx, exportRepPdf, exportStatsCsv, fetchFontAsBase64, generateReportPdfBlob, getMailChapters, getReportChapters, initMailPage, isAppleDevice, jspdfP, mailBlob, mailFile, mailIsGenerating, moreSheetCtrl, onReportChapterChange, openExportCenterModal, openLayoutUploadDialog, openPlaceUploadDialog, openRecord, openUploadRefModal, origDocTitle, pmapBoardWire, pmapFit, pmapLayout, pmapPadPath, pmapPartCentre, prOpenPrev, prTheme, railSheetCtrl, recToast, renderMailChapterSummary, renderOffscreenChart, renderReport, repCapRows, repCtrlUrl, repHistUrl, safeFn, scheduleUpdatePrint3D, setDuoPosture, setDuoTab, setRecProgress, setupDuoEventBus, setupDuoPostureDetector, setupModalSheet, suspendDuoSim3D, swapDuoPanes, switchPickerTab, syncMailLength, syncReportVisibility, toggleDuoMode, toggleTheme, triggerAppPrint, triggerDuoHaptic, triggerExportByType, update3DTimer, updateDuoThumbDock, updateLayout, updateMailPdf, updatePrint3D, updateRailSummary, usePlaceRec, validateEmailList, wrapCanvasText };
