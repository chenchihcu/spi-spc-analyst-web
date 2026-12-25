/* render/view3d.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEFECTS, GERBER, HIGH_DENSITY_3D_THRESHOLD, METRICS, S, aperture, classify, clsOf, computeLocalOosDensity, densityColor, f, hasLsl, hasTwoSpec, hasUsl, inScopeS, isNumLim, mean, padThk, realXY, scopeIsNarrow, specTgtFallback, zoneOf } from "../core/core.mjs";
import { divColor } from "./pareto-cross.mjs";
import { curRun, esc } from "../ui/data-import.mjs";
import { $, $$, css } from "../next/dom.mjs";
import { ZCOL, baseOpts, chartCaptionFontPx, mk, zoneRect } from "../next/shell.mjs";
/* 3D 與截面圖的 canvas 文字用介面同一套字型 token（docs/typography.md）；讀不到 token 時退回系統字型 */
const fontBody=()=>css("--f-body")||"sans-serif",fontMono=()=>css("--f-mono")||"monospace";
/* ---------- 3D ---------- */
const T={ok:false};
/* three.js r155 起光源強度改用物理單位，乘 π 才等於原本的亮度；輸出色彩空間設為線性，色碼照原值顯示（見 tools/three-entry.mjs） */
const LIGHT_K=Math.PI;
function set3DCtrls(on){
  ["#selBoard","#btnWorst","#btnPlay","#inExag","#chkGhost","#chkBridgeWarn"].forEach(q=>{const el=$(q);if(el)el.disabled=!on});
  $$("#segColor button").forEach(b=>b.disabled=!on);
}
function show3DFallback(msg){
  const el=$("#view3d");if(!el)return;
  let fb=el.querySelector(".webgl-fallback");
  if(!fb){fb=document.createElement("p");fb.className="note webgl-fallback";fb.style.cssText="padding:16px;margin:0;position:relative;z-index:2";el.prepend(fb)}
  fb.textContent=msg;
}
function clear3DFallback(){
  const fb=$("#view3d .webgl-fallback");if(fb)fb.remove();
}
function drawCrossSectionProfile(r){
  const cvs=$("#cProfile");
  if(!cvs||!cvs.getContext)return;
  const ctx=cvs.getContext("2d");
  if(!ctx||typeof ctx.fillRect!=="function")return;
  /* 點陣依顯示尺寸 × dpr 設定，座標一律用 CSS px；分頁隱藏（寬 0）時用 460×190 後備值 */
  const dpr=(typeof window!=="undefined"&&window.devicePixelRatio)||1;
  const rect=typeof cvs.getBoundingClientRect==="function"?cvs.getBoundingClientRect():{width:0,height:0};
  const W=rect.width>50?rect.width:460,H=rect.height>50?rect.height:190;
  const bw=Math.round(W*dpr),bh=Math.round(H*dpr);
  if(cvs.width!==bw)cvs.width=bw;
  if(cvs.height!==bh)cvs.height=bh;
  if(typeof ctx.setTransform==="function")ctx.setTransform(dpr,0,0,dpr,0,0);
  try{
    ctx.clearRect(0,0,W,H);
    if(S.heightUnit==="unknown"){
      ctx.fillStyle=css("--cs-label");ctx.font="12px "+fontBody();ctx.textAlign="center";
      ctx.fillText("來源未記錄高度單位；剖面圖暫不顯示",W/2,H/2);return;
    }
    if(!r){
      ctx.fillStyle=css("--cs-label");ctx.font="12px "+fontBody();ctx.textAlign="center";
      ctx.fillText("請在 3D 視圖點選焊墊查看剖面曲線",W/2,H/2);
      return;
    }
    const axis=S.csAxis||"X";
    const ap=aperture(r,S);
    const thk=S.step.on?padThk(r,S):S.stencil;
    const hs=S.specs.height;
    const hActual=r.height!=null?r.height:specTgtFallback(hs,thk);
    const pk=r.peaking||0;
    const off=axis==="X"?(r.offx||0):(r.offy||0);
    const nomW_mm=axis==="X"?ap.L:ap.W;
    const nomW_um=nomW_mm*1000;
    const kArea=Math.sqrt(Math.max((r.area??100)/100,0.05));
    const actW_um=nomW_um*kArea;
    const slump_um=Math.max(0,((r.area||100)-100)*0.8);
    const baseW_um=actW_um+2*slump_um;

    const maxW=Math.max(nomW_um,baseW_um+Math.abs(off))*0.85;
    const maxH=Math.max(thk*1.35,isNumLim(hs?.usl)?hs.usl*1.2:0,(hActual+pk)*1.2,10);

    const toPy=y_um=>(H-30)-(y_um/maxH)*(H-55);
    const setDash=dash=>{if(typeof ctx.setLineDash==="function")ctx.setLineDash(dash)};
    /* 參考線照畫；標籤 y 相距不足一行（例：TGT 與鋼板同為 120）時合併為一個，避免文字疊成亂碼 */
    const refs=[[hs.lsl,css("--cs-limit"),[4,4],"LSL"],[hs.tgt,css("--cs-target"),[2,2],"TGT"],[hs.usl,css("--cs-limit"),[4,4],"USL"],[thk,css("--cs-stencil"),[6,4],"鋼板"]]
      .filter(x=>isNumLim(x[0])).map(([val,color,dash,label])=>({val,color,dash,label,py:toPy(val)}));
    const capPx=chartCaptionFontPx();
    const refLabels=[];
    for(const rf of [...refs].sort((a,b)=>a.py-b.py)){
      const last=refLabels[refLabels.length-1];
      if(last&&rf.py-last.py<capPx+2){
        if(f(rf.val,0)===f(last.val,0))last.labels.push(rf.label);
        else last.extra.push(`${rf.label} ${f(rf.val,0)}`);
      }else refLabels.push({py:rf.py,val:rf.val,color:rf.color,labels:[rf.label],extra:[]});
    }
    ctx.font=capPx+"px "+fontMono();ctx.textAlign="left";
    for(const lb of refLabels)lb.text=[`${lb.labels.join("／")} ${f(lb.val,0)}`,...lb.extra].join(" · ");
    /* 繪圖區左緣讓出最長標籤寬度，標籤不壓到參考線與錫膏截面 */
    const labelW=refLabels.reduce((m,lb)=>Math.max(m,typeof ctx.measureText==="function"?(ctx.measureText(lb.text).width||0):0),0);
    const plotL=Math.min(Math.max(50,Math.ceil(labelW)+14),W*0.4),plotR=W-40;
    const toPx=x_um=>plotL+((x_um+maxW)/(2*maxW))*(plotR-plotL);

    ctx.strokeStyle=css("--cs-baseline");ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(plotL,toPy(0));ctx.lineTo(plotR,toPy(0));ctx.stroke();

    for(const rf of refs){
      ctx.strokeStyle=rf.color;setDash(rf.dash);
      ctx.beginPath();ctx.moveTo(plotL,rf.py);ctx.lineTo(plotR,rf.py);ctx.stroke();
    }
    setDash([]);
    for(const lb of refLabels){
      ctx.fillStyle=lb.color;
      ctx.fillText(lb.text,8,lb.py+3);
    }

    const padW_um=(axis==="X"?r.w:r.d)*1000;
    const pLeft=toPx(-padW_um/2),pRight=toPx(padW_um/2);
    ctx.fillStyle=css("--cs-substrate");
    ctx.fillRect(pLeft,toPy(0),Math.max(2,pRight-pLeft),4);

    const aLeft=toPx(-nomW_um/2),aRight=toPx(nomW_um/2),aTop=toPy(thk);
    ctx.strokeStyle=css("--cs-aperture");ctx.lineWidth=1.5;setDash([4,3]);
    if(typeof ctx.strokeRect==="function")ctx.strokeRect(aLeft,aTop,aRight-aLeft,toPy(0)-aTop);
    else if(typeof ctx.rect==="function"){ctx.beginPath();ctx.rect(aLeft,aTop,aRight-aLeft,toPy(0)-aTop);ctx.stroke()}
    setDash([]);

    const eta=typeof calcShapeFactor==="function"?calcShapeFactor(r,hs,S):0.82;
    const alphaTop=Math.min(0.95,Math.max(0.25,2*eta-1));
    const topW_um=baseW_um*Math.sqrt(alphaTop);
    const cX=off;
    const bL=cX-baseW_um/2,bR=cX+baseW_um/2;
    const pts=[];
    const N=40;
    for(let i=0;i<=N;i++){
      const t=i/N;
      const x=bL+t*(bR-bL);
      const u=(x-cX)/((bR-bL)/2||1);
      let y=0;
      if(Math.abs(u)<=1.0){
        const uTop=(x-cX)/(topW_um/2||1);
        if(Math.abs(uTop)<=1.0){
          y=hActual;
          if(eta>=0.85)y+=Math.min(hActual*0.12,6)*(1-Math.pow(Math.abs(uTop),3));
          else y+=Math.min(hActual*0.22,10)*(1-Math.pow(Math.abs(uTop),2))*(0.9-eta+0.1);
          if(pk>10)y+=pk*Math.pow(Math.abs(uTop),2.5);
          const copl=r.coplanarity||0;
          if(copl>0||eta<0.65){
            const sc=Math.max(copl,(0.70-eta)*hActual*0.4);
            y-=Math.min(hActual*0.4,sc)*Math.max(0,1-Math.abs(uTop));
          }
        }else{
          const slopeT=(1.0-Math.abs(u))/(1.0-(topW_um/baseW_um)||0.01);
          y=hActual*Math.max(0,Math.min(1,slopeT));
        }
      }
      pts.push({x:toPx(x),y:toPy(Math.max(0,y))});
    }

    ctx.beginPath();
    ctx.moveTo(toPx(bL),toPy(0));
    for(const p of pts)ctx.lineTo(p.x,p.y);
    ctx.lineTo(toPx(bR),toPy(0));
    ctx.closePath();
    ctx.globalAlpha=0.25;ctx.fillStyle=css("--cs-paste");ctx.fill();ctx.globalAlpha=1;

    ctx.beginPath();
    ctx.moveTo(toPx(bL),toPy(0));
    for(const p of pts)ctx.lineTo(p.x,p.y);
    ctx.lineTo(toPx(bR),toPy(0));
    ctx.strokeStyle=css("--cs-paste");ctx.lineWidth=2.2;ctx.stroke();

    const peakY_um=hActual+(pk>10?pk:0);
    const peakPy=toPy(peakY_um);
    ctx.fillStyle=css("--cs-paste");
    ctx.beginPath();ctx.arc(toPx(cX),peakPy,3.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#e5e7eb";ctx.font="700 "+chartCaptionFontPx()+"px "+fontBody();ctx.textAlign="center";
    ctx.fillText(`峰值 ${f(peakY_um,1)} µm`,toPx(cX),Math.max(14,peakPy-6));

    if(Math.abs(off)>5){
      ctx.strokeStyle=css("--cs-limit");ctx.lineWidth=1;setDash([2,2]);
      ctx.beginPath();
      ctx.moveTo(toPx(0),toPy(0));ctx.lineTo(toPx(0),toPy(thk*0.5));
      ctx.moveTo(toPx(cX),toPy(0));ctx.lineTo(toPx(cX),toPy(thk*0.5));
      ctx.stroke();setDash([]);
      ctx.fillStyle=css("--cs-limit");ctx.font=chartCaptionFontPx()+"px "+fontMono();
      ctx.fillText(`Δ${axis}=${f(off,0)}µm`,toPx(cX/2),toPy(thk*0.25));
    }
  }catch(err){}
}
function selectPadForProfile(r){
  if(!r)return;
  S.selectedPad=r;
  const d=classify(r,S.specs,S);
  const eta=typeof calcShapeFactor==="function"?calcShapeFactor(r,S.specs.height,S):0.82;
  const morphTxt = (r.bridgemargin != null ? ` · 橋接餘裕 <b>${f(r.bridgemargin, 1)}%</b>` : "")
    + (r.peaking != null ? ` · 拉尖 <b>${f(r.peaking, 1)} µm</b>` : "")
    + (r.coplanarity != null ? ` · 共面性 <b>${f(r.coplanarity, 1)} µm</b>` : "")
    + (r.coverage != null ? ` · 覆蓋率 <b>${f(r.coverage, 1)}%</b>` : "")
    + ` · 形狀因子 η <b>${f(eta, 2)}</b>`;
  const compTxt = r.comp ? ` · 元件 <b>${esc(r.comp)}</b>` : "";
  const pkgName = r.pkg || r.placePkg || "";
  const P = typeof pos3D==="function"&&S.rows ? pos3D(S.rows) : null;
  let envTxt = "";
  if(r.comp && P && S.rows){
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,cnt=0,hasGerber=false;
    for(const q of S.rows){
      if(q.board!==r.board||(q.figure??"")!==(r.figure??"")||q.comp!==r.comp)continue;
      const qp=P.get(q);if(!qp||!(realXY(q)||qp.layout))continue;
      const qw=qp.w??q.w??0.7,qd=qp.d??q.d??0.7;
      x0=Math.min(x0,qp.x-qw/2);x1=Math.max(x1,qp.x+qw/2);
      y0=Math.min(y0,qp.y-qd/2);y1=Math.max(y1,qp.y+qd/2);
      cnt++;if(qp.layout)hasGerber=true;
    }
    if(cnt>0)envTxt=`（焊墊外框 ${f(x1-x0,2)}×${f(y1-y0,2)} mm，${hasGerber?"Gerber":"實測"}）`;
  }
  if(!envTxt && pkgName && typeof resolveComponentSpec==="function"){
    const spec=resolveComponentSpec(pkgName, r.comp||r.pad, null);
    if(spec&&spec.grounded)envTxt=`（EIA ${f(spec.bodyL,2)}×${f(spec.bodyW,2)} mm）`;
  }
  const specTxt = pkgName ? ` · 封裝 <b>${esc(pkgName)}</b>${envTxt}` : (envTxt ? ` · ${envTxt.replace(/^[（(]|[）)]$/g,"")}` : "");
  $("#hud").innerHTML=`<b>${esc(r.board)} · ${esc(r.pad)}</b>（${esc(r.group)}）${compTxt}${specTxt}<br>體積 <b>${f(r.volume,1)}%</b> · 高度 <b>${f(r.height,1)} ${METRICS.height.unit}</b> · 面積 <b>${f(r.area,1)}%</b><br>偏移 X <b>${f(r.offx,0)}</b> / Y <b>${f(r.offy,0)}</b> µm<br>鋼板 <b>${padThk(r,S)} µm</b>${zoneOf(r,S)?"（"+esc(zoneOf(r,S).name)+"）":""} · 高度 ${S.heightUnit==="unknown"?"單位未確認，厚度比不計算":`<b>${f(r.height/padThk(r,S)*100,0)}%</b> 厚度`}${morphTxt}<br>${d.length?d.map(c=>DEFECTS[c]).join("、"):"規格內"}`;
  if($("#csPadTitle"))$("#csPadTitle").innerHTML=`${esc(r.pad)} <span class="note">（${esc(r.group)}）</span>`;
  drawCrossSectionProfile(r);
  if(typeof highlightSelectedPad3D==="function")highlightSelectedPad3D(r);
}
function renderBoard2D(){
  const A=S.A;if(!A||!S.board)return;
  const rows=S.rows.filter(r=>r.board===S.board&&inScopeS(r));
  const bd=A.byBoard.find(b=>b.board===S.board),defs=A.defRows.filter(r=>r.board===S.board);
  const kV=A.msa&&isFinite(A.msa.med)&&A.msa.med>0?A.msa.med:1,vc=S.heightUnit==="unknown"?[]:rows.filter(r=>r.volume!=null&&r.area!=null&&r.height!=null),vBad=vc.filter(r=>Math.abs(r.volume-kV*r.area*(r.height/padThk(r,S)*100)/100)>10).length;
  $("#hud").innerHTML=`<b>${esc(S.board)}</b> · ${rows.length} 焊墊 · 不良 <b>${defs.length}</b>${bd?` · 平均${METRICS[A.m].short} <b>${f(bd.mean,1)}</b>`:""}${vc.length?`<br>體積 vs 面積×高度：${vBad?`<b style="color:var(--ng)">${vBad} 處不吻合（差 > 10%）</b>`:"一致"}`:""}<br><span class="note">點選錫膏查看量測值 · 錫膏位置含 X／Y 偏移</span>`;
  $("#boardDefSub").textContent=`${S.board} · ${defs.length} 處`;
  $("#boardDefTbl").innerHTML=defs.length?`<thead><tr><th>焊墊</th><th class="num">體積%</th><th class="num">高度 ${METRICS.height.unit}</th><th class="num">面積%</th><th class="num">偏移X/Y</th><th>判定</th></tr></thead><tbody>`+defs.map(r=>`<tr data-pad="${esc(r.pad)}" style="cursor:pointer"><td class="mono">${esc(r.pad)}</td><td class="num mono">${f(r.volume,1)}</td><td class="num mono">${f(r.height,1)}</td><td class="num mono">${f(r.area,1)}</td><td class="num mono">${f(r.offx,0)}/${f(r.offy,0)}</td><td>${r.codes.map(c=>`<span class="pill ${c==="OFF"||c==="LOWH"||c==="HIH"?"warn":"ng"}">${DEFECTS[c].replace(/（.*）/,"")}</span>`).join(" ")}</td></tr>`).join("")+"</tbody>":'<tbody><tr><td class="note">本板無超規焊墊</td></tr></tbody>';
  $$("#boardDefTbl tbody tr[data-pad]").forEach(tr=>{
    tr.onclick=()=>{
      const padId=tr.dataset.pad;
      const target=rows.find(x=>x.pad===padId);
      if(target)selectPadForProfile(target);
    };
  });
  const G=[...new Set(S.rows.map(r=>r.group))],m=A.m,gm=g=>{const v=S.rows.filter(r=>r.group===g&&r[m]!=null).map(r=>r[m]);return v.length?mean(v):null},bm=g=>{const v=S.rows.filter(r=>r.group===g&&r.board===S.board&&r[m]!=null).map(r=>r[m]);return v.length?mean(v):null};
  mk("cBoardCmp",{type:"bar",data:{labels:G,datasets:[{label:"全體",data:G.map(gm),backgroundColor:css("--muted")+"66"},{label:S.board,data:G.map(bm),backgroundColor:css("--accent")}]},
    options:baseOpts({plugins:{legend:{display:true,labels:{color:css("--muted"),boxWidth:10,font:{size:chartCaptionFontPx()}}}},scales:{x:{ticks:{color:css("--muted"),font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")},title:{display:true,text:METRICS[m].short+" ("+METRICS[m].unit+")",color:css("--muted"),font:{size:chartCaptionFontPx()}}}}})});
  const L={status:[[css("--ok"),"規格內"],[css("--warn"),"高度 / 偏移超規"],[css("--ng"),"少錫・多錫・連錫風險"]],height:[[divColor(-1),"高度低於目標"],[divColor(0),"接近目標"],[divColor(1),"高度高於目標"]],volume:[[divColor(-1),"體積低於目標"],[divColor(0),"接近目標"],[divColor(1),"體積高於目標"]],density:[[densityColor(0),"局部不良密度 0%"],[densityColor(0.25),"中密度 25%"],[densityColor(0.65),"高密度 ≥ 50%"]]}[S.colorMode];
  const L2=S.sim3dMode!=="heatmap"?[["#9e9e98","規格內"],[css("--warn"),"高度 / 偏移超規"],[css("--ng"),"少錫・多錫・連錫風險"]]:L;
  let legHtml = L2.map(l=>`<span><i class="sq" style="background:${l[0]}"></i>${l[1]}</span>`).join("");
  if(S.colorMode==="height"&&S.sim3dMode==="heatmap"){
    legHtml+=`<span style="display:inline-flex;align-items:center;gap:4px;margin-left:6px"><span style="display:inline-block;width:75px;height:10px;border-radius:2px;background:linear-gradient(to right, #2563eb, #06b6d4, #10b981, #f59e0b, #ef4444)"></span><span class="note" style="font-size:var(--fs-caption)">LSL ➔ USL</span></span>`;
  }
  $("#leg3d").innerHTML=legHtml+(S.ghost?`<span><i class="sq" style="background:transparent;outline:1px solid var(--muted)"></i>標稱開孔（${S.step.on?"所在區域鋼板厚度":"鋼板厚度 "+S.stencil+" µm"}）</span>`:"")
    +(A.defRows.some(r=>r.board===S.board)?`<span><i class="sq" style="background:transparent;outline:2px solid var(--ng);border-radius:50%"></i>不良元件位置</span>`:"")
    +(S.bridgeWarn?`<span><i class="sq" style="background:transparent;outline:1.5px solid var(--ng);border-radius:50%"></i>橋接風險（間距<40µm或餘裕<25%）</span>`:"")
    +(S.step.on?S.step.zones.map((z,i)=>`<span><i class="sq" style="background:${ZCOL[i%ZCOL.length]};opacity:.6"></i>${z.name} ${z.t} µm</span>`).join(""):"");

  if($("#csLegend")){
    $("#csLegend").innerHTML=`<span><b style="color:var(--cs-paste)">━━</b> 實測截面</span><span><b style="color:var(--cs-aperture)">┄┄</b> 標稱開孔</span><span><b style="color:var(--cs-substrate)">■</b> 銅箔基底</span><span><b style="color:var(--cs-limit)">┄┄</b> 規格下限／上限</span><span><b style="color:var(--cs-target)">┄┄</b> 目標高度</span><span><b style="color:var(--cs-stencil)">┄┄</b> 鋼板厚度</span><span><b style="color:var(--cs-baseline)">──</b> 基準面</span>`;
  }
  if(!S.selectedPad||S.selectedPad.board!==S.board){
    S.selectedPad=defs[0]||rows[0]||null;
  }
  if(S.selectedPad){
    if($("#csPadTitle"))$("#csPadTitle").innerHTML=`${esc(S.selectedPad.pad)} <span class="note">（${esc(S.selectedPad.group)}）</span>`;
    drawCrossSectionProfile(S.selectedPad);
  } else {
    if($("#csPadTitle"))$("#csPadTitle").textContent="無選取焊墊";
    drawCrossSectionProfile(null);
  }
}
function dispose3D(){
  if(T.raf){cancelAnimationFrame(T.raf);T.raf=0}
  if(T.root&&T.root.children){
    while(T.root.children.length){const o=T.root.children.pop();if(o.geometry&&o.geometry.dispose)o.geometry.dispose();if(Array.isArray(o.material))o.material.forEach(m=>m&&m.dispose&&m.dispose());else if(o.material&&o.material.dispose)o.material.dispose();if(typeof o.dispose==="function")o.dispose()}
  }
  T.meshes=[];
  if(T.renderer){
    try{if(T.renderer.dispose)T.renderer.dispose();if(T.renderer.domElement&&T.renderer.domElement.parentNode)T.renderer.domElement.remove()}catch(e){}
  }
  T.renderer=null;T.scene=null;T.cam=null;T.root=null;T.ok=false;
}
function init3D(){const el=$("#view3d");
  if(T.ok){if(el&&T.renderer&&!T.renderer.domElement.isConnected)el.prepend(T.renderer.domElement);return true}
  if(!window.THREE){T.ok=false;set3DCtrls(false);show3DFallback("此裝置或瀏覽器無法啟用 WebGL 3D 檢視，請改看下方「本板 vs 全體」與「全板熱圖」。");return false}
  try{
    T.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});T.renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
  }catch(err){
    T.ok=false;T.renderer=null;set3DCtrls(false);
    show3DFallback("此裝置或瀏覽器無法啟用 WebGL 3D 檢視，請改看下方「本板 vs 全體」與「全板熱圖」。");
    return false;
  }
  clear3DFallback();set3DCtrls(true);
  T.renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));el.prepend(T.renderer.domElement);
  const cvs=T.renderer.domElement;
  if(cvs&&cvs.addEventListener){
    cvs.addEventListener("webglcontextlost",e=>{
      e.preventDefault();
      if(T.raf){cancelAnimationFrame(T.raf);T.raf=0}
      T.ok=false;set3DCtrls(false);
      show3DFallback("3D 繪圖內容已釋放（WebGL context lost），請點擊下方控制項或重新切換分頁以重繪，或改看下方 2D 圖表。");
    },false);
    cvs.addEventListener("webglcontextrestored",()=>{
      clear3DFallback();T.ok=true;set3DCtrls(true);size3();build3D();
    },false);
  }
  T.scene=new THREE.Scene();T.cam=new THREE.PerspectiveCamera(38,1,0.1,500);
  T.scene.add(new THREE.HemisphereLight(0xffffff,0x334433,0.85*LIGHT_K));const dl=new THREE.DirectionalLight(0xffffff,0.75*LIGHT_K);dl.position.set(-30,60,40);T.scene.add(dl);const dl2=new THREE.DirectionalLight(0xffffff,0.40*LIGHT_K);dl2.position.set(30,45,-35);T.scene.add(dl2);
  T.root=new THREE.Group();T.scene.add(T.root);T.theta=-0.6;T.phi=0.95;T.rad=78;T.tx=0;T.tz=0;T.fitSpan=null;T.fit=null;
  if(!T._eventsBound){
    T._eventsBound=true;
    let drag=null,pts=new Map(),pinch0=0;
    const canTouch3D=e=>e.pointerType!=="touch"||document.documentElement.dataset.layout!=="phone"||el.classList.contains("touch-3d");
    el.addEventListener("pointerdown",e=>{if(!T.ok||!canTouch3D(e))return;try{el.setPointerCapture(e.pointerId)}catch(er){}pts.set(e.pointerId,{x:e.clientX,y:e.clientY});drag={x:e.clientX,y:e.clientY,moved:false};el.style.cursor="grabbing"});
    el.addEventListener("pointermove",e=>{if(!T.ok||!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pts.size===2){const[a,b]=[...pts.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch0){const F=T.fit||fit3D(60);T.rad=Math.min(F.max,Math.max(F.min,T.rad*pinch0/d))}pinch0=d;draw3();return}
      if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>3)drag.moved=true;T.theta-=dx*0.008;T.phi=Math.min(1.5,Math.max(0.15,T.phi-dy*0.008));drag.x=e.clientX;drag.y=e.clientY;draw3()});
    const up=e=>{pts.delete(e.pointerId);pinch0=0;el.style.cursor="grab";if(T.ok&&drag&&!drag.moved&&e.type==="pointerup")pick(e);drag=null;};
    el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up);
    el.addEventListener("wheel",e=>{if(!T.ok)return;e.preventDefault();const F=T.fit||fit3D(60);T.rad=Math.min(F.max,Math.max(F.min,T.rad*(1+Math.sign(e.deltaY)*0.08)));draw3();},{passive:false});
    if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>size3()).observe(el);
  }
  T.ok=true;size3();return true}
function size3(){const el=$("#view3d");if(!T.ok||!T.renderer||!el||!el.clientWidth)return;T.renderer.setSize(el.clientWidth,el.clientHeight);T.cam.aspect=el.clientWidth/el.clientHeight;T.cam.updateProjectionMatrix();draw3()}
function draw3(){if(!T.ok||!T.renderer)return;if(T.raf)return;T.raf=requestAnimationFrame(()=>{T.raf=0;if(!T.ok||!T.renderer)return;const c=T.cam;c.position.set(T.tx+T.rad*Math.sin(T.phi)*Math.sin(T.theta),T.rad*Math.cos(T.phi),T.tz+T.rad*Math.sin(T.phi)*Math.cos(T.theta));c.lookAt(T.tx,0,T.tz);T.renderer.render(T.scene,c);if(T.check){T.check=false;check3DRender()}})}
/* 3D 畫面自我檢查：渲染後同一幀讀回畫面，WebGL 靜默畫不出東西時改顯示原因，不留空白 */
const DIAG3D_TIP="請改看下方「本板 vs 全體」與「全板熱圖」；若要使用 3D，請確認瀏覽器已開啟硬體加速後重新整理。";
/* 保守判定：-1 代表量不到，視為正常，避免蓋住正常畫面；底板一定會畫，所以空板 alpha=0 仍算失敗 */
function diag3D(d){
  if(!d)return null;
  if(!d.connected)return"3D 畫布未掛載到頁面。";
  if(!(d.w>0&&d.h>0))return"3D 畫布尺寸為 0，無法繪製。";
  if(d.lost)return"WebGL 繪圖內容已遺失（context lost）。";
  if(d.nan>0)return`3D 場景有 ${d.nan} 個物件座標無效（NaN），是資料座標問題，不是顯示卡問題。`;
  if(d.calls===0)return"WebGL 未執行任何繪製。";
  if(d.alpha===0)return"WebGL 已執行但畫面空白（可能是顯示卡驅動或硬體加速未開啟）。";
  return null;
}
function check3DRender(){
  const r=T.renderer,cvs=r&&r.domElement;if(!cvs)return;
  let gl=null,lost=false,alpha=-1;
  try{gl=r.getContext();lost=!!(gl&&gl.isContextLost&&gl.isContextLost())}catch(e){}
  if(gl&&!lost&&cvs.width>0&&cvs.height>0){
    try{const n=8,px=new Uint8Array(n*n*4);gl.readPixels(Math.max(0,(cvs.width>>1)-n/2),Math.max(0,(cvs.height>>1)-n/2),n,n,gl.RGBA,gl.UNSIGNED_BYTE,px);alpha=0;for(let i=3;i<px.length;i+=4)if(px[i]>alpha)alpha=px[i]}catch(e){alpha=-1}
  }
  let nan=0;
  for(const o of (T.root&&T.root.children)||[]){const p=o.position,bs=o.geometry&&o.geometry.boundingSphere;if(!(isFinite(p.x)&&isFinite(p.y)&&isFinite(p.z))||(bs&&!isFinite(bs.radius)))nan++}
  const d={connected:!!cvs.isConnected,w:cvs.width,h:cvs.height,lost,nan,calls:r.info&&r.info.render?r.info.render.calls:-1,alpha,meshes:(T.meshes||[]).length};
  const why=diag3D(d);
  if(why){console.warn("3D 錫膏模擬未繪出畫面：",why,d);show3DFallback(why+DIAG3D_TIP)}
  else if($("#view3d .webgl-fallback[data-diag]"))clear3DFallback();
  const fb=$("#view3d .webgl-fallback");if(fb&&why)fb.dataset.diag="1";
  return why;
}
function statusCol(r){const d=classify(r,S.specs,S);if(!d.length)return css("--ok");return d.some(c=>c==="INS"||c==="BRG"||c==="EXC")?css("--ng"):css("--warn")}
function calcShapeFactor(r,hs,st){
  if(!r||(r.volume==null&&r.area==null&&r.height==null))return 0.82;
  const s=st||S;
  const thk=s.step&&s.step.on?padThk(r,s):(s.stencil||120);
  const vMeas=r&&r.volume!=null?r.volume:100;
  const aMeas=r&&r.area!=null?Math.max(r.area,5):100;
  const hMeas=r&&r.height!=null?Math.max(r.height,5):(hs&&isNumLim(hs.tgt)?hs.tgt:thk);
  let eta=(vMeas*thk)/(aMeas*hMeas);
  if(!isFinite(eta)||eta<=0)eta=0.82;
  return Math.min(0.98,Math.max(0.45,eta));
}

let solderGrainTex=null;
function getSolderGrainTexture(){
  if(solderGrainTex)return solderGrainTex;
  if(!window.THREE||typeof THREE.DataTexture!=="function")return null;
  try{
    const size=64;
    const data=new Uint8Array(size*size*4);
    let s=123456789;
    const rnd=()=>{s=(s*1664525+1013904223)>>>0;return(s>>>0)/4294967296};
    const h=new Float32Array(size*size);
    for(let i=0;i<size*size;i++){
      h[i]=rnd()*0.7+(Math.sin((i%size)*0.8)*Math.cos(Math.floor(i/size)*0.8))*0.3;
    }
    for(let y=0;y<size;y++){
      for(let x=0;x<size;x++){
        const idx=(y*size+x)*4;
        const x0=h[y*size+((x-1+size)%size)];
        const x1=h[y*size+((x+1)%size)];
        const y0=h[((y-1+size)%size)*size+x];
        const y1=h[((y+1)%size)*size+x];
        const dx=(x0-x1)*1.5;
        const dy=(y0-y1)*1.5;
        const dz=1.0;
        const len=Math.hypot(dx,dy,dz)||1;
        data[idx]=Math.round(((dx/len)*0.5+0.5)*255);
        data[idx+1]=Math.round(((dy/len)*0.5+0.5)*255);
        data[idx+2]=Math.round(((dz/len)*0.5+0.5)*255);
        data[idx+3]=255;
      }
    }
    const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    if(THREE.RepeatWrapping){
      tex.wrapS=THREE.RepeatWrapping;tex.wrapT=THREE.RepeatWrapping;
      if(typeof tex.repeat.set==="function")tex.repeat.set(4,4);
    }
    tex.needsUpdate=true;
    solderGrainTex=tex;
    return tex;
  }catch(e){return null}
}

let realPasteMat=null;
function getRealPasteMat(){
  if(realPasteMat)return realPasteMat;
  if(!window.THREE||typeof THREE.MeshStandardMaterial!=="function")return null;
  const tex=getSolderGrainTexture();
  const opts={color:new THREE.Color(0x9e9e98),metalness:0.72,roughness:0.48};
  if(tex&&typeof THREE.Vector2==="function"){
    opts.normalMap=tex;
    opts.normalScale=new THREE.Vector2(0.35,0.35);
  }
  realPasteMat=new THREE.MeshStandardMaterial(opts);
  return realPasteMat;
}
/* 真實外觀下的不良錫膏：同樣的金屬質感，換成判定色（--warn／--ng），每色一份共用材質 */
const realDefectMats=new Map();
function getRealDefectMat(col){
  if(realDefectMats.has(col))return realDefectMats.get(col);
  if(!window.THREE||typeof THREE.MeshStandardMaterial!=="function")return null;
  const tex=getSolderGrainTexture();
  const opts={color:new THREE.Color(col),metalness:0.35,roughness:0.5};
  if(tex&&typeof THREE.Vector2==="function"){opts.normalMap=tex;opts.normalScale=new THREE.Vector2(0.35,0.35)}
  const m=new THREE.MeshStandardMaterial(opts);realDefectMats.set(col,m);return m;
}

function padAperture3D(r,pos,st){
  const ap=aperture(r,st);
  if(pos&&(ap.src==="同焊墊"||ap.src.startsWith("縮減"))&&r.dimAssumed&&pos.w!=null&&pos.d!=null){
    const g=(st.aperture&&st.aperture.groups&&st.aperture.groups[r.group])||{},k=1-(g.red||0)/100;
    const sh=pos.shape||ap.shape;
    return{L:pos.w*k,W:(sh==="round"?pos.w:pos.d)*k,shape:sh,src:ap.src};
  }
  return ap;
}
let selectedHighlightMesh=null;
function highlightSelectedPad3D(padRow){
  if(!T.ok||!T.root||!window.THREE)return;
  if(selectedHighlightMesh){
    T.root.remove(selectedHighlightMesh);
    if(selectedHighlightMesh.geometry)selectedHighlightMesh.geometry.dispose();
    if(selectedHighlightMesh.material)selectedHighlightMesh.material.dispose();
    selectedHighlightMesh=null;
  }
  if(!padRow)return;
  const all=S.rows,P=pos3D(all);
  const pos=P.get(padRow);
  if(!pos)return;
  const E=ext3D(P),cx=(E.x0+E.x1)/2,cy=(E.y0+E.y1)/2;
  const x=pos.x-cx+((padRow.offx||0)/1000);
  const z=cy-pos.y-((padRow.offy||0)/1000);
  const ap=padAperture3D(padRow,pos,S);
  const k=Math.sqrt(Math.max((padRow.area??100)/100,.05));
  const w=ap.L*k,d=ap.W*k;
  const rad=Math.max(w,d)/2+0.12;
  if(typeof THREE.RingGeometry==="function"&&typeof THREE.MeshBasicMaterial==="function"){
    const ringGeo=new THREE.RingGeometry(rad*0.85,rad*1.2,24);
    const ringMat=new THREE.MeshBasicMaterial({color:0x38bdf8,side:THREE.DoubleSide,transparent:true,opacity:0.85,depthWrite:false});
    const ring=new THREE.Mesh(ringGeo,ringMat);
    ring.rotation.x=Math.PI/2;
    ring.position.set(x,0.05,z);
    T.root.add(ring);
    selectedHighlightMesh=ring;
    if(typeof draw3==="function")draw3();
  }
}

function focusPad3D(padOrRow){
  if(!T.ok||!T.cam||!T.root)return;
  const all=S.rows,P=pos3D(all);
  const r=typeof padOrRow==="string"?all.find(x=>x.pad===padOrRow&&(x.board===S.board||!S.board)):padOrRow;
  if(!r)return;
  const pos=P.get(r);
  if(!pos)return;
  const E=ext3D(P),cx=(E.x0+E.x1)/2,cy=(E.y0+E.y1)/2;
  T.tx=pos.x-cx;
  T.tz=cy-pos.y;
  highlightSelectedPad3D(r);
  if(typeof draw3==="function")draw3();
}

function createSolderPasteGeometry(w,h,d,r,ex,shape){
  const pkMicron=(r&&r.peaking!=null)?Math.max(0,r.peaking):0;
  const hPeak=(pkMicron*ex)/1000;
  const coplMicron=(r&&r.coplanarity!=null)?Math.max(0,r.coplanarity):0;
  const hScoop=(coplMicron*ex)/1000;
  const slump=Math.max(0,((r&&r.area?r.area:100)-100)*0.0008)+Math.max(0,(r&&r.bridgemargin!=null&&r.bridgemargin<30?(30-r.bridgemargin)*0.0015:0));
  const eta=calcShapeFactor(r,S.specs&&S.specs.height,S);
  if(shape==="round"){
    const rBase=(w/2)+slump;
    const alphaTop=Math.min(0.92,Math.max(0.25,2*eta-1));
    const rTop=rBase*Math.sqrt(alphaTop)*(pkMicron>20?Math.max(0.45,0.88-(pkMicron-20)/75):1.0);
    const geo=new THREE.CylinderGeometry(rTop,rBase,h,24,4);
    const pos=geo&&geo.attributes?geo.attributes.position:null;
    if(pos&&typeof pos.getY==="function"){
      const halfH=h/2;
      for(let i=0;i<pos.count;i++){
        const py=pos.getY(i);
        if(Math.abs(py-halfH)<0.001){
          const px=pos.getX(i),pz=pos.getZ(i);
          const distNorm=Math.min(1,Math.hypot(px,pz)/(rTop||0.01));
          const dome=Math.min(h*0.15,0.06)*(1-Math.pow(distNorm,2));
          let elevOffset=(eta<0.75?dome*(1.5-eta):dome*0.5);
          if(pkMicron>20)elevOffset+=hPeak*Math.pow(distNorm,2);
          if(hScoop>0||eta<0.65)elevOffset-=Math.min(h*0.35,Math.max(hScoop,h*0.2*(0.75-eta)))*(1-distNorm);
          pos.setY(i,py+elevOffset);
        }
      }
      if(typeof geo.computeVertexNormals==="function")geo.computeVertexNormals();
    }
    return geo;
  }
  if(typeof THREE.BufferGeometry!=="function"||typeof THREE.Float32BufferAttribute!=="function"){
    return new THREE.BoxGeometry(w,h,d);
  }
  const wBase=w+2*slump,dBase=d+2*slump;
  const alphaTop=Math.min(0.95,Math.max(0.25,2*eta-1));
  const topRatio=Math.sqrt(alphaTop);
  const wTop=wBase*topRatio,dTop=dBase*topRatio;
  const NX=6,NZ=6,verts=[],indices=[];
  const topStart=0;
  for(let j=0;j<=NZ;j++){
    const v=(j/NZ)*2-1;
    for(let i=0;i<=NX;i++){
      const u=(i/NX)*2-1;
      const px=u*(wTop/2),pz=v*(dTop/2);
      let elev=h/2;
      const rEdge=Math.max(Math.abs(u),Math.abs(v));
      const rDist=Math.min(1,Math.hypot(u,v)/1.414);
      if(eta>=0.85){
        elev+=Math.min(h*0.12,0.05)*(1-Math.pow(rEdge,3));
      }else{
        elev+=Math.min(h*0.22,0.08)*(1-Math.pow(rDist,2))*(0.9-eta+0.1);
      }
      if(pkMicron>15)elev+=hPeak*Math.pow(rEdge,2.5);
      if(hScoop>0||eta<0.65){
        const sc=Math.max(hScoop,(0.70-eta)*h*0.4);
        elev-=Math.min(h*0.4,sc)*Math.max(0,1-rDist);
      }
      verts.push(px,elev,pz);
    }
  }
  for(let j=0;j<NZ;j++){
    for(let i=0;i<NX;i++){
      const a=j*(NX+1)+i,b=j*(NX+1)+(i+1),c=(j+1)*(NX+1)+(i+1),d=(j+1)*(NX+1)+i;
      indices.push(a,d,c,a,c,b);
    }
  }
  const botStart=verts.length/3;
  for(let j=0;j<=NZ;j++){
    const v=(j/NZ)*2-1;
    for(let i=0;i<=NX;i++){
      const u=(i/NX)*2-1;
      verts.push(u*(wBase/2),-h/2,v*(dBase/2));
    }
  }
  for(let j=0;j<NZ;j++){
    for(let i=0;i<NX;i++){
      const a=botStart+j*(NX+1)+i,b=botStart+j*(NX+1)+(i+1),c=botStart+(j+1)*(NX+1)+(i+1),d=botStart+(j+1)*(NX+1)+i;
      indices.push(a,b,c,a,c,d);
    }
  }
  for(let i=0;i<NX;i++){
    const tA=topStart+i,tB=topStart+i+1,bA=botStart+i,bB=botStart+i+1;
    indices.push(tA,tB,bA,tB,bB,bA);
  }
  for(let i=0;i<NX;i++){
    const tA=topStart+NZ*(NX+1)+i,tB=topStart+NZ*(NX+1)+i+1,bA=botStart+NZ*(NX+1)+i,bB=botStart+NZ*(NX+1)+i+1;
    indices.push(tA,bA,tB,bA,bB,tB);
  }
  for(let j=0;j<NZ;j++){
    const tA=topStart+j*(NX+1),tB=topStart+(j+1)*(NX+1),bA=botStart+j*(NX+1),bB=botStart+(j+1)*(NX+1);
    indices.push(tA,bA,tB,bA,bB,tB);
  }
  for(let j=0;j<NZ;j++){
    const tA=topStart+j*(NX+1)+NX,tB=topStart+(j+1)*(NX+1)+NX,bA=botStart+j*(NX+1)+NX,bB=botStart+(j+1)*(NX+1)+NX;
    indices.push(tA,tB,bA,tB,bB,bA);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  geo.setIndex(indices);
  if(typeof geo.computeVertexNormals==="function")geo.computeVertexNormals();
  return geo;
}
/* 同一元件的第 i 個焊墊（共 n 個）相對元件中心的示意偏移 [dx,dy]（mm），pitch 為建議間距 */
function spreadOffset(i,n,pitch){
  if(!(n>1))return[0,0];
  /* 置中方格：每列左右置中；最後一列不滿時整體上下平移，讓平均落在元件中心 */
  const c=Math.ceil(Math.sqrt(n)),R=Math.ceil(n/c),last=n-c*(R-1),row=Math.floor(i/c),col=i%c,cnt=row===R-1?last:c;
  const yMean=(last-c)*((R-1)/2)/n;
  return[(col-(cnt-1)/2)*pitch,(row-(R-1)/2-yMean)*pitch];
}
/* 僅在封裝欄明確標註標準 EIA 尺寸碼時作為幾何參考依據，絕不從位號猜測 */
function resolveComponentSpec(pkgRaw, compRaw, pinCount){
  const EIA_CHIP_SPECS=resolveComponentSpec._specs||(resolveComponentSpec._specs={
    "0201":{bodyL:0.60,bodyW:0.30,padL:0.35,padW:0.35,pitchX:0.55},
    "0402":{bodyL:1.00,bodyW:0.50,padL:0.55,padW:0.60,pitchX:1.00},
    "0603":{bodyL:1.60,bodyW:0.80,padL:0.85,padW:0.90,pitchX:1.60},
    "0805":{bodyL:2.00,bodyW:1.25,padL:1.05,padW:1.30,pitchX:2.00},
    "1206":{bodyL:3.20,bodyW:1.60,padL:1.15,padW:1.65,pitchX:3.00},
    "1210":{bodyL:3.20,bodyW:2.50,padL:1.15,padW:2.50,pitchX:3.00},
    "2010":{bodyL:5.00,bodyW:2.50,padL:1.30,padW:2.50,pitchX:4.50},
    "2512":{bodyL:6.35,bodyW:3.20,padL:1.40,padW:3.20,pitchX:5.80}
  });
  const p=String(pkgRaw||"").trim().toUpperCase();
  const c=String(compRaw||"").trim().toUpperCase();
  const n=pinCount||2;
  const mEia=p.match(/(?:^|[^0-9])(0201|0402|0603|0805|1206|1210|2010|2512)(?:[^0-9]|$)/);
  if(mEia&&n<=2){
    const d=EIA_CHIP_SPECS[mEia[1]];
    return{family:"eia_chip",name:p,bodyL:d.bodyL,bodyW:d.bodyW,bodyH:0.25,padL:d.padL,padW:d.padW,padShape:"rect",nPins:2,pitchX:d.pitchX,pitchY:0,grounded:true,basis:"eia"};
  }
  const isBga=/BGA/i.test(p);
  return{family:"schematic",name:p||c||"PART",bodyL:null,bodyW:null,bodyH:null,padL:0.7,padW:0.7,padShape:isBga?"round":"rect",nPins:n,pitchX:0.98,pitchY:0.98,grounded:false,basis:"none"};
}
/* 計算無實測／Gerber 座標時，元件中心示意焊墊旋轉展開位置與尺寸 */
function calcPadOffsetAndGeom(spec, pinIdx, pinCount, rot){
  const n=pinCount||spec.nPins||2;
  const i=pinIdx||0;
  let dx=0,dy=0;
  if(n===1){
    dx=0;dy=0;
  }else if(n===2){
    const p=spec.pitchX||0.98;
    dx=(i===0?-p/2:p/2);
    dy=0;
  }else{
    const pitch=Math.max(spec.padL||0.7,spec.padW||0.7)*1.4;
    if(typeof spreadOffset==="function")[dx,dy]=spreadOffset(i,n,pitch);
    else{const c=Math.ceil(Math.sqrt(n)),R=Math.ceil(n/c),last=n-c*(R-1),row=Math.floor(i/c),col=i%c,cnt=row===R-1?last:c,yMean=(last-c)*((R-1)/2)/n;[dx,dy]=[(col-(cnt-1)/2)*pitch,(row-(R-1)/2-yMean)*pitch]}
  }
  const rad=(rot||0)*Math.PI/180;
  const cos=Math.cos(rad),sin=Math.sin(rad);
  const rx=dx*cos-dy*sin;
  const ry=dx*sin+dy*cos;
  const isRot90=Math.abs(sin)>Math.abs(cos);
  const pL=spec.padL||0.7,pW=spec.padW||0.7;
  const w=isRot90?pW:pL;
  const d=isRot90?pL:pW;
  return{x:rx,y:ry,w,d,shape:spec.padShape||"rect"};
}
/* 遞迴安全釋放 Three.js 物件樹的 Geometry 與 Material */
function dispose3DNode(o){
  if(!o)return;
  if(o.children)while(o.children.length)dispose3DNode(o.children.pop());
  if(o.geometry&&typeof o.geometry.dispose==="function")o.geometry.dispose();
  if(Array.isArray(o.material))o.material.forEach(m=>m&&typeof m.dispose==="function"&&m.dispose());
  else if(o.material&&typeof o.material.dispose==="function")o.material.dispose();
  if(typeof o.dispose==="function")o.dispose();
}
/* 僅依真實幾何依據建立簡潔 3D 元件佔位外框（薄型參考高度＋輪廓邊線，不猜測假封裝高度、引腳或顏色） */
function buildComponent3DObject(THREE, spec, compMode){
  if(!THREE||!spec||!spec.grounded||!(spec.bodyL>0&&spec.bodyW>0))return null;
  try{
    const group=new THREE.Group();
    const isSemi=compMode!=="solid";
    const L=Math.max(spec.bodyL,0.2),W=Math.max(spec.bodyW,0.2),H=Math.max(spec.bodyH||0.25,0.20);
    const fillCol=spec.basis==="eia"?0x38bdf8:0x64748b;
    const edgeCol=spec.basis==="eia"?0x7dd3fc:0xcbd5e1;
    const boxGeo=new THREE.BoxGeometry(L,H,W);
    const fillMat=new THREE.MeshStandardMaterial({
      color:fillCol,roughness:0.55,metalness:0.08,transparent:true,opacity:isSemi?0.22:0.78,depthWrite:!isSemi
    });
    const boxMesh=new THREE.Mesh(boxGeo,fillMat);
    if(boxMesh.position&&typeof boxMesh.position.set==="function")boxMesh.position.set(0,H/2,0);
    else if(boxMesh.position){boxMesh.position.x=0;boxMesh.position.y=H/2;boxMesh.position.z=0}
    group.add(boxMesh);
    if(typeof THREE.EdgesGeometry==="function"&&typeof THREE.LineSegments==="function"&&typeof THREE.LineBasicMaterial==="function"){
      const edgeGeo=new THREE.EdgesGeometry(boxGeo);
      const edgeMat=new THREE.LineBasicMaterial({color:edgeCol,transparent:true,opacity:isSemi?0.85:0.95});
      const edges=new THREE.LineSegments(edgeGeo,edgeMat);
      if(edges.position&&typeof edges.position.set==="function")edges.position.set(0,H/2,0);
      else if(edges.position){edges.position.x=0;edges.position.y=H/2;edges.position.z=0}
      group.add(edges);
    }
    return group;
  }catch(e){return null}
}
/* 依真實焊墊外接矩形或明確標準 EIA 封裝產生 3D 元件佔位外框；無參考依據之零件不硬猜繪製 */
function buildComponentMeshes3D(bRows, P, cx, cy, parentObj, layoutInfo){
  const res={rendered:0,skipped:0};
  const THREE_=(typeof THREE!=="undefined"?THREE:typeof window!=="undefined"?window.THREE:null);
  if(!THREE_||!parentObj)return res;
  const compMode=S.comp3dMode||"off";
  if(compMode==="off")return res;
  try{
    const rawL=layoutInfo!==undefined?layoutInfo:(typeof curRun==="function"&&curRun()?.info?.layout)||null;
    const L=rawL&&rawL.level&&rawL.level!=="none"&&!rawL.error&&rawL.geom&&Array.isArray(rawL.geom.pads)?rawL:null;
    const hasRealBoard=Array.isArray(bRows)&&bRows.some(realXY);
    const compMap=new Map();
    for(const r of bRows){
      const pos=P.get(r);
      if(!pos)continue;
      const compName=r.comp||r.pad;
      const key=(r.figure??"")+"\0"+compName;
      let entry=compMap.get(key);
      if(!entry){
        compMap.set(key,entry={
          compName,
          pkg:r.pkg||r.placePkg||"",
          rot:Number.isFinite(+r.componentRot)?+r.componentRot:0,
          rawCompX:Number.isFinite(r.componentX)?r.componentX:NaN,
          rawCompY:Number.isFinite(r.componentY)?r.componentY:NaN,
          pads:[]
        });
      }
      entry.pads.push({r,pos});
    }
    const compRootGroup=new THREE_.Group();
    compRootGroup.name="comp3dGroup";
    for(const entry of compMap.values()){
      let spec=null,cxRaw=NaN,cyRaw=NaN,rot=0;
      const groundedPads=entry.pads.filter(({r,pos})=>realXY(r)||Boolean(pos.layout));
      if(groundedPads.length){
        let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,hasGerber=false;
        for(const {r,pos} of groundedPads){
          const pw=pos.w??r.w??0.7,pd=pos.d??r.d??0.7;
          x0=Math.min(x0,pos.x-pw/2);x1=Math.max(x1,pos.x+pw/2);
          y0=Math.min(y0,pos.y-pd/2);y1=Math.max(y1,pos.y+pd/2);
          if(pos.layout)hasGerber=true;
        }
        cxRaw=(x0+x1)/2;cyRaw=(y0+y1)/2;rot=0;
        spec={family:"envelope",name:entry.pkg||entry.compName,bodyL:Math.max(0.2,x1-x0),bodyW:Math.max(0.2,y1-y0),bodyH:0.25,grounded:true,basis:hasGerber?"gerber":"pads"};
      }else if(Number.isFinite(entry.rawCompX)&&Number.isFinite(entry.rawCompY)){
        const s=resolveComponentSpec(entry.pkg,entry.compName,entry.pads.length);
        if(s&&s.grounded){
          spec=s;
          const pt=(!hasRealBoard&&L&&L.tf)?fwdLayoutTransform(L.tf,entry.rawCompX,entry.rawCompY):[entry.rawCompX,entry.rawCompY];
          cxRaw=pt[0];cyRaw=pt[1];
          const tfRot=(!hasRealBoard&&L&&L.tf)?((L.tf.o||0)%4)*90:0;
          rot=(L&&L.tf&&L.tf.o>=4?-entry.rot:entry.rot)+tfRot;
        }
      }
      if(!spec||!spec.grounded){res.skipped++;continue}
      const meshGroup=buildComponent3DObject(THREE_,spec,compMode);
      if(!meshGroup){res.skipped++;continue}
      const posX=cxRaw-cx,posZ=cy-cyRaw;
      if(meshGroup.position&&typeof meshGroup.position.set==="function")meshGroup.position.set(posX,0.06,posZ);
      else if(meshGroup.position){meshGroup.position.x=posX;meshGroup.position.y=0.06;meshGroup.position.z=posZ}
      if(meshGroup.rotation)meshGroup.rotation.y=(rot||0)*Math.PI/180;
      compRootGroup.add(meshGroup);
      res.rendered++;
    }
    if(compRootGroup.children.length)parentObj.add(compRootGroup);
  }catch(err){}
  return res;
}
function invLayoutTransform(tf, gx, gy){
  if(!tf)return[gx,gy];
  const ux=gx-(tf.tx||0),uy=gy-(tf.ty||0),o=tf.o||0,r=o%4;
  const mx=r===0?ux:r===1?uy:r===2?-ux:-uy;
  const y=r===0?uy:r===1?-ux:r===2?-uy:ux;
  return[o>=4?-mx:mx,y];
}
function fwdLayoutTransform(tf, x, y){
  if(!tf)return[x,y];
  if(typeof GERBER!=="undefined"&&typeof GERBER.layoutTransform==="function")return GERBER.layoutTransform(tf,x,y);
  const o=tf.o||0,mx=o>=4?-x:x,r=o%4;
  const px=r===0?mx:r===1?-y:r===2?-mx:y,py=r===0?y:r===1?mx:r===2?-y:-mx;
  return[px+(tf.tx||0),py+(tf.ty||0)];
}
function gerberPadToBoard(gp, tf, inverse){
  const p=inverse?invLayoutTransform(tf,gp.x,gp.y):[gp.x,gp.y];
  const swap=inverse&&tf&&((tf.o||0)%4)%2===1;
  return{x:p[0],y:p[1],w:swap?gp.h:gp.w,d:swap?gp.w:gp.h,shape:gp.s==="c"?"round":"rect"};
}
/* 3D 示意位置：優先實測 X/Y → Gerber 板面圖檔焊墊 → 受控元件中心展開 → 虛擬格狀；不寫回量測列 r.x/r.y */
function pos3D(rows){
  const layoutArg=arguments.length>1?arguments[1]:undefined;
  const rawL=layoutArg!==undefined?layoutArg:(typeof curRun==="function"&&curRun()?.info?.layout)||null;
  const L=rawL&&rawL.level&&rawL.level!=="none"&&!rawL.error&&rawL.geom&&Array.isArray(rawL.geom.pads)?rawL:null;
  if(T.pos&&T.pos.rows===rows&&T.pos.layout===L)return T.pos.map;
  const hasRealBoard=rows.some(realXY);
  const map=new Map(),byLayoutComp=new Map(),byComp=new Map(),gridRows=[];
  for(const r of rows){
    if(realXY(r)){map.set(r,{x:r.x,y:r.y,est:false,grid:false});continue}
    if(L&&r.comp!=null&&r.comp!==""){
      const compKey=JSON.stringify([r.figure??"","comp",r.comp]);
      if(L.level==="pad"&&L.pinPad&&L.pinPad[compKey]){
        const pre=String(r.comp)+"-",padStr=String(r.pad??"");
        const pin=padStr.startsWith(pre)?padStr.slice(pre.length):padStr;
        const padIdx=L.pinPad[compKey][pin];
        if(Number.isInteger(padIdx)&&L.geom.pads[padIdx]){
          const gp=gerberPadToBoard(L.geom.pads[padIdx],L.tf,hasRealBoard);
          const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
          const pt={x:gp.x,y:gp.y,est:false,grid:false};
          const props={layout:{value:"pad"},padIdx:{value:padIdx}};
          if(useGeom){props.w={value:gp.w};props.d={value:gp.d};props.shape={value:gp.shape}}
          Object.defineProperties(pt,props);
          map.set(r,pt);
          continue;
        }
      }
      if(L.matched&&Array.isArray(L.matched[compKey])&&L.matched[compKey].length){
        const k=r.board+"\0"+compKey;
        let g=byLayoutComp.get(k);if(!g)byLayoutComp.set(k,g={compKey,rows:[]});
        g.rows.push(r);
        continue;
      }
    }
    if(Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){
      const k=r.board+"\0"+(r.figure??"")+"\0"+(r.comp||r.pad);let g=byComp.get(k);if(!g)byComp.set(k,g=[]);g.push(r);
      continue;
    }
    if(Number.isFinite(r.x)&&Number.isFinite(r.y)){gridRows.push(r)}
  }
  for(const g of byLayoutComp.values()){
    const idxList=L.matched[g.compKey];
    const pads=[...new Set(g.rows.map(r=>r.pad))].sort(),idx=new Map(pads.map((p,i)=>[p,i]));
    for(const r of g.rows){
      const pi=idx.get(r.pad);
      if(pi<idxList.length&&L.geom.pads[idxList[pi]]){
        const padIdx=idxList[pi];
        const gp=gerberPadToBoard(L.geom.pads[padIdx],L.tf,hasRealBoard);
        const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
        const pt={x:gp.x,y:gp.y,est:true,grid:false};
        const props={layout:{value:L.level},padIdx:{value:padIdx}};
        if(useGeom){props.w={value:gp.w};props.d={value:gp.d};props.shape={value:gp.shape}}
        Object.defineProperties(pt,props);
        map.set(r,pt);
      }else if(Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){
        const k=r.board+"\0"+(r.figure??"")+"\0"+(r.comp||r.pad);let fb=byComp.get(k);if(!fb)byComp.set(k,fb=[]);fb.push(r);
      }else if(Number.isFinite(r.x)&&Number.isFinite(r.y)){
        gridRows.push(r);
      }
    }
  }
  for(const g of byComp.values()){
    const pads=[...new Set(g.map(r=>r.pad))].sort(),idx=new Map(pads.map((p,i)=>[p,i]));
    const first=g[0],pkg=first.pkg||first.placePkg,comp=first.comp||first.pad,rot=Number.isFinite(+first.componentRot)?+first.componentRot:0;
    const spec=resolveComponentSpec(pkg,comp,pads.length);
    for(const r of g){
      const pi=idx.get(r.pad);
      const geom=calcPadOffsetAndGeom(spec,pi,pads.length,rot);
      /* 僅於 3D 位置 Map 保存無實測尺寸焊墊的推算封裝幾何，嚴禁原地改寫 rows 污染 DFM／統計 */
      const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
      const xy=(!hasRealBoard&&L&&L.tf)?fwdLayoutTransform(L.tf,r.componentX+geom.x,r.componentY+geom.y):[r.componentX+geom.x,r.componentY+geom.y];
      const swap=!hasRealBoard&&L&&L.tf&&((L.tf.o||0)%4)%2===1;
      const pt={x:xy[0],y:xy[1],est:true,grid:false};
      if(useGeom)Object.defineProperties(pt,{w:{value:swap?geom.d:geom.w},d:{value:swap?geom.w:geom.d},shape:{value:geom.shape}});
      map.set(r,pt);
    }
  }
  for(const r of gridRows){
    map.set(r,{x:r.x,y:r.y,est:true,grid:true});
  }
  T.pos={rows,layout:L,map};return map;
}
function updateGrid3dWarn(P){
  const warnEl=$("#grid3dWarn");
  if(!warnEl)return;
  let nGridAll=0;
  if(P)for(const p of P.values())if(p.grid)nGridAll++;
  warnEl.style.display=nGridAll?"block":"none";
  const cntEl=$("#grid3dCount");if(cntEl)cntEl.textContent=nGridAll?`${nGridAll} 個`:"";
}
/* 板面範圍（含 4 mm 邊）：單趟累加，萬筆以上不展開成參數 */
function ext3D(P){let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of P.values()){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y}
  x0-=4;x1+=4;y0-=4;y1+=4;return{x0,x1,y0,y1,w:x1-x0,d:y1-y0,span:Math.max(x1-x0,y1-y0)}}
/* 鏡頭依板面大小縮放：60 mm 以下維持原本固定值（距離 78、縮放 20–160、近遠 0.1–500），
   小板不拉近，避免放大後的錫膏高度（不隨板面縮放）超出畫面；大板等比放大 */
function fit3D(span){const k=Math.max(span,60)/60;return{rad:78*k,min:20*k,max:160*k,near:0.1*k,far:500*k}}
/* 板面超過 1 公尺多半是座標單位錯（例如 mil 當成 mm） */
function size3DNote(e){return e&&e.span>1000?`板面 ${Math.round(e.w)} × ${Math.round(e.d)} mm，超過 1 公尺，座標單位可能有誤（例如 mil 被當成 mm），請檢查座標檔的單位設定`:""}
/* 板面範圍含 Gerber 圖框（僅全板範圍納入，不改變單一/群組放大檢視）；不改 ext3D 本身契約 */
function ext3DWithLayout(P,L,hasRealBoard,narrow){
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of P.values()){if(p.x<x0)x0=p.x;if(p.x>x1)x1=p.x;if(p.y<y0)y0=p.y;if(p.y>y1)y1=p.y}
  if(!narrow&&L&&L.geom&&Array.isArray(L.geom.box)&&L.geom.box.length===4){
    const[bx0,by0,bx1,by1]=L.geom.box;
    const pts=[[bx0,by0],[bx1,by0],[bx0,by1],[bx1,by1]];
    for(const[gx,gy]of pts){
      const[tx,ty]=hasRealBoard&&L.tf?invLayoutTransform(L.tf,gx,gy):[gx,gy];
      if(tx<x0)x0=tx;if(tx>x1)x1=tx;if(ty<y0)y0=ty;if(ty>y1)y1=ty;
    }
  }
  x0-=4;x1+=4;y0-=4;y1+=4;
  return{x0,x1,y0,y1,w:x1-x0,d:y1-y0,span:Math.max(x1-x0,y1-y0)};
}
/* 本板 3D 位置註記：區分實測、Gerber 逐焊墊/零件級、元件中心示意與未繪出焊墊數；HUD 與匯出快照共用 */
function pos3DNote(){
  const board = S.board || (S.A && S.A.worst ? S.A.worst.board : S.A && S.A.boards ? S.A.boards[0] : null) || (S.rows && S.rows[0] && S.rows[0].board);
  if(!board || !S.rows) return "";
  const P=pos3D(S.rows),bRows=S.rows.filter(r=>r.board===board&&inScopeS(r));
  let nEst=0,nGrid=0,nSkip=0,nLayoutPart=0;
  for(const r of bRows){
    const p=P.get(r);
    if(!p)nSkip++;
    else if(p.grid)nGrid++;
    else if(p.layout){if(p.layout!=="pad")nLayoutPart++}
    else if(p.est)nEst++;
  }
  return[
    nGrid?`無實際座標，為排列示意網格（${nGrid} 個焊墊）`:"",
    nLayoutPart?`Gerber 依零件焊墊位置，腳位順序未指定（${nLayoutPart} 個焊墊）`:"",
    nEst?`元件中心示意，非焊墊實際位置（${nEst} 個焊墊）`:"",
    nSkip?`${nSkip} 個焊墊無座標未繪出`:"",
    P.size?size3DNote(ext3D(P)):""
  ].filter(Boolean).join(" · ");
}
function build3D(){safeBoard2D();updateGrid3dWarn(S.rows?pos3D(S.rows):null);if(!T.ok||!window.THREE||!T||!T.root||!T.root.children)return;const A=S.A;while(T.root.children.length){dispose3DNode(T.root.children.pop())}
  const all=S.rows,P=pos3D(all);
  if(!P.size){T.meshes=[];draw3();show3DFallback("此回合沒有焊墊座標，也沒有可對應的元件中心座標，無法繪製 3D。請改看下方「本板 vs 全體」。");$("#view3d .webgl-fallback").dataset.diag="1";return}
  const curLayout=(typeof curRun==="function"&&curRun()?.info?.layout)||null;
  const L=curLayout&&curLayout.level&&curLayout.level!=="none"&&!curLayout.error&&curLayout.geom?curLayout:null;
  const hasRealBoard=all.some(realXY),narrow=scopeIsNarrow(S);
  const E=ext3DWithLayout(P,L,hasRealBoard,narrow),{x0,x1,y0,y1}=E,cx=(x0+x1)/2,cy=(y0+y1)/2;
  /* 板面大小改變（換回合）才重新對準鏡頭；同回合換板保留使用者的視角 */
  if(T.fitSpan!==E.span){T.fitSpan=E.span;T.fit=fit3D(E.span);T.rad=T.fit.rad;T.tx=0;T.tz=0;T.cam.near=T.fit.near;T.cam.far=T.fit.far;T.cam.updateProjectionMatrix()}
  const brd=new THREE.Mesh(new THREE.BoxGeometry(x1-x0,1.2,y1-y0),new THREE.MeshStandardMaterial({color:0x173d2a,roughness:.65,metalness:.08}));brd.position.y=-0.6;T.root.add(brd);
  const bRows=S.rows.filter(r=>r.board===S.board&&inScopeS(r)),rows=bRows.filter(r=>P.has(r)),ex=S.exag/1000;T.meshes=[];
  const isReal=S.sim3dMode!=="heatmap",isDense=rows.length>HIGH_DENSITY_3D_THRESHOLD;
  const note=pos3DNote(),hud=$("#hud");
  if(hud&&note){
    const isGrid=note.includes("無實際座標");
    hud.insertAdjacentHTML("beforeend",`<br><span class="note${isGrid?' warn':''}" style="${isGrid?'color:#f59e0b;font-weight:700':''}">${esc(note)}</span>`);
  }
  if(hud&&isDense){
    hud.insertAdjacentHTML("beforeend",`<br><span class="note">已啟用高密度降階渲染（共 ${rows.length.toLocaleString()} 焊墊）</span>`);
  }
  updateGrid3dWarn(P);
  const cuMat=new THREE.MeshStandardMaterial({color:0xc87533,metalness:.85,roughness:.25});
  const hs=S.specs.height,vs=S.specs.volume,vTgt=specTgtFallback(vs,100);
  const vHalf=hasTwoSpec(vs)?(vs.usl-vs.lsl)/2:hasUsl(vs)?Math.max(1,vs.usl-vTgt):hasLsl(vs)?Math.max(1,vTgt-vs.lsl):25;
  const grainTex=getSolderGrainTexture();
  const realMat=isReal?getRealPasteMat():null;
  const densityMap=S.colorMode==="density"?computeLocalOosDensity(rows,r=>P.get(r)||null,clsOf(S)):null;
  const canInstance=typeof THREE.InstancedMesh==="function"&&typeof THREE.Object3D==="function";
  const dummy=canInstance?new THREE.Object3D():null;
  const cuRect=[],cuRound=[],pRect=[],pRound=[],pRectBad=[],pRoundBad=[],brgItems=[],ghostVerts=[];
  const usedPadIdx=new Set();
  /* 不良元件位置：依元件彙整不良焊墊的外框與最嚴重判定色，總覽大板時用環標出 */
  const defComp=new Map(),ngCol=css("--ng");
  const noteDefComp=(r,x,z,w,d,col)=>{const k=r.comp||r.group||r.pad;let c=defComp.get(k);
    if(!c)defComp.set(k,c={x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity,col});
    c.x0=Math.min(c.x0,x-w/2);c.x1=Math.max(c.x1,x+w/2);c.z0=Math.min(c.z0,z-d/2);c.z1=Math.max(c.z1,z+d/2);if(col===ngCol)c.col=ngCol};
  for(const r of rows){
    const pos=P.get(r);if(Number.isInteger(pos.padIdx))usedPadIdx.add(pos.padIdx);
    const ap=padAperture3D(r,pos,S),k=Math.sqrt(Math.max((r.area??100)/100,.05)),w=ap.L*k,d=ap.W*k,h=Math.max((r.height??specTgtFallback(hs,S.stencil))*ex,0.05),x=pos.x-cx,z=cy-pos.y,dx=(r.offx||0)/1000,dz=-(r.offy||0)/1000;
    const thk=S.step.on?padThk(r,S):specTgtFallback(hs,S.stencil);
    const half=S.step.on?(isNumLim(S.htol.lo)&&isNumLim(S.htol.hi)?thk*(S.htol.hi-S.htol.lo)/200:(isNumLim(S.htol.hi)?thk*(S.htol.hi-100)/100:isNumLim(S.htol.lo)?thk*(100-S.htol.lo)/100:thk*0.25)):(hasTwoSpec(hs)?(hs.usl-hs.lsl)/2:hasUsl(hs)?Math.max(1,hs.usl-thk):hasLsl(hs)?Math.max(1,thk-hs.lsl):Math.max(1,thk*0.25));
    let col;
    /* 真實外觀：規格內維持金屬灰，不良焊墊一律以判定色標出，否則看不出異常位置 */
    const isBad=classify(r,S.specs,S).length>0,bad=isReal&&isBad;
    if(isBad)noteDefComp(r,x,z,w,d,statusCol(r));
    if(bad)col=statusCol(r);
    else if(S.colorMode==="status")col=statusCol(r);
    else if(S.colorMode==="density")col=densityColor(densityMap?densityMap.get(r)||0:0);
    else if(S.colorMode==="height")col=divColor(((r.height??thk)-thk)/(half||1));
    else col=divColor(((r.volume??vTgt)-vTgt)/(vHalf||1));
    const cuW=pos.w??r.w,cuD=pos.d??r.d,cuShape=pos.shape||r.shape;
    if(canInstance)(cuShape==="round"?cuRound:cuRect).push({x,z,w:cuW,d:cuD});
    else{const cu=new THREE.Mesh(cuShape==="round"?new THREE.CylinderGeometry(cuW/2,cuW/2,0.06,20):new THREE.BoxGeometry(cuW,0.06,cuD),cuMat);cu.position.set(x,0.03,z);T.root.add(cu)}
    if((!isReal||isDense)&&canInstance){
      (bad?(ap.shape==="round"?pRoundBad:pRectBad):(ap.shape==="round"?pRound:pRect)).push({r,x:x+dx,y:0.06+h/2,z:z+dz,w,h,d,col});
    }else{
      let pMat=bad?getRealDefectMat(col):realMat;
      if(!pMat){const opts={color:new THREE.Color(col),roughness:.52,metalness:.25};if(grainTex&&typeof THREE.Vector2==="function"){opts.normalMap=grainTex;opts.normalScale=new THREE.Vector2(0.2,0.2)}pMat=new THREE.MeshStandardMaterial(opts)}
      const geo=createSolderPasteGeometry(w,h,d,r,ex,ap.shape);
      const m=new THREE.Mesh(geo,pMat);m.position.set(x+dx,0.06+h/2,z+dz);m.userData=r;T.root.add(m);T.meshes.push(m);
    }
    if(S.ghost){
      const gh=(S.step.on?padThk(r,S):S.stencil)*ex,yB=0.06,yT=0.06+gh;
      if(ap.shape==="round"){
        const rad=ap.L/2,seg=12;
        for(let i=0;i<seg;i++){
          const a0=i/seg*Math.PI*2,a1=(i+1)/seg*Math.PI*2;
          const x0g=x+rad*Math.cos(a0),z0g=z+rad*Math.sin(a0),x1g=x+rad*Math.cos(a1),z1g=z+rad*Math.sin(a1);
          ghostVerts.push(x0g,yB,z0g,x1g,yB,z1g,x0g,yT,z0g,x1g,yT,z1g);
          if(i%3===0)ghostVerts.push(x0g,yB,z0g,x0g,yT,z0g);
        }
      }else{
        const hx=ap.L/2,hz=ap.W/2;
        ghostVerts.push(
          x-hx,yB,z-hz,x+hx,yB,z-hz, x+hx,yB,z-hz,x+hx,yB,z+hz, x+hx,yB,z+hz,x-hx,yB,z+hz, x-hx,yB,z+hz,x-hx,yB,z-hz,
          x-hx,yT,z-hz,x+hx,yT,z-hz, x+hx,yT,z-hz,x+hx,yT,z+hz, x+hx,yT,z+hz,x-hx,yT,z+hz, x-hx,yT,z+hz,x-hx,yT,z-hz,
          x-hx,yB,z-hz,x-hx,yT,z-hz, x+hx,yB,z-hz,x+hx,yT,z-hz, x+hx,yB,z+hz,x+hx,yT,z+hz, x-hx,yB,z+hz,x-hx,yT,z+hz
        );
      }
    }
    if(S.bridgeWarn){
      const isBrgRisk=(r.bridgemargin!=null&&r.bridgemargin<25)||(r.bridgegap!=null&&r.bridgegap<40)||(classify(r,S.specs,S).includes("BRG"));
      if(isBrgRisk)brgItems.push({x:x+dx,z:z+dz,rad:Math.max(w,d)/2+0.08});
    }
  }
  if(cuRect.length&&canInstance){
    const im=new THREE.InstancedMesh(new THREE.BoxGeometry(1,0.06,1),cuMat,cuRect.length);
    for(let i=0;i<cuRect.length;i++){const c=cuRect[i];dummy.position.set(c.x,0.03,c.z);dummy.rotation.set(0,0,0);dummy.scale.set(c.w,1,c.d);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix)}
    im.instanceMatrix.needsUpdate=true;im.name="cuRect";T.root.add(im);
  }
  if(cuRound.length&&canInstance){
    const im=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5,0.5,0.06,20),cuMat,cuRound.length);
    for(let i=0;i<cuRound.length;i++){const c=cuRound[i];dummy.position.set(c.x,0.03,c.z);dummy.rotation.set(0,0,0);dummy.scale.set(c.w,1,c.w);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix)}
    im.instanceMatrix.needsUpdate=true;im.name="cuRound";T.root.add(im);
  }
  const addInstPaste=(items,isRound,colored)=>{
    if(!items.length)return;
    const geo=isRound?new THREE.CylinderGeometry(0.46,0.5,1,16):new THREE.BoxGeometry(1,1,1);
    let mat=colored?null:realMat;
    if(!mat){
      const opts={color:new THREE.Color(0xffffff),roughness:.52,metalness:.25};
      if(grainTex&&typeof THREE.Vector2==="function"){opts.normalMap=grainTex;opts.normalScale=new THREE.Vector2(0.2,0.2)}
      mat=new THREE.MeshStandardMaterial(opts);
    }
    const im=new THREE.InstancedMesh(geo,mat,items.length),cObj=new THREE.Color();
    for(let i=0;i<items.length;i++){
      const p=items[i];
      dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,0,0);dummy.scale.set(p.w,p.h,isRound?p.w:p.d);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);
      if((!isReal||colored)&&typeof im.setColorAt==="function"){cObj.set(p.col);im.setColorAt(i,cObj)}
    }
    im.instanceMatrix.needsUpdate=true;if(im.instanceColor)im.instanceColor.needsUpdate=true;
    im.userData={rows:items.map(p=>p.r)};im.name=(isRound?"pasteRoundInst":"pasteRectInst")+(colored?"Bad":"");
    T.root.add(im);T.meshes.push(im);
  };
  addInstPaste(pRect,false,false);addInstPaste(pRound,true,false);
  addInstPaste(pRectBad,false,true);addInstPaste(pRoundBad,true,true);
  if(defComp.size&&typeof THREE.RingGeometry==="function"){
    /* 環寬固定（約板面 0.4%），大元件不被色帶蓋住；元件數有限，逐環建立、同色共用材質 */
    const minR=E.span*0.012,band=Math.max(E.span*0.004,0.2),ringMats=new Map();
    for(const c of defComp.values()){
      const rad=Math.max(Math.hypot(c.x1-c.x0,c.z1-c.z0)/2+0.3,minR),t=Math.min(band,rad*0.4);
      let mat=ringMats.get(c.col);if(!mat)ringMats.set(c.col,mat=new THREE.MeshBasicMaterial({color:new THREE.Color(c.col),transparent:true,opacity:0.9,side:THREE.DoubleSide,depthWrite:false}));
      const ring=new THREE.Mesh(new THREE.RingGeometry(rad-t,rad,40),mat);ring.rotation.x=-Math.PI/2;ring.position.set((c.x0+c.x1)/2,0.05,(c.z0+c.z1)/2);ring.name="defectCompRing";T.root.add(ring);
    }
  }
  if(ghostVerts.length&&typeof THREE.BufferGeometry==="function"&&typeof THREE.Float32BufferAttribute==="function"){
    const gGeo=new THREE.BufferGeometry();
    gGeo.setAttribute("position",new THREE.Float32BufferAttribute(ghostVerts,3));
    const gMat=new THREE.LineBasicMaterial({color:0x9aa3a0,transparent:true,opacity:.45});
    const gln=new THREE.LineSegments(gGeo,gMat);gln.name="ghostMerged";T.root.add(gln);
  }
  if(brgItems.length&&typeof THREE.RingGeometry==="function"){
    const warnMat=new THREE.MeshBasicMaterial({color:0xef4444,transparent:true,opacity:0.55,side:THREE.DoubleSide,depthWrite:false});
    if(canInstance){
      const im=new THREE.InstancedMesh(new THREE.RingGeometry(0.85,1.15,20),warnMat,brgItems.length);
      for(let i=0;i<brgItems.length;i++){const b=brgItems[i];dummy.position.set(b.x,0.04,b.z);dummy.rotation.set(Math.PI/2,0,0);dummy.scale.set(b.rad,b.rad,1);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix)}
      im.instanceMatrix.needsUpdate=true;im.name="bridgeWarnInst";T.root.add(im);
    }else{
      for(const b of brgItems){const ring=new THREE.Mesh(new THREE.RingGeometry(b.rad*0.85,b.rad*1.15,20),warnMat);ring.rotation.x=Math.PI/2;ring.position.set(b.x,0.04,b.z);T.root.add(ring)}
    }
  }
  if(S.step.on)S.step.zones.forEach((z,i)=>{const R=zoneRect(z);if(!R)return;const w=R.x1-R.x0,d=R.y1-R.y0,col=new THREE.Color(ZCOL[i%ZCOL.length]);
    const pl=new THREE.Mesh(new THREE.BoxGeometry(w,0.02,d),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.22,depthWrite:false}));pl.position.set((R.x0+R.x1)/2-cx,0.012,cy-(R.y0+R.y1)/2);T.root.add(pl);
    const eg=new THREE.EdgesGeometry(new THREE.BoxGeometry(w,0.02,d)),ln=new THREE.LineSegments(eg,new THREE.LineBasicMaterial({color:col}));ln.position.copy(pl.position);T.root.add(ln)});
  if(!narrow&&L){
    if(Array.isArray(L.geom.pads)&&L.geom.pads.length){
      const cuBgMat=new THREE.MeshStandardMaterial({color:0x7c532c,metalness:0.65,roughness:0.45});
      const cuBgRect=[],cuBgRound=[];
      for(let i=0;i<L.geom.pads.length;i++){
        if(usedPadIdx.has(i))continue;
        const gp=gerberPadToBoard(L.geom.pads[i],L.tf,hasRealBoard);
        const gx=gp.x-cx,gz=cy-gp.y,gw=Math.max(gp.w||0.4,0.08),gd=Math.max(gp.d||0.4,0.08);
        if(canInstance)(gp.shape==="round"?cuBgRound:cuBgRect).push({x:gx,z:gz,w:gw,d:gd});
        else{
          const cu=new THREE.Mesh(gp.shape==="round"?new THREE.CylinderGeometry(gw/2,gw/2,0.04,16):new THREE.BoxGeometry(gw,0.04,gd),cuBgMat);
          cu.position.set(gx,0.02,gz);cu.name=gp.shape==="round"?"cuGerberBgRound":"cuGerberBgRect";T.root.add(cu);
        }
      }
      if(cuBgRect.length&&canInstance){
        const im=new THREE.InstancedMesh(new THREE.BoxGeometry(1,0.04,1),cuBgMat,cuBgRect.length);
        for(let i=0;i<cuBgRect.length;i++){const c=cuBgRect[i];dummy.position.set(c.x,0.02,c.z);dummy.rotation.set(0,0,0);dummy.scale.set(c.w,1,c.d);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix)}
        im.instanceMatrix.needsUpdate=true;im.name="cuGerberBgRect";T.root.add(im);
      }
      if(cuBgRound.length&&canInstance){
        const im=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5,0.5,0.04,16),cuBgMat,cuBgRound.length);
        for(let i=0;i<cuBgRound.length;i++){const c=cuBgRound[i];dummy.position.set(c.x,0.02,c.z);dummy.rotation.set(0,0,0);dummy.scale.set(c.w,1,c.w);dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix)}
        im.instanceMatrix.needsUpdate=true;im.name="cuGerberBgRound";T.root.add(im);
      }
    }
    if(Array.isArray(L.geom.outline)&&L.geom.outline.length&&typeof THREE.BufferGeometry==="function"&&typeof THREE.Float32BufferAttribute==="function"){
      const outVerts=[];
      for(const seg of L.geom.outline){
        if(!Array.isArray(seg)||seg.length<4)continue;
        const a=hasRealBoard&&L.tf?invLayoutTransform(L.tf,seg[0],seg[1]):[seg[0],seg[1]];
        const b=hasRealBoard&&L.tf?invLayoutTransform(L.tf,seg[2],seg[3]):[seg[2],seg[3]];
        outVerts.push(a[0]-cx,0.05,cy-a[1],b[0]-cx,0.05,cy-b[1]);
      }
      if(outVerts.length){
        const oGeo=new THREE.BufferGeometry();
        oGeo.setAttribute("position",new THREE.Float32BufferAttribute(outVerts,3));
        const oMat=new THREE.LineBasicMaterial({color:0x94a3b8,transparent:true,opacity:0.7});
        const oLn=new THREE.LineSegments(oGeo,oMat);oLn.name="boardOutline";T.root.add(oLn);
      }
    }
  }
  if(S.comp3dMode!=="off"&&typeof buildComponentMeshes3D==="function"){
    const compRes=buildComponentMeshes3D(rows,P,cx,cy,T.root,L);
    if(hud&&compRes&&compRes.skipped>0){
      hud.insertAdjacentHTML("beforeend",`<br><span class="note">已略過 ${compRes.skipped} 顆無焊墊外框或標準封裝依據的零件</span>`);
    }
  }
  if(S.selectedPad&&typeof highlightSelectedPad3D==="function")highlightSelectedPad3D(S.selectedPad);
  T.check=true;draw3();
}
function pick(e){if(!T.ok||!window.THREE||!T.cam)return;const el=$("#view3d"),rc=el.getBoundingClientRect(),v=new THREE.Vector2((e.clientX-rc.left)/rc.width*2-1,-(e.clientY-rc.top)/rc.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(v,T.cam);const hit=ray.intersectObjects(T.meshes||[])[0];if(!hit)return;const ud=hit.object&&hit.object.userData;const r=(Number.isInteger(hit.instanceId)&&ud&&Array.isArray(ud.rows))?ud.rows[hit.instanceId]:ud;if(!r||!r.pad)return;selectPadForProfile(r);if(typeof highlightSelectedPad3D==="function")highlightSelectedPad3D(r)}
/* three.js 只在第一次開啟 3D 頁籤時載入（約 540 KB），只用網站自帶檔：CSP 只允許本站腳本，新版也沒有一般腳本版的 CDN 檔 */
let threeP=null;
function loadScript(src){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;let done=false;const tm=setTimeout(()=>{if(done)return;done=true;s.remove();no(new Error("載入腳本逾時: "+src))},2500);s.onload=()=>{if(done)return;done=true;clearTimeout(tm);ok()};s.onerror=()=>{if(done)return;done=true;clearTimeout(tm);s.remove();no(new Error(src))};document.head.appendChild(s)})}
function ensureThree(){if(window.THREE)return Promise.resolve();return threeP||(threeP=loadScript("vendor/three-r188.min.js").catch(e=>{threeP=null;throw e}))}
/* 側欄 2D（HUD、不良表、比較圖、剖面）出錯時只標示錯誤，不可擋住 3D 初始化 */
function safeBoard2D(){try{renderBoard2D();return true}catch(e){console.error("3D 頁側欄更新失敗：",e);const h=$("#hud");if(h)h.insertAdjacentHTML("beforeend",`<br><span style="color:var(--ng)">側欄圖表更新失敗：${esc(e&&e.message||String(e))}</span>`);return false}}
/* 沒有資料：清掉舊的 3D 場景與側欄圖，只留提示（不載入 3D 元件） */
function clear3DEmpty(){updateGrid3dWarn(null);
  if(typeof T!=="undefined"&&T&&T.ok&&T.root&&T.root.children){while(T.root.children.length){dispose3DNode(T.root.children.pop())}T.meshes=[];try{draw3()}catch(e){}}
  clear3DFallback();
  $$("#p-sim3d canvas").forEach(c=>{const x=c.getContext&&c.getContext("2d");if(x)x.clearRect(0,0,c.width,c.height)});
  const h=$("#hud");if(h)h.textContent="尚未載入量測資料"}
async function render3D(){if(!(S.rows&&S.rows.length)){clear3DEmpty();return}safeBoard2D();updateGrid3dWarn(S.rows?pos3D(S.rows):null);if(!window.THREE){$("#hud").textContent="載入 3D 元件中…";try{await ensureThree()}catch(e){}if(S.tab!=="sim3d")return}if(!init3D()){safeBoard2D();return}size3();build3D()}


let playT=0;function stopPlay(){clearInterval(playT);playT=0;$("#btnPlay").setAttribute("aria-pressed","false");$("#btnPlay").textContent="逐板播放"}
function __set_playT(v){playT=v;return v}
export { DIAG3D_TIP, LIGHT_K, T, __set_playT, build3D, buildComponent3DObject, buildComponentMeshes3D, calcPadOffsetAndGeom, calcShapeFactor, check3DRender, clear3DEmpty, clear3DFallback, createSolderPasteGeometry, diag3D, dispose3D, dispose3DNode, draw3, drawCrossSectionProfile, ensureThree, ext3D, ext3DWithLayout, fit3D, focusPad3D, fwdLayoutTransform, gerberPadToBoard, getRealDefectMat, getRealPasteMat, getSolderGrainTexture, highlightSelectedPad3D, init3D, invLayoutTransform, loadScript, padAperture3D, pick, playT, pos3D, pos3DNote, realDefectMats, realPasteMat, render3D, renderBoard2D, resolveComponentSpec, safeBoard2D, selectPadForProfile, selectedHighlightMesh, set3DCtrls, show3DFallback, size3, size3DNote, solderGrainTex, spreadOffset, statusCol, stopPlay, threeP, updateGrid3dWarn };
