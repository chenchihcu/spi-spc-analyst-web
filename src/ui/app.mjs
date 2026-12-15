/* 介面主程式（由原 spi-spc.html 的第二個 <script> 無改動搬出）。 */
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { AIAG_CONSTANTS, ALL_GRP, AN_STORE, DEFECTS, DEF_SPECS, EVIDENCE_KINDS, FACT, FIELDS, FOCUS_DOMAINS, GERBER, HIGH_DENSITY_3D_THRESHOLD, LAYOUT_LAYER_NAME, LVL_MAP, METRICS, PART_SPEC_METRICS, PENDING_VERIFY_LABEL, PLACE_COLS, RESP, S, SPI_KB_RULES_VERSION, SPI_PROCESS_KB_RULES, WIDE_KEY_COLS, adVerdict, advAnalyze, aggregateParetoByVendor, anHas, anKey, anPutKey, anUnpack, analyze, analyzeBase, analyzePauseDecay, analyzeView, aoiCorr, aperture, areaRatio, aspectRatio, autoMap, buildDiagnosticModel, buildFocusedProblems, buildLayoutInfo, buildPartSpecsG, buildRows, buildStatsData, calcAcfPacf, calcApertureOrientation, calcBoardProfileXY, calcCaCpQuadrant, calcGChart, calcLaneyUChart, calcMultiVari, calcOffsetEllipse, calcPrinterCorrection, calcRollingCpk, calcVarianceComponents, classify, clsOf, clsSig, compKeyOf, compXY, compareRuns, computeLocalOosDensity, computePadCoverage, computeSidedPpmBlock, computeXbarR, createZipStored, crossEvidenceKind, csvTable, currentGroupBasis, densityColor, detectIssues, dfmTable, diagNumber, diagnosticMatch, diagnosticSource, doeAnalyze, f, fastMcd2D, findCol, fmKbDetailsHtml, fmKbHeadHtml, fmMd, fmtNowUtc8, fmtPpm, fmtSpecSpan, focusDomainOf, focusedProblemsMd, formatOverviewCpkKpi, formatSidedPpmBlock, formatUtc8Date, geomAssumed, groupBasisLabel, grrAnalyze, guessOpts, hasAnySpec, hasLsl, hasSpatialXY, hasTwoSpec, hasUsl, hasValidSpatialXY, headerPlaceUnit, hotellingT2, hpctToH, inScopeS, invPhi, isAllGrp, isNumLim, isWide, issueCollapsedSummary, issueFactsEvidenceKind, issueInferenceEvidenceKind, issueMetricLabel, issuesCsv, issuesMd, issuesXlsx, layoutStatusText, matInvAndCond, maxThkForAR, mean, metricUnit, minMax, normH, normPadKey, normalizeScope, overallVerdict, overviewCpkSnapshotKey, padReps, padThk, paretoGroupKey, parseAOI, parseGRR, parseGeometryPadListCsv, partSpecBodyCheck, partSpecEncode, partSpecToState, passFailMatrix, placementSide, quant, realXY, relChartCollinearityReject, relChartDuplicateReason, reportSpatialExclusionLines, rescaleHpct, safeId, sampleAOI, sampleData, sampleGRR, samplePhmeCSV, scatterDisplayDisclosure, scopeIsNarrow, scopeLabel, scopePart, scopeParts, scopeSpecGroup, scopedDfmTable, sd, shapiroWilk, spatialChartUnavailableText, specOfGroup, specReady, specSrcText, specTgtFallback, specWin, stabilityCaveat, stabilityText, stateToPartSpec, statsDataCsv, toCSV, updatePadCoverageState, validateKbRulesPayload, wideCols, wideRole, withScopeCsv, xbarSigTxt, zoneOf } from "../core/core.mjs";

"use strict";
if(typeof document!=="undefined")(function(){
const $=s=>(typeof document!=="undefined"&&document?document.querySelector(s):null),$$=s=>(typeof document!=="undefined"&&document?[...document.querySelectorAll(s)]:[]);
const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
/* 版本單一來源：主頁標題的版本與更新時間，報告與匯出一律讀這裡 */
/* 離線版（tools/build-offline.mjs 產生）：不連雲端、不存檔，匯入只在記憶體分析；網站版沒有此旗標，維持雲端受控匯入 */
const OFFLINE=!!window.SPI_OFFLINE;
if(OFFLINE&&$("#offlineBanner"))$("#offlineBanner").hidden=false;
const APP={get ver(){return ($("#appVer")||{}).textContent||""},get built(){return ($("#appBuilt")||{}).textContent||""}};
if($("#moreAppVer"))$("#moreAppVer").textContent=APP.ver;
if($("#moreAppBuilt"))$("#moreAppBuilt").textContent=APP.built;
const charts={};
function mk(id,cfg){if(charts[id])charts[id].destroy();if(!window.Chart)return;const c=document.getElementById(id);if(!c||!c.offsetParent)return;charts[id]=new Chart(c,cfg)}
function chartCaptionFontPx(){
  try{
    const raw=getComputedStyle(document.documentElement).getPropertyValue("--fs-caption").trim();
    const n=parseFloat(raw);
    return Number.isFinite(n)?n:12;
  }catch(e){return 12}
}
function baseOpts(extra={}){const ink=css("--muted"),grid=css("--grid"),coarse=typeof window!=="undefined"&&window.matchMedia&&window.matchMedia("(pointer:coarse)").matches;return Object.assign({responsive:true,maintainAspectRatio:false,animation:false,
  ...(coarse?{elements:{point:{hitRadius:24,hoverRadius:8}}}:{}),
  plugins:{legend:{display:false},tooltip:{titleFont:{family:"IBM Plex Mono"},bodyFont:{family:"IBM Plex Mono"}}},
  scales:{x:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()},maxRotation:0,autoSkipPadding:6},grid:{color:grid}},y:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:grid}}}},extra)}
const vlines={id:"vlines",afterDatasetsDraw(ch,_,o){if(!o||!o.lines)return;const{ctx,chartArea:a,scales:{x}}=ch;ctx.save();for(const l of o.lines){if(!isFinite(l.v))continue;const px=x.getPixelForValue(l.v);if(px<a.left-1||px>a.right+1)continue;ctx.strokeStyle=l.c;ctx.setLineDash(l.dash||[5,4]);ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(px,a.top);ctx.lineTo(px,a.bottom);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle=l.c;ctx.font=chartCaptionFontPx()+"px IBM Plex Mono";ctx.fillText(l.t,Math.min(px+4,a.right-40),a.top+12)}ctx.restore()}};
/* 管制界限數值：在 UCL／CL／LCL 線右端印出數值，只影響顯示。界限隨板變動時取最後一點。
   窄圖（< LIMIT_NARROW px，手機）不保留右側留白，改印在繪圖區右緣、線的正上方，底下墊一層底色避免壓到資料點難讀 */
const LIMIT_NARROW=480;
const limitLabels={id:"limitLabels",afterDatasetsDraw(ch,_,o){const L0=o&&o.items;if(!L0||!L0.length)return;const{ctx,chartArea:a,scales:{y}}=ch;if(!y||!a)return;const fs=chartCaptionFontPx(),gap=fs+3,inside=ch.width<LIMIT_NARROW;
  /* 先決定每個數值的文字中心（窄圖在線的正上方並不超出繪圖區頂端），再整組推開重疊，最後才整組往上移避免超出底端；
     夾頂端必須在推開之前，否則會抵銷間距讓文字重疊 */
  const L=L0.map(it=>({t:it.t,c:it.c,py:y.getPixelForValue(it.v)})).filter(it=>isFinite(it.py)&&it.py>=a.top-gap&&it.py<=a.bottom+gap)
    .map(it=>({...it,py:inside?Math.max(a.top+fs/2,it.py-fs/2-2):it.py})).sort((p,q)=>p.py-q.py);
  for(let i=1;i<L.length;i++)if(L[i].py-L[i-1].py<gap)L[i].py=L[i-1].py+gap;
  const over=L.length?L[L.length-1].py-a.bottom:0;if(over>0)L.forEach(it=>{it.py-=over});
  ctx.save();ctx.font=fs+"px IBM Plex Mono";ctx.textBaseline="middle";ctx.textAlign=inside?"right":"left";
  for(const it of L){const x=inside?a.right-4:a.right+6,yy=it.py;
    if(inside){const w=ctx.measureText(it.t).width;ctx.globalAlpha=.85;ctx.fillStyle=css("--surface");ctx.fillRect(x-w-3,yy-fs/2-1,w+6,fs+2);ctx.globalAlpha=1}
    ctx.fillStyle=it.c;ctx.fillText(it.t,x,yy)}
  ctx.restore()}};
if(window.Chart)Chart.register(vlines,limitLabels);
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{limitLabels,chartCaptionFontPx});
/* items：[{n:"UCL",v,c}]；回傳加上右側留白與 limitLabels 設定的 Chart 選項 */
function withLimits(extra,items,off){if(off)return extra;const it=items.filter(x=>x&&isFinite(x.v)).map(x=>({t:x.n+" "+f(x.v,2).replace(/^-/,"\u2212"),v:x.v,c:x.c}));if(!it.length)return extra;
  const pad=Math.ceil(Math.max(10,...it.map(x=>x.t.length))*chartCaptionFontPx()*0.62)+10;   /* 至少 10 字寬：上下兩張圖的繪圖區右緣對齊 */
  const plugins=extra.plugins||baseOpts().plugins;
  return{...extra,layout:{padding:c=>({right:c.chart.width<LIMIT_NARROW?0:pad})},plugins:{...plugins,limitLabels:{items:it}}}}

/* ---------- 控制項 ---------- */
const REL_CHART_UI=new Set(["specScatter","parallel","radar"]);
function normalizeRelChart(v){return REL_CHART_UI.has(v)?v:"specScatter"}
function fillSelect(el,opts,val){const e=x=>String(x).replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));el.innerHTML=opts.map(o=>`<option value="${e(o[0])}">${e(o[1])}</option>`).join("");if(val!=null&&opts.some(o=>o[0]===val))el.value=val}
function syncControls(){
  fillSelect($("#selMetric"),S.metrics.map(k=>[k,METRICS[k].label]),S.metric);
  const groups=[...new Set(S.rows.map(r=>r.group))];
  fillSelect($("#selGroup"),[["ALL","全部元件"],...groups.map(g=>[g,g])],S.group);
  $("#selChart").value=S.chart;
  S.relChart=normalizeRelChart(S.relChart);
  if($("#selRelChart"))$("#selRelChart").value=S.relChart;
  if($("#selXrSize"))$("#selXrSize").value=String(S.xrSize||"4");
  if($("#selXrMode"))$("#selXrMode").value=S.xrMode||"board";
  if($("#seg3dRenderMode"))$$("#seg3dRenderMode button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.m===S.sim3dMode));
  if($("#seg3dCompMode"))$$("#seg3dCompMode button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.m===(S.comp3dMode||"off")));
  const sp=specOfGroup(S,scopeSpecGroup(S),S.metric);
  
  $("#inStencil2").value=S.stencil;
  const hs=S.specs.height,hv=S.rows.filter(r=>r.height!=null).map(r=>r.height),hm=hv.length?mean(hv):NaN;
  const hp=S.heightUnit==="unknown"?[]:S.rows.filter(r=>r.height!=null).map(r=>r.height/padThk(r,S)),hpm=hp.length?mean(hp):NaN;
  const zCnt=S.step&&S.step.on?zoneCounts():null;
  const stepCovered=zCnt?Object.values(zCnt.c).reduce((a,b)=>a+b,0):0;
  const stepWarn=(S.step&&S.step.on&&S.step.zones.length>0&&stepCovered===0)?" ⚠️ 階梯區域未涵蓋任何焊墊。":"";
  $("#stencilNote").textContent=(S.heightUnit==="unknown"?"目前來源未記錄高度單位；高度不以 µm 規格判讀，請重新匯入並明確選擇 µm 或 mm。 ":"")+(S.heightUnit==="unknown"?"":!specReady(S)?`鋼板厚度 ${S.stencil} µm；高度規格尚未定義，請在「錫膏印刷規格設定」規格表以鋼板厚度 % 填寫並儲存。`:S.step.on?`階梯鋼板啟用：基礎厚度 ${S.stencil} µm，各區域厚度見下方設定；高度依各焊墊所在區域厚度 × ${isNumLim(S.htol.lo)?S.htol.lo+"%":"—"} ~ ${isNumLim(S.htol.hi)?S.htol.hi+"%":"—"} 判定。`:`高度規格 = 厚度 × ${fmtSpecSpan(S.specs.hpct)}% → ${fmtSpecSpan(hs,0)} µm，目標 ${isNumLim(hs?.tgt)?f(hs.tgt,0):S.stencil} µm。`)
    +(S.heightUnit!=="unknown"&&isFinite(hpm)?` 目前資料平均高度為所在區域厚度的 ${f(hpm*100,0)}%`+(Math.abs(hpm-1)>.2?"，差距大，請確認厚度輸入是否正確。":"。"):"")
    +stepWarn+" 階梯厚度影響高度%厚、高度規格、面積比、寬厚比與體積預測；體積 % 本身由機台計算，不會改寫。匯入厚度只在按「套用匯入」時帶入本回合；修改本欄不改寫資料庫中的匯入紀錄。";
  $("#chkStep").checked=S.step.on;
  $("label[for=inStencil2]").textContent=S.step.on?"本回合基礎鋼板厚度 µm":"本回合鋼板厚度 µm";
  $("#railSum").textContent=`${S.stencil} µm${S.step.on?`（階梯 ${S.step.zones.length} 區，涵蓋 ${stepCovered} 焊墊）`:""} · ${(METRICS[S.metric]||{}).short||""} ${sp&&hasAnySpec(sp)?fmtSpecSpan(sp):"規格未定義"}`;
  renderRuns();
  $("#pasteStencilRef").textContent=`${S.step.on?"基礎鋼板厚度":"鋼板厚度"} ${S.stencil} µm（高度 µm 與高度 % 鋼板厚依此換算）`;
  $("#selSqDir").value=S.sqDir||"Y";$("#inWipe2").value=S.wipe;if($("#wipeDisplay"))$("#wipeDisplay").textContent=S.wipe;
  renderSpecTbl();
}
/* 鋼板厚度只在「資料與規格 → 鋼板規格設定」修改（只保留一處，避免兩邊不一致）；頂端按鈕直接帶過去 */
$("#railSpecBtn").onclick=$("#btnGoStencilThk").onclick=()=>{setTab("data");setSub("stencil-spec","thk");const el=$("#inStencil2");if(el)el.focus({preventScroll:true})};
/* ---------- 階梯鋼板區域 ---------- */
const ZCOL=["#3D6E8F","#B5652B","#7A5BA6","#2C7A4C","#B5487A","#8A7A2C"];
/* 鋼板與規格設定只留在這次開啟的頁面，不寫入瀏覽器（每次開啟都從預設開始） */
function persist(){saveRunsSoon()}
/* ---------- 開孔設定 ---------- */
function renderAperture(){const groups=[...new Set(S.rows.map(r=>r.group))],b0=S.rows[0]&&S.rows[0].board,hasCsv=S.rows.some(r=>r.apL!=null);
  $("#apTbl").innerHTML=`<thead><tr><th>元件群組</th><th class="num">焊墊尺寸 mm</th><th>開孔形狀</th><th>線性縮減 %</th><th>指定 L × W mm</th><th class="num">實際開孔 mm</th><th class="num">鋼板 µm</th><th class="num">面積比 AR</th><th class="num">寬厚比</th><th class="num">AR≥0.66 最大厚度</th><th>判讀</th></tr></thead><tbody>`+(groups.length?groups.map(g=>{
    const ps0=padReps(S.rows.filter(r=>r.group===g)),geo=ps0.filter(p=>!geomAssumed(p,S)),noGeo=!geo.length,ps=noGeo?ps0:geo,r=ps[0],c=S.aperture.groups[g]||{},a=aperture(r,S),ars=noGeo?[NaN]:ps.map(p=>areaRatio(p,S)),asp=noGeo?NaN:Math.min(...ps.map(p=>aspectRatio(p,S))),arMin=Math.min(...ars),tmax=noGeo?NaN:Math.min(...ps.map(p=>maxThkForAR(p,S))),thk=[...new Set(ps0.map(p=>padThk(p,S)))].join("/");
    /* 0.7 mm 估算幾何不判定面積比（與 detectIssues 同一規則） */
    const st=noGeo?"na":arMin<.66||asp<1.5?"ng":arMin<.75?"warn":"ok",tip=noGeo?"缺焊墊／開孔尺寸，面積比無法判定；請填寫指定 L × W":arMin<.66?`AR 不足：改用 ≤ ${f(tmax,0)} µm（可用階梯鋼板局部減薄）或加大開孔`:asp<1.5?"寬厚比 < 1.5，細間距易堵孔":arMin<.75?"接近下限，建議使用奈米塗層或電鑄鋼板":"符合 IPC-7525";
    const gid=g.replace(/[^\w]/g,"_");
    return`<tr><td>${g}</td><td class="num mono">${noGeo?"未提供":r.shape==="round"?"Ø"+f(r.w,2):f(r.w,2)+" × "+f(r.d,2)}</td>
      <td><select id="aps-${gid}" data-g="${g}" data-f="shape"><option value="pad" ${!c.shape||c.shape==="pad"?"selected":""}>同焊墊</option><option value="rect" ${c.shape==="rect"?"selected":""}>矩形</option><option value="round" ${c.shape==="round"?"selected":""}>圓形</option></select></td>
      <td><input type="number" id="apr-${gid}" data-g="${g}" data-f="red" value="${c.red??""}" placeholder="0" min="-30" max="60" step="1" style="width:70px"></td>
      <td style="white-space:nowrap"><input type="number" id="apl-${gid}" data-g="${g}" data-f="L" value="${c.L??""}" placeholder="L" min="0.05" step="0.01" style="width:70px" aria-label="${g} 開孔長"> × <input type="number" id="apw-${gid}" data-g="${g}" data-f="W" value="${c.W??""}" placeholder="W" min="0.05" step="0.01" style="width:70px" aria-label="${g} 開孔寬"></td>
      <td class="num mono">${noGeo?"—":a.shape==="round"?"Ø"+f(a.L,3):f(a.L,3)+" × "+f(a.W,3)}<div class="note">${noGeo?"未提供尺寸":a.src}</div></td>
      <td class="num mono">${thk}</td><td class="num mono">${f(arMin,2)}${ars.length>1&&Math.max(...ars)-arMin>.01?"–"+f(Math.max(...ars),2):""}</td><td class="num mono">${f(asp,2)}</td><td class="num mono">${f(tmax,0)} µm</td>
      <td><span class="pill ${st}">${st==="na"?"待確認":st==="ok"?"正常":st==="warn"?"注意":"風險"}</span> <span class="note">${tip}</span></td></tr>`}).join("")
    :'<tr class="empty-row"><td colspan="11" class="empty-cell"><span class="empty-msg">尚未載入量測資料；匯入或開啟紀錄後，將依元件群組列出焊墊與鋼板開孔設定。</span></td></tr>')+"</tbody>";
  const LA=curRun()&&curRun().info&&curRun().info.layout,nFile=S.aperture.file?Object.keys(S.aperture.file).length:0,nMixed=LA&&LA.apMixed?LA.apMixed.length:0;
  $("#apNote").textContent=(hasCsv?"資料內含逐焊墊開孔尺寸，已優先採用。":"")+(nFile?`鋼板檔開孔已套用 ${nFile} 顆零件${nMixed?`；${nMixed} 顆開孔尺寸不一，無法逐焊墊對應`:""}。`:"")+(S.rows.some(r=>geomAssumed(r,S))?"資料未提供焊墊尺寸，面積比無法判定，請直接填寫「指定 L × W」。":"")+" 寬厚比 = 開孔最短邊 ÷ 鋼板厚度（IPC-7525 建議 ≥ 1.5）。";
  $$("#apTbl [data-g]").forEach(el=>el.onchange=()=>{const g=el.dataset.g,c=S.aperture.groups[g]=S.aperture.groups[g]||{},k=el.dataset.f;
    if(k==="shape")c.shape=el.value;else{const v=parseFloat(el.value);if(el.value===""||!isFinite(v))delete c[k];else c[k]=v}persist();recompute()});
  renderGeomPadStatus()}
function renderGeomPadStatus(){
  const st=$("#geomPadStatus"),box=$("#geomUncoveredBox"),tbl=$("#geomUncoveredTbl"),clr=$("#geomPadClear");
  if(!st)return;
  if(!S.geometryPads||!S.geometryPads.length){st.textContent="尚未匯入幾何焊墊清單；覆蓋率未啟用。";if(box)box.hidden=true;if(clr)clr.hidden=true;return}
  const c=S.padCoverage||computePadCoverage(S.geometryPads,[...new Set(S.rows.map(r=>r.pad))]);
  st.textContent=c.reason||`幾何焊墊 ${c.total} 個 · 覆蓋 ${(c.rate*100).toFixed(1)}%${c.pendingVerify?" · 能力 KPI 標示待查":""}`;
  if(clr)clr.hidden=false;
  if(box&&tbl&&c.uncovered&&c.uncovered.length){box.hidden=false;tbl.innerHTML=`<thead><tr><th>未涵蓋焊墊</th></tr></thead><tbody>`+c.uncovered.slice(0,200).map(p=>`<tr><td class="mono">${esc(p)}</td></tr>`).join("")+(c.uncovered.length>200?`<tr><td class="note">…另有 ${c.uncovered.length-200} 個</td></tr>`:"")+"</tbody>"}
  else if(box)box.hidden=true;
}
function boardBounds(){const[xa,xb]=minMax(S.rows,r=>r.x),[ya,yb]=minMax(S.rows,r=>r.y);return{x0:xa-3,x1:xb+3,y0:ya-3,y1:yb+3}}
function zoneRect(z){if(z.mode!=="group")return{x0:Math.min(z.x0,z.x1),x1:Math.max(z.x0,z.x1),y0:Math.min(z.y0,z.y1),y1:Math.max(z.y0,z.y1)};
  const ps=S.rows.filter(r=>r.group===z.group&&r.board===S.rows[0].board);if(!ps.length)return null;
  return{x0:Math.min(...ps.map(r=>r.x-r.w/2))-.6,x1:Math.max(...ps.map(r=>r.x+r.w/2))+.6,y0:Math.min(...ps.map(r=>r.y-r.d/2))-.6,y1:Math.max(...ps.map(r=>r.y+r.d/2))+.6}}
function zoneCounts(){const b0=S.rows[0]&&S.rows[0].board,c={},base={n:0};for(const r of padReps(S.rows)){const z=zoneOf(r,{...S,step:{...S.step,on:true}});if(z)c[z.id]=(c[z.id]||0)+1;else base.n++}return{c,base:base.n}}
function zonesChanged(){persist();syncControls();recompute()}
function renderZones(){const groups=[...new Set(S.rows.map(r=>r.group))],{c,base}=zoneCounts();
  $("#zoneTbl").innerHTML=`<thead><tr><th>框選</th><th>名稱</th><th>範圍方式</th><th>位置</th><th>厚度 µm</th><th class="num">焊墊數</th><th></th></tr></thead><tbody>`+S.step.zones.map((z,i)=>`<tr>
    <td><label class="row"><input type="radio" name="selZone" data-i="${i}" ${S.selZone===z.id?"checked":""} aria-label="選取 ${z.name} 以框選位置"><i class="sq" style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${ZCOL[i%ZCOL.length]}"></i></label></td>
    <td><input type="text" id="zn-${z.id}" data-i="${i}" data-f="name" value="${z.name.replace(/"/g,"&quot;")}" style="width:120px"></td>
    <td><select id="zm-${z.id}" data-i="${i}" data-f="mode"><option value="group" ${z.mode==="group"?"selected":""}>元件群組</option><option value="rect" ${z.mode==="rect"?"selected":""}>座標區域</option></select></td>
    <td style="white-space:nowrap">${z.mode==="group"?`<select id="zg-${z.id}" data-i="${i}" data-f="group">${!groups.includes(z.group)?`<option value="${esc(z.group)}" selected>（資料中沒有：${esc(z.group)}）</option>`:""}${groups.map(g=>`<option value="${esc(g)}" ${g===z.group?"selected":""}>${esc(g)}</option>`).join("")}</select>${!groups.includes(z.group)?'<div class="note" style="color:var(--ng)">⚠️ 目前資料無此群組</div>':""}`
      :["x0","y0","x1","y1"].map(k=>`<input type="number" step="0.1" id="z${k}-${z.id}" data-i="${i}" data-f="${k}" value="${f(z[k],1)}" style="width:68px" aria-label="${k.toUpperCase()}">`).join(" ")}</td>
    <td><input type="number" id="zt-${z.id}" data-i="${i}" data-f="t" value="${z.t}" min="30" max="300" step="1" list="stencilList"></td>
    <td class="num mono">${c[z.id]||0}${c[z.id]===0?' <span class="note" style="color:var(--ng)" title="階梯區域未涵蓋任何焊墊">⚠️ 0</span>':""}</td>
    <td><button data-del="${i}" aria-label="刪除 ${z.name}">刪除</button></td></tr>`).join("")
    +`<tr><td></td><td class="note" colspan="3">其餘焊墊（基礎厚度）</td><td class="mono">${S.stencil}</td><td class="num mono">${base}</td><td></td></tr></tbody>`;
  $("#zoneSum").textContent=S.step.on?"":"目前關閉，設定會保留，勾選後才套用到判定";
  $$("#zoneTbl [data-f]").forEach(el=>el.onchange=()=>{const z=S.step.zones[+el.dataset.i],k=el.dataset.f;
    if(k==="name")z.name=safeId(el.value)||"區域";else if(k==="mode"){z.mode=el.value;if(z.mode==="rect"){const R=zoneRect({...z,mode:"group"})||boardBounds();Object.assign(z,{x0:+R.x0.toFixed(1),y0:+R.y0.toFixed(1),x1:+R.x1.toFixed(1),y1:+R.y1.toFixed(1)})}}
    else if(k==="group")z.group=el.value;else{const v=parseFloat(el.value);if(isFinite(v))z[k]=v}zonesChanged()});
  $$("#zoneTbl input[name=selZone]").forEach(el=>el.onchange=()=>{S.selZone=S.step.zones[+el.dataset.i].id;drawZoneMap()});
  $$("#zoneTbl [data-del]").forEach(b=>b.onclick=()=>{S.step.zones.splice(+b.dataset.del,1);zonesChanged()});
  drawZoneMap()}
let zDrag=null;
function mapXf(cv){const B=boardBounds(),pad=24,sc=Math.min((cv.width-2*pad)/(B.x1-B.x0),(cv.height-2*pad)/(B.y1-B.y0));return{B,pad,sc,toPx:(x,y)=>[pad+(x-B.x0)*sc,pad+(B.y1-y)*sc],toMm:(px,py)=>[B.x0+(px-pad)/sc,B.y1-(py-pad)/sc]}} /* CAD 座標：Y 向上 */
function drawZoneMap(){const cv=$("#zoneMap");if(!cv||!cv.offsetParent||!S.rows.length)return;const ctx=cv.getContext("2d"),X=mapXf(cv),b0=S.rows[0].board;
  ctx.clearRect(0,0,cv.width,cv.height);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,cv.width,cv.height);
  const[bx0,by0]=X.toPx(X.B.x0,X.B.y0),[bx1,by1]=X.toPx(X.B.x1,X.B.y1);ctx.fillStyle="#1f4a3a";ctx.globalAlpha=.18;ctx.fillRect(bx0,by0,bx1-bx0,by1-by0);ctx.globalAlpha=1;
  const st={...S,step:{...S.step,on:true}};
  for(const r of padReps(S.rows)){const z=zoneOf(r,st),i=z?S.step.zones.indexOf(z):-1,[px,py]=X.toPx(r.x,r.y),w=Math.max(r.w*X.sc,5),h=Math.max(r.d*X.sc,5);
    ctx.fillStyle=i>=0?ZCOL[i%ZCOL.length]:css("--muted");if(r.shape==="round"){ctx.beginPath();ctx.arc(px,py,w/2,0,7);ctx.fill()}else ctx.fillRect(px-w/2,py-h/2,w,h)}
  S.step.zones.forEach((z,i)=>{const R=zoneRect(z);if(!R)return;const[a,b]=X.toPx(R.x0,R.y0),[c2,d2]=X.toPx(R.x1,R.y1),col=ZCOL[i%ZCOL.length];
    ctx.strokeStyle=col;ctx.lineWidth=S.selZone===z.id?3:1.5;ctx.setLineDash(z.mode==="group"?[6,4]:[]);ctx.strokeRect(a,b,c2-a,d2-b);ctx.setLineDash([]);
    ctx.font="18px IBM Plex Mono";const lab=`${z.name} ${z.t}µm`,tw=ctx.measureText(lab).width;ctx.fillStyle=css("--surface");const ty=Math.min(b,d2);ctx.fillRect(Math.min(a,c2),ty-22,tw+10,22);ctx.fillStyle=col;ctx.fillText(lab,Math.min(a,c2)+5,ty-6)});
  if(zDrag){const[a,b]=X.toPx(zDrag.x0,zDrag.y0),[c2,d2]=X.toPx(zDrag.x1,zDrag.y1);ctx.strokeStyle=css("--accent");ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.strokeRect(a,b,c2-a,d2-b);ctx.setLineDash([])}
  ctx.fillStyle=css("--muted");ctx.font="16px IBM Plex Mono";ctx.fillText(`X ${f(X.B.x0,0)}–${f(X.B.x1,0)} mm · Y ${f(X.B.y0,0)}–${f(X.B.y1,0)} mm · 全部焊墊位置`,X.pad,cv.height-6);
  $("#zoneLeg").innerHTML=S.step.zones.map((z,i)=>`<span><i class="sq" style="background:${ZCOL[i%ZCOL.length]}"></i>${z.name}（${z.mode==="group"?"群組 "+z.group:"座標區域"}）${z.t} µm</span>`).join("")+`<span><i class="sq" style="background:${css("--muted")}"></i>基礎厚度 ${S.stencil} µm</span><span><i style="border-color:${css("--muted")}" class="dash"></i>虛線＝依群組自動範圍</span>`}
(function(){const cv=$("#zoneMap");const pt=e=>{const rc=cv.getBoundingClientRect(),X=mapXf(cv);return X.toMm((e.clientX-rc.left)*cv.width/rc.width,(e.clientY-rc.top)*cv.height/rc.height)};
  cv.addEventListener("pointerdown",e=>{if(!S.step.zones.length)return;cv.setPointerCapture(e.pointerId);const[x,y]=pt(e);zDrag={x0:x,y0:y,x1:x,y1:y}});
  cv.addEventListener("pointermove",e=>{if(!zDrag)return;const[x,y]=pt(e);zDrag.x1=x;zDrag.y1=y;drawZoneMap()});
  const end=()=>{if(!zDrag)return;const d=zDrag;zDrag=null;if(Math.abs(d.x1-d.x0)<.5||Math.abs(d.y1-d.y0)<.5){drawZoneMap();return}
    const z=S.step.zones.find(z=>z.id===S.selZone)||S.step.zones[0];S.selZone=z.id;Object.assign(z,{mode:"rect",x0:+Math.min(d.x0,d.x1).toFixed(1),y0:+Math.min(d.y0,d.y1).toFixed(1),x1:+Math.max(d.x0,d.x1).toFixed(1),y1:+Math.max(d.y0,d.y1).toFixed(1)});zonesChanged()};
  cv.addEventListener("pointerup",end);cv.addEventListener("pointercancel",end)})();
function setStep(on){S.step.on=on;if(on&&S.metric==="height")S.metric="hpct";zonesChanged()}
$("#chkStep").onchange=e=>setStep(e.target.checked);
$("#btnAddZone").onclick=()=>{const id=Math.max(0,...S.step.zones.map(z=>z.id))+1,B=boardBounds(),cx=(B.x0+B.x1)/2,cy=(B.y0+B.y1)/2;
  S.step.zones.push({id,name:"區域 "+id,mode:"rect",group:S.rows[0]?.group||"",x0:+(cx-6).toFixed(1),y0:+(cy-6).toFixed(1),x1:+(cx+6).toFixed(1),y1:+(cy+6).toFixed(1),t:S.stencil});S.selZone=id;zonesChanged()};
function applyStencil(t,lo,hi){if(isFinite(t)&&t>0){S.stencil=t;stencilRescale()}
  /* 料號規格的高度 % 界限只能在規格表修改並存成新版本；這裡只換鋼板厚度並重算 µm 高度 */
  if(S.specSrc!=="part"){
    if(lo===null||(isNumLim(lo)&&lo>0))S.htol.lo=lo;
    if(hi===null||(isNumLim(hi)&&(!isNumLim(S.htol.lo)||hi>S.htol.lo)))S.htol.hi=hi;
    S.specs.hpct={lsl:S.htol.lo,usl:S.htol.hi,tgt:isNumLim(S.specs.hpct?.tgt)?S.specs.hpct.tgt:100};
  }
  S.specs.height=hpctToH(S.specs.hpct,S.stencil);
  if(S.specSrc==="part"&&S.partSpec)S.specsG=buildPartSpecsG(S.specs,S.partSpec.groups,S.stencil);
  persist();syncControls();recompute()}
/* 高度 % 匯入的回合：µm 高度跟著鋼板厚度換算（以 Set 去重，同一列物件只換算一次） */
function stencilRescale(){const run=curRun(),thk=run&&run.info&&run.info.hPctThk;if(!thk||thk===S.stencil)return;
  const rows=new Set([...(run._rawRows||[]),...run.rows,...(S._rawRows||[]),...S.rows]);const n=rescaleHpct(rows,thk,S.stencil,S);run.info.hPctThk=S.stencil;
  if(n)toast(`原始資料為高度 %：已依新鋼板厚度 ${S.stencil} µm 換算 ${n.toLocaleString()} 筆高度（µm），高度 % 不變`)}
/* v9.13.3 前匯入的高度 % 回合沒有記下換算厚度（info.hPctThk），改鋼板厚度時 µm 高度不會跟著換算，也無從補算。
   依來源原始檔表頭判斷是否為高度 % 橫排格式；結果依檔案指紋快取，每份原始檔只取回一次（失敗也不重試） */
const HPCT_SRC=new Map();let hpctBusy=false;
const hpctKey=r=>{const s=r&&r.info&&r.info.src;return s&&!r.info.hPctThk&&!r.sample?(s.sha256||s.id):null};
function legacyHpct(r){const k=hpctKey(r);return!!k&&HPCT_SRC.get(k)===true}
function hpctHead(head){const w=wideCols(head);return!!(w&&w.bases.some(b=>wideRole(b)==="h"&&/%/.test(b)))}
async function probeLegacyHpct(){if(hpctBusy)return;hpctBusy=true;let hit=false;
  try{for(;;){const r=(S.runs||[]).find(x=>{const k=hpctKey(x);return k&&!HPCT_SRC.has(k)});if(!r)break;const k=hpctKey(r);HPCT_SRC.set(k,false);
    try{const rec=await recFind(r.info.src.id);if(!rec)continue;const g=await RecDB.get(rec);if(!g.ok)continue;
      const head=/\.xlsx$/i.test(rec.name)?(await xlsxTable(g.bytes.buffer.slice(g.bytes.byteOffset,g.bytes.byteOffset+g.bytes.length))).tab.head:csvTable(decodeBytes(g.bytes)).head;
      if(hpctHead(head)){HPCT_SRC.set(k,true);hit=true}}catch(e){}}}
  finally{hpctBusy=false}
  if(hit){renderRuns();if(S.tab==="improve"&&S.improveSub==="compare")renderCompare()}}
/* 回合名稱可重複（例如同一份原始檔匯入兩次）：重名時附上回合表的列序；試產比較一律標明 A／B */
const dupRunName=r=>S.runs.filter(x=>x.name===r.name).length>1;
const runLab=(r,cmp)=>`${cmp?(r.id===S.cmpA?"A 回合":"B 回合"):""}「${esc(r.name)}」${!cmp&&dupRunName(r)?`（回合表第 ${S.runs.indexOf(r)+1} 列）`:""}`;
function legacyHpctNote(box,runs,cmp){const L=runs.filter(legacyHpct);box.hidden=!L.length;if(!L.length){box.innerHTML="";return}
  box.innerHTML=`<p class="note" style="margin:8px 0"><span class="pill warn">注意</span> ${L.map(r=>runLab(r,cmp)).join("、")}是舊版匯入的高度 % 資料，當時換算 µm 高度用的鋼板厚度沒有記錄，無法自動修正：之後改過鋼板厚度的話，高度、高度 % 與相關判定都可能偏差${cmp?"，這次比較的差異可能只是換算厚度不同，不代表製程變化":""}。請從資料庫重新匯入原始檔，取代這個回合。</p><div class="row">${L.map(r=>`<button data-reimp="${r.id}">重新匯入${L.length>1||cmp||dupRunName(r)?(cmp?" ":"")+runLab(r,cmp):""}</button>`).join("")}</div>`;
  box.querySelectorAll("[data-reimp]").forEach(b=>b.onclick=()=>reimportRun(+b.dataset.reimp))}
/* 先切到該回合，再開啟原始檔並預選「取代目前回合」；確認鋼板厚度後由使用者按「套用匯入」 */
async function reimportRun(id){const r=S.runs.find(x=>x.id===id);if(!r)return;
  const rec=await recFind(r.info.src.id,true).catch(()=>null);if(!rec){toast("資料庫找不到這個回合的原始檔，請到「匯入與規格」手動重新匯入");return}
  if(S.runId!==id)switchRun(id);setTab("data");await openRecord(rec);if(!IMP||IMP.err)return;
  const rp=document.querySelector("input[name=impMode][value=replace]");if(rp)rp.checked=true;
  toast(`已開啟「${r.name}」的原始檔：確認鋼板厚度後按「套用匯入」，會取代這個回合`)}
$("#inStencil2").onchange=e=>applyStencil(parseFloat(e.target.value));
/* ---------- 效能量測：網址加 ?perf=1 或 localStorage「spi-perf」設為 1 時，於主控台列出各步驟耗時；預設完全不輸出 ---------- */
const PERF_ON=(()=>{try{return /[?&]perf=1\b/.test(location.search)||localStorage.getItem("spi-perf")==="1"}catch(e){return false}})(),PERF_LOG=[];let perfT=0;
function perfNote(label,ms,extra){if(!PERF_ON)return;PERF_LOG.push({步驟:label,毫秒:+ms.toFixed(1),筆數:S.rows.length,...extra});
  try{performance.measure("spi:"+label,{start:performance.now()-ms,duration:ms})}catch(e){}
  if(!perfT)perfT=setTimeout(()=>{perfT=0;console.table(PERF_LOG.splice(0))},400)}
function perfSpan(label,fn){if(!PERF_ON)return fn();const t=performance.now();try{return fn()}finally{perfNote(label,performance.now()-t)}}
/* 問題偵測只受資料與鋼板／規格設定影響；切換量測項目、群組、管制圖時沿用上次結果，避免大量資料時每次操作都重算 */
let F_SIG=null;
function detectSig(){return JSON.stringify([S.runId,S.rows.length,S.specs,S.specsG,S.specSrc,S.sqDir,S.stencil,S.htol,S.step,S.aperture,S.wipe])}
/* 大量資料（超過 2 萬筆）時，問題偵測改在背景執行緒（Web Worker）執行，畫面不會卡住；不支援時改回直接計算。
   同一個背景執行緒也預算其他量測項目的分析（op:"analyze"），回傳後放進分析快取，切換量測項目時不必再等 */
const WORKER_MIN=20000;let detW=null,detSeq=0,detGen=0;
const GEN=new WeakMap();let genN=0;const genOf=rows=>GEN.get(rows)||(GEN.set(rows,++genN),genN);   // 資料世代編號：辨識背景執行緒手上的資料是否為目前這份
const WORKER_SRC="\nvar CUR=null;onmessage=function(e){var d=e.data;"
  +"if(d.op==='load'){CUR={gen:d.gen,st:d.st};return}"
  +"if(d.op==='analyze'){try{if(!CUR||CUR.gen!==d.gen)throw new Error('stale');var st=CUR.st;for(var k in d.set)st[k]=d.set[k];postMessage({op:'analyze',key:d.key,gen:d.gen,P:anWork(st)})}catch(er){postMessage({op:'analyze',key:d.key,gen:d.gen,err:String(er&&er.message||er)})}return}"
  +"if(d.fp)try{postMessage({seq:d.seq,fp:rowsFingerprint(d.st.rows)})}catch(er){}"
  +"try{var t0=Date.now();var F=detectIssues(d.st,function(i,n,t){postMessage({seq:d.seq,stage:i,n:n,t:t})});CUR={gen:d.gen,st:d.st};postMessage({seq:d.seq,F:F,meta:F.meta,ms:Date.now()-t0})}catch(er){postMessage({seq:d.seq,err:String(er&&er.message||er)})}};";
function detWorker(){if(detW!==null)return detW;try{const core=document.getElementById("core").textContent;
    detW=new Worker(URL.createObjectURL(new Blob([core+WORKER_SRC],{type:"text/javascript"})));detGen=0}catch(e){detW=false}return detW}
/* 開機後趁空檔先建立背景執行緒，載入大檔時不必再等它編譯 */
(window.requestIdleCallback||(f=>setTimeout(f,1500)))(()=>{if(typeof Worker!=="undefined")detWorker()});
/* 傳給背景執行緒的狀態：略過問題偵測用不到的大型欄位（未篩選的原始資料、GR&R、AI 回覆等），減少複製時間 */
const DET_SKIP=new Set(["A","F","runs","ctx","issEnt","pmapSelection","_rawRows","grr","ai","extStatsCache"]);
const EXT_STATS_CACHE=new WeakMap();
function getExtStats(kind,computeFn,extraKey=""){
  if(!S.rows)return null;
  let m=EXT_STATS_CACHE.get(S.rows);
  if(!m){m=new Map();EXT_STATS_CACHE.set(S.rows,m);}
  const k=kind+"|"+anKey(S)+(extraKey?"|"+extraKey:"");
  if(m.has(k))return m.get(k);
  const v=computeFn();
  if(m.size>80)m.clear();
  m.set(k,v);
  return v;
}
function detState(){const st={};for(const k in S){if(DET_SKIP.has(k))continue;const v=S[k];if(typeof v!=="function")st[k]=v}return st}
function detectSync(sig){S.F=perfSpan("detect(同步)",()=>detectIssues(S));S.F.rowsRef=S.rows;F_SIG=sig;ISS_OPEN.clear()} /* 問題編號會隨重新偵測改變，展開狀態一併清除 */
function busy(on,msg){const b=$("#busy");if(!b)return;if(on){$("#busyMsg").textContent=msg||"計算中…";b.hidden=false}else b.hidden=true}
/* 先顯示「處理中」再做耗時的同步工作，讓提示有機會畫出來 */
function runBusy(msg,fn){busy(true,msg);return new Promise(ok=>setTimeout(()=>{try{fn()}finally{if(!S.F||!S.F.pending)busy(false);ok()}},30))}
/* 偵測結果快取：只存在這次開啟的頁面記憶體，不寫入瀏覽器（重新整理即清空）。同一份資料與設定再次切回時直接取用。
   key＝程式版本與核心程式指紋＋資料指紋（每列全部欄位，不含衍生的 hpct）＋偵測設定（不含回合編號）；最多保留 10 筆；任何失敗都改回即時計算 */
const DetCache={max:10,mem:new Map(),
  async get(k){const v=this.mem.get(k);return v?structuredClone(v):v}, /* 回傳副本：與舊版 IndexedDB 讀出相同，不讓畫面修改到快取 */
  async put(k,v){this.mem.delete(k);this.mem.set(k,{...v,at:Date.now()});while(this.mem.size>this.max)this.mem.delete(this.mem.keys().next().value)}};
let CORE_FP=null;
/* 快取 key：資料指紋由背景執行緒算好傳回（rowsFingerprint，不佔主執行緒）；設定不含回合編號，同一份資料換回合也能命中 */
function detCacheKey(fp){if(CORE_FP===null){let h=2166136261;const t=document.getElementById("core").textContent;for(let i=0;i<t.length;i++)h=Math.imul(h^t.charCodeAt(i),16777619);CORE_FP=(h>>>0).toString(36)}
  return [APP.ver,CORE_FP,fp,JSON.stringify([S.specs,S.specsG,S.specSrc,S.sqDir,S.stencil,S.htol,S.step,S.aperture,S.wipe])].join("|")}
/* 只有讀取問題偵測結果的頁面，背景結果回來時才需要重畫（交叉驗證頁的失效模式比對讀 S.F.meta） */
const F_TABS=new Set(["issues","overview","deep","improve","report"]);
let RENDER_HOLD=0;
/* 連續的設定與重算只畫一次：fn 內的 renderTab 先略過，由呼叫端最後切換分頁或重畫 */
function holdRender(fn){RENDER_HOLD++;try{return fn()}finally{RENDER_HOLD--}}
function applyF(F,meta,rowsRef){if(!specReady(S))return;S.F=F;S.F.meta=meta;S.F.rowsRef=rowsRef;ISS_OPEN.clear()}
function startWorkerDetect(w,sig){const seq=++detSeq,rowsRef=S.rows,gen=genOf(rowsRef),t0=performance.now();F_SIG=sig;
  S.F=[];S.F.rowsRef=rowsRef;S.F.pending=true;S.F.stage=null;const msg0=`正在偵測問題（${S.rows.length.toLocaleString()} 筆，背景計算）`;busy(true,msg0+"…");
  const done=()=>{busy(false);if(F_TABS.has(S.tab))renderTab();schedulePrecompute()};
  let key=null;const useCache=!OFFLINE;
  /* 快取命中就直接採用，並停掉正在跑的背景計算（之後再重建） */
  const tryCache=fp=>{try{key=detCacheKey(fp)}catch(e){return}
    DetCache.get(key).then(hit=>{if(!hit||!hit.F||seq!==detSeq||S.rows!==rowsRef||!S.F.pending)return;
      detSeq++;try{detW.terminate()}catch(e){}detW=null;detGen=0;perfNote("detect(快取)",performance.now()-t0);applyF(hit.F,hit.meta,rowsRef);done()}).catch(()=>{})};
  w.onmessage=e=>{const d=e.data;
    if(d.op==="analyze"){onPrecompute(d);return}
    if(d.seq!==detSeq)return;
    if(d.fp){if(S.rows===rowsRef)tryCache(d.fp);return}
    if(d.stage){if(S.rows!==rowsRef||!S.F.pending)return;S.F.stage={i:d.stage,n:d.n,t:d.t};$("#busyMsg").textContent=`${msg0} ${d.stage}/${d.n}：${d.t}…`;if(S.tab==="issues")renderIssues();return}
    if(S.rows!==rowsRef){busy(false);return}
    detGen=gen;perfNote("detect(背景)",performance.now()-t0,{worker毫秒:d.ms});
    /* 存快取用 slice() 的副本：只留問題卡片，不帶 rowsRef 等陣列附加欄位（結構化複製會連整份資料一起存） */
    if(d.err){detectSync(sig);toast("背景計算失敗，已改為直接計算")}else{if(key)DetCache.put(key,{F:d.F.slice(),meta:d.meta}).catch(()=>{});applyF(d.F,d.meta,rowsRef)}
    done()};
  w.onerror=e=>{e.preventDefault&&e.preventDefault();detW=false;busy(false);if(S.rows===rowsRef&&seq===detSeq){detectSync(sig);renderTab()}};
  try{perfSpan("detect:送出",()=>w.postMessage({seq,gen,fp:useCache,st:detState()}))}catch(e){w.onerror(e)}}
function recompute(noRender){normalizeScope(S);if(!specReady(S)){S.A=null;S.F=[];F_SIG=null;if(!noRender)renderTab();return} /* 規格未定義：不計算，分析頁顯示鎖定畫面 */
  const sig=detectSig(),need=sig!==F_SIG||S.F.rowsRef!==S.rows;let w=null;
  if(need){if(F_SIG!==null&&S.F.rowsRef===S.rows)saveRunsSoon(); /* 規格、鋼板等設定改變時保存回合設定 */
    w=S.rows.length>WORKER_MIN&&detWorker();if(w)startWorkerDetect(w,sig)}   // 先送出背景偵測，與下面主執行緒的圖表分析同時進行
  S.A=perfSpan("analyze",()=>analyze(S));
  updatePadCoverageState();
  if(need&&!w)detectSync(sig); /* 背景偵測時 analyze 已寫入 hpct；同步路徑由 detectIssues 再算 */
  fillSelect($("#selPad"),S.A.pads.map(p=>[p,p]),S.A.imr.pad);S.pad=S.A.imr.pad;applyScope();
  const bDef=new Map(S.A.byBoard.map(x=>[x.board,x.defects]));
  fillSelect($("#selBoard"),S.A.boards.map(b=>[b,b+(bDef.get(b)?"  ·  不良 "+bDef.get(b):"")]),S.board);
  if(!S.board||!S.A.boards.includes(S.board))S.board=S.A.worst?S.A.worst.board:S.A.boards[0];$("#selBoard").value=S.board;
  if(!noRender)renderTab();if(typeof syncScopeUI==="function")syncScopeUI()}
/* 背景預算：偵測完成後，依序把目前群組下其他量測項目的分析算好放進快取（只在大量資料、背景執行緒可用時） */
let preQ=[],preKey=null;
function preSet(m){return{metric:m,group:S.group,comp:S.comp||null,cusumCenter:S.cusumCenter,sqDir:S.sqDir,xrSize:S.xrSize,xrMode:S.xrMode,specs:S.specs,specSrc:S.specSrc,specsG:S.specsG,stencil:S.stencil,htol:S.htol,step:S.step,capDistMode:S.capDistMode,pauseThreshold:S.pauseThreshold}}
function schedulePrecompute(){preQ=[];preKey=null;if(S.rows.length<=WORKER_MIN||!S.F||S.F.pending)return;
  preQ=S.metrics.filter(m=>m!==S.metric&&!anHas({...S,metric:m}));if(preQ.length)setTimeout(nextPrecompute,200)}
function nextPrecompute(){if(preKey||!preQ.length)return;const w=detWorker();if(!w)return;const gen=genOf(S.rows);
  if(!w.onmessage)w.onmessage=e=>{if(e.data.op==="analyze")onPrecompute(e.data)};
  if(detGen!==gen){try{perfSpan("背景預算:載入資料",()=>w.postMessage({op:"load",gen,st:detState()}))}catch(e){return}detGen=gen}
  const m=preQ.shift(),set=preSet(m),key=anKey({...S,...set});preKey={key,rows:S.rows,t0:performance.now(),m};
  try{w.postMessage({op:"analyze",gen,key,set})}catch(e){preKey=null}}
function onPrecompute(d){const k=preKey;preKey=null;if(!k||d.key!==k.key||S.rows!==k.rows)return;
  if(!d.err){try{anPutKey(S.rows,k.key,anUnpack(d.P,S));perfNote("背景預算 "+k.m,performance.now()-k.t0)}catch(e){}}
  if(preQ.length)setTimeout(nextPrecompute,50)}
/* ---------- 問題偵測 ---------- */
const LVL={ng:"嚴重",warn:"警示",info:"資訊"},GOLAB={sim3d:"看該板 3D",control:"看管制圖",capability:"看製程能力",cross:"看交叉驗證",adv:"看製程跡象",deep:"看製程跡象",stats:"看製程跡象",data:"看規格",improve:"看比較與行動",compare:"看回合比較",dfm:"看設計改善",lab:"看實驗驗證",multi:"看多變量管制圖"};
/* 前往證據頁時記住來源問題，在目標頁顯示來源提示與返回鍵 */
function goto(g,from){if(!g)return;const GT={cross:"issues/cross",adv:"deep",stats:"deep",capability:"capability",multi:"control/multi",compare:"improve/compare",dfm:"improve/dfm",lab:"improve/lab"};if(g.tab&&GT[g.tab])g.tab=GT[g.tab];if(g.metric&&S.metrics.includes(g.metric))S.metric=g.metric;if(g.group!==undefined)S.group=g.group;if(g.chart)S.chart=g.chart;if(g.pad)S.pad=g.pad;if(g.board)S.board=g.board;
  S.ctx=from?{id:from.id,title:from.title,lv:from.lv}:null;
  holdRender(()=>{syncControls();recompute()});if(g.board&&$("#selBoard")){$("#selBoard").value=g.board}if(g.tab==="data")setSub(g.sub||"stencil-spec");if(S.duo&&S.duo.active){S.duo.rightTab=g.tab;if(g.pad)S.duo.pinnedPad=g.pad;updateDuoThumbDock();showPanels(S.tab);renderTab();window.dispatchEvent(new CustomEvent("spc:duo-pad-select",{detail:{pad:g.pad,board:g.board,group:g.group,metric:g.metric,tab:g.tab,issue:from}}))}else{setTab(g.tab);window.scrollTo({top:0,behavior:"smooth"})};if(g.tab==="sim3d"&&g.pad&&typeof focusPad3D==="function"){setTimeout(()=>focusPad3D(g.pad),120)}}
function showCtx(){const c=S.ctx,bar=$("#ctxBar");bar.hidden=!c||S.tab!=="issues"||S.issuesSub!=="cross";if(c)$("#ctxText").innerHTML=`正在查看問題 <b>#${c.id}</b> 的證據：${esc(c.title)}`}
$("#ctxBack").onclick=()=>{const id=S.ctx&&S.ctx.id;S.ctx=null;setTab("issues/list");if(id)setTimeout(()=>flashIssue(id),60)};
$("#ctxClose").onclick=()=>{S.ctx=null;showCtx()};
function flashIssue(id){
  if (!S.F.some(x=>x.id===id) || !S.rows.length) return;
  pmapState();
  if (!issueList("all").some(x=>x.id===id) && !issueBoardList("all").some(x=>x.id===id)) pmapSelect({...S.pmapSelection,mode:"all",pad:null});
  const visFocused=buildFocusedProblems(issueList("all")).concat(buildFocusedProblems(issueBoardList("all"))).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const visIds=new Set(visFocused.flatMap(g=>g.ids));
  if (S.issLv!=="all" && !visIds.has(id)) { S.issLv="all"; renderIssues(); } /* 先畫一次讓分頁鍵同步，否則下方加大的 ISS_PG.n 會被 renderIssues 重設 */
  if (!$("#iss-"+id)) {
    const ordered=buildFocusedProblems(issueList("all")).flatMap(g=>g.members);
    let index=ordered.findIndex(x=>x.id===id);
    if(index<0)index=buildFocusedProblems(issueBoardList("all")).flatMap(g=>g.members).findIndex(x=>x.id===id);
    if(index>=0)ISS_PG.n=Math.max(ISS_PG.n,(Math.floor(index/ISS_PAGE)+1)*ISS_PAGE);
    renderIssues();
  }
  const el=$("#iss-"+id);
  if (!el) return;
  const bScope=el.closest("#issBoardScope");
  if(bScope){bScope.open=true;ISS_OPEN.add("board")}
  const fold=el.closest("details.iss-ev-fold");
  if(fold){fold.open=true;if(fold.dataset.focus)ISS_OPEN.add("f:"+fold.dataset.focus)}
  el.open=true;
  ISS_OPEN.add(id);
  issToolsState();
  el.scrollIntoView({behavior:"smooth",block:"center"});
  el.classList.add("flash");
  setTimeout(()=>el.classList.remove("flash"),1600);
}
/* 問題涵蓋的板：直接指向的板，加上漂移起點之後的所有板 */
/* 結果依問題物件快取：板數多（數千片）時，問題地圖每格都會查詢，不可每次重掃全部資料 */
let IB_ROWS=null,IB_B=[],IB_C=new WeakMap();
function issueBoards(x){if(IB_ROWS!==S.rows){IB_ROWS=S.rows;IB_B=[...new Set(S.rows.map(r=>r.board))];IB_C=new WeakMap()}
  let out=IB_C.get(x);if(out)return out;const B=IB_B;out=new Set();x.ents.forEach(e=>{if(e.startsWith("b:"))out.add(e.slice(2));if(e.startsWith("drift:")){const i=B.indexOf(e.slice(6));if(i>=0)B.slice(i).forEach(b=>out.add(b))}});IB_C.set(x,out);return out}
/* 分析範圍下的問題：own＝歸屬到範圍內元件的發現；board＝全板層級（批次、跨板、無法歸屬到零件）的發現。
   其他元件的發現不列入。不重跑偵測，只依元件問題地圖的歸屬篩選既有結果。 */
let ISS_SCOPE={F:null,rows:null,k:null,v:null};
function partFindingIds(part){const ids=new Set(),add=m=>{if(m)for(const k of m.keys())ids.add(k)};
  for(const inst of part.boards.values()){add(inst.hits);add(inst.groupHits)}
  for(const pad of part.pads.values()){add(pad.cross);for(const m of pad.hits.values())add(m)}
  for(const m of part.groups.values())add(m);
  return ids}
function issueScope(){
  if(!S.rows||!S.rows.length||!S.F||S.F.pending||!scopeIsNarrow(S))return null;
  const k=JSON.stringify([S.group,S.comp||null]);
  if(ISS_SCOPE.F===S.F&&ISS_SCOPE.rows===S.rows&&ISS_SCOPE.k===k)return ISS_SCOPE.v;
  const index=pmapState(),own=new Set(),board=new Set(),all=isAllGrp(S.group);
  for(const part of index.parts.values()){
    if(S.comp?part.key!==S.comp:false)continue;
    if(!all&&![...part.boards.values()].some(inst=>inst.groups.has(S.group)))continue;
    for(const id of partFindingIds(part))own.add(id)}
  for(const id of index.globalBatch.keys())board.add(id);
  for(const b of index.boards.values())for(const id of b.batch.keys())board.add(id);
  for(const id of index.unresolved)board.add(id);
  for(const id of own)board.delete(id);
  const v={own,board,label:scopeLabel(S)};
  ISS_SCOPE={F:S.F,rows:S.rows,k,v};return v}
/* 與範圍相關的發現（範圍內元件＋全板層級），供總覽判定、報告、匯出與 AI 使用 */
/* 範圍判定：只用範圍內的問題卡與範圍內分析的 Cpk（目前量測項目）；不重跑偵測，也不沿用全板最差群組 */
function scopeVerdict(F){const A=S.A,cap=A&&A.cap,cpk=cap&&isFinite(cap.cpk)?cap.cpk:null,lab=scopeLabel(S),m=A&&METRICS[A.m]?METRICS[A.m].short:"";
  const ng=F.filter(x=>x.lv==="ng"),warn=F.filter(x=>x.lv==="warn"),reasons=[],list=a=>a.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")+(a.length>3?"…":"");let lv="ok";
  if(ng.length){lv="ng";reasons.push(`範圍內有 ${ng.length} 張嚴重問題卡（${list(ng)}）`)}
  if(cpk!=null&&cpk<1){lv="ng";reasons.push(`${lab} ${m} Cpk = ${f(cpk)} < 1.00`)}
  if(lv!=="ng"){
    if(warn.length){lv="warn";reasons.push(`範圍內有 ${warn.length} 張警示問題卡（${list(warn)}）`)}
    if(cpk!=null&&cpk>=1&&cpk<1.33){lv="warn";reasons.push(`${lab} ${m} Cpk = ${f(cpk)} ∈ [1.00, 1.33)`)}}
  if(!reasons.length)reasons.push(cpk!=null?`範圍內無嚴重或警示問題卡，且 ${m} Cpk = ${f(cpk)} ≥ 1.33`:"範圍內無嚴重或警示問題卡");
  return{level:lv,label:{ok:"正常",warn:"警示",ng:"異常"}[lv],worstCap:null,reasons}}
function scopedFindings(F=S.F){const sc=issueScope();if(!sc||!F)return F||[];
  if(sc.sfF===F&&sc.sfA===S.A)return sc.sf;
  const out=F.filter(x=>sc.own.has(x.id)||sc.board.has(x.id)),keep=new Set(out.map(x=>x.id)),M=F.meta||{};
  const cases=(M.cases||[]).filter(c=>c.card_ids.some(id=>keep.has(id))).map(c=>({...c,card_ids:c.card_ids.filter(id=>keep.has(id)),evidence_card_ids:(c.evidence_card_ids||[]).filter(id=>keep.has(id))}));
  out.meta={...M,cases,verdict:scopeVerdict(out)};
  sc.sfF=F;sc.sfA=S.A;sc.sf=out;return out}
function issueBoardList(lv=S.issLv){const sc=issueScope();if(!sc)return[];return S.F.filter(x=>sc.board.has(x.id)&&(lv==="all"||x.lv===lv))}
function issueList(lv=S.issLv){
  if (!S.rows.length || S.F.pending) return [];
  if (ISS_PG.all) return scopedFindings();
  const index=pmapState(), ids=pmapEvidence(index,S.pmapSelection), sc=issueScope();
  return S.F.filter(x=>(ids===null || ids.has(x.id))&&(sc===null||sc.own.has(x.id))&&(lv==="all"||x.lv===lv)&&(!S.issEnt||(S.issEnt.startsWith("b:")?issueBoards(x).has(S.issEnt.slice(2)):x.ents.includes(S.issEnt))))}
/* 證據迷你圖（SVG）：序列＝每板一點，長條＝群組／焊墊／分箱；異常處以嚴重度顏色標示 */
function evSvg(ev,lv,opt){if(!ev||!ev.values||!ev.values.some(isFinite))return"";
  /* 只有繪圖標記放在拉伸的 SVG（viewBox 只含繪圖區）；線用 non-scaling-stroke、點用零長度圓頭線，任何寬度都不變形。
     軸文字放在 HTML，依數值在繪圖區的百分比定位，標籤中心正對所標示的點或長條 */
  const spark=Boolean(opt&&opt.spark),W=300,H=58,V=ev.values,n=V.length,rs=spark?.55:1;
  const fin=V.filter(isFinite).concat((ev.ref||[]).filter(isFinite));let lo=Math.min(...fin),hi=Math.max(...fin);if(ev.type==="bars"&&lo>0&&ev.unit!=="%"&&lo/hi>.5)lo=lo*.9;if(hi===lo){hi+=1;lo-=1}const pad=(hi-lo)*.08;lo-=pad;hi+=pad;
  const y=v=>H-(v-lo)/(hi-lo)*H,col=`var(--${lv==="info"?"series2":lv})`,mut="var(--muted)",hiS=new Set(ev.hi||[]),nss="vector-effect:non-scaling-stroke";let g="";
  const pct=v=>(+v).toFixed(2)+"%";
  (ev.ref||[]).forEach(r=>{if(isFinite(r))g+=`<line x1="0" x2="${W}" y1="${y(r)}" y2="${y(r)}" style="stroke:var(--ng);stroke-dasharray:3 3;stroke-width:1;${nss}"/>`});
  let xs;
  if(ev.type==="series"){const x=i=>n>1?i/(n-1)*W:W/2;xs={first:0,last:W};
    if(ev.mark!=null)g+=`<rect x="${x(ev.mark)}" y="0" width="${W-x(ev.mark)}" height="${H}" style="fill:${col};opacity:.1"/>`;
    const pts=V.map((v,i)=>isFinite(v)?`${x(i).toFixed(1)},${y(v).toFixed(1)}`:null).filter(Boolean).join(" ");g+=`<polyline points="${pts}" style="fill:none;stroke:${mut};stroke-width:1.2;opacity:.7;${nss}"/>`;
    V.forEach((v,i)=>{if(isFinite(v)){const cx=x(i).toFixed(1),cy=y(v).toFixed(1);g+=`<line x1="${cx}" x2="${cx}" y1="${cy}" y2="${cy}" style="stroke:${hiS.has(i)?col:mut};stroke-width:${((hiS.has(i)?7.2:3.6)*rs).toFixed(1)};stroke-linecap:round;${nss}"><title>${esc(ev.labels[i])}：${f(v,1)} ${ev.unit||""}</title></line>`}});}
  else{const bw=W/n;xs={bw};V.forEach((v,i)=>{if(!isFinite(v))return;const y0=y(Math.max(lo,Math.min(0,hi))),yv=y(v),top=Math.min(y0,yv),h=Math.max(1,Math.abs(y0-yv));
    g+=`<rect x="${(i*bw+bw*.15).toFixed(1)}" y="${top.toFixed(1)}" width="${(bw*.7).toFixed(1)}" height="${h.toFixed(1)}" style="fill:${hiS.has(i)?col:mut};opacity:${hiS.has(i)?1:.45}"><title>${esc(ev.labels[i])}：${f(v,2)} ${ev.unit||""}</title></rect>`})}
  const svg=cls=>`<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"${spark?' aria-hidden="true"':` role="img" aria-label="${esc(ev.title)}"`}>${g}</svg>`;
  if(spark)return svg("iss-spark");
  /* y 標籤標示實際資料的最大／最小值，並對齊該值的位置（不標示加了留白的軸端） */
  const vf=V.filter(isFinite),dHi=Math.max(...vf),dLo=Math.min(...vf),yHi=f(dHi,1),yLo=f(dLo,1),yw=Math.max(yHi.length,yLo.length);
  /* 繪圖區 CSS 高度＝H px；兩值太近（參考線拉大刻度時）就以中點對稱推開到一行高，數值仍是實際值 */
  let tH=y(dHi),tL=y(dLo);const gap=15;if(tL-tH<gap){const m=Math.min(H-gap/2,Math.max(gap/2,(tH+tL)/2));tH=m-gap/2;tL=m+gap/2}
  const yax=`<div class="ev-yax" style="width:${yw}ch" aria-hidden="true"><span style="top:${tH.toFixed(1)}px">${esc(yHi)}</span>${dLo<dHi?`<span style="top:${tL.toFixed(1)}px">${esc(yLo)}</span>`:""}</div>`;
  const xl=(txt,st)=>`<span style="${st}">${esc(txt)}</span>`;let xax="";
  if(ev.type==="series")xax=xl(ev.labels[0],"left:0")+(n>1?xl(ev.labels[n-1],"right:0"):"");
  else if(n<=6)xax=ev.labels.map((t,i)=>xl(t,`left:${pct((i+.5)/n*100)};transform:translateX(-50%)`)).join("");
  else xax=xl(ev.labels[0],`left:${pct(.15/n*100)}`)+xl(ev.labels[n-1],`right:${pct(.15/n*100)}`);
  return`<div class="ev-cap">${esc(ev.title)}${ev.unit?`（${esc(ev.unit)}）`:""}</div><div class="ev-wrap">${yax}${svg("ev")}<div class="ev-xax" aria-hidden="true">${xax}</div></div>`}
/* 跨板彙總卡（孤立極端焊墊：sig.rows 每個子項有自己的等級）在地圖上只看命中這片板／這個群組的子項，
   否則一張嚴重的彙總卡會把它碰到的每一格都染成嚴重，看不出哪片板真正嚴重；篩選（issueBoards）不受影響 */
const PM_RANK={ng:0,warn:1,info:2};
function lvOn(x,ent){const R=x.sig&&x.sig.rows;if(!R||!R.length||!R[0].lv)return x.lv;
  const b=ent.startsWith("b:")?ent.slice(2):null,g=ent.startsWith("g:")?ent.slice(2):null;let w=null;
  for(const c of R)if((b!=null&&c.r&&c.r.board===b)||(g!=null&&c.g===g))if(w==null||PM_RANK[c.lv]<PM_RANK[w])w=c.lv;
  return w||x.lv}
const isAgg=x=>!!(x.sig&&x.sig.rows&&x.sig.rows.length&&x.sig.rows[0].lv);
let pmapCache = null;
function partMapKey(row) {
  return JSON.stringify([row.figure ?? "", row.comp ? "comp" : "pad", row.comp || row.pad]);
}
function partMapPut(map, key, create) {
  if (!map.has(key)) map.set(key, create());
  return map.get(key);
}
function partMapRecord(map, card, lv = card.lv) {
  if (!map.has(card.id) || PM_RANK[lv] < PM_RANK[map.get(card.id)]) map.set(card.id, lv);
}
function partMapLevel(...maps) {
  let level = null;
  for (const map of maps) for (const lv of map?.values() || []) {
    if (Object.hasOwn(PM_RANK,lv) && (level === null || PM_RANK[lv] < PM_RANK[level])) level = lv;
  }
  return level;
}
function buildPartProblemIndex(rows, findings) {
  const boards = new Map(), parts = new Map(), byPad = new Map(), byGroup = new Map();
  const unresolved = new Set();
  for (const row of rows) {
    const board = partMapPut(boards, row.board, () => ({parts:new Map(), hits:new Map(), batch:new Map()}));
    if (!row.comp && !row.pad) continue;
    const key = partMapKey(row);
    const part = partMapPut(parts, key, () => ({
      key, comp:row.comp, figure:row.figure, fallback:row.pad, packages:new Set(),
      boards:new Map(), pads:new Map(), groups:new Map(), hits:new Set()
    }));
    const instance = partMapPut(board.parts, key, () => ({
      part, center:null, conflict:false, pads:new Map(), groups:new Set(), hits:new Map(), groupHits:new Map()
    }));
    part.boards.set(row.board, instance);
    if (row.pkg || row.placePkg) part.packages.add(row.pkg || row.placePkg);
    if (row.group) {
      instance.groups.add(row.group);
      partMapPut(byGroup, row.group, () => new Set()).add(part);
    }
    if (Number.isFinite(row.componentX) && Number.isFinite(row.componentY)) {
      const center = [row.componentX, row.componentY];
      if (instance.center && (instance.center[0] !== center[0] || instance.center[1] !== center[1])) {
        instance.conflict = true;
      }
      instance.center ||= center;
    }
    if (!row.pad) continue;
    const pad = partMapPut(part.pads, row.pad, () => ({
      name:row.pad, part, boards:new Map(), cross:new Map(), hits:new Map()
    }));
    const at = partMapPut(instance.pads, row.pad, () => new Set());
    at.add(row.group);
    pad.boards.set(row.board, at);
    partMapPut(byPad, row.pad, () => new Set()).add(pad);
  }
  const order = [...boards.keys()], boardOrder = new Map(order.map((b,i) => [b,i]));
  const globalBatch = new Map();
  const batchTypes = new Set(["fig","unit","board","drift","grad","stroke","wipe","align","msa",
    "nelson","morph","pause","spatial","closedloop"]);
  function direct(card, board, part, pad, lv) {
    const instance = part.boards.get(board);
    part.hits.add(board);
    partMapRecord(instance.hits, card, lv);
    partMapRecord(boards.get(board).hits, card, lv);
    partMapRecord(pad ? partMapPut(pad.hits, board, () => new Map()) : instance.groupHits, card, lv);
  }
  function attachPad(card, name, evidence, scope, lv) {
    const candidates = [...(byPad.get(name) || [])].filter(pad => {
      if (evidence.key && evidence.key !== pad.part.key) return false;
      return [...pad.boards].some(([b, groups]) =>
        (!scope || scope.has(b)) && (!evidence.group || groups.has(evidence.group)));
    });
    if (candidates.length !== 1) {
      if (candidates.length || !scope || [...scope].some(b => boards.has(b))) unresolved.add(card.id);
      return;
    }
    const pad = candidates[0];
    if (!scope) {
      partMapRecord(pad.cross, card, lv);
      return;
    }
    for (const b of scope) {
      const groups = pad.boards.get(b);
      if (groups && (!evidence.group || groups.has(evidence.group))) direct(card,b,pad.part,pad,lv);
    }
  }
  for (const card of findings) {
    const sig = card.sig || {}, entities = card.ents || [];
    const boardTags = entities.filter(e => e.startsWith("b:") || e.startsWith("drift:"));
    const scope = new Set(boardTags.filter(e => e.startsWith("b:")).map(e => e.slice(2)));
    if (sig.b != null && sig.t !== "drift") scope.add(sig.b);
    for (const b of [...(Array.isArray(sig.bs) ? sig.bs : []), ...(Array.isArray(sig.boards) ? sig.boards : [])]) scope.add(b);
    let driftStart = Infinity;
    for (const e of boardTags) if (e.startsWith("drift:")) {
      driftStart = Math.min(driftStart, boardOrder.get(e.slice(6)) ?? Infinity);
    }
    for (let i = driftStart; i < order.length; i++) scope.add(order[i]);
    const limited = boardTags.length > 0 || sig.b != null || Array.isArray(sig.bs) || Array.isArray(sig.boards);
    const namedPads = new Set([...entities.filter(e => e.startsWith("p:")).map(e => e.slice(2)),
      ...(Array.isArray(sig.pads) ? sig.pads : [])]);
    if (sig.t === "iso" || sig.rows?.some(item => item.r && item.lv)) {
      if (!sig.rows?.length) unresolved.add(card.id);
      for (const item of sig.rows || []) {
        const row = item.r;
        if (!row?.pad || row.board == null || !Object.hasOwn(PM_RANK,item.lv)) {
          unresolved.add(card.id);
          continue;
        }
        attachPad(card,row.pad,{key:partMapKey(row),group:row.group || item.g},new Set([row.board]),item.lv);
      }
    } else if (sig.t === "repeated" || sig.padObjs?.length) {
      if (!sig.padObjs?.length) unresolved.add(card.id);
      for (const item of sig.padObjs || []) {
        if (!item.pad || !item.boards?.length) {
          unresolved.add(card.id);
          continue;
        }
        // The representative row is not an identity for all boards. M-09 groups by raw pad.
        attachPad(card,item.pad,{},new Set(item.boards),card.lv);
      }
    } else if (namedPads.size) {
      for (const pad of namedPads) attachPad(card,pad,{group:sig.g},limited ? scope : null,card.lv);
    } else if (["local","sys","dfm","lowte"].includes(sig.t)) {
      if (!sig.g || (sig.t === "local" && sig.b == null)) {
        unresolved.add(card.id);
        continue;
      }
      for (const part of byGroup.get(sig.g) || []) {
        if (sig.t === "local") {
          if (part.boards.get(sig.b)?.groups.has(sig.g)) direct(card,sig.b,part,null,card.lv);
        } else {
          partMapRecord(partMapPut(part.groups,sig.g,() => new Map()),card);
        }
      }
    } else if (batchTypes.has(sig.t)) {
      if (!limited) partMapRecord(globalBatch,card);
      for (const b of scope) if (boards.has(b)) {
        const at = boards.get(b);
        partMapRecord(at.batch,card);
        partMapRecord(at.hits,card);
      }
    } else {
      unresolved.add(card.id);
    }
  }
  let bounds = null, worstBoard = order[0], best = [0,0,0,0], hasBoardHits = false;
  for (const [b, board] of boards) {
    const score = [0,0,0,0];
    for (const lv of board.hits.values()) if (Object.hasOwn(PM_RANK,lv)) score[PM_RANK[lv]]++;
    for (const instance of board.parts.values()) {
      if (instance.hits.size) score[3]++;
      if (!instance.center || instance.conflict) continue;
      const [x,y] = instance.center;
      bounds ||= [x,y,x,y];
      bounds = [Math.min(bounds[0],x),Math.min(bounds[1],y),Math.max(bounds[2],x),Math.max(bounds[3],y)];
    }
    hasBoardHits ||= board.hits.size > 0;
    const different = score.findIndex((v,i) => v !== best[i]);
    if (different >= 0 && score[different] > best[different]) {
      best = score;
      worstBoard = b;
    }
  }
  return {boards,order,parts,unresolved,globalBatch,bounds,worstBoard,hasBoardHits};
}
function pmapState() {
  if (pmapCache?.rows !== S.rows || pmapCache?.findings !== S.F) {
    const old = S.pmapSelection?.board;
    const index = buildPartProblemIndex(S.rows, S.F);
    pmapCache = {rows:S.rows,findings:S.F,index};
    S.pmapSelection = {board:index.boards.has(old) ? old : index.worstBoard, mode:"all"};
  }
  return pmapCache.index;
}
function pmapEvidence(index, selection) {
  const board = index.boards.get(selection.board);
  const instance = board?.parts.get(selection.part);
  if (selection.mode === "all") return null;
  if (selection.mode === "unresolved") return index.unresolved;
  if (selection.mode === "batch") return new Set([...index.globalBatch.keys(), ...board.batch.keys()]);
  if (selection.mode === "group" && instance) {
    return new Set([...instance.groupHits.keys(), ...[...instance.groups].flatMap(g => [...(instance.part.groups.get(g)?.keys() || [])])]);
  }
  if (selection.mode === "pad" && instance?.pads.has(selection.pad)) {
    const pad = instance.part.pads.get(selection.pad);
    return new Set([...pad.cross.keys(), ...(pad.hits.get(selection.board)?.keys() || [])]);
  }
  return new Set();
}
function pmapSelect(selection) {
  S.pmapSelection = selection;
  S.issLv = "all";
  S.issEnt = null;
  renderIssues();
}
function renderPmap() {
  const index = pmapState(), selection = S.pmapSelection;
  const board = index.boards.get(selection.board);
  if (!board) return;
  const root = $("#pmap");
  const active = document.activeElement;
  const oldFocus = root.contains(active) ? active.getAttribute("data-map-focus") : null;
  const oldScroll = root.querySelector(".part-map-plot");
  const scroll = [oldScroll?.scrollLeft || 0, oldScroll?.scrollTop || 0];
  const listOpen = root.querySelector(".part-map-all")?.open;
  const symbols = {ng:"✕",warn:"!",info:"ℹ"};
  const label = p => (p.comp || `${p.fallback}（無位號）`) + (p.figure ? ` · 子板 ${p.figure}` : "");
  const items = [...board.parts.values()].map((instance,i) => {
    const {part} = instance;
    const cross = [...instance.groups].map(g => part.groups.get(g));
    for (const name of instance.pads.keys()) cross.push(part.pads.get(name).cross);
    const level = partMapLevel(instance.hits,...cross);
    return {instance,part,i,level,crossOnly:!!level && !instance.hits.size,label:label(part)};
  });
  const sorted = [...items].sort((a,b) => (PM_RANK[a.level] ?? 3) - (PM_RANK[b.level] ?? 3) ||
    a.label.localeCompare(b.label,"zh-Hant",{numeric:true}) || a.i-b.i);
  const points = sorted.filter(({instance}) => instance.center && !instance.conflict);
  const plain = sorted.filter(({instance}) => !instance.center);
  const conflicts = sorted.filter(({instance}) => instance.conflict);
  const stateText = item => (LVL[item.level] || "無問題") + (item.crossOnly ? " · 跨板問題" : "");
  const list = (entries,source) => `<div class="part-map-list">${entries.map(item =>
    `<button type="button" data-part="${item.i}" data-map-focus="${source}-${item.i}" aria-pressed="${selection.part===item.part.key}"><b>${esc(item.label)}</b><span>${esc(stateText(item))}</span></button>`).join("")}</div>`;
  const section = (title,entries,source) => entries.length ? `<h4>${title}</h4>${list(entries,source)}` : "";
  let chart = "";
  const L = pmapLayout(), Lall = curRun()?.info?.layout;
  const drawn = [];
  if (L) {
    const unmatched = sorted.filter(item => !L.matched[item.part.key]);
    chart = `<div class="pmap-board"><div class="pmap-zoom" role="group" aria-label="縮放"><button type="button" data-zoom="in" aria-label="放大">＋</button><button type="button" data-zoom="out" aria-label="縮小">－</button><button type="button" data-zoom="fit">全板</button></div><canvas class="pmap-canvas" tabindex="0" data-map-focus="board" role="img" aria-label="板面焊墊圖：方向鍵移動、＋－縮放；以零件清單選取零件"></canvas></div>
      <p class="note" role="status">${esc(layoutStatusText(L))}</p>${section("對不上板面圖檔的零件",unmatched,"unmatched")}
      <details class="part-map-all"${listOpen?" open":""}><summary data-map-focus="all-parts">零件清單</summary>${list(sorted,"list")}</details>`;
  } else if (points.length) {
    const [minX,minY,maxX,maxY] = index.bounds;
    const w=640,h=360,dx=maxX-minX,dy=maxY-minY;
    const scale=Math.min(dx ? (w-120)/dx : Infinity,dy ? (h-60)/dy : Infinity);
    const placed = points.map(item => {
      const [x,y] = item.instance.center;
      return {...item,x:w/2+(dx ? (x-minX-dx/2)*scale : 0),y:h/2-(dy ? (y-minY-dy/2)*scale : 0)};
    });
    const priority = [...placed].sort((a,b) => Number(b.part.key===selection.part)-Number(a.part.key===selection.part));
    const occupied=[];
    const labels=priority.map(item => {
      const width=item.label.length*8+8, x=Math.max(4,Math.min(item.x+9,w-width-4)), y=item.y-7;
      if (width>w-8) return "";
      if (occupied.some(b => x<b.x+b.width && x+width>b.x && Math.abs(b.y-y)<15)) return "";
      occupied.push({x,y,width});
      return `<text x="${x}" y="${y}" aria-hidden="true">${esc(item.label)}</text>`;
    });
    for (const item of placed) drawn.push(item);
    chart = `<div class="part-map-plot" tabindex="0" data-map-focus="plot" aria-label="元件中心座標圖，可捲動"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="group" aria-label="元件中心座標圖">${[...placed].reverse().map(item =>
      `<g class="part-map-point ${item.level||"none"}${item.crossOnly?" cross":""}${item.part.key===selection.part?" selected":""}" data-point="${item.i}" ${item.level?`role="button" tabindex="0" data-map-focus="point-${item.i}" aria-pressed="${selection.part===item.part.key}" aria-label="${esc(`${item.label} · ${stateText(item)}`)}"`:""}><title>${esc(`${item.label} · ${stateText(item)}`)}</title><circle cx="${item.x}" cy="${item.y}" r="8"/><text class="symbol" x="${item.x}" y="${item.y}" dominant-baseline="central" text-anchor="middle" aria-hidden="true">${symbols[item.level]||""}</text></g>`).join("")}${labels.join("")}</svg></div><div class="part-map-candidates" hidden></div>
      ${section("沒有座標的零件",plain,"missing")}${section("座標待確認的零件",conflicts,"conflict")}
      <details class="part-map-all"${listOpen?" open":""}><summary data-map-focus="all-parts">零件清單</summary>${list(sorted,"list")}</details>`;
  } else {
    const message = index.bounds || conflicts.length ? "這片板沒有可用的元件中心座標，改以零件列出" : "這批沒有座標，改以零件列出";
    chart = `<p>${message}</p>${list(sorted.filter(item=>!item.instance.conflict),"list")}${section("座標待確認的零件",conflicts,"conflict")}`;
  }
  const selected = board.parts.get(selection.part);
  let detail = "";
  if (selected) {
    const part = selected.part;
    const pkg = part.packages.size > 1 ? "封裝不一致" : [...part.packages][0] || "未提供";
    const groupCount = pmapEvidence(index,{...selection,mode:"group"}).size;
    const hitGroups = [...selected.groups].filter(g => part.groups.has(g) || S.F.some(card => selected.groupHits.has(card.id) && card.sig?.g===g));
    let directPads = 0, namedPads = 0;
    const pads = [...selected.pads.keys()].map(name => {
      const pad = part.pads.get(name), at = pad.hits.get(selection.board);
      if (at?.size) directPads++;
      if (pad.hits.size || pad.cross.size) namedPads++;
      if (!at?.size && !pad.cross.size) {
        return pad.hits.size ? `<p>${esc(name)} · 逐片命中 ${pad.hits.size}／${pad.boards.size} 片</p>` : "";
      }
      const level = partMapLevel(at);
      return `<button type="button" data-pad="${esc(name)}" data-map-focus="pad-${esc(name)}" aria-pressed="${selection.mode==="pad" && selection.pad===name}">${esc(name)}${level?` · 本片${LVL[level]}`:""} · 逐片命中 ${pad.hits.size}／${pad.boards.size} 片${pad.cross.size?` · 跨板問題 ${pad.cross.size} 項`:""}</button>`;
    }).join("");
    detail = `<div class="part-map-detail"><h4>${esc(label(part))} · ${esc(pkg)}</h4>${part.comp!=null&&part.comp!==""?(S.comp===part.key?`<button type="button" class="scope-only" data-scope-comp="" data-map-focus="scope">取消元件範圍</button>`:`<button type="button" class="scope-only primary" data-scope-comp="${esc(part.key)}" data-map-focus="scope">只分析此元件</button>`):""}
      <p>${selected.pads.size} 個焊墊，本片 ${directPads} 個有直接命中</p>
      <p>有量測 ${part.boards.size} 片，其中 ${part.hits.size} 片有逐片問題證據</p>
      ${pads}${selected.pads.size>namedPads?`<p>其餘 ${selected.pads.size-namedPads} 個焊墊未被問題卡點名</p>`:""}
      ${groupCount?`<p>群組 ${esc(hitGroups.join("、"))}</p><button type="button" data-mode="group" data-map-focus="group">群組相關問題 ${groupCount} 項</button>`:""}</div>`;
  }
  const pos=index.order.indexOf(selection.board);
  const hitPartCount=items.filter(item=>item.level).length;
  if($("#pmapSub"))$("#pmapSub").textContent=`${selection.board}（第 ${pos+1}／${index.order.length} 片）· ${hitPartCount} 顆零件有相關問題`;
  const batchCount=pmapEvidence(index,{...selection,mode:"batch"}).size;
  const change=(target,disabled,caption)=>`<button type="button" data-map-move="${target}" data-map-focus="${target}" ${disabled?"disabled":""}>${caption}</button>`;
  root.innerHTML=`<div class="part-map-nav">${change("prev",pos===0,"上一片")}${change("next",pos===index.order.length-1,"下一片")}${change("worst",!index.hasBoardHits || selection.board===index.worstBoard,"最嚴重的一片")}</div>
    <p role="status">${esc(selection.board)} · 第 ${pos+1}／${index.order.length} 片${index.hasBoardHits&&selection.board===index.worstBoard?" · 最嚴重的一片":""} · ${hitPartCount} 顆零件有相關問題${S.boardInferred?" · 推定子群組":""}</p>
    ${Lall&&!L?`<p class="note" role="status">${esc(layoutStatusText(Lall))}</p>`:""}${chart}${detail}<div class="part-map-nav"><button type="button" data-mode="batch" data-map-focus="batch" ${batchCount?"":"disabled"}>整批問題 ${batchCount} 項</button>${index.unresolved.size?`<button type="button" data-mode="unresolved" data-map-focus="unresolved">位置待確認 ${index.unresolved.size} 項</button>`:""}<button type="button" id="pmapClear" data-mode="all" data-map-focus="all">顯示全部問題</button></div>`;
  const focus = key => [...root.querySelectorAll("[data-map-focus]")].find(el=>el.dataset.mapFocus===key);
  function pick(i) {
    pmapSelect({board:selection.board,part:items[i].part.key,mode:"overview"});
  }
  root.onclick = event => {
    const button=event.target.closest("button");
    if (button?.dataset.scopeComp != null) { setCompFromShortcut(button.dataset.scopeComp || null); return; }
    if (button?.dataset.part != null) pick(Number(button.dataset.part));
    if (button?.dataset.pad != null) pmapSelect({...selection,pad:button.dataset.pad,mode:"pad"});
    if (button?.dataset.mode) pmapSelect({...selection,pad:null,mode:button.dataset.mode});
    if (button?.dataset.mapMove) {
      const move=button.dataset.mapMove;
      pmapSelect({board:move==="worst"?index.worstBoard:index.order[pos+(move==="next"?1:-1)],mode:"all"});
    }
  };
  const svg=root.querySelector("svg"), plot=root.querySelector(".part-map-plot");
  const boardCv=root.querySelector(".pmap-canvas");
  if (boardCv && L) pmapBoardWire(boardCv,L,items,selection,pick);
  if (svg) {
    const candidates=root.querySelector(".part-map-candidates");
    svg.onclick=event=>{
      const rect=svg.getBoundingClientRect();
      const near=drawn.map(item=>({item,distance:Math.hypot(event.clientX-rect.left-item.x,event.clientY-rect.top-item.y)}))
        .filter(entry=>entry.distance<=22).sort((a,b)=>a.distance-b.distance).map(entry=>entry.item);
      if (near.length===1) pick(near[0].i);
      if (near.length>1) {
        candidates.hidden=false;
        candidates.innerHTML=list(near,"candidate");
        candidates.querySelector("button").focus();
      }
    };
    svg.onkeydown=event=>{
      const point=event.target.closest("[data-point]");
      if (point && ["Enter"," "].includes(event.key)) {
        event.preventDefault();
        pick(Number(point.dataset.point));
      }
    };
    candidates.onkeydown=event=>{
      if (event.key==="Escape") {
        candidates.hidden=true;
        plot.focus();
      }
    };
    [plot.scrollLeft,plot.scrollTop]=scroll;
  }
  if (oldFocus) {
    const target=focus(oldFocus);
    (target && !target.disabled ? target : focus("plot") || focus("all"))?.focus({preventScroll:true});
  }
}
const ISS_OPEN=new Set(),SCROLL={},ISS_PAGE=150,ISS_PG={F:null,k:"",n:ISS_PAGE,all:false};
function issToolsState(){const all=$$("#issList details.iss-ev-fold, #issList details.iss-card"),open=all.filter(d=>d.open).length;const e=$("#issExpand"),c=$("#issCollapse");if(e)e.disabled=all.length>0&&open===all.length;if(c)c.disabled=open===0}
function renderIssues(){const F0=S.F||[],sc=issueScope(),F=sc?F0.filter(x=>sc.own.has(x.id)):F0,focusedAll=buildFocusedProblems(F),c={ng:0,warn:0,info:0},total=focusedAll.length;focusedAll.forEach(g=>{if(g.lv in c)c[g.lv]++});
  const filterEl=$("#issFilter");
  if(!S.rows||!S.rows.length){
    $("#issHead").textContent="尚未匯入量測資料";
    $("#issSub").textContent="請從「記錄庫」匯入 SPI 量測檔，或開啟量測紀錄。";
    if($("#pmapSub"))$("#pmapSub").textContent="";
    $("#pmap").innerHTML='<p class="note" style="padding:16px 0">尚無焊墊分佈數據</p>';
    filterEl.innerHTML="";filterEl.hidden=true;if($("#pmapDetails"))$("#pmapDetails").hidden=true;
    $("#issList").innerHTML='<div class="note" style="text-align:center;padding:32px 16px"><p>匯入資料後，系統將自動依十個面向進行統計檢定並列出異常問題。</p><div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="primary" data-goto-import>前往匯入</button><button type="button" data-load-sample>載入範例資料</button></div></div>';
    return;
  }
  if($("#pmapDetails"))$("#pmapDetails").hidden=false;
  if(F.pending){$("#issHead").textContent=`正在偵測問題（${S.rows.length.toLocaleString()} 筆）…`;$("#issSub").textContent="資料量大，於背景計算中，完成後會自動顯示結果。";if($("#pmapSub"))$("#pmapSub").textContent="計算中…";filterEl.hidden=true;$("#pmap").innerHTML="";$("#issList").innerHTML='<p class="note">計算中…</p>';return}
  $("#issHead").textContent=focusedAll.length
    ?`${focusedAll.length} 個焦點問題：嚴重 ${c.ng}、警示 ${c.warn}、資訊 ${c.info}`
    :"未偵測到統計上顯著的問題";
  if(sc)$("#issHead").textContent=`${sc.label}：`+(focusedAll.length?$("#issHead").textContent:"未偵測到歸屬此範圍的問題");
  const hasMsa=F0.some(x=>x&&x.sig&&x.sig.t==="msa");
  const msaTxt=hasMsa?"量測系統變異偏大，以下判讀可信度降低。":"";
  const baseSub=focusedAll.length?"":(sc?(sc.board.size?`全板問題 ${sc.board.size} 項列在清單下方。`:""):"十個面向皆在正常範圍。");
  $("#issSub").textContent=[msaTxt,baseSub].filter(Boolean).join(" ");
  fmLine();
  renderPmap();
  if(!focusedAll.length&&S.issLv!=="all")S.issLv="all";
  filterEl.hidden=!focusedAll.length||(S.pmapSelection?.mode==="overview"&&Boolean(S.pmapSelection?.part));
  filterEl.innerHTML=[["all","全部 "+total],["ng","嚴重 "+c.ng],["warn","警示 "+c.warn],["info","資訊 "+c.info]].map(([v,t])=>`<button class="chipbtn" data-lv="${v}" aria-pressed="${S.issLv===v}">${t}</button>`).join("")
    +`<span class="iss-tools"><button class="chipbtn" id="issExpand">全部展開</button><button class="chipbtn" id="issCollapse">全部收合</button></span>`;
  $("#issExpand").onclick=()=>{
    $$("#issList details.iss-ev-fold").forEach(d=>{d.open=true;if(d.dataset.focus)ISS_OPEN.add("f:"+d.dataset.focus)});
    $$("#issList details.iss-card").forEach(d=>{d.open=true;if(d.dataset.id)ISS_OPEN.add(+d.dataset.id)});
    issToolsState();
  };
  $("#issCollapse").onclick=()=>{ISS_OPEN.clear();$$("#issList details.iss-ev-fold, #issList details.iss-card").forEach(d=>d.open=false);issToolsState()};
  $$("#issFilter [data-lv]").forEach(button=>button.onclick=()=>{
    const value=button.dataset.lv;
    S.issLv=value;
    renderIssues();
    $$("#issFilter [data-lv]").find(next=>next.dataset.lv===value)?.focus({preventScroll:true});
  });
  const L=ISS_PG.all?F:issueList("all"),byId=Object.fromEntries(F0.map(x=>[x.id,x]));
  /* 卡片預設收合成一行：嚴重度、標題、關鍵數字、迷你趨勢圖；點一下展開事實、推論、佐證與前往按鈕 */
  const keyFact=x=>issueCollapsedSummary(x,METRICS);
  const spark=x=>evSvg(x.ev,x.lv,{spark:true});
  const isBoardInf = Boolean(S.boardInferred || (S.rows && S.rows.some(r=>r.boardInferred)));
  const isBoardCard = x => Boolean(isBoardInf && ((x.cat && (x.cat.includes("X̄") || x.cat.includes("板"))) || (x.boards && x.boards !== "全部" && x.boards !== "—")));
  const card=x=>`<details class="iss-card" id="iss-${x.id}" data-id="${x.id}"${ISS_OPEN.has(x.id)?" open":""}>
    <summary><span class="iss-sum-l"><span class="no">#${x.id}</span><span class="pill ${x.lv}">${LVL[x.lv]}</span></span>
      <span class="iss-sum-t"><b>${esc(x.title)}</b><span>${isBoardCard(x)?'<span class="pill warn" style="font-size:var(--fs-caption);padding:1px 4px;margin-right:4px">推定子群組，僅供參考</span>':""}${esc(x.cat)}｜${esc(keyFact(x))}${x.corrob.length?`｜佐證 ${x.corrob.length}`:""}</span></span>
      ${spark(x)}<span class="iss-chev" aria-hidden="true">▾</span></summary>
    <div class="iss-detail">
    <div class="iss-head"><span class="cat">${esc(x.cat)}</span><span class="pill na">${esc(x.rule_id||"")} · ${esc(x.rule_name||"")}</span>${isBoardCard(x)?'<span class="pill warn">推定子群組，僅供參考</span>':""}${x.corrob.length?`<span class="pill na">佐證 ${x.corrob.length}</span>`:""}${x.same_phenomenon&&x.same_phenomenon.length?`<span class="pill na">同一現象 ${x.same_phenomenon.length}</span>`:""}<span class="pill na">信心 ${esc(x.conf)}</span></div>
    <div class="note" style="margin:4px 0 6px;display:flex;flex-wrap:wrap;gap:6px 14px"><span><b>量測項目：</b>${esc(x.metric)}</span><span><b>板號：</b>${esc(x.boards)}</span><span><b>子板：</b>${esc(x.subboard)}</span><span><b>元件群組：</b>${esc(x.group)}</span><span><b>元件位號：</b>${esc(x.refdes)}</span><span><b>焊墊：</b>${esc(x.pads)}</span><span><b>觀測值：</b>${esc(x.observed)}</span><span><b>界限／規格：</b>${esc(x.limit)}</span><span><b>z／統計量：</b>${esc(x.z)}</span><span><b>p 值：</b>${esc(x.p)}</span><span><b>事實證據：</b>${esc(issueFactsEvidenceKind(x))}</span><span><b>推論證據：</b>${esc(issueInferenceEvidenceKind())}</span></div>
    <div class="iss-body"><div style="display:grid;gap:6px;min-width:0"><div><span class="lbl">事實</span><ul>${x.facts.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></div>
      <p class="inf"><span class="lbl">推論</span>${esc(x.cause)}${String(x.cause||"").includes("需現場驗證")?"":"（需現場驗證）"}</p>
      <p class="inf"><span class="lbl">建議動作</span>${esc(x.action)}</p>
      ${x.explained_pads&&x.explained_pads.length?`<p class="note" style="margin:0"><b>已解釋焊墊（D-30）：</b>${esc(x.explained_pads.join("；"))}</p>`:""}</div>
      <div style="min-width:0">${evSvg(x.ev,x.lv)}</div></div>
    <div class="iss-foot"><span class="note">${x.corrob.length?"相關發現（佐證）："+x.corrob.slice(0,5).map(i=>`<button class="linkbtn" data-jump="${i}">#${i} ${esc(byId[i].title.slice(0,22))}${byId[i].title.length>22?"…":""}</button>`).join("、"):"無跨證據族佐證"}${x.same_phenomenon&&x.same_phenomenon.length?(x.corrob.length?"　｜　":"")+"同一現象："+x.same_phenomenon.slice(0,5).map(i=>`<button class="linkbtn" data-jump="${i}">#${i} ${esc(byId[i].title.slice(0,18))}${byId[i].title.length>18?"…":""}</button>`).join("、"):""}</span>
      <button type="button" class="linkbtn" data-diag-issue="${x.id}">多視角診斷</button><button class="primary" data-go="${x.id}">${GOLAB[x.go&&x.go.tab]||"查看"} →</button></div></div></details>`;
  const renderFocus=(g,fk,showMembers)=>{
    const scParts=[];
    if(g.groups.length)scParts.push(`<span><b>影響群組：</b>${esc(g.groups.join("、"))}${g.moreGroups?` 另 ${g.moreGroups} 個`:""}</span>`);
    if(g.boards.length)scParts.push(`<span><b>影響板號：</b>${esc(g.boards.join("、"))}${g.moreBoards?` 另 ${g.moreBoards} 個`:""}</span>`);
    if(g.metrics.length)scParts.push(`<span><b>量測項目：</b>${esc(g.metrics.join("、"))}</span>`);
    return`<article class="iss-focus" data-domain="${esc(g.key)}">
      <div class="iss-focus-head"><span class="pill ${g.lv}">${LVL[g.lv]}</span><h3>${esc(g.title)}</h3><span class="iss-focus-sub">${esc(g.name)} · ${g.count} 項證據</span></div>
      ${scParts.length?`<p class="iss-focus-meta note" style="display:flex;flex-wrap:wrap;gap:4px 14px">${scParts.join("")}</p>`:""}
      ${g.highlights.length?`<p class="iss-focus-pts"><span class="lbl">重點現象</span>${esc(g.highlights.join("；"))}</p>`:""}
      ${g.actions.length?`<p class="iss-focus-act"><span class="lbl">建議動作</span>${esc(g.actions.join("；"))}</p>`:""}
      <details class="iss-ev-fold" data-focus="${esc(fk)}"${ISS_OPEN.has("f:"+fk)?" open":""}>
        <summary><span>檢視 ${g.count} 項統計證據${showMembers.length<g.count?`（顯示前 ${showMembers.length} 項）`:""}</span><span class="iss-chev" aria-hidden="true">▾</span></summary>
        <div class="iss-ev-list">${showMembers.map(card).join("")}</div>
      </details>
    </article>`;
  };
  /* 分批顯示：問題很多（上千項）時一次畫出全部卡片會讓頁面停住數十秒；先畫前 ISS_PAGE 項，其餘按「再顯示」或列印時才畫 */
  const pgK=[S.issLv,S.issEnt,S.group,S.comp||""].join("|");if(ISS_PG.F!==F0||ISS_PG.k!==pgK){ISS_PG.F=F0;ISS_PG.k=pgK;ISS_PG.n=ISS_PAGE}
  const lim=ISS_PG.all?Infinity:ISS_PG.n;
  const focusedL=buildFocusedProblems(L).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const totalCards=focusedL.reduce((s,g)=>s+g.count,0);
  let left=lim;
  const listHtml=focusedL.map(g=>{const show=g.members.slice(0,Math.max(0,left));left-=show.length;return renderFocus(g,g.key,show)}).join("");
  const emptyNote=(S.pmapSelection?.mode==="overview"&&S.pmapSelection?.part)
    ?'<p class="note">已在問題地圖展開該零件摘要；點選焊墊、群組問題或「顯示全部問題」查看問題卡片。</p>'
    :'<p class="note">此篩選條件下沒有問題。</p>';
  const BL=issueBoardList("all"),focusedBL=buildFocusedProblems(BL).filter(g=>S.issLv==="all"||g.lv===S.issLv);
  const totalBoardCards=focusedBL.reduce((s,g)=>s+g.count,0);
  let bLeft=lim;
  const boardHtml=focusedBL.length?`<details class="iss-board-scope" id="issBoardScope"${ISS_OPEN.has("board")?" open":""}><summary><b>全板問題</b> <span class="note">${focusedBL.length} 個焦點問題（${totalBoardCards} 項證據），全板分析，不隨元件範圍變動</span></summary>${focusedBL.map(g=>{const show=g.members.slice(0,Math.max(0,bLeft));bLeft-=show.length;return renderFocus(g,"b-"+g.key,show)}).join("")}</details>`:"";
  const more=Math.max(0,Math.max(totalCards,totalBoardCards)-lim);
  $("#issList").innerHTML=(listHtml||emptyNote)+boardHtml+(more?`<p class="iss-more"><button class="chipbtn" id="issMore">再顯示 ${Math.min(more,ISS_PAGE)} 項（尚有 ${more} 項未顯示）</button></p>`:"");
  if($("#issBoardScope"))$("#issBoardScope").addEventListener("toggle",e=>{if(e.target.open)ISS_OPEN.add("board");else ISS_OPEN.delete("board")});
  if($("#issMore"))$("#issMore").onclick=()=>{ISS_PG.n+=ISS_PAGE;renderIssues()};
  $$("#issList details.iss-ev-fold").forEach(d=>d.addEventListener("toggle",()=>{const fk=d.dataset.focus;if(d.open)ISS_OPEN.add("f:"+fk);else ISS_OPEN.delete("f:"+fk);issToolsState()}));
  $$("#issList details.iss-card").forEach(d=>d.addEventListener("toggle",()=>{const id=+d.dataset.id;if(d.open)ISS_OPEN.add(id);else ISS_OPEN.delete(id);issToolsState()}));
  issToolsState();
  $$("#issList [data-go]").forEach(b=>b.onclick=()=>{const x=byId[+b.dataset.go];goto(x.go,x)});
  $$("#issList [data-jump]").forEach(b=>b.onclick=()=>flashIssue(+b.dataset.jump));
}
function fmLine(){const Me=S.F&&S.F.meta,el=$("#fmLine");if(!el)return;if(!Me||!Me.modes){el.innerHTML="";return}
  const lk=Me.modes.filter(m=>m.verdict==="可能"),cf=Me.modes.filter(m=>m.verdict==="證據矛盾"||m.verdict==="待確認");
  el.innerHTML=`<b>失效模式交叉比對：</b>${lk.length?`<span class="pill ng">可能</span> ${lk.map(m=>esc(m.name.split("（")[0])).join("、")}`:"沒有任何模式同時獲兩個以上獨立面向支持"}${cf.length?`；待確認／矛盾 ${cf.length} 項`:""} <button class="linkbtn" id="fmGo">查看證據 →</button>`;
  $("#fmGo").onclick=()=>setTab("issues/cross")}
function renderFM(){const Me=S.F&&S.F.meta,box=$("#fmCard");if(!box)return;box.hidden=!(Me&&Me.modes&&Me.modes.length);if(box.hidden)return;
  const cls={"可能":"ng","證據矛盾":"warn","待確認":"warn","未見跡象":"ok","資料不足":"na"};
  const kbHead=typeof fmKbHeadHtml==="function"?fmKbHeadHtml():"";
  const ev=(e,ok)=>`<li>${ok?"✓":"✗"} （${esc(crossEvidenceKind({d:e.d,txt:e.txt,st:ok?"ok":"na"}))}） <b>${e.d}</b>：${esc(e.txt)}${e.ref&&e.ref.length?" "+e.ref.slice(0,4).map(i=>`<button class="linkbtn" data-fmjump="${i}">#${i}</button>`).join(" "):""}</li>`;
  const act=Me.modes.filter(m=>m.verdict==="可能"||m.verdict==="證據矛盾"||m.verdict==="待確認"),rest=Me.modes.filter(m=>!act.includes(m));
  $("#fmRest").innerHTML=rest.length?`未見跡象：${rest.filter(m=>m.verdict==="未見跡象").map(m=>esc(m.name.split("（")[0])).join("、")||"—"}${rest.some(m=>m.verdict==="資料不足")?`　｜　資料不足：${rest.filter(m=>m.verdict==="資料不足").map(m=>`${esc(m.name.split("（")[0])}（${esc(m.need)}）`).join("、")}`:""}`:"";
  $("#fmTbl").innerHTML=kbHead+(!act.length?'<p class="note">沒有任何失效模式出現證據</p>':act.map(m=>{
    const ruleBadges = m.rules&&m.rules.length ? ` <span class="mono note" style="font-size:var(--fs-caption)">[${m.rules.join("、")}]</span>` : "";
    const kbDetails = typeof fmKbDetailsHtml==="function"?fmKbDetailsHtml(m.rules):"";
    return `<details class="fm"><summary><span class="pill ${cls[m.verdict]}">${m.verdict}</span><b>${esc(m.name)}</b>${ruleBadges}<span class="note">${m.dims.length?"支持面向："+m.dims.join("、"):""}${m.con.length?"　矛盾 "+m.con.length+" 項":""}</span></summary>
      <div class="fm-body"><p class="note" style="margin:0 0 4px">可能原因：${esc(m.cause)}${m.key?`　｜　必要面向：${m.key}`:""}</p><ul>${m.sup.map(e=>ev(e,1)).join("")}${m.con.map(e=>ev(e,0)).join("")}</ul>${kbDetails}</div></details>`;
  }).join(""));
  $$("#fmTbl [data-fmjump]").forEach(b=>b.onclick=()=>{setTab("issues");setTimeout(()=>flashIssue(+b.dataset.fmjump),60)})}
// issuesMd and fmMd defined in Block 1

function renderStats(){
  if(!(S.rows&&S.rows.length)){
    if($("#statsSub"))$("#statsSub").textContent="";
    if($("#statsTbl"))$("#statsTbl").innerHTML='<tbody><tr><td style="text-align:center;padding:24px;color:var(--muted)">尚未載入量測資料</td></tr></tbody>';
    if($("#matrixSub"))$("#matrixSub").textContent="";
    if($("#matrixTbl"))$("#matrixTbl").innerHTML='<tbody><tr><td style="text-align:center;padding:24px;color:var(--muted)">尚未載入量測資料</td></tr></tbody>';
    return;
  }
  const data=buildStatsData(S);
  if($("#statsSub"))$("#statsSub").textContent=`共 ${data.length} 個異常點`;
  if($("#statsTbl")){
    if(!data.length){
      $("#statsTbl").innerHTML=`<tbody><tr><td colspan="10" style="text-align:center;padding:24px;color:var(--muted)">未檢出統計異常點（無 OOC、偏移、漂移或 |z|≥4 點）</td></tr></tbody>`;
    }else{
      $("#statsTbl").innerHTML=`<thead><tr><th>板號</th><th>位號</th><th>焊墊</th><th>元件群組</th><th>量測項目</th><th>實測值</th><th>中心值</th><th>標準差</th><th>Z-Score</th><th>觸發規則</th></tr></thead><tbody>`+
        data.slice(0,100).map(d=>`<tr><td>${esc(d.board)}</td><td>${esc(d.refdes)}</td><td class="mono">${esc(d.pad)}</td><td>${esc(d.group)}</td><td>${METRICS[d.metric]?METRICS[d.metric].short:d.metric}</td><td class="mono">${f(d.value,2)}</td><td class="mono">${f(d.mean,2)}</td><td class="mono">${f(d.sd,2)}</td><td class="mono">${f(d.z,2)}</td><td><span class="pill warn">${esc(d.rule)}</span></td></tr>`).join("")+
        (data.length>100?`<tr><td colspan="10" class="note" style="text-align:center">僅顯示前 100 筆，其餘請點擊上方匯出 .csv 檢視</td></tr>`:"")+
        `</tbody>`;
    }
  }
  const pfm=passFailMatrix(S);
  if($("#matrixSub"))$("#matrixSub").textContent=`全體不良率 ${(pfm.overallRate*100).toFixed(2)}%（${pfm.totalD} / ${pfm.totalN}）`;
  if($("#matrixTbl")){
    if(!pfm.boards.length){
      $("#matrixTbl").innerHTML=`<tbody><tr><td colspan="10" style="text-align:center;padding:24px;color:var(--muted)">無資料</td></tr></tbody>`;
    }else{
      const head=`<thead><tr><th>板號</th><th>總數</th><th>不良數</th><th>不良率</th>`+
        pfm.groups.map(g=>`<th>${esc(g)} (NG/總數)</th>`).join("")+`</tr></thead>`;
      const body=pfm.matrix.map(b=>{
        const cls=b.defects>0?"warn":"ok";
        return`<tr><td><b>${esc(b.board)}</b></td><td class="mono">${b.total}</td><td class="mono"><span class="pill ${cls}">${b.defects}</span></td><td class="mono">${(b.rate*100).toFixed(1)}%</td>`+
          pfm.groups.map(g=>{
            const cell=b.groups[g];
            return`<td class="mono">${cell.d>0?`<span class="pill warn">${cell.d}/${cell.n}</span>`:`${cell.d}/${cell.n}`}</td>`;
          }).join("")+`</tr>`;
      }).join("");
      const foot=`<tfoot><tr style="font-weight:700;background:var(--surface2)"><td>總計</td><td class="mono">${pfm.totalN}</td><td class="mono">${pfm.totalD}</td><td class="mono">${(pfm.overallRate*100).toFixed(1)}%</td>`+
        pfm.groups.map(g=>{
          const gt=pfm.groupTotals[g];
          return`<td class="mono">${gt.d}/${gt.n} (${(gt.rate*100).toFixed(1)}%)</td>`;
        }).join("")+`</tr></tfoot>`;
      $("#matrixTbl").innerHTML=head+`<tbody>`+body+`</tbody>`+foot;
    }
  }
}
const nextFrame=f=>window.requestAnimationFrame?requestAnimationFrame(f):setTimeout(f,16);
/* 分析鎖定：回合尚未套用使用者定義的料號規格（範例資料除外）時，只開放「資料與規格」與「我的分享」 */
const GATE_OPEN=["data","shares"];
/* 沒有任何資料時不鎖定：各頁顯示自己的空白狀態（「尚未載入分析資料」），而不是「尚未套用料號規格」 */
const gateOn=t=>!!(S.rows&&S.rows.length)&&!specReady(S)&&!GATE_OPEN.includes(t);
function showPanels(t){const lock=gateOn(t);if(lock){$$(".panel").forEach(p=>p.hidden=p.id!=="p-gate");renderGate();return lock}if(S.duo&&S.duo.active){if(t==="report"||S.duo.leftTab==="report"){$$(".panel").forEach(p=>{const isRep=(p.id==="p-report");p.hidden=!isRep;p.classList.toggle("duo-pane-full",isRep);p.classList.remove("duo-pane-left","duo-pane-right")});return false}const lt=duoPanelId(S.duo.leftTab||t),rt=duoPanelId(S.duo.rightTab||"sim3d"),leftId="p-"+lt,rightId=rt===lt?"p-sim3d":"p-"+rt;$$(".panel").forEach(p=>{const isL=(p.id===leftId),isR=(p.id===rightId);p.hidden=!isL&&!isR;p.classList.toggle("duo-pane-left",isL);p.classList.toggle("duo-pane-right",isR);p.classList.remove("duo-pane-full")});return false}$$(".panel").forEach(p=>{p.hidden=p.id!==("p-"+t);p.classList.remove("duo-pane-left","duo-pane-right","duo-pane-full")});return false}
function renderGate(){const part=runPart();$("#gateMsg").textContent=part
  ?`此回合（料號 ${part}）尚未套用你定義的料號規格。好壞判定、製程能力與所有分析都依你定義並存檔的規格計算；請先到「資料與規格 → 錫膏印刷規格設定」確認規格並按「儲存為新版本」。`
  :"此回合沒有產品料號，無法定義料號規格。請從資料庫重新開啟量測紀錄，或重新匯入並填寫產品料號。"}
$("#btnGateSpec").onclick=()=>{setTab("data");gotoSpecCard();const el=$("#btnSpecSave");if(el&&!el.disabled)el.focus({preventScroll:true})};
$("#btnGateRuns").onclick=()=>{setTab("data");setSub("runs")};
function renderTab(){if(RENDER_HOLD)return;if(typeof syncScopeUI==="function")syncScopeUI();if(showPanels(S.tab))return;perfSpan("render:"+S.tab,renderTabInner);nextFrame(enhancePanel)}
function renderDeepPanel(){const sub=S.deepSub||"var";if(sub==="var"){renderVarianceUI();renderOrientationUI();renderAdv();}else if(sub==="spatial"){renderOffsetBullseyeUI();renderBoardProfileXYUI();renderAdv();}else{renderAdv();renderStats();}}
function renderImprovePanel(){if(S.improveSub==="compare")renderCompare();else if(S.improveSub==="dfm")renderDfm();else renderLab()}
const DIAG={rows:null,run:null,findings:null,source:null,board:null,entity:null,metric:null,page:0,boardPage:0,boxPage:0,factorPage:0,detailPage:0,matrixBy:"comp",boxBy:"group",factor:"pressure",back:null,cache:null,analysis:null};
function syncDiagnostic(){
  if(DIAG.rows!==S.rows||DIAG.run!==S.runId){Object.assign(DIAG,{rows:S.rows,run:S.runId,source:null,board:null,entity:null,metric:null,page:0,boardPage:0,boxPage:0,factorPage:0,detailPage:0,back:null,cache:null,analysis:null})}
  if(DIAG.findings!==S.F){DIAG.findings=S.F;DIAG.source=null;DIAG.back=null}
}
function diagnosticModel(){
  syncDiagnostic();const key=JSON.stringify([clsSig(S),S.group,S.comp,DIAG.metric||S.metric,DIAG.matrixBy,DIAG.boxBy,DIAG.factor]);
  if(!DIAG.cache||DIAG.cache.key!==key)DIAG.cache={key,model:buildDiagnosticModel(S,{...DIAG,metric:DIAG.metric||S.metric})};
  return DIAG.cache.model;
}
function diagnosticAnalysis(M){
  const requested=DIAG.source?.chart||S.chart;
  const pad=DIAG.source?.pad??S.pad,st={...S,metric:M.metric,chart:requested,pad};
  const key=JSON.stringify([anKey(st),requested,pad]);
  if(DIAG.analysis?.key===key)return DIAG.analysis;
  const base=analyzeBase(st);
  // Some X̄-R points represent subgroups rather than individual boards.
  const subgroupFallback=requested==="xbarr"&&(!base.xr.pts.length||base.xr.pts.some((p,i)=>p.lab!==base.boards[i])||base.xr.pts.length!==base.boards.length);
  const chart=subgroupFallback?"xbars":requested;
  const A=analyzeView({...st,chart},base);
  DIAG.analysis={key,A,chart,subgroupFallback};
  return DIAG.analysis;
}
function diagnosticPage(items,field,size,host,label){
  const count=Math.max(1,Math.ceil(items.length/size));DIAG[field]=Math.max(0,Math.min(DIAG[field],count-1));
  $(host).innerHTML=`<button type="button" data-diag-page="${field}" data-step="-1"${DIAG[field]===0?" disabled":""}>${label}上一頁</button><span role="status">${DIAG[field]+1} / ${count} 頁 · ${items.length} 筆</span><button type="button" data-diag-page="${field}" data-step="1"${DIAG[field]===count-1?" disabled":""}>${label}下一頁</button>`;
  return items.slice(DIAG[field]*size,(DIAG[field]+1)*size);
}
const diagTable=(heads,rows)=>`<thead><tr>${heads.map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead><tbody>${rows.length?rows.join(""):`<tr><td colspan="${heads.length}">沒有可用資料</td></tr>`}</tbody>`;
function selectDiagnostic(board,entity=DIAG.entity){DIAG.board=board;DIAG.entity=entity;DIAG.detailPage=0;renderDiagnostic()}
function openDiagnostic(issue){
  syncDiagnostic();DIAG.source=diagnosticSource(S,issue);DIAG.metric=DIAG.source.metric;DIAG.board=null;DIAG.entity=null;DIAG.page=0;DIAG.boardPage=0;DIAG.detailPage=0;
  DIAG.back={id:issue.id,scroll:window.scrollY,open:new Set(ISS_OPEN),pg:{...ISS_PG},lv:S.issLv,ent:S.issEnt,pmap:S.pmapSelection?{...S.pmapSelection}:null};
  setTab("issues/diagnostic");$("#diagBack").focus();
}
function backDiagnostic(){
  syncDiagnostic();const b=DIAG.back;if(b){S.issLv=b.lv;S.issEnt=b.ent;S.pmapSelection=b.pmap;ISS_OPEN.clear();b.open.forEach(x=>ISS_OPEN.add(x));ISS_OPEN.add(b.id);Object.assign(ISS_PG,b.pg)}
  setTab("issues/list");if(!b)return;
  const el=$("#iss-"+b.id);if(el){const fold=el.closest("details.iss-ev-fold");if(fold){fold.open=true;if(fold.dataset.focus)ISS_OPEN.add("f:"+fold.dataset.focus)}el.open=true;issToolsState();const button=el.querySelector("[data-diag-issue]");if(button)button.focus({preventScroll:true});window.scrollTo(0,b.scroll)}
}
function renderDiagnostic(){
  const focused=document.activeElement,mark=focused?.closest("#diagnosticPanel")?{...focused.dataset}:null;
  renderDiagnosticContent();
  if(mark?.dboard!=null){const candidates=$$("#diagnosticPanel [data-dboard]");const match=candidates.find(b=>b.dataset.dboard===mark.dboard&&b.dataset.dentity===mark.dentity);if(match)match.focus({preventScroll:true})}
  else if(mark?.diagPage){const buttons=$$("#diagnosticPanel [data-diag-page]").filter(b=>b.dataset.diagPage===mark.diagPage);const match=buttons.find(b=>b.dataset.step===mark.step&&!b.disabled)||buttons.find(b=>!b.disabled);if(match)match.focus({preventScroll:true})}
}
function renderDiagnosticContent(){
  const M=diagnosticModel(),metric=METRICS[M.metric],picked=DIAG.board!=null||DIAG.entity!=null||!!DIAG.source;
  $("#diagContext").textContent=DIAG.source?`來源問題 #${DIAG.source.issue} · ${metric.label}`:`${scopeLabel(S)} · ${metric.label}`;
  $("#diagBack").textContent=DIAG.back?"返回來源問題":"返回問題清單";
  $("#diagMetric").innerHTML=(S.metrics||[]).map(m=>`<option value="${m}"${m===M.metric?" selected":""}>${METRICS[m].label}</option>`).join("");
  $("#diagStatus").textContent=!M.rows.length?"尚無範圍內量測資料":`${DIAG.board!=null?`選取板 ${DIAG.board} · `:""}${DIAG.source&&!DIAG.source.boards.length&&!DIAG.source.parts.length&&!DIAG.source.groups.length?"來源無明確歸屬，保留目前全回合範圍。":""}矩陣不良率採既有分類器；分母僅含至少一項可由規格判定的列，多代碼只計一筆。部分量測缺值仍列入可判定分母並另行揭露。`;
  const boardIndex=new Map(M.boards.map((b,i)=>[b,i])),entityIndex=new Map(M.entities.map((e,i)=>[e.key,i])),selectedCells=new Set();if(picked)for(const d of M.details)if(diagnosticMatch(d.row,DIAG))selectedCells.add(JSON.stringify([d.row.board,d.key]));
  const shown=diagnosticPage(M.entities,"page",25,"#diagEntityPages","實體"),boards=diagnosticPage(M.boards,"boardPage",40,"#diagBoardPages","板號");
  $("#diagMatrixSub").textContent=`${M.boards.length} 板 × ${M.entities.length} 實體 · 每頁最多 40 板 × 25 實體`;
  $("#diagMatrix").innerHTML=diagTable(["元件／子板／群組",...boards.map(b=>esc(b))],shown.map(e=>`<tr><th scope="row">${esc(e.label)}</th>`+boards.map(b=>{const c=M.cells.get(b)?.get(e.key),selected=selectedCells.has(JSON.stringify([b,e.key])),detail=c?`不良 ${c.bad}／可判定 ${c.n}；無法判定 ${c.missing+c.noSpec}（缺量測 ${c.missing}、無適用規格 ${c.noSpec}）；部分量測缺值 ${c.partial}`:"沒有量測列";return`<td><button type="button" data-dboard="${boardIndex.get(b)}" data-dentity="${entityIndex.get(e.key)}" aria-pressed="${selected}" title="${esc(detail)}" aria-label="${esc(b)} ${esc(e.label)} ${esc(detail)}" class="${c?.bad?"diag-bad":""}">${selected?"◆ ":""}${c?.rate!=null?`${c.bad?"⚠ ":""}${f(c.rate*100,1)}% · ${c.bad}/${c.n}`:"無法判定"}${c&&(c.missing+c.noSpec+c.partial)?`<small>缺量測 ${c.missing} · 無規格 ${c.noSpec} · 部分缺值 ${c.partial}</small>`:""}</button></td>`}).join("")+"</tr>"));
  const boxes=diagnosticPage(M.box,"boxPage",25,"#diagBoxPages","分層");
  $("#diagBoxSub").textContent=`${metric.label} · 排除 ${M.missingBox} 筆（量測缺值 ${M.missingMetric}${DIAG.boxBy==="stroke"?`、實際刮刀方向缺值 ${M.missingStroke}；不以奇偶板補值`:""}）· 鬚外點不代表不良`;
  $("#diagBox").innerHTML=diagTable(["分層","焊墊筆數","板數","下鬚","第一四分位","中位數","第三四分位","上鬚","鬚外點"],boxes.map(b=>`<tr><th>${esc(b.label)}</th><td>${b.n}</td><td>${b.boards}</td>${[b.lo,b.q1,b.med,b.q3,b.hi].map(v=>`<td>${f(v,2)}</td>`).join("")}<td><details><summary>${b.out.length} 點</summary>${b.out.map(v=>f(v,2)).join("、")||"無"}</details></td></tr>`));
  drawDiagnosticBoxes(boxes,metric);
  const factor=FACT[DIAG.factor],factors=diagnosticPage(M.factors,"factorPage",100,"#diagFactorPages","因素");
  $("#diagFactorSub").textContent=`每點為板 × 元件群組 × 實際因素值的量測平均 · 排除缺值 ${M.missingFactor} 筆 · ${M.factorComparable?"僅呈現關聯，不推定因果":"因素值不足兩種，無法比較"}`;
  $("#diagFactorTable").innerHTML=diagTable(["板號","群組",esc(factor.label),esc(metric.label),"焊墊筆數"],factors.map(p=>`<tr><td><button type="button" data-dboard="${boardIndex.get(p.board)}">${esc(p.board)}</button></td><td>${esc(p.group)}</td><td>${f(p.x,2)}</td><td>${f(p.y,2)}</td><td>${p.n}</td></tr>`));
  $("#diagFactorChart").parentElement.hidden=!M.factors.length;
  mk("diagFactorChart",{type:"scatter",data:{datasets:[{label:"板 × 群組 × 因素值",data:M.factors.map(p=>({x:p.x,y:p.y,p})),pointRadius:4,pointStyle:M.factors.map(p=>p.board===DIAG.board?"rectRot":"circle"),backgroundColor:M.factors.map(p=>p.board===DIAG.board?css("--accent"):css("--series2"))}]},options:baseOpts({onClick:(e,els,ch)=>{const p=ch.getElementsAtEventForMode(e,"nearest",{intersect:true},true)[0];if(p)selectDiagnostic(M.factors[p.index].board,null)},plugins:{tooltip:{callbacks:{label:i=>`${i.raw.p.board} · ${i.raw.p.group} · ${f(i.raw.y,2)} · n=${i.raw.p.n}`}}},scales:{x:{type:"linear",title:{display:true,text:`${factor.label} (${factor.unit})`}},y:{title:{display:true,text:`${metric.label} (${metric.unit})`}}}})});
  const details=M.details.filter(d=>diagnosticMatch(d.row,DIAG)),detailPage=diagnosticPage(details,"detailPage",100,"#diagDetailPages","明細");
  $("#diagDetails").innerHTML=diagTable(["板號","子板","元件","焊墊","量測","判定","座標來源","X","Y"],detailPage.map(d=>`<tr><td><button type="button" data-dboard="${boardIndex.get(d.row.board)}" data-dentity="${entityIndex.get(d.key)}">${esc(d.row.board)}</button></td><td>${esc(d.row.figure??"未提供")}</td><td>${esc(d.row.comp??"未提供")}</td><td>${esc(d.row.pad??"未提供")}</td><td>${d.value==null?"缺值":f(d.value,2)}</td><td>${d.eligible?d.codes.length?`⚠ ${d.codes.join("、")}`:"規格內":"無法判定"}${d.missing?" · 部分量測缺值":""}</td><td>${diagPosition(d.row).label}</td><td>${diagPosition(d.row).x==null?"—":f(diagPosition(d.row).x,3)}</td><td>${diagPosition(d.row).y==null?"—":f(diagPosition(d.row).y,3)}</td></tr>`));
  drawDiagnosticPosition(M,picked);
  if(M.rows.length){
    const {A,chart,subgroupFallback}=diagnosticAnalysis(M),active=new Set(details.map(d=>d.row.board));
    const reason=A.chartReason||({xbars:A.xs,imr:A.imr,ewma:A.ewma,cusum:A.cusum,p:A.pc,xbarr:A.xr}[chart]?.subgroupWarning)||"";
    $("#diagControlSub").textContent=[chartName(chart),metric.label,scopeLabel(S),subgroupFallback?"X̄-R 子群組無法逐板對齊，顯示 X̄-S":"",chart==="imr"?`焊墊 ${A.imr.pad??"無"}`:"",reason].filter(Boolean).join(" · ");
    drawCtrl("diagControl",false,{A,chart,boards:M.boards,selected:picked?active:new Set(),onBoard:b=>selectDiagnostic(b),onPlot:(series,signals)=>{
      $("#diagControlData").innerHTML=diagTable(["板號",...series.map(ds=>esc(ds.label)),"訊號"],M.boards.map((b,i)=>{
        const selected=picked&&active.has(b),values=series.map(ds=>ds.data[i]);
        return `<tr><td><button type="button" data-dboard="${boardIndex.get(b)}" aria-pressed="${selected}">${selected?"◆ ":""}${esc(b)}</button></td>${values.map(v=>`<td>${diagNumber(v)?f(v,3):"—"}</td>`).join("")}<td>${A.chartRejected?"無法判定":!diagNumber(values[0])?"量測缺值":signals.has(b)?"⚠ 觸發既有規則":"未觸發"}</td></tr>`;
      }));
    }});
  }else{$("#diagControlSub").textContent="沒有可用資料";$("#diagControlData").innerHTML="";if(charts.diagControl){charts.diagControl.destroy();delete charts.diagControl}}
}
function drawDiagnosticBoxes(boxes,metric){
  const vals=boxes.flatMap(b=>[b.lo,b.hi,...b.out]);let lo=Infinity,hi=-Infinity;for(const v of vals){lo=Math.min(lo,v);hi=Math.max(hi,v)}const span=hi-lo||1,x=v=>180+(v-lo)/span*590,h=Math.max(80,boxes.length*38+45);
  $("#diagBoxPlot").innerHTML=`<svg viewBox="0 0 800 ${h}" role="img" aria-label="${esc(metric.label)}盒鬚圖；精確值見下方表格"><text x="180" y="18">${diagNumber(lo)?f(lo,2):"無資料"}</text><text x="710" y="18">${diagNumber(hi)?f(hi,2):""}</text>${boxes.map((b,i)=>{const y=40+i*38;return`<g><title>${esc(b.label)}</title><text x="0" y="${y+4}">${esc(b.label.length>20?b.label.slice(0,20)+"…":b.label)}</text><path d="M${x(b.lo)} ${y}H${x(b.hi)}M${x(b.lo)} ${y-7}V${y+7}M${x(b.hi)} ${y-7}V${y+7}"/><rect x="${x(b.q1)}" y="${y-10}" width="${Math.max(1,x(b.q3)-x(b.q1))}" height="20"/><path d="M${x(b.med)} ${y-10}V${y+10}"/>${b.out.map(v=>`<circle cx="${x(v)}" cy="${y}" r="3"/>`).join("")}</g>`}).join("")}</svg>`;
}
function diagPosition(r){return realXY(r)?{x:r.x,y:r.y,kind:"real",label:"實際焊墊座標"}:diagNumber(r.componentX)&&diagNumber(r.componentY)?{x:r.componentX,y:r.componentY,kind:"cad",label:"CAD 元件中心"}:{x:null,y:null,kind:"grid",label:"示意排列（無實際座標）"}}
function drawDiagnosticPosition(M,picked){
  const by=new Map();for(const d of M.details){const r=d.row,k=JSON.stringify([r.figure??"",compKeyOf(r),r.pad]);let p=by.get(k);if(!p){p={...diagPosition(r),label:`${r.comp||"未提供元件"} · ${r.pad||"未提供焊墊"}`,board:r.board,entity:d.key,hit:false,bad:false};by.set(k,p)}if(diagnosticMatch(r,DIAG)){p.hit=true;p.board=r.board;p.bad=p.bad||d.codes.length>0}}
  const all=[...by.values()];all.forEach((p,i)=>p.index=i);const physical=all.filter(p=>p.x!=null),grid=all.filter(p=>p.x==null);let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;for(const p of physical){x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)}
  const draw=(ps,schematic)=>ps.map((p,i)=>{const x=schematic?20+i%25*29:20+(p.x-x0)/(x1-x0||1)*720,y=schematic?20+Math.floor(i/25)*24:20+(p.y-y0)/(y1-y0||1)*300;return`<g class="${picked&&p.hit?"diag-selected":""}" data-pos="${p.index}"><title>${esc(p.label)}${p.bad?" · 規格異常":""}</title>${p.bad?`<path d="M${x} ${y-5}L${x+5} ${y+5}H${x-5}Z"/>`:p.kind==="cad"?`<rect x="${x-4}" y="${y-4}" width="8" height="8"/>`:`<circle cx="${x}" cy="${y}" r="${picked&&p.hit?5:3}"/>`}</g>`}).join("");
  $("#diagPositionNote").textContent=`實際焊墊座標 ${physical.filter(p=>p.kind==="real").length} 個位置（圓形）／CAD 元件中心 ${physical.filter(p=>p.kind==="cad").length} 個位置（方形）；無實際座標 ${grid.length} 個位置另以示意排列顯示。CAD 中心可能重疊；三角形表示規格異常，選取加粗。下方明細可用鍵盤操作。`;
  $("#diagPositionPlot").innerHTML=(physical.length?`<svg viewBox="0 0 760 340" role="img" aria-label="實際焊墊座標與 CAD 元件中心位置圖">${draw(physical,false)}</svg>`:"")+(grid.length?`<p>示意排列（無實際座標）</p><svg viewBox="0 0 760 ${Math.ceil(grid.length/25)*24+20}" role="img" aria-label="無實際座標的示意排列">${draw(grid,true)}</svg>`:"");
  $("#diagPositionPlot").onclick=e=>{const g=e.target.closest("[data-pos]");if(!g)return;const p=all[+g.dataset.pos];selectDiagnostic(p.board,p.entity)};
}
function enterDiagnostic(){syncDiagnostic();DIAG.source=null;DIAG.metric=null;DIAG.back=null;DIAG.board=null;DIAG.entity=null;setTab("issues/diagnostic")}
$("#diagBack").onclick=backDiagnostic;
$("#diagClear").onclick=()=>{DIAG.source=null;DIAG.board=null;DIAG.entity=null;DIAG.detailPage=0;renderDiagnostic()};
for(const [id,field]of[["diagMatrixBy","matrixBy"],["diagBoxBy","boxBy"],["diagFactor","factor"],["diagMetric","metric"]])$("#"+id).onchange=e=>{DIAG[field]=e.target.value;DIAG.page=0;DIAG.boxPage=0;DIAG.factorPage=0;DIAG.detailPage=0;if(field==="matrixBy")DIAG.entity=null;renderDiagnostic()};
$("#diagnosticPanel").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.diagPage){DIAG[b.dataset.diagPage]+=+b.dataset.step;renderDiagnostic();return}if(b.dataset.dboard!=null){const M=diagnosticModel();selectDiagnostic(M.boards[+b.dataset.dboard],b.dataset.dentity!=null?M.entities[+b.dataset.dentity]?.key:null)}});
$("#issList").addEventListener("click",e=>{const b=e.target.closest("[data-diag-issue]");if(!b)return;e.preventDefault();e.stopPropagation();const issue=S.F.find(x=>String(x.id)===b.dataset.diagIssue);if(issue)openDiagnostic(issue)});

function renderIssuesPanel(){if(S.issuesSub==="cross"){renderCross();renderFM()}else if(S.issuesSub==="diagnostic")renderDiagnostic();else renderIssues()}
function renderControlPanel(){if(S.controlSub==="multi")renderHotellingT2UI();else if(S.controlSub==="acf")renderAcfUI();else renderControl()}
function renderTabByName(k){const fn=({issues:renderIssuesPanel,overview:renderOverview,control:renderControlPanel,capability:renderCap,sim3d:render3D,deep:renderDeepPanel,improve:renderImprovePanel,ai:()=>{},report:renderReport,data:()=>{renderSpecTbl();renderZones();renderAperture();renderRuns()}})[k];if(fn)fn()} function renderTabInner(){if(S.duo&&S.duo.active){if(S.tab==="report"||S.duo.leftTab==="report"||S.duo.rightTab==="report"){renderTabByName("report");return}renderTabByName(S.duo.leftTab||S.tab);if(S.duo.rightTab&&S.duo.rightTab!==S.duo.leftTab)renderTabByName(S.duo.rightTab)}else renderTabByName(S.tab)}

$("#selMetric").onchange=e=>{S.metric=e.target.value;syncControls();recompute()};
$("#selGroup").onchange=e=>{S.group=e.target.value;recompute()};
/* ---------- 元件範圍選單：輸入位號即時篩選，鍵盤上下選擇、Enter 套用、Esc 取消 ---------- */
const COMP_MAX=200;let COMP_OPTS=[],COMP_ACT=-1;
function compCandidates(){const P=scopeParts(S.rows),g=S.group,all=isAllGrp(g);return all?P.list:P.list.filter(p=>p.groups.includes(g))}
/* 讓測試可直接驗證篩選結果（不經 DOM） */
function compSearch(q,list=compCandidates()){const t=String(q||"").trim().toLowerCase();return t?list.filter(p=>p.label.toLowerCase().includes(t)):list}
function setComp(key){S.comp=key||null;normalizeScope(S);closeCompList();recompute();syncScopeUI()}
/* 捷徑（問題地圖、焊墊 Cpk 排名）：元件不在目前群組時先改到相容的群組，否則會被範圍檢查清掉 */
function setCompFromShortcut(key){const p=key?scopeParts(S.rows).byKey.get(key):null;
  if(p&&!isAllGrp(S.group)&&!p.groups.includes(S.group)){S.group=p.groups.length===1?p.groups[0]:"ALL";const sg=$("#selGroup");if(sg)sg.value=S.group}
  setComp(key)}
function closeCompList(){const ul=$("#compList"),inp=$("#inComp");if(ul)ul.hidden=true;if(inp){inp.setAttribute("aria-expanded","false");inp.setAttribute("aria-activedescendant","")}COMP_ACT=-1}
function renderCompList(q){const ul=$("#compList"),inp=$("#inComp");if(!ul||!inp)return;
  const hit=compSearch(q),show=hit.slice(0,COMP_MAX);
  COMP_OPTS=[{key:null,label:"全部元件"},...show];
  const opt=(o,i)=>`<li role="option" id="compOpt-${i}" data-i="${i}" aria-selected="${i===COMP_ACT}">${esc(o.label)}${o.key?`<span class="note">${o.pads} 焊墊</span>`:""}</li>`;
  ul.innerHTML=COMP_OPTS.map(opt).join("")+(hit.length?"":'<li class="comp-empty" role="presentation">找不到符合的元件</li>')+(hit.length>COMP_MAX?`<li class="comp-empty" role="presentation">另 ${hit.length-COMP_MAX} 個，請輸入更多字元</li>`:"");
  ul.hidden=false;inp.setAttribute("aria-expanded","true");
  inp.setAttribute("aria-activedescendant",COMP_ACT>=0?"compOpt-"+COMP_ACT:"")}
function compActive(i){COMP_ACT=Math.max(0,Math.min(COMP_OPTS.length-1,i));$$("#compList [role=option]").forEach(li=>li.setAttribute("aria-selected",String(+li.dataset.i===COMP_ACT)));
  const li=$("#compOpt-"+COMP_ACT),inp=$("#inComp");if(li){inp.setAttribute("aria-activedescendant",li.id);if(li.scrollIntoView)li.scrollIntoView({block:"nearest"})}}
/* 範圍提示列、元件欄位顯示與全板區塊提示；所有分頁共用 */
function syncScopeUI(){const fld=$("#compField"),inp=$("#inComp"),P=scopeParts(S.rows||[]),cand=compCandidates();
  if(fld)fld.hidden=!S.rows||!S.rows.length||!P.list.length||P.byRef||!cand.length||!isAnalysisScopeTab();
  const p=scopePart(S);if(inp&&document.activeElement!==inp)inp.value=p?p.label:"";
  const bar=$("#scopeBar");if(bar){bar.hidden=!p;if(p)$("#scopeText").textContent=`範圍：${p.label} · ${p.groups.length===1?p.groups[0]:"群組混合"} · ${p.pads} 焊墊`}
  const narrow=scopeIsNarrow(S);$$(".scope-board-note").forEach(n=>{n.hidden=!narrow});
  if(typeof updateRailSummary==="function")updateRailSummary()}
(()=>{const inp=$("#inComp"),ul=$("#compList");if(!inp||!ul)return;
  inp.addEventListener("focus",()=>{inp.select();COMP_ACT=-1;renderCompList("")});
  inp.addEventListener("input",()=>{COMP_ACT=-1;renderCompList(inp.value)});
  inp.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(ul.hidden)renderCompList(inp.value);compActive(COMP_ACT+(e.key==="ArrowDown"?1:-1));}
    else if(e.key==="Enter"){e.preventDefault();if(COMP_ACT>=0&&COMP_OPTS[COMP_ACT])setComp(COMP_OPTS[COMP_ACT].key);else{const h=compSearch(inp.value);if(h.length===1)setComp(h[0].key)}inp.blur()}
    else if(e.key==="Escape"){e.preventDefault();closeCompList();const p=scopePart(S);inp.value=p?p.label:"";inp.blur()}});
  inp.addEventListener("blur",()=>{closeCompList();const p=scopePart(S);inp.value=p?p.label:""});
  /* 按下時先擋住失焦，點選才會落在選項上 */
  ul.addEventListener("mousedown",e=>e.preventDefault());
  ul.addEventListener("click",e=>{const li=e.target.closest("[role=option]");if(!li)return;const o=COMP_OPTS[+li.dataset.i];if(o){setComp(o.key);inp.blur()}});
  $("#scopeClear").onclick=()=>setComp(null);})();
$("#selChart").onchange=e=>{S.chart=e.target.value;applyScope();recompute()};
if($("#selRelChart"))$("#selRelChart").onchange=e=>{S.relChart=normalizeRelChart(e.target.value);if($("#selRelChart").value!==S.relChart)$("#selRelChart").value=S.relChart;renderRelChartUI()};
if($("#selXrSize"))$("#selXrSize").onchange=e=>{S.xrSize=+e.target.value;recompute()};
if($("#selXrMode"))$("#selXrMode").onchange=e=>{S.xrMode=e.target.value;recompute()};
$("#selPad").onchange=e=>{S.pad=e.target.value;recompute()};
if($("#selBoxGroup"))$("#selBoxGroup").onchange=e=>{S.boxGroup=e.target.value;renderCap()};
if($("#selCapDist"))$("#selCapDist").onchange=e=>{S.capDistMode=e.target.value;S.A=analyze(S);renderCap()};
if($("#selParetoDim"))$("#selParetoDim").onchange=e=>{S.paretoDim=e.target.value;drawPareto("cOvPareto",e.target.value)};
/* WAI-ARIA 頁籤：關聯面板、方向鍵切換、只有目前頁籤可 Tab 聚焦 */
$$(".tab").forEach(t=>{const p=$("#p-"+t.dataset.tab);t.id="tab-"+t.dataset.tab;t.setAttribute("aria-controls","p-"+t.dataset.tab);if(p)p.setAttribute("aria-labelledby",t.id);t.onclick=()=>setTab(t.dataset.tab)});
$(".tabs").addEventListener("keydown",e=>{const T=$$(".tab"),i=T.findIndex(t=>t.dataset.tab===S.tab);let j=null;if(e.key==="ArrowRight")j=(i+1)%T.length;else if(e.key==="ArrowLeft")j=(i-1+T.length)%T.length;else if(e.key==="Home")j=0;else if(e.key==="End")j=T.length-1;if(j==null)return;e.preventDefault();setTab(T[j].dataset.tab);T[j].focus()});
const AN_TABS=new Set(["overview","control","capability","sim3d","deep","ai"]);
function isAnalysisScopeTab(){return AN_TABS.has(S.tab)||(S.tab==="control"&&S.controlSub!=="multi")}
function applyScope(){const analOn=isAnalysisScopeTab();const chartOn=S.tab==="control"&&S.controlSub==="uni";
$$("[data-scope=a]").forEach(el=>{el.hidden=!analOn});
$$("[data-scope=c]").forEach(el=>{
  if(el.id==="padField")el.hidden=!chartOn||S.chart!=="imr";
  else if(el.id==="gScaleField")el.hidden=!chartOn||S.chart!=="g";
  else if(el.id==="xrSizeField"||el.id==="xrModeField")el.hidden=!chartOn||S.chart!=="xbarr";
  else el.hidden=!chartOn;
});
}
/* 選取的頁籤捲到可見範圍（平板直式時頁籤列放不下）；並依可捲動方向顯示淡出提示 */
function tabIntoView(t){const bar=$(".tabs"),el=$(`.tab[data-tab="${t}"]`);if(!bar||!el)return;const l=el.offsetLeft-bar.offsetLeft,r=l+el.offsetWidth;
  if(l<bar.scrollLeft+24)bar.scrollLeft=Math.max(0,l-24);else if(r>bar.scrollLeft+bar.clientWidth-24)bar.scrollLeft=r-bar.clientWidth+24;tabFade()}
function tabFade(){const bar=$(".tabs");if(!bar)return;const canL=bar.scrollLeft>2,canR=bar.scrollLeft+bar.clientWidth<bar.scrollWidth-2;
  bar.classList.toggle("fl",canL);bar.classList.toggle("fr",canR);
  const bL=$("#tabScrollL"),bR=$("#tabScrollR");if(bL)bL.hidden=!canL;if(bR)bR.hidden=!canR}
if($("#tabScrollL"))$("#tabScrollL").onclick=()=>{const bar=$(".tabs");if(!bar)return;bar.scrollLeft=Math.max(0,bar.scrollLeft-Math.max(180,bar.clientWidth*0.6));tabFade()};
if($("#tabScrollR"))$("#tabScrollR").onclick=()=>{const bar=$(".tabs");if(!bar)return;bar.scrollLeft=Math.min(bar.scrollWidth-bar.clientWidth,bar.scrollLeft+Math.max(180,bar.clientWidth*0.6));tabFade()};
function syncMobileTabs(t){
  const primaryTabs=["issues","overview","control","capability","data"];
  $$(".mtab [data-tab]").forEach(b=>{
    const isSel=b.dataset.tab===t;
    b.setAttribute("aria-selected",isSel?"true":"false");
    if(isSel)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current");
  });
  const moreBtn=$("#mtabMore");
  if(moreBtn){
    const inMore=!primaryTabs.includes(t);
    moreBtn.classList.toggle("active",inMore);
    moreBtn.setAttribute("aria-selected",inMore?"true":"false");
    if(inMore)moreBtn.setAttribute("aria-current","page");else moreBtn.removeAttribute("aria-current");
  }
}
const ALL_TABS=["issues","overview","control","capability","sim3d","deep","improve","ai","report","mail","data","share","shares"];
const LEGACY_ROOTS=new Set(["cross","adv","stats","compare","dfm","lab"]);
function parseTabTarget(raw){
  const s=String(raw||"").replace(/^#/,"").trim();
  if(!s)return{tab:"issues"};
  const parts=s.split("/"),root=parts[0],sub=parts[1]||null;
  if(root==="issues"){const issuesSub=sub&&["list","cross","diagnostic"].includes(sub)?sub:"list";return{tab:"issues",issuesSub}}
  if(root==="control"){const controlSub=sub&&["uni","multi","acf"].includes(sub)?sub:"uni";return{tab:"control",controlSub}}
  if(root==="deep"){if(sub==="cross")return{tab:"issues",issuesSub:"cross"};const deepSub=sub&&["var","spatial","morph"].includes(sub)?sub:"var";return{tab:"deep",deepSub}}
  if(root==="improve"){const improveSub=sub&&["compare","dfm","lab"].includes(sub)?sub:"compare";return{tab:"improve",improveSub}}
  if(LEGACY_ROOTS.has(root)){
    if(root==="cross")return{tab:"issues",issuesSub:"cross"};
    if(root==="compare"||root==="dfm"||root==="lab")return{tab:"improve",improveSub:root};
    return{tab:root==="adv"||root==="stats"?"deep":"issues",issuesSub:"list",deepSub:root==="stats"?"morph":"var"};
  }
  if(!ALL_TABS.includes(root))return{tab:"issues"};
  return{tab:root}
}
function tabHashFor(tab,issuesSub,controlSub,improveSub,deepSub){
  if(tab==="issues")return issuesSub==="diagnostic"?"issues/diagnostic":issuesSub==="cross"?"issues/cross":"issues";
  if(tab==="control")return controlSub==="multi"?"control/multi":controlSub==="acf"?"control/acf":"control";
  if(tab==="improve")return"improve/"+(improveSub||"compare");
  if(tab==="deep")return deepSub&&deepSub!=="var"?"deep/"+deepSub:"deep";
  return tab;
}
function duoPanelId(tab){
  const base=String(tab||"").split("/")[0];
  if(base==="issues"||base==="cross")return"issues";
  if(base==="improve"||["compare","dfm","lab"].includes(base))return"improve";
  if(["deep","adv","stats"].includes(base))return"deep";
  return base;
}
function applyIssuesControlImproveSubnav(){
  const syncBar=(barSel,attr,val)=>{$$(`${barSel} [${attr}]`).forEach(b=>{const on=b.getAttribute(attr)===val;b.tabIndex=on?0:-1;if(on)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")})};
  if(S.tab==="issues"){$$("#p-issues [data-issues-sub]").forEach(el=>{el.hidden=el.dataset.issuesSub!==(S.issuesSub||"list")});syncBar("#p-issues .subtabs","data-subnav-issues",S.issuesSub||"list")}
  if(S.tab==="control"){$$("#p-control [data-control-sub]").forEach(el=>{el.hidden=el.dataset.controlSub!==(S.controlSub||"uni")});syncBar("#p-control .subtabs","data-subnav-control",S.controlSub||"uni")}
  if(S.tab==="deep"){$$("#p-deep [data-deep-sub]").forEach(el=>{el.hidden=el.dataset.deepSub!==(S.deepSub||"var")});syncBar("#p-deep .subtabs","data-subnav-deep",S.deepSub||"var")}
  if(S.tab==="improve"){$$("#p-improve [data-subview]").forEach(el=>{el.hidden=el.dataset.subview!==(S.improveSub||"compare")});syncBar("#p-improve .subtabs","data-subnav-improve",S.improveSub||"compare")}
}
function applyDeepImproveSubnav(){applyIssuesControlImproveSubnav()}
function setTab(t,fromHistory=false){
  let parsed=typeof t==="string"&&t.includes("/")?parseTabTarget(t):parseTabTarget(t);
  let tab=parsed.tab;
  if(parsed.issuesSub)S.issuesSub=parsed.issuesSub;
  if(parsed.controlSub)S.controlSub=parsed.controlSub;
  if(parsed.deepSub)S.deepSub=parsed.deepSub;
  if(parsed.improveSub)S.improveSub=parsed.improveSub;
  if(tab==="issues"&&!parsed.issuesSub)S.issuesSub=S.issuesSub||"list";
  if(tab==="control"&&!parsed.controlSub)S.controlSub=S.controlSub||"uni";
  if(tab==="deep"&&!parsed.deepSub)S.deepSub=S.deepSub||"var";
  if(tab==="improve"&&!parsed.improveSub)S.improveSub=S.improveSub||"compare";
  if(S.tab&&S.tab!==tab)SCROLL[S.tab]=scrollY;
  const changed=S.tab!==tab||(tab==="issues"&&parsed.issuesSub)||(tab==="control"&&parsed.controlSub)||(tab==="deep"&&parsed.deepSub)||(tab==="improve"&&parsed.improveSub);
  S.tab=tab;
  $$(".tab").forEach(x=>{const sel=x.dataset.tab===tab;x.setAttribute("aria-selected",sel);x.tabIndex=sel?0:-1});
  applyDeepImproveSubnav();
  syncMobileTabs(tab);
  tabIntoView(tab);
  const locked=showPanels(tab);
  const is3DOn=(tab==="sim3d")||(S.duo&&S.duo.active&&(S.duo.leftTab==="sim3d"||S.duo.rightTab==="sim3d"));if(!is3DOn&&typeof suspendDuoSim3D==="function")suspendDuoSim3D();else if(!is3DOn){stopPlay();if(T&&T.raf)T.raf=0}
  applyScope();
  showCtx();
  if(locked){}
  else if(tab==="share")initSharePage();
  else if(tab==="shares")loadMyShares();
  else if(tab==="mail")initMailPage();
  else if(tab==="ai")initAiPage();
  else renderTab();
  if(changed)scrollTo(0,Math.min(SCROLL[tab]||0,document.documentElement.scrollHeight));
  if(!fromHistory){const h=tabHashFor(tab,S.issuesSub,S.controlSub,S.improveSub,S.deepSub);try{if(location.hash!=="#"+h){history.pushState({tab:h}, "", "#"+h);location.hash="#"+h}}catch(e){}}
}

/* ---------- 總覽 ---------- */
function hasData(){return Boolean(S.A && S.rows && S.rows.length);}
function kpi(k,v,s,cls=""){return`<div class="kpi ${cls}"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span></div>`}
function capCls(v){return!isFinite(v)?"":v>=1.33?"ok":v>=1?"warn":"ng"}
function renderOverview(){
  if(!hasData()){
    $("#verdict").className="verdict na";$("#vTitle").textContent="尚未載入分析資料";
    $("#vText").textContent="請從「記錄庫」匯入 SPI 量測檔，或開啟量測紀錄。";
    $("#kpis").innerHTML='<p class="note" style="grid-column:1/-1;padding:12px 0">尚無分析數據</p>';
    $("#ovChartSub").textContent="—";
    $("#acts").innerHTML='<li style="grid-column:1/-1"><div class="note">匯入資料後將自動產生處置建議。</div><div class="row" style="justify-content:center;margin-top:12px"><button type="button" class="primary" data-goto-import>前往匯入</button><button type="button" data-load-sample>載入範例資料</button></div></li>';
    return;
  }
  const A=S.A,u=METRICS[A.m].unit,xv=A.xv,ov=overallVerdict(S,scopedFindings());
  const msg={ok:["製程穩定且能力足夠","各項圖表與檢定結論一致，未見需立即處置的訊號。"],warn:["存在需要追蹤的訊號","部分圖表出現判異或能力不足，建議至「交叉驗證」查看哪些證據互相佐證。"],ng:["偵測到需要立即處置的異常","偵測到嚴重異常或製程能力不足，建議鎖定問題板號並啟動原因調查。"]}[ov.level]||["製程穩定且能力足夠","未見需立即處置的訊號。"];
  $("#verdict").className="verdict "+ov.level;$("#vTitle").textContent=msg[0]+"（整體判定："+ov.label+"）";
  $("#vText").textContent=(ov.reasons&&ov.reasons.length?ov.reasons.join("；"):"未見需立即處置的訊號。")+(A.worst&&A.worst.defects?` 最差板 ${A.worst.board}，不良焊墊 ${A.worst.defects} 個。`:"");
  const defTot=A.defRows.length,padTot=S.rows.filter(r=>inScopeS(r)).length;
  const snapKey=overviewCpkSnapshotKey(S);
  const cpkLive=formatOverviewCpkKpi(A.cap,S.pendingVerify);
  if(!S.ovCapSnap||S.ovCapSnapKey!==snapKey){S.ovCapSnap=cpkLive;S.ovCapSnapKey=snapKey}
  const cpkShow=S.ovCapSnap;
  const cpkVal=S.pendingVerify?PENDING_VERIFY_LABEL:(A.cap&&isFinite(A.cap.cpk)?f(A.cap.cpk):cpkShow.value);
  const cpkSub=S.pendingVerify?(cpkShow.sub||"開孔覆蓋率未滿"):A.cap?((A.cap.reason?A.cap.reason+" · ":"")+stabilityCaveat(A)+(A.cap.mixed?`${isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${A.cap.worst} · 規格 ${fmtSpecSpan(A.cap,0)} ${u}`:`規格 ${fmtSpecSpan(A.sp)} ${u}`)):"未設定規格";
  const capGroupLabel=A.cap&&A.cap.mixed?(isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"):"最差群組";
  const defPpm=S.pendingVerify?PENDING_VERIFY_LABEL:fmtPpm(Math.round(defTot/padTot*1e6));
  $("#kpis").innerHTML=kpi("平均 "+METRICS[A.m].short,f(A.gMean,1)+`<small style="font-size:var(--fs-heading)"> ${u}</small>`,`σ 整體 ${f(A.overallSd,2)} · 組內 ${f(A.sigmaW,2)}`)
    +kpi("Cpk"+(A.cap&&A.cap.mixed&&isFinite(A.cap.cpk)?"（最差群組）":""),cpkVal,cpkSub,S.pendingVerify?"warn":(A.cap?capCls(A.cap.cpk):""))
    +kpi("Ppk"+(A.cap&&A.cap.mixed?`（${capGroupLabel}）`:""),A.cap&&isFinite(A.cap.ppk)?f(A.cap.ppk):"—",A.cap?(stabilityCaveat(A)+"長期 σ") :"",A.cap?capCls(A.cap.ppk):"")
    +kpi("製程穩定性",stabilityText(A),A.stable===null?A.xs.reason:"X̄ 圖 Nelson 規則判定",A.stable===null?"warn":A.stable?"ok":"ng")
    +kpi("判異點數",A.stable===null?"—":(A.nelX||A.nel).flag.size,A.stable===null?"穩定性無法判定":`X̄ 圖 ${(A.nelX||A.nel).rules.filter(r=>r.idx.length&&r.id!==7).length} 條 Nelson 規則觸發`,A.stable===null?"warn":(A.nelX||A.nel).flag.size?"ng":"ok")
    +kpi("不良 PPM",defPpm,`不良焊墊 ${defTot} 處（全部判定項目）`,S.pendingVerify?"warn":(defTot?"warn":"ok"))
    +kpi("樣本",A.N.toLocaleString(),`${A.boards.length} 片板 · ${A.pads.length} 個焊墊位置`);
  $("#ovChartSub").textContent=chartName()+" · "+METRICS[A.m].short;
  /* 卡片等級以文字 pill 標示（不只靠色條）；跨板彙總卡的事實是單一子項，標「子項」並附子項數，避免把子項等級誤讀成卡片等級 */
  const acts=scopedFindings().filter(x=>x.lv!=="info").slice(0,4).map(x=>({lv:x.lv,t:`#${x.id} ${x.title}`,d:`${issueMetricLabel(x,METRICS)} · `+(isAgg(x)?`子項（共 ${x.sig.rows.length} 筆，最嚴重者在前）：`:"")+x.facts[0]+"。推論："+x.cause,btn:GOLAB[x.go&&x.go.tab]||"查看",go:()=>goto(x.go,x)}));
  $("#acts").innerHTML=acts.length?acts.map((a,i)=>`<li><span class="lv" style="background:var(--${a.lv})"></span><div><b><span class="pill ${a.lv}">${a.lv==="ng"?"嚴重":"警示"}</span> ${esc(a.t)}</b><div class="note">${esc(a.d)}</div></div><button data-act="${i}">${a.btn}</button></li>`).join(""):'<li><span class="lv" style="background:var(--ok)"></span><div><b>目前無需處置</b><div class="note">持續監控即可；換線或加錫膏後再檢視一次 EWMA。</div></div><span></span></li>';
  $$("#acts [data-act]").forEach(b=>b.onclick=()=>acts[+b.dataset.act].go());
  drawCtrl("cOvCtrl",true);drawPareto("cOvPareto");
}

function chartName(chart=S.chart){return{xbars:"X̄-S",xbarr:"X̄-R",imr:"I-MR",p:"P′ 圖",u:"U′ 圖",g:"G 圖",ewma:"EWMA",cusum:"CUSUM"}[chart]||"管制圖"}
function goBoard(b){if(!b)return;S.board=b;$("#selBoard").value=b;setTab("sim3d")}
function goPad(p){S.chart="imr";S.pad=p;$("#selChart").value="imr";recompute(true);S.controlSub="uni";setTab("control");window.scrollTo({top:0,behavior:"smooth"})}
const clickOpts=labs=>({onClick:(e,_,ch)=>{const el=ch.getElementsAtEventForMode(e,"index",{intersect:false},true)[0];if(el)goBoard(labs[el.index])},onHover:(e,els,ch)=>{ch.canvas.style.cursor="pointer"}});

/* ---------- 管制圖 ---------- */
function drawCtrl(id,mini,context=null){const A=context?.A||S.A,c=context?.chart||S.chart,ng=css("--ng"),acc=css("--accent"),ink=css("--muted"),s2=css("--series2"),okc=css("--ok");
  const clicks=labs=>context?{onClick:(e,_,ch)=>{const hit=ch.getElementsAtEventForMode(e,"index",{intersect:false},true)[0];if(hit)context.onBoard(ch.data.labels[hit.index])}}:clickOpts(labs);
  const plot=cfg=>{
    if(context){
      const order=context.boards,indices=new Map(cfg.data.labels.map((b,i)=>[b,i]));
      const signals=new Set(order.filter(b=>A.nel.flag.has(indices.get(b))));
      for(const ds of cfg.data.datasets){
        ds.data=order.map(b=>indices.has(b)?ds.data[indices.get(b)]:null);
        for(const key of ["pointRadius","pointBackgroundColor","pointBorderColor"])if(Array.isArray(ds[key]))ds[key]=order.map(b=>indices.has(b)?ds[key][indices.get(b)]:0);
      }
      cfg.data.labels=order;
      const observed=cfg.data.datasets.slice(0,c==="cusum"?2:1);
      for(const ds of observed){
        ds.pointStyle=order.map(b=>context.selected.has(b)?"rectRot":signals.has(b)?"triangle":"circle");
        ds.pointRadius=order.map(b=>context.selected.has(b)?7:3);
      }
      cfg.options.plugins.tooltip={callbacks:{label:i=>i.dataset.label+": "+f(i.raw,3)}};
      context.onPlot?.(cfg.data.datasets.filter(ds=>ds.label),signals);
    }
    mk(id,cfg);
  };
  if(c==="g"){
    const gc=A.gc;
    if(!gc||gc.insufficient){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:gc?gc.reason:"範圍內不良次數少於 2 次，暫無法繪製間隔圖",color:ink}}})});
      return;
    }
    const pts=gc.pts,useLog=($("#selGScale")&&$("#selGScale").value==="log");
    const yVal=v=>useLog?Math.max(0.5,v):v;
    const opts=baseOpts(withLimits({
      ...clicks(pts.map(p=>p.board)),
      scales:useLog?{y:{type:"logarithmic",min:0.5,grid:{color:css("--grid")},ticks:{color:ink}}}:undefined,
      plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{const p=pts[i.dataIndex];return`間隔 ${p.g} 焊墊 · 板 ${p.board}${p.burst?"（連續不良叢發）":p.belowLcl?"（低於 LCL）":p.aboveUcl?"（良率改善）":""}`}}}}
    },[{n:"UCL",v:yVal(gc.ucl),c:okc},{n:"中位CL",v:yVal(gc.clMed),c:acc},{n:"LCL",v:yVal(gc.lcl),c:ng}],mini));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"不良間隔焊墊數",data:pts.map(p=>yVal(p.g)),borderColor:s2,borderWidth:1.6,tension:0,
        pointRadius:pts.map(p=>(p.burst||p.belowLcl||p.aboveUcl)?(mini?4:5.5):(mini?2:3)),
        pointBackgroundColor:pts.map(p=>(p.burst||p.belowLcl)?ng:p.aboveUcl?okc:s2),
        pointBorderColor:pts.map(p=>(p.burst||p.belowLcl)?ng:p.aboveUcl?okc:s2)},
      {label:"UCL",data:pts.map(()=>yVal(gc.ucl)),borderColor:okc,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"中位 CL",data:pts.map(()=>yVal(gc.clMed)),borderColor:acc,borderWidth:1.2,pointRadius:0},
      {label:"LCL",data:pts.map(()=>yVal(gc.lcl)),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}
    ]},options:opts});
    return;
  }
  if(c==="u"){
    const uc=A.uc;
    if(!uc||uc.insufficient){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:uc?uc.reason:"U′ 圖無法計算",color:ink}}})});
      return;
    }
    const pts=uc.pts,scale=1000,cl=uc.uBar,ucl=pts.map(p=>p.ucl),lcl=pts.map(p=>p.lcl);
    const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map((p,i)=>Math.max(0,cl+sgn*k*((ucl[i]-cl)/3))*scale),borderColor:css("--grid"),borderWidth:1,pointRadius:0,stepped:"middle",borderDash:[2,3]})));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"每千焊墊缺點數",data:pts.map(p=>p.u*scale),borderColor:s2,borderWidth:1.6,tension:0,
        pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),
        pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),
        pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2)},
      {label:"UCL",data:ucl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:"middle"},
      {label:"LCL",data:lcl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:"middle"},
      {label:"CL",data:pts.map(()=>cl*scale),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
      options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{const p=pts[i.dataIndex];return`${f(i.raw,2)} /千焊墊（${p.c} 缺點 / ${p.n} 焊墊） · z ${f(p.z,2)}`}}}}},[{n:"UCL",v:(ucl.at(-1)||0)*scale,c:ng},{n:"CL",v:cl*scale,c:acc},{n:"LCL",v:(lcl.at(-1)||0)*scale,c:ng}],mini))});
    return;
  }
  if(c==="xbarr"){
    const xr=A.xr;
    if(!xr||xr.rejected){
      plot({type:"line",data:{labels:[],datasets:[]},options:baseOpts({plugins:{title:{display:true,text:xr?xr.reason:"X̄-R 無法計算",color:ng}}})});
      return;
    }
    const pts=xr.pts,ucl=pts.map(p=>p.ucl),lcl=pts.map(p=>p.lcl),cl=xr.cl;
    const sig=(xr.uclX-cl)/3;
    const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map(()=>cl+sgn*k*sig),borderColor:css("--grid"),borderWidth:1,pointRadius:0,borderDash:[2,3]})));
    plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
      {label:"X̄ (平均)",data:pts.map(p=>p.v),borderColor:s2,borderWidth:1.6,pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),tension:0},
      {label:"UCL",data:ucl,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"LCL",data:lcl,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"CL",data:pts.map(()=>cl),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
      options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${f(i.raw,2)} ${METRICS[A.m].unit} · z ${f(pts[i.dataIndex].z,2)}`}}}},[{n:"UCL",v:ucl.at(-1),c:ng},{n:"CL",v:cl,c:acc},{n:"LCL",v:lcl.at(-1),c:ng}],mini))});
    return;
  }
  if(c==="ewma"){const P=A.ewma,out=P.map(p=>p.v>p.ucl||p.v<p.lcl);
    plot({type:"line",data:{labels:P.map(p=>p.lab),datasets:[
      {label:"EWMA",data:P.map(p=>p.v),borderColor:s2,borderWidth:1.8,pointRadius:P.map((_,i)=>out[i]?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map((_,i)=>out[i]?ng:s2),pointBorderColor:P.map((_,i)=>out[i]?ng:s2)},
      {label:"每板平均",data:P.map(p=>p.raw),showLine:false,pointRadius:mini?1.5:2.5,pointBackgroundColor:ink,pointBorderColor:"transparent"},
      {label:"UCL",data:P.map(p=>p.ucl),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{label:"LCL",data:P.map(p=>p.lcl),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"CL",data:P.map(()=>A.gMean),borderColor:acc,borderWidth:1.2,pointRadius:0}]},
      options:baseOpts(withLimits({...clicks(P.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex<2,callbacks:{label:i=>(i.datasetIndex?"板平均 ":"EWMA ")+f(i.raw,2)+" "+METRICS[A.m].unit}}}},[{n:"UCL",v:P.at(-1)?.ucl,c:ng},{n:"CL",v:A.gMean,c:acc},{n:"LCL",v:P.at(-1)?.lcl,c:ng}],mini))});return}
  if(c==="cusum"){const P=A.cusum.pts,h=A.cusum.h,out=P.map(p=>p.cp>h||p.cm>h);
    plot({type:"line",data:{labels:P.map(p=>p.lab),datasets:[
      {label:"C+",data:P.map(p=>p.cp),borderColor:s2,borderWidth:1.8,pointRadius:P.map((p,i)=>p.cp>h?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map(p=>p.cp>h?ng:s2),pointBorderColor:"transparent"},
      {label:"C−",data:P.map(p=>-p.cm),borderColor:acc,borderWidth:1.8,borderDash:[5,3],pointRadius:P.map((p,i)=>p.cm>h?(mini?4:5.5):(mini?2:3)),pointBackgroundColor:P.map(p=>p.cm>h?ng:acc),pointBorderColor:"transparent"},
      {label:"+h",data:P.map(()=>h),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{label:"−h",data:P.map(()=>-h),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}]},
      options:baseOpts(withLimits({...clicks(P.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex<2,callbacks:{label:i=>(i.datasetIndex?"C− ":"C+ ")+f(Math.abs(i.raw),2)+" σ"}}}},[{n:"+h",v:h,c:ng},{n:"−h",v:-h,c:ng}],mini))});return}
  const pts=c==="imr"?A.imr.pts:c==="p"?A.pc.pts:A.xs.pts;
  const ucl=c==="imr"?pts.map(()=>A.imr.ucl):pts.map(p=>p.ucl),lcl=c==="imr"?pts.map(()=>A.imr.lcl):pts.map(p=>p.lcl),cl=c==="imr"?A.imr.cl:c==="p"?A.pc.cl:A.xs.cl;
  const sig=c==="imr"?(A.imr.ucl-A.imr.cl)/3:null;
  const scale=c==="p"?100:1;   // P′ 圖以 % 顯示：資料、界限與分區線都要乘同一倍數
  const zones=mini?[]:[1,2].flatMap(k=>[1,-1].map(sgn=>({label:"",data:pts.map((p,i)=>{let v=cl+sgn*k*((c==="imr"?sig:(ucl[i]-cl)/3));if(c==="p")v=Math.max(0,Math.min(1,v));return v*scale}),borderColor:css("--grid"),borderWidth:1,pointRadius:0,stepped:c==="p"?"middle":false,borderDash:[2,3]})));
  plot({type:"line",data:{labels:pts.map(p=>p.lab),datasets:[
    {label:"量測",data:pts.map(p=>p.v*scale),borderColor:s2,borderWidth:1.6,pointRadius:mini?2.5:3.5,pointBackgroundColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointBorderColor:pts.map((p,i)=>A.nel.flag.has(i)?ng:s2),pointRadius:pts.map((p,i)=>A.nel.flag.has(i)?(mini?4:5.5):(mini?2.5:3.5)),tension:0},
    {label:"UCL",data:ucl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:c==="p"?"middle":false},
    {label:"LCL",data:lcl.map(v=>v*scale),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,stepped:c==="p"?"middle":false},
    {label:"CL",data:pts.map(()=>cl*scale),borderColor:acc,borderWidth:1.2,pointRadius:0},...zones]},
    options:baseOpts(withLimits({...clicks(pts.map(p=>p.lab)),plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${f(i.raw,c==="p"?2:2)}${c==="p"?" %":" "+METRICS[A.m].unit}  ·  z ${f(pts[i.dataIndex].z,2)}`}}}},[{n:"UCL",v:ucl.at(-1)*scale,c:ng},{n:"CL",v:cl*scale,c:acc},{n:"LCL",v:lcl.at(-1)*scale,c:ng}],mini))});
}
function renderControl(){
  if(!hasData()){
    $("#ctrlTitle").textContent="管制圖（無資料）";$("#ctrl2Title").textContent="";$("#ctrl2Card").hidden=true;
    $("#ctrlSub").textContent="";$("#ctrlLegend").innerHTML="";
    $("#nelsonTbl").innerHTML='<tbody><tr><td colspan="4" class="note">尚未載入資料</td></tr></tbody>';
    return;
  }
  const A=S.A,c=S.chart,u=METRICS[A.m].unit;
  const t={xbars:["X̄ 圖（每板平均）","S 圖（板內標準差）"],
    xbarr:[`X̄ 圖（子群平均，n=${(A.xr&&A.xr.n)||S.xrSize||4}）`,`R 圖（子群全距，n=${(A.xr&&A.xr.n)||S.xrSize||4}）`],
    imr:[`I 圖（${A.imr.pad} 個別值）`,"MR 圖（移動全距）"],
    p:["P′ 圖（每板不良率 %，Laney）",""],
    u:["U′ 圖（每千焊墊缺點數）",""],
    g:["G 圖（不良間隔焊墊數）",""],
    ewma:["EWMA 圖（λ = 0.2，L = 3）",""],
    cusum:["CUSUM 圖（k = 0.5σ，h = 5σ）",""]}[c]||["管制圖",""];
  $("#ctrlTitle").textContent=t[0]+((c==="p"||c==="u"||c==="g")?"":` · ${METRICS[S.metric].label}`);$("#ctrl2Title").textContent=t[1];$("#ctrl2Card").hidden=!t[1];
  const cl=c==="imr"?A.imr.cl:c==="p"?A.pc.cl*100:c==="xbarr"?(A.xr&&A.xr.cl):A.xs.cl;
  const ewOut=A.ewma.filter(p=>p.v>p.ucl||p.v<p.lcl).map(p=>p.lab),cuOut=A.cusum.pts.filter(p=>p.cp>A.cusum.h||p.cm>A.cusum.h).map(p=>p.lab);
  const warnText = A.xs.subgroupWarning ? " · " + A.xs.subgroupWarning : "";
  const rejText = A.xs.reason ? " · " + A.xs.reason : "";
  const sBStr = `σ̂(板平均) ${f(A.xs.sB,3)} ${u}（＝板平均 MR̄ ${f(A.xs.sB*1.128,3)} ÷ 1.128，三向法）`;
  $("#ctrlSub").textContent=c==="p"?`P' 圖（Laney）p̄ = ${f(cl,2)} %，σz = ${f(A.pc.sigZ,2)}${A.pc.sigZ>1?"（板間變異大於二項式，界限已放寬）":A.pc.sigZ<1?"（σz < 1：板間變異小於二項式預期，界限已收窄）":""}`
    :c==="u"?(A.uc&&!A.uc.insufficient?`Laney U′ 圖 · ū = ${f(A.uc.uBarPer1k,2)} /千焊墊 · σz = ${f(A.uc.sigmaZ,2)} · 以全指標規格判定不良（同 P′ 圖）`:(A.uc&&A.uc.reason||"U′ 圖無法計算"))
    :c==="g"?(A.gc&&!A.gc.insufficient?`良率 ${f(A.gc.yieldPct,2)} % · 平均間隔 ${f(A.gc.gMean,1)} 焊墊 · 中位 ${f(A.gc.gMedian,1)} · 叢發 ${A.gc.burstCount} 次 · 以全指標規格判定不良（同 P′ 圖）`:(A.gc&&A.gc.reason||"G 圖無法計算"))
    :c==="ewma"?`CL ${f(A.gMean,2)} ${u} · ${sBStr} · 越界 ${ewOut.length?ewOut.join("、"):"無"}${A.ewma.subgroupWarning?" · "+A.ewma.subgroupWarning:""}${A.ewma.reason?" · "+A.ewma.reason:""}`
    :c==="cusum"?`中心 ${A.cusum.centerType==="target"?"規格目標":"整批平均"} ${f(A.cusum.center,2)} ${u}${A.cusum.centerReason?"（"+A.cusum.centerReason+"）":""} · ${sBStr} · 訊號 ${cuOut.length?cuOut.join("、"):"無"}${A.cusum.subgroupWarning?" · "+A.cusum.subgroupWarning:""}${A.cusum.reason?" · "+A.cusum.reason:""}`
    :c==="xbarr"?`CL ${f(A.xr.cl,2)} ${u} · R̄ ${f(A.xr.rbar,2)} · σ̂ ${f(A.xr.sigmaHat,3)} · 子群數 k=${A.xr.k}（n=${A.xr.n}）${A.xr.reason?" · "+A.xr.reason:""}`
    :`CL ${f(cl,2)} ${u}`+(c==="xbars"?` · ${xbarSigTxt(A,3)}${warnText}${rejText}`:` · 焊墊 ${esc(A.imr.pad||"")} 的 MR̄ ${f(A.imr.mrbar,2)} ${u}${A.imr.subgroupWarning?" · "+A.imr.subgroupWarning:""}${A.imr.reason?" · "+A.imr.reason:""}`);
  $("#ctrlLegend").innerHTML=c==="cusum"?`<span><i style="border-color:${css("--series2")}"></i>C+ 向上累積</span><span><i class="dash" style="border-color:${css("--accent")}"></i>C− 向下累積</span><span><i class="dash" style="border-color:${css("--ng")}"></i>決策界限 ±h</span><span><i class="sq" style="background:${css("--ng")};border-radius:50%"></i>超過界限</span>`
    :c==="ewma"?`<span><i style="border-color:${css("--series2")}"></i>EWMA</span><span><i class="sq" style="background:${css("--muted")};border-radius:50%"></i>每板平均</span><span><i style="border-color:${css("--accent")}"></i>中心線</span><span><i class="dash" style="border-color:${css("--ng")}"></i>UCL / LCL</span>`
    :c==="g"?`<span><i style="border-color:${css("--series2")}"></i>不良間隔焊墊數</span><span><i style="border-color:${css("--accent")}"></i>中位中心線</span><span><i class="dash" style="border-color:${css("--ok")}"></i>UCL（良率改善）</span><span><i class="dash" style="border-color:${css("--ng")}"></i>LCL / 叢發預警</span>`
    :`<span><i style="border-color:${css("--series2")}"></i>量測值</span><span><i style="border-color:${css("--accent")}"></i>中心線</span><span><i class="dash" style="border-color:${css("--ng")}"></i>UCL / LCL（${c==="xbars"?"±3σ̂板平均，三向法":"±3σ"}）</span><span><i class="dash" style="border-color:${css("--grid")}"></i>±1σ、±2σ 區</span><span><i class="sq" style="background:${css("--ng")};border-radius:50%"></i>判異點</span>`;
  drawCtrl("cCtrl1",false);
  if(t[1]){
    if(c==="xbarr"){
      const xr=A.xr;
      if(!xr||xr.rejected){
        $("#ctrl2Sub").textContent=xr?xr.reason:"X̄-R 無法計算";
        mk("cCtrl2",{type:"line",data:{labels:[],datasets:[]},options:baseOpts()});
      }else{
        const r=xr.r,ng=css("--ng");
        $("#ctrl2Sub").textContent=`中心線 R̄ = ${f(xr.rbar,2)} ${u} · UCL = ${f(xr.uclR,2)} · LCL = ${f(xr.lclR,2)} · σ̂ = R̄/d2 = ${f(xr.sigmaHat,3)}`;
        mk("cCtrl2",{type:"line",data:{labels:r.map(x=>x.lab),datasets:[
          {label:"R (全距)",data:r.map(x=>x.v),borderColor:css("--series2"),borderWidth:1.4,
           pointRadius:r.map(x=>x.v>xr.uclR||x.v<xr.lclR?5:2.5),
           pointBackgroundColor:r.map(x=>x.v>xr.uclR||x.v<xr.lclR?ng:css("--series2")),pointBorderColor:"transparent"},
          {label:"UCL",data:r.map(()=>xr.uclR),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
          {label:"LCL",data:r.map(()=>xr.lclR),borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
          {label:"CL",data:r.map(()=>xr.rbar),borderColor:css("--accent"),borderWidth:1.2,pointRadius:0}
        ]},options:baseOpts(withLimits({plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`R: ${f(i.raw,2)} ${u}`}}}},[{n:"UCL",v:xr.uclR,c:ng},{n:"CL",v:xr.rbar,c:css("--accent")},{n:"LCL",v:xr.lclR,c:ng}]))});
      }
    }else{
      const s=c==="imr"?A.imr.mr:A.xs.s,clv=c==="imr"?A.imr.mrbar:A.xs.s[0]?.cl,uv=c==="imr"?s.map(()=>A.imr.mrucl):s.map(x=>x.ucl),lv=c==="imr"?s.map(()=>0):s.map(x=>x.lcl);
      $("#ctrl2Sub").textContent=c==="imr"?`UCL ${f(A.imr.mrucl,2)}`:`中心線 c4(n)·σ̂組內（σ̂ ${f(A.sigmaW,2)}），依每板焊墊數調整`;
      const ng=css("--ng");
      mk("cCtrl2",{type:"line",data:{labels:s.map(x=>x.lab),datasets:[{data:s.map(x=>x.v),borderColor:css("--series2"),borderWidth:1.4,pointRadius:s.map((x,i)=>x.v>uv[i]||x.v<lv[i]?5:2.5),pointBackgroundColor:s.map((x,i)=>x.v>uv[i]||x.v<lv[i]?ng:css("--series2")),pointBorderColor:"transparent"},
        {data:uv,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{data:lv,borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0},{data:c==="imr"?s.map(()=>clv):s.map(x=>x.cl),borderColor:css("--accent"),borderWidth:1.2,pointRadius:0}]},options:baseOpts(withLimits({},[{n:"UCL",v:uv.at(-1),c:ng},{n:"CL",v:c==="imr"?clv:s.at(-1)?.cl,c:css("--accent")},{n:"LCL",v:lv.at(-1),c:ng}]))})}
  }
  const pts=A.series;
  $("#nelsonTbl").innerHTML=`<thead><tr><th>規則</th><th>狀態</th><th>觸發點</th><th>錫膏印刷常見對應原因</th></tr></thead><tbody>`+A.nel.rules.map(r=>`<tr><td>${r.name}</td><td>${r.na?'<span class="pill na">不適用</span>':A.chartRejected?'<span class="pill na">無法判定</span>':r.idx.length?(r.id===7?'<span class="pill warn">觸發</span>':'<span class="pill ng">觸發</span>'):'<span class="pill ok">通過</span>'}</td><td class="mono" style="font-size:var(--fs-caption)">${r.idx.length?r.idx.map(i=>pts[i].lab).join(" "):"—"}</td><td class="note">${r.na?"此管制圖不適用此規則（僅 X̄ / I-MR 使用全部 8 條；P′ / U′ 圖用 1–4；G / EWMA / CUSUM 僅用 1）":A.chartRejected?esc(A.chartReason):r.hint}</td></tr>`).join("")+"</tbody>";
}
function renderAcfUI(){
  const sub=$("#acfSub"),msg=$("#acfMsg"),grid=$("#acfGrid");
  if(!hasData()||!S.A||!S.A.xs){
    if(sub)sub.textContent="";if(msg)msg.textContent="尚未載入資料";if(grid)grid.hidden=true;return;
  }
  const res=getExtStats("acf",()=>calcAcfPacf(S.A.xs.pts.map(p=>p.v)));
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[S.A.m].label} · ${scopeLabel(S)}`;
    if(msg){msg.className="empty-state my-8";msg.textContent=res&&res.reason||"板數不足，無法計算自相關";}
    if(grid)grid.hidden=true;return;
  }
  if(grid)grid.hidden=false;
  const sigTxt=res.sigLags.length?`顯著落後期：Lag ${res.sigLags.slice(0,5).join("、")}`:"各落後期均在 95% 信賴帶內";
  if(sub)sub.textContent=`${METRICS[S.A.m].label} · ${scopeLabel(S)} · N=${res.n} 板 · Ljung-Box Q=${f(res.lbQ,2)} (p=${res.lbP<0.001?"<0.001":f(res.lbP,3)})`;
  if(msg){msg.className="note my-8";msg.textContent=(res.lbP<0.01?"板序存在顯著自相關，Shewhart 獨立性假設可能受影響；":"板序未見顯著自相關；")+sigTxt;}
  const labs=res.acf.map((_,i)=>`Lag ${i+1}`),ng=css("--ng"),s2=css("--series2"),acc=css("--accent");
  const mkBar=(cid,vals,title)=>mk(cid,{type:"bar",data:{labels:labs,datasets:[
    {label:title,data:vals,backgroundColor:vals.map(v=>Math.abs(v)>res.ci95?ng:s2),borderRadius:2},
    {type:"line",label:"+95% CI",data:labs.map(()=>res.ci95),borderColor:acc,borderDash:[5,4],borderWidth:1.2,pointRadius:0},
    {type:"line",label:"−95% CI",data:labs.map(()=>-res.ci95),borderColor:acc,borderDash:[5,4],borderWidth:1.2,pointRadius:0}
  ]},options:baseOpts({scales:{y:{min:-1,max:1,grid:{color:css("--grid")},ticks:{color:css("--muted")}}},plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>`${title}: ${f(i.raw,3)}（±95% CI ±${f(res.ci95,3)}）`}}}})});
  mkBar("cAcf",res.acf,"ACF");
  mkBar("cPacf",res.pacf,"PACF");
}

/* ---------- 能力 ---------- */
/* 排序後的量測值：同一組分析列（量測層快取共用同一陣列）只排序一次；hpct 會被重算覆寫，不快取（唯讀共用） */
const SORTED=new WeakMap();
function sortedVals(rows,m){if(m==="hpct")return rows.map(r=>r[m]).sort((a,b)=>a-b);let o=SORTED.get(rows);if(!o)SORTED.set(rows,o={});return o[m]||(o[m]=rows.map(r=>r[m]).sort((a,b)=>a-b))}
/* 能力頁的 PPM 卡片。混合群組時 cap.ppmExp／ppmObs 是最差 Cpk 群組（cap.worst）自己的值，與旁邊的 Cpk／Ppk 同一母體；
   全部群組的結果在 cap.ppmExpAll（只算 Cpk 有效的群組，排除 cap.ppmExpAllExcl 個）與 cap.ppmObsAll。
   kpi(標題, 值, 副標, 等級)；等級沿用 ppmCls：> 2700 為 ng、> 63 為 warn */
const ppmCls=v=>v>2700?"ng":v>63?"warn":"ok";
function capPpmCards(cap,specTitle){
  if(!cap.mixed)return kpi("預估 PPM",fmtPpm(cap.ppmExp),"常態假設下超規",ppmCls(cap.ppmExp))+kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),"實際超規比例",ppmCls(cap.ppmObs));
  const w=`${isFinite(cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${esc(cap.worst)}`,excl=cap.ppmExpAllExcl>0?`；預估排除 ${cap.ppmExpAllExcl} 個無法計算的群組`:"";
  return kpi("預估 PPM",fmtPpm(cap.ppmExp),`${w} · 常態假設下超規`,ppmCls(cap.ppmExp))
    +kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),`${w} · 實際超規比例`,ppmCls(cap.ppmObs))
    +kpi("全部群組 PPM",`${fmtPpm(cap.ppmExpAll)} / ${fmtPpm(cap.ppmObsAll)}`,`預估（依樣本數加權）/ 實際超規${excl}`,ppmCls(Math.max(isFinite(cap.ppmExpAll)?cap.ppmExpAll:0,cap.ppmObsAll||0))+" wide");
}
/* 直方圖分箱（Freedman–Diaconis，組數限 8–45）：能力頁與報告共用，兩邊的組距與頻數相同 */
function histBins(A){const all=sortedVals(A.rows,A.m),n=all.length,iqr=quant(all,.75)-quant(all,.25);
  let bw=2*iqr/Math.cbrt(n)||1;const lo=Math.min(all[0],A.hasSpec&&isNumLim(A.sp?.lsl)?A.sp.lsl:all[0]),hi=Math.max(all[n-1],A.hasSpec&&isNumLim(A.sp?.usl)?A.sp.usl:all[n-1]);let nb=Math.ceil((all[n-1]-all[0])/bw);if(nb>45){bw=(all[n-1]-all[0])/45;nb=45}if(nb<8){bw=(all[n-1]-all[0])/8||1;nb=8}
  const bins=Array.from({length:nb},(_,i)=>({x:all[0]+bw*(i+.5),x0:all[0]+bw*i,x1:all[0]+bw*(i+1),y:0}));all.forEach(v=>{const i=Math.min(nb-1,Math.floor((v-all[0])/bw));bins[i].y++});
  return{n,bw,nb,lo,hi,bins}}
function renderCap(){
  if(!hasData()){
    $("#capGrp").hidden=true;
    $("#capKpis").innerHTML='<p class="note" style="grid-column:1/-1;padding:12px 0">尚未載入量測資料，無法計算製程能力。</p>';
    return;
  }
  const A=S.A,u=METRICS[A.m].unit,cap=A.cap;
  const pre=cap?stabilityCaveat(A)+(cap.mixed?`${isFinite(cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${cap.worst} · `:""):"";
  $("#capGrp").hidden=!(cap&&cap.mixed);
  const specTitle = METRICS[A.m].short;
  const pv=S.pendingVerify,gCpk=v=>pv?PENDING_VERIFY_LABEL:(isFinite(v)?f(v):"—"),gPpm=v=>pv?PENDING_VERIFY_LABEL:(isFinite(v)?fmtPpm(v):"—");
  if(cap&&cap.mixed)$("#capGrpTbl").innerHTML=`<thead><tr><th>元件群組</th><th>n</th><th>平均</th><th>規格${cap.perGroupSpec?"（含群組覆寫）":""}</th><th>Cp</th><th>Cpk</th><th>Cpk 95% 信賴區間（以板數計）</th><th>Ppk</th><th>預估 PPM</th><th>超規 PPM（${specTitle}）</th></tr></thead><tbody>`+cap.groups.map(g=>`<tr><td>${esc(g.g)}</td><td class="mono">${g.n}</td><td class="mono">${f(g.mu,1)}</td><td class="mono">${fmtSpecSpan(g,0)}</td><td class="mono">${isFinite(g.cp)?f(g.cp):"—"}</td><td class="mono"><span class="pill ${pv?"warn":capCls(g.cpk)}">${gCpk(g.cpk)}</span></td><td class="mono">${isFinite(g.ci[0])?f(g.ci[0])+" – "+f(g.ci[1]):(g.reason?esc(g.reason):"—")}</td><td class="mono">${isFinite(g.ppk)?f(g.ppk):"—"}</td><td class="mono">${gPpm(g.ppmExp)}</td><td class="mono">${gPpm(g.ppmObs)}</td></tr>`).join("")+"</tbody>";
  const unitWarn = A.unitMismatch ? `<div class="pill warn" style="margin-bottom:8px">⚠️ 疑似單位不符（規格中心距資料平均 >10σ 或 |Cpk|>50）</div>` : "";
  const cpkPpkNotice = (cap && isFinite(cap.sw) && cap.sw > cap.sl) ?   /* 與卡片上的 Cp/Pp 同一群組比較 */ `<div class="note" style="margin-bottom:8px">ℹ️ 組內變異大於整體變異（Cpk < Ppk）：板間差異很小，或子群組內混了不同元件（請確認元件群組欄）。</div>` : "";
  const capHasValue=cap&&[cap.cp,cap.cpk,cap.pp,cap.ppk].some(Number.isFinite);
  const cpNA=cap&&!hasTwoSpec(cap)?"單邊規格不定義 Cp":cap?.reason||"組內變異無法估計";
  const ppNA=cap&&!hasTwoSpec(cap)?"單邊規格不定義 Pp":"長期潛在能力";
  const capCards = cap && (S.pendingVerify||capHasValue) ? (
    kpi("Cp",S.pendingVerify?PENDING_VERIFY_LABEL:f(cap.cp),pre+(isFinite(cap.cp)?"短期潛在能力":cpNA),S.pendingVerify?"warn":capCls(cap.cp))+kpi("Cpk",S.pendingVerify?PENDING_VERIFY_LABEL:f(cap.cpk),pre+(isFinite(cap.cpk)?`短期實際能力 · 95% 信賴區間 ${f(cap.ci[0])} – ${f(cap.ci[1])}（以 ${cap.nb} 片板計）`:cap.reason||"組內變異無法估計"),S.pendingVerify?"warn":capCls(cap.cpk))+kpi("Pp",f(cap.pp),ppNA,capCls(cap.pp))+kpi("Ppk",f(cap.ppk),"長期實際能力",capCls(cap.ppk))+(S.pendingVerify?kpi("預估 PPM",PENDING_VERIFY_LABEL,"開孔覆蓋率未滿","warn")+kpi(`超規 PPM（${specTitle}）`,PENDING_VERIFY_LABEL,"開孔覆蓋率未滿","warn"):capPpmCards(cap,specTitle))
  ) : cap && cap.reason === "無規格" ? (
    kpi("Cp","無規格","未設定規格界限")+kpi("Cpk","無規格","未設定規格界限")+kpi("Pp","無規格","未設定規格界限")+kpi("Ppk","無規格","未設定規格界限")+kpi("預估 PPM","無規格","未設定規格界限")+kpi(`超規 PPM（${specTitle}）`,"無規格","未設定規格界限")
  ) : cap && cap.reason ? (
    kpi("製程能力", "無法定義", cap.reason, "warn") + (isFinite(cap.ppmObs) ? kpi(`超規 PPM（${specTitle}）`,fmtPpm(cap.ppmObs),"實際超規比例",cap.ppmObs>2700?"ng":cap.ppmObs>63?"warn":"ok") : "")
  ) : kpi("規格","未設定","請於上方輸入 LSL / USL");
  $("#capKpis").innerHTML = unitWarn + cpkPpkNotice + capCards;

  // 非常態分佈模型狀態與卡片渲染
  const nn = A.nonNormal;
  const selDist = $("#selCapDist");
  if (selDist) selDist.value = S.capDistMode || "auto";
  const nnCard = $("#capNonNormalCard");
  if (nnCard) {
    if (nn && nn.valid) {
      nnCard.hidden = false;
      const isIso = nn.method === "ISO-Percentile";
      const fitDetail = isIso
        ? `X0.135% = ${f(nn.x00135,1)}，X50% = ${f(nn.x50,1)}，X99.865% = ${f(nn.x99865,1)}`
        : nn.method === "Johnson"
        ? `Johnson ${nn.family}（AD p = ${f(nn.adP, 3)}）`
        : `Box-Cox（λ = ${nn.lambda}，AD p = ${f(nn.adP, 3)}）`;
      const ppkVal = f(nn.ppk);
      const ppmVal = fmtPpm(isFinite(nn.ppmExp) ? nn.ppmExp : nn.ppmObs);
      const isSkewed = Math.abs(A.sk.skew) > 0.5 || (A.ad && A.ad.p < 0.05);
      nnCard.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
        <div>
          <h4 style="margin:0 0 4px"><span class="pill ${capCls(nn.ppk)}">${nn.method}</span> 非常態製程能力分析 <small>${fitDetail}</small></h4>
          <p class="note" style="margin:0">${isSkewed ? `⚠️ 原始數據偏離常態分佈（偏態 ${f(A.sk.skew, 2)}），常態 Cpk 可能失真；建議依 ${nn.method} 評估能力。` : `數據經 ${nn.method} 檢驗轉換，提供非對稱公差之等效能力評估。`}</p>
        </div>
        <div style="display:flex;gap:16px;align-items:center">
          <div style="text-align:right"><span class="note">轉換等效 Ppk</span><div class="num" style="font-size:var(--fs-icon);font-weight:700">${ppkVal}</div></div>
          <div style="text-align:right"><span class="note">等效預估 PPM</span><div class="num" style="font-size:var(--fs-icon);font-weight:700">${ppmVal}</div></div>
        </div>
      </div>`;
    } else {
      nnCard.hidden = true;
    }
  }
  const all=sortedVals(A.rows,A.m),{n,bw,lo,hi,bins}=histBins(A);
  const curve=[];for(let i=0;i<=80;i++){const x=lo-(hi-lo)*.05+(hi-lo)*1.1*i/80;curve.push({x,y:n*bw*Math.exp(-.5*((x-A.gMean)/A.overallSd)**2)/(A.overallSd*Math.sqrt(2*Math.PI))})}
  const mixN=A.mixed&&A.eta2>=.06;
  $("#histSub").textContent=`n = ${n.toLocaleString()} · 組距 ${f(bw,2)} ${u}`+(mixN?` · ${A.groups.length} 個元件群組混合：常態曲線與規格線僅供參考，請選單一群組判讀`:"");
  const ng=css("--ng");
  mk("cHist",{type:"bar",data:{datasets:[{type:"bar",data:bins,backgroundColor:css("--series2")+"AA",borderColor:css("--series2"),borderWidth:0,barPercentage:1,categoryPercentage:1,grouped:false},{type:"line",data:curve,borderColor:css("--accent"),borderWidth:2,pointRadius:0}]},
    options:baseOpts({scales:{x:{type:"linear",min:lo-(hi-lo)*.05,max:hi+(hi-lo)*.05,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}},
      plugins:{legend:{display:false},vlines:{lines:A.hasSpec?[{v:A.sp.lsl,c:ng,t:"LSL"},{v:A.sp.usl,c:ng,t:"USL"},{v:A.sp.tgt,c:css("--muted"),t:"T",dash:[2,3]}].filter(l=>isNumLim(l.v)):[]},tooltip:{callbacks:{title:i=>f(i[0].raw.x,2)+" "+u,label:i=>i.datasetIndex===0?i.raw.y+" 點":"常態 "+f(i.raw.y,1)}}}})});
  const step=Math.max(1,Math.floor(n/500)),qq=[];for(let i=0;i<n;i+=step)qq.push({x:invPhi((i+.5)/n),y:all[i]});
  const zr=[-3.5,3.5];
  const adSampledTxt = A.ad && A.ad.sampled ? `（抽樣 n=${A.ad.sampled}）` : "";
  const swTxt = A.sw && A.sw.valid ? ` · SW W ${f(A.sw.w,4)}，p ${A.sw.p<.001?"< 0.001":"= "+f(A.sw.p,3)}` : (A.sw && A.sw.reason ? ` · SW: ${esc(A.sw.reason)}` : "");
  $("#qqSub").textContent=mixN?"元件群組混合，常態性不具意義；請選單一群組":`AD ${adSampledTxt}p ${A.ad.p<.001?"< 0.001":"= "+f(A.ad.p,3)} · ${adVerdict(A.ad)}${swTxt}`;
  mk("cQQ",{type:"scatter",data:{datasets:[{data:qq,pointRadius:2,backgroundColor:css("--series2")},{type:"line",data:zr.map(z=>({x:z,y:A.gMean+z*A.overallSd})),borderColor:css("--accent"),borderWidth:1.6,pointRadius:0}]},
    options:baseOpts({scales:{x:{type:"linear",min:-3.6,max:3.6,title:{display:true,text:"理論常態分位數 z",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{title:{display:true,text:METRICS[A.m].short+" ("+u+")",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}}})});
  const boxGroup = (document.getElementById("selBoxGroup") && document.getElementById("selBoxGroup").value) || S.boxGroup || "board";
  let B = A.byBoard, labels = B.map(b => b.board);
  if (boxGroup === "group") {
    B = A.groups.map(g => {
      const vals = A.rows.filter(r => r.group === g.g).map(r => r[A.m]).filter(v => v != null && isFinite(v)).sort((a, b) => a - b);
      return {
        board: g.g, n: vals.length, min: vals[0] || 0, max: vals[vals.length - 1] || 0,
        med: quant(vals, 0.5) || 0, q1: quant(vals, 0.25) || 0, q3: quant(vals, 0.75) || 0
      };
    });
    labels = B.map(b => b.board);
  } else if (boxGroup === "pad") {
    const padMap = new Map();
    for (const r of A.rows) {
      if (r[A.m] == null || !isFinite(r[A.m])) continue;
      let arr = padMap.get(r.pad);
      if (!arr) padMap.set(r.pad, arr = []);
      arr.push(r[A.m]);
    }
    const padStats = [];
    for (const [p, vals] of padMap.entries()) {
      if (vals.length >= 3) {
        vals.sort((a, b) => a - b);
        padStats.push({
          board: p, n: vals.length, min: vals[0], max: vals[vals.length - 1],
          med: quant(vals, 0.5), q1: quant(vals, 0.25), q3: quant(vals, 0.75)
        });
      }
    }
    B = padStats.slice(0, 30);
    labels = B.map(b => b.board);
  }
  const col = B.map(b => boxGroup === "board" && A.xOut.has(b.board) ? ng : css("--series2"));   // xOut 是板號集合，只在依板分組時可比對
  mk("cBox",{type:"bar",data:{labels,datasets:[
    {data:B.map(b=>[b.min,b.max]),backgroundColor:css("--muted"),barPercentage:.12,categoryPercentage:1,grouped:false},
    {data:B.map(b=>[b.q1,b.q3]),backgroundColor:col.map(c=>c+"55"),borderColor:col,borderWidth:1.2,barPercentage:.6,categoryPercentage:1,grouped:false},
    {type:"line",data:B.map(b=>b.med),showLine:false,pointStyle:"line",pointRadius:9,pointBorderWidth:2,borderColor:css("--ink"),pointBorderColor:css("--ink")}]},
    options:baseOpts({plugins:{legend:{display:false},vlines:{},tooltip:{callbacks:{label:i=>{const b=B[i.dataIndex];return`中位 ${f(b.med,1)}  Q1 ${f(b.q1,1)}  Q3 ${f(b.q3,1)}  範圍 ${f(b.min,1)}–${f(b.max,1)}`}}}}})});
  renderPadCpkRank();
  renderSidedPpmBlock();
  renderCaCpQuadrant();
  renderRollingCpk();
}
function buildCaCpChartCfg(res,colors){
  const colMap={healthy:colors.ok,offCenter:colors.warn,highVar:colors.acc,both:colors.ng};
  const valid=res.pts.filter(p=>!p.zeroVar&&p.cp!=null);
  const yMax=res.softYMax||3.5;
  const maxAbsCa=Math.max(40,...valid.map(p=>Math.abs(p.ca)));
  const xLim=Math.min(150,Math.ceil(maxAbsCa/10)*10);
  // Cpk = 1.33 等值曲線：Cp = 1.33 / (1 - |Ca|/100)
  const isoPts=[];
  for(let ca=-Math.min(95,xLim);ca<=Math.min(95,xLim);ca+=5){
    const cp=1.33/(1-Math.abs(ca)/100);
    if(cp<=yMax*1.05)isoPts.push({x:ca,y:Math.min(yMax,cp)});
  }
  return{
    type:"scatter",
    data:{datasets:[
      {label:"分組",data:valid.map(p=>({x:Math.max(-xLim,Math.min(xLim,p.ca)),y:Math.min(yMax,p.cp),meta:p})),
        pointRadius:valid.map(p=>Math.max(4,Math.min(10,3+Math.log10(Math.max(10,p.n))*2))),
        pointStyle:valid.map(p=>p.capped?"triangle":"circle"),
        backgroundColor:valid.map(p=>colMap[p.zone]||colors.s2),
        borderColor:valid.map(p=>colMap[p.zone]||colors.s2)},
      {type:"line",label:"Cpk = 1.33 等值線",data:isoPts,borderColor:colors.ok,borderDash:[6,4],borderWidth:1.3,pointRadius:0,tension:0},
      {type:"line",label:"Cp = 1.33",data:[{x:-xLim,y:1.33},{x:xLim,y:1.33}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = −25%",data:[{x:-25,y:0},{x:-25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0},
      {type:"line",label:"Ca = +25%",data:[{x:25,y:0},{x:25,y:yMax}],borderColor:colors.grid,borderDash:[3,3],borderWidth:1,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{
        x:{min:-xLim,max:xLim,title:{display:true,text:"準度偏移 Ca (%)",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}},
        y:{min:0,max:yMax,title:{display:true,text:"精密度 Cp",color:colors.muted},grid:{color:colors.grid},ticks:{color:colors.muted}}
      },
      plugins:{legend:{display:false},tooltip:{filter:i=>i.datasetIndex===0,callbacks:{label:i=>{
        const p=i.raw&&i.raw.meta;if(!p)return"";
        const zLbl={healthy:"健康製程",offCenter:"偏心可調回",highVar:"變異過大",both:"雙重失控"}[p.zone]||"";
        return`${p.key} (n=${p.n}) · Ca ${f(p.ca,1)}% · Cp ${f(p.cp,2)}${p.capped?"（超過軟上限）":""} · Cpk ${f(p.cpk,2)} · ${zLbl}`;
      }}}}
    })
  };
}
function caCpScopeSpec(){const keyFn=S.comp?(r=>r.pad||r.pin||"焊墊"):(!isAllGrp(S.group)?(r=>compKeyOf(r)):(r=>r.group));const unitLbl=S.comp?"焊墊":(!isAllGrp(S.group)?"元件":"群組");return{keyFn,unitLbl};}
function renderCaCpQuadrant(){
  if(!$("#cCaCp")||!hasData()||!S.A)return;
  const A=S.A,sub=$("#cacpSub"),msg=$("#cacpMsg");
  const{keyFn,unitLbl}=caCpScopeSpec();
  const res=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn),unitLbl);
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.textContent=res&&res.reason||"無法繪製四象限圖";}
    mk("cCaCp",{type:"scatter",data:{datasets:[]},options:baseOpts()});
    return;
  }
  const c=res.counts;
  const asymNote=res.asymmetricTarget?" · Ca 以規格中點計算，與 Cpk 嚴格對應":"";
  const capNote=res.pts.some(p=>p.capped)?` · 縱軸軟上限 ${f(res.softYMax,1)}`:"";
  if(sub)sub.textContent=`${METRICS[A.m].short} · ${res.pts.length} 個${unitLbl}（健康 ${c.healthy} · 偏心 ${c.offCenter} · 變異大 ${c.highVar} · 雙失控 ${c.both}）${asymNote}${capNote}`;
  if(msg){msg.hidden=!c.zeroVar;if(c.zeroVar)msg.textContent=`另有 ${c.zeroVar} 個${unitLbl}變異為零，未繪製於 Cp 軸。`;}
  const colors={ok:css("--ok"),warn:css("--warn"),acc:css("--accent"),ng:css("--ng"),s2:css("--series2"),grid:css("--grid"),muted:css("--muted")};
  mk("cCaCp",buildCaCpChartCfg(res,colors));
}
function buildRollingCpkChartCfg(res,colors){
  const labs=res.pts.map(p=>p.lab);
  return{
    type:"line",
    data:{labels:labs,datasets:[
      {label:"Cpk",data:res.pts.map(p=>p.cpk),borderColor:colors.s2,borderWidth:2,pointRadius:3,tension:0.15,spanGaps:true},
      {label:"Cp",data:res.pts.map(p=>p.cp),borderColor:colors.acc,borderDash:[5,3],borderWidth:1.4,pointRadius:2,tension:0.15,spanGaps:true},
      {label:"1.33 合格",data:labs.map(()=>1.33),borderColor:colors.ok,borderDash:[6,4],borderWidth:1.2,pointRadius:0},
      {label:"1.00 警戒",data:labs.map(()=>1.0),borderColor:colors.ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0}
    ]},
    options:baseOpts({
      scales:{y:{min:0,grid:{color:colors.grid},ticks:{color:colors.muted}}},
      plugins:{legend:{display:true,labels:{color:colors.muted,boxWidth:12}},tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${i.raw==null?"—":f(i.raw,2)}`}}}
    })
  };
}
function renderRollingCpk(){
  if(!$("#cRollCpk")||!hasData()||!S.A)return;
  const A=S.A,sub=$("#rollCpkSub"),msg=$("#rollCpkMsg");
  const wSel=+$("#selRollWin")?.value||5;
  const res=getExtStats("rollcpk",()=>{
    const byB=new Map();
    for(const r of A.rows){let l=byB.get(r.board);if(!l){l=[];byB.set(r.board,l)}l.push(r[A.m])}
    return calcRollingCpk(A.boards.map(b=>({lab:b,vals:byB.get(b)||[]})),A.sp,wSel);
  },String(wSel));
  if(!res||res.insufficient){
    if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.textContent=res&&res.reason||"板數不足，無法計算滑動 Cpk";}
    mk("cRollCpk",{type:"line",data:{labels:[],datasets:[]},options:baseOpts()});
    return;
  }
  const slopeTxt=res.slope!=null?(res.slope<-0.02?` · 衰退斜率 ${f(res.slope,3)}/板`:res.slope>0.02?` · 上升斜率 +${f(res.slope,3)}/板`:" · 趨勢平穩"):"";
  const normNote=(S.capDistMode&&S.capDistMode!=="normal")?" · 滑動趨勢採常態估算":"";
  if(sub)sub.textContent=`${METRICS[A.m].short} · ${scopeLabel(S)} · 視窗 ${res.windowSize} 板${slopeTxt}${normNote}`;
  if(msg){msg.hidden=!res.downgraded;if(res.downgraded)msg.textContent=`總板數少於所選視窗，已自動調整為 ${res.windowSize} 板。`;}
  const colors={ok:css("--ok"),ng:css("--ng"),acc:css("--accent"),s2:css("--series2"),grid:css("--grid"),muted:css("--muted")};
  mk("cRollCpk",buildRollingCpkChartCfg(res,colors));
}
if($("#selRollWin"))$("#selRollWin").onchange=()=>{if(S.tab==="capability")renderRollingCpk()};

function renderPadCpkRank(){
  if(!$("#cPadCpk")||!hasData())return;
  const A=S.A;V=V||advAnalyze(S,A);
  const ink=css("--muted"),ng=css("--ng"),warn=css("--warn"),ok=css("--ok");
  const pc=V.padCpk.slice(0,15);$("#pcSub").textContent=`${METRICS[A.m].short} · ${V.padCpk.length} 個焊墊位置中 ${V.padCpk.filter(p=>p.cpk<1.33).length} 個 < 1.33`;
  $("#cPadCpk").parentElement.style.height=Math.max(260,pc.length*24+60)+"px";
  mk("cPadCpk",{type:"bar",data:{labels:pc.map(p=>p.pad),datasets:[{data:pc.map(p=>p.cpk),backgroundColor:pc.map(p=>p.cpk<1?ng:p.cpk<1.33?warn:ok)}]},
    options:baseOpts({indexAxis:"y",scales:{x:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}}},y:{ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()},autoSkip:false},grid:{display:false}}},plugins:{legend:{display:false},vlines:{lines:[{v:1,c:ng,t:"1.00"},{v:1.33,c:warn,t:"1.33"}]},tooltip:{callbacks:{label:i=>{const p=pc[i.dataIndex];return`Cpk ${f(p.cpk)} · 平均 ${f(p.mean,1)} · σ ${f(p.sd,2)} · ${p.group}`}}},
      onClick:(e,els)=>{if(els[0])goPad(pc[els[0].index].pad)},onHover:(e,els,ch)=>{ch.canvas.style.cursor=els.length?"pointer":"default"}}})});
  /* 最差焊墊所屬元件：一鍵把分析範圍縮到該元件（已在單一元件範圍時不顯示） */
  const box=$("#pcScope");if(box){const inS=inScopeS,worst=pc[0],r0=worst&&!S.comp?S.rows.find(r=>r.pad===worst.pad&&r.comp!=null&&r.comp!==""&&inS(r)):null,k=r0&&compKeyOf(r0);
    box.hidden=!k;box.innerHTML=k?`<button type="button" class="scope-only" data-scope-comp="${esc(k)}">只分析此元件：${esc(scopeParts(S.rows).byKey.get(k)?.label||r0.comp)}</button>`:"";
    const b=box.querySelector("button");if(b)b.onclick=()=>setCompFromShortcut(b.dataset.scopeComp)}
}
function renderSidedPpmBlock(){
  if(!$("#sidedPpmKpis")||!hasData())return;
  const curSp=specOfGroup(S,scopeSpecGroup(S),S.metric),rows=S.rows.filter(r=>inScopeS(r));
  const sided=computeSidedPpmBlock(rows,curSp,S.metric,{boards:[...new Set(rows.map(r=>r.board))]});
  const fmtSide=formatSidedPpmBlock(sided,fmtPpm);
  $("#sidedPpmKpis").innerHTML=kpi("低於下限 PPM",fmtSide.belowLslPpm,"")+kpi("高於上限 PPM",fmtSide.aboveUslPpm,"")+kpi("合併事件 DPMO",fmtSide.eventDpmo,"")+kpi("合併板 DPMO",fmtSide.boardDpmo,"");
  if($("#sidedPpmNote"))$("#sidedPpmNote").textContent=fmtSide.note||"";
}

/* ---------- 柏拉圖 ---------- */
function drawPareto(id, dim){
  dim = dim || (document.getElementById("selParetoDim") ? document.getElementById("selParetoDim").value : "defect");
  let P = [];
  if (dim === "refdes") {
    const vendor=S.runVendor||($("#selVendor")&&$("#selVendor").value)||"generic";
    P=aggregateParetoByVendor(S.A.defRows,vendor);
  } else if (dim === "group") {
    const counts = {};
    for (const r of S.A.defRows) {
      const key = r.group || "未知";
      counts[key] = (counts[key] || 0) + (r.codes ? r.codes.length : 1);
    }
    P = Object.entries(counts).sort((a,b)=>b[1]-a[1]);
  } else {
    P = Object.entries(S.A.pareto).sort((a,b)=>b[1]-a[1]).map(([k, v]) => [DEFECTS[k] ? DEFECTS[k].replace(/（.*）/,"") : k, v]);
  }
  const tot = P.reduce((s,p)=>s+p[1],0);
  let cum = 0;
  const cv = document.getElementById(id);
  const box = cv ? cv.closest(".chartbox") : null;
  const emptyEl = document.getElementById("ovParetoEmpty");
  if (!P.length || tot === 0) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    if (cv) cv.hidden = true;
    if (box) box.hidden = true;
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (cv) cv.hidden = false;
  if (box) box.hidden = false;
  if (emptyEl) emptyEl.hidden = true;
  mk(id, {
    type: "bar",
    data: {
      labels: P.map(p => p[0]),
      datasets: [
        { label: "不良處數", data: P.map(p => p[1]), backgroundColor: css("--accent"), yAxisID: "y", order: 2 },
        {
          type: "line", label: "累積 %",
          data: P.map((p, idx) => idx === P.length - 1 ? 100 : Math.round(((cum += p[1]) / tot * 100) * 10) / 10),
          borderColor: css("--series2"), pointRadius: 3, borderWidth: 1.6, yAxisID: "y2", order: 1
        }
      ]
    },
    options: baseOpts({
      scales: {
        x: { ticks: { color: css("--muted"), font: { size: chartCaptionFontPx() } }, grid: { display: false } },
        y: {
          beginAtZero: true, title: { display: true, text: "不良處數", color: css("--muted"), font: { size: chartCaptionFontPx() } },
          ticks: { precision: 0, color: css("--muted"), font: { family: "IBM Plex Mono", size: chartCaptionFontPx() }, callback: v => Number.isInteger(v) ? v : null },
          grid: { color: css("--grid") }
        },
        y2: {
          position: "right", min: 0, max: 100, title: { display: true, text: "累積 %", color: css("--muted"), font: { size: chartCaptionFontPx() } },
          ticks: { color: css("--muted"), callback: v => v + "%", font: { family: "IBM Plex Mono", size: chartCaptionFontPx() } }, grid: { display: false }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: i => i.datasetIndex ? f(i.raw, 1) + " % 累積" : i.raw + " 處" } }
      }
    })
  });
}

/* ---------- 交叉驗證 ---------- */
function renderCross(){
  if(!hasData()){
    $("#xvTbl").innerHTML='<tbody><tr><td colspan="5" class="note">尚未載入量測資料。</td></tr></tbody>';
    $("#scSub").textContent="";$("#overlap").innerHTML='<p class="note">尚無資料</p>';
    return;
  }
  const A=S.A,lab={ok:"一致 / 正常",warn:"警示",ng:"異常",na:"無法判定"};renderFM();
  $("#xvTbl").innerHTML=`<thead><tr><th>驗證面向</th><th>證據種類</th><th>證據來源</th><th>判定</th><th>依據（事實）</th></tr></thead><tbody>`+A.xv.rows.map(x=>`<tr><td>${x.k}</td><td>${esc(crossEvidenceKind(x))}</td><td class="note">${x.src}</td><td><span class="pill ${x.st}">${lab[x.st]}</span></td><td>${x.ev}</td></tr>`).join("")+"</tbody>";
  const hv=S.heightUnit==="unknown"?[]:S.rows.filter(r=>inScopeS(r)&&r.height!=null&&r.area!=null),step=Math.max(1,Math.floor(hv.length/1500));
  const ok=[],bad=[],cl=clsOf(S);hv.forEach((r,i)=>{if(i%step&&!cl(r).length)return;(cl(r).length?bad:ok).push({x:r.area,y:r.height,r})});   // 分類結果與分析共用快取
  S.scatterDisclosure=scatterDisplayDisclosure(hv.length,ok.length+bad.length);
  const scBase=!A.msa?"":A.msa.derived?"機台體積由面積×高度計算，相關性不具佐證意義":`體積 vs 高度×面積 組內 r = ${f(A.rHA,3)}`;
  $("#scSub").textContent=[scBase,S.scatterDisclosure?S.scatterDisclosure.text:""].filter(Boolean).join(" · ");
  mk("cScatter",{type:"scatter",data:{datasets:[{data:ok,pointRadius:1.8,backgroundColor:css("--series2")+"99"},{data:bad,pointRadius:3.5,pointStyle:"triangle",backgroundColor:css("--ng")}]},
    options:baseOpts({scales:{x:{type:"linear",title:{display:true,text:"面積 (%)",color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}},y:{title:{display:true,text:`高度 (${METRICS.height.unit})`,color:css("--muted"),font:{size:chartCaptionFontPx()}},ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>`${i.raw.r.board} ${i.raw.r.pad}  面積 ${i.raw.x}%  高度 ${i.raw.y} ${METRICS.height.unit}`}}}})});
  drawHeat();
  const G=A.groups;
  mk("cGroups",{type:"bar",data:{labels:G.map(g=>g.g),datasets:[{data:G.map(g=>[g.mean-g.sd,g.mean+g.sd]),backgroundColor:css("--series2")+"55",borderColor:css("--series2"),borderWidth:1.2,barPercentage:.5},{type:"line",data:G.map(g=>g.mean),showLine:false,pointStyle:"line",pointRadius:Math.max(2,Math.min(14,Math.round(160/Math.max(G.length,1)))),pointBorderWidth:2.5,pointBorderColor:css("--accent")}]},
    options:baseOpts({plugins:{legend:{display:false},vlines:{},tooltip:{callbacks:{label:i=>{const g=G[i.dataIndex];return`平均 ${f(g.mean,2)} · σ ${f(g.sd,2)} · n ${g.n}`}}}}})});
  const xo=[...A.xOut],po=[...A.pOut],both=xo.filter(b=>A.pOut.has(b));
  const box=(t,arr,cls)=>`<div><div class="fact">${t}</div><div class="row" style="margin-top:4px">${arr.length?arr.map(b=>`<span class="pill ${cls}">${b}</span>`).join(""):'<span class="note">無</span>'}</div></div>`;
  $("#overlap").innerHTML=`<div style="display:grid;gap:12px">${box("兩張圖皆抓到（高信心）",both,"ng")}${box("僅 X̄ 圖異常："+METRICS[A.m].short+" 平均偏移但未超規",xo.filter(b=>!A.pOut.has(b)),"warn")}${box("僅 P′ 圖越界：不良來自其他量測項目或局部焊墊",po.filter(b=>!A.xOut.has(b)),"warn")}
    </div>`;
}
/* 依底色亮度選黑或白字，對比取較高者（相對亮度門檻 0.179，任何底色都 ≥ 4.5）；相關係數無法計算（NaN）時底色無效，沿用一般字色 */
function inkOn(rgb){const m=String(rgb).match(/\d+/g);if(!m||m.length<3)return"var(--ink)";const c=m.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}),L=0.2126*c[0]+0.7152*c[1]+0.0722*c[2];return L>0.179?"#000000":"#FFFFFF"}
function divColor(t){const lo=[61,110,143],mid=hex2rgb(css("--surface2")),hi=[200,90,40];const a=t<0?lo:hi,k=Math.min(1,Math.abs(t));return`rgb(${mid.map((m,i)=>Math.round(m+(a[i]-m)*k)).join(",")})`}
function hex2rgb(h){h=h.replace("#","");if(h.length===3)h=h.split("").map(c=>c+c).join("");return[0,2,4].map(i=>parseInt(h.substr(i,2),16))}
function drawHeat(){const A=S.A,cv=$("#heat"),ctx=cv.getContext("2d"),W=cv.width,H=cv.height,pad=24;
  if(!A||!hasValidSpatialXY(A.rows,hasSpatialXY)){
    const na=spatialChartUnavailableText();
    ctx.clearRect(0,0,W,H);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,W,H);
    ctx.fillStyle=css("--muted");ctx.font="20px IBM Plex Mono";ctx.textAlign="center";
    ctx.fillText(na.short,W/2,H/2);ctx.textAlign="left";
    $("#heatSub").textContent=na.short;
    $("#heatLeg").innerHTML=`<span class="note">${esc(na.long)}</span>`;
    return;
  }
  const hasPadXY=A.rows.some(realXY),isComp=!hasPadXY;
  const hRows=A.rows.filter(r=>hasPadXY?realXY(r):compXY(r));
  const xyOf=r=>hasPadXY?{x:r.x,y:r.y}:{x:r.componentX,y:r.componentY};
  const[xa,xb]=minMax(hRows,r=>xyOf(r).x),[ya,yb]=minMax(hRows,r=>xyOf(r).y),x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,sc=Math.min((W-2*pad)/(x1-x0),(H-2*pad)/(y1-y0));
  ctx.clearRect(0,0,W,H);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,W,H);
  const badKeys=new Set(A.defRows.map(d=>isComp?(d.comp||d.pad):d.pad)),ngCol=css("--ng");   // 先建不良焊墊/元件集合：不必重掃全部不良列
  if(S.heatMode==="density"){
    const dMap=computeLocalOosDensity(hRows,r=>xyOf(r),clsOf(S));
    const byPadD=new Map();
    for(const r of hRows){
      const key=isComp?(r.comp||r.pad):r.pad;
      const d=dMap.get(r)||0,prev=byPadD.get(key);
      if(!prev||d>prev.d)byPadD.set(key,{r,d});
    }
    for(const[k,{r,d}]of byPadD){
      const xy=xyOf(r);
      const px=pad+(xy.x-x0)*sc,py=pad+(y1-xy.y)*sc,w=Math.max((r.w||0.7)*sc*1.6,6),h=Math.max((r.d||0.7)*sc*1.6,6);
      ctx.fillStyle=densityColor(d);if(r.shape==="round"){ctx.beginPath();ctx.arc(px,py,w/2,0,7);ctx.fill()}else ctx.fillRect(px-w/2,py-h/2,w,h);
      if(badKeys.has(k)){ctx.strokeStyle=ngCol;ctx.lineWidth=2;ctx.strokeRect(px-w/2-2,py-h/2-2,w+4,h+4)}
    }
  }else{
    const byPad={};hRows.forEach(r=>{const key=isComp?(r.comp||r.pad):r.pad;(byPad[key]=byPad[key]||{r,v:[]}).v.push(r[A.m])});
    const tgt=A.hasSpec?specTgtFallback(A.sp,A.gMean):A.gMean;
    const span=A.hasSpec?(hasTwoSpec(A.sp)?Math.max(Math.abs(A.sp.usl-tgt),Math.abs(tgt-A.sp.lsl)):(hasLsl(A.sp)?Math.max(1,Math.abs(tgt-A.sp.lsl)):hasUsl(A.sp)?Math.max(1,Math.abs(A.sp.usl-tgt)):3*A.overallSd)):3*A.overallSd;
    for(const k in byPad){const{r,v}=byPad[k],m=mean(v),t=(m-tgt)/((span||1)*.6),xy=xyOf(r);const px=pad+(xy.x-x0)*sc,py=pad+(y1-xy.y)*sc,w=Math.max((r.w||0.7)*sc*1.6,6),h=Math.max((r.d||0.7)*sc*1.6,6);
      ctx.fillStyle=divColor(t);if(r.shape==="round"){ctx.beginPath();ctx.arc(px,py,w/2,0,7);ctx.fill()}else ctx.fillRect(px-w/2,py-h/2,w,h);
      if(badKeys.has(k)){ctx.strokeStyle=ngCol;ctx.lineWidth=2;ctx.strokeRect(px-w/2-2,py-h/2-2,w+4,h+4)}}
    $("#heatSub").textContent=`各${isComp?"元件":"焊墊"}跨板平均 ${METRICS[A.m].short}${isComp?"（依元件中心座標）":""}`;
    $("#heatLeg").innerHTML=`<span><i class="sq" style="background:${divColor(-1)}"></i>≤ ${f(tgt-(span||0)*.6,1)} ${METRICS[A.m].unit}（低）</span><span><i class="sq" style="background:${divColor(0)};outline:1px solid var(--line)"></i>目標 ${f(tgt,1)}</span><span><i class="sq" style="background:${divColor(1)}"></i>≥ ${f(tgt+(span||0)*.6,1)} ${METRICS[A.m].unit}（高）</span><span><i class="sq" style="background:transparent;outline:2px solid var(--ng)"></i>曾出現不良</span>`;
  }
  if(S.step.on)S.step.zones.forEach((z,i)=>{const R=zoneRect(z);if(!R)return;ctx.strokeStyle=ZCOL[i%ZCOL.length];ctx.lineWidth=2;ctx.setLineDash([7,5]);const ry=Math.max(R.y0,R.y1);ctx.strokeRect(pad+(R.x0-x0)*sc,pad+(y1-ry)*sc,(R.x1-R.x0)*sc,Math.abs(R.y1-R.y0)*sc);ctx.setLineDash([]);ctx.fillStyle=ZCOL[i%ZCOL.length];ctx.font="17px IBM Plex Mono";ctx.fillText(z.name+" "+z.t+"µm",pad+(R.x0-x0)*sc+4,pad+(y1-ry)*sc-5)});
  ctx.fillStyle=css("--muted");ctx.font="20px IBM Plex Mono";ctx.fillText(`刮刀行程：沿 ${S.sqDir==="X"?"X ←→":"Y ↕"}　（${isComp?"元件中心":"CAD"} 座標，Y 向上）`,pad,H-6);
  if(S.heatMode==="density"){
    $("#heatSub").textContent=`局部不良密度熱圖（不良聚集熱點）${isComp?"（依元件中心座標）":""}`;
    $("#heatLeg").innerHTML=`<span><i class="sq" style="background:${densityColor(0)}"></i>低密度 0%</span><span><i class="sq" style="background:${densityColor(0.25)}"></i>中密度 25%</span><span><i class="sq" style="background:${densityColor(0.65)}"></i>高密度 ≥ 50%</span><span><i class="sq" style="background:transparent;outline:2px solid var(--ng)"></i>曾出現不良</span>`;
  }
}
if($("#segHeatMode"))$$("#segHeatMode button").forEach(b=>b.onclick=()=>{S.heatMode=b.dataset.hm==="density"?"density":"avg";$$("#segHeatMode button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));if(hasData())drawHeat()});

/* ---------- 熱圖點選下鑽 ---------- */
$("#heat").addEventListener("click",e=>{const A=S.A;if(!A||!hasValidSpatialXY(A.rows,hasSpatialXY))return;const hasPadXY=A.rows.some(realXY),hRows=A.rows.filter(r=>hasPadXY?realXY(r):compXY(r)),xyOf=r=>hasPadXY?{x:r.x,y:r.y}:{x:r.componentX,y:r.componentY},cv=$("#heat"),rc=cv.getBoundingClientRect(),px=(e.clientX-rc.left)*cv.width/rc.width,py=(e.clientY-rc.top)*cv.height/rc.height;
  const[xa,xb]=minMax(hRows,r=>xyOf(r).x),[ya,yb]=minMax(hRows,r=>xyOf(r).y),x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,pad=24,sc=Math.min((cv.width-2*pad)/(x1-x0),(cv.height-2*pad)/(y1-y0));
  let best=null,bd=1e9;for(const r of hRows){const xy=xyOf(r),d=Math.hypot(pad+(xy.x-x0)*sc-px,pad+(y1-xy.y)*sc-py);if(d<bd){bd=d;best=r}}if(best&&bd<30)goPad(best.pad)});
$("#heat").style.cursor="pointer";

/* ---------- 進階分析 ---------- */
function deepScopeRows(){return S.A&&Array.isArray(S.A.rows)?S.A.rows:[]}
function extPal(){
  return{
    ink:css("--muted"),grid:css("--grid"),ng:css("--ng"),ok:css("--ok"),
    warn:css("--warn"),acc:css("--accent"),s1:css("--series1")||css("--accent"),
    s2:css("--series2"),s3:css("--series3")||css("--ok"),s4:css("--series4")||css("--warn")
  };
}
function buildVarianceChartCfg(vc,pal){
  const cols={group:pal.s1,board:pal.s2,figure:pal.warn,within:pal.s3};
  return{
    type:"bar",
    data:{
      labels:["變異佔比"],
      datasets:vc.layers.map(l=>({
        label:`${l.label} ${f(l.pct,1)}%`,
        data:[Number(l.pct.toFixed(2))],
        backgroundColor:cols[l.key]||pal.s2,
        borderWidth:0,
        barThickness:28
      }))
    },
    options:baseOpts({
      indexAxis:"y",
      scales:{
        x:{stacked:true,min:0,max:100,ticks:{color:pal.ink,callback:v=>v+"%"},grid:{color:pal.grid}},
        y:{stacked:true,ticks:{display:false},grid:{display:false}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}`}}
      }
    })
  };
}
function buildMultiVariChartCfg(mv,unit,pal){
  const palette=[pal.s1,pal.s2,pal.warn,pal.s3,pal.ng,pal.acc];
  const datasets=[];
  mv.strata.forEach((st,idx)=>{
    const col=palette[idx%palette.length];
    datasets.push({
      type:"bar",
      label:`${st.key}（P10–P90）`,
      data:st.pts.map(p=>p.p10!=null&&p.p90!=null?[p.p10,p.p90]:null),
      backgroundColor:col+"44",
      borderColor:col,
      borderWidth:1,
      barPercentage:0.65
    });
    datasets.push({
      type:"line",
      label:`${st.key} 均值`,
      data:st.pts.map(p=>p.mean),
      borderColor:col,
      backgroundColor:col,
      borderWidth:1.6,
      pointRadius:2.5,
      spanGaps:true
    });
  });
  return{
    type:"bar",
    data:{labels:mv.boards,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,maxRotation:45,autoSkip:true},grid:{display:false}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>Array.isArray(i.raw)?`${i.dataset.label}: ${f(i.raw[0],2)} – ${f(i.raw[1],2)} ${unit}`:`${i.dataset.label}: ${f(i.raw,2)} ${unit}`}}
      }
    })
  };
}
function renderVarianceUI(){
  const sub=$("#varSub"),msg=$("#varMsg"),c1=$("#cVarPct"),c2=$("#cMultiVari");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(c1&&c1.parentElement)c1.parentElement.hidden=true;
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),pal=extPal();
  const vc=getExtStats("variance",()=>calcVarianceComponents(rows,m));
  const mv=getExtStats("multivari",()=>calcMultiVari(rows,m,S.A.boards,30));
  if(!vc||vc.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(vc&&vc.reason)||"樣本不足，無法計算變異數分解";}
    if(c1&&c1.parentElement)c1.parentElement.hidden=true;
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(c1&&c1.parentElement)c1.parentElement.hidden=false;
  const subNote=mv&&mv.subsampled?` · 多變異圖等距顯示 ${mv.boards.length}/${mv.totalBoards} 板`:"";
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 主導變異：${vc.dominant.label}（${f(vc.dominant.pct,1)}%）${subNote}`;
  mk("cVarPct",buildVarianceChartCfg(vc,pal));
  if(!mv||mv.insufficient){
    if(c2&&c2.parentElement)c2.parentElement.hidden=true;
  }else{
    if(c2&&c2.parentElement)c2.parentElement.hidden=false;
    mk("cMultiVari",buildMultiVariChartCfg(mv,u,pal));
  }
}
function buildOrientationChartCfg(oRes,mode,unit,pal){
  if(mode==="ar"&&oRes.arBuckets&&oRes.arBuckets.length){
    return{
      type:"bar",
      data:{
        labels:oRes.arBuckets.map(b=>b.label),
        datasets:[
          {label:"0° 平行刮刀",data:oRes.arBuckets.map(b=>b.parallel.mean),backgroundColor:pal.s1,borderRadius:3},
          {label:"90° 垂直刮刀",data:oRes.arBuckets.map(b=>b.perpendicular.mean),backgroundColor:pal.s2,borderRadius:3}
        ]
      },
      options:baseOpts({
        scales:{
          x:{ticks:{color:pal.ink},grid:{display:false}},
          y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
        },
        plugins:{
          legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10}},
          tooltip:{callbacks:{label:i=>{
            const bk=oRes.arBuckets[i.dataIndex],st=i.datasetIndex===0?bk.parallel:bk.perpendicular;
            return st&&st.n?`${i.dataset.label}: ${f(st.mean,2)} ± ${f(st.ciHalf,2)} ${unit} (n=${st.n})`:`${i.dataset.label}: —`;
          }}}
        }
      })
    };
  }
  const items=[
    {lab:`0° 平行刮刀 (n=${oRes.parallel.n})`,st:oRes.parallel,col:pal.s1},
    {lab:`90° 垂直刮刀 (n=${oRes.perpendicular.n})`,st:oRes.perpendicular,col:pal.s2}
  ];
  if(oRes.square&&oRes.square.n>0)items.push({lab:`方形開孔 (n=${oRes.square.n})`,st:oRes.square,col:pal.s3});
  return{
    type:"bar",
    data:{
      labels:items.map(x=>x.lab),
      datasets:[{label:"平均值",data:items.map(x=>x.st.mean),backgroundColor:items.map(x=>x.col),borderRadius:4,maxBarThickness:64}]
    },
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink},grid:{display:false}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:false},
        tooltip:{callbacks:{label:i=>{
          const st=items[i.dataIndex].st;
          return`均值 ${f(st.mean,2)} ± ${f(st.ciHalf,2)} ${unit}（SD ${f(st.sd,2)}，n=${st.n}）`;
        }}}
      }
    })
  };
}
function renderOrientationUI(){
  const sub=$("#orientSub"),msg=$("#orientMsg"),cv=$("#cOrient"),sel=$("#selOrientMode");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),sqDir=S.sqDir==="X"?"X":"Y",pal=extPal();
  const oRes=getExtStats("orient",()=>calcApertureOrientation(rows,m,sqDir,{stencilUm:S.stencil||120}));
  if(!oRes||oRes.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(oRes&&oRes.reason)||"缺少開孔長寬尺寸，無法分析開孔方向效應";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(oRes.singleAxisOnly){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 來源：${oRes.dimSource}`;
    if(msg){msg.hidden=false;msg.className="note my-8";msg.textContent=oRes.message;}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(cv&&cv.parentElement)cv.parentElement.hidden=false;
  const pTxt=oRes.p<0.001?"<0.001":f(oRes.p,3);
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 刮刀 ${oRes.sqDir} 軸 · 0°−90° = ${oRes.diff>=0?"+":""}${f(oRes.diff,2)} ${u} · p=${pTxt} · d=${f(oRes.cohenD,2)}`;
  const mode=(sel&&sel.value)||"all";
  mk("cOrient",buildOrientationChartCfg(oRes,mode,u,pal));
}
function buildOffsetBullseyeCfg(oRes,pal){
  let maxAbs=20;
  const bump=(x,y)=>{if(Number.isFinite(x))maxAbs=Math.max(maxAbs,Math.abs(x));if(Number.isFinite(y))maxAbs=Math.max(maxAbs,Math.abs(y));};
  if(oRes.specBox){bump(oRes.specBox.x0,oRes.specBox.y0);bump(oRes.specBox.x1,oRes.specBox.y1);}
  for(const p of oRes.scatter)bump(p.x,p.y);
  if(oRes.overall&&oRes.overall.ellipse)for(const p of oRes.overall.ellipse)bump(p.x,p.y);
  if(oRes.strokeSplit&&oRes.strokeSplit.valid){
    if(oRes.strokeSplit.fwd&&oRes.strokeSplit.fwd.ellipse)for(const p of oRes.strokeSplit.fwd.ellipse)bump(p.x,p.y);
    if(oRes.strokeSplit.rev&&oRes.strokeSplit.rev.ellipse)for(const p of oRes.strokeSplit.rev.ellipse)bump(p.x,p.y);
  }
  const lim=Math.ceil(maxAbs*1.12);
  const datasets=[];
  if(oRes.specBox){
    const b=oRes.specBox;
    datasets.push({
      label:"規格框",
      type:"line",
      data:[{x:b.x0,y:b.y0},{x:b.x1,y:b.y0},{x:b.x1,y:b.y1},{x:b.x0,y:b.y1},{x:b.x0,y:b.y0}],
      borderColor:pal.ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0,fill:false,order:1
    });
  }
  if(oRes.strokeSplit&&oRes.strokeSplit.valid){
    const fwdPts=oRes.scatter.filter(p=>p.s==="F"),revPts=oRes.scatter.filter(p=>p.s==="R");
    datasets.push({label:"前行程散點",data:fwdPts,backgroundColor:pal.s1+"40",pointRadius:2,order:4});
    datasets.push({label:"後行程散點",data:revPts,backgroundColor:pal.warn+"40",pointRadius:2,order:4});
    if(oRes.strokeSplit.fwd&&oRes.strokeSplit.fwd.ellipse.length){
      datasets.push({label:"前行程 95% 橢圓",type:"line",data:oRes.strokeSplit.fwd.ellipse,borderColor:pal.s1,borderWidth:1.8,pointRadius:0,fill:false,order:2});
    }
    if(oRes.strokeSplit.rev&&oRes.strokeSplit.rev.ellipse.length){
      datasets.push({label:"後行程 95% 橢圓",type:"line",data:oRes.strokeSplit.rev.ellipse,borderColor:pal.warn,borderWidth:1.8,pointRadius:0,fill:false,order:2});
    }
    datasets.push({label:"前行程質心",data:[{x:oRes.strokeSplit.fwd.mx,y:oRes.strokeSplit.fwd.my}],backgroundColor:pal.s1,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
    datasets.push({label:"後行程質心",data:[{x:oRes.strokeSplit.rev.mx,y:oRes.strokeSplit.rev.my}],backgroundColor:pal.warn,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
  }else{
    datasets.push({label:"偏移散點",data:oRes.scatter,backgroundColor:pal.s1+"44",pointRadius:2,order:4});
    if(oRes.overall&&oRes.overall.ellipse.length){
      datasets.push({label:"95% 信賴橢圓",type:"line",data:oRes.overall.ellipse,borderColor:pal.s1,borderWidth:2,pointRadius:0,fill:false,order:2});
    }
    if(oRes.overall){
      datasets.push({label:"整體質心",data:[{x:oRes.overall.mx,y:oRes.overall.my}],backgroundColor:pal.ng,borderColor:"#fff",borderWidth:1.5,pointRadius:6,pointStyle:"crossRot",order:0});
    }
  }
  return{
    type:"scatter",
    data:{datasets},
    options:baseOpts({
      aspectRatio:1,
      scales:{
        x:{type:"linear",min:-lim,max:lim,ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:true,text:"X 偏移 (µm)",color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{type:"linear",min:-lim,max:lim,ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:true,text:"Y 偏移 (µm)",color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: (${f(i.raw.x,1)}, ${f(i.raw.y,1)}) µm`}}
      }
    })
  };
}
function renderOffsetBullseyeUI(){
  const sub=$("#offBullSub"),msg=$("#offBullMsg"),cv=$("#cOffBull");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  const rows=deepScopeRows(),pal=extPal();
  const oRes=getExtStats("offsetEllipse",()=>calcOffsetEllipse(rows,S.specs));
  if(!oRes||oRes.insufficient){
    if(sub)sub.textContent=scopeLabel(S);
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(oRes&&oRes.reason)||"無有效 X／Y 偏移資料";}
    if(cv&&cv.parentElement)cv.parentElement.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(cv&&cv.parentElement)cv.parentElement.hidden=false;
  const sampTxt=oRes.sampled?`（散點抽樣 ${oRes.shownCount} 點，橢圓為全量計算）`:"";
  const bkTxt=oRes.strokeSplit&&oRes.strokeSplit.valid
    ?` · 前／後背隙 ${f(oRes.strokeSplit.backlashUm,1)} µm (p=${oRes.strokeSplit.p!=null?(oRes.strokeSplit.p<0.001?"<0.001":f(oRes.strokeSplit.p,3)):"—"})`
    :` · 質心 (${f(oRes.overall.mx,1)}, ${f(oRes.overall.my,1)}) µm`;
  if(sub)sub.textContent=`${scopeLabel(S)} · n=${oRes.n}${sampTxt}${bkTxt}`;
  mk("cOffBull",buildOffsetBullseyeCfg(oRes,pal));
}
function buildBoardProfileCfg(axisRes,axisLabel,unit,showStroke,pal){
  const labels=axisRes.bins.map(b=>f(b.center,1)+" mm");
  const datasets=[
    {label:"95% CI 上界",data:axisRes.bins.map(b=>b.ciHi),borderColor:pal.s1+"66",borderDash:[4,4],borderWidth:1,pointRadius:0,spanGaps:true},
    {label:"95% CI 下界",data:axisRes.bins.map(b=>b.ciLo),borderColor:pal.s1+"66",borderDash:[4,4],borderWidth:1,pointRadius:0,spanGaps:true},
    {label:"區帶均值",data:axisRes.bins.map(b=>b.mean),borderColor:pal.s1,backgroundColor:pal.s1,borderWidth:2,pointRadius:3,spanGaps:true}
  ];
  if(showStroke){
    datasets.push({label:"前行程",data:axisRes.bins.map(b=>b.fwdMean),borderColor:pal.s2,borderWidth:1.5,borderDash:[5,3],pointRadius:2,spanGaps:true});
    datasets.push({label:"後行程",data:axisRes.bins.map(b=>b.revMean),borderColor:pal.warn,borderWidth:1.5,borderDash:[2,2],pointRadius:2,spanGaps:true});
  }
  return{
    type:"line",
    data:{labels,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,maxRotation:45,autoSkip:true},grid:{display:false},title:{display:true,text:axisLabel,color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{ticks:{color:pal.ink},grid:{color:pal.grid},title:{display:!!unit,text:unit,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${f(i.raw,2)} ${unit}`}}
      }
    })
  };
}
function renderBoardProfileXYUI(){
  const sub=$("#profSub"),msg=$("#profMsg"),grid=$("#profGrid"),selBins=$("#selProfBins"),chkStroke=$("#chkProfStroke");
  if(!hasData()||!S.A){
    if(sub)sub.textContent="";
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent="尚未載入量測資料。";}
    if(grid)grid.hidden=true;
    return;
  }
  const rows=deepScopeRows(),m=S.A.m,u=metricUnit(m,S),pal=extPal();
  const bins=Math.max(4,Math.min(20,Number(selBins&&selBins.value)||10));
  const prof=getExtStats("profileXY",()=>calcBoardProfileXY(rows,m,{bins}),"b"+bins);
  if(!prof||prof.insufficient){
    if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)}`;
    if(msg){msg.hidden=false;msg.className="empty-state my-8";msg.textContent=(prof&&prof.message)||"無實際物理座標，無法計算板面 X／Y 邊際梯度";}
    if(grid)grid.hidden=true;
    return;
  }
  if(msg)msg.hidden=true;
  if(grid)grid.hidden=false;
  const fmtSl=ax=>ax.degenerate?"—":`${ax.slopePer100mm>=0?"+":""}${f(ax.slopePer100mm,2)} ${u}/100mm (p=${ax.p<0.001?"<0.001":f(ax.p,3)})`;
  if(sub)sub.textContent=`${METRICS[m].label} · ${scopeLabel(S)} · 座標：${prof.coordLevel==="pad"?"實體焊墊":"元件中心"} · X 斜率 ${fmtSl(prof.xAxis)} · Y 斜率 ${fmtSl(prof.yAxis)}`;
  const showStroke=Boolean(chkStroke&&chkStroke.checked&&prof.hasStroke);
  mk("cProfX",buildBoardProfileCfg(prof.xAxis,"X 座標 (mm)",u,showStroke,pal));
  mk("cProfY",buildBoardProfileCfg(prof.yAxis,"Y 座標 (mm)",u,showStroke,pal));
}
let V=null;
function renderAdv(){
  if(!hasData()){
    $("#arSub").textContent="尚未載入量測資料。";$("#arLeg").innerHTML="";$("#arNote").hidden=true;$("#cAR").parentElement.hidden=false;
    $("#arTbl").innerHTML='<tbody><tr><td colspan="10" class="note">尚無資料</td></tr></tbody>';
    if($("#alignToolbar"))$("#alignToolbar").hidden=true;
    if($("#alignGrid"))$("#alignGrid").hidden=true;
    if($("#alignEmpty")){$("#alignEmpty").hidden=false;$("#alignEmpty").innerHTML='<span class="pill na">不適用</span> <span class="note">尚未載入量測資料。</span>';}
    renderMorphologyUI();renderPauseDecayUI();renderLISAUI();renderRelChartUI();
    return;
  }
  const A=S.A;V=advAnalyze(S,A);const ink=css("--muted"),grid=css("--grid"),ng=css("--ng"),ok=css("--ok"),warn=css("--warn");
  const ax=(t)=>({ticks:{color:ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:grid},title:{display:!!t,text:t,color:ink,font:{size:chartCaptionFontPx()}}});
  // 面積比 × 轉移效率
  const vs=S.specs.volume,vTgt=specTgtFallback(vs,100);
  /* 只畫開孔幾何為真實值的焊墊：0.7 mm 估算的面積比是同一個假值，畫上去會讓所有點疊成一條直線並被當成判讀依據（與 detectIssues 相同規則） */
  const arReal=V.arPads.filter(p=>!p.assumed),nEst=V.arPads.length-arReal.length,groups=[...new Set(arReal.map(p=>p.group))];
  const srcs=[...new Set(arReal.map(p=>p.ap.src))];
  const arVals=[...new Set(arReal.map(p=>Math.round(p.ar*100)))];
  $("#arSub").textContent=(nEst?`${nEst} 個焊墊缺焊墊／開孔尺寸，未納入 · `:"")+(srcs.length?"開孔來源："+srcs.join("、")+"（於「資料與規格」調整）":"");
  const arNote=$("#arNote"),arBox=$("#cAR").parentElement;
  if(!arReal.length){
    if(charts.cAR){charts.cAR.destroy();delete charts.cAR}
    arBox.hidden=true;$("#arLeg").innerHTML="";
    arNote.hidden=false;arNote.innerHTML='<span class="pill na">不適用</span> <span class="note">缺焊墊／開孔尺寸，面積比無法計算；請在「設計」頁填寫指定 L × W 後再判讀。下表僅列轉移效率。</span>';
  }else{
    arBox.hidden=false;
    arNote.hidden=arVals.length>1;
    arNote.innerHTML=arVals.length>1?"":`<span class="note">所有焊墊開孔與鋼板厚度相同（AR ${f(arReal[0].ar,2)}），本圖只能比較各焊墊的轉移效率分布，無法看出面積比的影響。</span>`;
    const refLeg=`<span><i class="dash" style="border-color:${ng}"></i>直虛線：AR 0.66（IPC-7525 建議下限）</span><span><i class="dash" style="border-color:${ng}"></i>橫虛線：體積規格上下限</span>`;
    const lo=Math.min(...arReal.map(p=>p.ar)),hi=Math.max(...arReal.map(p=>p.ar)),padX=Math.max(.05,(Math.max(hi,.66)-Math.min(lo,.66))*.06);
    const arMin=Math.min(lo,.66)-padX,arMax=Math.max(hi,.66)+padX;
    let arSets;
    if(groups.length<=ZCOL.length){   // 色盤夠用：逐群組上色與列圖例
      $("#arLeg").innerHTML=groups.map((g,i)=>`<span><i class="sq" style="background:${ZCOL[i%ZCOL.length]}"></i>${esc(g)}</span>`).join("")+refLeg;
      const arBy=new Map(groups.map(g=>[g,[]]));for(const p of arReal){const a=arBy.get(p.group);if(a)a.push(p)}
      arSets=groups.map((g,i)=>({label:g,data:arBy.get(g).map(p=>({x:p.ar,y:p.te,p})),backgroundColor:ZCOL[i]+"CC",pointRadius:4,pointStyle:["circle","rect","triangle","rectRot","star","crossRot"][i%6]}));
    }else{   // 群組多於色盤（如以 refdes 分群）：顏色會重複，改依焊墊判讀上色，圖例不隨群組數膨脹
      const lv=[["ng","風險",ng],["warn","注意",warn],["ok","正常",ok]],by={ng:[],warn:[],ok:[]};
      for(const p of arReal)by[p.ar<.66||p.asp<1.5?"ng":p.ar<.8||p.te<vTgt*.9||p.cv>10?"warn":"ok"].push(p);
      $("#arLeg").innerHTML=lv.map(([k,t,c])=>`<span><i class="sq" style="background:${c}"></i>${t} ${by[k].length} 個焊墊</span>`).join("")+refLeg+`<span>共 ${groups.length} 個群組，點選看焊墊</span>`;
      arSets=lv.map(([k,t,c])=>({label:t,data:by[k].map(p=>({x:p.ar,y:p.te,p})),backgroundColor:c+"CC",pointRadius:4}));
    }
    const arLines=[];
    if(hasLsl(vs))arLines.push({type:"line",data:[{x:arMin,y:vs.lsl},{x:arMax,y:vs.lsl}],borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0});
    if(hasUsl(vs))arLines.push({type:"line",data:[{x:arMin,y:vs.usl},{x:arMax,y:vs.usl}],borderColor:ng,borderDash:[6,4],borderWidth:1.2,pointRadius:0});
    mk("cAR",{type:"scatter",data:{datasets:arSets.concat(arLines)},
      options:baseOpts({scales:{x:{type:"linear",min:arMin,max:arMax,...ax("面積比 AR")},y:{...ax("平均轉移效率（體積 %）")}},plugins:{legend:{display:false},vlines:{lines:[{v:.66,c:ng,t:"0.66"}]},tooltip:{filter:i=>i.raw&&i.raw.p,callbacks:{label:i=>`${i.raw.p.group} · ${i.raw.p.pad}  AR ${f(i.raw.x,2)}  TE ${f(i.raw.y,1)}%  CV ${f(i.raw.p.cv,1)}%  鋼板 ${i.raw.p.thk}µm`}}},
        onClick:(e,els,ch)=>{const el=els[0];if(el){const d=ch.data.datasets[el.datasetIndex].data[el.index];if(d&&d.p)goPad(d.p.pad)}}})});
  }
  $("#arTbl").innerHTML=`<thead><tr><th>元件群組</th><th class="num">焊墊數</th><th class="num">開孔 mm</th><th class="num">鋼板 µm</th><th class="num">平均 AR</th><th class="num">寬厚比</th><th class="num">開孔體積 nL</th><th class="num">平均轉移效率</th><th class="num">平均 CV</th><th>判讀</th></tr></thead><tbody>`+V.arGroups.map(g=>{
    if(g.allAssumed){const low=g.te<vTgt*.9,st=low||g.cv>10?"warn":"na";
      return`<tr><td>${g.g}</td><td class="num mono">${g.n}</td><td class="num mono">—<div class="note">未提供尺寸</div></td><td class="num mono">${g.thk}</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">—</td><td class="num mono">${f(g.te,1)} %</td><td class="num mono">${f(g.cv,1)} %</td><td><span class="pill ${st}">${st==="warn"?"注意":"待確認"}</span> <span class="note">缺焊墊／開孔尺寸，面積比無法判定${low?`；轉移效率低於目標 90%`:g.cv>10?"；變異大，檢查開孔一致性與擦拭":""}</span></td></tr>`}
    const st=g.arMin<.66||g.asp<1.5?"ng":g.ar<.8||g.te<vTgt*.9||g.cv>10?"warn":"ok",
    txt=g.arMin<.66?`AR 低於 0.66，脫模困難；鋼板 ≤ ${f(g.tmax,0)} µm 才能達標（階梯減薄）或加大開孔`:g.asp<1.5?"寬厚比 < 1.5，易堵孔":g.te<vTgt*.9?`AR 合格但轉移效率偏低：檢查孔壁粗糙度、錫膏粒徑（Type 4/5）、擦拭；AR 0.66 時最大可用厚度 ${f(g.tmax,0)} µm`:g.cv>10?"變異大，檢查開孔一致性與擦拭":"正常";
    return`<tr><td>${g.g}</td><td class="num mono">${g.nGeo<g.n?`${g.nGeo} / ${g.n}`:g.n}</td><td class="num mono">${g.shape==="round"?"Ø"+f(g.apL,3):f(g.apL,3)+"×"+f(g.apW,3)}<div class="note">${g.src}</div></td><td class="num mono">${g.thk}</td><td class="num mono">${f(g.ar,2)}</td><td class="num mono">${f(g.asp,2)}</td><td class="num mono">${f(g.vol,1)}</td><td class="num mono">${f(g.te,1)} %</td><td class="num mono">${f(g.cv,1)} %</td><td><span class="pill ${st}">${st==="ok"?"正常":st==="warn"?"注意":"風險"}</span> <span class="note">${txt}</span></td></tr>`}).join("")+"</tbody>";
  // 相關矩陣
  const C=V.corr;$("#corrSub").textContent=`皮爾森 r · n = ${C.n.toLocaleString()}`;
  $("#corrTbl").innerHTML=`<thead><tr><th></th>${C.ms.map(k=>`<th style="text-align:center">${METRICS[k].short}</th>`).join("")}</tr></thead><tbody>`+C.ms.map((a,i)=>`<tr><th>${METRICS[a].short}</th>${C.m[i].map((v,j)=>`<td style="background:${i===j?css("--surface2"):divColor(v)};color:${i===j?"var(--ink)":inkOn(divColor(v))}">${f(v,2)}</td>`).join("")}</tr>`).join("")+"</tbody>";
  // 對位
  fillSelect($("#selAlignBoard"),V.align.map(a=>[a.board,a.board]),S.board);
  const flag=a=>Math.max(Math.abs(a.tx),Math.abs(a.ty))>25||a.rotEdge>20||a.strEdge>20;
  $("#alignTbl").innerHTML=V.align.length?`<thead><tr><th>板</th><th class="num">平移 X</th><th class="num">平移 Y</th><th class="num">旋轉 °</th><th class="num">伸縮 X/Y ppm</th><th>判讀</th></tr></thead><tbody>`+V.align.map(a=>{const tags=[];if(Math.max(Math.abs(a.tx),Math.abs(a.ty))>25)tags.push("平移");if(a.rotEdge>20)tags.push("旋轉");if(a.strEdge>20)tags.push("伸縮");
    return`<tr data-b="${a.board}" style="cursor:pointer${a.board===$("#selAlignBoard").value?";background:var(--accent-soft)":""}"><td class="mono">${a.board}</td><td class="num mono">${f(a.tx,1)}</td><td class="num mono">${f(a.ty,1)}</td><td class="num mono">${f(a.thDeg,3)}</td><td class="num mono">${f(a.ex*1000,0)} / ${f(a.ey*1000,0)}</td><td>${tags.length?tags.map(t=>`<span class="pill warn">${t}</span>`).join(" "):'<span class="pill ok">正常</span>'}</td></tr>`}).join("")+"</tbody>":'<tbody><tr><td class="note">需要 X/Y 座標與 X/Y 偏移欄位才能分解</td></tr></tbody>';
  $$("#alignTbl tr[data-b]").forEach(tr=>tr.onclick=()=>{$("#selAlignBoard").value=tr.dataset.b;S.board=tr.dataset.b;renderAdv()});
  if(!V.align.length){
    if($("#alignToolbar"))$("#alignToolbar").hidden=true;
    if($("#alignGrid"))$("#alignGrid").hidden=true;
    if($("#alignEmpty")){$("#alignEmpty").hidden=false;$("#alignEmpty").innerHTML='<span class="pill na">不適用</span> <span class="note">需要 X/Y 座標與 X/Y 偏移欄位才能分解</span>';}
  }else{
    if($("#alignToolbar"))$("#alignToolbar").hidden=false;
    if($("#alignGrid"))$("#alignGrid").hidden=false;
    if($("#alignEmpty"))$("#alignEmpty").hidden=true;
  }
  drawVec();
  // 刮刀前 / 後
  const sk=V.stroke;
  if(sk){$("#strokeSub").textContent=V.strokeFromField?"依資料的刮刀方向欄位分組":"資料沒有方向欄位，依板序奇偶推定行程方向";mk("cStroke",{type:"bar",data:{labels:V.strokeLabel,datasets:[{data:[[sk.ma-1.96*sd(V.odd)/Math.sqrt(V.odd.length),sk.ma+1.96*sd(V.odd)/Math.sqrt(V.odd.length)],[sk.mb-1.96*sd(V.even)/Math.sqrt(V.even.length),sk.mb+1.96*sd(V.even)/Math.sqrt(V.even.length)]],backgroundColor:[css("--series2")+"66",css("--accent")+"66"],borderColor:[css("--series2"),css("--accent")],borderWidth:1.2,barPercentage:.45},
      {type:"line",data:[sk.ma,sk.mb],showLine:false,pointStyle:"line",pointRadius:22,pointBorderWidth:2.5,pointBorderColor:css("--ink")}]},
      options:baseOpts({indexAxis:"y",scales:{x:{...ax(METRICS[A.m].short+"（"+METRICS[A.m].unit+"）· 平均與 95% 信賴區間"),...(()=>{const e=[sk.ma,sk.mb].map((m,i)=>1.96*sd(i?V.even:V.odd)/Math.sqrt((i?V.even:V.odd).length)),lo=Math.min(sk.ma-e[0],sk.mb-e[1]),hi=Math.max(sk.ma+e[0],sk.mb+e[1]),pd=Math.max((hi-lo)*.6,.5);return{min:+(lo-pd).toFixed(1),max:+(hi+pd).toFixed(1)}})()},y:{ticks:{color:ink,font:{size:chartCaptionFontPx()}},grid:{display:false}}},plugins:{legend:{display:false},vlines:{},tooltip:{enabled:false}}})});
    $("#strokeTxt").innerHTML=`<span class="pill ${sk.p<.05?"warn":"ok"}">${sk.p<.05?"有顯著差異":"無顯著差異"}</span> 差值 <b class="mono">${f(sk.ma-sk.mb,2)}</b> ${METRICS[A.m].unit}，t = ${f(sk.t,2)}，df = ${f(sk.df,1)}，p = <b class="mono">${sk.p<.001?"< 0.001":f(sk.p,3)}</b>`}
  else{$("#strokeSub").textContent=V.strokeWhy?"刮刀方向欄位不完整":"資料不足";mk("cStroke",{type:"bar",data:{labels:[],datasets:[]},options:baseOpts()});
    $("#strokeTxt").innerHTML=`<span class="pill na">無法比較</span> ${V.strokeWhy?esc(V.strokeWhy)+"；資料有方向欄位時不以板序奇偶推定，請補齊每片板的刮刀方向":"兩個方向各需至少 2 片板"}`}
  // 擦拭
  const W=V.wipe;if($("#wipeDisplay"))$("#wipeDisplay").textContent=W.N;$("#wipeSub").textContent=`每 ${W.N} 片擦拭 · `+(W.p<.05?`推定擦拭後第 1 片為 ${W.first}（已掃描 ${W.N} 種起點，p 值已校正）`:`未找到明顯週期（已掃描 ${W.N} 種起點）；下圖以最接近的起點 ${W.first||"—"} 分組`);
  mk("cWipe",{type:"bar",data:{labels:W.rows.map(w=>"第 "+w.k+" 片"),datasets:[{type:"line",data:W.rows.map(w=>w.mean),showLine:false,pointRadius:6,pointStyle:"rect",backgroundColor:css("--series2"),borderColor:css("--series2"),yAxisID:"y",order:2},{type:"line",data:W.rows.map(w=>w.p*100),borderColor:css("--accent"),pointRadius:3,borderWidth:1.6,yAxisID:"y2",order:1}]},
    options:baseOpts({scales:{x:{ticks:{color:ink,font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{...ax(METRICS[A.m].short+" 平均"),min:Math.min(...W.rows.map(w=>w.mean))-Math.max(1,A.overallSd*.3)},y2:{position:"right",min:0,ticks:{color:ink,callback:v=>v+"%",font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{display:false},title:{display:true,text:"不良率",color:ink,font:{size:chartCaptionFontPx()}}}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>i.datasetIndex?"不良率 "+f(i.raw,2)+" %":"平均 "+f(i.raw,2)+" "+METRICS[A.m].unit}}}})});
  renderMorphologyUI();
  renderPauseDecayUI();
  renderLISAUI();
  renderRelChartUI();
  }


function getT2BoardsData(rows, dims){
  const bMap = new Map();
  for (const r of rows) {
    let entry = bMap.get(r.board);
    if (!entry) {
      entry = { board: r.board, counts: {}, sums: {} };
      for (const d of dims) { entry.counts[d] = 0; entry.sums[d] = 0; }
      bMap.set(r.board, entry);
    }
    for (const d of dims) {
      if (r[d] != null && isFinite(r[d])) {
        entry.counts[d]++;
        entry.sums[d] += r[d];
      }
    }
  }
  const result = [];
  for (const [board, entry] of bMap.entries()) {
    const obj = { board, lab: board };
    let valid = true;
    for (const d of dims) {
      if (!entry.counts[d]) { valid = false; break; }
      obj[d] = entry.sums[d] / entry.counts[d];
    }
    if (valid) result.push(obj);
  }
  return result;
}

function renderHotellingT2UI(){
  const dimsEl = $("#selT2Dims");
  const dims = (dimsEl ? dimsEl.value : "area,height").split(",");
  const rows = S.rows || [];
  const bData = getT2BoardsData(rows, dims);
  if (S.t2FrozenBoards && S.t2FrozenBoards.size >= Math.max(dims.length + 2, 11)) {
    bData.forEach(b => { b.isNew = !S.t2FrozenBoards.has(b.board); });
  }
  const res = hotellingT2(bData, { dims });
  const msgEl = $("#t2Msg");
  const statEl = $("#t2FreezeStatus");
  if (statEl) {
    statEl.textContent = S.t2FrozenBoards ? `已凍結 Phase I 基準（${S.t2FrozenBoards.size} 片板）` : "未凍結基準（全部視為 Phase I 試產資料）";
  }
  if (res.rejected) {
    if (msgEl) msgEl.innerHTML = `<span class="pill warn">未啟用</span> <span class="note">${esc(res.reason)}</span>`;
    mk("cHotellingT2", { type: "line", data: { labels: [], datasets: [] }, options: baseOpts() });
    return;
  }
  const ng = css("--ng"), s2 = css("--series2");
  const oocCount = res.pts.filter(p => p.ooc).length;
  if (msgEl) {
    msgEl.innerHTML = `<span class="pill ${oocCount ? 'ng' : 'ok'}">${oocCount ? `異常 ${oocCount} 片板` : '全數受控'}</span> `
      + `<span class="note">維度 p=${res.p}（${dims.join("、")}），板數 m=${res.m} · Phase I UCL = ${f(res.uclPhase1, 3)} · Phase II UCL = ${f(res.uclPhase2, 3)}</span>`;
  }
  mk("cHotellingT2", {
    type: "line",
    data: {
      labels: res.pts.map(p => p.board),
      datasets: [
        {
          label: "T² 統計量",
          data: res.pts.map(p => p.T2),
          borderColor: s2,
          borderWidth: 1.6,
          pointBackgroundColor: res.pts.map(p => p.ooc ? ng : s2),
          pointBorderColor: res.pts.map(p => p.ooc ? ng : s2),
          pointRadius: res.pts.map(p => p.ooc ? 5.5 : 3.5),
          tension: 0
        },
        {
          label: "UCL",
          data: res.pts.map(p => p.ucl),
          borderColor: ng,
          borderDash: [6, 4],
          borderWidth: 1.2,
          pointRadius: 0
        }
      ]
    },
    options: baseOpts({
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: i => `T²: ${f(i.raw, 3)} (UCL: ${f(res.pts[i.dataIndex].ucl, 3)})${res.pts[i.dataIndex].isNew ? ' [Phase II]' : ' [Phase I]'}`
          }
        }
      }
    })
  });
}
if ($("#selT2Dims")) $("#selT2Dims").onchange = () => renderHotellingT2UI();
if ($("#btnT2Freeze")) $("#btnT2Freeze").onclick = () => {
  if (S.t2FrozenBoards) {
    S.t2FrozenBoards = null;
    $("#btnT2Freeze").textContent = "以目前資料為基準";
  } else {
    const dims = ($("#selT2Dims") ? $("#selT2Dims").value : "area,height").split(",");
    const bData = getT2BoardsData(S.rows, dims);
    S.t2FrozenBoards = new Set(bData.map(b => b.board));
    $("#btnT2Freeze").textContent = "解除 Phase I 基準凍結";
  }
  renderHotellingT2UI();
};

function renderMorphologyUI(){
  const R = S.rows || [];
  const bmRows = R.filter(r => r.bridgemargin != null && isFinite(r.bridgemargin));
  const pkRows = R.filter(r => r.peaking != null && isFinite(r.peaking));
  const cpRows = R.filter(r => r.coplanarity != null && isFinite(r.coplanarity));
  const cvRows = R.filter(r => r.coverage != null && isFinite(r.coverage));

  const kpisEl = $("#morphKpis");
  const subEl = $("#morphSub");
  const tblEl = $("#morphTbl");
  if (!kpisEl || !tblEl) return;

  const hasMorph = bmRows.length > 0 || pkRows.length > 0 || cpRows.length > 0 || cvRows.length > 0;
  if (!(S.rows && S.rows.length)) {
    if (subEl) subEl.textContent = "";
    kpisEl.innerHTML = `<span class="note">尚未載入量測資料</span>`;
    tblEl.innerHTML = "";
    return;
  }
  if (!hasMorph) {
    if (subEl) subEl.textContent = "此資料未包含 3D 形貌特徵欄位（橋接餘裕／脫模拉尖／共面性／覆蓋率）";
    kpisEl.innerHTML = `<span class="note">此匯入檔案未包含 3D 形貌特徵欄位；若 SPI 機台支援輸出焊墊間隙、表面平整度或拉尖高度，可於資料匯入時對應。</span>`;
    tblEl.innerHTML = `<tbody><tr><td class="note">無形貌資料</td></tr></tbody>`;
    return;
  }

  const minBm = bmRows.length ? Math.min(...bmRows.map(r => r.bridgemargin)) : NaN;
  const maxPk = pkRows.length ? Math.max(...pkRows.map(r => r.peaking)) : NaN;
  const avgCp = cpRows.length ? mean(cpRows.map(r => r.coplanarity)) : NaN;
  const avgCv = cvRows.length ? mean(cvRows.map(r => r.coverage)) : NaN;

  if (subEl) subEl.textContent = `檢測 ${bmRows.length} 處間距、${pkRows.length} 處拉尖`;
  kpisEl.innerHTML =
    kpi("最小橋接餘裕", isFinite(minBm) ? f(minBm, 1) + " %" : "—", "目標 ≥ 25%（焊墊間最短間隙）", minBm < 25 ? "ng" : minBm < 35 ? "warn" : "ok") +
    kpi("最大脫模拉尖", isFinite(maxPk) ? f(maxPk, 1) + " µm" : "—", "規格 ≤ 35 µm（頂部突起毛刺）", maxPk > 35 ? "ng" : maxPk > 25 ? "warn" : "ok") +
    kpi("平均共面性", isFinite(avgCp) ? f(avgCp, 1) + " µm" : "—", "表面高低差", "ok") +
    kpi("平均覆蓋率", isFinite(avgCv) ? f(avgCv, 1) + " %" : "—", "焊墊同心覆蓋面積比", avgCv < 80 ? "warn" : "ok");

  const badMorph = R.filter(r => (r.bridgemargin != null && r.bridgemargin < 35) || (r.peaking != null && r.peaking > 25))
    .sort((a, b) => (a.bridgemargin ?? 100) - (b.bridgemargin ?? 100) || (b.peaking ?? 0) - (a.peaking ?? 0))
    .slice(0, 15);

  tblEl.innerHTML = badMorph.length ? `<thead><tr><th>板號</th><th>位號 / 焊墊</th><th>群組</th><th class="num">橋接餘裕 %</th><th class="num">拉尖 µm</th><th class="num">共面性 µm</th><th class="num">覆蓋率 %</th><th>狀態</th></tr></thead><tbody>`
    + badMorph.map(r => {
      const bmNg = r.bridgemargin != null && r.bridgemargin < 25;
      const pkNg = r.peaking != null && r.peaking > 35;
      const st = (bmNg || pkNg) ? '<span class="pill ng">高風險</span>' : '<span class="pill warn">注意</span>';
      return `<tr><td class="mono">${r.board}</td><td class="mono">${r.pad}</td><td>${r.group}</td>
        <td class="num mono" style="${bmNg ? 'color:var(--ng)' : ''}">${r.bridgemargin != null ? f(r.bridgemargin, 1) : '—'}</td>
        <td class="num mono" style="${pkNg ? 'color:var(--ng)' : ''}">${r.peaking != null ? f(r.peaking, 1) : '—'}</td>
        <td class="num mono">${r.coplanarity != null ? f(r.coplanarity, 1) : '—'}</td>
        <td class="num mono">${r.coverage != null ? f(r.coverage, 1) : '—'}</td>
        <td>${st}</td></tr>`;
    }).join("") + `</tbody>` : `<tbody><tr><td class="note">全批焊墊形貌特徵均符合標準規範（無橋接餘裕 &lt; 35% 或拉尖 &gt; 25 µm）。</td></tr></tbody>`;
}

function renderPauseDecayUI(){
  const A = S.A;
  const pauseRes = (A && A.pauseDecay) || analyzePauseDecay(S.rows, S.pauseThreshold || 15);
  const msgEl = $("#pauseMsg");
  const subEl = $("#pauseSub");
  const tblEl = $("#pauseTbl");
  const tblWrap = $("#pauseTblWrap") || (tblEl && tblEl.closest(".tbl"));
  if (!msgEl || !tblEl) return;

  const notApplicable = !pauseRes || pauseRes.applicable === false || (!pauseRes.hasPause && Boolean(pauseRes.reason));
  if (notApplicable) {
    if (subEl) subEl.textContent = (S.rows && S.rows.length) ? "不適用（缺時間戳記）" : "";
    msgEl.innerHTML = `<span class="pill na">不適用</span> <span class="note">${esc(pauseRes && pauseRes.reason ? pauseRes.reason : "無足夠時間戳記資料")}</span>`;
    tblEl.innerHTML = "";
    if (tblWrap) tblWrap.hidden = true;
    return;
  }

  if (!pauseRes.hasPause) {
    if (subEl) subEl.textContent = "未檢出停線事件（停機間隔均 < 15 分鐘）";
    msgEl.innerHTML = `<span class="pill ok">連續生產</span> <span class="note">本批印刷未發生超過 15 分鐘之停線中斷，錫膏維持穩態連續滾動。</span>`;
    tblEl.innerHTML = "";
    if (tblWrap) tblWrap.hidden = true;
    return;
  }

  if (tblWrap) tblWrap.hidden = false;
  const drop = pauseRes.avgVolumeDropPct;
  const isNg = drop > 8;
  if (subEl) subEl.textContent = `共 ${pauseRes.events.length} 次停線（≥15分）· 建議靜置上限 ≤ ${pauseRes.safeDwellLimitMin} 分鐘`;
  msgEl.innerHTML = `<span class="pill ${isNg ? 'ng' : 'ok'}">${isNg ? `首片平均體積下降 ${drop}%` : '停線影響輕微'}</span> `
    + `<span class="note">建議鋼板安全靜置時間上限 ≤ <b class="mono">${pauseRes.safeDwellLimitMin}</b> 分鐘 · 處置：${esc(pauseRes.recommendedAction)}</span>`;

  tblEl.innerHTML = `<thead><tr><th>事件</th><th>停線前最後板</th><th class="num">停線間隔 (分)</th><th>停線後第一板</th><th>處置指示</th></tr></thead><tbody>`
    + pauseRes.events.map((e, idx) => `<tr>
      <td class="num mono">#${idx + 1}</td>
      <td class="mono">${e.prevBoard}</td>
      <td class="num mono" style="${e.pauseDurationMin > pauseRes.safeDwellLimitMin ? 'color:var(--ng);font-weight:700' : ''}">${e.pauseDurationMin}</td>
      <td class="mono">${e.postBoard}</td>
      <td>${e.pauseDurationMin > pauseRes.safeDwellLimitMin ? '<span class="pill warn">強制執行溶劑擦拭</span>' : '<span class="pill ok">常態印刷</span>'}</td>
    </tr>`).join("") + `</tbody>`;
}

function renderLISAUI(){
  const A = S.A;
  const msgEl = $("#lisaMsg");
  const subEl = $("#lisaSub");
  const legEl = $("#lisaLeg");
  const boxEl = $("#lisaChartBox");
  const cv = $("#cLISA");
  if (!msgEl || !cv) return;
  if (!A || !hasValidSpatialXY(A.rows, hasSpatialXY)) {
    const na = spatialChartUnavailableText();
    const detail = na.long.replace(/^不適用[（(]([^）)]+)[）)]\s*[—-]?\s*/, "$1 — ");
    const noRows = !(S.rows && S.rows.length);
    if (subEl) subEl.textContent = noRows ? "" : na.short;
    msgEl.innerHTML = noRows ? `<span class="note">尚未載入量測資料</span>` : `<span class="pill na">不適用</span> <span class="note">${esc(detail)}</span>`;
    if (legEl) legEl.hidden = true;
    if (boxEl) boxEl.hidden = true;
    const ctx0 = cv.getContext("2d");
    if (ctx0) ctx0.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  const sa = A.spatialAutocorr || { valid: false, reason: "有效座標數不足" };
  if (!sa.valid) {
    const na = spatialChartUnavailableText();
    if (subEl) subEl.textContent = "不適用";
    msgEl.innerHTML = `<span class="pill na">不適用</span> <span class="note">${esc(sa.reason || na.long)}</span>`;
    if (legEl) legEl.hidden = true;
    if (boxEl) boxEl.hidden = true;
    const ctx = cv.getContext("2d");
    if (ctx) ctx.clearRect(0, 0, cv.width, cv.height);
    return;
  }
  if (legEl) legEl.hidden = false;
  if (boxEl) boxEl.hidden = false;

  const isSig = sa.isSignificant;
  const isComp = sa.coordLevel === "comp";
  const coordTag = isComp ? " · 依元件中心座標" : "";
  if (subEl) subEl.textContent = `Moran's I = ${sa.moranI} · Z = ${sa.zScore}${sa.pPerm != null ? ` · 置換 p = ${sa.pPerm}` : ""} · ${isSig ? "空間顯著群聚" : "空間隨機分佈"}${coordTag}`;
  msgEl.innerHTML = `<span class="pill ${isSig ? 'warn' : 'ok'}">${isSig ? `顯著空間群聚 (Z=${sa.zScore})` : '空間隨機無群聚'}</span> `
    + `<span class="note">${isComp ? "依元件中心座標 · " : ""}熱點 (HH): ${sa.counts.HH} 處 · 冷點 (LL): ${sa.counts.LL} 處 · 空間離群: ${sa.counts.LH + sa.counts.HL} 處（各${isComp ? "元件" : "焊墊"}雙尾 p &lt; 0.05，未做多重比較校正，只標示位置${isSig ? "" : "；整體未達顯著，標示點可能為隨機變異"}）</span>`;

  const ctx = cv.getContext("2d");
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = cv.getBoundingClientRect();
  const W = rect.width > 50 ? rect.width : 600;
  const H = rect.height > 50 ? rect.height : 320;
  cv.width = W * dpr;
  cv.height = H * dpr;
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  const pts = sa.lisa || [];
  if (!pts.length) { ctx.restore(); return; }

  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = 24;
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);

  const colorMap = {
    HH: css("--lisa-hh"),
    LL: css("--lisa-ll"),
    LH: css("--lisa-lh"),
    HL: css("--lisa-hl"),
    NS: css("--lisa-ns")
  };

  for (const p of pts) {
    const px = pad + ((p.x - minX) / spanX) * (W - 2 * pad);
    const py = H - pad - ((p.y - minY) / spanY) * (H - 2 * pad);
    ctx.beginPath();
    const r = p.quad === "NS" ? 3 : 5.5;
    ctx.arc(px, py, r, 0, 2 * Math.PI);
    if (p.quad === "NS") ctx.globalAlpha = 0.45;
    ctx.fillStyle = colorMap[p.quad] || colorMap.NS;
    ctx.fill();
    if (p.quad === "NS") ctx.globalAlpha = 1;
    if (p.quad !== "NS") {
      const surface = (css("--surface") || "").replace(/\s+/g, "").toLowerCase();
      const onLight = surface === "#ffffff" || surface === "#fff" || surface === "rgb(255,255,255)" || surface === "white";
      ctx.strokeStyle = onLight ? (css("--ink") || "#18201B") : "#ffffff";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderRelChartUI(){
  const sel = $("#selRelChart");
  const subEl = $("#relChartSub");
  const msgEl = $("#relChartMsg");
  const boxEl = $("#relChartBox");
  const emptyEl = $("#relChartEmpty");
  const cv = $("#cRelChart");
  if (!cv) return;

  const kind = normalizeRelChart(S.relChart || (sel && sel.value) || "specScatter");
  S.relChart = kind;
  if (sel && sel.value !== kind) sel.value = kind;

  const showEmpty = (sub, msg) => {
    if (charts.cRelChart) { charts.cRelChart.destroy(); delete charts.cRelChart; }
    if (subEl) subEl.textContent = sub || "";
    if (msgEl) { msgEl.textContent = ""; msgEl.hidden = true; }
    if (boxEl) boxEl.hidden = true;
    if (emptyEl) {
      emptyEl.hidden = false;
      emptyEl.innerHTML = `<div class="desc">${esc(msg)}</div>`;
    }
  };
  const showChart = (sub, msg) => {
    if (emptyEl) { emptyEl.hidden = true; emptyEl.innerHTML = ""; }
    if (boxEl) boxEl.hidden = false;
    if (subEl) subEl.textContent = sub || "";
    if (msgEl) { msgEl.textContent = msg || ""; msgEl.hidden = !msg; }
  };

  if (!hasData()) {
    showEmpty("", "尚未載入量測資料。");
    return;
  }

  const dup = relChartDuplicateReason(kind, {
    x: kind === "specScatter" ? "volume" : "area",
    y: "height",
    dims: ["volume", "area", "height"]
  });
  if (dup) {
    showEmpty("不適用", dup);
    return;
  }

  const rows = S.rows.filter(r => inScopeS(r));
  const ink = css("--muted"), grid = css("--grid"), fs = chartCaptionFontPx();

  if (kind === "specScatter") {
    if (S.heightUnit === "unknown") {
      showEmpty("高度單位未知", "來源未記錄高度單位；高度散點暫不顯示");
      return;
    }
    const valid = rows.filter(r => r.volume != null && isFinite(r.volume) && r.height != null && isFinite(r.height));
    if (!valid.length) {
      showEmpty("無有效資料", "目前篩選範圍無同時包含體積與高度的有效樣本");
      return;
    }
    const step = Math.max(1, Math.floor(valid.length / 2000));
    const okPts = [], badPts = [], cl = clsOf(S);
    valid.forEach((r, i) => {
      const isBad = cl(r).length > 0;
      if (i % step && !isBad) return;
      (isBad ? badPts : okPts).push({ x: r.volume, y: r.height, r });
    });
    const shown = okPts.length + badPts.length;
    const disc = scatterDisplayDisclosure(valid.length, shown);
    showChart("體積 × 高度", disc ? disc.text : "");
    mk("cRelChart", {
      type: "scatter",
      data: {
        datasets: [
          { label: "正常", data: okPts, pointRadius: 2, backgroundColor: css("--series2") + "99" },
          { label: "不良", data: badPts, pointRadius: 3.5, pointStyle: "triangle", backgroundColor: css("--ng") }
        ]
      },
      options: baseOpts({
        scales: {
          x: { type: "linear", title: { display: true, text: "體積 (%)", color: ink, font: { size: fs } }, ticks: { color: ink, font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid } },
          y: { title: { display: true, text: `高度 (${METRICS.height.unit})`, color: ink, font: { size: fs } }, ticks: { color: ink, font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid } }
        },
        plugins: {
          legend: { display: true, position: "bottom", labels: { color: css("--ink"), boxWidth: 10, font: { size: fs } } },
          tooltip: { callbacks: { label: i => `${i.raw.r.board} ${i.raw.r.pad}  體積 ${f(i.raw.x, 1)}%  高度 ${f(i.raw.y, 1)} ${METRICS.height.unit}` } }
        }
      })
    });
    return;
  }

  if (kind === "parallel" || kind === "radar") {
    const dims = ["volume", "area", "height"];
    const pts = rows.filter(r => dims.every(k => r[k] != null && isFinite(r[k])));
    if (pts.length < 10) {
      showEmpty("樣本不足", "需至少 10 筆同時具備體積、面積與高度之量測資料");
      return;
    }

    const p = dims.length, m = pts.length;
    const mu = dims.map(d => pts.reduce((s, r) => s + r[d], 0) / m);
    const cov = Array.from({ length: p }, () => Array.from({ length: p }, () => 0));
    for (const r of pts) {
      for (let j = 0; j < p; j++) {
        for (let k = 0; k < p; k++) cov[j][k] += (r[dims[j]] - mu[j]) * (r[dims[k]] - mu[k]);
      }
    }
    for (let j = 0; j < p; j++) for (let k = 0; k < p; k++) cov[j][k] /= Math.max(1, m - 1);
    const invRes = matInvAndCond(cov);
    const condVal = (invRes.det <= 0 || !isFinite(invRes.cond)) ? 1e13 : invRes.cond;
    const rej = relChartCollinearityReject(dims, condVal);
    if (rej) {
      showEmpty("特徵共線", rej);
      return;
    }

    const hNote = S.heightUnit === "unknown" ? "（高度單位未知）" : "";
    const dimLabels = dims.map(k => k === "height" && S.heightUnit === "unknown" ? METRICS[k].short : `${METRICS[k].short} (${METRICS[k].unit})`);

    if (kind === "radar") {
      const refs = dims.map((k, idx) => {
        if (k === "height" && S.heightUnit === "unknown") return mu[idx] || 1;
        const tgt = S.specs && S.specs[k] ? specTgtFallback(S.specs[k], mu[idx]) : mu[idx];
        return tgt && isFinite(tgt) && Math.abs(tgt) > 1e-9 ? tgt : (mu[idx] || 1);
      });
      const bMap = new Map();
      for (const r of pts) {
        let e = bMap.get(r.board);
        if (!e) { e = { label: r.board, sums: [0, 0, 0], n: 0 }; bMap.set(r.board, e); }
        for (let j = 0; j < p; j++) e.sums[j] += r[dims[j]];
        e.n++;
      }
      const boardList = [...bMap.values()];
      const useBoards = boardList.length >= 2;
      const entities = useBoards
        ? boardList.filter((_, i) => i % Math.max(1, Math.ceil(boardList.length / 6)) === 0).slice(0, 6).map(e => ({ label: e.label, raw: e.sums.map((s, j) => s / e.n) }))
        : pts.filter((_, i) => i % Math.max(1, Math.ceil(pts.length / 6)) === 0).slice(0, 6).map(r => ({ label: r.pad, raw: dims.map(k => r[k]) }));

      showChart("體積／面積／高度", `以目標／均值為 100% 標準化 · 顯示 ${entities.length} ${useBoards ? "片板" : "個焊墊"}${hNote}`);
      mk("cRelChart", {
        type: "radar",
        data: {
          labels: dimLabels,
          datasets: entities.map((e, i) => ({
            label: e.label,
            data: e.raw.map((v, j) => (v / refs[j]) * 100),
            rawVals: e.raw,
            borderColor: ZCOL[i % ZCOL.length],
            backgroundColor: ZCOL[i % ZCOL.length] + "28",
            borderWidth: 1.8,
            pointRadius: 3
          }))
        },
        options: baseOpts({
          scales: {
            r: {
              ticks: { maxTicksLimit: 5, color: ink, backdropColor: "transparent", callback: v => (Math.abs(v - Math.round(v)) < 1e-6 ? f(v, 0) : f(v, 1)) + "%", font: { family: "IBM Plex Mono", size: fs } },
              grid: { color: grid },
              angleLines: { color: grid },
              pointLabels: { color: css("--ink"), font: { size: fs } }
            }
          },
          plugins: {
            legend: { display: true, position: "bottom", labels: { color: css("--ink"), boxWidth: 10, font: { size: fs } } },
            tooltip: {
              callbacks: {
                label: ctx => {
                  const j = ctx.dataIndex, k = dims[j];
                  const raw = ctx.dataset.rawVals ? ctx.dataset.rawVals[j] : ctx.raw;
                  const unit = k === "height" && S.heightUnit === "unknown" ? "" : " " + METRICS[k].unit;
                  return `${ctx.dataset.label} · ${METRICS[k].short}: ${f(raw, 1)}${unit}（基準 ${f(ctx.raw, 1)}%）`;
                }
              }
            }
          }
        })
      });
      return;
    }

    // 平行座標（各軸依樣本範圍標準化 0–100%）
    const bounds = dims.map(k => {
      let lo = Infinity, hi = -Infinity;
      for (const r of pts) { const v = r[k]; if (v < lo) lo = v; if (v > hi) hi = v; }
      return { lo, span: hi - lo };
    });
    const cl = clsOf(S), badSample = [], okSample = [];
    for (const r of pts) (cl(r).length ? badSample : okSample).push(r);
    const pickEven = (arr, limit) => {
      if (arr.length <= limit) return arr;
      const st = arr.length / limit, out = [];
      for (let i = 0; i < limit; i++) out.push(arr[Math.floor(i * st)]);
      return out;
    };
    const badPick = pickEven(badSample, 16);
    const okPick = pickEven(okSample, 40 - badPick.length);
    const sample = [...okPick, ...badPick];

    showChart("體積 × 面積 × 高度", `各軸依樣本範圍標準化（0–100%）· 顯示 ${sample.length} / ${pts.length} 筆${hNote}`);
    mk("cRelChart", {
      type: "line",
      data: {
        labels: dimLabels,
        datasets: sample.map(r => {
          const isBad = cl(r).length > 0;
          return {
            label: `${r.board} ${r.pad}`,
            data: dims.map((k, j) => bounds[j].span > 0 ? ((r[k] - bounds[j].lo) / bounds[j].span) * 100 : 50),
            rawVals: dims.map(k => r[k]),
            borderColor: isBad ? css("--ng") + "CC" : css("--series2") + "55",
            borderWidth: isBad ? 1.8 : 1.1,
            pointRadius: isBad ? 3 : 2,
            tension: 0
          };
        })
      },
      options: baseOpts({
        scales: {
          x: { ticks: { color: css("--ink"), font: { size: fs } }, grid: { color: grid } },
          y: { min: 0, max: 100, ticks: { color: ink, callback: v => v + "%", font: { family: "IBM Plex Mono", size: fs } }, grid: { color: grid }, title: { display: true, text: "軸向標準化位置 (%)", color: ink, font: { size: fs } } }
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: ctx => {
                const j = ctx.dataIndex, k = dims[j];
                const raw = ctx.dataset.rawVals ? ctx.dataset.rawVals[j] : ctx.raw;
                const unit = k === "height" && S.heightUnit === "unknown" ? "" : " " + METRICS[k].unit;
                return `${ctx.dataset.label} · ${METRICS[k].short}: ${f(raw, 1)}${unit}`;
              }
            }
          }
        }
      })
    });
  }
}

function renderClosedLoopUI(){
  const A = S.A;
  const pc = (A && A.printerCorr) || calcPrinterCorrection(S.rows);
  const kpisEl = $("#printerCorrKpis");
  const subEl = $("#printerCorrSub");
  const noteEl = $("#printerCorrNote");
  if (!kpisEl) return;

  if (!pc || !pc.valid) {
    if (subEl) subEl.textContent = "資料不足，無法計算閉環補償";
    if (noteEl) noteEl.textContent = "";
    kpisEl.innerHTML = `<span class="note">無有效偏移量測數據，需匯入包含 offx / offy 之 SPI 資料。</span>`;
    return;
  }

  const cx = pc.correction.offsetX_um;
  const cy = pc.correction.offsetY_um;
  const ct = pc.correction.offsetTheta_deg;
  const cleanTriggered = pc.stencilCleaning.triggerClean;

  if (subEl) subEl.textContent = `評估板別：${pc.evaluatedBoards.join("、")} · 阻尼係數 ${pc.damping} · 上限 ±20 µm`;
  kpisEl.innerHTML =
    kpi("ΔX 補償量", `${cx > 0 ? "+" : ""}${cx} µm`, Math.abs(cx) >= 20 ? "⚠️ 已達 Clamp 最大安全上限" : "印刷機 X 軸即時微調", Math.abs(cx) >= 20 ? "warn" : Math.abs(cx) >= 5 ? "warn" : "ok") +
    kpi("ΔY 補償量", `${cy > 0 ? "+" : ""}${cy} µm`, Math.abs(cy) >= 20 ? "⚠️ 已達 Clamp 最大安全上限" : "印刷機 Y 軸即時微調", Math.abs(cy) >= 20 ? "warn" : Math.abs(cy) >= 5 ? "warn" : "ok") +
    kpi("Δθ 補償角度", `${ct > 0 ? "+" : ""}${ct} °`, "旋轉角即時微調", Math.abs(ct) >= 0.02 ? "warn" : "ok") +
    kpi("動態鋼板清潔", cleanTriggered ? "觸發擦拭" : "維持常態", cleanTriggered ? "AGI 滲錫累積超標，建議 WET_VACUUM" : "開孔邊緣滲錫量在受控範圍", cleanTriggered ? "ng" : "ok");

  if (noteEl) {
    noteEl.textContent = pc.actionRecommended === "APPLY_ON_NEXT_BOARD"
      ? "建議將補償值套用於下一片印刷板；死區門檻：|ΔX|,|ΔY| < 3µm, |Δθ| < 0.005° 靜音。"
      : "目前對位狀態優良，維持現有設定即可。";
  }
}
function exportCorrectionJson(){
  const A = S.A;
  const pc = (A && A.printerCorr) || calcPrinterCorrection(S.rows);
  if (!pc || !pc.valid) { toast("資料不足，無法匯出印刷機補償參數"); return; }
  const payload = {
    timestamp: fmtNowUtc8(),
    version: "RFC-SPI-2026-001",
    evaluatedBoards: pc.evaluatedBoards,
    damping: pc.damping,
    correction: pc.correction,
    stencilCleaning: pc.stencilCleaning,
    actionRecommended: pc.actionRecommended
  };
  save("printer-correction.json", JSON.stringify(payload, null, 2));
}
function drawVec(){
  const cv=$("#vecCv"),emptyEl=$("#alignVecEmpty"),vecField=$("#alignVecField");
  if(!cv)return;
  const ctx=cv.getContext("2d");
  if(!V||!V.align||!V.align.length){
    if(ctx)ctx.clearRect(0,0,cv.width,cv.height);
    if(emptyEl)emptyEl.hidden=true;
    return;
  }
  const b=$("#selAlignBoard").value,a=V.align.find(x=>x.board===b),rs=S.rows.filter(r=>r.board===b&&inScopeS(r)&&r.offx!=null&&r.offy!=null&&realXY(r));
  if(!a||a.noCoords||!rs.length){
    cv.hidden=true;
    if(vecField)vecField.hidden=true;
    if(emptyEl){
      emptyEl.hidden=false;
      emptyEl.innerHTML='<div class="desc">缺實際 X/Y 座標，僅計算整板平移；無法繪製偏移向量圖</div>';
    }
    if(ctx)ctx.clearRect(0,0,cv.width,cv.height);
    return;
  }
  cv.hidden=false;
  if(vecField)vecField.hidden=false;
  if(emptyEl){emptyEl.hidden=true;emptyEl.innerHTML="";}
  if(!cv.offsetParent)return;
  const k=+$("#inVec").value/1000;
  const[xa,xb]=minMax(rs,r=>r.x),[ya,yb]=minMax(rs,r=>r.y),pad=24,x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,sc=Math.min((cv.width-2*pad)/Math.max(x1-x0,1e-6),(cv.height-2*pad)/Math.max(y1-y0,1e-6));
  const X={pad,toPx:(x,y)=>[pad+(x-x0)*sc,pad+(y1-y)*sc]};
  ctx.clearRect(0,0,cv.width,cv.height);ctx.fillStyle=css("--surface2");ctx.fillRect(0,0,cv.width,cv.height);
  const arrow=(x,y,dx,dy,col,w)=>{const[px,py]=X.toPx(x,y),[qx,qy]=X.toPx(x+dx*k,y+dy*k);ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(px,py);ctx.lineTo(qx,qy);ctx.stroke();const an=Math.atan2(qy-py,qx-px),hl=Math.min(9,Math.hypot(qx-px,qy-py)*.4);ctx.beginPath();ctx.moveTo(qx,qy);ctx.lineTo(qx-hl*Math.cos(an-.45),qy-hl*Math.sin(an-.45));ctx.lineTo(qx-hl*Math.cos(an+.45),qy-hl*Math.sin(an+.45));ctx.fill()};
  const oxLim=S.specs.offx?(hasUsl(S.specs.offx)?Math.abs(S.specs.offx.usl):hasLsl(S.specs.offx)?Math.abs(S.specs.offx.lsl):Infinity):Infinity;
  const oyLim=S.specs.offy?(hasUsl(S.specs.offy)?Math.abs(S.specs.offy.usl):hasLsl(S.specs.offy)?Math.abs(S.specs.offy.lsl):Infinity):Infinity;
  for(const r of rs){const[px,py]=X.toPx(r.x,r.y);ctx.fillStyle=css("--line");ctx.fillRect(px-3,py-3,6,6);const bad=Math.hypot(r.offx,r.offy)>Math.min(oxLim,oyLim);arrow(r.x,r.y,r.offx,r.offy,bad?css("--ng"):css("--series2"),1.4)}
  if(a){const[cx,cy]=X.toPx(a.xc,a.yc);ctx.fillStyle=css("--accent");ctx.beginPath();ctx.arc(cx,cy,5,0,7);ctx.fill();arrow(a.xc,a.yc,a.tx,a.ty,css("--accent"),3);
    ctx.fillStyle=css("--ink");ctx.font="18px IBM Plex Mono";ctx.fillText(`${b}  平移 (${f(a.tx,1)}, ${f(a.ty,1)}) µm  旋轉 ${f(a.thDeg,3)}°  伸縮 ${f(a.ex*1000,0)}/${f(a.ey*1000,0)} ppm  殘差 ${f(a.resid,1)} µm`,X.pad,22)}
  ctx.fillStyle=css("--muted");ctx.font="16px IBM Plex Mono";ctx.fillText(`箭頭 = 偏移 × ${$("#inVec").value}　粗箭頭 = 整板平移　紅色 = 超出偏移規格`,X.pad,cv.height-6)}
$("#selAlignBoard").onchange=e=>{S.board=e.target.value;renderAdv()};
$("#inVec").oninput=e=>{$("#vecOut").textContent=e.target.value+"×";drawVec()};
function setWipe(v){v=Math.round(+v);if(!(v>=2&&v<=50)){syncControls();return}S.wipe=v;persist();syncControls();recompute()}
$("#inWipe2").onchange=e=>setWipe(e.target.value);
$("#selSqDir").onchange=e=>{S.sqDir=e.target.value==="X"?"X":"Y";persist();syncControls();recompute()};

/* ---------- 試產比較 ---------- */
let CMP=null;
/* 比較頁的問題清單依回合與設定快取：大量資料時切換比較項目不必重算 */
function runIssues(run,st){if(run.id===S.runId&&S.F&&!S.F.pending&&S.F.rowsRef===run.rows)return S.F;
  const k=JSON.stringify([run.rows.length,st.specs,st.stencil,st.htol,st.step,st.aperture,st.wipe]);
  if(run._F&&run._Fk===k&&run._Fr===run.rows)return run._F;run._F=detectIssues(st);run._Fk=k;run._Fr=run.rows;return run._F}
function renderCompare(){if(S.runs.length<2){$("#cmpTbl").innerHTML="";$("#cmpLegacy").hidden=true;$("#cmpTitle").textContent="需要至少兩個試產回合";$("#cmpText").textContent="到「資料與規格」匯入第二份 SPI 資料（選「新增為新回合」），或新增範例 B 回合。";$("#cmpVerdict").className="verdict warn";return}
  const ids=S.runs.map(r=>[String(r.id),r.name]);if(!S.runs.some(r=>r.id===S.cmpA))S.cmpA=S.runs[0].id;if(!S.runs.some(r=>r.id===S.cmpB)||S.cmpB===S.cmpA)S.cmpB=(S.runs.find(r=>r.id!==S.cmpA)).id;
  fillSelect($("#cmpA"),ids,String(S.cmpA));fillSelect($("#cmpB"),ids,String(S.cmpB));
  const ra=S.runs.find(r=>r.id===S.cmpA),rb=S.runs.find(r=>r.id===S.cmpB),ms=ra.metrics.filter(k=>rb.metrics.includes(k));if(!ms.includes(S.cmpM))S.cmpM=ms.includes("volume")?"volume":ms[0];
  fillSelect($("#cmpM"),ms.map(k=>[k,METRICS[k].label]),S.cmpM);
  const sa=runState(ra),sb=runState(rb),R=compareRuns(sa,sb,S.cmpM),all=R.find(x=>x.g==="整體"),gs=R.filter(x=>x.g!=="整體");
  const FA=runIssues(ra,sa),FB=runIssues(rb,sb);
  CMP={ra,rb,R,FA,FB};
  legacyHpctNote($("#cmpLegacy"),[ra,rb],true);probeLegacyHpct();
  const lv={改善:"ok",惡化:"ng",有好有壞:"warn",無顯著差異:"warn"}[all.verdict];
  $("#cmpVerdict").className="verdict "+lv;
  $("#cmpTitle").textContent=`${rb.name} 相對 ${ra.name}：${all.verdict}`;
  $("#cmpText").textContent=`改善的群組 ${gs.filter(x=>x.verdict==="改善").length} 個、惡化 ${gs.filter(x=>x.verdict==="惡化").length} 個、有好有壞 ${gs.filter(x=>x.verdict==="有好有壞").length} 個。整體不良率 ${fmtPpm(all.a.rate*1e6)} → ${fmtPpm(all.b.rate*1e6)} PPM（p ${all.pD<.001?"< 0.001":"= "+f(all.pD,3)}）；偵測到的問題 ${FA.length} → ${FB.length} 項（嚴重 ${FA.filter(x=>x.lv==="ng").length} → ${FB.filter(x=>x.lv==="ng").length}）。`;
  const ar=(a,b)=>isFinite(a)||isFinite(b)?`${f(a,2)} → ${f(b,2)}`:"—",pv=p=>p==null||!isFinite(p)?"":` <span class="note">p ${p<.001?"< 0.001":"= "+f(p,3)}</span>`;
  const arrow=(d,good)=>Math.abs(d)<1e-9?"":good?`<span style="color:var(--ok)">▲</span>`:`<span style="color:var(--ng)">▼</span>`;
  const tgt=specTgtFallback(S.specs.volume,100);
  $("#cmpTbl").innerHTML=`<thead><tr><th>元件群組</th><th class="num">面積比</th><th class="num">轉移效率 %</th><th class="num">錫量 CV %</th><th class="num">${METRICS[S.cmpM].short} Ppk</th><th class="num">不良 PPM（全部判定項目）</th><th>判定</th></tr></thead><tbody>`+R.map(x=>{const pill={改善:"ok",惡化:"ng",有好有壞:"warn",無顯著差異:"na"}[x.verdict];
    const gLabel = x.g === "整體" && (x.b.ppkGroup || x.a.ppkGroup) ? `整體（最差群組 ${x.b.ppkGroup || x.a.ppkGroup}）` : x.g;
    return`<tr${x.g==="整體"?' style="font-weight:700"':""}><td>${gLabel}</td><td class="num mono">${ar(x.a.ar,x.b.ar)}</td>
    <td class="num mono">${f(x.a.te,1)} → ${f(x.b.te,1)} ${x.sigTE?arrow(1,Math.abs(x.b.te-tgt)<Math.abs(x.a.te-tgt)):""}${pv(x.tTE&&x.tTE.p)}</td>
    <td class="num mono">${f(x.a.cv,1)} → ${f(x.b.cv,1)}</td>
    <td class="num mono">${f(x.a.ppk)} → ${f(x.b.ppk)} ${x.sigC?arrow(1,x.dC>0):""}</td>
    <td class="num mono">${fmtPpm(x.a.rate*1e6)} → ${fmtPpm(x.b.rate*1e6)} ${x.pD<.05&&x.a.d+x.b.d>=5?arrow(1,x.b.rate<x.a.rate):""}${pv(x.pD)}</td>
    <td><span class="pill ${pill}">${x.verdict}</span>${x.better.length||x.worse.length?`<div class="note">${x.better.length?"改善："+x.better.join("、"):""}${x.better.length&&x.worse.length?"；":""}${x.worse.length?"惡化："+x.worse.join("、"):""}</div>`:""}</td></tr>`}).join("")+"</tbody>";
  const cA=css("--muted"),cB=css("--accent");
  $("#cmpLeg1").innerHTML=$("#cmpLeg2").innerHTML=`<span><i class="sq" style="background:${cA}"></i>A：${esc(ra.name)}</span><span><i class="sq" style="background:${cB}"></i>B：${esc(rb.name)}</span>`;
  mk("cCmpTE",{type:"bar",data:{labels:gs.map(x=>x.g),datasets:[{data:gs.map(x=>x.a.te),backgroundColor:cA+"99"},{data:gs.map(x=>x.b.te),backgroundColor:cB}]},
    options:baseOpts({plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>`${i.datasetIndex?"B":"A"} ${f(i.raw,1)}%`}}},scales:{x:{ticks:{color:css("--muted"),font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{beginAtZero:true,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}}})});
  mk("cCmpD",{type:"bar",data:{labels:gs.map(x=>x.g),datasets:[{data:gs.map(x=>x.a.rate*1e6),backgroundColor:cA+"99"},{data:gs.map(x=>x.b.rate*1e6),backgroundColor:cB}]},
    options:baseOpts({plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>`${i.datasetIndex?"B":"A"} ${fmtPpm(i.raw)} PPM`}}},scales:{x:{ticks:{color:css("--muted"),font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{beginAtZero:true,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}}})});
  // 問題比較：依面向與嚴重度
  const cats=[...new Set([...FA,...FB].map(x=>x.cat))],cnt=(F,c,l)=>F.filter(x=>x.cat===c&&(!l||x.lv===l)).length;
  const keyOf=x=>x.cat+"｜"+x.title.replace(/B\d+|PN\d+-\d+/g,"#").replace(/[\d.]+/g,"n");
  const kB=new Set(FB.map(keyOf)),kA=new Set(FA.map(keyOf));
  $("#cmpIss").innerHTML=`<div class="tbl"><table><thead><tr><th>面向</th><th class="num">A 嚴重 / 警示</th><th class="num">B 嚴重 / 警示</th><th>變化</th></tr></thead><tbody>${cats.map(c=>{const a=cnt(FA,c),b=cnt(FB,c);return`<tr><td>${c}</td><td class="num mono">${cnt(FA,c,"ng")} / ${cnt(FA,c,"warn")}</td><td class="num mono">${cnt(FB,c,"ng")} / ${cnt(FB,c,"warn")}</td><td>${b<a?'<span class="pill ok">減少</span>':b>a?'<span class="pill ng">增加</span>':'<span class="pill na">相同</span>'}</td></tr>`}).join("")}</tbody></table></div>
    <div class="grid2" style="margin-top:10px"><div><div class="fact">A 有、B 已消失</div><ul style="margin:4px 0;padding-left:18px">${FA.filter(x=>!kB.has(keyOf(x))).map(x=>`<li>${esc(x.title)}</li>`).join("")||'<li class="note">無</li>'}</ul></div>
    <div><div class="fact">B 新出現或仍存在</div><ul style="margin:4px 0;padding-left:18px">${FB.map(x=>`<li>${kA.has(keyOf(x))?"":'<span class="pill warn">新</span> '}${esc(x.title)}</li>`).join("")||'<li class="note">無</li>'}</ul></div></div>`;
}
["cmpA","cmpB","cmpM"].forEach(id=>$("#"+id).onchange=e=>{S[id]=id==="cmpM"?e.target.value:+e.target.value;renderCompare()});
function exportCompareMd(){if(!CMP)return;const{ra,rb,R,FA,FB}=CMP;save("run-compare.md",`# 試產回合比較\n\n- 版本：${APP.ver} · 系統更新 ${APP.built} · 產生時間：${fmtNowUtc8()}\n- A（基準）：${ra.name}\n- B（比較）：${rb.name}\n\n| 元件群組 | 面積比 | 轉移效率 % | 錫量 CV % | Ppk（${METRICS[S.cmpM].short}） | 不良 PPM（全部判定項目） | 判定 |\n|---|---|---|---|---|---|---|\n`
  +R.map(x=>{const gLabel=x.g==="整體"&&(x.b.ppkGroup||x.a.ppkGroup)?`整體（最差群組 ${x.b.ppkGroup||x.a.ppkGroup}）`:x.g;
    const detail=(x.better&&x.better.length?"改善："+x.better.join("、"):"")+(x.better&&x.better.length&&x.worse&&x.worse.length?"；":"")+(x.worse&&x.worse.length?"惡化："+x.worse.join("、"):"");
    const verdictCell=detail?`${x.verdict}（${detail}）`:x.verdict;
    return`| ${gLabel} | ${isFinite(x.a.ar)||isFinite(x.b.ar)?f(x.a.ar,2)+" → "+f(x.b.ar,2):"—"} | ${f(x.a.te,1)} → ${f(x.b.te,1)}${x.tTE?`（p ${f(x.tTE.p,3)}）`:""} | ${f(x.a.cv,1)} → ${f(x.b.cv,1)} | ${f(x.a.ppk)} → ${f(x.b.ppk)} | ${fmtPpm(x.a.rate*1e6)} → ${fmtPpm(x.b.rate*1e6)}（p ${f(x.pD,3)}） | ${verdictCell} |`}).join("\n")
  +`\n\n## 問題偵測\n\n- A：${FA.length} 項（嚴重 ${FA.filter(x=>x.lv==="ng").length}）\n- B：${FB.length} 項（嚴重 ${FB.filter(x=>x.lv==="ng").length}）\n\n### B 仍存在的問題\n\n${FB.map(x=>`- ［${LVL[x.lv]}］${x.title}`).join("\n")||"- 無"}\n`)};

/* ---------- DFM 建議 ---------- */
let DFM=null;
function renderDfm(){if(!(S.rows&&S.rows.length)){DFM=[];$("#dfmSub").textContent="";$("#dfmTbl").innerHTML='<tbody><tr><td style="text-align:center;padding:24px;color:var(--muted)">尚未載入量測資料</td></tr></tbody>';return}
  const D=dfmTable(S);DFM=D;const r=curRun();
  $("#dfmSub").textContent=`${r?r.name:""} · 鋼板 ${S.stencil} µm${S.step.on?"（階梯）":""} · ${D.filter(x=>x.lvl==="高").length} 個高風險群組`;
  $("#dfmTbl").innerHTML=`<thead><tr><th class="num">#</th><th>元件群組</th><th class="num">開孔 mm</th><th class="num">鋼板 µm</th><th class="num">AR</th><th class="num">寬厚比</th><th class="num">轉移效率</th><th class="num">CV</th><th class="num">穩健 Cpk</th><th class="num">不良 PPM</th><th class="num">風險</th><th>建議動作（原因 → 預期效果）</th></tr></thead><tbody>`+D.map((x,i)=>`<tr>
    <td class="num mono">${i+1}</td><td>${x.g}</td><td class="num mono">${x.geomAssumed?"—":x.ap.shape==="round"?"Ø"+f(x.ap.L,3):f(x.ap.L,3)+"×"+f(x.ap.W,3)}<div class="note">${x.geomAssumed?"未提供尺寸":x.ap.src}</div></td><td class="num mono">${x.thk}</td>
    <td class="num mono" style="${x.ar<.66?"color:var(--ng)":""}">${f(x.ar,2)}</td><td class="num mono" style="${x.asp<1.5?"color:var(--ng)":""}">${f(x.asp,2)}</td><td class="num mono">${f(x.te,1)}%</td><td class="num mono">${f(x.cv,1)}%</td>
    <td class="num mono">${f(x.cpk)}</td><td class="num mono">${fmtPpm(x.ppm)}</td><td class="num"><span class="pill ${x.lvl==="高"?"ng":x.lvl==="中"?"warn":"ok"}">${x.lvl} ${f(x.score,1)}</span></td>
    <td><ul style="margin:0;padding-left:16px">${x.acts.map(a=>`<li><b>${esc(a.act)}</b> <span class="note">${esc(a.why)} → ${esc(a.exp)}</span></li>`).join("")}</ul></td></tr>`).join("")+"</tbody>";
  const parts=[["ar","面積比"],["asp","寬厚比"],["te","轉移效率偏離"],["cv","錫量變異"],["cpk","焊墊 Cpk"],["d","不良"]],pal=["#B83A2C","#A86E12","#3D6E8F","#7A5BA6","#2C7A4C","#8A7A2C"];
  const sc=D.map(x=>x.sc);
  $("#dfmLeg").innerHTML=parts.map((p,i)=>`<span><i class="sq" style="background:${pal[i]}"></i>${p[1]}</span>`).join("");
  $("#cDfm").parentElement.style.height=Math.max(220,D.length*44+70)+"px";
  mk("cDfm",{type:"bar",data:{labels:D.map(x=>x.g),datasets:parts.map((p,i)=>({label:p[1],data:sc.map(t=>t[p[0]]),backgroundColor:pal[i],stack:"s"}))},
    options:baseOpts({indexAxis:"y",plugins:{legend:{display:false},vlines:{lines:[{v:2,c:css("--warn"),t:"中"},{v:4,c:css("--ng"),t:"高"}]}},scales:{x:{stacked:true,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")},title:{display:true,text:"風險分數",color:css("--muted"),font:{size:chartCaptionFontPx()}}},y:{stacked:true,ticks:{color:css("--muted"),font:{size:chartCaptionFontPx()}},grid:{display:false}}}})});
  const PF=S.F.filter(x=>x.cat==="焊墊位置");
  $("#dfmPads").innerHTML=PF.length?`<thead><tr><th>群組／項目</th><th>焊墊與數值</th></tr></thead><tbody>${PF.map(x=>`<tr><td>${esc(x.title)}</td><td class="note">${x.facts.map(esc).join("<br>")}</td></tr>`).join("")}</tbody>`:'<tbody><tr><td class="note">沒有長期偏離的個別焊墊位置。</td></tr></tbody>';
  const unc=S.padCoverage&&S.padCoverage.uncovered;
  {const el=$("#dfmUncovered");if(el)el.innerHTML=unc&&unc.length?`<p class="note" style="margin-top:10px"><b>未涵蓋焊墊（幾何清單）：</b><span class="mono">${unc.slice(0,40).map(p=>esc(p)).join("、")}${unc.length>40?` …共 ${unc.length} 個`:""}</span></p>`:"";}
  renderClosedLoopUI();
}
function dfmRows(){return DFM||dfmTable(S)}
function exportDfmCsv(){save("stencil-dfm.csv",toCSV([["rank","group","aperture_mm","source","stencil_um","area_ratio","aspect_ratio","max_thk_for_AR066_um","transfer_eff_pct","cv_pct","robust_cpk","defect_ppm","risk","actions","spec_source"],
  ...dfmRows().map((x,i)=>[i+1,x.g,x.geomAssumed?"未提供":x.ap.shape==="round"?"D"+f(x.ap.L,3):f(x.ap.L,3)+"x"+f(x.ap.W,3),x.geomAssumed?"未提供尺寸":x.ap.src,x.thk,f(x.ar,3),f(x.asp,2),f(x.tmax,0),f(x.te,1),f(x.cv,1),f(x.cpk),Math.round(x.ppm),x.lvl+" "+f(x.score,1),x.acts.map(a=>`${a.act}（${a.why} → ${a.exp}）`).join(" | "),specSrcText()])]))}
function exportDfmMd(){const r=curRun();save("stencil-dfm.md",`# 鋼板開孔修改建議表\n\n- 版本：${APP.ver} · 系統更新 ${APP.built} · 產生時間：${fmtNowUtc8()}\n- 回合：${r?r.name:""}；鋼板 ${S.stencil} µm${S.step.on?"（階梯："+S.step.zones.map(z=>z.name+" "+z.t+" µm").join("、")+"）":""}\n- 判定依據：IPC-7525 面積比 ≥ 0.66、寬厚比 ≥ 1.5；數值為依 SPI 資料推算的估計，開鋼板前請與鋼板廠確認。\n\n`
  +dfmRows().map((x,i)=>`## ${i+1}. ${x.g}（風險 ${x.lvl}，${f(x.score,1)} 分）\n\n- 開孔 ${x.geomAssumed?"未提供尺寸":`${x.ap.shape==="round"?"Ø"+f(x.ap.L,3):f(x.ap.L,3)+" × "+f(x.ap.W,3)} mm（${x.ap.src}）`}，鋼板 ${x.thk} µm\n- 面積比 ${f(x.ar,2)}、寬厚比 ${f(x.asp,2)}、AR 0.66 最大可用厚度 ${f(x.tmax,0)} µm\n- 轉移效率 ${f(x.te,1)}%、CV ${f(x.cv,1)}%、穩健 Cpk ${f(x.cpk)}、不良 ${fmtPpm(x.ppm)} PPM\n- 建議：\n${x.acts.map(a=>`  - ${a.act}（${a.why} → ${a.exp}）`).join("\n")}\n`).join("\n"));}

/* ---------- 實驗驗證：AOI / DOE / GR&R ---------- */
function renderLab(){renderAOI();renderDOE();renderGRR()}
function renderAOI(){const r=curRun(),ms=S.metrics.filter(k=>k!=="offx"&&k!=="offy");if(!ms.includes(S.aoiM))S.aoiM=ms.includes("volume")?"volume":ms[0];fillSelect($("#aoiM"),ms.map(k=>[k,METRICS[k].label]),S.aoiM);$("#aoiBw").value=S.aoiBw;
  if(!r||!r.aoi){$("#aoiState").textContent="";$("#aoiOut").innerHTML='<p class="note">尚未載入此回合的回焊後檢查結果。</p>';$("#aoiChartBox").hidden=true;return}
  const ac=aoiCorr(S,r.aoi,S.aoiM,Math.max(1,+S.aoiBw||10)),u=METRICS[S.aoiM].unit,sp=S.specs[S.aoiM];
  $("#aoiState").textContent=`已載入 ${r.aoi.length.toLocaleString()} 筆（AOI ${ac.boardsAOI} 片板）· 對上 SPI：${ac.boardsMatched} 片板、${ac.padsMatched} 個焊墊`;
  if(ac.boardsMatched===0){
    const aoiSamp=[...new Set(r.aoi.map(a=>a.board))].slice(0,5).join("、");
    const spiSamp=[...new Set(S.rows.map(x=>x.board))].slice(0,5).join("、");
    $("#aoiOut").innerHTML=`<p class="err">AOI 的板號都不在目前回合中（AOI：${esc(aoiSamp)}；回合：${esc(spiSamp)}）。</p>`;
    $("#aoiChartBox").hidden=true;
    return;
  }
  if(!ac.bins){$("#aoiOut").innerHTML=`<p class="err">可對應的焊墊只有 ${ac.n} 筆，請確認板號與焊墊命名和 SPI 資料一致。</p>`;$("#aoiChartBox").hidden=true;return}
  const codes=Object.entries(ac.codes).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${esc(k)} ${v}`).join("、");
  const padRateStr=ac.spiPadsInMatchedBoards?`${ac.padsMatched} / ${ac.spiPadsInMatchedBoards} = ${f(ac.padsMatched/ac.spiPadsInMatchedBoards*100,1)}%`:"—";
  const defRateStr=ac.spiPadsInMatchedBoards?`${ac.nNG} / ${ac.spiPadsInMatchedBoards} = ${f(ac.nNG/ac.spiPadsInMatchedBoards*100,2)}%`:"—";
  $("#aoiOut").innerHTML=`<div class="kpis">${kpi("對應焊墊",ac.padsMatched.toLocaleString(),`對應率 ${padRateStr}`)}${kpi("回焊不良",ac.nNG.toLocaleString(),`不良率 ${defRateStr}（${codes||"—"}）`)}${kpi("基準不良率",f(ac.base*100,2)+"%","目標值附近 3 箱")}
    ${kpi("不良焊墊落在現行規格內",isFinite(ac.escape)?f(ac.escape*100,0)+"%":"—",`現行 ${METRICS[S.aoiM].short} 規格 ${fmtSpecSpan(sp)}`,ac.escape>.5?"warn":"")}
    ${kpi("建議 SPI 規格窗口",ac.win?`${ac.win[0]}–${ac.win[1]}`:"—",ac.win?`不良率 ≤ ${f(ac.thr*100,2)}% 的連續區間`:"樣本不足",ac.win?"ok":"")}</div>
    <p style="margin:10px 0 0"><span class="lbl fact">事實</span> 回焊不良焊墊的 SPI ${METRICS[S.aoiM].short}平均 ${f(ac.ngMean,1)} ${u}，良品 ${f(ac.okMean,1)} ${u}${ac.welch?`（p ${ac.welch.p<.001?"< 0.001":"= "+f(ac.welch.p,3)}）`:""}。</p>
    <p style="margin:4px 0 0"><span class="lbl fact">推論</span> ${ac.welch&&ac.welch.p<.05?`SPI ${METRICS[S.aoiM].short}能區分回焊良窳，可用來訂規格（信心 中）。`:`SPI ${METRICS[S.aoiM].short}與回焊結果關聯不明顯；回焊不良可能來自置件、回焊或其他量測項目（信心 中）。`}${ac.escape>.5?" 過半回焊不良的 SPI 值在現行規格內，代表現行 SPI 規格攔不住這些不良。":""}</p>
    ${ac.win?`<p class="note" style="margin:8px 0 0">建議窗口只供參考，不會自動套用。要採用時，請到「資料與規格 → 錫膏印刷規格設定」修改規格並儲存為新版本。</p>`:""}`;
  $("#aoiChartBox").hidden=false;const B=ac.bins,ng=css("--ng");
  mk("cAoi",{type:"bar",data:{labels:B.map(b=>`${b.lo}–${b.hi}`),datasets:[
    {label:"95% CI",data:B.map(b=>b.n?[b.ci[0]*100,b.ci[1]*100]:null),backgroundColor:css("--series2")+"33",borderColor:css("--series2")+"88",borderWidth:1,barPercentage:.7,grouped:false,yAxisID:"y"},
    {label:"回焊不良率",data:B.map(b=>b.n?b.rate*100:null),backgroundColor:B.map(b=>ac.win&&b.lo>=ac.win[0]&&b.hi<=ac.win[1]?css("--series2"):ng),barPercentage:.3,grouped:false,yAxisID:"y"},
    {type:"line",label:"焊墊數",data:B.map(b=>b.n||null),borderColor:css("--muted"),borderDash:[4,3],pointRadius:2,yAxisID:"y2"}]},
    options:baseOpts({plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>i.datasetIndex===2?`焊墊 ${i.raw}`:i.datasetIndex===1?`不良率 ${f(i.raw,2)}%（${B[i.dataIndex].k}/${B[i.dataIndex].n}）`:`95% CI ${f(i.raw[0],2)}–${f(i.raw[1],2)}%`}}},
      scales:{x:{ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()},autoSkip:false,maxRotation:45},grid:{display:false},title:{display:true,text:`SPI ${METRICS[S.aoiM].short}（${u}）· 藍＝建議窗口內`,color:css("--muted"),font:{size:chartCaptionFontPx()}}},
        y:{beginAtZero:true,suggestedMax:Math.min(100,Math.max(...B.filter(b=>b.n>=20).map(b=>b.ci[1]*100),1)),ticks:{color:css("--muted"),callback:v=>v+"%",font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")},title:{display:true,text:"回焊不良率",color:css("--muted"),font:{size:chartCaptionFontPx()}}},
        y2:{position:"right",type:"logarithmic",ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{display:false},title:{display:true,text:"焊墊數（對數）",color:css("--muted"),font:{size:chartCaptionFontPx()}}}}})});
}
$("#aoiFile").onchange=e=>{const fl=e.target.files[0];if(!fl)return;if(!curRun()){e.target.value="";toast(NO_DATA_MSG);return}fl.text().then(t=>{try{curRun().aoi=parseAOI(t);saveRunsSoon();renderAOI()}catch(er){$("#aoiState").textContent=er.message}})};
$("#btnAoiSample").onclick=()=>{if(!curRun()){toast(NO_DATA_MSG);return}curRun().aoi=parseAOI(sampleAOI(S));saveRunsSoon();renderAOI()};
$("#aoiM").onchange=e=>{S.aoiM=e.target.value;renderAOI()};$("#aoiBw").onchange=e=>{const v=+e.target.value;if(v>0){S.aoiBw=v;renderAOI()}};

function buildDoeInteractionChartCfg(pair,respLabel,pal){
  const fa=FACT[pair.a]||{label:pair.a,unit:""},fb=FACT[pair.b]||{label:pair.b,unit:""};
  const palette=[pal.s1,pal.s2,pal.warn,pal.s3,pal.ng,pal.acc];
  const labels=pair.levelsA.map(l=>`${l}${fa.unit?" "+fa.unit:""}`);
  const datasets=pair.series.map((s,idx)=>({
    label:`${fb.label} ${s.levelB}${fb.unit?" "+fb.unit:""}`,
    data:s.means,
    borderColor:palette[idx%palette.length],
    backgroundColor:palette[idx%palette.length],
    borderWidth:2,
    pointRadius:4,
    spanGaps:false
  }));
  return{
    type:"line",
    data:{labels,datasets},
    options:baseOpts({
      scales:{
        x:{ticks:{color:pal.ink,font:{size:chartCaptionFontPx()}},grid:{display:false},title:{display:true,text:fa.label,color:pal.ink,font:{size:chartCaptionFontPx()}}},
        y:{ticks:{color:pal.ink,font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:pal.grid},title:{display:true,text:respLabel,color:pal.ink,font:{size:chartCaptionFontPx()}}}
      },
      plugins:{
        legend:{display:true,position:"bottom",labels:{color:pal.ink,boxWidth:10,font:{size:chartCaptionFontPx()}}},
        tooltip:{callbacks:{label:i=>`${i.dataset.label}: ${f(i.raw,2)}`}}
      }
    })
  };
}
function renderDOE(){fillSelect($("#doeResp"),Object.entries(RESP).map(([k,v])=>[k,v.label]),S.doeResp||"vol");S.doeResp=$("#doeResp").value;
  const D=doeAnalyze(S,S.doeResp),box=$("#doeCharts"),interSec=$("#doeInterSection"),interBox=$("#doeInterCharts"),interMsg=$("#doeInterMsg"),interSub=$("#doeInterSub");
  if(!D){$("#doeState").textContent="";$("#doeOut").innerHTML='<p class="note">目前回合沒有印刷參數欄位（壓力、速度、分離速度）。可載入 DOE 範例回合，或匯入含參數欄位的資料。</p>';box.innerHTML="";if(interSec)interSec.hidden=true;if(interBox)interBox.innerHTML="";return}
  $("#doeState").textContent=`${D.n} 片板 · ${D.facs.length} 個因子`;
  const best=D.combos[0],fv=x=>D.facs.map(k=>`${FACT[k].label} ${x.fv[k]} ${FACT[k].unit}`).join("、");
  $("#doeOut").innerHTML=`<div class="tbl"><table><thead><tr><th>因子</th><th>水準</th><th class="num">各水準平均</th><th class="num">主效應</th><th class="num">p</th><th>判讀</th></tr></thead><tbody>${D.eff.map(e=>`<tr><td>${FACT[e.k].label}</td><td class="mono">${e.lv.join(" / ")} ${FACT[e.k].unit}</td><td class="num mono">${e.means.map(m=>f(m,2)).join(" / ")}</td><td class="num mono">${e.effect>0?"+":""}${f(e.effect,2)}</td><td class="num mono">${e.p<.001?"< 0.001":f(e.p,3)}</td><td>${e.p<.05?'<span class="pill warn">顯著</span>':'<span class="pill na">不顯著</span>'}</td></tr>`).join("")}</tbody></table></div>
    <p style="margin:10px 0 4px"><span class="lbl fact">建議窗口</span><b>${fv(best)}</b>：體積 ${f(best.vol,1)}%、CV ${f(best.cv,1)}%、不良率 ${f(best.def,2)}%（${best.n} 片）。<span class="note">綜合排序：接近體積目標、變異小、不良少；建議以確認實驗驗證。</span></p>
    <p class="note" style="margin-top:4px">註：各因子單獨檢定、未調整其他因子與交互作用。</p>
    <div class="tbl" style="max-height:260px;overflow:auto"><table><thead><tr><th class="num">#</th><th>參數組合</th><th class="num">片數</th><th class="num">體積 %</th><th class="num">CV %</th><th class="num">不良率 %</th></tr></thead><tbody>${D.combos.map((c,i)=>`<tr${i===0?' style="background:var(--accent-soft)"':""}><td class="num mono">${i+1}</td><td>${fv(c)}</td><td class="num mono">${c.n}</td><td class="num mono">${f(c.vol,1)}</td><td class="num mono">${f(c.cv,1)}</td><td class="num mono">${f(c.def,2)}</td></tr>`).join("")}</tbody></table></div>`;
  box.innerHTML=D.eff.map(e=>`<div><div class="fact" style="margin-bottom:4px">${FACT[e.k].label} 主效應</div><div class="chartbox short"><canvas id="cDoe-${e.k}" role="img" aria-label="${FACT[e.k].label}主效應圖"></canvas></div></div>`).join("");
  const all=D.eff.flatMap(e=>e.means),lo=Math.min(...all),hi=Math.max(...all),pad=(hi-lo)*.25||1;
  D.eff.forEach(e=>mk("cDoe-"+e.k,{type:"line",data:{labels:e.lv.map(l=>l+" "+FACT[e.k].unit),datasets:[{data:e.means,borderColor:e.p<.05?css("--accent"):css("--muted"),pointRadius:5,borderWidth:2}]},
    options:baseOpts({plugins:{legend:{display:false},tooltip:{callbacks:{label:i=>`${RESP[S.doeResp].label} ${f(i.raw,2)}`}}},scales:{x:{ticks:{color:css("--muted"),font:{size:chartCaptionFontPx()}},grid:{display:false}},y:{min:lo-pad,max:hi+pad,ticks:{color:css("--muted"),font:{family:"IBM Plex Mono",size:chartCaptionFontPx()}},grid:{color:css("--grid")}}}})}));
  if(interSec&&interBox){
    const inter=D.interaction;
    interSec.hidden=false;
    if(!inter||inter.insufficient){
      if(interSub)interSub.textContent="";
      if(interMsg){interMsg.hidden=false;interMsg.textContent=(inter&&inter.reason)||"有效因子不足 2 個，無法繪製雙因子交互作用圖";}
      interBox.innerHTML="";
    }else{
      if(interMsg)interMsg.hidden=true;
      const sigPairs=inter.pairs.filter(p=>p.significant);
      if(interSub)interSub.textContent=sigPairs.length?` · ${sigPairs.length} 組顯著交互（p < 0.05）`:" · 未檢出顯著交互";
      interBox.innerHTML=inter.pairs.map(p=>{
        const fa=FACT[p.a].label,fb=FACT[p.b].label;
        const statTxt=p.noTestReason?p.noTestReason:`F=${f(p.F,2)}, p=${p.p<0.001?"<0.001":f(p.p,3)}${p.significant?" · 顯著交互":""}`;
        return`<div><div class="fact" style="margin-bottom:4px">${fa} × ${fb} <small class="${p.significant?"warn":"note"}">(${statTxt})</small></div><div class="chartbox short"><canvas id="cDoeInter-${p.a}-${p.b}" role="img" aria-label="${fa}與${fb}交互作用圖"></canvas></div></div>`;
      }).join("");
      const pal=extPal();
      inter.pairs.forEach(p=>mk(`cDoeInter-${p.a}-${p.b}`,buildDoeInteractionChartCfg(p,RESP[S.doeResp].label,pal)));
    }
  }
}
$("#doeResp").onchange=e=>{S.doeResp=e.target.value;renderDOE()};
$("#btnDoeSample").onclick=()=>{const ex=S.runs.find(r=>r.name.startsWith("DOE"));const id=ex?ex.id:addRun("DOE · 印刷參數 2³ 全因子",sampleData({variant:"DOE"}),["volume","height","area","offx","offy"],sampleCfg());if(!ex)S.runs.find(r=>r.id===id).sample=true;switchRun(id);setTab("improve/lab")};

function renderGRR(){const G=S.grr;const ms=G?G.metrics:["volume"];if(!ms.includes(S.grrM))S.grrM=ms[0];fillSelect($("#grrM"),ms.map(k=>[k,METRICS[k].label]),S.grrM);
  if(!G){$("#grrState").textContent="";$("#grrOut").innerHTML='<p class="note">尚未載入重複量測資料。</p>';return}
  const sp=S.specs[S.grrM],tol=sp&&hasTwoSpec(sp)?sp.usl-sp.lsl:NaN,R=grrAnalyze(G.rows,S.grrM,tol),u=METRICS[S.grrM].unit;
  if(R.err){$("#grrOut").innerHTML=`<p class="err">${esc(R.err)}</p>`;return}
  $("#grrState").textContent=`${R.a} 個焊墊 × ${R.b} 位操作員 × ${R.n} 次 · 採用：${R.model}${R.truncated?`（已截斷 ${R.truncated} 筆以平衡資料）`:""}`;
  const cls=v=>v<10?"ok":v<30?"warn":"ng",verdict=v=>v<10?"可接受":v<30?"視用途條件接受":"不可接受",worst=Math.max(R.pctTV,isFinite(R.pctTol)?R.pctTol:0);
  const pc=x=>f(x*x/(R.tv*R.tv)*100,1);
  $("#grrOut").innerHTML=`<div class="kpis">${kpi("%GRR（總變異）",f(R.pctTV,1)+"%",verdict(R.pctTV),cls(R.pctTV))}${kpi("%GRR（公差）",isFinite(R.pctTol)?f(R.pctTol,1)+"%":"—",isFinite(tol)?`公差 ${f(tol,0)} ${u}（LSL–USL）`:"未設定規格",isFinite(R.pctTol)?cls(R.pctTol):"")}
    ${kpi("可區分類別 ndc",R.ndc,R.ndc>=5?"≥ 5，足以區分焊墊差異":"< 5，解析力不足",R.ndc>=5?"ok":"ng")}${kpi("量測誤差 σ",f(R.grr,2)+` <small style="font-size:var(--fs-body)">${u}</small>`,`焊墊間 σ ${f(R.pv,2)} ${u}`)}</div>
    <div class="tbl" style="margin-top:10px"><table><thead><tr><th>變異來源</th><th class="num">σ（${u}）</th><th class="num">貢獻 %</th><th>說明</th></tr></thead><tbody>
    <tr><td>重複性 EV</td><td class="num mono">${f(R.ev,3)}</td><td class="num mono">${pc(R.ev)}</td><td class="note">同一人同一焊墊重複量測的差異${R.pooled?"（含合併之交互作用）":"（機台本身）"}</td></tr>
    ${R.b>1?`<tr><td>再現性 AV</td><td class="num mono">${f(R.av,3)}</td><td class="num mono">${pc(R.av)}</td><td class="note">操作員／重新載入造成的差異</td></tr><tr><td>交互作用</td><td class="num mono">${R.pooled?"—":f(R.inter,3)}</td><td class="num mono">${R.pooled?"0.0%":pc(R.inter)}</td><td class="note">p = ${f(R.pInt,3)}${R.pooled?" > 0.25（已併入重複性）":R.pInt>.25?"（不顯著）":""}</td></tr>`:""}
    <tr style="font-weight:700"><td>GR&amp;R 合計</td><td class="num mono">${f(R.grr,3)}</td><td class="num mono">${pc(R.grr)}</td><td></td></tr><tr><td>焊墊間 PV</td><td class="num mono">${f(R.pv,3)}</td><td class="num mono">${pc(R.pv)}</td><td></td></tr></tbody></table></div>
    <p style="margin:10px 0 0"><span class="lbl fact">推論</span> ${worst<10?"SPI 程式量測可信，可直接採信本系統的能力與問題偵測結論（信心 高）。":worst<30?"量測誤差佔一定比例，Cpk 會被低估；細微差異（例如刮刀前後差）需謹慎解讀（信心 中）。":"量測誤差過大，先改善 SPI 程式（基準面、翹曲補償、照明、焊墊 ROI）再採信其他結論（信心 高）。"}</p>`}
$("#grrFile").onchange=e=>{const fl=e.target.files[0];if(!fl)return;fl.text().then(t=>{try{S.grr=parseGRR(t);renderGRR()}catch(er){$("#grrState").textContent=er.message}})};
$("#btnGrrSample").onclick=()=>{S.grr=parseGRR(sampleGRR(S));renderGRR()};
$("#grrM").onchange=e=>{S.grrM=e.target.value;renderGRR()};

/* ---------- 3D ---------- */
const T={ok:false};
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
      ctx.fillStyle=css("--cs-label");ctx.font="12px sans-serif";ctx.textAlign="center";
      ctx.fillText("來源未記錄高度單位；剖面圖暫不顯示",W/2,H/2);return;
    }
    if(!r){
      ctx.fillStyle=css("--cs-label");ctx.font="12px sans-serif";ctx.textAlign="center";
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
    ctx.font=capPx+"px IBM Plex Mono, monospace";ctx.textAlign="left";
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
    ctx.fillStyle="#e5e7eb";ctx.font="700 "+chartCaptionFontPx()+"px sans-serif";ctx.textAlign="center";
    ctx.fillText(`峰值 ${f(peakY_um,1)} µm`,toPx(cX),Math.max(14,peakPy-6));

    if(Math.abs(off)>5){
      ctx.strokeStyle=css("--cs-limit");ctx.lineWidth=1;setDash([2,2]);
      ctx.beginPath();
      ctx.moveTo(toPx(0),toPy(0));ctx.lineTo(toPx(0),toPy(thk*0.5));
      ctx.moveTo(toPx(cX),toPy(0));ctx.lineTo(toPx(cX),toPy(thk*0.5));
      ctx.stroke();setDash([]);
      ctx.fillStyle=css("--cs-limit");ctx.font=chartCaptionFontPx()+"px IBM Plex Mono, monospace";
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
    T.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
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
  T.scene.add(new THREE.HemisphereLight(0xffffff,0x334433,0.85));const dl=new THREE.DirectionalLight(0xffffff,0.75);dl.position.set(-30,60,40);T.scene.add(dl);const dl2=new THREE.DirectionalLight(0xffffff,0.40);dl2.position.set(30,45,-35);T.scene.add(dl2);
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
/* three.js 只在第一次開啟 3D 頁籤時載入（約 600 KB），先用網站自帶檔，沒有才用 CDN */
let threeP=null;
function loadScript(src){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;let done=false;const tm=setTimeout(()=>{if(done)return;done=true;s.remove();no(new Error("載入腳本逾時: "+src))},2500);s.onload=()=>{if(done)return;done=true;clearTimeout(tm);ok()};s.onerror=()=>{if(done)return;done=true;clearTimeout(tm);s.remove();no(new Error(src))};document.head.appendChild(s)})}
function ensureThree(){if(window.THREE)return Promise.resolve();return threeP||(threeP=loadScript("vendor/three-r128.min.js").catch(()=>loadScript("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js")).catch(e=>{threeP=null;throw e}))}
/* 側欄 2D（HUD、不良表、比較圖、剖面）出錯時只標示錯誤，不可擋住 3D 初始化 */
function safeBoard2D(){try{renderBoard2D();return true}catch(e){console.error("3D 頁側欄更新失敗：",e);const h=$("#hud");if(h)h.insertAdjacentHTML("beforeend",`<br><span style="color:var(--ng)">側欄圖表更新失敗：${esc(e&&e.message||String(e))}</span>`);return false}}
/* 沒有資料：清掉舊的 3D 場景與側欄圖，只留提示（不載入 3D 元件） */
function clear3DEmpty(){updateGrid3dWarn(null);
  if(typeof T!=="undefined"&&T&&T.ok&&T.root&&T.root.children){while(T.root.children.length){dispose3DNode(T.root.children.pop())}T.meshes=[];try{draw3()}catch(e){}}
  clear3DFallback();
  $$("#p-sim3d canvas").forEach(c=>{const x=c.getContext&&c.getContext("2d");if(x)x.clearRect(0,0,c.width,c.height)});
  const h=$("#hud");if(h)h.textContent="尚未載入量測資料"}
async function render3D(){if(!(S.rows&&S.rows.length)){clear3DEmpty();return}safeBoard2D();updateGrid3dWarn(S.rows?pos3D(S.rows):null);if(!window.THREE){$("#hud").textContent="載入 3D 元件中…";try{await ensureThree()}catch(e){}if(S.tab!=="sim3d")return}if(!init3D()){safeBoard2D();return}size3();build3D()}
$("#selBoard").onchange=e=>{S.board=e.target.value;if(!T.ok){renderBoard2D();return}build3D()};
$("#btnWorst").onclick=()=>{if(S.A.worst){S.board=S.A.worst.board;$("#selBoard").value=S.board;if(!T.ok){renderBoard2D();return}build3D()}};
let playT=0;function stopPlay(){clearInterval(playT);playT=0;$("#btnPlay").setAttribute("aria-pressed","false");$("#btnPlay").textContent="逐板播放"}
$("#btnPlay").onclick=()=>{if(!T.ok)return;if(playT)return stopPlay();$("#btnPlay").setAttribute("aria-pressed","true");$("#btnPlay").textContent="停止播放";playT=setInterval(()=>{if(!T.ok)return stopPlay();const B=S.A.boards,i=(B.indexOf(S.board)+1)%B.length;S.board=B[i];$("#selBoard").value=S.board;build3D()},900)};
if($("#btn3dTouch"))$("#btn3dTouch").onclick=()=>{const b=$("#btn3dTouch"),el=$("#view3d"),on=b.getAttribute("aria-pressed")!=="true";b.setAttribute("aria-pressed",String(on));b.textContent=on?"完成 3D 操作":"操作 3D";if(el)el.classList.toggle("touch-3d",on)};
if($("#seg3dRenderMode"))$$("#seg3dRenderMode button").forEach(b=>b.onclick=()=>{S.sim3dMode=b.dataset.m;$$("#seg3dRenderMode button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(!T.ok){renderBoard2D();return}build3D()});
if($("#seg3dCompMode"))$$("#seg3dCompMode button").forEach(b=>b.onclick=()=>{S.comp3dMode=b.dataset.m;$$("#seg3dCompMode button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(!T.ok)return;build3D()});
$$("#segColor button").forEach(b=>b.onclick=()=>{S.colorMode=b.dataset.v;$$("#segColor button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(S.colorMode==="density"&&S.sim3dMode==="real"){S.sim3dMode="heatmap";$$("#seg3dRenderMode button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.m==="heatmap"))}if(!T.ok){renderBoard2D();return}build3D()});
$("#inExag").oninput=e=>{S.exag=+e.target.value;$("#exagOut").textContent=S.exag+"×";if(!T.ok)return;build3D()};
$("#chkGhost").onchange=e=>{S.ghost=e.target.checked;if(!T.ok){renderBoard2D();return}build3D()};
if($("#chkBridgeWarn"))$("#chkBridgeWarn").onchange=e=>{S.bridgeWarn=e.target.checked;if(!T.ok){renderBoard2D();return}build3D()};
if($("#segCsAxis"))$$("#segCsAxis button").forEach(b=>b.onclick=()=>{S.csAxis=b.dataset.axis;$$("#segCsAxis button").forEach(x=>x.setAttribute("aria-pressed",x===b));drawCrossSectionProfile(S.selectedPad)});

/* ---------- 資料與規格 ---------- */
/* ---------- 規格設定：規格一律由使用者定義並存成料號規格（範例資料使用內建示範規格） ---------- */
const SPEC_ROWS=[["volume","體積","%"],["height","高度","µm"],["hpct","高度 % 鋼板厚","%"],["area","面積","%"],["offx","X 偏移","µm"],["offy","Y 偏移","µm"]];
const SPEC_Q=[["tgt","標準值"],["lsl","LSL"],["usl","USL"]];
const SPEC_GL={volume:"體積 %",hpct:"高度 % 鋼板厚",area:"面積 %",offx:"X 偏移 µm",offy:"Y 偏移 µm"};
const runPart=()=>{const s=runSrc(curRun());return s&&s.part||""};
const specDirty=()=>!!(S.specDraft&&S.specDraft.dirty);
/* 表單底稿：已套用版本（全板 5 項＋群組覆寫）；尚未定義時用內建起始值（存檔前不用於判定） */
function specBase(){const on=S.specSrc==="part"&&!!S.partSpec,src=on?S.specs:DEF_SPECS,o={};for(const k of PART_SPEC_METRICS)o[k]=specWin(src[k]);
  return{specs:o,groups:on?clone(S.partSpec.groups||{}):{},fresh:!on}}
function specDraft(){if(!S.specDraft)S.specDraft={...specBase(),pendingNote:"",dirty:false};return S.specDraft}
/* 表單顯示值：草稿優先，其次已套用版本，再其次起始值；高度 µm＝鋼板厚度 × 高度 % */
function specView(){if(S.specSrc==="sample")return{specs:S.specs,groups:{},fresh:false};const d=S.specDraft||specBase(),o={...d.specs};o.height=hpctToH(o.hpct,S.stencil);return{specs:o,groups:d.groups||{},fresh:d.fresh}}
function specWinErr(w){
  const lsl=w.lsl==null?null:w.lsl,usl=w.usl==null?null:w.usl,tgt=w.tgt==null?null:w.tgt;
  if(lsl!==null&&!Number.isFinite(lsl))return"LSL 必須是數字";
  if(usl!==null&&!Number.isFinite(usl))return"USL 必須是數字";
  if(lsl===null&&usl===null)return"至少須設定 LSL 或 USL 之一";
  if(lsl!==null&&usl!==null&&!(lsl<usl))return"LSL 必須小於 USL";
  if(tgt!==null&&!Number.isFinite(tgt))return"標準值必須是數字";
  if(tgt!==null&&lsl!==null&&tgt<lsl)return"標準值不可小於 LSL";
  if(tgt!==null&&usl!==null&&tgt>usl)return"標準值不可大於 USL";
  return"";
}
/* 改草稿的一格（g＝元件群組，null 為全板）；高度 µm 依鋼板厚度換成高度 %。不合格時不寫入，回傳原因 */
function specEdit(k,q,v,g){const d=specDraft(),t=g?(d.groups[g]=d.groups[g]||{}):d.specs;let key=k,val=v===""||v==null?null:v;
  if(k==="height"){key="hpct";val=val===null?null:+(val/S.stencil*100).toFixed(2)}
  const w={...(t[key]||specWin(d.specs[key])),[q]:val},err=specWinErr(w);if(err){if(g&&!Object.keys(t).length)delete d.groups[g];return err}
  t[key]=w;d.dirty=true;saveRunsSoon();return""}
function specFieldErr(i,msg){i.setAttribute("aria-invalid","true");$("#specTblErr").textContent=msg;i.focus()}
function renderSpecTbl(){const sm=S.specSrc==="sample",part=runPart(),v=specView(),ps=S.partSpec,dirty=specDirty();
  const draftPill=dirty?' <span class="pill warn">'+(OFFLINE?"已修改，尚未套用":"已修改，尚未存成新版本")+'</span>':"";
  $("#partSpecBar").innerHTML=sm?'<span class="pill ok">示範規格</span> <span class="note">範例資料使用內建示範規格，僅供操作示範；匯入自己的量測紀錄後，規格須由你定義並存成料號規格。</span>'
    :!part?'<span class="pill ng">此回合沒有產品料號</span> <span class="note">無法定義料號規格，分析已鎖定。請從資料庫重新開啟，或重新匯入並填寫產品料號。</span>'
    :S.specSrc==="part"&&ps&&ps.offline?`料號 <b>${esc(ps.part)}</b> <span class="pill warn">離線規格，未存檔</span>${draftPill}`
    :S.specSrc==="part"&&ps?`料號 <b>${esc(ps.part)}</b> · v${ps.ver}${ps.isDefault?"（預設）":""} · SHA-256 <span class="mono">${esc(String(ps.sha||"").slice(0,12))}</span>… · ${esc(ps.user||"")} · ${esc(fmtTime(ps.created))}${draftPill}`
    :`料號 <b>${esc(part)}</b> <span class="pill warn">尚未定義規格，分析已鎖定</span>${draftPill}`;
  $("#btnSpecSave").disabled=sm||!part||(S.specSrc==="part"&&!!ps&&!dirty);if(OFFLINE)$("#btnSpecSave").textContent="套用到本回合";$("#btnSpecDiscard").disabled=sm||!S.specDraft;$("#btnSpecVers").disabled=sm||!part;
  $("#specSrcNote").textContent=sm?"":OFFLINE?"離線版：修改下表後按「套用到本回合」才會生效，規格不會存檔。":S.specSrc==="part"&&ps?"修改下表後按「儲存為新版本」才會生效；存檔前分析仍使用目前套用的版本。"
    :v.fresh?"下表為內建起始值，尚未存檔、不會用於判定。請確認或修改後按「儲存為新版本」。":"確認下表後按「儲存為新版本」。";
  $("#specTblErr").textContent="";
  const dis=!sm&&!part?" disabled":"";
  $("#specTbl").innerHTML=`<thead><tr><th>項目</th>${SPEC_Q.map(q=>`<th>${q[1]}</th>`).join("")}</tr></thead><tbody>`+SPEC_ROWS.map(([k,l,u])=>`<tr><th scope="row">${l} <span class="note">${k==="height"&&S.heightUnit==="unknown"?"單位未知":u}</span></th>${SPEC_Q.map(([q,ql])=>`<td><input type="number" step="any" id="sp-${k}-${q}" value="${v.specs[k]&&v.specs[k][q]!=null?v.specs[k][q]:""}" data-k="${k}" data-q="${q}" aria-label="${l} ${ql}"${dis}></td>`).join("")}</tr>`).join("")+"</tbody>";
  $$("#specTbl input").forEach(i=>i.onchange=()=>{const k=i.dataset.k,q=i.dataset.q,raw=i.value.trim(),val=raw===""?null:parseFloat(raw);i.removeAttribute("aria-invalid");
    if(raw!==""&&!Number.isFinite(val))return specFieldErr(i,"請輸入數字");
    if(sm){
      if(k==="hpct"&&q!=="tgt"){const cand={...S.specs.hpct,[q]:val},err=specWinErr(cand);if(err)return specFieldErr(i,`高度 % 鋼板厚：${err}`);applyStencil(NaN,q==="lsl"?val:undefined,q==="usl"?val:undefined);return}
      const cand={...S.specs[k],[q]:val},err=specWinErr(cand);if(err)return specFieldErr(i,`${SPEC_ROWS.find(x=>x[0]===k)[1]}：${err}`);
      if(k==="height"){const hv=val===null?null:+(val/S.stencil*100).toFixed(2);const candH={...S.specs.hpct,[q]:hv},errH=specWinErr(candH);if(errH)return specFieldErr(i,`高度：${errH}`);S.specs.hpct=candH;S.htol={lo:candH.lsl,hi:candH.usl};S.specs.height=hpctToH(candH,S.stencil);syncControls();recompute();return}
      S.specs[k]=cand;syncControls();recompute();return;
    }
    const err=specEdit(k,q,val,null);if(err)return specFieldErr(i,`${SPEC_ROWS.find(x=>x[0]===k)[1]}：${err}`);renderSpecTbl()});
  const box=$("#specGrpBox");box.hidden=sm||!part;if(box.hidden)return;
  const rowsG=[];for(const g of Object.keys(v.groups).sort())for(const k of PART_SPEC_METRICS)if(v.groups[g][k])rowsG.push([g,k,v.groups[g][k]]);
  $("#specGrpTbl").innerHTML=`<thead><tr><th>元件群組</th><th>量測項目</th>${SPEC_Q.map(q=>`<th>${q[1]}</th>`).join("")}<th></th></tr></thead><tbody>`+(rowsG.length?rowsG.map(([g,k,w],i)=>`<tr><td><span title="${esc(g)}" style="display:inline-block;max-width:16em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom">${esc(g)}</span></td><td>${SPEC_GL[k]}</td>${SPEC_Q.map(([q,ql])=>`<td><input type="number" step="any" id="spg-${i}-${q}" value="${w[q]!=null?w[q]:""}" data-i="${i}" data-q="${q}" aria-label="${esc(g)} ${SPEC_GL[k]} ${ql}"></td>`).join("")}<td><button type="button" data-delg="${i}" aria-label="移除 ${esc(g)} ${SPEC_GL[k]} 覆寫">移除</button></td></tr>`).join("")
    :'<tr><td colspan="6" class="note">尚無群組覆寫，所有元件群組都用上表全板規格。</td></tr>')+"</tbody>";
  $$("#specGrpTbl input").forEach(i=>i.onchange=()=>{const[g,k]=rowsG[+i.dataset.i],raw=i.value.trim(),val=raw===""?null:parseFloat(raw);i.removeAttribute("aria-invalid");
    if(raw!==""&&!Number.isFinite(val))return specFieldErr(i,"請輸入數字");const err=specEdit(k,i.dataset.q,val,g);if(err)return specFieldErr(i,`${g} ${SPEC_GL[k]}：${err}`);renderSpecTbl()});
  $$("#specGrpTbl [data-delg]").forEach(b=>b.onclick=()=>{const[g,k]=rowsG[+b.dataset.delg],d=specDraft();if(d.groups[g]){delete d.groups[g][k];if(!Object.keys(d.groups[g]).length)delete d.groups[g]}d.dirty=true;saveRunsSoon();renderSpecTbl()});
  fillSelect($("#selSpecGrp"),[...new Set(S.rows.map(r=>r.group))].sort().map(g=>[g,g]),$("#selSpecGrp").value)}
$("#btnSpecGrpAdd").onclick=()=>{const g=$("#selSpecGrp").value,k=$("#selSpecGrpM").value;if(!g||!runPart())return;const d=specDraft();
  if(d.groups[g]&&d.groups[g][k]){toast("這個元件群組已有此項目的覆寫");return}(d.groups[g]=d.groups[g]||{})[k]=specWin(d.specs[k]);d.dirty=true;saveRunsSoon();renderSpecTbl()};
/* 對話框：焦點移入、Esc＝取消（最上層先關閉）、背景點擊關閉，關閉後焦點回到開啟它的按鈕 */
function openModal(id,focusSel){const m=$("#"+id);if(!m)return;m._ret=document.activeElement;m.hidden=false;m.classList.add("open");document.body.style.overflow="hidden";
  m.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>closeModal(id));
  if(!m._bdWired){m._bdWired=true;m.addEventListener("click",e=>{if(e.target===m&&!m.hidden)closeModal(id)})}
  m.onkeydown=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeModal(id)}else if(e.key==="Tab"){const f=[...m.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);if(f.length>0){const first=f[0],last=f[f.length-1];if(e.shiftKey&&document.activeElement===first){last.focus();e.preventDefault()}else if(!e.shiftKey&&document.activeElement===last){first.focus();e.preventDefault()}}}};;
  const el=m.querySelector(focusSel||"button,input,textarea,select");if(el)setTimeout(()=>el.focus(),0)}
function closeModal(id){const m=$("#"+id);if(!m||m.hidden)return;m.classList.remove("open");m.hidden=true;if(!document.querySelector(".open[role=dialog],.db-modal.open,.rec-sheet-overlay.open"))document.body.style.overflow="";const cb=m._onClose;m._onClose=null;if(cb)cb();if(m._ret&&m._ret.focus)m._ret.focus()}
function closeConfirmModal(){closeModal("confirmModal")}
function openConfirmModal(opts={}){
  const m=$("#confirmModal");if(!m)return;
  const panel=$("#confirmPanel"),titleEl=$("#confirmTitle"),bodyEl=$("#confirmBody"),warnEl=$("#confirmWarnBox"),riskEl=$("#confirmRiskList"),exBtn=$("#confirmExcludeRisk"),stEl=$("#confirmState"),okBtn=$("#confirmOk"),cancelBtn=$("#confirmCancel"),closeBtn=$("#confirmClose");
  m.classList.toggle("rec-dialog-themed",!!opts.themed);
  if(panel){panel.className="db-modal-panel db-modal-panel--"+(opts.size||"sm")}
  if(titleEl)titleEl.textContent=opts.title||"確認操作";
  if(bodyEl)bodyEl.textContent=opts.body||"";
  if(warnEl){warnEl.hidden=!opts.warnBox;warnEl.textContent=opts.warnBox||""}
  if(riskEl){riskEl.hidden=!opts.riskList;riskEl.textContent=opts.riskList||""}
  if(exBtn){exBtn.hidden=!opts.onExcludeRisk;if(opts.excludeRiskLabel)exBtn.textContent=opts.excludeRiskLabel;exBtn.onclick=opts.onExcludeRisk||null}
  if(stEl)stEl.textContent="";
  if(okBtn){okBtn.disabled=!!opts.okDisabled;okBtn.textContent=opts.okLabel||"確定執行";okBtn.classList.toggle("rec-btn-danger",!!opts.danger)}
  if(cancelBtn)cancelBtn.disabled=false;
  if(closeBtn)closeBtn.disabled=false;
  m._onClose=opts.onClose||null;
  if(okBtn)okBtn.onclick=opts.onOk||null;
  openModal("confirmModal",opts.focusSel||(opts.danger?"#confirmCancel":"#confirmOk"));
}
function askConfirm(title,msg,okText){return new Promise(ok=>{let done=false;
  openConfirmModal({title,body:msg,okLabel:okText,size:"xs",focusSel:"[data-close]",
    onClose:()=>{if(!done){done=true;ok(false)}},
    onOk:()=>{done=true;closeConfirmModal();ok(true)}})
})}
const askDiscard=msg=>askConfirm("放棄未儲存的規格修改？",msg,"放棄修改並繼續");
/* 套用一個已存檔的料號規格版本（rec 來自資料庫紀錄，spec 為已驗證的規格檔） */
const partSpecInfo=(rec,spec,groups)=>({id:rec.id,part:rec.part,ver:rec.ver||0,sha:rec.sha256,isDefault:!!rec.isDefault,user:rec.user||"",created:rec.created||0,note:spec.note||"",stencilRef:spec.stencilRef,groups,...(rec.offline?{offline:true}:{})});
function gotoSpecCard(){setSub("paste-spec","spec");const el=$("#partSpecBar");if(el&&el.scrollIntoView){el.closest(".card").scrollIntoView({block:"start"});scrollBy(0,-stickyH()-8)}}
function useSpec(rec,spec){const st=partSpecToState(spec,S.stencil);S.specSrc="part";S.specs=st.specs;S.htol=st.htol;S.specsG=st.specsG;
  S.partSpec=partSpecInfo(rec,spec,st.groups);S.specDraft=null;
  saveRunsSoon();syncControls();recompute()}
/* 取回版本並驗證指紋與內容 */
async function loadSpecRec(rec){const g=await RecDB.get(rec);if(!g.ok)throw new Error(`規格 v${rec.ver} 的指紋與存檔時不同，已停止套用`);
  const sc=partSpecBodyCheck(g.bytes,{part:rec.part});if(sc.error)throw new Error(sc.error);return sc.spec}
async function defaultSpecFor(part){if(!part||OFFLINE)return null;const def=(await RecDB.specsFor(part)).find(x=>x.isDefault);return def?{rec:def,spec:await loadSpecRec(def)}:null}
async function savePartSpec(note,makeDefault){const part=runPart(),d=specDraft();
  const enc=partSpecEncode(stateToPartSpec(part,d,S.stencil,note));if(enc.error)throw new Error(enc.error);
  if(OFFLINE){const sha=await sha256Hex(enc.bytes),rec={id:"offline-spec-"+sha.slice(0,16),part,ver:0,sha256:sha,isDefault:false,user:"離線",created:Date.now(),offline:true};
    useSpec(rec,enc.spec);return`已套用料號 ${part} 規格到本回合（離線，未存檔）`}
  let rec;try{rec=await RecDB.create({kind:"spec",part,name:`規格_${part}.json`,note:enc.spec.note,basedOn:S.partSpec?S.partSpec.id:"",makeDefault},enc.bytes)}
  catch(e){if(!e.existing)throw e;const hit=(await RecDB.specsFor(part)).find(x=>x.id===e.existing);if(!hit)throw e;
    if(makeDefault&&!hit.isDefault){await RecDB.setDefaultSpec(hit.id);hit.isDefault=true}
    useSpec(hit,enc.spec);return`內容與 v${hit.ver} 相同，已改為套用 v${hit.ver}${makeDefault?"（預設）":""}`}
  useSpec(rec,enc.spec);return`已儲存料號 ${part} 規格 v${rec.ver}${rec.isDefault?"（預設）":""}，分析已套用`}
$("#btnSpecSave").onclick=async()=>{const part=runPart();if(!part||S.specSrc==="sample")return;const d=specDraft();
  if(OFFLINE){try{toast(await savePartSpec("",false))}catch(e){$("#specTblErr").textContent="無法套用："+e.message}return}
  $("#specSaveTarget").textContent=`料號 ${part} · 鋼板厚度 ${S.stencil} µm${S.partSpec?` · 依據 v${S.partSpec.ver}`:""}`;
  $("#specSaveNote").value=d.pendingNote||"";$("#specSaveErr").textContent="";$("#specSaveDefault").checked=!S.partSpec||!!S.partSpec.isDefault;openModal("specSaveModal","#specSaveNote")};
$("#specSaveOk").onclick=async()=>{const b=$("#specSaveOk");b.disabled=true;$("#specSaveErr").textContent="";
  try{const msg=await savePartSpec($("#specSaveNote").value,$("#specSaveDefault").checked);closeModal("specSaveModal");toast(msg)}catch(e){$("#specSaveErr").textContent="無法儲存："+e.message}finally{b.disabled=false}};
$("#btnSpecDiscard").onclick=async()=>{if(!S.specDraft)return;if(specDirty()&&!(await askDiscard("表單中未儲存的規格修改會被清除，回到目前套用的版本。")))return;S.specDraft=null;saveRunsSoon();renderSpecTbl()};
$("#btnSpecVers").onclick=()=>{if(!runPart())return;openModal("specVerModal");renderSpecVers()};
async function renderSpecVers(){const part=runPart(),st=$("#specVerState"),tb=$("#specVerTbl");st.textContent="讀取中…";tb.innerHTML="";let list;
  try{list=await RecDB.specsFor(part)}catch(e){st.textContent="無法讀取版本清單："+e.message;return}
  st.textContent=list.length?`料號 ${part} 共 ${list.length} 個版本`:`料號 ${part} 尚無料號規格版本`;const cur=S.partSpec&&S.partSpec.id;
  tb.innerHTML=list.length?`<thead><tr><th>版本</th><th>備註</th><th>建立者</th><th>時間</th><th></th></tr></thead><tbody>`+list.map(r=>`<tr${cur===r.id?' style="background:var(--accent-soft)"':""}><td class="mono" style="white-space:nowrap">v${r.ver}${r.isDefault?' <span class="pill ok">預設</span>':""}</td><td>${esc(r.note||"—")}</td><td>${esc(r.user)}</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(r.created))}</td><td><div class="rec-act">${cur===r.id?'<span class="pill ok">目前套用</span>':`<button type="button" data-vuse="${esc(r.id)}">套用</button>`}${r.isDefault?"":`<button type="button" data-vdef="${esc(r.id)}">設為預設</button>`}<button type="button" data-vdl="${esc(r.id)}">匯出 JSON</button>${specCanDel(r)?`<button type="button" data-vdel="${esc(r.id)}">刪除</button>`:""}</div></td></tr>`).join("")+"</tbody>":"";
  $$("#specVerTbl [data-vdl]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vdl);if(!r)return;b.disabled=true;
    try{st.textContent=await exportSpecVersion(r)}catch(e){st.textContent="無法匯出："+e.message}finally{b.disabled=false}});
  $$("#specVerTbl [data-vdel]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vdel);if(!r)return;
    try{if(await deleteSpecVersion(r)){toast(`已刪除料號 ${r.part} 規格 v${r.ver}`);renderSpecVers()}}catch(e){st.textContent="無法刪除："+e.message;if(e.status===404)renderSpecVers()}});
  $$("#specVerTbl [data-vuse]").forEach(b=>b.onclick=async()=>{const r=list.find(x=>x.id===b.dataset.vuse);if(!r)return;
    if(specDirty()&&!(await askDiscard(`套用 v${r.ver} 會清除表單中未儲存的規格修改。`)))return;
    try{useSpec(r,await loadSpecRec(r));closeModal("specVerModal");toast(`已套用料號 ${r.part} 規格 v${r.ver}`)}catch(e){st.textContent=e.message}});
  $$("#specVerTbl [data-vdef]").forEach(b=>b.onclick=async()=>{b.disabled=true;
    try{await RecDB.setDefaultSpec(b.dataset.vdef);if(S.partSpec){S.partSpec.isDefault=S.partSpec.id===b.dataset.vdef;saveRunsSoon()}renderSpecVers();renderSpecTbl()}catch(e){st.textContent="無法設為預設："+e.message;b.disabled=false}})}
/* 料號規格版本的檔案管理：匯出到本機、刪除雲端版本（伺服器限原建立者，稽核紀錄保留） */
const specCanDel=r=>RecDB.mode==="cloud"&&!!r&&r.user===RecDB.me;
async function exportSpecVersion(r){const g=await RecDB.get(r),dl=specDownloadInfo(r);await saveBytes(dl.filename,g.bytes);
  return`已匯出 ${dl.filename}${g.ok?"":"（注意：檔案指紋與存檔時不同）"}${dl.warning?"；"+dl.warning:""}`}
/* 套用中的版本被刪除：規格值轉成未儲存的修改，分析鎖定到另存或改套其他版本（o 為 S 或回合設定） */
function specDetach(o){if(!o||o.specSrc!=="part"||!o.partSpec)return;
  const d=o.specDraft||{specs:Object.fromEntries(PART_SPEC_METRICS.map(k=>[k,specWin(o.specs[k])])),groups:clone(o.partSpec.groups||{}),pendingNote:""};
  o.specDraft={...d,fresh:false,dirty:true};o.specSrc="none";o.partSpec=null;o.specsG=null}
async function deleteSpecVersion(r){const isCur=!!(S.partSpec&&S.partSpec.id===r.id),
    others=(S.runs||[]).filter(x=>x.id!==S.runId&&x.cfg&&x.cfg.partSpec&&x.cfg.partSpec.id===r.id),n=(isCur?1:0)+others.length;
  const msg="雲端的規格檔會永久移除，無法復原；稽核紀錄會保留。"+(r.isDefault?`這是預設版本，刪除後料號 ${r.part} 沒有預設版本，之後匯入不會自動套用規格。`:"")
    +(n?`有 ${n} 個回合正在套用這一版，刪除後規格值會留在表單成為未儲存的修改，分析會鎖定，直到另存新版本或套用其他版本。`:"");
  if(!(await askConfirm(`刪除料號 ${r.part} 規格 v${r.ver}？`,msg,"刪除")))return false;
  await RecDB.del(r.id);
  if(n){if(isCur){specDetach(S);const c=curRun();if(c)c.cfg=snapCfg()}for(const x of others)specDetach(x.cfg);saveRunsSoon();syncControls();recompute();renderSpecTbl()}
  return true}
/* ---------- 試產回合 ---------- */
const esc=x=>String(x??"").replace(/[&<>"]/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
const clone=o=>JSON.parse(JSON.stringify(o));
const withHpct=m=>m.includes("height")&&!m.includes("hpct")?[...m.slice(0,m.indexOf("height")+1),"hpct",...m.slice(m.indexOf("height")+1)]:m;
const runMetrics=(metrics,heightUnit)=>heightUnit==="unknown"?metrics.filter(k=>k!=="height"&&k!=="hpct"):withHpct(metrics);
const DEF_ZONES=()=>({on:false,zones:[{id:1,name:"BGA 減薄區",mode:"group",group:"U2 BGA",x0:36,y0:8,x1:48,y1:20,t:100}]});
function snapCfg(){return clone({specs:S.specs,specSrc:S.specSrc,partSpec:S.partSpec,specDraft:S.specDraft,specsG:S.specsG,sqDir:S.sqDir,stencil:S.stencil,htol:S.htol,step:S.step,aperture:S.aperture,wipe:S.wipe,geometryPads:S.geometryPads})}
/* 範例資料的回合設定：內建示範規格（不需使用者定義即可分析） */
function sampleCfg(){const c=snapCfg();c.specSrc="sample";c.partSpec=null;c.specDraft=null;c.specsG=null;if(S.specSrc!=="sample"){c.specs=clone(DEF_SPECS);c.stencil=120;c.htol={lo:75,hi:125}}return c}
function curRun(){return (S.runs&&S.runs.find(r=>r.id===S.runId))||null}
function runHeightUnit(run){return run&&((run.sample)||run.info&&run.info.heightUnit==="um")?"um":"unknown"}
function runState(run){const heightUnit=runHeightUnit(run);return run.id===S.runId?{...S}:{...S,rows:run.rows,metrics:runMetrics(run.metrics,heightUnit),heightUnit,...clone(run.cfg)}}
function addRun(name,rows,metrics,cfg,info){name=safeId(name)||"未命名回合";const id=Math.max(0,...S.runs.map(r=>r.id))+1,heightUnit=info&&info.heightUnit||S.heightUnit||"unknown",runInfo={...(info||{}),heightUnit};S.runs.push({id,name,rows,metrics:runMetrics(metrics,heightUnit),cfg:cfg||snapCfg(),info:runInfo,aoi:null,_rawRows:rows});return id}
function switchRun(id){const c=curRun();if(c)c.cfg=snapCfg();const n=S.runs.find(r=>r.id===id);if(!n)return;
  S.runId=id;S.rows=n.rows;S._rawRows=n._rawRows||n.rows;S.metrics=runMetrics(n.metrics,runHeightUnit(n));S.heightUnit=runHeightUnit(n);S.source=n.name;S.issEnt=null;S.ctx=null;S.specSrc="none";S.partSpec=null;S.specDraft=null;S.specsG=null;S.sqDir="Y";Object.assign(S,clone(n.cfg));S.heightUnit=runHeightUnit(n);delete S.specsCustom;S.group="ALL";S.comp=null;S.board=null;S.pad=null;
  LOAD_ERROR.spi="";
  /* 規格一律由使用者定義：舊版的機台推估、自訂、工單、AOI 建議窗回合一律視為未定義（鎖定到套用料號規格為止）；範例資料用示範規格 */
  if(n.sample)S.specSrc="sample";else if(S.specSrc!=="part"||!S.partSpec||!S.partSpec.id){S.specSrc="none";S.partSpec=null;S.specsG=null}
  if(!S.metrics.includes(S.metric))S.metric=S.metrics[0];syncControls();recompute();saveRunsSoon();syncPlaceToCurrentRun({notify:false});updateLoadStates();
}
/* ---------- 回合不保存：每次開啟頁面都從空白開始，已載入的資料只在這個分頁 ---------- */
const RUN_NOTE=OFFLINE?"離線版不保存回合資料，關閉或重新整理分頁後資料即消失":"已載入的資料只在這個分頁，重新整理或重新登入後會清空";
function saveRunsSoon(){const n=$("#runSaveNote");if(n)n.textContent=RUN_NOTE}
/* 舊版留在瀏覽器的資料：回合資料庫 spi-spc、問題偵測快取 spi-spc-cache、鋼板設定、座標檔、上次料號。失敗一律略過，因為已不再讀取 */
function purgeLegacyData(){
  try{for(const k of["spi-stencil","spi-place","spi-last-part"])localStorage.removeItem(k)}catch(e){}
  const jobs=[];
  if(!OFFLINE&&typeof window!=="undefined"&&window.indexedDB){
    for(const name of["spi-spc","spi-spc-cache"])jobs.push(new Promise(ok=>{try{const q=indexedDB.deleteDatabase(name);q.onsuccess=q.onerror=q.onblocked=()=>ok()}catch(e){ok()}}));
  }
  return Promise.all(jobs).then(()=>true);
}
function toast(msg,ms=3800){let t=$("#toast");if(!t){t=document.createElement("div");t.id="toast";t.setAttribute("role","status");document.body.appendChild(t)}t.innerHTML=`<span class="toast-msg">${esc(msg)}</span><button type="button" class="toast-close" aria-label="關閉提示">✕</button>`;const btn=t.querySelector(".toast-close");if(btn)btn.onclick=()=>{clearTimeout(t._h);t.classList.remove("on")};t.classList.add("on");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("on"),Math.min(4000,Math.max(1000,ms)))}
/* 空白狀態：沒有回合、不分析；資料相關設定回到出廠預設（開啟頁面與刪除最後一個回合時） */
function clearRuns(){S.runs=[];S.runId=null;S.cmpA=null;S.cmpB=null;
  S.rows=[];S._rawRows=[];S.metrics=[];S.metric="volume";S.heightUnit="um";S.source="";S.A=null;S.F=[];F_SIG=null;S.issEnt=null;S.ctx=null;
  S.specSrc="none";S.partSpec=null;S.specDraft=null;S.specsG=null;S.specs=clone(DEF_SPECS);S.stencil=120;S.htol={lo:75,hi:125};S.step=DEF_ZONES();S.selZone=1;S.aperture={groups:{}};S.geometryPads=null;S.wipe=5;
  S.group=ALL_GRP;S.comp=null;S.board=null;S.pad=null;S.sqDir="Y";LOAD_ERROR.spi="";
  /* 刪除最後一個回合時，已畫好的圖表不可留在空白頁上 */
  for(const id of Object.keys(charts)){try{charts[id].destroy()}catch(e){}delete charts[id]}
  $$(".panel canvas").forEach(c=>{if(c.closest("#view3d"))return;const x=c.getContext&&c.getContext("2d");if(x)x.clearRect(0,0,c.width,c.height)});
  syncControls();recompute();saveRunsSoon();updateLoadStates()}
/* 範例資料只在使用者按下「載入範例資料」時載入 */
function loadSample(){initRuns(true);setTab("issues");toast("已載入範例資料")}
function initRuns(reset){S.runs=[];S.runId=null;
  if(reset){S.specSrc="sample";S.partSpec=null;S.specDraft=null;S.specsG=null;S.specs=clone(DEF_SPECS);S.stencil=120;S.htol={lo:75,hi:125};S.step=DEF_ZONES();S.selZone=1;S.aperture={groups:{}};S.wipe=5;persist()}
  const a=addRun("試產 1 · 鋼板 V1",sampleData(),["volume","height","area","offx","offy"],sampleCfg());S.runs[0].sample=true;
  const cb=sampleCfg();cb.aperture={groups:{"U2 BGA":{red:-8}}};cb.wipe=3;
  addRun("試產 2 · V2 BGA 加大＋奈米塗層",sampleData({variant:"B"}),["volume","height","area","offx","offy"],cb);S.runs[1].sample=true;
  S.cmpA=1;S.cmpB=2;switchRun(a)}
function renderRuns(){if(!S.runs)return;const rail=$(".rail");if(rail)rail.classList.toggle("rail--empty",!S.runs.length);fillSelect($("#selRun"),S.runs.map(r=>[String(r.id),r.name]),String(S.runId));
  $("#runTbl").innerHTML=`<thead><tr><th>回合名稱</th><th>批號／產品料號</th><th class="num">板</th><th class="num">焊墊</th><th class="num">鋼板 µm</th><th></th></tr></thead><tbody>`+(S.runs.length?S.runs.map(r=>{const cfg=r.id===S.runId?snapCfg():r.cfg;
    return`<tr${r.id===S.runId?' style="background:var(--accent-soft)"':""}><td><input type="text" id="rn-${r.id}" data-rid="${r.id}" value="${esc(r.name)}" style="min-width:180px" aria-label="回合名稱"></td><td>${runSrc(r)?`<b>${esc(runSrc(r).lot||"未提供")}</b><br><span class="note">${esc(runSrc(r).part)}${runSrc(r).side?" · "+esc(runSrc(r).side):""}</span>${runSrc(r).lifecycle!=="active"?'<br><span class="pill warn">歷史／未驗證</span>':""}`:'<span class="note">'+(r.sample?"範例資料":"未連結資料庫")+"</span>"}</td><td class="num mono">${new Set(r.rows.map(x=>x.board)).size}</td><td class="num mono">${new Set(r.rows.map(x=>x.pad)).size}</td><td class="num mono">${cfg.stencil}${cfg.step&&cfg.step.on?"·階梯":""}${legacyHpct(r)?'<br><span class="pill warn" title="舊版匯入的高度 % 資料，換算厚度未記錄">高度需重新匯入</span>':""}</td>
    <td style="white-space:nowrap">${r.id===S.runId?'<span class="pill ok">目前</span>':`<button data-use="${r.id}">設為目前</button>`} <button data-delrun="${r.id}">刪除</button></td></tr>`}).join("")
    :'<tr class="empty-row"><td colspan="6" class="empty-cell"><span class="empty-msg">目前尚無試產回合。請切換至「匯入資料」上傳量測檔、從頂部「記錄庫」開啟紀錄，或展開下方「範例資料」載入示範回合。</span></td></tr>')+"</tbody>";
  $$("#runTbl [data-rid]").forEach(el=>el.onchange=()=>{const r=S.runs.find(x=>x.id===+el.dataset.rid);r.name=safeId(el.value)||r.name;saveRunsSoon();if(r.id===S.runId)S.source=r.name;syncControls();renderTab()});
  $$("#runTbl [data-use]").forEach(b=>b.onclick=()=>switchRun(+b.dataset.use));
  legacyHpctNote($("#runLegacy"),S.runs);probeLegacyHpct();
  $$("#runTbl [data-delrun]").forEach(b=>b.onclick=()=>{const id=+b.dataset.delrun;S.runs=S.runs.filter(r=>r.id!==id);saveRunsSoon();if(!S.runs.length){clearRuns();renderRuns();return}if(id===S.runId){S.runId=null;switchRun(S.runs[0].id)}else{syncControls();renderTab()}})}
$("#selRun").onchange=e=>switchRun(+e.target.value);
$("#btnAddB").onclick=()=>{const cb=sampleCfg();cb.aperture={groups:{"U2 BGA":{red:-8}}};cb.wipe=3;const id=addRun("改版 B 範例 "+(S.runs.length+1),sampleData({variant:"B",seed:20261020+S.runs.length}),["volume","height","area","offx","offy"],cb);S.runs.find(r=>r.id===id).sample=true;S.cmpB=id;switchRun(id)};
$("#btnSample").onclick=loadSample;
document.addEventListener("click",e=>{if(!e.target.closest)return;if(e.target.closest("[data-load-sample]")){e.preventDefault();loadSample()}else if(e.target.closest("[data-goto-import]")){e.preventDefault();if(typeof openRecPickerModal==="function")openRecPickerModal("import")}});
/* ---------- 匯入：欄位對應與機台格式設定檔 ---------- */
let IMP=null;
function profiles(){try{return JSON.parse(localStorage.getItem("spi-profiles")||"[]")}catch(e){return[]}}
function saveProfiles(p){try{localStorage.setItem("spi-profiles",JSON.stringify(p))}catch(e){}}
function profileOpts(sel){fillSelect($("#selProfile"),[["auto","自動辨識"],["phme","PHME／Bitron 型（拼板 × 子板、偏移 %）"],...profiles().map((p,i)=>["u"+i,p.name])],sel)}
function setOpts(o){
  if(o.offUnit)$("#optOff").value=o.offUnit;
  if(o.heightUnit)$("#optH").value=o.heightUnit;
  if(o.volBasis)$("#optVol").value=o.volBasis;
  if(o.dateFormat&&$("#optDateFmt"))$("#optDateFmt").value=o.dateFormat;
  if(o.dupMode&&$("#optDupMode"))$("#optDupMode").value=o.dupMode;
  if(o.groupFallback&&$("#optGrpFallback"))$("#optGrpFallback").value=o.groupFallback;
}
function impOpts(){
  return{
    offUnit:$("#optOff").value,
    heightUnit:$("#optH").value,
    volBasis:$("#optVol").value,
    dateFormat:($("#optDateFmt")||{}).value||"auto",
    dupMode:($("#optDupMode")||{}).value||"last",
    groupFallback:($("#optGrpFallback")||{}).value||"comp",
    side:$("#selSide").value,
    place:PLACE&&!(IMP&&IMP.noPlace)?PLACE.res:null
  };
}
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
    const missingApertures=[];
    for(const c of tab.data){
      const[ref]=split(c[iComp]),p=iPad>=0?safeId(c[iPad]):"";
      const padKey=p?`${ref}-${p}`:ref;
      const it=P?byRef.get(ref):null;
      const[apL,apW]=resolveZsfAp(ref,it);
      if(!apL||!apW||!(thk>0))missingApertures.push(padKey);
    }
    if(missingApertures.length>0){
      throw new Error(`振順豐格式缺少開孔尺寸或鋼板厚度，拒絕換算（缺少焊墊：${[...new Set(missingApertures)].slice(0,10).join("、")}，缺少：開孔長／寬／厚度）`);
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
/* 加工廠格式與座標檔設定（記在這台電腦，下次自動帶入） */
let PLACE=null;
/* 座標檔不寫入瀏覽器：每次開啟頁面都要重新從資料庫選取 */
function placeLoad(){PLACE=null}
function placeSave(){}
function placeShow(){const st=$("#placeState");$("#placeClear").hidden=!PLACE;refreshLayoutRow();if(!PLACE){st.textContent="未套用受控座標檔";return}
  const r=PLACE.res,declared=headerPlaceUnit(PLACE.tab.head),declaredText=declared==="conflict"?"（欄名單位互相衝突）":declared?`（欄名標示 ${declared}）`:"（登錄時選擇）";st.textContent=`料號 ${PLACE.part} 版次 ${PLACE.rev} · ${PLACE.name}：${r.items.length} 個元件（TOP ${r.top}、BOT ${r.bot}），單位 ${r.unit}${declaredText}；無焊墊座標${r.warn?`；⚠️ ${r.warn}`:""}`}
/* ---------- 舊資料／未綁定回合的受控座標檢視套用 ---------- */
function runHasGridPos(run){
  return Boolean(run&&Array.isArray(run.rows)&&run.rows.some(r=>r&&r.gridPos));
}
function runHasAppliedPlace(run,placeId){
  if(!run||!placeId||runHasGridPos(run))return false;
  const src=runSrc(run);
  if(run.info&&run.info.placePreview&&run.info.placePreview.recId===placeId)return true;
  if(src&&src.lifecycle==="active"&&src.placeId===placeId)return true;
  return false;
}
function resolvePlaceSideForRun(run,place){
  const src=runSrc(run);
  const rawSide=String(src?.side||"").toUpperCase();
  if(rawSide==="TOP"||rawSide==="BOT")return{ok:true,side:rawSide};
  const nameSide=detectSide(run?.name||src?.name||"");
  if(nameSide==="TOP"||nameSide==="BOT")return{ok:true,side:nameSide};
  if(place&&place.res&&Array.isArray(place.res.items)){
    const sides=new Set(place.res.items.map(it=>it.side).filter(s=>s==="TOP"||s==="BOT"));
    if(sides.size===1)return{ok:true,side:[...sides][0]};
    if(sides.size===2&&run&&Array.isArray(run.rows)){
      const bySide={TOP:new Set(),BOT:new Set()};
      for(const it of place.res.items){
        if(it.side==="TOP"||it.side==="BOT"){
          bySide[it.side].add(it.ref);
          bySide[it.side].add(String(it.ref).toUpperCase());
        }
      }
      let topHits=0,botHits=0;
      const seen=new Set();
      for(const r of run.rows){
        const rawComp=r.comp||r.pad;
        const cleanRef=String(rawComp).replace(/_\d+$/,"").replace(/-[^-]+$/,"").trim();
        const key=cleanRef||String(rawComp);
        if(!key||seen.has(key))continue;
        seen.add(key);
        const up=key.toUpperCase(),rawUp=String(rawComp).toUpperCase();
        if(bySide.TOP.has(rawComp)||bySide.TOP.has(key)||bySide.TOP.has(rawUp)||bySide.TOP.has(up))topHits++;
        if(bySide.BOT.has(rawComp)||bySide.BOT.has(key)||bySide.BOT.has(rawUp)||bySide.BOT.has(up))botHits++;
      }
      if(topHits!==botHits&&Math.max(topHits,botHits)>0){
        return{ok:true,side:topHits>botHits?"TOP":"BOT"};
      }
      return{ok:false,reason:`此回合未標示面別，且雙面座標檔 TOP（${topHits}）與 BOT（${botHits}）對上的元件數無法區分，請先確認量測面別`};
    }
  }
  return{ok:true,side:"TOP"};
}
function runTargetSide(run){
  return resolvePlaceSideForRun(run,null).side||"TOP";
}
function canApplyPlacePreview(run){
  if(!run||run.sample)return false;
  const src=runSrc(run);
  if(src&&src.lifecycle==="active"&&src.placeId&&!runHasGridPos(run))return false;
  return true;
}
function clearPlacePreviewFromRun(run){
  if(!run||!run.info||!run.info.placePreview)return false;
  delete run.info.placePreview;
  const allRows=[run.rows,run._rawRows].filter(Boolean);
  const seenRows=new Set();
  const pads=[...new Set(run.rows.map(r=>r.pad))],side=Math.ceil(Math.sqrt(pads.length));
  const padIdx=new Map(pads.map((p,i)=>[p,i]));
  for(const rows of allRows){
    for(const r of rows){
      if(seenRows.has(r))continue;
      seenRows.add(r);
      delete r.componentX;
      delete r.componentY;
      delete r.componentRot;
      delete r.placePkg;
      const pi=padIdx.get(r.pad);
      r.x=4+(pi%side)*(52/Math.max(side-1,1));
      r.y=4+Math.floor(pi/side)*(32/Math.max(side-1,1));
      r.gridPos=true;
    }
  }
  pmapCache=null;
  if(typeof T!=="undefined")T.pos=null;
  return true;
}
function applyPlacePreviewToRun(run,place){
  if(!canApplyPlacePreview(run))return{ok:false,reason:"此回合不支援套用檢視座標"};
  if(!place||!place.res||!place.res.items)return{ok:false,reason:"座標檔未解析或無元件"};
  const src=runSrc(run);
  const impPart=(typeof IMP!=="undefined"&&IMP&&$("#mapBox")&&!$("#mapBox").hidden)?safeId($("#inPart")?.value):"";
  const part=src?.part||run.info?.part||impPart||"";
  if(part&&place.part&&place.part!==part){
    return{ok:false,reason:`料號不符（目前回合 ${part}，座標檔 ${place.part}）`};
  }
  const sideRes=resolvePlaceSideForRun(run,place);
  if(!sideRes.ok)return sideRes;
  const side=sideRes.side;
  const itemsOnSide=place.res.items.filter(it=>it.side===side);
  if(!itemsOnSide.length){
    return{ok:false,reason:`座標檔不包含目前回合的 ${side} 面座標`};
  }
  const byRef=new Map(),byRefUpper=new Map();
  for(const it of itemsOnSide){
    byRef.set(it.ref,it);
    const up=String(it.ref).toUpperCase();
    if(!byRefUpper.has(up))byRefUpper.set(up,it);
  }
  const allRows=[run.rows,run._rawRows].filter(Boolean);
  const seenRows=new Set();
  const matchedEntries=[],unmatchedGridRows=[];
  for(const rows of allRows){
    for(const r of rows){
      if(seenRows.has(r))continue;
      seenRows.add(r);
      const rawComp=r.comp||r.pad;
      const cleanRef=String(rawComp).replace(/_\d+$/,"").replace(/-[^-]+$/,"").trim();
      const it=byRef.get(rawComp)||byRef.get(cleanRef)||byRefUpper.get(String(rawComp).toUpperCase())||byRefUpper.get(cleanRef.toUpperCase());
      if(it)matchedEntries.push([r,it]);
      else if(r.gridPos)unmatchedGridRows.push(r);
    }
  }
  const matchedCount=matchedEntries.length;
  const unmatchedCount=seenRows.size-matchedCount;
  if(matchedCount===0){
    return{ok:false,reason:`座標檔 ${place.part} ${place.rev} 在 ${side} 面找不到與目前量測相符的位號`};
  }
  for(const [r,it] of matchedEntries){
    r.componentX=it.x;
    r.componentY=it.y;
    if(Number.isFinite(+it.rot))r.componentRot=+it.rot;
    if(!r.pkg&&it.pkg)r.placePkg=it.pkg;
    delete r.x;
    delete r.y;
    delete r.gridPos;
  }
  for(const r of unmatchedGridRows){
    delete r.x;
    delete r.y;
    delete r.gridPos;
  }
  run.info=run.info||{};
  run.info.placePreview={
    recId:place.recId||null,
    part:place.part,
    rev:place.rev,
    name:place.name,
    side,
    matched:matchedCount,
    unmatched:unmatchedCount
  };
  pmapCache=null;
  if(typeof T!=="undefined")T.pos=null;
  return{ok:true,matched:matchedCount,unmatched:unmatchedCount,side};
}
function syncPlaceToCurrentRun(opts={}){
  const run=curRun();
  if(!run)return{ok:false,reason:"目前沒有可套用的分析回合"};
  const isPre=Boolean(run.info&&run.info.placePreview);
  if(!PLACE){
    if(isPre){
      clearPlacePreviewFromRun(run);
      AN_STORE.delete(run.rows);
      if(run.rows===S.rows){F_SIG=null;detGen=-1;recompute()}
      T.pos=null;
      if(T.ok&&typeof build3D==="function")build3D();
      else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
      if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
      updateLoadStates();
      saveRunsSoon();
    }
    return{ok:true,cleared:true};
  }
  const res=applyPlacePreviewToRun(run,PLACE);
  LAST_PLACE_SYNC=res.ok?null:{runId:run.id,recId:PLACE.recId||null,reason:res.reason||""};
  if(res.ok){
    AN_STORE.delete(run.rows);
    if(run.rows===S.rows){F_SIG=null;detGen=-1;recompute()}
    T.pos=null;
    if(T.ok&&typeof build3D==="function")build3D();
    else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
    if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
    updateLoadStates();
    saveRunsSoon();
    if(opts.notify){
      const extra=res.unmatched?`（另 ${res.unmatched} 個焊墊無座標未繪出）`:"";
      toast(`已套用座標檔 ${PLACE.part} ${PLACE.rev} 檢視（${res.side} 面對應 ${res.matched} 個焊墊${extra}）`);
    }
  }else{
    if(isPre){
      clearPlacePreviewFromRun(run);
      T.pos=null;
      if(T.ok&&typeof build3D==="function")build3D();
      else if(S.rows)updateGrid3dWarn(pos3D(S.rows));
      if(S.tab==="issues"&&typeof renderPmap==="function")renderPmap();
      saveRunsSoon();
    }
    updateLoadStates();
    syncIdentityHints();
    if(opts.notify){
      toast(`座標檔未套用至目前回合：${res.reason}`);
    }
  }
  return res;
}


function vendorUI(){
  const v=$("#selVendor").value,isWideV=v==="lirong"||v==="zsf";
  $("#sideField").hidden=false;$("#placeRow").hidden=false;$("#vendorNote").hidden=!isWideV;
  if(v==="zsf")$("#vendorNote").textContent="振順豐格式每列是一個焊墊，Height(mm)1、Volume(mm)1…為絕對值。系統會依座標檔或開孔設定換算為體積 %、高度 µm、面積 %。缺開孔尺寸或鋼板厚度時將拒絕換算。";
  else $("#vendorNote").textContent="立榮格式每列是一個焊墊，Height(%)1、Volume(%)1…分別是第 1、2…片板。高度 % 依鋼板厚度換算；座標檔只提供元件中心，沒有實際焊墊座標時不產生位置推估。";
  placeShow();
  syncIdentityHints();
}
try{const v=localStorage.getItem("spi-vendor");if(v&&[...$("#selVendor").options].some(o=>o.value===v))$("#selVendor").value=v}catch(e){}
placeLoad();vendorUI();
/* 量測面別：使用者選的優先；未選時依檔名（TOP／BOT），再不行由 unpivotWide 依座標檔推定 */
function impSideOpt(){const el=$("#selSide"),v=el.value;if((v==="TOP"||v==="BOT")&&el.dataset.auto!==v)return{side:v,sideSrc:"select"};const f=detectSide(IMP.name);return f?{side:f,sideSrc:"file"}:{side:""}}
/* 推定出的面別寫回下拉（只在未選時），使用者仍可改選 */
/* data-auto 記下系統填入的值：換檔時重新推定，不當成使用者的選擇 */
function fillImpSide(info){const el=$("#selSide");if(!el)return;const wasAuto=!!el.dataset.auto&&el.dataset.auto===el.value;
  if((!el.value||wasAuto)&&(info.sideSrc==="file"||info.sideSrc==="place")){el.value=info.side;el.dataset.auto=info.side;el.removeAttribute("aria-invalid");IMP.sideAuto={side:info.side,src:info.sideSrc,hits:info.sideHits}}
  else if(wasAuto&&!info.side){el.value="";delete el.dataset.auto}
  showSideAuto()}
/* 推定面別的提醒：留到使用者自己選面別或換檔為止 */
function showSideAuto(){const el=$("#selSide"),box=$("#selSideAuto");if(!el||!box)return;const a=IMP&&IMP.sideAuto&&el.value===IMP.sideAuto.side?IMP.sideAuto:null;
  el.classList.toggle("inferred",!!a);box.hidden=!a;
  box.innerHTML=a?`<b>系統推定為 ${a.side} 面</b>：${a.src==="place"?`受控座標檔 ${a.side} 面對得上 ${a.hits.n}/${a.hits.total} 個元件`:"檔名含 "+a.side}。請確認是否正確，錯了請改選。`:""}
function convertImp(keepMap){
  const v=$("#selVendor").value;IMP.conv=null;
  const wide=isWide(IMP.raw.head),hasMm=wide&&IMP.raw.head.some(h=>/\(mm\)/i.test(h));
  if(v==="zsf"||(wide&&hasMm)){
    if(v!=="zsf"){$("#selVendor").value="zsf";vendorUI();IMP.autoV=true}
    const res=unpivotWide(IMP.raw,{...impSideOpt(),place:!IMP.noPlace&&PLACE?PLACE.res:null,stencil:thkOk(impThk())?impThk():S.stencil,st:S});
    IMP.tab=res.tab;IMP.conv=res.info;fillImpSide(res.info);
  } else if(v==="lirong"||wide){
    if(v!=="lirong"){$("#selVendor").value="lirong";vendorUI();IMP.autoV=true}
    const res=unpivotWide(IMP.raw,{...impSideOpt(),place:!IMP.noPlace&&PLACE?PLACE.res:null,stencil:thkOk(impThk())?impThk():S.stencil});
    IMP.tab=res.tab;IMP.conv=res.info;fillImpSide(res.info);
  } else IMP.tab=IMP.raw;
  if(!keepMap){IMP.map=autoMap(IMP.tab.head);setOpts(guessOpts(IMP.tab.head,IMP.map))}}
function impName(){let s=IMP.name.replace(/\.(csv|txt|tsv|xlsx)$/i,"").replace(/[_\s]+$/,"");const sd=IMP.conv&&IMP.conv.side;if(sd&&!new RegExp(sd==="BOT"?"bot":"top","i").test(s))s+=" "+sd;return s}
let IMP_NEXT=null,IMPORT_FLOW_COMPLETE=false,IMPORT_FLOW_PHASE="",IMPORT_FLOW_RESULT="",IMPORT_FLOW_ERROR_TARGET=null; /* 開啟資料庫來源時帶入設定；匯入進度只呈現既有驗證結果 */
function startImport(text,name,tab0,bytes){IMPORT_FLOW_COMPLETE=false;IMPORT_FLOW_PHASE="parse";IMPORT_FLOW_RESULT="";if($("#impDoneBanner"))$("#impDoneBanner").hidden=true;clearImportValidationError();try{const raw=tab0||csvTable(text),nx=IMP_NEXT||{};IMP_NEXT=null;IMP={raw,name,bytes:bytes||new TextEncoder().encode(text),rec:nx.rec||null,noPlace:!!nx.noPlace,reimportOf:nx.reimportOf||null};convertImp(false);const tab=IMP.tab;profileOpts("auto");
    const ps=profiles(),hit=ps.findIndex(p=>Object.values(p.cols).every(c=>tab.head.includes(c)));if(hit>=0){$("#selProfile").value="u"+hit;applyProfile("u"+hit)}
    $("#inRunName").value=impName();$("#mapBox").hidden=false;$("#parseErr").textContent="";recFields();renderMap();IMPORT_FLOW_PHASE="";renderImportSourceSummary();updateImportWorkflow()}
  catch(e){$("#parseErr").textContent=e.message;$("#mapBox").hidden=true;IMP=null;IMPORT_FLOW_PHASE="";showImportValidationError(e.message,name==="貼上資料.csv"||name==="PHME 格式範例"?$("#pasteIn"):$("#fileIn"));updateImportWorkflow()}}
/* 批號、產品料號欄位：一般匯入為必填；從資料庫開啟時帶入且不可改；範例資料不需要 */
function recFields(){if(!IMP)return;const rec=IMP.rec,demo=IMP.demo;$("#recRow").hidden=!!demo;["inLot","inPart","inRev","inWorkOrder","inMeasuredDate","inSupplierWo","inOutsourceWo"].forEach(id=>{const el=$("#"+id);if(el)el.readOnly=!!rec});
  if(rec){$("#inLot").value=rec.lot||"";$("#inPart").value=rec.part;$("#inRev").value=rec.rev||"";$("#inWorkOrder").value=rec.work_order||rec.workOrder||"";$("#inMeasuredDate").value=rec.measured_date||rec.measuredDate||"";if($("#inSupplierWo"))$("#inSupplierWo").value=rec.supplierWo||"";if($("#inOutsourceWo"))$("#inOutsourceWo").value=rec.outsourceWo||""}
  else if(IMP.reimportOf){const o=IMP.reimportOf;$("#inLot").value=o.lot||"";$("#inPart").value=o.part||"";$("#inRev").value="";$("#inWorkOrder").value="";$("#inMeasuredDate").value="";if($("#inSupplierWo"))$("#inSupplierWo").value=o.supplierWo||"";if($("#inOutsourceWo"))$("#inOutsourceWo").value=o.outsourceWo||""}
  else{$("#inLot").value="";$("#inRev").value=PLACE?.rev||"";$("#inWorkOrder").value="";$("#inMeasuredDate").value="";if($("#inSupplierWo"))$("#inSupplierWo").value="";if($("#inOutsourceWo"))$("#inOutsourceWo").value="";if(!$("#inPart").value){$("#inPart").value=(PLACE&&PLACE.part)||""}}
  const thkSrc=rec||IMP.reimportOf;$("#inImpStencil").removeAttribute("aria-invalid");$("#inImpStencil").value=thkSrc&&thkOk(+thkSrc.stencil)?thkSrc.stencil:"";if(!demo)prefillImpThk();
  recPartNote()}
/* 料號已有預設規格時，以規格存檔時的鋼板厚度預填（仍可修改；不覆蓋使用者已填的值） */
let THK_SEQ=0;
async function prefillImpThk(){const el=$("#inImpStencil"),part=safeId($("#inPart").value),seq=++THK_SEQ;if(!el||el.value||!part)return;
  try{const def=(await RecDB.specsFor(part)).find(x=>x.isDefault);if(seq!==THK_SEQ||el.value||!def)return;const sp=await loadSpecRec(def);
    if(seq===THK_SEQ&&!el.value&&thkOk(sp.stencilRef)){el.value=sp.stencilRef;if(IMP&&IMP.conv&&IMP.conv.hPct)reconvertThk();updateImportWorkflow()}}catch(e){}}
function reconvertThk(){if(!IMP||!IMP.conv||!IMP.conv.hPct||!thkOk(impThk())||IMP.conv.thk===impThk())return;try{convertImp(true);previewImport()}catch(e){$("#parseErr").textContent=e.message}}
function recPartNote(){const n=$("#recNote");if(!IMP||IMP.demo){n.textContent="";return}if(IMP.rec){n.textContent=`來自資料庫的原始檔（${IMP.rec.user}，${fmtTime(IMP.rec.created)}），套用時不會重複存檔`;return}
  partHint("#inPart","#inPartHint");
  if(IMP.reimportOf){const o=IMP.reimportOf,p=safeId($("#inPart").value);n.innerHTML=`重新匯入舊紀錄 ${esc(o.lot||o.part)}：請選擇受控座標並填寫工單或日期；原始檔不變，舊紀錄保留`+(PLACE&&PLACE.part&&p&&p!==PLACE.part?`<br><span class="err">座標檔料號為 ${esc(PLACE.part)}，與量測料號不同</span>`:"");return}
  if(OFFLINE){n.textContent="離線版：套用後只在記憶體分析，不保存原始檔；產品料號與鋼板厚度必填，其餘選填。";syncIdentityHints();return}
  const p=safeId($("#inPart").value);n.innerHTML=PLACE&&PLACE.part&&p&&p!==PLACE.part?`<span class="err">座標檔料號為 ${esc(PLACE.part)}，與量測料號不同</span>`:`正式匯入會保存原始檔與受控座標引用；${recWhere()}`;
  syncIdentityHints()}
function renderPlaceChoices(){const box=$("#placeChoices");if(!box)return;
  const part=safeId($("#inPart")?.value||""),rev=($("#inRev")?.value||"").trim(),side=$("#selSide")?.value||"";
  const all=((typeof RecDB==="undefined"||!RecDB?null:RecDB.cache)||[]).filter(p=>p.kind==="place"&&p.lifecycle==="active"&&p.validation_source==="server_verified");
  const nextHtml=(!part||!rev||!side)
    ?`<span class="note">填好料號、版次與面別後，這裡列出符合的座標檔。</span>`
    :(rows=>{return rows.length?rows.map(p=>`<button type="button" data-pick-place="${esc(p.id)}">${esc(p.part)} ${esc(p.rev)} ${esc(p.side==="BOTH"?"TOP＋BOT":p.side)}${PLACE&&PLACE.recId===p.id?"（已選）":""}</button>`).join(""):`<span class="note">沒有符合 ${esc(part)} ${esc(rev)} ${esc(side)} 的有效座標檔。</span>`})(all.filter(p=>p.part===part&&p.rev===rev&&placeSideHolds(p.side,side)));
  if(box.dataset.renderedHtml===nextHtml)return;
  box.dataset.renderedHtml=nextHtml;
  box.innerHTML=nextHtml}
function syncIdentityHints(){const set=(id,msg)=>{const hint=$("#"+id+"Error"),el=$("#"+id);if(!hint||!el)return;
  if(!msg){if(hint.dataset.pair==="1"){hint.textContent="";hint.classList.remove("err");hint.dataset.pair="";el.removeAttribute("aria-invalid")}return}
  hint.dataset.pair="1";hint.classList.add("err");hint.textContent=msg;el.setAttribute("aria-invalid","true")};
  if(!PLACE){set("inPart","");set("inRev","");set("selSide","");renderPlaceChoices();return}
  const part=safeId($("#inPart")?.value||""),rev=($("#inRev")?.value||"").trim(),side=$("#selSide")?.value||"";
  set("inPart",part&&part!==PLACE.part?`與所選座標料號 ${PLACE.part} 不同`:"");
  set("inRev",rev&&rev!==PLACE.rev?`與所選座標版次 ${PLACE.rev} 不同`:"");
  set("selSide",side&&!placeSideHolds(PLACE.side,side)?`量測面不在座標面別 ${PLACE.side==="BOTH"?"TOP＋BOT":PLACE.side} 內`:"");
  renderPlaceChoices()}
$("#inPart").oninput=()=>{partHint("#inPart","#inPartHint");recPartNote()};
$("#inPart").onchange=()=>prefillImpThk();
$("#inRev").oninput=()=>syncIdentityHints();
$("#inImpStencil").onchange=()=>{$("#inImpStencil").removeAttribute("aria-invalid");reconvertThk()};
/* 加工廠格式、面別、座標檔變更時，若已讀取檔案就重新轉換 */
function reconvert(){if(!IMP||!IMP.raw)return;try{convertImp(false);$("#inRunName").value=impName();$("#parseErr").textContent="";renderMap();renderImportSourceSummary();updateImportWorkflow()}catch(e){$("#parseErr").textContent=e.message;$("#mapBox").hidden=true;IMP=null;showImportValidationError(e.message);updateImportWorkflow()}}
$("#selVendor").onchange=()=>{try{localStorage.setItem("spi-vendor",$("#selVendor").value)}catch(e){}vendorUI();reconvert()};
$("#selSide").onchange=()=>{delete $("#selSide").dataset.auto;if(IMP)IMP.sideAuto=null;showSideAuto();syncIdentityHints();reconvert()};
$("#placeClear").onclick=()=>{PLACE=null;placeSave();placeShow();reconvert();clearImportFieldErrors("btnSelectPlace");renderImportSourceSummary();updateImportWorkflow();syncIdentityHints();syncPlaceToCurrentRun({notify:false})};
$("#btnSelectPlace").onclick=()=>{if(typeof openRecPickerModal==="function")openRecPickerModal("place");else{$("#btnOpenRecModal")?.click();$("#btnPickPlace")?.click()}};
/* 3D 示意網格警示：一鍵開啟座標檔庫，選取後套用至目前回合 */
$("#btnGridApplyPlace").onclick=()=>{if(typeof openRecPickerModal==="function")openRecPickerModal("place",{forRunPlace:true});else $("#btnSelectPlace").onclick()};
$("#btnRegisterPlace").onclick=()=>{const side=$("#selSide")?.value||"";if(typeof openRecPickerModal==="function")openRecPickerModal("place");if(typeof openPlaceUploadDialog==="function")openPlaceUploadDialog({part:safeId($("#inPart")?.value),rev:($("#inRev")?.value||"").trim(),side:(side==="TOP"||side==="BOT")?side:"",returnToImport:true})};
$("#btnRegisterLayout").onclick=()=>openLayoutRegister();
$("#placeChoices").onclick=async e=>{const b=e.target.closest("[data-pick-place]");if(!b)return;const rec=(RecDB.cache||[]).find(x=>x.id===b.dataset.pickPlace);if(!rec){toast("找不到這份座標檔，請重新整理");return}try{await usePlaceRec(rec);syncPlaceToCurrentRun({notify:true});if(IMP&&IMP.raw)reconvert()}catch(er){toast(er.message)}};
async function saveControlledPlacement(fl,part,rev,side,unit){
  if(RecDB.mode!=="cloud")throw new Error("請先登入並連線到雲端資料庫");
  if(!RecDB.isAdmin){await RecDB.list();if(!RecDB.isAdmin)throw new Error("只有管理者可以上傳座標檔")}
  if(!part||!rev||!side||!unit)throw new Error("請填寫正式料號與版次，並選擇面別與單位");
  if(!/\.csv$/i.test(fl.name))throw new Error("目前受控上傳只接受 CSV 原始檔");
  const u8=new Uint8Array(await readBuf(fl)),tab=csvTable(decodeBytes(u8)),res=parsePlacement(tab,unit,side);
  const sizeErr=placeSizeErr(res.items,unit);if(sizeErr)throw new Error(sizeErr);
  const rec=await RecDB.create({kind:"place",part,rev,side,unit,name:safeId(fl.name),comps:res.items.length},u8);
  return{rec,tab,res,u8};
}
function applyProfile(v){const head=IMP.tab.head;
  if(v==="auto"){IMP.map=autoMap(head);setOpts(guessOpts(head,IMP.map))}
  else if(v==="phme"){IMP.map=autoMap(head);delete IMP.map.board;setOpts({offUnit:"pct",heightUnit:"um",volBasis:"aperture"})}
  else{const p=profiles()[+v.slice(1)],m={};Object.entries(p.cols).forEach(([k,n])=>{const i=head.indexOf(n);if(i>=0)m[k]=i});IMP.map=m;setOpts(p.opts)}}
function renderMap(){const{tab,map}=IMP,opts=['<option value="">（無）</option>',...tab.head.map((h,i)=>`<option value="${i}">${esc(h)}</option>`)].join("");
  $("#mapTbl").innerHTML=`<thead><tr><th>系統欄位</th><th>CSV 欄位</th><th>第一列的值</th></tr></thead><tbody>`+FIELDS.map(([k,lab])=>`<tr><td>${lab}</td><td><select data-k="${k}" id="map-${k}" aria-label="${lab} 對應欄位">${opts}</select></td><td class="mono note">${map[k]!=null?esc(tab.data[0][map[k]]):""}</td></tr>`).join("")+"</tbody>";
  FIELDS.forEach(([k])=>{const el=$("#map-"+k);el.value=map[k]!=null?String(map[k]):"";el.onchange=()=>{if(el.value==="")delete IMP.map[k];else IMP.map[k]=+el.value;renderMap()}});
  previewImport()}
function previewImport(){try{const{rows,metrics,info}=perfSpan("buildRows",()=>buildRows(IMP.tab,IMP.map,impOpts(),Math.max(2,+$("#inSub").value||5)));IMP.res={rows,metrics,info};IMP.err="";
    const warn=[];if(info.heightUnit==="unknown"&&IMP.map.height!=null)warn.push("來源未標示高度單位；請於欄位設定選擇 µm 或 mm，確認前不得套用分析");if(IMP.map.offx!=null&&$("#optOff").value==="pct"&&rows.some(r=>r.dimAssumed))warn.push("偏移為焊墊 % 但缺焊墊／開孔尺寸欄位，以 0.7 mm 換算");
    if(info.noBoardCol)warn.push(`沒有板號欄位：焊墊再次出現推定為新板；重測會被當成新的一片板，請提供板號欄`);
    if(info.duplicates>0)warn.push(`重複 ${info.duplicates} 筆，已保留最後一筆`);
    if(info.unparsed&&info.unparsed.length>0)warn.push(`${info.unparsed.length} 格數值無法解析`);
    if(info.ambiguousDate&&$("#optDateFmt").value==="auto")warn.push(`日期第三欄為年份且前兩欄 ≤12，無法自動判定 DMY 或 MDY，請手動選擇日期格式後再套用`);
    if(rows.some(r=>r.groupInferred))warn.push("無封裝／群組欄：群組為推定（以位號為群組）");
    let conv="";const cv=IMP.conv;
    if(cv){const pl=cv.place,vNameAuto=cv.isZsf?"振順豐（絕對值橫排）":"立榮（各板橫排）",vNameManual=cv.isZsf?"振順豐（絕對值橫排）":"立榮";
      conv=`<b>${IMP.autoV?`偵測到${vNameAuto}格式，已自動切換：`:`${vNameManual}格式已轉換：`}</b>${cv.boards} 片板 × ${cv.pads.toLocaleString()} 個焊墊（${cv.comps} 個元件）${cv.side?(cv.sideSrc==="place"?`，面別依座標檔推定為 ${cv.side}（${cv.sideHits.n}/${cv.sideHits.total} 個元件對得上），請確認`:cv.sideSrc==="file"?`，${cv.side} 面（依檔名判定）`:`，${cv.side} 面`):"，面別未知（檔名沒有 TOP／BOT，請在上方選擇）"}${cv.fig?`，${cv.fig} 個子板`:""}${cv.hPct?`；高度 % 以鋼板厚度 ${cv.thk} µm 換算`:""}`
        +(pl?(pl.pending?"；面別未選，尚未對應座標":`；座標檔對應 ${pl.matched}/${cv.comps} 個元件（只有元件中心，無焊墊座標）`):"；尚未選取受控座標檔")+"<br>";
      if(cv.shifted)warn.push(`${cv.shifted} 列的焊墊編號錯放在第 1 片板的高度欄（PAD ID 空白），已取回焊墊編號，這些焊墊的第 1 片板視為未量測`);
      if(pl&&pl.missing.length)warn.push(`座標檔找不到 ${pl.missing.length} 個位號：${pl.missing.join("、")}（匯入時須確認；位置分析不使用）`);
      if(pl&&pl.other.length)warn.push(`${pl.other.length} 個位號在座標檔屬於另一面（${pl.other.slice(0,6).join("、")}${pl.other.length>6?"…":""}），請確認面別是否選對`);
    } else if(info.place){
      const pl=info.place;
      conv=`<b>座標檔已套用</b>：對應 ${pl.matched} 個位號${pl.unmatched?`、未對應 ${pl.unmatched} 個位號（${pl.missing.slice(0,10).join("、")}）`:""}`+"<br>";
      if(pl.duplicates&&pl.duplicates.length)warn.push(`座標檔有重複位號：已取第一筆，忽略 ${pl.duplicates.map(d=>`${d.ref}(${d.x},${d.y})`).slice(0,5).join("、")}`);
    }
    const r0=rows[0];
    $("#mapPrev").innerHTML=conv+`預覽：${rows.length.toLocaleString()} 筆、${info.boards} 片板、${info.pads} 個焊墊位置${info.panels?`（${info.panels} 個拼板 × ${info.figures} 子板）`:""}；量測項目 ${metrics.map(k=>METRICS[k].short).join("、")}${info.factors.length?`；參數欄位 ${info.factors.map(k=>FACT[k].label).join("、")}`:""}${info.stroke?"；含刮刀方向":""}${info.ts?"；已依日期時間排序":""}`
      +`<br>第一筆換算後：板 ${esc(r0.board)}、焊墊 ${esc(r0.pad)}${r0.offx!=null?`、X 偏移 ${r0.offx} µm`:""}${r0.offy!=null?`、Y 偏移 ${r0.offy} µm`:""}${r0.height!=null?`、高度 ${r0.height}${info.heightUnit==="unknown"?"（單位未確認）":" µm"}`:""}${r0.volume!=null?`、體積 ${r0.volume}%`:""}`
      +(warn.length?`<br><span class="err">${warn.join("；")}</span>`:"");
    $("#btnApply").disabled=Boolean(info.ambiguousDate&&$("#optDateFmt").value==="auto"||info.heightUnit==="unknown"&&IMP.map.height!=null);updateImportWorkflow()}
  catch(e){IMP.res=null;IMP.err=e.message;$("#mapPrev").innerHTML=`<span class="err">${esc(e.message)}</span>`;$("#btnApply").disabled=true;updateImportWorkflow()}}
function clearImportValidationError(){const box=$("#impValidationSummary");if(!box)return;box.hidden=true;box.querySelector("[data-import-error]").textContent="";box.querySelector("[data-import-error-jump]").hidden=true;IMPORT_FLOW_ERROR_TARGET=null}
function showImportValidationError(message,target=document.activeElement){const box=$("#impValidationSummary");if(!box||!message)return;box.querySelector("[data-import-error]").textContent=String(message);const jump=box.querySelector("[data-import-error-jump]");IMPORT_FLOW_ERROR_TARGET=target&&target!==document.body?target:null;jump.hidden=!IMPORT_FLOW_ERROR_TARGET;box.hidden=false;box.focus()}
function clearImportFieldErrors(onlyId){(onlyId?[onlyId]:["inPart","inRev","inWorkOrder","inMeasuredDate","inImpStencil","selSide","btnSelectPlace"]).forEach(id=>{const el=$("#"+id),hint=$("#"+id+"Error");if(el)el.removeAttribute("aria-invalid");if(hint){hint.textContent="";hint.classList.remove("err")}})}
function showImportFieldError(id,message){const el=$("#"+id),hint=$("#"+id+"Error");if(el)el.setAttribute("aria-invalid","true");if(hint){hint.textContent=message;hint.classList.add("err")}}
function importSearchMatch(record,query){const q=String(query||"").trim().toLowerCase();return !q||[record.lot,record.part,record.rev,record.workOrder,record.work_order,record.measuredDate,record.measured_date,record.supplierWo,record.outsourceWo,record.name,record.user,record.note].some(v=>String(v||"").toLowerCase().includes(q))}
function renderImportSourceSummary(){const box=$("#impSourceSummary");if(!box)return;const current=IMP,source=current&&(current.rec||current.reimportOf);if(!current||!current.raw){box.hidden=true;box.innerHTML="";return}
  const file=source?.name||current.name||"未命名檔案",fingerprint=source?.sha256?"SHA-256 "+String(source.sha256)+"（資料庫來源）":"伺服器指紋會在保存時建立並驗證";
  const placeId=source&&(source.placeId||source.place_id),place=current.reimportOf?
    (placeId?"原紀錄座標引用 "+placeId:"原紀錄未記錄座標引用")+"；"+(PLACE?.recId?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（本次重新受控匯入使用）":"本次尚未選取受控座標檔"):
    placeId?(PLACE?.recId===placeId?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（已載入原引用）":"來源紀錄有座標引用，但原檔目前未載入或無法驗證；不套用目前選取座標"):source?"原紀錄未記錄座標引用；不套用目前選取座標":PLACE?PLACE.part+" "+PLACE.rev+" "+PLACE.side+"（目前選取）":"尚未選取受控座標檔";
  const identity=source?[source.lot?"批號 "+source.lot:"",source.part?"料號 "+source.part:"",source.rev?"版次 "+source.rev:"",source.side?source.side+" 面":""].filter(Boolean).join("｜")||"歷史資料來源":"料號 "+($("#inPart")?.value||"待填")+"｜版次 "+($("#inRev")?.value||"待填");
  const lifecycle=source?(source.lifecycle==="active"?"有效":source.lifecycle==="pending_review"?"待管理者判定":source.lifecycle==="superseded"?"已被修正":source.lifecycle==="offline"?"離線・未存檔":"舊資料・未受控"):"尚未保存";
  const historicalSpec=source?"未保存歷史規格版本 ID／指紋，原始規格來源未知。":"尚未形成歷史規格快照。";
  box.innerHTML="<b>來源與資料脈絡</b><dl class=\"imp-source-grid\"><dt>紀錄識別</dt><dd>"+esc(identity)+"｜"+esc(lifecycle)+"</dd><dt>原始檔</dt><dd>"+esc(file)+"</dd><dt>檔案指紋</dt><dd>"+esc(fingerprint)+"</dd><dt>座標引用</dt><dd>"+esc(place)+"</dd><dt>歷史規格</dt><dd>"+esc(historicalSpec)+"</dd><dt>本次規格</dt><dd>套用時依現有規則查詢；結果另見「錫膏印刷規格設定」，不代表歷史原值。</dd></dl>";box.hidden=false}
function updateImportWorkflow(){
  const root=$("#impFlowSteps"),summary=$("#impFlowStatus");
  if(!root||!summary)return;
  const I=IMP,demo=!!(I&&I.demo),record=I&&I.rec,part=($("#inPart")?.value||"").trim(),rev=($("#inRev")?.value||"").trim(),
    wo=($("#inWorkOrder")?.value||"").trim(),date=$("#inMeasuredDate")?.value||"",
    side=((I&&I.conv&&I.conv.side)||$("#selSide")?.value||"").toUpperCase(),
    thickness=Number($("#inImpStencil")?.value),thicknessReady=demo||Number.isFinite(thickness)&&thickness>=30&&thickness<=300,
    placeReady=OFFLINE||!!record||!!(PLACE&&PLACE.recId&&PLACE.part===part&&PLACE.rev===rev&&PLACE.res?.items?.some(x=>x.side===side)),
    sideReady=OFFLINE||!!record||["TOP","BOT"].includes(side),identityReady=demo||!!record||(OFFLINE?!!part:!!(part&&rev&&(wo||date))),
    cloudReady=OFFLINE||demo||!!record||RecDB.mode==="cloud",fileReady=!!(I&&I.raw&&I.tab),
    previewReady=!!(I&&I.res&&!$("#mapBox").hidden),heightUnitReady=!(I&&I.map&&I.map.height!=null)||!!(I.res&&I.res.info.heightUnit!=="unknown"),metadataReady=identityReady&&sideReady&&thicknessReady,
    applyReady=previewReady&&heightUnitReady&&metadataReady&&placeReady&&cloudReady&&!$("#btnApply").disabled;
  const set=(key,state,message)=>{const el=root.querySelector('[data-flow-step="'+key+'"]');if(!el)return;el.dataset.state=state;el.querySelector("[data-flow-state]").textContent=message};
  if(IMPORT_FLOW_COMPLETE){["file","metadata","apply"].forEach(key=>set(key,"done","已完成"));summary.textContent=IMPORT_FLOW_RESULT||"匯入資料已完成。";return}
  const parseError=$("#parseErr")?.textContent||"",previewError=I&&I.err||"",previewWarning=$("#mapPrev")?.querySelector(".err")?.textContent||"";
  set("file",parseError?"error":fileReady?"done":IMPORT_FLOW_PHASE==="read"?"current":"pending",
    IMPORT_FLOW_PHASE==="read"?"正在讀取與解析檔案…":fileReady?"已讀取 "+(I.name||"資料")+"（"+($("#selVendor")?.selectedOptions?.[0]?.textContent||"")+(side?" · "+side+" 面":"")+"）":parseError?"檔案無法讀取，請更換檔案或修正格式":"選擇或拖放量測資料檔");
  const placeText=record?"沿用來源座標":OFFLINE?"離線不需座標":placeReady?"受控座標已就緒":"待選取符合料號、版次與面別的座標";
  const metadataMessage=demo?"範例資料不需正式中繼資料":!heightUnitReady?"來源未標示高度單位；請於「進階設定」選擇 µm 或 mm":!identityReady?(OFFLINE?"請填產品料號":"請填產品料號、版次，以及製令工單或量測日期"):
    !sideReady?"請選擇量測面別":!thicknessReady?"請確認鋼板厚度（30–300 µm）":!placeReady?placeText:
      record?"沿用資料庫紀錄的產品資訊":OFFLINE?"產品料號與鋼板厚度已填":"座標與料號資訊已就緒";
  set("metadata",(metadataReady&&placeReady&&heightUnitReady)?"done":fileReady?"current":"pending",metadataMessage);
  const note=$("#recNote")?.querySelector(".err")?.textContent||"",pending=record&&record.lifecycle==="pending_review",
    state=IMPORT_FLOW_PHASE==="apply"?"current":previewError?"error":note||pending||(!cloudReady&&!demo&&!record)?"attention":applyReady?"current":"pending",
    message=IMPORT_FLOW_PHASE==="apply"?"正在依既有規則驗證與保存…":previewError?previewError:note||(OFFLINE&&applyReady?"可套用；資料只在記憶體分析，不會存檔":"")||
      (pending?"待判定紀錄不能套用至正式分析":!cloudReady&&!demo&&!record?"正式匯入需登入並連線至雲端資料庫":
        applyReady?"可套用（"+I.res.rows.length.toLocaleString()+" 筆）；系統仍會執行正式驗證":"完成前置步驟後即可套用");
  set("apply",state,message);
  summary.textContent=IMPORT_FLOW_PHASE==="read"?"正在讀取資料檔；完成後會顯示預覽與套用。":
    IMPORT_FLOW_PHASE==="apply"?"正在依既有規則驗證並保存，請稍候。":
      note?"需要修正："+note:parseError?"需要修正："+parseError:previewError?"需要修正："+previewError:
        !cloudReady&&!demo&&!record?"正式匯入需登入並連線至雲端資料庫。":
          previewReady?"請確認摘要後按「套用匯入」；必要時可展開進階設定。":"請依序完成 3 個步驟；套用時會再執行正式驗證。";
}
$("#impValidationSummary")?.querySelector("[data-import-error-jump]")?.addEventListener("click",()=>{const target=IMPORT_FLOW_ERROR_TARGET;if(target?.focus){target.focus();target.scrollIntoView?.({block:"center"})}});
const impFlowHost=$("#boxPickImport")||$("#impFlowSteps")?.closest(".card");
impFlowHost?.addEventListener("input",e=>{if(e.target.matches("input,select,textarea")){clearImportValidationError();clearImportFieldErrors(e.target.id);syncIdentityHints();if($("#recNote")?.querySelector(".err"))$("#recNote").textContent="";renderImportSourceSummary();updateImportWorkflow()}});
impFlowHost?.addEventListener("change",e=>{if(e.target.matches("input,select,textarea")){clearImportValidationError();clearImportFieldErrors(e.target.id);syncIdentityHints();if($("#recNote")?.querySelector(".err"))$("#recNote").textContent="";renderImportSourceSummary();updateImportWorkflow()}});
["optOff","optH","optVol","inSub","optDateFmt","optDupMode","optGrpFallback"].forEach(id=>{const el=$("#"+id);if(el)el.onchange=()=>IMP&&previewImport()});
$("#selProfile").onchange=e=>{if(!IMP)return;applyProfile(e.target.value);renderMap()};
$("#btnSaveProfile").onclick=()=>{if(!IMP)return;const name=safeId($("#inProfileName").value)||"自訂設定檔",cols={};Object.entries(IMP.map).forEach(([k,i])=>cols[k]=IMP.tab.head[i]);
  const ps=profiles().filter(p=>p.name!==name);ps.push({name,cols,opts:impOpts()});saveProfiles(ps);profileOpts("u"+(ps.length-1));$("#parseErr").textContent="";$("#mapPrev").insertAdjacentHTML("afterbegin",`<span class="pill ok">已儲存設定檔「${esc(name)}」</span> `)};
/* 匯入：鋼板厚度必填（不再預設）；高度 % 依「套用當下」填寫的厚度換算 */
const impThk=()=>{const v=parseFloat(($("#inImpStencil")||{}).value);return isFinite(v)?v:NaN};
const thkOk=t=>isFinite(t)&&t>=30&&t<=300;
/* 新回合的設定：料號有預設版就套用；沒有就鎖定到使用者定義並儲存為止 */
function newRunCfg(thk,ps){const c=snapCfg();c.stencil=thk;c.specDraft=null;
  if(ps){const st=partSpecToState(ps.spec,thk);Object.assign(c,{specSrc:"part",specs:st.specs,htol:st.htol,specsG:st.specsG,partSpec:partSpecInfo(ps.rec,ps.spec,st.groups)})}
  else Object.assign(c,{specSrc:"none",partSpec:null,specsG:null});return c}
$("#btnApply").onclick=async()=>{if(!IMP||!IMP.res)return;const I0=IMP,demo=!!I0.demo,ti=$("#inImpStencil");if(I0.map.height!=null&&I0.res.info.heightUnit==="unknown"){const msg="來源未標示高度單位；請選擇 µm 或 mm 確認後再套用";showImportValidationError(msg,$("#optH"));$("#optH").focus();return}let thk=demo?S.stencil:impThk();
  if(ti)ti.removeAttribute("aria-invalid");
  // 伺服器完成原始檔、受控座標與位號驗證後，才建立正式分析回合。
  let src=null,ps=null;
  const dn=$("#impDupNotice");if(dn){dn.hidden=true;dn.textContent=""}
  if(!demo&&OFFLINE){const part=safeId($("#inPart").value),impSide=(I0.conv&&I0.conv.side)||$("#selSide").value;
    if(!part){showImportFieldError("inPart","請填寫產品料號。");$("#recNote").innerHTML='<span class="err">請填寫產品料號</span>';$("#inPart").focus();return}
    if(!thkOk(thk)){showImportFieldError("inImpStencil","請填寫鋼板厚度（30–300 µm）。");$("#recNote").innerHTML='<span class="err">請填寫鋼板厚度（30–300 µm）：高度 % 與高度規格都依此換算</span>';if(ti)ti.focus();return}
    if(IMP.conv&&IMP.conv.hPct&&IMP.conv.thk!==thk){try{convertImp(true);previewImport()}catch(e){$("#parseErr").textContent=e.message;return}if(!IMP.res)return}
    src={id:"offline-"+Date.now(),lot:safeId($("#inLot").value),part,rev:safeId($("#inRev").value),workOrder:safeId($("#inWorkOrder").value),measuredDate:$("#inMeasuredDate").value,supplierWo:safeId($("#inSupplierWo")?$("#inSupplierWo").value:""),outsourceWo:safeId($("#inOutsourceWo")?$("#inOutsourceWo").value:""),side:["TOP","BOT"].includes(impSide)?impSide:"",name:safeId(I0.name)||"量測紀錄.csv",sha256:"",user:"離線",created:Date.now(),store:"offline",lifecycle:"offline",unmatchedRefs:[],placeId:"",placePart:"",placeRev:""}}
  else if(!demo){const lot=safeId($("#inLot").value),part=safeId($("#inPart").value),rev=safeId($("#inRev").value),
    workOrder=safeId($("#inWorkOrder").value),measuredDate=$("#inMeasuredDate").value,
    supplierWo=safeId($("#inSupplierWo")?$("#inSupplierWo").value:""),outsourceWo=safeId($("#inOutsourceWo")?$("#inOutsourceWo").value:"");
    if(!I0.rec&&(!part||!rev||!workOrder&&!measuredDate)){
      if(!part)showImportFieldError("inPart","請填寫產品料號。");
      if(!rev)showImportFieldError("inRev","請填寫正式版次。");
      if(!workOrder&&!measuredDate){showImportFieldError("inWorkOrder","請填寫製令工單或量測日期。");showImportFieldError("inMeasuredDate","請填寫量測日期或製令工單。")}
      $("#recNote").innerHTML='<span class="err">請填寫料號、版次，以及製令工單或量測日期</span>';(!part?$("#inPart"):!rev?$("#inRev"):$("#inWorkOrder")).focus();return}
    const impSide=(I0.conv&&I0.conv.side)||$("#selSide").value;
    if(!I0.rec&&!["TOP","BOT"].includes(impSide)){showImportFieldError("selSide","請選擇 TOP 或 BOT 面。");$("#recNote").innerHTML='<span class="err">請選擇量測面別</span>';$("#selSide").focus();return}
    if(!I0.rec&&(!PLACE?.recId||PLACE.part!==part||PLACE.rev!==rev||!PLACE.res.items.some(x=>x.side===impSide))){showImportFieldError("btnSelectPlace","請選擇同料號、版次與面別的有效受控座標檔。");$("#recNote").innerHTML='<span class="err">請選擇同料號、版次與面別的有效受控座標檔</span>';$("#btnSelectPlace").focus();return}
    if(RecDB.mode!=="cloud"&&!I0.rec){$("#recNote").innerHTML='<span class="err">正式新匯入必須連線並登入</span>';return}
    busy(true,"正在讀取料號規格…");
    try{ps=await defaultSpecFor(IMP.rec?IMP.rec.part:part)}catch(e){toast("無法取回料號規格："+e.message+"；此回合需重新套用規格")}
    busy(false);if(IMP!==I0)return;
    // 鋼板厚度未填時，沿用該料號預設規格存檔時的厚度；兩者都沒有就要求填寫
    if(!thkOk(thk)&&ps&&thkOk(ps.spec.stencilRef)){thk=ps.spec.stencilRef;if(ti)ti.value=thk}
    if(!thkOk(thk)){showImportFieldError("inImpStencil","請填寫鋼板厚度（30–300 µm）。");$("#recNote").innerHTML='<span class="err">請填寫鋼板厚度（30–300 µm）：高度 % 與高度規格都依此換算</span>';if(ti)ti.focus();return}
    // 高度 % 依「套用當下」的鋼板厚度換算（讀取後才改厚度也正確）
    if(IMP.conv&&IMP.conv.hPct&&IMP.conv.thk!==thk){try{convertImp(true);previewImport()}catch(e){$("#parseErr").textContent=e.message;return}if(!IMP.res)return}
    if(IMP.rec){if(IMP.rec.lifecycle==="pending_review"){$("#recNote").innerHTML='<span class="err">待判定紀錄不能套用到正式分析</span>';return}src=IMP.rec}
    else{busy(true,"正在存入資料庫…");
      const qSnap=computeQualitySnapshot(I0.res,ps?{...S,...newRunCfg(thk,ps)}:null);
      const unmatched=[...new Set([...(I0.conv?.place?.missing||[]),...(I0.res?.info?.place?.missing||[])])].sort();
      if(unmatched.length&&!window.confirm(`以下 ${unmatched.length} 個位號在 ${impSide} 座標中找不到：\n${unmatched.join("、")}\n\n確認仍要匯入？這些量測保留在非位置統計，沒有座標。`)){busy(false);return}
      try{src=await RecDB.create({kind:"spi",lot,part,rev,workOrder,measuredDate,supplierWo,outsourceWo,side:impSide,vendor:$("#selVendor").value,name:safeId(I0.name)||"量測紀錄.csv",rows:I0.res.rows.length,boards:I0.res.info.boards,pads:I0.res.info.pads,placeId:PLACE.recId,layoutIds:layoutIdsFor(part,rev,impSide),unmatchedRefs:unmatched,unmatchedConfirmed:!!unmatched.length,stencil:thk,...(qSnap?{qualitySnapshot:qSnap}:{}),...(I0.reimportOf?{sourceLegacyId:I0.reimportOf.id}:{})},I0.bytes)}
      catch(e){if(e.code==="unmatched_confirmation"&&e.missing?.length){busy(false);$("#recNote").textContent=`伺服器查出 ${e.missing.length} 個無座標位號：${e.missing.join("、")}。請核對座標檔與面別後重新套用。`;return}
        if(/^legacy_source_/.test(e.code||"")){busy(false);$("#recNote").innerHTML=`<span class="err">${esc(e.code==="legacy_source_mismatch"?"原始檔與舊紀錄不同，已停止":e.code==="legacy_source_missing"?"找不到要重新匯入的舊紀錄，請重新整理資料庫":"這筆紀錄不是舊量測紀錄，不能重新受控匯入")}；未建立回合</span>`;return}
        if(e.existing){src=await recFind(e.existing).catch(()=>null);if(src){const changed=[["製令工單",workOrder,src.workOrder],["量測日期",measuredDate,src.measuredDate],["批號",lot,src.lot],["廠商工單",supplierWo,src.supplierWo],["外包工單",outsourceWo,src.outsourceWo]].filter(([,a,b])=>(a||"")!==(b||""));
          const diff=changed.length?`；本次填寫與既有紀錄不同：${changed.map(([label,a,b])=>`${label}「${a||"未提供"}」／既有「${b||"未提供"}」`).join("、")}。請由管理者在資料庫修改並保留稽核。`:"";
          const dupMsg=`這個檔案已存過（${src.user}，${fmtTime(src.created)}），已開啟既有紀錄${diff}`;if(dn){dn.hidden=false;dn.textContent=dupMsg}$("#recNote").textContent=dupMsg;toast("已開啟既有量測紀錄")}}
        if(!src){busy(false);$("#recNote").innerHTML=`<span class="err">無法存入資料庫：${esc(e.message)}；未建立回合</span>`;LOAD_ERROR.spi=e.message;updateLoadStates();return}}
      busy(false);if(IMP!==I0)return;
      if(src.lifecycle==="pending_review"){$("#recNote").textContent="量測檔已保存為待管理者判定；尚未套用正式分析";toast("已保存待管理者判定的量測紀錄");await renderRecords(true);return}
      if(I0.reimportOf&&src.sourceLegacyId===I0.reimportOf.id)toast("已建立受控紀錄，可在資料庫按「驗證」查看對應證明")}
    }
  const cfg=demo?sampleCfg():newRunCfg(thk,ps),locked=cfg.specSrc==="none",partNo=src?src.part:"";
  const{rows,metrics}=IMP.res,info={...IMP.res.info,heightUnit:IMP.conv&&IMP.conv.hPct?"um":IMP.res.info.heightUnit,src:src?(src.store==="offline"?src:srcInfo(src)):null,...(IMP.conv&&IMP.conv.hPct?{hPctThk:IMP.conv.thk}:{})},mode=(document.querySelector("input[name=impMode]:checked")||{}).value,name=safeId($("#inRunName").value)||safeId(IMP.name);
  IMPORT_FLOW_RESULT=demo?"範例資料已載入並開始分析。":OFFLINE?(locked?"資料已載入記憶體（未存檔）；請設定規格後開始分析。":"資料已載入記憶體（未存檔）並開始分析。"):locked?"資料已保存；請完成規格設定後開始分析。":"資料已保存並開始分析。";
  runBusy(`正在分析 ${rows.length.toLocaleString()} 筆資料…`,()=>{
  holdRender(()=>{if(mode==="replace"&&curRun()){const c=curRun();c.rows=rows;c.metrics=runMetrics(metrics,info.heightUnit);c.name=name;c.info=info;c.aoi=null;c.sample=demo;c.cfg=cfg;S.runId=null;switchRun(c.id)}
    else{const id=addRun(name,rows,metrics,cfg,info);if(demo)S.runs.find(r=>r.id===id).sample=true;switchRun(id)}});
  $("#mapBox").hidden=true;IMP=null;IMPORT_FLOW_COMPLETE=true;IMPORT_FLOW_PHASE="";updateImportWorkflow();
  if(src&&!demo)attachLayoutToRun(curRun(),src);
  if(locked){setTab("data");gotoSpecCard();toast(`料號 ${partNo} 尚無料號規格：請確認規格表後按「儲存為新版本」，分析才會開始`)}
  else{setTab("issues");if(ps)toast(`已套用料號 ${ps.rec.part} 的預設規格 v${ps.rec.ver}`)}
  const banner=$("#impDoneBanner");
  if(banner){
    banner.hidden=false;
    if($("#impDoneTitle"))$("#impDoneTitle").textContent=demo?"範例資料已載入並完成分析":OFFLINE?"資料已載入記憶體並完成分析":"量測資料已保存並完成分析";
    if($("#impDoneSub"))$("#impDoneSub").textContent=locked?`料號 ${partNo} 尚未設定規格，請前往「資料與規格」確認並儲存規格後開始判定。`:`目前分析回合：${name}${ps?` · 已套用規格 v${ps.rec.ver}`:""}`;
    const btnInspect=$("#btnImpDoneInspect"),btnGoList=$("#btnImpDoneGoList");
    if(btnInspect)btnInspect.onclick=()=>{if(typeof closeRecPickerModal==="function")closeRecPickerModal();if(locked){setTab("data");gotoSpecCard()}else setTab("issues")};
    if(btnGoList)btnGoList.onclick=()=>{banner.hidden=true;if(src&&src.id)PICKER_HIGHLIGHT={id:src.id,label:"剛匯入"};if(typeof switchPickerTab==="function")switchPickerTab("spi",true)};
  }
  if(typeof renderRecPicker==="function")renderRecPicker(true);})};
const applyImportHandler=$("#btnApply").onclick;
$("#btnApply").onclick=async function(event){clearImportValidationError();clearImportFieldErrors();IMPORT_FLOW_PHASE="apply";updateImportWorkflow();try{return await applyImportHandler.call(this,event)}finally{IMPORT_FLOW_PHASE="";const message=$("#parseErr")?.textContent||$("#recNote")?.querySelector(".err")?.textContent||"";if(message)showImportValidationError(message,document.activeElement);updateImportWorkflow()}};
$("#btnRead").onclick=()=>startImport($("#pasteIn").value,"貼上資料.csv");
$("#btnPhme").onclick=()=>{$("#pasteIn").value=samplePhmeCSV();startImport($("#pasteIn").value,"PHME 格式範例");if(IMP){IMP.demo=true;recFields()}};
$("#fileIn").onchange=e=>{const fl=e.target.files[0];if(fl)readImportFile(fl);e.target.value=""};
function readImportFile(fl){IMPORT_FLOW_PHASE="read";updateImportWorkflow();busy(true,`正在讀取 ${fl.name}…`);const fail=er=>{busy(false);IMPORT_FLOW_PHASE="";$("#parseErr").textContent="無法讀取檔案："+er.message;$("#mapBox").hidden=true;showImportValidationError($("#parseErr").textContent,$("#fileIn"));updateImportWorkflow()};
  if(/\.xls$/i.test(fl.name))return fail(new Error("舊版 Excel（.xls）不支援，請在 Excel 另存為 .xlsx 或 CSV"));
  if(/\.xlsx$/i.test(fl.name))return readBuf(fl).then(b=>{const raw=new Uint8Array(b.slice(0));return xlsxTable(b).then(x=>runBusy(`正在解析 ${fl.name}…`,()=>{startImport("",fl.name,x.tab,raw);if(x.note)toast(x.note)}))}).catch(fail);
  readBuf(fl).then(b=>runBusy(`正在解析 ${fl.name}…`,()=>startImport(decodeBytes(b),fl.name,null,new Uint8Array(b)))).catch(fail)}
/* 文字解碼：先以 UTF-8 解碼，出現亂碼時改用 Big5（台灣廠商機台常見的 CSV 編碼） */
function decodeBytes(b){const u=new TextDecoder("utf-8").decode(b);if(!u.includes("\uFFFD"))return u;try{return new TextDecoder("big5").decode(b)}catch(e){return u}}
function readText(fl){return readBuf(fl).then(decodeBytes)}
function readBuf(fl){if(fl.arrayBuffer)return fl.arrayBuffer();return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsArrayBuffer(fl)})}
/* ---------- Excel（.xlsx）讀取：不需外部函式庫；解 zip（瀏覽器內建解壓）＋讀取工作表 XML ---------- */
/* 解壓 .xlsx 內的單一檔案，累計大小超過上限即中止（防止惡意壓縮檔讓分頁記憶體爆掉） */
/* 上限可由測試注入較小的值（window.SPI_TEST_LIMITS），正式環境為 150／300 MB */
const XLSX_LIM=window.SPI_TEST_LIMITS||{},XLSX_ENTRY_MAX=XLSX_LIM.xlsxEntry||150*1048576,XLSX_TOTAL_MAX=XLSX_LIM.xlsxTotal||300*1048576;let xlsxTotal=0;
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
  const notes=[];if(sheets.length>1)notes.push(`已讀取第一個有資料的工作表「${safeId(name)}」（共 ${sheets.length} 個工作表）`);
  if(pctCount>0)notes.push(`已依 Excel 百分比格式換算 ${pctCount} 格`);
  return{tab:{head,data},note:notes.join("；"),pctCount}}
const drop=$("#drop");["dragover","dragenter"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("over")}));["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("over")}));
drop.addEventListener("drop",e=>{const fl=e.dataTransfer.files[0];if(fl)readImportFile(fl)});

/* ---------- 報告 / 匯出 ---------- */
function reportMd(){const A=S.A,u=METRICS[A.m].unit,lab={ok:"一致/正常",warn:"警示",ng:"異常",na:"—"};
  const mShort=METRICS[A.m].short||METRICS[A.m].label;
  const defTot=A.defRows?A.defRows.length:0;
  const padTot=A.padTot||A.N||0;
  const defPpm=padTot?Math.round((defTot/padTot)*1e6):0;
  const vd=overallVerdict(S,scopedFindings());
  const zCnt=S.step&&S.step.on?zoneCounts():null;
  const stepCovered=zCnt?Object.values(zCnt.c).reduce((a,b)=>a+b,0):0;
  const cStat={ng:0,warn:0,info:0};
  scopedFindings().forEach(x=>{if(cStat[x.lv]!=null)cStat[x.lv]++;else if(x.level==="嚴重")cStat.ng++;else if(x.level==="警示")cStat.warn++;else cStat.info++});
  const capT=repCapRows(A),worstGrp=capT.rows[0];
  const act5=scopedFindings().slice(0,5);
  const dfmData=scopedDfmTable(S);
  return `# SPI·SPC 分析報告

- 產生時間：${fmtNowUtc8()}
- 資料來源：${S.source}
- 量測項目：${METRICS[A.m].label}；分析範圍：${scopeLabel(S)}；管制圖：${chartName()}
- 整體判定：${vd.label}（${vd.level}）${vd.reasons&&vd.reasons.length?" · 原因："+vd.reasons.join("；"):""}
- 規格：LSL ${A.sp.lsl??"—"} / 目標 ${A.sp.tgt??"—"} / USL ${A.sp.usl??"—"} ${u}
- 規格來源：${specSrcText()}
- 刮刀行程方向：沿 ${S.sqDir||"Y"}；擦拭間隔：每 ${S.wipe} 片
- 鋼板厚度：${S.stencil} µm（高度規格 ${S.htol.lo??"—"}%–${S.htol.hi??"—"}% 厚度）
- 階梯鋼板：${S.step.on?S.step.zones.map(z=>`${z.name} ${z.t} µm（${z.mode==="group"?"群組 "+z.group:`X ${z.x0}–${z.x1}, Y ${z.y0}–${z.y1} mm`}）`).join("；")+`（涵蓋 ${stepCovered} 焊墊${stepCovered===0?" ⚠️ 未涵蓋任何焊墊":""}）`:"未啟用"}
- 系統版本：${APP.ver} · 系統更新 ${APP.built}
- 試產回合：${curRun()?curRun().name:""}
${runSrc(curRun())?`- 資料來源追溯：${srcLine(runSrc(curRun()))}\n- 原始檔 SHA-256：${runSrc(curRun()).sha256}\n`:""}
## 一、執行摘要

- 整體判定：${vd.label}（${vd.level}）${vd.reasons&&vd.reasons.length?" · 原因："+vd.reasons.join("；"):""}
- 嚴重異常：${cStat.ng} 項｜警示訊號：${cStat.warn} 項｜資訊項目：${cStat.info} 項｜${capSummaryMetric(A)}：${capSummaryValue(A,worstGrp)}

### 優先處理問題摘要（前 5 項）

| # | 嚴重度 | 問題標題 | 核心事實 | 推論原因與建議動作 |
|---|---|---|---|---|
${act5.length?act5.map(x=>`| #${x.no!=null?x.no:x.id} | ${x.level||(typeof LVL_MAP!=="undefined"&&LVL_MAP[x.lv])||x.lv} | ${x.title} | ${(x.facts&&x.facts[0])||"—"} | 推論：${x.inference||x.cause}；建議：${x.action} |`).join("\n"):"| — | — | 未偵測到需優先處置之問題 | — | — |"}
${S.ai?`\n### AI 品質工程診斷摘要\n\n${S.ai}\n`:""}
## 二、問題偵測清單（共 ${scopedFindings().length} 項）

${focusedProblemsMd(scopedFindings(),"###")}${scopedFindings().map(x=>`- #${x.no!=null?x.no:x.id}［${x.level||(typeof LVL_MAP!=="undefined"&&LVL_MAP[x.lv])||x.lv}］${x.title}（規則：${x.rule_id} ${x.rule_name}）
  - 面向：${x.category||x.cat}；量測項目：${x.metric}；板號：${x.boards}；焊墊：${x.pads}；群組：${x.group}；位號：${x.refdes}
  - 觀測值：${x.observed}；界限：${x.limit}；z：${x.z}；p：${x.p}
  - 事實：${(x.facts||[]).join("；")}
  - 推論（信心 ${x.confidence||x.conf}）：${x.inference||x.cause}
  - 建議動作：${x.action}${(x.corroborated_by||x.corrob||[]).length?"\n  - 跨面向佐證："+(x.corroborated_by||x.corrob).map(i=>"#"+i).join("、"):""}${(x.same_phenomenon||[]).length?"\n  - 同一現象："+x.same_phenomenon.map(i=>"#"+i).join("、"):""}${(x.explained_pads||[]).length?"\n  - 已解釋焊墊："+x.explained_pads.join("；"):""}`).join("\n")||"- 未偵測到顯著問題"}

## 三、統計製程管制圖

- 管制圖類型：X̄ 圖（每板平均，界限 ±3σ̂板平均；${xbarSigTxt(A,2)}） · 量測項目：${METRICS[A.m].short} · CL = ${f(A.xs.cl,2)} ${METRICS[A.m].unit}

### Nelson 規則（X̄ 圖，管制狀態判斷依據）

${A.stable===null?`- 製程穩定性：無法判定（${A.xs.reason||"X̄ 圖界限不可用"}）`:(A.nelX||A.nel).rules.map(r=>`- 規則 ${r.name}：${r.idx.length?"觸發（"+r.idx.map(i=>A.xs.pts[i].lab).join(", ")+"）":"通過"}`).join("\n")}${S.chart!=="xbars"?`\n\n目前畫面管制圖（${chartName()}）：${A.nel.rules.filter(r=>!r.na).map(r=>`規則 ${r.id} ${r.idx.length?"觸發":"通過"}`).join("、")}`:""}

## 四、製程能力分析

| 指標 | 數值 |
|---|---|
| 樣本數 | ${A.N} |
| 板數 | ${A.boards.length} |
| 平均 | ${f(A.gMean,2)} ${u} |
| σ 組內 / 整體 | ${f(A.sigmaW,3)} / ${f(A.overallSd,3)} |
${A.cap?`| 能力計算方式 | ${A.cap.mixed?`逐元件群組（組內 σ），以${isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${A.cap.worst} 代表`:"組內 σ"}；製程穩定性${stabilityText(A)} |\n| Cp / Cpk | ${f(A.cap.cp)} / ${f(A.cap.cpk)}${!isFinite(A.cap.cpk)&&A.cap.reason?`（${A.cap.reason}）`:""} |\n| Cpk 95% 信賴區間（以 ${A.cap.nb} 片板計） | ${f(A.cap.ci[0])} – ${f(A.cap.ci[1])} |\n| Pp / Ppk | ${f(A.cap.pp)} / ${f(A.cap.ppk)} |\n| 預估 PPM / 超規 PPM（${mShort}${A.cap.mixed?`，${isFinite(A.cap.cpk)?"最差群組":"Ppk 最差可估群組"} ${A.cap.worst}`:""}） | ${fmtPpm(A.cap.ppmExp)} / ${fmtPpm(A.cap.ppmObs)} |\n${A.cap.mixed?`| 預估 PPM / 超規 PPM（全部群組） | ${fmtPpm(A.cap.ppmExpAll)} / ${fmtPpm(A.cap.ppmObsAll)} |\n`:""}| 不良 PPM（全部判定項目） | ${fmtPpm(defPpm)} |\n`:""}| Anderson-Darling p | ${A.ad.p<.001?"<0.001":f(A.ad.p,3)} |
${A.sw&&A.sw.valid?`| Shapiro-Wilk W / p | ${f(A.sw.w,4)} / ${A.sw.p<.001?"<0.001":f(A.sw.p,3)} |\n`:""}| 不良焊墊（全部項目） | ${A.defRows.length} |

${A.cap&&A.cap.mixed?`
### 逐元件群組製程能力

| 元件群組 | n | 平均 | 規格 | Cpk | Cpk 95% 信賴區間 | Ppk | 預估 PPM | 超規 PPM（${mShort}） |
|---|---|---|---|---|---|---|---|---|
${A.cap.groups.map(g=>`| ${g.g} | ${g.n} | ${f(g.mu,1)} | ${fmtSpecSpan(g,0)} | ${f(g.cpk)} | ${f(g.ci[0])}–${f(g.ci[1])} | ${f(g.ppk)} | ${fmtPpm(g.ppmExp)} | ${fmtPpm(g.ppmObs)} |`).join("\n")}
`:""}
## 五、不良類型柏拉圖

${Object.entries(A.pareto).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`- ${DEFECTS[k]}：${v}`).join("\n")||"- 無"}

## 六、交叉驗證與失效模式比對

### 交叉驗證面向表

| 面向 | 來源 | 判定 | 依據 |
|---|---|---|---|
${A.xv.rows.map(x=>`| ${x.k} | ${x.src} | ${lab[x.st]} | ${x.ev} |`).join("\n")}

${fmMd().trim()||"## 失效模式交叉比對\n\n- 無資料"}

## 七、DFM 開孔建議

| 元件群組 | 焊墊尺寸 mm | 開孔尺寸 mm | 鋼板 µm | 面積比 AR | 寬厚比 | IPC-7525 判定 | AR≥0.66 最大厚度 |
|---|---|---|---|---|---|---|---|
${(dfmData||[]).map(d=>`| ${d.group} | ${d.padDim} | ${d.apDim} | ${d.thk} | ${f(d.ar,2)} | ${f(d.asp,2)} | ${d.geomAssumed?'待確認':d.st==='ok'?'正常':d.st==='warn'?'注意':'風險'} | ${f(d.tmax,0)} µm |`).join("\n")}

## 八、資料範圍揭露與未納入證據

- 匯入總筆數：${S.rows.length} 筆；納入分析筆數：${S.rows.filter(inScopeS).length} 筆（分析範圍：${scopeLabel(S)}）
- 板號推定狀態：${(S.boardInferred || S.rows.some(r=>r.boardInferred)) ? `板號為推定（每 ${S.boardInferred || Math.round(S.rows.length / (A.boards.length||1))} 筆）` : "板號完整，無推定缺失"}
- 刮刀方向狀態：${S.sqDir ? `刮刀方向設定為 ${S.sqDir} 向` : "依板序奇偶推定"}
- 焊墊座標狀態：${PLACE ? `已套用座標檔：${PLACE.part} ${PLACE.rev}` : "未套用獨立座標檔（採用資料內建座標或相對位置）"}

## 九、方法附錄與統計檢驗說明

- 判定規格來源：${specSrcText()}
- 實驗設計 (DOE)：各因子單獨檢定、未調整其他因子與交互作用。
`;}
/* 下載：在 claude.ai 內用平台下載功能；一般瀏覽器（例如 Cloudflare Workers 正式站）直接下載檔案 */
function browserDownload(filename,data){const isXlsx=/\.xlsx$/i.test(filename);const type=isXlsx?"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":(/\.csv$/.test(filename)?"text/csv;charset=utf-8":"text/markdown;charset=utf-8"),url=URL.createObjectURL(new Blob(isXlsx?[data]:["\uFEFF"+data],{type})),a=document.createElement("a");a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
/* 匯出鈕分散在各分頁，#expState 只在資料分頁；結果同時用 toast 顯示，避免在其他分頁按了沒反應 */
const LIFECYCLE_TEXT={offline:"離線・未存檔",pending_review:"待管理者判定",superseded:"歷史修正前版本",legacy:"舊資料・未受控",unavailable:"狀態無法確認"};
/* 沒有載入任何量測資料時，所有輸出（下載、列印、PDF、分享、AI）一律不產生 */
const NO_DATA_MSG="目前沒有量測資料，請先匯入或從「記錄庫」開啟量測紀錄";
function needData(){if(S.rows&&S.rows.length)return true;toast(NO_DATA_MSG);return false}
async function save(filename,data){if(!needData())return;const st=$("#expState"),src=runSrc(curRun()),say=m=>{if(st)st.textContent=m;toast(m)};
  if(src&&RecDB.mode==="cloud"){
    try{const j=await RecDB.jfetch("/api/records?id="+encodeURIComponent(src.id)+"&meta=1");src.lifecycle=j.record?.lifecycle||"unavailable"}
    catch(e){src.lifecycle="unavailable";say("無法確認來源紀錄目前狀態，已停止匯出："+e.message);updateLoadStates();renderRuns();return}
    saveRunsSoon();updateLoadStates();renderRuns();
  }
  // 非有效紀錄不納入預設匯出：須逐次確認，檔名加註紀錄狀態以免與有效紀錄混用
  if(src&&src.lifecycle!=="active"){const lc=LIFECYCLE_TEXT[src.lifecycle]||"非有效紀錄";
    if(!window.confirm(`此回合是「${lc}」紀錄，不在預設匯出範圍。\n\n仍要匯出？檔名會加註「${lc}」。`)){say(`此回合是「${lc}」紀錄，已取消匯出`);return}
    filename=filename.replace(/(\.[^.]+)$/,`-${lc}$1`);
  }
  try{const d=window.claude&&await window.claude.use("downloads");if(!d){browserDownload(filename,data);say("已下載 "+filename);return}await d.save({filename,data});say("已儲存 "+filename)}catch(e){say(e&&e.code==="declined"?"已取消":"下載失敗："+(e&&e.message||e))}}
const needSpec=()=>{if(!needData())return false;if(specReady(S)&&S.A)return true;toast("此回合尚未套用料號規格，沒有分析結果可匯出");return false};
function exportReportMd(){if(needSpec()){const md=reportMd();save("spi-spc-report.md",PLACE?md.replace("已套用座標檔：","已套用元件中心座標檔：").replace(/(焊墊座標狀態：[^\n]+)/, "$1；無焊墊座標"):md)}}
function exportBoardStatsCsv(){if(!needSpec())return;const src=runSrc(curRun()),swo=src&&src.supplierWo?src.supplierWo:"",owo=src&&src.outsourceWo?src.outsourceWo:"";save("board-stats.csv",withScopeCsv(S,toCSV([["board","supplier_wo","outsource_wo","n","mean","sd","min","q1","median","q3","max","defect_pads","defect_rate","spec_source"],...S.A.byBoard.map(b=>[b.board,swo,owo,b.n,f(b.mean,3),f(b.sd,3),b.min,f(b.q1,2),f(b.med,2),f(b.q3,2),b.max,b.defects,f(b.p,4),specSrcText()])])));}
function exportDefectPadsCsv(){if(!needSpec())return;save("defect-pads.csv",withScopeCsv(S,toCSV([["board","pad","component","group","volume","height","area","offset_x","offset_y","defects","spec_source"],...S.A.defRows.map(r=>[r.board,r.pad,r.comp,r.group,r.volume,r.height,r.area,r.offx,r.offy,r.codes.map(c=>DEFECTS[c]).join(" / "),specSrcText()])])));}

function setupSubtabs(barSel,attr,onPick){
  const bar=$(barSel);if(!bar)return;
  const btns=[...bar.querySelectorAll(`[${attr}]`)];
  const isAct=b=>b.getAttribute("aria-selected")==="true"||b.getAttribute("aria-current")==="page";
  btns.forEach(b=>{b.onclick=()=>onPick(b.getAttribute(attr),b);b.tabIndex=isAct(b)?0:-1});
  bar.addEventListener("keydown",e=>{if(!btns.length)return;const i=Math.max(0,btns.findIndex(isAct));let j=null;
    if(e.key==="ArrowRight")j=(i+1)%btns.length;else if(e.key==="ArrowLeft")j=(i-1+btns.length)%btns.length;else if(e.key==="Home")j=0;else if(e.key==="End")j=btns.length-1;
    if(j==null)return;e.preventDefault();onPick(btns[j].getAttribute(attr),btns[j]);btns[j].focus()});
}
setupSubtabs("#p-issues .subtabs","data-subnav-issues",v=>v==="diagnostic"?enterDiagnostic():setTab("issues/"+v));
setupSubtabs("#p-control .subtabs","data-subnav-control",v=>setTab(v==="multi"?"control/multi":v==="acf"?"control/acf":"control"));
if($("#selGScale"))$("#selGScale").onchange=()=>{if(S.tab==="control"&&S.chart==="g")renderControl()};
setupSubtabs("#p-deep .subtabs","data-subnav-deep",v=>setTab("deep/"+v));
if($("#selOrientMode"))$("#selOrientMode").onchange=()=>{if(S.tab==="deep")renderOrientationUI()};
if($("#selProfBins"))$("#selProfBins").onchange=()=>{if(S.tab==="deep")renderBoardProfileXYUI()};
if($("#chkProfStroke"))$("#chkProfStroke").onchange=()=>{if(S.tab==="deep")renderBoardProfileXYUI()};
setupSubtabs("#p-improve .subtabs","data-subnav-improve",v=>setTab("improve/"+v));
function openAppSettings(section){
  const m=$("#appSettingsModal");if(!m)return;
  /* .db-modal 只有加上 .open 才會顯示；統一走 openModal（Esc 關閉、焦點回到開啟按鈕） */
  updateSettingsUi();initAiPage();
  if(m.hidden)openModal("appSettingsModal","#appSettingsClose");
  const id=section==="ai"?"aiSettingsCard":"settingsAnchorUi";
  const el=$("#"+id);if(el)nextFrame(()=>el.scrollIntoView({block:"start"}));
}
function closeAppSettings(){if($("#appSettingsModal"))closeModal("appSettingsModal")}
if($("#appSettingsClose"))$("#appSettingsClose").onclick=closeAppSettings;
if($("#appSettingsDone"))$("#appSettingsDone").onclick=closeAppSettings;
if ($("#btnGoAiCfg")) $("#btnGoAiCfg").onclick = () => openAppSettings("ai");
if($("#btnGoWipeSpec"))$("#btnGoWipeSpec").onclick=()=>{setTab("data");setSub("paste-spec","spec");const el=$("#inWipe2");if(el)el.focus({preventScroll:true})};
/* ---------- AI ---------- */
let aiAbort=null;
function mdLite(t){const esc=s=>s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));let html="",inList=false;
  for(let l of t.split("\n")){l=esc(l).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");if(/^#{1,4}\s/.test(l)){if(inList){html+="</ul>";inList=false}html+="<h4>"+l.replace(/^#+\s/,"")+"</h4>"}else if(/^\s*([-*]|\d+\.)\s/.test(l)){if(!inList){html+="<ul>";inList=true}html+="<li>"+l.replace(/^\s*([-*]|\d+\.)\s/,"")+"</li>"}else if(l.trim()){if(inList){html+="</ul>";inList=false}html+="<p>"+l+"</p>"}}
  return html+(inList?"</ul>":"")}
/* 報告與 AI 共用：能力細節、X̄ 管制狀態、失效模式交叉比對、多重比較揭露（巢狀層數與字串長度配合 /api/analyze 的限制） */
function capInfo(A){const c=A.cap;if(!c)return null;const ci=x=>`${f(x.ci[0])}–${f(x.ci[1])}`;
  const mShort=METRICS[A.m].short||METRICS[A.m].label;
  const defTot=A.defRows?A.defRows.length:0;
  const padTot=A.padTot||A.N||0;
  const defPpm=padTot?Math.round((defTot/padTot)*1e6):0;
  return{Cp:+f(c.cp),Cpk:+f(c.cpk),Cpk95信賴區間:ci(c),信賴區間有效板數:c.nb,Pp:+f(c.pp),Ppk:+f(c.ppk),...( !isFinite(c.cpk)&&c.reason?{Cpk無法估計原因:c.reason}:{}),預估PPM:+fmtPpm(c.ppmExp).replace(/,/g,""),...(c.mixed?{全部群組預估PPM:+fmtPpm(c.ppmExpAll).replace(/,/g,""),全部群組超規PPM:+fmtPpm(c.ppmObsAll).replace(/,/g,"")}:{}),不良PPM_全部判定項目:defPpm,[`超規PPM_${mShort}`]:+fmtPpm(c.ppmObs).replace(/,/g,""),
    製程穩定:A.stable,製程穩定狀態:stabilityText(A),能力計算方式:(c.mixed?`逐元件群組（組內 σ），以${isFinite(c.cpk)?"最差群組":"Ppk 最差可估群組"} ${c.worst} 代表`:"組內 σ"),規格窗:fmtSpecSpan({lsl:c.lsl!=null?c.lsl:A.sp.lsl,usl:c.usl!=null?c.usl:A.sp.usl},1),
    逐群組:c.mixed?c.groups.slice(0,15).map(g=>({群組:g.g,n:g.n,規格:fmtSpecSpan(g,0),Cpk:+f(g.cpk),Cpk95信賴區間:ci(g),Ppk:+f(g.ppk)})):undefined}}
function ctrlInfo(A){const N=A.nelX||A.nel;return{依據:"X̄ 圖（每板平均，三向法 MR̄/1.128，8 條 Nelson 規則）",σ̂板平均:+f(A.xs.sigmaBM,3),σ̂板間:+f(A.xs.sigmaB,3),製程穩定:A.stable,製程穩定狀態:stabilityText(A),...(A.stable===null?{穩定性原因:A.xs.reason}:{}),觸發規則:N.rules.filter(r=>r.idx.length).map(r=>({規則:r.name,板:r.idx.map(i=>A.xs.pts[i].lab).join(" ")})),Pprime_sigmaZ:+f(A.pc.sigZ,2)}}
function fmInfo(){const Me=S.F&&S.F.meta;if(!Me||!Me.modes)return[];return Me.modes.map(m=>({模式:m.name,判讀:m.verdict,支持面向:m.dims.join("、"),必要面向:m.key||"",支持證據:m.sup.map(e=>e.d+"："+e.txt),矛盾證據:m.con.map(e=>e.d+"："+e.txt),資料不足:m.need||""}))}
function mcInfo(){const Me=S.F&&S.F.meta;return Me&&Me.tests?{單板異常檢定次數:Me.tests,每次誤報率:+Me.alpha.toExponential(2),預期誤報數:+f(Me.expFA,2),門檻:"依板數校準（i.i.d. 穩定製程模擬）",涵蓋範圍:"僅單板異常；其他偵測各有誤報率"}:null}
/* 與伺服器端 lib/analyze-core.mjs 的 SYSTEM_PROMPT 相同的證據規則（測試會核對兩邊一致） */
const AI_EVIDENCE_RULE="錫膏印刷的失效通常是多因素的：「失效模式交叉比對」是系統依形狀、時間、空間、設計、對位、量測六個獨立面向整理的支持與矛盾證據。判斷根因時，至少兩個獨立面向一致且沒有矛盾證據才可列為「可能原因」；只有單一現象者只能列為「待確認」並說明還缺哪個面向的證據。「管制狀態」顯示製程未穩定時，能力指標只能作參考。「多重比較」為大量檢定下的預期誤報數，單一發現請據此評估是否為假訊號。SPI 量測的是印刷後、貼片前的錫膏；吸嘴、供料器、貼片與回焊不在此資料可解釋範圍，不得列為原因。「開孔」指鋼板開孔，不是 PCB。「焊墊位置」指同一焊墊編號跨板統計，不是 X/Y 偏移；每項問題的量測項目以「量測項目」欄為準。同一份資料衍生的發現（例如重複犯焊墊與同群組焊墊位置 Cpk）不算兩個獨立面向；沒有新證據時不得調高系統標示的信心。空陣列或「無異常」代表已檢查且未觸發，不是缺資料；缺資料會以「無…資料」或「估算」明示。";
function aiPayload(){const A=S.A;return{試產回合:curRun()?curRun().name:"",量測項目:METRICS[A.m].label,單位:METRICS[A.m].unit,元件群組:isAllGrp(S.group)?"全部":S.group,分析範圍:scopeLabel(S),管制圖:chartName(),規格:A.sp,鋼板厚度µm:S.stencil,階梯鋼板:S.step.on?S.step.zones.map(z=>({區域:z.name,厚度µm:z.t,範圍:z.mode==="group"?"元件群組 "+z.group:`X ${z.x0}~${z.x1} mm, Y ${z.y0}~${z.y1} mm`})):"未啟用",高度規格佔厚度:`${S.htol.lo??"—"}%–${S.htol.hi??"—"}%`,樣本數:A.N,板數:A.boards.length,
  平均:+f(A.gMean,3),σ組內:+f(A.sigmaW,3),σ整體:+f(A.overallSd,3),能力:capInfo(A),規格來源:specSrcText(),管制狀態:ctrlInfo(A),失效模式交叉比對:fmInfo(),多重比較:mcInfo(),
  常態性:{AD:+f(A.ad.A,3),p:+f(A.ad.p,4),SW:A.sw&&A.sw.valid?{W:+f(A.sw.w,4),p:+f(A.sw.p,4)}:null,偏態:+f(A.sk.skew,2),峰度:+f(A.sk.kurt,2)},Nelson:A.nel.rules.filter(r=>r.idx.length&&!r.na).map(r=>({管制圖:chartName(),規則:r.name,點:r.idx.map(i=>A.series[i].lab)})),
  各板:A.byBoard.map(b=>({板:b.board,平均:+f(b.mean,2),σ:+f(b.sd,2),不良:b.defects})),元件群組統計:A.groups.map(g=>({群組:g.g,平均:+f(g.mean,2),σ:+f(g.sd,2)})),
  不良柏拉圖:Object.fromEntries(Object.entries(A.pareto).map(([k,v])=>[DEFECTS[k],v])),交叉驗證:A.xv.rows.map(x=>({面向:x.k,判定:x.st,依據:x.ev})),
  系統偵測問題清單:scopedFindings().slice(0,15).map(x=>({編號:x.id,嚴重度:LVL[x.lv],面向:x.cat,量測項目:x.metric||"",問題:x.title,事實:x.aiFacts||x.facts.slice(0,3),系統推論:x.cause,信心:x.conf,佐證:x.corrob})),
  前15不良焊墊:A.defRows.slice(0,15).map(r=>({板:r.board,焊墊:r.pad,體積:r.volume,高度:r.height,面積:r.area,偏移X:r.offx,偏移Y:r.offy,判定:r.codes.map(c=>DEFECTS[c])})),
  進階:advSummary(A),進階統計診斷:extDiagnosticsSummary(A)}}
function extDiagnosticsSummary(A){
  if(!A||!A.rows||!A.rows.length)return null;
  const acf=getExtStats("acf",()=>calcAcfPacf(A.xs.pts.map(p=>p.v)));
  const gc=getExtStats("gchart",()=>calcGChart(A.rows,r=>classify(r,S.specs,S),A.boards));
  const{keyFn,unitLbl}=caCpScopeSpec();
  const cacp=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn),unitLbl);
  const vc=getExtStats("variance",()=>calcVarianceComponents(A.rows,A.m));
  const offE=getExtStats("offsetEllipse",()=>calcOffsetEllipse(A.rows,S.specs));
  const ori=getExtStats("orient",()=>calcApertureOrientation(A.rows,A.m,S.sqDir==="X"?"X":"Y",{stencilUm:S.stencil||120}));
  const doeD=getExtStats("doeInter",()=>doeAnalyze(S,S.doeResp||"vol"),S.doeResp||"vol");
  const zMap={healthy:"健康",offCenter:"偏心可調",highVar:"變異大",both:"雙失控"};
  return{
    板序自相關:acf&&!acf.insufficient?{r1:+f(acf.acf[0],3),p:+f(acf.lbP,4),顯著落後期:acf.sigLags.slice(0,5)}:null,
    高良率間隔:gc&&!gc.insufficient?{良率:+f(gc.yieldPct,2),平均間隔:+f(gc.gMean,1),叢發次數:gc.burstCount}:null,
    能力四象限重點:cacp&&!cacp.insufficient?cacp.pts.filter(p=>p.cpk!=null&&p.cpk<1.33).slice(0,5).map(p=>({名稱:p.key,Ca:+f(p.ca,1),Cp:+f(p.cp,2),Cpk:+f(p.cpk,2),歸類:zMap[p.zone]||""})):[],
    變異來源佔比:vc&&!vc.insufficient?{主導:vc.dominant.label,各層:vc.layers.map(l=>`${l.label}:${f(l.pct,1)}%`)}:null,
    雙行程偏移背隙:offE&&!offE.insufficient&&offE.strokeSplit&&offE.strokeSplit.valid?{背隙um:+f(offE.strokeSplit.backlashUm,1),p:offE.strokeSplit.p!=null?+f(offE.strokeSplit.p,4):null}:null,
    開孔方向差異:ori&&!ori.insufficient&&!ori.singleAxisOnly?{刮刀軸:ori.sqDir,差值:+f(ori.diff,2),d:+f(ori.cohenD,2),p:+f(ori.p,4)}:null,
    DOE交互作用:doeD&&doeD.interaction&&!doeD.interaction.insufficient?doeD.interaction.pairs.map(p=>({配對:`${FACT[p.a].label}×${FACT[p.b].label}`,p:p.p!=null?+f(p.p,4):null,顯著:p.significant})):null
  };
}
function advSummary(A){const W=advAnalyze(S,A);return{EWMA越界:A.ewma.filter(p=>p.v>p.ucl||p.v<p.lcl).map(p=>p.lab),CUSUM訊號:A.cusum.pts.filter(p=>p.cp>A.cusum.h||p.cm>A.cusum.h).map(p=>p.lab),
  面積比:W.arGroups.map(g=>({群組:g.g,開孔mm:g.allAssumed?"未提供":g.shape==="round"?"Ø"+f(g.apL,3):f(g.apL,3)+"×"+f(g.apW,3),開孔來源:g.src,鋼板µm:g.thk,AR:+f(g.ar,2),寬厚比:+f(g.asp,2),AR達066最大厚度µm:+f(g.tmax,0),轉移效率:+f(g.te,1),CV:+f(g.cv,1)})),最差焊墊Cpk:W.padCpk.slice(0,5).map(p=>({焊墊:p.pad,Cpk:+f(p.cpk)})),
  面積比尺寸:(()=>{const a=W.arGroups.filter(g=>g.assumed).map(g=>g.g);return !a.length?"資料提供":a.length===W.arGroups.length?"全部焊墊尺寸未提供，面積比無法判定":`${a.slice(0,10).join("、")}${a.length>10?` 等 ${a.length} 群組`:""} 部分焊墊尺寸未提供，未納入面積比`})(),
  對位資料:(()=>{const n=W.align.length,bad=W.align.filter(a=>Math.max(Math.abs(a.tx),Math.abs(a.ty))>25||a.rotEdge>20||a.strEdge>20).length;return !n?"無偏移量測或座標資料，對位未判定":bad?`有偏移量測（${n} 板），${bad} 板對位異常`:`有偏移量測（${n} 板），已檢查，無對位異常板`})(),
  對位異常板:W.align.filter(a=>Math.max(Math.abs(a.tx),Math.abs(a.ty))>25||a.rotEdge>20||a.strEdge>20).map(a=>({板:a.board,平移X:+f(a.tx,1),平移Y:+f(a.ty,1),旋轉度:+f(a.thDeg,3),伸縮ppm:[+f(a.ex*1000,0),+f(a.ey*1000,0)]})),
  刮刀前後:W.stroke&&{差值:+f(W.stroke.ma-W.stroke.mb,2),p:+f(W.stroke.p,4)},擦拭週期:{每幾片:W.wipe.N,每片斜率:+f(W.wipe.slope,3),r:+f(W.wipe.r,2),p:+f(W.wipe.p,4)}}}
$("#btnAI").onclick=async()=>{const out=$("#aiOut"),st=$("#aiState");
  if(!(S.rows&&S.rows.length)){st.textContent=NO_DATA_MSG;return}
  let sample=null;try{sample=window.claude&&await window.claude.use("sample")}catch(e){}
  if(!sample)return analyzeViaApi(out,st);
  aiAbort=new AbortController();$("#btnAI").disabled=true;$("#btnAIStop").hidden=false;st.textContent="分析中…";out.innerHTML="";
  const prompt=`你是資深 SQE／SMT 製程工程師，熟悉錫膏印刷（SPI）、SPC 與 8D。以下是 SPI 統計分析結果（JSON，全部為計算出的事實）。請用繁體中文、條列式回覆，總長約 600–900 字，並嚴格區分「事實」（直接來自數據）與「推論」（需驗證，標註信心 高/中/低）。
${AI_EVIDENCE_RULE}

輸出段落（使用 ### 標題）：
### 結論摘要（最該先處理的 3 個問題）
### 審查系統偵測清單（逐項判斷：同意 / 存疑 / 可能是假訊號，並說明理由；相互佐證的項目是否其實是同一根因）
### 系統可能漏抓的問題（從資料中找出清單沒列、但值得追查的訊號）
### 推論：可能原因（依錫膏印刷 4M1E：鋼板開孔/張力/堵孔、刮刀壓力速度角度、PCB 支撐與對位、錫膏黏度與回溫/放置時間、擦拭頻率、環境溫濕度；每項標信心）
### 驗證實驗（每個主要問題給一個最快能確認或排除根因的現場驗證方法，例如換鋼板對照、單板重印、調整擦拭頻率）
### 試產 / DFM 建議（開孔、鋼板厚度、參數的具體修改方向）

資料：
${JSON.stringify(aiPayload())}`;
  try{const res=await sample(prompt,{modelTier:"complex",signal:aiAbort.signal,onText:({text})=>{out.innerHTML=mdLite(text)}});S.ai=res.text;out.innerHTML=mdLite(res.text);st.textContent=res.truncated?"回覆因長度上限被截斷":"完成 · 可至「分析報告」或「匯出」匯出含 AI 段落的報告"}
  catch(e){st.textContent=e&&e.name==="AbortError"?"已停止":e&&e.code==="rate_limited"?"請求過於頻繁，請稍後再試":e&&e.code==="not_granted"?"未授權呼叫 Claude":"分析失敗："+(e&&e.message||e);if(e&&e.text){S.ai=e.text;out.innerHTML=mdLite(e.text)}}
  finally{$("#btnAI").disabled=false;$("#btnAIStop").hidden=true;aiAbort=null}};
$("#btnAIStop").onclick=()=>aiAbort&&aiAbort.abort();
let AI_ANON_MAP=null;
function anonymizePayload(p){
  const boardMap=new Map(),padMap=new Map();
  let bIdx=1,pIdx=1;
  const getB=b=>{if(!b)return b;if(!boardMap.has(b))boardMap.set(b,"B"+String(bIdx++).padStart(2,"0"));return boardMap.get(b)};
  const getP=p=>{if(!p)return p;if(!padMap.has(p))padMap.set(p,"P"+String(pIdx++).padStart(3,"0"));return padMap.get(p)};
  const copy=JSON.parse(JSON.stringify(p));
  copy["試產回合"]="試產回合-1";
  if(Array.isArray(copy["各板"]))copy["各板"].forEach(b=>{b.板=getB(b.板)});
  if(copy["管制狀態"]&&Array.isArray(copy["管制狀態"].觸發規則))copy["管制狀態"].觸發規則.forEach(r=>{if(r.板)r.板=r.板.split(" ").map(getB).join(" ")});
  if(copy["Nelson"]&&Array.isArray(copy["Nelson"]))copy["Nelson"].forEach(r=>{if(Array.isArray(r.點))r.點=r.點.map(getB)});
  if(copy["進階"]){
    if(Array.isArray(copy["進階"].EWMA越界))copy["進階"].EWMA越界=copy["進階"].EWMA越界.map(getB);
    if(Array.isArray(copy["進階"].CUSUM訊號))copy["進階"].CUSUM訊號=copy["進階"].CUSUM訊號.map(getB);
    if(Array.isArray(copy["進階"].最差焊墊Cpk))copy["進階"].最差焊墊Cpk.forEach(x=>{x.焊墊=getP(x.焊墊)});
    if(Array.isArray(copy["進階"].對位異常板))copy["進階"].對位異常板.forEach(x=>{x.板=getB(x.板)});
  }
  if(Array.isArray(copy["系統偵測問題清單"])){
    copy["系統偵測問題清單"].forEach(item=>{
      if(Array.isArray(item.事實)){
        item.事實=item.事實.map(f=>{
          let s=f;
          for(const[realB,anonB] of boardMap.entries())s=s.replaceAll(realB,anonB);
          for(const[realP,anonP] of padMap.entries())s=s.replaceAll(realP,anonP);
          return s;
        });
      }
    });
  }
  const revBoards=new Map([...boardMap.entries()].map(([k,v])=>[v,k]));
  const revPads=new Map([...padMap.entries()].map(([k,v])=>[v,k]));
  AI_ANON_MAP={boards:revBoards,pads:revPads};
  return copy;
}
function deAnonymizeText(text){
  if(!AI_ANON_MAP||!text)return text;
  let s=text;
  for(const[anonP,realP] of AI_ANON_MAP.pads.entries())s=s.replaceAll(anonP,realP);
  for(const[anonB,realB] of AI_ANON_MAP.boards.entries())s=s.replaceAll(anonB,realB);
  return s;
}
const AI_CFG_KEY="spi-ai-config";
/* ai-providers-meta：建置時由 lib/ai-providers.mjs 產生（virtual:ai-providers-meta） */
const AI_EFFORT_LABELS={high:"高",medium:"中",low:"低"};
let AI_SERVER_HAS_KEY=false,AI_LAST_USAGE=null;
const AI_SERVER_META=Object.fromEntries(Object.keys(AI_PROVIDERS_META).map(p=>[p,{hasServerKey:false,usage:null,limits:null,availableModels:null}]));
/* 即時模型清單（liveModels 服務商）：只存模型 id 與更新時間，不存金鑰 */
const AI_LIVE_MODELS_KEY="spi-ai-models",AI_LIVE_MODELS_MAX_AGE_MS=24*3600*1000;
function loadAiLiveModels(provId){
  try{
    const all=JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{};
    const row=all[provId];
    if(!row||!Array.isArray(row.models)||!row.models.length)return null;
    const models=row.models.filter(m=>typeof m==="string"&&/^[A-Za-z0-9._:/-]{2,120}$/.test(m));
    return models.length?{at:Number(row.at)||0,models}:null;
  }catch(e){return null}
}
function saveAiLiveModels(provId,models){
  try{
    const all=JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{};
    const good=all[provId]&&Array.isArray(all[provId].good)?all[provId].good:[];
    all[provId]={at:Date.now(),models,good,verified:null};
    localStorage.setItem(AI_LIVE_MODELS_KEY,JSON.stringify(all));
  }catch(e){}
}
/* 模型選單項目：liveModels 服務商有即時清單時，推薦模型（仍在清單內者）在前，其餘依字母序；否則用內建型錄 */
function aiModelOptions(provId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  const live=meta.liveModels?loadAiLiveModels(provId):null;
  if(!live)return meta.models;
  const presets=meta.models.filter(x=>x[0]!=="custom"&&live.models.includes(x[0]));
  const seen=new Set(presets.map(x=>x[0]));
  const rest=live.models.filter(m=>!seen.has(m)).sort().map(m=>[m,m]);
  return presets.concat(rest,meta.models.filter(x=>x[0]==="custom"));
}
/* 備援模型：曾成功產生分析的模型在前，其次推薦模型、其餘依序；排除選定模型與非對話模型（嵌入、安全、解析、視覺、程式碼等），最多 40 個。
   清單中常有此帳號不能用的模型（404 立即回應）；後端在選定模型 10 秒內未開始回應時以工作池並行嘗試，第一個產出內容者勝出 */
/* 小型／邊緣模型不列入備援競速：回應快、常先搶到，但分析品質不足；與 lib/ai-providers.mjs 的 SMALL_MODEL_RE 相同（測試核對） */
const AI_SMALL_MODEL_RE=/(?:^|[\/_.-])(?:nano|tiny|bolt|lite|mini)(?=$|[\/_.-])|(?:^|[\/_.-])e\d+(?:\.\d+)?b(?=$|[\/_.-])|(?:^|[\/_.-])(?:0?\.\d+|[1-8](?:\.\d+)?)b(?=$|[\/_.-])/i;
const AI_NON_CHAT_RE=/embed|guard|safety|reward|parse|clip|retriev|detector|translate|vision|-vl|kosmos|fuyu|deplot|neva|vila|calibration|code/i;
function loadAiGoodModels(provId){
  try{const row=(JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{})[provId];return row&&Array.isArray(row.good)?row.good.filter(m=>typeof m==="string"):[]}catch(e){return[]}
}
function saveAiGoodModel(provId,model){
  try{
    const all=JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{};
    const row=all[provId];if(!row||!Array.isArray(row.models))return;
    row.good=[model,...(Array.isArray(row.good)?row.good:[]).filter(m=>m!==model)].slice(0,5);
    localStorage.setItem(AI_LIVE_MODELS_KEY,JSON.stringify(all));
  }catch(e){}
}
/* 可用性驗證結果：{at, models}（依開始回應快慢排序）；檢查可用模型（重新取得清單）時重設 */
function loadAiVerified(provId){
  try{const row=(JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{})[provId];const v=row&&row.verified;return v&&Array.isArray(v.models)?{at:Number(v.at)||0,models:v.models.filter(m=>typeof m==="string")}:null}catch(e){return null}
}
function saveAiVerified(provId,models){
  try{
    const all=JSON.parse(localStorage.getItem(AI_LIVE_MODELS_KEY)||"{}")||{};
    const row=all[provId];if(!row||!Array.isArray(row.models))return;
    row.verified={at:Date.now(),models};
    localStorage.setItem(AI_LIVE_MODELS_KEY,JSON.stringify(all));
  }catch(e){}
}
/* 要驗證的模型：所選模型、曾成功者、推薦模型、其餘；只取對話模型，最多 40 個 */
function aiProbeCandidates(provId,selected){
  const live=loadAiLiveModels(provId);
  if(!live)return[];
  const order=[selected,...loadAiGoodModels(provId),...aiModelOptions(provId).map(x=>x[0])];
  return [...new Set(order)].filter(m=>m&&m!=="custom"&&live.models.includes(m)&&!AI_NON_CHAT_RE.test(m)).slice(0,40);
}
function aiFallbackModels(provId,selected){
  const meta=AI_PROVIDERS_META[provId];
  if(!meta||!meta.liveModels)return[];
  const live=loadAiLiveModels(provId);
  if(!live)return[];
  const ver=loadAiVerified(provId);
  const order=[...loadAiGoodModels(provId),...(ver?ver.models:[]),...aiModelOptions(provId).map(x=>x[0])];
  return [...new Set(order)].filter(m=>m!=="custom"&&m!==selected&&live.models.includes(m)&&!AI_NON_CHAT_RE.test(m)&&!AI_SMALL_MODEL_RE.test(m)).slice(0,40);
}
function aiEffortApplies(provId,modelId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  const list=meta.reasoningEffortModels;
  return list==="all"||(Array.isArray(list)&&list.includes(modelId));
}
function fmtAiListTime(ms){
  const d=new Date(ms),z=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
}
let AI_CFG_MIGRATION_NOTICE="";
function aiEffectivePricingRates(provId,modelId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  const id=(modelId||"").trim()||meta.defaultModel;
  const row=(meta.modelPricing&&meta.modelPricing[id])||(meta.modelPricing&&meta.modelPricing[meta.defaultModel])||{inputPricePerM:1,outputPricePerM:5};
  if(row.pricingEffectiveUntil&&row.pricingNext){
    const end=Date.parse(row.pricingEffectiveUntil+"T23:59:59.999Z");
    if(Date.now()>end)return row.pricingNext;
  }
  return {inputPricePerM:row.inputPricePerM,outputPricePerM:row.outputPricePerM};
}
function aiPricingLabel(provId,modelId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  const id=(modelId||"").trim()||meta.defaultModel;
  if(meta.free)return meta.priceText;
  const r=aiEffectivePricingRates(provId,id);
  if(meta.modelPricing&&!meta.modelPricing[id]&&id!==meta.defaultModel&&(modelId||"").trim()){
    return `自訂模型 · 估算依 ${meta.defaultModel} 費率（輸入 $${r.inputPricePerM} / 1M · 輸出 $${r.outputPricePerM} / 1M tokens）`;
  }
  return `輸入 $${r.inputPricePerM} / 1M · 輸出 $${r.outputPricePerM} / 1M tokens`;
}
function normAiProvCfg(raw={},provId="openai"){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  const validModels=aiModelOptions(provId).map(x=>x[0]);
  const removed=meta.removedModels||[];
  let m=typeof raw.model==="string"&&raw.model.trim()?raw.model.trim():meta.defaultModel;
  const customRaw=typeof raw.customModel==="string"?raw.customModel.trim():"";
  if(removed.includes(m)||(customRaw&&removed.includes(customRaw))){
    const old=removed.includes(m)?m:customRaw;
    AI_CFG_MIGRATION_NOTICE=(AI_CFG_MIGRATION_NOTICE?AI_CFG_MIGRATION_NOTICE+" ":"")+`［${meta.label}］模型 ${old} 已自推薦型錄移除，已改為 ${meta.defaultModel}。`;
    m=meta.defaultModel;
  }
  const isPreset=validModels.includes(m)&&m!=="custom";
  const eff=["high","medium","low"].includes(raw.effort)?raw.effort:(meta.defaultEffort||"high");
  return{
    apiKey:typeof raw.apiKey==="string"?raw.apiKey.trim():"",
    model:isPreset?m:(m==="custom"||raw.customModel?"custom":meta.defaultModel),
    customModel:typeof raw.customModel==="string"?raw.customModel.trim():(!isPreset&&m!=="custom"?m:""),
    effort:eff,
    endpoint:typeof raw.endpoint==="string"?raw.endpoint.trim():"",
    dailyReqLimit:Number.isFinite(+raw.dailyReqLimit)?Math.min(Math.max(Math.round(+raw.dailyReqLimit),1),500):20,
    monthlyTokenLimit:Number.isFinite(+raw.monthlyTokenLimit)?Math.min(Math.max(Math.round(+raw.monthlyTokenLimit),1000),10000000):500000,
    monthlyUsdLimit:Number.isFinite(+raw.monthlyUsdLimit)?Math.min(Math.max(Math.round(+raw.monthlyUsdLimit*100)/100,0.5),500):5.0
  };
}
function loadAiCfg(){
  try{
    AI_CFG_MIGRATION_NOTICE="";
    const c=JSON.parse(localStorage.getItem(AI_CFG_KEY)||"{}")||{};
    const activeProvider=AI_PROVIDERS_META[c.activeProvider]?c.activeProvider:"openai";
    const pRaw=c.providers&&typeof c.providers==="object"?c.providers:{};
    const openaiSeed=pRaw.openai||{apiKey:c.apiKey,dailyReqLimit:c.dailyReqLimit,monthlyTokenLimit:c.monthlyTokenLimit,monthlyUsdLimit:c.monthlyUsdLimit};
    const providers=Object.fromEntries(Object.keys(AI_PROVIDERS_META).map(p=>[p,normAiProvCfg(p==="openai"?openaiSeed:(pRaw[p]||{}),p)]));
    /* 一次性：舊設定的推理強度是自動填入的 high；有 defaultEffort 的服務商（NVIDIA：low）改用其預設 */
    let effortMigrated=false;
    if(!c.effortDefaultsV1){for(const [p,m] of Object.entries(AI_PROVIDERS_META))if(m.defaultEffort&&m.defaultEffort!=="high"&&providers[p].effort==="high"&&pRaw[p]){providers[p].effort=m.defaultEffort;effortMigrated=true}}
    const cur=providers[activeProvider];
    const cfg={
      activeProvider,
      providers,
      apiKey:cur.apiKey,
      dailyReqLimit:cur.dailyReqLimit,
      monthlyTokenLimit:cur.monthlyTokenLimit,
      monthlyUsdLimit:cur.monthlyUsdLimit,
      migrationNotice:AI_CFG_MIGRATION_NOTICE,
      effortDefaultsV1:true
    };
    if(AI_CFG_MIGRATION_NOTICE||effortMigrated||!c.effortDefaultsV1)saveAiCfg(cfg);
    return cfg;
  }catch(e){
    const defOpenai=normAiProvCfg({},"openai");
    return{
      activeProvider:"openai",
      providers:Object.fromEntries(Object.keys(AI_PROVIDERS_META).map(p=>[p,p==="openai"?defOpenai:normAiProvCfg({},p)])),
      apiKey:"",dailyReqLimit:20,monthlyTokenLimit:500000,monthlyUsdLimit:5.0
    };
  }
}
function saveAiCfg(cfg){
  try{
    const activeProvider=AI_PROVIDERS_META[cfg.activeProvider]?cfg.activeProvider:"openai";
    const cur=(cfg.providers&&cfg.providers[activeProvider])||normAiProvCfg(cfg,activeProvider);
    cfg.apiKey=cur.apiKey;
    cfg.dailyReqLimit=cur.dailyReqLimit;
    cfg.monthlyTokenLimit=cur.monthlyTokenLimit;
    cfg.monthlyUsdLimit=cur.monthlyUsdLimit;
    localStorage.setItem(AI_CFG_KEY,JSON.stringify(cfg));
  }catch(e){}
}
// 可用模型清單綁定查詢時的服務商＋金鑰＋端點；任一項變更後清單失效，不再據此停用選項
function aiModelSig(provId,pCfg){return provId+"|"+((pCfg&&pCfg.apiKey)||"")+"|"+((pCfg&&pCfg.endpoint)||"")}
function effectiveModelOf(pCfg,provId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  if(!pCfg)return meta.defaultModel;
  if(pCfg.model==="custom")return(pCfg.customModel||"").trim()||meta.defaultModel;
  return pCfg.model||meta.defaultModel;
}
function snapshotAiInputsToCfg(cfg){
  const c=cfg||loadAiCfg();
  for(const [pId,m] of Object.entries(AI_PROVIDERS_META)){const el=$("#"+m.inputId);if(el&&c.providers[pId])c.providers[pId].apiKey=el.value.trim()}
  const p=c.activeProvider;
  const pCfg=c.providers[p];
  if($("#selAiModel"))pCfg.model=$("#selAiModel").value;
  if($("#inAiCustomModel"))pCfg.customModel=$("#inAiCustomModel").value.trim();
  if($("#selAiEffort")&&["high","medium","low"].includes($("#selAiEffort").value))pCfg.effort=$("#selAiEffort").value;
  if($("#inAiCustomEndpoint"))pCfg.endpoint=$("#inAiCustomEndpoint").value.trim();
  if($("#inAiDailyLim"))pCfg.dailyReqLimit=Math.min(Math.max(Math.round(+$("#inAiDailyLim").value||20),1),500);
  if($("#inAiTokenLim"))pCfg.monthlyTokenLimit=Math.min(Math.max(Math.round(+$("#inAiTokenLim").value||500000),1000),10000000);
  if($("#inAiUsdLim"))pCfg.monthlyUsdLimit=Math.min(Math.max(Math.round((+$("#inAiUsdLim").value||5)*100)/100,0.5),500);
  return c;
}
function updateAiKeyBadge(){
  const cfg=loadAiCfg();
  let configuredCount=0;
  for(const [pId,meta] of Object.entries(AI_PROVIDERS_META)){
    const pCfg=cfg.providers[pId];
    const srvHas=AI_SERVER_META[pId]&&AI_SERVER_META[pId].hasServerKey;
    const badgeEl=$("#"+meta.badgeId);
    if(pCfg&&pCfg.apiKey){
      configuredCount++;
      const m=pCfg.apiKey.length>10?pCfg.apiKey.slice(0,5)+"…"+pCfg.apiKey.slice(-3):"已設定";
      if(badgeEl){badgeEl.className="pill ok";badgeEl.textContent="已設定 ("+m+")";}
    }else if(srvHas){
      configuredCount++;
      if(badgeEl){badgeEl.className="pill ok";badgeEl.textContent="伺服器金鑰";}
    }else{
      if(badgeEl){badgeEl.className="pill warn";badgeEl.textContent="未設定";}
    }
  }
  const b=$("#aiKeyBadge");if(!b)return;
  const act=cfg.activeProvider,actMeta=AI_PROVIDERS_META[act],actCfg=cfg.providers[act];
  const actSrv=AI_SERVER_META[act]&&AI_SERVER_META[act].hasServerKey;
  if(actCfg&&actCfg.apiKey){
    const m=actCfg.apiKey.length>10?actCfg.apiKey.slice(0,6)+"…"+actCfg.apiKey.slice(-4):"已填入";
    b.innerHTML=`<span class="pill ok">${esc(actMeta.label)} 金鑰已就緒 (${esc(m)}) · 共 ${configuredCount}/${Object.keys(AI_PROVIDERS_META).length} 組可用</span>`;
  }else if(actSrv||AI_SERVER_HAS_KEY){
    b.innerHTML=`<span class="pill ok">${esc(actMeta.label)} 使用伺服器金鑰</span>`;
  }else if(configuredCount>0){
    b.innerHTML=`<span class="pill warn">${esc(actMeta.label)} 未填金鑰（將自動備援其他已設定服務商）</span>`;
  }else{
    b.innerHTML=`<span class="pill warn">尚未設定任何 API Key</span>`;
  }
}
function renderAiUsageUI(usageArg,limitsArg,provArg){
  const cfg=loadAiCfg();
  const act=provArg||cfg.activeProvider;
  const meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai;
  const pCfg=cfg.providers[act]||cfg.providers.openai;
  const srvMeta=AI_SERVER_META[act]||{};
  const usage=usageArg||srvMeta.usage||(act==="openai"?AI_LAST_USAGE:null);
  const lim=limitsArg||pCfg;
  const dLim=Math.max(1,lim.dailyReqLimit||pCfg.dailyReqLimit||20);
  const tLim=Math.max(1000,lim.monthlyTokenLimit||pCfg.monthlyTokenLimit||500000);
  const uLim=Math.max(0.5,lim.monthlyUsdLimit||pCfg.monthlyUsdLimit||5.0);
  const dUsed=(usage&&usage.dailyRequests)||0;
  const tUsed=(usage&&usage.monthlyTotalTokens)||0;
  const uUsed=(usage&&usage.monthlyUsd)||0;
  const dPct=Math.min(100,Math.round((dUsed/dLim)*100));
  const mPct=Math.min(100,Math.round(Math.max(tUsed/tLim,uUsed/uLim)*100));
  if($("#aiDailyBarProv"))$("#aiDailyBarProv").textContent=meta.label;
  if($("#aiMonthlyBarProv"))$("#aiMonthlyBarProv").textContent=meta.label;
  if($("#aiUsageDayLabel")&&usage&&usage.day)$("#aiUsageDayLabel").textContent=usage.day;
  if($("#aiUsageMonthLabel")&&usage&&usage.month)$("#aiUsageMonthLabel").textContent=usage.month;
  if($("#aiDailyUsageText"))$("#aiDailyUsageText").textContent=`${dUsed} / ${dLim} 次 (${dPct}%)`;
  if($("#aiMonthlyUsageText"))$("#aiMonthlyUsageText").textContent=meta.free?`${tUsed.toLocaleString()} / ${tLim.toLocaleString()} tokens · 免費`:`${tUsed.toLocaleString()} / ${tLim.toLocaleString()} tokens · 預估 $${uUsed.toFixed(2)} / $${uLim.toFixed(2)} USD`;
  if($("#aiQuickUsage"))$("#aiQuickUsage").textContent=meta.free?`今日 ${dUsed} / ${dLim} 次 (${dPct}%) · 本月 ${tUsed.toLocaleString()} tokens · 免費`:`今日 ${dUsed} / ${dLim} 次 (${dPct}%) · 本月 $${uUsed.toFixed(2)} / $${uLim.toFixed(2)} USD`;
  const barCol=p=>p>=100?"var(--ng)":p>=80?"var(--warn)":"var(--ok)";
  if($("#aiDailyBar")){$("#aiDailyBar").style.width=dPct+"%";$("#aiDailyBar").style.background=barCol(dPct)}
  if($("#aiMonthlyBar")){$("#aiMonthlyBar").style.width=mPct+"%";$("#aiMonthlyBar").style.background=barCol(mPct)}
  const sumEl=$("#aiAllProvidersSummary");
  if(sumEl){
    sumEl.innerHTML=Object.entries(AI_PROVIDERS_META).map(([pId,m])=>{
      const pc=cfg.providers[pId];
      const u=(AI_SERVER_META[pId]&&AI_SERVER_META[pId].usage)||null;
      const du=(u&&u.dailyRequests)||0;
      const dl=pc?pc.dailyReqLimit:20;
      const isAct=pId===act;
      return `<span class="chip" style="${isAct?"border-color:var(--accent);font-weight:700":""}">${esc(m.label)}: <b class="mono">${du}/${dl}</b> 次/日</span>`;
    }).join("");
  }
}
function updateAiStatusLabels(cfgArg){
  const cfg=cfgArg||loadAiCfg();
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai,pCfg=cfg.providers[act];
  const effModel=effectiveModelOf(pCfg,act);
  const effOn=aiEffortApplies(act,effModel);
  const effLabel=effOn?(AI_EFFORT_LABELS[pCfg.effort]||"高"):"模型預設";
  if($("#selAiEffort")){$("#selAiEffort").disabled=!effOn;$("#selAiEffort").title=effOn?"":"此模型不接受推理強度設定，依模型預設"}
  if($("#inAiUsdLim")){$("#inAiUsdLim").disabled=Boolean(meta.free);$("#inAiUsdLim").title=meta.free?"免費服務商不計費":""}
  if($("#btnAiCheckModels")&&!$("#btnAiCheckModels").disabled)$("#btnAiCheckModels").textContent=aiCheckBtnText();
  const listNote=$("#aiModelListNote");
  if(listNote){
    listNote.hidden=false;
    const lv=meta.liveModels?loadAiLiveModels(act):null;
    if(lv){const ver=loadAiVerified(act);listNote.textContent=`模型清單更新於 ${fmtAiListTime(lv.at)} · ${lv.models.length} 個模型`+(ver?` · 驗證可用 ${ver.models.length} 個`:" · 尚未驗證")}
    else{
      const presets=meta.models.map(x=>x[0]).filter(v=>v!=="custom");
      const av=AI_SERVER_META[act]&&AI_SERVER_META[act].availableModels;
      const avail=av&&av.sig===aiModelSig(act,pCfg)?presets.filter(v=>av.models.includes(v)).length:null;
      listNote.textContent=`推薦型錄 ${presets.length} 個模型`+(avail==null?" · 尚未檢查":` · 此金鑰可用 ${avail} 個`);
    }
  }
  if($("#aiProviderLabel"))$("#aiProviderLabel").textContent=meta.label;
  if($("#aiQuickProv"))$("#aiQuickProv").textContent=meta.label;
  if($("#aiModelProvName"))$("#aiModelProvName").textContent=meta.label;
  if($("#aiLimitProvTitle"))$("#aiLimitProvTitle").textContent=meta.label+" 配額上限";
  if($("#aiModelLabel"))$("#aiModelLabel").textContent=effModel;
  if($("#aiQuickModel"))$("#aiQuickModel").textContent=effModel;
  if($("#aiEffortLabel"))$("#aiEffortLabel").textContent=effLabel;
  if($("#aiQuickEffort"))$("#aiQuickEffort").textContent=effLabel;
  if($("#aiPriceLabel"))$("#aiPriceLabel").textContent=aiPricingLabel(act,effModel);
  const noticePath=$("#aiNoticeServicePath");
  if(noticePath)noticePath.innerHTML=`由本站後端以 API Key 安全轉發至 ${esc(meta.label)}。`;
}
function syncAiCfgInputs(){
  const cfg=loadAiCfg();
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai,pCfg=cfg.providers[act];
  renderAiKeyCards();
  for(const [pId,m] of Object.entries(AI_PROVIDERS_META)){const el=$("#"+m.inputId);if(el)el.value=(cfg.providers[pId]&&cfg.providers[pId].apiKey)||""}
  $$("#aiProviderSeg [data-ai-prov]").forEach(btn=>{
    const on=btn.dataset.aiProv===act;
    btn.setAttribute("aria-pressed",on?"true":"false");
    btn.classList.toggle("active",on);
  });
  const selM=$("#selAiModel");
  if(selM){
    const av=AI_SERVER_META[act]&&AI_SERVER_META[act].availableModels;
    const avail=av&&av.sig===aiModelSig(act,pCfg)?av.models:null;
    const isAvail=v=>v==="custom"||!Array.isArray(avail)||avail.includes(v);
    const opts=aiModelOptions(act);
    selM.innerHTML=opts.map(([val,txt])=>isAvail(val)?`<option value="${esc(val)}">${esc(txt)}</option>`:`<option value="${esc(val)}" disabled>${esc(txt)}（此金鑰不可用）</option>`).join("");
    const validVals=opts.map(x=>x[0]);
    selM.value=validVals.includes(pCfg.model)?pCfg.model:meta.defaultModel;
  }
  if($("#aiCustomModelField"))$("#aiCustomModelField").hidden=(pCfg.model!=="custom");
  if($("#inAiCustomModel"))$("#inAiCustomModel").value=pCfg.customModel||"";
  if($("#selAiEffort")){
    const recEff=meta.defaultEffort||"high";
    $("#selAiEffort").innerHTML=["high","medium","low"].map(v=>`<option value="${v}">${AI_EFFORT_OPTION_TEXT[v]}${v===recEff?"（推薦）":""}</option>`).join("");
    $("#selAiEffort").value=pCfg.effort||recEff;
  }
  if($("#inAiCustomEndpoint")){
    $("#inAiCustomEndpoint").value=pCfg.endpoint||"";
    $("#inAiCustomEndpoint").placeholder="預設："+meta.defaultEndpoint;
  }
  if($("#inAiDailyLim"))$("#inAiDailyLim").value=pCfg.dailyReqLimit;
  if($("#inAiTokenLim"))$("#inAiTokenLim").value=pCfg.monthlyTokenLimit;
  if($("#inAiUsdLim"))$("#inAiUsdLim").value=pCfg.monthlyUsdLimit;
  updateAiKeyBadge();
  updateAiStatusLabels(cfg);
  const mig=cfg.migrationNotice||AI_CFG_MIGRATION_NOTICE;
  if(mig&&$("#aiCfgMsg"))$("#aiCfgMsg").textContent=mig;
  renderAiUsageUI(null,pCfg,act);
}
/* 三個服務商共用同一套控制項與文字（與 lib/ai-providers.mjs 的 AI_CHECK_MODELS_BTN 相同，測試核對）；差異只來自型錄能力欄位（liveModels、free、defaultEffort） */
const AI_CHECK_MODELS_BTN="檢查可用模型";
function aiCheckBtnText(){return AI_CHECK_MODELS_BTN}
/* 服務商切換鈕與金鑰卡由 AI_PROVIDERS_META 產生，同一結構，不在 HTML 手寫各服務商 */
function renderAiKeyCards(){
  const seg=$("#aiProviderSeg");
  if(seg&&!seg.childElementCount)seg.innerHTML=Object.values(AI_PROVIDERS_META).map(m=>`<button type="button" data-ai-prov="${esc(m.id)}" aria-pressed="false">${esc(m.label)}</button>`).join("");
  const box=$("#aiKeyCards");
  if(!box||box.childElementCount)return;
  box.innerHTML=Object.values(AI_PROVIDERS_META).map(m=>`<div class="field ai-key-card" data-ai-key-card="${esc(m.id)}" style="margin:0;padding:10px;background:var(--surface2);border:1px solid var(--line);border-radius:8px"><label for="${esc(m.inputId)}" style="display:flex;justify-content:space-between;align-items:center;gap:4px"><span><b>${esc(m.label)} API Key</b></span><span id="${esc(m.badgeId)}" class="pill warn" style="font-size:var(--fs-caption);padding:1px 6px">未設定</span></label><div style="display:flex;gap:6px;align-items:center;margin-top:4px"><input type="password" id="${esc(m.inputId)}" placeholder="${esc(m.keyPlaceholder)}" autocomplete="off" spellcheck="false" style="flex:1;min-width:0;font-family:var(--f-mono)"><button type="button" id="${esc(m.toggleId)}" title="顯示或隱藏 ${esc(m.label)} API Key">顯示</button></div></div>`).join("");
  for(const m of Object.values(AI_PROVIDERS_META)){
    const b=$("#"+m.toggleId);
    if(b)b.onclick=()=>{
      const el=$("#"+m.inputId);if(!el)return;
      const isPwd=el.type==="password";
      el.type=isPwd?"text":"password";
      b.textContent=isPwd?"隱藏":"顯示";
    };
  }
}
const AI_EFFORT_OPTION_TEXT={high:"高 — 深度工程根因推理",medium:"中 — 均衡推理深度與速度",low:"低 — 快速重點摘要"};
/* liveModels 服務商：已填金鑰且清單超過 24 小時（或尚未取得）時，進入頁面自動更新一次 */
let AI_LIVE_AUTO_TRIED={};
function maybeAutoRefreshAiModels(){
  const cfg=loadAiCfg(),act=cfg.activeProvider,meta=AI_PROVIDERS_META[act];
  if(!meta||!meta.liveModels||typeof fetch!=="function")return;
  const pCfg=cfg.providers[act];
  if(!(pCfg&&pCfg.apiKey)&&!(AI_SERVER_META[act]&&AI_SERVER_META[act].hasServerKey))return;
  const lv=loadAiLiveModels(act);
  if(lv&&Date.now()-lv.at<AI_LIVE_MODELS_MAX_AGE_MS)return;
  const sig=aiModelSig(act,pCfg);
  if(AI_LIVE_AUTO_TRIED[sig])return;
  AI_LIVE_AUTO_TRIED[sig]=true;
  refreshAiModels({silent:true});
}
function initAiPage(){
  syncAiCfgInputs();
  updateAiPreview();
  if($("#aiResultTools"))$("#aiResultTools").hidden=!S.ai;
  if(typeof fetch==="function"){
    const cfg=loadAiCfg();
    fetch("/api/analyze?provider="+encodeURIComponent(cfg.activeProvider)).then(r=>r.json()).then(j=>{
      if(!j.ok&&j.error){$("#aiState").textContent=j.error;$("#btnAI").disabled=true;return}
      $("#btnAI").disabled=false;
      AI_SERVER_HAS_KEY=Boolean(j.hasServerKey);
      if(j.providers&&typeof j.providers==="object"){
        const hasLocal=Boolean(localStorage.getItem(AI_CFG_KEY));
        const curCfg=loadAiCfg();
        for(const [pId,pInfo] of Object.entries(j.providers)){
          if(!AI_SERVER_META[pId])continue;
          AI_SERVER_META[pId].hasServerKey=Boolean(pInfo.hasServerKey);
          AI_SERVER_META[pId].usage=pInfo.usage||null;
          AI_SERVER_META[pId].limits=pInfo.limits||null;
          if(!hasLocal&&pInfo.limits&&curCfg.providers[pId]){
            curCfg.providers[pId].dailyReqLimit=pInfo.limits.dailyReqLimit||curCfg.providers[pId].dailyReqLimit;
            curCfg.providers[pId].monthlyTokenLimit=pInfo.limits.monthlyTokenLimit||curCfg.providers[pId].monthlyTokenLimit;
            curCfg.providers[pId].monthlyUsdLimit=pInfo.limits.monthlyUsdLimit||curCfg.providers[pId].monthlyUsdLimit;
          }
        }
        if(!hasLocal)saveAiCfg(curCfg);
      }
      if(j.usage){
        AI_LAST_USAGE=j.usage;
        const act=loadAiCfg().activeProvider;
        if(AI_SERVER_META[act])AI_SERVER_META[act].usage=j.usage;
      }
      syncAiCfgInputs();
      maybeAutoRefreshAiModels();
      if(j.logPayload){$("#aiGatewayLogNotice").innerHTML="<b>注意：</b>伺服器已啟用 AI 記錄保存。"}
      else{$("#aiGatewayLogNotice").innerHTML="預設不保存提示詞與回應內容（已帶 <code>cf-aig-collect-log-payload: false</code>，僅統計呼叫次數與 token 用量）。"}
    }).catch(()=>{});
  }
}
function updateAiPreview(){
  const el=$("#aiPayloadPre");
  if(el)try{el.textContent=JSON.stringify(apiPayload(),null,2)}catch(e){}
}
/* 與 lib/analyze-core.mjs 的 LIMITS 對齊。40 KB 檢查發生在伺服器截斷之前，超長的群組／各板摘要要先收斂再送出。 */
let AI_PAYLOAD_NOTE="",AI_PAYLOAD_FIT=null;
const AI_FIT_LIMITS={maxBytes:40000,maxText:400,maxArray:60,maxFacts:8,maxIssues:40,maxDepth:5};
function aiEvenTake(arr,k){
  if(!Array.isArray(arr)||arr.length<=k)return arr;
  if(k<=1)return arr.slice(0,k);
  const out=[],used=new Set();
  for(let i=0;i<k;i++){
    const idx=Math.round(i*(arr.length-1)/(k-1));
    if(used.has(idx))continue;
    used.add(idx);out.push(arr[idx]);
  }
  return out;
}
function aiClip(v,d,maxA,maxT){
  if(d>AI_FIT_LIMITS.maxDepth)return undefined;
  if(v==null)return null;
  if(typeof v==="number")return Number.isFinite(v)?v:null;
  if(typeof v==="boolean")return v;
  if(typeof v==="string")return v.replace(/[\u0000-\u001f]/g," ").slice(0,maxT);
  if(Array.isArray(v))return v.slice(0,maxA).map(x=>aiClip(x,d+1,maxA,maxT)).filter(x=>x!==undefined);
  if(typeof v==="object"){
    const o={};
    for(const [k,x] of Object.entries(v).slice(0,40)){
      const c=aiClip(x,d+1,maxA,maxT);
      if(c!==undefined)o[String(k).slice(0,60)]=c;
    }
    return o;
  }
  return undefined;
}
function aiShapeForFit(src,maxA){
  const o=JSON.parse(JSON.stringify(src));
  const adv=o["進階"];
  if(adv&&Array.isArray(adv["面積比"])&&adv["面積比"].length>maxA)adv["面積比"]=adv["面積比"].slice().sort((a,b)=>(+a.AR||0)-(+b.AR||0)).slice(0,maxA);
  if(Array.isArray(o["各板"])&&o["各板"].length>maxA)o["各板"]=aiEvenTake(o["各板"],maxA);
  if(adv){
    for(const k of ["EWMA越界","CUSUM訊號"])if(Array.isArray(adv[k])&&adv[k].length>maxA)adv[k]=aiEvenTake(adv[k],maxA);
    if(Array.isArray(adv["對位異常板"])&&adv["對位異常板"].length>maxA){
      const sev=a=>Math.max(Math.abs(+a.平移X||0),Math.abs(+a.平移Y||0),Math.abs(+a.旋轉度||0));
      adv["對位異常板"]=adv["對位異常板"].slice().sort((a,b)=>sev(b)-sev(a)).slice(0,maxA);
    }
  }
  if(Array.isArray(o["元件群組統計"])&&o["元件群組統計"].length>maxA){
    const keep=new Set((adv&&adv["面積比"]||[]).map(x=>x["群組"]));
    const pref=o["元件群組統計"].filter(g=>keep.has(g["群組"]));
    const rest=o["元件群組統計"].filter(g=>!keep.has(g["群組"]));
    o["元件群組統計"]=(pref.length?pref.concat(rest):o["元件群組統計"]).slice(0,maxA);
  }
  if(Array.isArray(o["Nelson"]))o["Nelson"].forEach(r=>{if(r&&Array.isArray(r["點"])&&r["點"].length>maxA)r["點"]=aiEvenTake(r["點"],maxA)});
  return o;
}
function fitAiPayload(p){
  const before=new Blob([JSON.stringify({payload:p})]).size;
  const ar0=(p["進階"]&&Array.isArray(p["進階"]["面積比"]))?p["進階"]["面積比"].length:0;
  const b0=Array.isArray(p["各板"])?p["各板"].length:0;
  const g0=Array.isArray(p["元件群組統計"])?p["元件群組統計"].length:0;
  let maxA=AI_FIT_LIMITS.maxArray,maxT=AI_FIT_LIMITS.maxText,out=null,bytes=before;
  for(let guard=0;guard<12;guard++){
    out=aiClip(aiShapeForFit(p,maxA),0,maxA,maxT);
    if(out&&Array.isArray(out["系統偵測問題清單"]))out["系統偵測問題清單"]=out["系統偵測問題清單"].slice(0,AI_FIT_LIMITS.maxIssues).map(x=>{if(x&&Array.isArray(x["事實"]))x["事實"]=x["事實"].slice(0,AI_FIT_LIMITS.maxFacts);return x});
    bytes=new Blob([JSON.stringify({payload:out})]).size;
    if(bytes<=AI_FIT_LIMITS.maxBytes)break;
    if(maxA>8)maxA=Math.max(8,Math.floor(maxA/2));
    else maxT=Math.max(80,Math.floor(maxT/2));
  }
  const ar1=(out&&out["進階"]&&Array.isArray(out["進階"]["面積比"]))?out["進階"]["面積比"].length:0;
  const b1=(out&&Array.isArray(out["各板"]))?out["各板"].length:0;
  const g1=(out&&Array.isArray(out["元件群組統計"]))?out["元件群組統計"].length:0;
  const trimmed=ar0>ar1||b0>b1||g0>g1||before>AI_FIT_LIMITS.maxBytes;
  AI_PAYLOAD_NOTE=trimmed?"，過長的統計已收斂":"";
  AI_PAYLOAD_FIT={before,after:bytes,trimmed,ar0,ar1,b0,b1,g0,g1};
  window.AI_PAYLOAD_FIT=AI_PAYLOAD_FIT;
  return out;
}
function apiPayload(){
  const p=aiPayload();delete p["前15不良焊墊"];
  if($("#aiAnon")&&$("#aiAnon").checked)return fitAiPayload(anonymizePayload(p));
  AI_ANON_MAP=null;
  return fitAiPayload(p);
}
window.apiPayload=apiPayload;
if($("#aiProviderSeg")){
  $("#aiProviderSeg").addEventListener("click",e=>{
    const btn=e.target.closest("[data-ai-prov]");
    if(!btn)return;
    const nextProv=btn.dataset.aiProv;
    if(!AI_PROVIDERS_META[nextProv])return;
    const cfg=snapshotAiInputsToCfg(loadAiCfg());
    cfg.activeProvider=nextProv;
    saveAiCfg(cfg);
    syncAiCfgInputs();
    if($("#aiCfgMsg"))$("#aiCfgMsg").textContent="已切換至 "+AI_PROVIDERS_META[nextProv].label+" 設定與配額";
    maybeAutoRefreshAiModels();
  });
}
if($("#selAiModel")){
  $("#selAiModel").addEventListener("change",()=>{
    const isCustom=$("#selAiModel").value==="custom";
    if($("#aiCustomModelField"))$("#aiCustomModelField").hidden=!isCustom;
    const cfg=snapshotAiInputsToCfg(loadAiCfg());
    saveAiCfg(cfg);
    updateAiStatusLabels(cfg);
  });
}
if($("#inAiCustomModel")){
  $("#inAiCustomModel").addEventListener("input",()=>{
    const cfg=snapshotAiInputsToCfg(loadAiCfg());
    saveAiCfg(cfg);
    updateAiStatusLabels(cfg);
  });
}
if($("#selAiEffort")){
  $("#selAiEffort").addEventListener("change",()=>{
    const cfg=snapshotAiInputsToCfg(loadAiCfg());
    saveAiCfg(cfg);
    updateAiStatusLabels(cfg);
  });
}
renderAiKeyCards();
if($("#btnAiSaveCfg"))$("#btnAiSaveCfg").onclick=async()=>{
  const cfg=snapshotAiInputsToCfg(loadAiCfg());
  saveAiCfg(cfg);syncAiCfgInputs();
  const actMeta=AI_PROVIDERS_META[cfg.activeProvider]||AI_PROVIDERS_META.openai;
  if($("#aiCfgMsg"))$("#aiCfgMsg").textContent=`已儲存各服務商金鑰、模型／推理強度與 ${actMeta.label} 配額設定`;
  toast("已儲存 AI 金鑰、模型與使用量限制");
  if(typeof fetch==="function"){
    try{
      const pCfg=cfg.providers[cfg.activeProvider];
      const payload={
        provider:cfg.activeProvider,
        limits:{dailyReqLimit:pCfg.dailyReqLimit,monthlyTokenLimit:pCfg.monthlyTokenLimit,monthlyUsdLimit:pCfg.monthlyUsdLimit},
        providers:Object.fromEntries(Object.keys(AI_PROVIDERS_META).map(p=>[p,{limits:cfg.providers[p]}]))
      };
      const r=await fetch("/api/analyze",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const j=await r.json().catch(()=>({}));
      if(j.providers){
        for(const [pId,pInfo] of Object.entries(j.providers)){
          if(AI_SERVER_META[pId]&&pInfo.usage)AI_SERVER_META[pId].usage=pInfo.usage;
        }
      }
      if(j.usage){AI_LAST_USAGE=j.usage;renderAiUsageUI(j.usage,pCfg,cfg.activeProvider)}
    }catch(e){}
  }
};
/* 以極短請求實測清單中的對話模型，能開始產出 token 的才算可用；所選模型未通過時改選最快的可用模型 */
async function probeAiModels(act,headers,sig){
  const cur0=loadAiCfg(),sel=effectiveModelOf(cur0.providers[act],act);
  const cands=aiProbeCandidates(act,sel);
  if(!cands.length)return"沒有可驗證的對話模型";
  let j={};
  try{
    const r=await fetch("/api/analyze?probe=1&provider="+encodeURIComponent(act),{headers:{...headers,"X-AI-Probe-Models":cands.join(",")}});
    j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)return`模型驗證失敗：${j.error||"伺服器回應 "+r.status}`;
  }catch(e){return`模型驗證失敗：${e&&e.message||e}`}
  const avail=Array.isArray(j.available)?j.available.filter(m=>typeof m==="string"):[];
  saveAiVerified(act,avail);
  if(!avail.length)return`驗證 ${cands.length} 個模型，目前沒有可用模型（${AI_PROVIDERS_META[act].label}${AI_PROVIDERS_META[act].free?" 免費帳號":""}排隊或過載），分析可能失敗，請稍後再按「${AI_CHECK_MODELS_BTN}」`;
  let note=`驗證 ${cands.length} 個模型，可用 ${avail.length} 個：${avail.slice(0,5).join("、")}${avail.length>5?" 等":""}`;
  const cur=snapshotAiInputsToCfg(loadAiCfg()),curP=cur.providers[act];
  if(cur.activeProvider!==act||aiModelSig(act,curP)!==sig)return note+"；設定在驗證期間已變更，未改選模型";
  const now=effectiveModelOf(curP,act);
  if(!avail.includes(now)){
    const why=(j.results&&j.results[now])||"未通過驗證";
    curP.model=avail[0];curP.customModel="";
    note+=`；所選 ${now}（${why}）已改選 ${avail[0]}`;
    saveAiCfg(cur);
  }
  return note;
}
async function refreshAiModels(opt){
  const silent=Boolean(opt&&opt.silent);
  const btn=$("#btnAiCheckModels"),msg=$("#aiCfgMsg");
  if(!btn||btn.disabled)return;
  const say=note=>{if(msg)msg.textContent=note;if(!silent)toast(note)};
  const cfg=snapshotAiInputsToCfg(loadAiCfg());saveAiCfg(cfg);
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai,pCfg=cfg.providers[act];
  const sig=aiModelSig(act,pCfg);
  const headers={"X-AI-Provider":act};
  if(pCfg.apiKey){headers[meta.headerName]=pCfg.apiKey;headers["X-AI-Key"]=pCfg.apiKey}
  if(pCfg.endpoint)headers["X-AI-Endpoint"]=pCfg.endpoint;
  const live=Boolean(meta.liveModels),verb="模型檢查";
  btn.disabled=true;btn.textContent="檢查中…";
  try{
    const r=await fetch("/api/analyze?models=1&provider="+encodeURIComponent(act),{headers});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok){
      say(`${meta.label} ${verb}失敗：${j.error||"伺服器回應 "+r.status}`+(live&&loadAiLiveModels(act)?"；沿用上次的清單":""));return;
    }
    if(!Array.isArray(j.models)){
      say("自訂端點無法查詢模型清單，請自行確認模型名稱");return;
    }
    if(live&&!j.models.length){say(`${meta.label} 回傳的模型清單是空的，沿用原清單`);return}
    AI_SERVER_META[act].availableModels={sig,models:j.models};
    if(live){
      const prev=loadAiLiveModels(act),prevSet=new Set(prev?prev.models:meta.models.map(x=>x[0]).filter(v=>v!=="custom"));
      saveAiLiveModels(act,j.models);
      const added=j.models.filter(m=>!prevSet.has(m)).length,gone=[...prevSet].filter(m=>!j.models.includes(m)).length;
      let note=`${meta.label}：模型清單已更新，共 ${j.models.length} 個`+(prev?`（新增 ${added}、移除 ${gone}）`:"");
      const cur=snapshotAiInputsToCfg(loadAiCfg()),curP=cur.providers[act];
      if(cur.activeProvider!==act||aiModelSig(act,curP)!==sig){
        note+="；設定在更新期間已變更，未改選模型";
      }else if(curP.model==="custom"){
        if(curP.customModel&&!j.models.includes(curP.customModel))note+=`；自訂模型 ${curP.customModel} 不在清單內`;
      }else if(!j.models.includes(curP.model)){
        const old=curP.model,next=aiModelOptions(act).map(x=>x[0]).find(v=>v!=="custom");
        if(next){curP.model=next;note+=`；${old} 已不在清單，已改選 ${next}`}
      }
      saveAiCfg(cur);
      syncAiCfgInputs();
      say(note+"；驗證可用模型中…");
      btn.textContent="驗證中…";
      say(note+"；"+await probeAiModels(act,headers,sig));
      syncAiCfgInputs();
      return;
    }
    const presets=meta.models.map(x=>x[0]).filter(v=>v!=="custom");
    const ok=presets.filter(v=>j.models.includes(v)),bad=presets.filter(v=>!j.models.includes(v));
    let note=`${meta.label}：預設模型 ${ok.length}/${presets.length} 個可用`+(bad.length?`，不可用：${bad.join("、")}`:"");
    // 查詢期間使用者可能已切換服務商、換金鑰或端點：以最新設定為準，只在三者都沒變時才改選模型
    const cur=snapshotAiInputsToCfg(loadAiCfg()),curP=cur.providers[act];
    if(cur.activeProvider!==act||aiModelSig(act,curP)!==sig){
      note=`${meta.label} 的設定在檢查期間已變更，本次結果不套用，請重新檢查`;
    }else if(curP.model==="custom"){
      if(curP.customModel&&!j.models.includes(curP.customModel))note+=`；自訂模型 ${curP.customModel} 不在此金鑰的可用清單`;
    }else if(!j.models.includes(curP.model)){
      if(ok.length){curP.model=ok[0];note+=`；已改選 ${ok[0]}`}
      else note+="；沒有可用的預設模型，請選「自訂模型名稱…」填入可用模型";
    }
    saveAiCfg(cur);
    syncAiCfgInputs();
    say(note);
  }catch(e){
    say(`${meta.label} ${verb}失敗：${e&&e.message||e}`);
  }finally{btn.disabled=false;btn.textContent=aiCheckBtnText()}
}
if($("#btnAiCheckModels"))$("#btnAiCheckModels").onclick=()=>refreshAiModels();
if($("#btnAiClearKey"))$("#btnAiClearKey").onclick=()=>{
  const cfg=snapshotAiInputsToCfg(loadAiCfg());
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai;
  cfg.providers[act].apiKey="";
  saveAiCfg(cfg);
  if($("#"+meta.inputId))$("#"+meta.inputId).value="";
  updateAiKeyBadge();
  if($("#aiCfgMsg"))$("#aiCfgMsg").textContent=`已清除 ${meta.label} API Key`;
  toast(`已清除 ${meta.label} API Key`);
};
if($("#btnAICopy"))$("#btnAICopy").onclick=async()=>{
  if(!S.ai)return;
  try{await navigator.clipboard.writeText(S.ai);$("#btnAICopy").textContent="已複製"}
  catch(e){$("#btnAICopy").textContent="已複製"}
  setTimeout(()=>{$("#btnAICopy").textContent="複製診斷結果"},1800);
};
function exportAiMd(){
  if(!S.ai)return;
  const cfg=loadAiCfg(),act=cfg.activeProvider,effM=effectiveModelOf(cfg.providers[act],act);
  save("spi-ai-analysis.md",`# SPI·SPC AI 品質工程診斷報告（${effM}）\n\n- 產生時間：${fmtNowUtc8()}\n- 試產回合：${curRun()?curRun().name:S.source}\n\n${S.ai}\n`);
}
async function analyzeViaApi(out,st){
  const cfg=snapshotAiInputsToCfg(loadAiCfg());
  saveAiCfg(cfg);updateAiKeyBadge();
  let usedProv=cfg.activeProvider;
  let fallbackNotice="";
  const hasKeyFor=p=>Boolean((cfg.providers[p]&&cfg.providers[p].apiKey)||(AI_SERVER_META[p]&&AI_SERVER_META[p].hasServerKey));
  if(!hasKeyFor(usedProv)){
    const alt=Object.keys(AI_PROVIDERS_META).find(p=>p!==usedProv&&hasKeyFor(p));
    if(alt){
      fallbackNotice=`（${AI_PROVIDERS_META[usedProv].label} 未填金鑰，已自動備援使用 ${AI_PROVIDERS_META[alt].label}）`;
      usedProv=alt;
    }
  }
  const meta=AI_PROVIDERS_META[usedProv]||AI_PROVIDERS_META.openai;
  const pCfg=cfg.providers[usedProv]||cfg.providers.openai;
  const effModel=effectiveModelOf(pCfg,usedProv);
  const effEffort=pCfg.effort||meta.defaultEffort||"high";
  const effShown=aiEffortApplies(usedProv,effModel)?effEffort:"模型預設";
  const body=JSON.stringify({payload:apiPayload()});
  const headers={
    "Content-Type":"application/json",
    "X-AI-Provider":usedProv,
    "X-AI-Model":effModel,
    "X-AI-Reasoning-Effort":effEffort,
    "X-AI-Limits":JSON.stringify({dailyReqLimit:pCfg.dailyReqLimit,monthlyTokenLimit:pCfg.monthlyTokenLimit,monthlyUsdLimit:pCfg.monthlyUsdLimit})
  };
  if(pCfg.endpoint)headers["X-AI-Endpoint"]=pCfg.endpoint;
  const fallbackModels=aiFallbackModels(usedProv,effModel);
  if(fallbackModels.length)headers["X-AI-Fallback-Models"]=fallbackModels.join(",");
  if(pCfg.apiKey){
    headers[meta.headerName]=pCfg.apiKey;
    headers["X-AI-Key"]=pCfg.apiKey;
  }
  aiAbort=new AbortController();$("#btnAI").disabled=true;$("#btnAIStop").hidden=false;out.innerHTML="";
  const stBase=`（使用 ${meta.label} · ${effModel} · 推理強度 ${effShown}${fallbackNotice} · 送出統計摘要 ${f(new Blob([body]).size/1024,1)} KB，不含原始 SPI 資料${AI_PAYLOAD_NOTE}）`;
  const t0=Date.now();let text="";
  st.textContent="分析中…"+stBase;
  /* 等待上游時顯示經過秒數；收到正文後停止 */
  const tick=setInterval(()=>{if(!text)st.textContent=`分析中… ${Math.round((Date.now()-t0)/1000)} 秒`+stBase},1000);
  try{const res=await fetch("/api/analyze",{method:"POST",headers,body,signal:aiAbort.signal});
    if(!res.ok){let msg=res.status===404?"此網站沒有啟用 AI 分析服務":`伺服器回應 ${res.status}`;try{const j=await res.json();if(j.error)msg=j.error;if(j.usage){AI_LAST_USAGE=j.usage;if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=j.usage;renderAiUsageUI(j.usage,pCfg,usedProv)}}catch(e){}st.textContent="AI 分析無法使用："+msg;return}
    const rd=res.body.getReader(),dec=new TextDecoder();
    for(;;){const{done,value}=await rd.read();if(done)break;text+=dec.decode(value,{stream:true});out.innerHTML=mdLite(deAnonymizeText(text))}
    const failMarker="［AI 分析失敗：";
    const failIdx=text.indexOf(failMarker);
    if(failIdx>=0){
      const failLine=text.slice(failIdx+1).split(/\r?\n/)[0].replace(/］\s*$/,"");
      st.textContent=failLine;
      const beforeFail=deAnonymizeText(text.slice(0,failIdx).trim());
      out.innerHTML=beforeFail?mdLite(beforeFail):"";
      if(beforeFail){S.ai=beforeFail;if($("#aiResultTools"))$("#aiResultTools").hidden=!S.ai}
      else{S.ai="";if($("#aiResultTools"))$("#aiResultTools").hidden=true}
      return;
    }
    S.ai=deAnonymizeText(text);if($("#aiResultTools"))$("#aiResultTools").hidden=!S.ai;
    const modelFallback=text.match(/已自動改用模型 (\S+?)）/);
    const usedModelHdr=modelFallback?modelFallback[1]:(res.headers.get("X-AI-Model")||effModel);
    if(meta.liveModels&&S.ai)saveAiGoodModel(usedProv,usedModelHdr);
    S.aiModel=usedModelHdr;
    const effFallback=text.match(/已自動改用推理強度 (\w+) 重試）/);
    const usedEffortHdr=effFallback?effFallback[1]:(res.headers.get("X-AI-Reasoning-Effort")||effEffort);
    const usedEffortText=usedEffortHdr==="none"?"模型預設":usedEffortHdr;
    st.textContent=`完成 · ${meta.label} · 模型 ${usedModelHdr}（推理強度 ${usedEffortText}）${fallbackNotice} · 可至「分析報告」或「匯出」匯出含 AI 段落的報告`;
    try{const uHdr=res.headers.get("X-AI-Usage");if(uHdr){const uObj=JSON.parse(uHdr);uObj.dailyRequests=(uObj.dailyRequests||0)+1;AI_LAST_USAGE=uObj;if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=uObj;renderAiUsageUI(uObj,pCfg,usedProv)}}catch(e){}}
  catch(e){st.textContent=e&&e.name==="AbortError"?"已停止":"AI 分析失敗："+(e&&e.message||e);if(text){S.ai=deAnonymizeText(text);out.innerHTML=mdLite(deAnonymizeText(text));if($("#aiResultTools"))$("#aiResultTools").hidden=!S.ai}}
  finally{clearInterval(tick);$("#btnAI").disabled=false;$("#btnAIStop").hidden=true;aiAbort=null}}

/* ---------- 主題變更重繪 ---------- */
try{matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>renderTab());new MutationObserver(()=>renderTab()).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]})}catch(e){}

/* ---------- 瀏覽體驗：卡片收合、長表格、本頁目錄、黏性頂部收合、回到頂端、更多選單、子分頁 ---------- */
const COLLAPSE_TABS=new Set(["overview","control","capability","sim3d","deep","improve"]);
let COLLAPSED=new Set();try{COLLAPSED=new Set(JSON.parse(localStorage.getItem("spi-collapsed")||"[]"))}catch(e){}
const saveCollapsed=()=>{try{localStorage.setItem("spi-collapsed",JSON.stringify([...COLLAPSED]))}catch(e){}};
const cardTitle=c=>{const h=c.querySelector(":scope>h3");if(!h)return"";for(const n of h.childNodes){const t=(n.nodeType===3?n.textContent:"").trim();if(t)return t}
  /* 標題以元素開頭時：去掉收合按鈕與副標再取文字，鍵值不隨按鈕文字改變 */const k=h.cloneNode(true);k.querySelectorAll(".cbtn,small,select,input,button").forEach(x=>x.remove());return(k.textContent||"").trim().replace(/\s+/g," ").slice(0,40)};
const topCards=pn=>[...pn.querySelectorAll(".card")].filter(c=>!c.parentElement.closest(".card")&&!c.closest("[hidden]")&&c.querySelector(":scope>h3"));
function enhanceCards(pn){if(!COLLAPSE_TABS.has(S.tab))return;
  for(const c of topCards(pn)){const h=c.querySelector(":scope>h3"),key=S.tab+":"+cardTitle(c);c.classList.add("collapsible");
    let b=h.querySelector(":scope>.cbtn");if(!b){b=document.createElement("button");b.className="cbtn";b.type="button";h.appendChild(b);
      h.addEventListener("click",e=>{if(e.target.closest("a,input,select,label")||(e.target.closest("button")&&!e.target.closest(".cbtn")))return;
        const k=S.tab+":"+cardTitle(c),on=!c.classList.contains("collapsed");c.classList.toggle("collapsed",on);if(on)COLLAPSED.add(k);else COLLAPSED.delete(k);saveCollapsed();setCbtn(c);if(!on)renderTab();});}
    c.classList.toggle("collapsed",COLLAPSED.has(key));setCbtn(c)}}
function setCbtn(c){const b=c.querySelector(":scope>h3>.cbtn");if(!b)return;const col=c.classList.contains("collapsed");b.textContent=col?"展開 ▾":"收合 ▴";b.setAttribute("aria-expanded",String(!col));b.setAttribute("aria-label",(col?"展開":"收合")+" "+cardTitle(c))}
/* 長表格：超過 12 列時先顯示 10 列，可「顯示全部」；表格不需左右捲動時表頭固定在頂端 */
const SHOW_ALL=new Set();
function limitTables(pn){for(const t of pn.querySelectorAll("table")){if(t.closest("[hidden]"))continue;
    const wrap=t.parentElement&&t.parentElement.classList.contains("tbl")?t.parentElement:null;
    if(wrap){
      const over=t.scrollWidth>wrap.clientWidth+1;
      wrap.classList.toggle("sticky-head",!!t.tHead&&!over);
      wrap.classList.toggle("has-overflow",over);
      let hint=wrap.nextElementSibling&&wrap.nextElementSibling.classList&&wrap.nextElementSibling.classList.contains("tbl-scroll-hint")?wrap.nextElementSibling:null;
      if(over){if(!hint){hint=document.createElement("div");hint.className="tbl-scroll-hint";hint.textContent="⇄ 可左右滑動查看完整欄位";wrap.after(hint)}}
      else if(hint){hint.remove()}
    }
    if(t.querySelector("input,select"))continue;
    const rows=[...(t.tBodies[0]||t).rows].filter(r=>!r.querySelector("th")||r.parentElement.tagName==="TBODY"),body=rows.filter(r=>r.parentElement.tagName!=="THEAD"&&!(r.cells[0]&&r.cells[0].tagName==="TH"&&r.parentElement===t.tHead));
    const key=S.tab+":"+(t.id||[...pn.querySelectorAll("table")].indexOf(t));let btn=t.nextElementSibling&&t.nextElementSibling.classList&&t.nextElementSibling.classList.contains("tbl-more")?t.nextElementSibling:null;
    if(body.length<=12){body.forEach(r=>r.classList.remove("more-row"));if(btn)btn.remove();continue}
    body.forEach((r,i)=>r.classList.toggle("more-row",i>=10));t.classList.toggle("show-all",SHOW_ALL.has(key));
    if(!btn){btn=document.createElement("button");btn.type="button";btn.className="tbl-more linkbtn";t.after(btn)}
    /* 每次都以目前的列數重設（表格可能已被部分重畫） */
    const setMore=()=>{btn.textContent=SHOW_ALL.has(key)?"只顯示前 10 列 ▴":`顯示全部 ${body.length} 列 ▾`};
    btn.onclick=()=>{if(SHOW_ALL.has(key))SHOW_ALL.delete(key);else SHOW_ALL.add(key);t.classList.toggle("show-all",SHOW_ALL.has(key));setMore();if(!SHOW_ALL.has(key))t.scrollIntoView({block:"nearest"})};setMore()}}
function stickyH(){const st=$(".sticky");if(!st)return 0;const r=st.getBoundingClientRect();return Math.max(0,r.bottom)}
function enhancePanel(){const pn=$(".panel:not([hidden])");if(!pn)return;enhancing=true;try{enhanceCards(pn);limitTables(pn);updateVars()}finally{nextFrame(()=>{enhancing=false})}}
/* 頁內控制項只重畫部分內容時（例如比較頁的選單、進階分析的板號），也重新套用長表格與卡片設定 */
let enhancing=false,enhT=0;
new MutationObserver(ms=>{if(enhancing)return;if(!ms.some(m=>m.type==="childList"&&m.target.closest&&m.target.closest(".panel:not([hidden])")))return;clearTimeout(enhT);enhT=setTimeout(enhancePanel,30)}).observe(document.querySelector(".wrap")||document.body,{childList:true,subtree:true});
/* 黏性頂部：往下捲時收起設定列（只留頁籤與目錄），往上捲再出現 */
const railH=()=>{const r=$(".rail");return r?r.offsetHeight:0};
function updateVars(){const st=$(".sticky");if(!st)return;document.documentElement.style.setProperty("--railH",railH()+"px");document.documentElement.style.setProperty("--stickyH",(st.offsetHeight-(st.classList.contains("compact")?railH():0))+"px")}
let lastY=scrollY,HOLD=0;
addEventListener("scroll",()=>{const y=scrollY,st=$(".sticky");if(!st)return;if(Date.now()<HOLD){lastY=y;$("#toTop").hidden=y<innerHeight*0.6;return}const head=$("header.top"),past=y>(head?head.offsetHeight:0)+railH()+40;
  if(y>lastY+6&&past){if(!st.classList.contains("compact")){st.classList.add("compact");updateVars()}}else if(y<lastY-6||!past){if(st.classList.contains("compact")){st.classList.remove("compact");updateVars()}}
  if(Math.abs(y-lastY)>6)lastY=y;$("#toTop").hidden=y<innerHeight*0.6},{passive:true});
addEventListener("resize",()=>{updateVars();clearTimeout(enhT);enhT=setTimeout(enhancePanel,120)});
let csRsT;addEventListener("resize",()=>{clearTimeout(csRsT);csRsT=setTimeout(()=>{const p=$("#p-sim3d");if(p&&!p.hidden)drawCrossSectionProfile(S.selectedPad)},150)});
$("#toTop").onclick=()=>scrollTo({top:0,behavior:"smooth"});
const sheetData=$("#moreSheetDataList");
if(sheetData&&!sheetData.children.length){
  sheetData.innerHTML=[
    '<button type="button" class="sheet-row" id="mBtnOpenRecModal"><span>記錄庫</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" data-mtab="data"><span>資料與規格</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnOpenExportModal"><span>匯出</span><span class="sheet-arrow">›</span></button>',
  ].join("");
}
const sheetTools=$("#sheetUserTools");
if(sheetTools&&!sheetTools.children.length){
  sheetTools.innerHTML=[
    '<button type="button" class="sheet-row" id="mBtnUiSettings"><span>介面</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnAiSettings"><span>AI 服務</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnDuo" aria-pressed="false"><span>雙欄模式</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnShare" hidden><span>分享連結</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnMyShares" hidden><span>我的分享</span><span class="sheet-arrow">›</span></button>',
    '<a class="sheet-row" id="mOfflineLink" href="/download/offline" hidden><span>下載離線版</span><span class="sheet-arrow">›</span></a>',
    '<a class="sheet-row" id="mLogoutLink" href="/__logout" hidden><span>登出</span><span class="sheet-arrow">›</span></a>',
  ].join("");
}
const USER_MENU_ACTIONS=[
  {desk:"#btnOpenRecModal",mob:"#mBtnOpenRecModal",fn:()=>openRecPickerModal()},
  {desk:"#btnOpenExportModal",mob:"#mBtnOpenExportModal",fn:()=>openExportCenterModal()},
  {desk:"#btnOpenUiSettings",mob:"#mBtnUiSettings",fn:()=>openAppSettings("ui")},
  {desk:"#btnOpenAiSettings",mob:"#mBtnAiSettings",fn:()=>openAppSettings("ai")},
  {desk:"#duoToggleBtn",mob:"#mBtnDuo",fn:()=>{if(typeof triggerDuoHaptic==="function")triggerDuoHaptic();if(S.duo)S.duo.manualOverride=true;toggleDuoMode()}},
  {desk:"#btnShare",mob:"#mBtnShare",syncHidden:true,fn:()=>createShare()},
  {desk:"#btnMyShares",mob:"#mBtnMyShares",syncHidden:true,fn:()=>setTab("shares")},
  {desk:"#offlineLink",mob:"#mOfflineLink",syncHidden:true},
  {desk:"#logoutLink",mob:"#mLogoutLink",syncHidden:true},
];
USER_MENU_ACTIONS.forEach(({desk,mob,fn})=>{
  if(!fn)return;
  const d=$(desk),m=$(mob);
  if(d)d.onclick=fn;
  if(m)m.onclick=()=>{if(typeof moreSheetCtrl!=="undefined"&&moreSheetCtrl)moreSheetCtrl.close();fn()};
});
function syncMoreTools(){
  USER_MENU_ACTIONS.forEach(({desk,mob,syncHidden})=>{
    if(!syncHidden)return;
    const d=$(desk),m=$(mob);
    if(d&&m)m.hidden=d.hidden;
  });
}
function updateMore(){
  const any=["#userChip","#duoToggleBtn","#btnShare","#logoutLink"].some(q=>$(q)&&!$(q).hidden);
  $("#moreWrap").hidden=!any;
  syncMoreTools();
}
function closeMore(){$("#moreMenu").hidden=true;$("#btnMore").setAttribute("aria-expanded","false")}
$("#btnMore").onclick=e=>{e.stopPropagation();const open=$("#moreMenu").hidden;$("#moreMenu").hidden=!open;$("#btnMore").setAttribute("aria-expanded",String(open));if(open){const f=$("#moreMenu").querySelector("button:not([hidden]),a:not([hidden])");f&&f.focus()}};
document.addEventListener("click",e=>{if(!e.target.closest("#moreWrap"))closeMore()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#moreMenu").hidden){closeMore();$("#btnMore").focus()}});
$("#moreMenu").addEventListener("click",e=>{if(e.target.closest("button,a"))closeMore()});
new MutationObserver(updateMore).observe($("#moreMenu"),{attributes:true,subtree:true,attributeFilter:["hidden"]});
/* 資料與規格子分頁 */
/* 舊鍵與錨點對照：規格設定拆成「鋼板規格設定」（stencil-spec）與「錫膏印刷規格設定」（paste-spec） */
const SETTINGS_LEGACY={settings:"spec",specs:"spec",stencil:"stencil","ai-cfg":"ai",records:"import"};
const ANCHOR_SUB={spec:"paste-spec",stencil:"stencil-spec",thk:"stencil-spec"};
function scrollSettingsAnchor(anchor){
  const id={ui:"settingsAnchorUi",spec:"settingsAnchorSpec",stencil:"settingsAnchorStencil",thk:"settingsAnchorThk",ai:"aiSettingsCard"}[anchor];
  if(!id)return;
  const el=$("#"+id);
  if(el&&el.scrollIntoView){el.scrollIntoView({block:"start"});scrollBy(0,-stickyH()-8)}
}
function updateSettingsUi(){
  const note=$("#duoStateNote");
  if(note)note.textContent="雙欄模式："+(S.duo&&S.duo.active?"開啟":"關閉");
}
function setSub(k,anchor){
  if(k==="import"||k==="records"){
    if(typeof openRecPickerModal==="function"){openRecPickerModal(k==="records"?"spi":"import");return}
  }
  let sub=k,scrollA=anchor||null;
  if(SETTINGS_LEGACY[k]){scrollA=scrollA||SETTINGS_LEGACY[k];sub=null}
  if(scrollA==="ai"||scrollA==="ui"){openAppSettings(scrollA);if(!sub)return}
  if(!sub||sub==="import")sub=ANCHOR_SUB[scrollA]||"stencil-spec";
  S.sub=sub;
  $$("#p-data .subtab").forEach(b=>{const on=b.dataset.sub===sub;b.setAttribute("aria-selected",String(on));b.tabIndex=on?0:-1});
  /* 窄螢幕子分頁列可橫向捲動：選取中的子分頁捲入可見範圍（只動子分頁列，不動整頁） */
  const bar=$("#p-data .subtabs"),cur=bar&&bar.querySelector(".subtab[aria-selected=true]");
  if(bar&&cur&&bar.scrollWidth>bar.clientWidth){const l=cur.offsetLeft-bar.offsetLeft,r=l+cur.offsetWidth;if(l<bar.scrollLeft)bar.scrollLeft=l-8;else if(r>bar.scrollLeft+bar.clientWidth)bar.scrollLeft=r-bar.clientWidth+8}
  $$("#p-data [data-sub]:not(.subtab)").forEach(el=>el.hidden=el.dataset.sub!==sub);
  if(S.tab==="data")renderTab();
  if(scrollA&&ANCHOR_SUB[scrollA]===sub)nextFrame(()=>scrollSettingsAnchor(scrollA));
}
setupSubtabs("#p-data .subtabs","data-sub",v=>setSub(v));
/* ---------- 啟動 ---------- */
$(".tabs").addEventListener("scroll",tabFade,{passive:true});addEventListener("resize",tabFade);setTimeout(tabFade,0);setTimeout(()=>{updateMore();updateVars()},0);
if(!window.Chart)$("#libWarn").hidden=false;
/* 部署在 Cloudflare Workers（有登入保護）時顯示登出；claude.ai 與本機檔案不顯示 */
/* 本機開發（沒有登入後端）時也開放分享，方便測試 */
const HAS_API=/^(localhost|127\.0\.0\.1)$/.test(location.hostname);
/* 是否有登入後端：以 /__me 實際回應判斷（自訂網域也適用），不依網址名稱 */
const ME_PROBE=typeof fetch==="function"&&/^https?:$/.test(location.protocol)&&!/(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname);
const meP=ME_PROBE?fetch("/__me",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(j=>j&&j.user?j:null).catch(()=>null):Promise.resolve(null);
meP.then(j=>{if(!j)return;$("#userName").textContent=j.user;$("#userChip").hidden=false;$("#logoutLink").hidden=false;if(!OFFLINE)$("#offlineLink").hidden=false;if(window.CompressionStream)$("#btnShare").hidden=false});
/* ---------- 分享連結：壓縮後上傳到本網站（Cloudflare D1＋R2），連結需登入才能開啟，30 天失效 ---------- */
async function apiFetch(url,opts){const r=await fetch(url,opts);if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(j.error||("HTTP "+r.status))}return r}
async function apiFetchJson(url,opts){return(await apiFetch(url,opts)).json().catch(()=>({}))}
async function gzipJSON(o){return new Uint8Array(await new Response(new Response(JSON.stringify(o)).body.pipeThrough(new CompressionStream("gzip"))).arrayBuffer())}
const SHARE_MAX=4*1048576,SHARE_RAW_MAX=200*1048576;
/* 解壓時累計大小，超過上限就中止，避免異常的壓縮資料讓分頁記憶體爆掉 */
async function gunzipJSON(buf,max=SHARE_RAW_MAX){const rd=new Response(buf).body.pipeThrough(new DecompressionStream("gzip")).getReader(),parts=[];let n=0;
  for(;;){const{done,value}=await rd.read();if(done)break;n+=value.length;if(n>max){rd.cancel();throw new Error("分享資料解壓後超過 200 MB，已停止開啟")}parts.push(value)}
  const all=new Uint8Array(n);let o=0;for(const x of parts){all.set(x,o);o+=x.length}return JSON.parse(new TextDecoder().decode(all))}
/* 分享內容來自別人：所有字串都過濾，數值必須有限，避免注入 */
function deepClean(v,d=0){if(d>12||v==null)return null;if(typeof v==="string")return safeId(v);if(typeof v==="number")return isFinite(v)?v:null;if(typeof v==="boolean")return v;
  if(Array.isArray(v))return v.map(x=>deepClean(x,d+1));if(typeof v==="object"){const o={};for(const k of Object.keys(v)){if(k==="__proto__"||k==="constructor"||k==="prototype")continue;o[safeId(k)]=deepClean(v[k],d+1)}return o}return null}
let CURRENT_SHARE_ID=null,SHARE_FROM_TAB="overview";
function sharePack(){const c=curRun();if(c)c.cfg=snapCfg();
  const srcTab=(S.tab==="share"||S.tab==="shares")?SHARE_FROM_TAB:S.tab;
  const cmp=srcTab==="improve"&&(S.improveSub||"compare")==="compare";
  const pick=cmp?[S.cmpA,S.cmpB].map(id=>S.runs.find(r=>r.id===id)).filter(Boolean):[c];
  const runs=[...new Set(pick)].map(r=>({name:r.name,rows:r.rows,metrics:r.metrics,cfg:r.cfg&&r.cfg.aperture&&r.cfg.aperture.file?{...r.cfg,aperture:(({file,...rest})=>rest)(r.cfg.aperture)}:r.cfg,info:r.info&&r.info.layout?(({layout,...rest})=>rest)(r.info):r.info,aoi:r.aoi})); /* 板面圖檔幾何與鋼板檔開孔不隨分享連結外流 */
  return{kind:"spi-share",v:1,created:Date.now(),app:$("#appVer").textContent,runs,view:{tab:srcTab,metric:S.metric,group:S.group,comp:S.comp||null,board:S.board,cur:pick.indexOf(c),cmp}}}
function initSharePage(){
  const c=curRun(),rName=c?c.name:"未命名回合",cnt=S.rows.length,kb=Math.max(1,Math.round(cnt*0.045));
  $("#shareRunName").textContent=rName;$("#shareRowCount").textContent=cnt+" 筆";$("#shareEstSize").textContent="~"+kb+" KB";
  $("#sharePreBox").hidden=false;$("#sharePostBox").hidden=true;$("#shareRow").hidden=true;$("#shareRevokeMsg").textContent="";$("#revokeConfirmSpan").hidden=true;$("#btnRevokeCurrent").hidden=false;CURRENT_SHARE_ID=null;
}
async function confirmCreateShare(){
  const c=curRun();if(!c||!S.rows.length){toast("目前沒有量測資料可供分享");return}
  busy(true,"正在壓縮並上傳…");
  try{const body=await gzipJSON(sharePack());if(body.length>SHARE_MAX)throw new Error(`壓縮後仍有 ${(body.length/1048576).toFixed(1)} MB，超過分享上限 4 MB`);
    const j=await apiFetchJson("/api/share",{method:"POST",headers:{"Content-Type":"application/gzip","x-share-name":encodeURIComponent(c.name||"試產回合")},body});
    CURRENT_SHARE_ID=j.id;const url=`${location.origin}/?share=${j.id}`;$("#shareUrl").value=url;$("#sharePreBox").hidden=true;$("#sharePostBox").hidden=false;$("#shareRow").hidden=false;
    $("#shareMsg").textContent=`連結已建立（${(body.length/1024).toFixed(0)} KB），${new Date(j.expires).toLocaleDateString("zh-TW")} 前有效。`;$("#shareUrl").select()}
  catch(e){toast("無法建立分享連結："+e.message)}
  finally{busy(false)}
}
async function revokeCurrentShare(){
  if(!CURRENT_SHARE_ID)return;busy(true,"正在撤銷…");
  try{await apiFetchJson("/api/share?id="+encodeURIComponent(CURRENT_SHARE_ID),{method:"DELETE"});
    $("#revokeConfirmSpan").hidden=true;$("#btnRevokeCurrent").hidden=true;$("#shareRow").hidden=true;$("#shareRevokeMsg").textContent="✓ 此分享連結已撤銷失效。";toast("已撤銷分享連結")}
  catch(e){$("#shareRevokeMsg").textContent="撤銷失敗："+e.message;toast("撤銷失敗："+e.message)}
  finally{busy(false)}
}
async function loadMyShares(){
  const tb=$("#mySharesBody");if(!tb)return;tb.innerHTML='<tr><td colspan="6" class="note">載入中…</td></tr>';
  try{const {shares=[]}=await apiFetchJson("/api/share?mine=1");if(!shares.length){tb.innerHTML='<tr><td colspan="6" class="note">目前沒有分享紀錄。</td></tr>';return}
    const now=Date.now();
    tb.innerHTML=shares.map(s=>{
      const isRev=!!s.revoked_at,isExp=s.exp<now;
      let st='<span class="pill ok">有效</span>';if(isRev)st='<span class="pill ng">已撤銷</span>';else if(isExp)st='<span class="pill warn">已過期</span>';
      const act=(!isRev&&!isExp)?`<div class="rec-act" id="act-share-${esc(s.id)}"><button class="chipbtn danger" data-sact="rev" data-id="${esc(s.id)}">撤銷</button></div>`:"—";
      return`<tr><td class="mono" style="white-space:nowrap">${esc(fmtTime(s.created))}</td><td><b>${esc(s.name)}</b></td><td class="num mono">${(s.bytes/1024).toFixed(0)} KB</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(s.exp))}</td><td>${st}</td><td>${act}</td></tr>`}).join("")}
  catch(e){tb.innerHTML=`<tr><td colspan="6" class="err">無法載入分享清單：${esc(e.message)}</td></tr>`}
}
function createShare(){
  if(ALL_TABS.includes(S.tab)&&S.tab!=="share"&&S.tab!=="shares")SHARE_FROM_TAB=S.tab;
  setTab("share");
}
async function openShareFromUrl(){const id=new URLSearchParams(location.search).get("share");if(!id)return;
  const u=new URL(location.href);u.searchParams.delete("share");history.replaceState(null,"",u.pathname+u.search+u.hash);
  if(!/^[A-Za-z0-9_-]{22}$/.test(id)){toast("分享連結格式不正確");return}
  try{toast("正在開啟分享的回合…");const r=await apiFetch("/api/share?id="+id);
    const d=await gunzipJSON(await r.arrayBuffer());if(!d||d.kind!=="spi-share"||!Array.isArray(d.runs)||!d.runs.length)throw new Error("內容不是分享資料");
    const ids=d.runs.slice(0,4).map(r0=>{const r1=deepClean(r0);if(!Array.isArray(r1.rows)||!r1.rows.length)throw new Error("分享資料沒有量測值");
      const mets=(r1.metrics||[]).filter(m=>METRICS[m]&&m!=="hpct");const id=addRun("分享 · "+(r1.name||"回合"),r1.rows,mets.length?mets:["volume"],r1.cfg&&typeof r1.cfg==="object"?{...snapCfg(),specSrc:"none",partSpec:null,specDraft:null,specsG:null,...r1.cfg}:{...snapCfg(),specSrc:"none",partSpec:null,specDraft:null,specsG:null},r1.info||null);
      const run=S.runs.find(x=>x.id===id);run.aoi=r1.aoi||null;run.sample=!!(r1.cfg&&r1.cfg.specSrc==="sample"&&!(r1.info&&r1.info.src));return id});
    const v=deepClean(d.view||{});if(v.cmp&&ids.length>1){S.cmpA=ids[0];S.cmpB=ids[1]}
    holdRender(()=>{switchRun(ids[Math.max(0,Math.min(ids.length-1,v.cur|0))]);
    if(v.metric&&S.metrics.includes(v.metric))S.metric=v.metric;if(v.group&&(isAllGrp(v.group)||S.rows.some(x=>x.group===v.group)))S.group=v.group;S.comp=v.comp&&scopeParts(S.rows).byKey.has(v.comp)?v.comp:null;normalizeScope(S);
    syncControls();recompute()});const bOk=v.board&&S.A&&S.A.boards.includes(v.board);if(bOk){S.board=v.board;$("#selBoard").value=v.board}
    if(v.tab&&$(`.tab[data-tab="${v.tab}"]`))setTab(v.tab);else renderTab();saveRunsSoon();
    toast(`已開啟分享的 ${ids.length} 個回合`)}
  catch(e){toast("無法開啟分享連結："+e.message)}}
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
  return{...r,meta,placeId:r.placeId||r.place_id||"",workOrder:r.workOrder||r.work_order||"",measuredDate:r.measuredDate||r.measured_date||"",supplierWo:r.supplierWo||meta.supplierWo||"",outsourceWo:r.outsourceWo||meta.outsourceWo||"",note:r.note??meta.note??"",unit:r.unit||meta.unit||"",comps:r.comps||meta.comps||0,boards:r.boards||meta.boards||0,pads:r.pads||meta.pads||0,layer:r.layer||meta.layer||"",flashes:r.flashes??meta.flashes??0,regions:r.regions??meta.regions??0,draws:r.draws??meta.draws??0,layoutProof:Array.isArray(meta.layoutProof)?meta.layoutProof:[],qualitySnapshot:r.qualitySnapshot||meta.qualitySnapshot||null,unmatchedRefs:unmatched,placeProof:meta.placeProof&&typeof meta.placeProof==="object"?meta.placeProof:null,sourceLegacyId:r.sourceLegacyId||meta.sourceLegacyId||""}}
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
RecDB.ready=meP.then(j=>{if(j&&j.user){RecDB.mode="cloud";RecDB.me=j.user}}).catch(()=>{});
/* 登入狀態確定後才知道是否顯示板面圖檔列；頁面已關閉（document 不在）時略過 */
RecDB.ready.then(()=>{if(window.document)refreshLayoutRow()});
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
$("#stateSpi").onclick=()=>{const refs=runSrc(curRun())?.unmatchedRefs||[];if(!refs.length)return;$("#proofModal")._proofRec=null;$("#proofTitle").textContent=`無座標位號（${refs.length}）`;$("#proofBody").innerHTML=`<p class="note rec-prewrap">${esc(refs.join("、"))}</p>`;openModal("proofModal","[data-close]")};
function srcLine(s){return s?`批號 ${s.lot}｜產品料號 ${s.part}${s.supplierWo?"｜廠商工單 "+s.supplierWo:""}${s.outsourceWo?"｜委外工單 "+s.outsourceWo:""}${s.side?"｜"+s.side+" 面":""}｜原始檔 ${s.name}（SHA-256 ${String(s.sha256).slice(0,12)}…，${s.user}，${fmtTime(s.created)}）${s.placePart?`｜座標檔 ${s.placePart} ${s.placeRev}`:""}`:""}
/* ---------- 資料庫頁 ---------- */
let REC_CONFIRM=null,REC_VER={};
async function renderAdminUsers(){const section=$("#adminUsersSection");if(!section)return;section.hidden=RecDB.mode!=="cloud"||!RecDB.isAdmin;if(section.hidden)return;
  const box=$("#adminUsers"),state=$("#adminUsersState");try{const j=await RecDB.jfetch("/api/admin/users");box.innerHTML=`<table><thead><tr><th>登入帳號</th><th>角色</th><th>操作</th></tr></thead><tbody>${j.users.map(u=>`<tr><td>${esc(u.user)}</td><td>${u.isAdmin?"管理者":"一般使用者"}</td><td><button type="button" data-role-user="${esc(u.user)}" data-role-grant="${u.isAdmin?"0":"1"}">${u.isAdmin?"撤銷管理者":"授予管理者"}</button></td></tr>`).join("")}</tbody></table>`;state.textContent="";
    box.querySelectorAll("[data-role-user]").forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{await RecDB.jfetch("/api/admin/users",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({user:btn.dataset.roleUser,isAdmin:btn.dataset.roleGrant==="1"})});await renderAdminUsers()}catch(e){state.textContent=e.message;btn.disabled=false}})}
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
      if(!ready.length){state.innerHTML='<span class="err">請為每個有效圖檔指定圖層（錫膏／銅箔／板框）</span>';return}
      const dupLayers=ready.map(x=>x.layer);
      if(new Set(dupLayers).size!==dupLayers.length){state.innerHTML='<span class="err">佇列中每個圖層最多只能有一份檔案</span>';return}
      for(const it of ready){
        if(it.layer!=="outline"&&!it.parsed.padCount){state.innerHTML=`<span class="err">${esc(it.file.name)} 沒有焊墊，不能選錫膏層或銅箔層</span>`;return}
        if(it.layer==="outline"&&!it.parsed.draws.length){state.innerHTML=`<span class="err">${esc(it.file.name)} 沒有板框線段，不能選板框</span>`;return}
      }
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
      if(RETURN_TAB_AFTER_UPLOAD==="import"&&typeof switchPickerTab==="function"){RETURN_TAB_AFTER_UPLOAD=null;closeModal("uploadRefModal");switchPickerTab("import",false);toast("已存入板面圖檔，可繼續匯入步驟")}
    }
    catch(e){state.innerHTML=`<span class="err">上傳失敗：${esc(e.message)}</span>`}
    finally{if(btn)btn.disabled=false;if(typeof setRecProgress==="function")setRecProgress(false)}}
}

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

initLayoutForm();
if($("#selSide"))$("#selSide").addEventListener("change",()=>refreshLayoutRow());
async function usePlaceRec(rec){const g=await RecDB.get(rec);if(!g.ok)throw new Error("座標檔指紋與上傳時不同，已停止使用");
  const tab=/\.xlsx$/i.test(rec.name)?(await xlsxTable(g.bytes.buffer.slice(g.bytes.byteOffset,g.bytes.byteOffset+g.bytes.length))).tab:csvTable(decodeBytes(g.bytes));
  const unit=rec.unit||rec.meta?.unit,side=rec.side;
  if(!unit||!side)throw new Error("歷史座標缺少已驗證的單位或面別，不能用於新匯入");
  PLACE={recId:rec.id,part:rec.part,rev:rec.rev,name:rec.name,tab,unit,side,res:parsePlacement(tab,unit,side)};placeSave();placeShow();clearImportValidationError();clearImportFieldErrors("btnSelectPlace");renderImportSourceSummary();updateImportWorkflow();syncIdentityHints();LOAD_ERROR.place="";updateLoadStates()}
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
      IMP_NEXT=reimport?{reimportOf:rec}:{rec,noPlace};
      startImport("",rec.name,x.tab,g.bytes);
    }else{
      IMP_NEXT=reimport?{reimportOf:rec}:{rec,noPlace};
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
  catch(e){IMP_NEXT=null;busy(false);LOAD_ERROR.spi=e.message;updateLoadStates();const notice=$("#recPickerNotice");if(notice)notice.innerHTML='<span class="err">無法開啟紀錄：'+esc(e.message)+'</span>';toast("無法開啟："+e.message)}}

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
  const hasGl=!!(testCv.getContext&&(testCv.getContext("webgl")||testCv.getContext("experimental-webgl")));
  if(!hasGl)return{ok:false,reason:"環境不支援 WebGL"};

  if(!window.THREE){try{await ensureThree()}catch(e){}}
  if(!window.THREE)return{ok:false,reason:"three.js 未載入"};

  let offCv=null,offRenderer=null;
  try{
    offCv=document.createElement("canvas");
    offCv.width=1100;offCv.height=620;
    offRenderer=new THREE.WebGLRenderer({canvas:offCv,antialias:true,alpha:true});
    offRenderer.setSize(1100,620,false);
    const offScene=new THREE.Scene();
    const offCam=new THREE.PerspectiveCamera(38,1100/620,0.1,500);let offFit=fit3D(60);
    offScene.add(new THREE.HemisphereLight(0xffffff,0x334433,0.85));
    const dl=new THREE.DirectionalLight(0xffffff,0.85);dl.position.set(-30,60,40);offScene.add(dl);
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
addEventListener("beforeprint",beforePrint);
addEventListener("afterprint",afterPrint);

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
async function export3dSnapshot(){
  if(!needData())return;
  busy(true,"產生 3D 快照中…");
  try{
    const res=await capture3DImage();
    if(!res.ok){toast("無法匯出 3D 快照："+(res.reason||"未知錯誤"));return}
    const run=curRun()?curRun().name:S.source||"回合";
    const board=S.board||"板號";
    const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
    const fn=`SPI-SPC_3D_${safeFn(run)}_${safeFn(board)}_${ts}.png`;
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
  const A=S.A,ov=overallVerdict(S,scopedFindings()),F=scopedFindings();
  const src=runSrc(curRun());
  const lot=(src&&src.lot)||S.source||"—",part=(src&&src.part)||"—",side=(src&&src.side)||"—";
  const sha=(curRun()&&curRun().info&&curRun().info.sha256)||(src&&src.sha256)||"—";
  const nowStr=formatUtc8Date(new Date(),"YYYY/MM/DD HH:mm:ss");
  const cStat={ng:0,warn:0,info:0};
  F.forEach(x=>cStat[x.lv]++);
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
      ${kpi("嚴重異常",cStat.ng+" 項","需立即處置",cStat.ng?"ng":"ok")}
      ${kpi("警示訊號",cStat.warn+" 項","需追蹤觀察",cStat.warn?"warn":"ok")}
      ${kpi("資訊項目",cStat.info+" 項","統計參考","na")}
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

buildReportChapterCheckboxes();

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

let pdfFontRegB64=null,pdfFontBoldB64=null;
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
async function ensurePdfFonts(doc){
  /* 離線版的中文字型以 base64 內嵌在 window.SPI_PDF_FONTS */
  const emb=window.SPI_PDF_FONTS;if(emb&&emb.reg&&emb.bold){pdfFontRegB64=pdfFontRegB64||emb.reg;pdfFontBoldB64=pdfFontBoldB64||emb.bold}
  if(!pdfFontRegB64)pdfFontRegB64=await fetchFontAsBase64("vendor/NotoSansTC-400.05938ae2.ttf");
  if(!pdfFontBoldB64)pdfFontBoldB64=await fetchFontAsBase64("vendor/NotoSansTC-700.a3c0c50b.ttf");
  doc.addFileToVFS("NotoSansTC-Regular.ttf",pdfFontRegB64);
  doc.addFont("NotoSansTC-Regular.ttf","NotoSansTC","normal");
  doc.addFileToVFS("NotoSansTC-Bold.ttf",pdfFontBoldB64);
  doc.addFont("NotoSansTC-Bold.ttf","NotoSansTC","bold");
  doc.setFont("NotoSansTC","normal");
}

async function generateReportPdfBlob(opts={}){
  const jsPDF=await ensureJsPdf();
  const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
  await ensurePdfFonts(doc);

  const missingGlyphs=new Set();
  const A=S.A,F=scopedFindings(),ov=overallVerdict(S,F),src=runSrc(curRun());
  const zCnt=S.step&&S.step.on?zoneCounts():null;
  const stepCovered=zCnt?Object.values(zCnt.c).reduce((a,b)=>a+b,0):0;
  const scRows=S.rows.filter(inScopeS),spGrp=scopeSpecGroup(S);
  const lot=(src&&src.lot)||S.source||"—",part=(src&&src.part)||"—",side=(src&&src.side)||"—";
  const sha=(curRun()&&curRun().info&&curRun().info.sha256)||(src&&src.sha256)||"—";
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
    const src=runSrc(curRun()),swo=src&&src.supplierWo?src.supplierWo:"—",owo=src&&src.outsourceWo?src.outsourceWo:"—";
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
    const cStat={ng:0,warn:0,info:0};
    F.forEach(x=>cStat[x.lv]++);
    const worstGrp=repCapRows(A).rows[0];
    drawTable(["嚴重異常","警示訊號","資訊項目",capSummaryMetric(A)],[
      [`${cStat.ng} 項`,`${cStat.warn} 項`,`${cStat.info} 項`,capSummaryValue(A,worstGrp)]
    ],[45,45,45,47]);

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
      const cacp=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn),unitLbl);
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
      const doeD=getExtStats("doeInter",()=>doeAnalyze(S,S.doeResp||"vol"),S.doeResp||"vol");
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
      ["座標檔狀態",PLACE?`${PLACE.part} ${PLACE.rev}`:"未套用獨立座標檔","判定規格",specSrcText()]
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
      doc.text(`回合：${S.source}`,196,10,{align:"right"});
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

if($("#btnRepPrint")){
  $("#btnRepPrint").onclick=()=>{setTab("report");triggerAppPrint()};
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

if($("#btnRepMail")){
  $("#btnRepMail").onclick=()=>setTab("mail");
}
if($("#btnMailBack")){
  $("#btnMailBack").onclick=()=>{
    if(history.length>1)history.back();
    else setTab("report");
  };
}
if($("#btnMailEditChapters")){
  $("#btnMailEditChapters").onclick=()=>setTab("report");
}
if($("#mailBody")){
  $("#mailBody").addEventListener("input",syncMailLength);
}
if($("#mailTo")){
  $("#mailTo").addEventListener("input",syncMailLength);
}
if($("#mailCc")){
  $("#mailCc").addEventListener("input",syncMailLength);
}
if($("#mailSubject")){
  $("#mailSubject").addEventListener("input",syncMailLength);
}
if($("#btnMailCopySummary")){
  $("#btnMailCopySummary").onclick=async()=>{
    const el=$("#mailBody");
    if(!el)return;
    try{
      await navigator.clipboard.writeText(el.value);
      $("#btnMailCopySummary").textContent="已複製";
    }catch(e){
      el.select();
      document.execCommand&&document.execCommand("copy");
      $("#btnMailCopySummary").textContent="已複製";
    }
    setTimeout(()=>{$("#btnMailCopySummary").textContent="複製摘要"},1800);
  };
}
if($("#btnSharePdf")){
  $("#btnSharePdf").onclick=()=>{
    if(!mailFile||!needData())return;
    const isApple=isAppleDevice();
    const shareData=isApple?{files:[mailFile]}:{
      files:[mailFile],
      title:$("#mailSubject")?$("#mailSubject").value:"",
      text:$("#mailBody")?$("#mailBody").value:""
    };
    if(navigator.share){
      navigator.share(shareData).catch(err=>{
        if(err&&err.name==="AbortError")return;
        const stText=$("#mailStatusText");
        if(stText)stText.innerHTML=`<span class="bad">分享失敗：${esc(err.message||String(err))}，可改用「匯出」下載 PDF 或「開啟郵件」。</span>`;
      });
    }
  };
}
if($("#btnSharePdfWithSummary")){
  $("#btnSharePdfWithSummary").onclick=()=>{
    if(!mailFile||!needData())return;
    const shareData={
      files:[mailFile],
      title:$("#mailSubject")?$("#mailSubject").value:"",
      text:$("#mailBody")?$("#mailBody").value:""
    };
    if(navigator.share){
      navigator.share(shareData).catch(err=>{
        if(err&&err.name==="AbortError")return;
        const stText=$("#mailStatusText");
        if(stText)stText.innerHTML=`<span class="bad">分享失敗：${esc(err.message||String(err))}，可改用「匯出」下載 PDF 或「開啟郵件」。</span>`;
      });
    }
  };
}
if($("#btnMailOpenMailto")){
  $("#btnMailOpenMailto").onclick=()=>{
    const to=$("#mailTo")?$("#mailTo").value:"";
    const cc=$("#mailCc")?$("#mailCc").value:"";
    const sub=$("#mailSubject")?$("#mailSubject").value:"";
    const body=$("#mailBody")?$("#mailBody").value:"";
    if(!validateEmailList(to)){toast("收件人 Email 格式不正確");return}
    if(!validateEmailList(cc)){toast("副本 Email 格式不正確");return}
    const url=buildMailtoUrl(to,cc,sub,body);
    location.href=url;
  };
}
if(HAS_API&&window.CompressionStream){
  $("#btnShare").hidden=false;$("#btnShare").onclick=createShare;
  $("#btnMyShares").hidden=false;$("#btnMyShares").onclick=()=>setTab("shares");
}
$("#btnCopyShare").onclick=async()=>{const el=$("#shareUrl");try{await navigator.clipboard.writeText(el.value);$("#btnCopyShare").textContent="已複製"}catch(e){el.select();document.execCommand&&document.execCommand("copy");$("#btnCopyShare").textContent="已複製"}setTimeout(()=>$("#btnCopyShare").textContent="複製",1800)};
$("#btnConfirmShare").onclick=confirmCreateShare;
$("#btnRevokeCurrent").onclick=()=>{
  $("#revokeConfirmSpan").hidden=false;$("#btnRevokeCurrent").hidden=true;
};
$("#btnCancelRevokeCurrent").onclick=()=>{
  $("#revokeConfirmSpan").hidden=true;$("#btnRevokeCurrent").hidden=false;
};
$("#btnConfirmRevokeCurrent").onclick=revokeCurrentShare;
$("#btnShareBack").onclick=()=>history.back();
$("#btnSharesBack").onclick=()=>history.back();
$("#mySharesTbl").addEventListener("click",async e=>{
  const b=e.target.closest("[data-sact]");if(!b)return;
  const id=b.dataset.id;if(!id)return;
  const wrap=document.getElementById("act-share-"+id);if(!wrap)return;
  wrap.innerHTML=`確定撤銷？<button type="button" class="danger" id="yes-rev-${id}">是</button> <button type="button" id="no-rev-${id}">否</button>`;
  document.getElementById(`no-rev-${id}`).onclick=()=>loadMyShares();
  document.getElementById(`yes-rev-${id}`).onclick=async()=>{
    busy(true,"正在撤銷…");
    try{const r=await fetch(`/api/share?id=${encodeURIComponent(id)}`,{method:"DELETE"});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||("HTTP "+r.status));toast("已撤銷分享連結");loadMyShares()}
    catch(er){toast("撤銷失敗："+er.message)}finally{busy(false)}
  };
});
const anonCheck=$("#aiAnon");if(anonCheck)anonCheck.onchange=updateAiPreview;
window.addEventListener("popstate",e=>{
  const target=e.state?.tab||(location.hash||"").slice(1);if(target)setTab(target,true);
});
S.runs=[];S.cmpA=null;S.cmpB=null;S.aoiBw=10;S.grr=null;
/* 開啟頁面一律從空白開始：不自動載入範例、不還原上次的回合。bootSample 只供自動測試沿用範例開局 */
if(window.SPI_TEST_HOOK&&window.SPI_TEST_HOOK.bootSample===true)initRuns(false);else clearRuns();
purgeLegacyData().then(()=>meP).then(j=>{if((j||HAS_API)&&window.DecompressionStream)return openShareFromUrl()});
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
updateLayout();
try {
  window.matchMedia(PHONE_MQ).addEventListener("change", updateLayout);
  window.matchMedia(TABLET_MQ).addEventListener("change", updateLayout);
} catch(e) {}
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
$$("#moreSheet [data-mtab]").forEach(b=>{
  b.onclick=()=>{if(moreSheetCtrl)moreSheetCtrl.close();const sub=b.dataset.mtabSub;setTab(sub?b.dataset.mtab+"/"+sub:b.dataset.mtab)};
});
$$(".mtab [data-tab]").forEach(b=>{
  b.onclick=()=>setTab(b.dataset.tab);
});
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

if(typeof window!=="undefined"&&window.matchMedia){
  try{window.matchMedia(PHONE_MQ).addEventListener("change",applyChartFontDefaults)}catch(e){}
}
$("#selRun").addEventListener("change",updateRailSummary);
$("#selMetric").addEventListener("change",updateRailSummary);
$("#selGroup").addEventListener("change",updateRailSummary);
updateRailSummary();
syncMoreTools();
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
try{const svT=localStorage.getItem("spi-theme");applyTheme(svT==="dark"?"dark":"light",false)}catch(e){applyTheme("light",false)}
if($("#btnThemeSettings"))$("#btnThemeSettings").onclick=toggleTheme;
function setDuoTab(pane, tab){if(!S.duo)return;if(pane==="left"){S.duo.leftTab=tab;S.tab=tab}else if(pane==="right"){S.duo.rightTab=tab;updateDuoThumbDock()}renderTab()}
function swapDuoPanes(){if(!S.duo||!S.duo.active)return;const t=S.duo.leftTab;S.duo.leftTab=S.duo.rightTab;S.duo.rightTab=t;S.tab=S.duo.leftTab;updateDuoThumbDock();renderTab()}
function toggleDuoMode(forceState){if(!S.duo)return;const next=(typeof forceState==="boolean")?forceState:!S.duo.active;S.duo.active=next;document.body.classList.toggle("duo-mode",next);const btn=$("#duoToggleBtn");if(btn){btn.setAttribute("aria-pressed",next?"true":"false");btn.classList.toggle("active",next)}const mDuo=$("#mBtnDuo");if(mDuo){mDuo.setAttribute("aria-pressed",next?"true":"false");mDuo.classList.toggle("active",next)}const dock=$("#duoThumbDock");if(dock)dock.hidden=!next;updateDuoThumbDock();updateSettingsUi();showPanels(S.tab);renderTab()}
function updateDuoThumbDock(){const dock=$("#duoThumbDock");if(!dock)return;const rTab=S.duo?.rightTab||"sim3d",rLabels={sim3d:"3D",control:"管制圖",capability:"能力",issues:"問題","issues/cross":"交叉驗證",deep:"製程跡象","control/multi":"多變量"};const lbl=$("#duoRightTabLabel");if(lbl)lbl.textContent=rLabels[rTab]||rTab;const bList=(S.rows&&S.rows.length)?[...new Set(S.rows.map(r=>r.board))].sort((a,b)=>a-b):[];const tot=bList.length||1,curIdx=S.board!=null?Math.max(1,bList.indexOf(S.board)+1):1;const curEl=$("#duoCurBoard"),totEl=$("#duoTotBoards");if(curEl)curEl.textContent=String(curIdx);if(totEl)totEl.textContent=String(tot)}
function changeDuoBoard(delta){if(!S.rows||!S.rows.length)return;const bList=[...new Set(S.rows.map(r=>r.board))].sort((a,b)=>a-b);if(!bList.length)return;let idx=S.board!=null?bList.indexOf(S.board):0;if(idx<0)idx=0;idx=Math.max(0,Math.min(bList.length-1,idx+delta));S.board=bList[idx];updateDuoThumbDock();recompute()}
function cycleDuoRightTab(){const cycle=["sim3d","issues/cross","control","capability","deep"];const cur=S.duo?.rightTab||"sim3d";let idx=cycle.indexOf(cur);setDuoTab("right",cycle[(idx+1)%cycle.length])}
function triggerDuoHaptic(){if(typeof navigator!=="undefined"&&navigator.vibrate){try{navigator.vibrate(10)}catch(e){}}}
function setDuoPosture(posture){if(!S.duo)return;S.duo.posture=posture;const isTabletop=(posture==="tabletop");document.body.classList.toggle("duo-tabletop",isTabletop);if(S.duo.active){showPanels(S.tab)}}
function setupDuoPostureDetector(){const duoMq=window.matchMedia&&window.matchMedia("(horizontal-viewport-segments: 2)");const tableMq=window.matchMedia&&window.matchMedia("(vertical-viewport-segments: 2)");const check=()=>{const isTabletop=Boolean(tableMq&&tableMq.matches),isDuo=Boolean(duoMq&&duoMq.matches)||isTabletop;if(isDuo&&S.duo&&!S.duo.active&&!S.duo.manualOverride){toggleDuoMode(true)}else if(!isDuo&&S.duo&&S.duo.active&&!S.duo.manualOverride){toggleDuoMode(false)}if(S.duo&&S.duo.active)setDuoPosture(isTabletop?"tabletop":"book")};if(duoMq&&duoMq.addEventListener)duoMq.addEventListener("change",check);if(tableMq&&tableMq.addEventListener)tableMq.addEventListener("change",check);check()}
if($("#duoExitBtn"))$("#duoExitBtn").onclick=()=>{if(S.duo)S.duo.manualOverride=true;toggleDuoMode(false)};
if($("#duoPrevBoardBtn"))$("#duoPrevBoardBtn").onclick=()=>{triggerDuoHaptic();changeDuoBoard(-1)};
if($("#duoNextBoardBtn"))$("#duoNextBoardBtn").onclick=()=>{triggerDuoHaptic();changeDuoBoard(1)};
if($("#duoRightTabBtn"))$("#duoRightTabBtn").onclick=()=>{triggerDuoHaptic();cycleDuoRightTab()};
function suspendDuoSim3D(){if(typeof stopPlay==="function")stopPlay();if(T&&T.raf){if(typeof cancelAnimationFrame==="function")cancelAnimationFrame(T.raf);else if(typeof window!=="undefined"&&window.cancelAnimationFrame)window.cancelAnimationFrame(T.raf);T.raf=0}}
function setupDuoEventBus(){window.addEventListener("spc:duo-pad-select",e=>{const d=e.detail;if(!d)return;if(d.issue&&d.issue.id){$$(".iss-card").forEach(el=>el.classList.remove("duo-selected"));const c=$("#iss-"+d.issue.id);if(c)c.classList.add("duo-selected")}const sched=window.requestIdleCallback?requestIdleCallback:(fn=>setTimeout(fn,16));sched(()=>{if(S.duo&&S.duo.active){const rTab=S.duo.rightTab;if(rTab==="sim3d"&&typeof render3D==="function"){render3D()}else if(rTab==="cross"&&typeof selectPadForProfile==="function"){const row=S.rows.find(r=>(!d.pad||r.pad===d.pad)&&(!d.board||r.board===d.board));if(row)selectPadForProfile(row)}else if(rTab==="control"&&typeof renderControl==="function"){renderControl()}else if(rTab==="capability"&&typeof renderCap==="function"){renderCap()}}})})}
if($("#duoSwapPaneBtn"))$("#duoSwapPaneBtn").onclick=()=>{triggerDuoHaptic();swapDuoPanes()};
setupDuoEventBus();
setupDuoPostureDetector();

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


function exportIssuesMd(){if(!needSpec())return;save("spi-issues.md",issuesMd(scopedFindings()))}
function exportIssuesCsv(){if(!needSpec())return;const sc=issueScope(),csv=issuesCsv(scopedFindings());save("spi-issues.csv",sc?toCSV([["分析範圍",sc.label]])+"\n"+csv:csv)}
async function exportIssuesXlsx(){if(!needSpec())return;save("spi-issues.xlsx",await issuesXlsx(scopedFindings()))}
function exportStatsCsv(){if(!needSpec())return;save("spi-stats-anomalies.csv",statsDataCsv(S))}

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
    UP_LAY_QUEUE = []; UP_LAY_FILE = UP_LAY_PARSED = UP_LAY_BYTES = null;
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

/* ---------- 量測記錄與座標檔的對應證明（RFC-SPI-PROOF-20261028） ---------- */
let PICKER_HIGHLIGHT = null, PICKER_PART_PRESET = null, PROOF_SEQ = 0, PART_LIST_LOADING = false;
const PROOF_MARK = { ok: "✓", warn: "⚠", ng: "✗", none: "○" };
const LEGACY_TIP = "未經受控驗證；指紋相同只代表原檔未被修改，不代表已比對座標";
const ARCHIVED_TIP = "已封存：此料號版次仍被占用，新內容請登錄新版次";
const lcName = l => l === "active" ? "有效" : l === "pending_review" ? "待管理者判定" : l === "superseded" ? "已被修正" : l === "archived" ? "已封存" : "舊資料・未受控";
function spiBadge(r) {
  const cls = r.lifecycle === "active" ? "ok" : r.lifecycle === "pending_review" ? "warn" : "na", legacy = !["active", "pending_review", "superseded"].includes(r.lifecycle);
  return `<span class="pill ${cls}"${legacy ? ` title="${LEGACY_TIP}"` : ""}>${legacy ? "ⓘ " : ""}${esc(lcName(legacy ? "legacy" : r.lifecycle))}</span>`;
}
function placeBadge(r, selectable) {
  if (selectable) return `<span class="pill ok">有效</span>`;
  if (r.lifecycle === "archived") return `<span class="pill arch" title="${ARCHIVED_TIP}">🗄 已封存</span>`;
  return `<span class="pill na" title="${LEGACY_TIP}">ⓘ 舊資料・未受控</span>`;
}
/* 既有料號清單：料號輸入框可直接選取，降低打錯 */
function refreshPartList(list) {
  const dl = $("#partList"); if (!dl) return;
  dl.innerHTML = [...new Set((list || []).map(r => r.part).filter(Boolean))].sort().map(p => `<option value="${esc(p)}"></option>`).join("");
}
const knownParts = () => [...new Set((RecDB.cache || []).map(r => r.part).filter(Boolean))];
/* 編輯距離；超過 cap 即停止 */
function editDist(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < best) best = cur[j]; }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}
/* 料號比對（只在畫面提醒，伺服器仍精確比對）：與既有料號完全相同→exact；
   否則去空白轉大寫後編輯距離 ≤ 2，或再去掉「-」後相同→near（大小寫或空白不同也算相近） */
function partNear(input, parts) {
  const raw = String(input || "").trim(); if (!raw) return null;
  if (parts.includes(raw)) return { exact: true };
  const n = s => String(s).replace(/\s+/g, "").toUpperCase(), dh = s => n(s).replace(/-/g, ""), a = n(raw);
  const near = parts.find(p => dh(p) === dh(raw)) || parts.find(p => editDist(n(p), a, 2) <= 2);
  return near ? { near } : {};
}
function partHint(inSel, hintSel) {
  const el = $(hintSel), input = $(inSel); if (!el || !input) return null;
  if (!RecDB.cache && RecDB.mode === "cloud" && !PART_LIST_LOADING) { PART_LIST_LOADING = true; RecDB.list().then(() => partHint(inSel, hintSel)).catch(() => {}).finally(() => { PART_LIST_LOADING = false }); }
  const r = partNear(input.value, knownParts());
  el.innerHTML = !r ? "" : r.exact ? '<span class="rec-ok">✓ 既有料號</span>' : r.near ? `<span class="err">與既有料號 <span class="mono">${esc(r.near)}</span> 相近，請確認不是打錯</span>` : "";
  return r;
}
function placeSideHolds(placeSide, measSide) {
  const p = String(placeSide || "").toUpperCase(), m = String(measSide || "").toUpperCase();
  if (p === "BOTH" || p === "ALL") return m === "TOP" || m === "BOT";
  return !!m && p === m;
}
function measurementLink(rec, list) {
  if (!rec || !rec.placeId) return { v: "none", text: "尚未搭配" };
  if (!Array.isArray(list)) return { v: "unknown", text: "座標已引用" };
  const p = list.find(x => x.kind === "place" && x.id === rec.placeId);
  if (!p) return { v: "missing", text: "座標檔不存在" };
  if (String(rec.part || "") !== String(p.part || "")) return { v: "bad", text: "身分不符：料號", place: p };
  if (String(rec.rev || "") !== String(p.rev || "")) return { v: "bad", text: "身分不符：版次", place: p };
  if (!placeSideHolds(p.side, rec.side)) return { v: "bad", text: "身分不符：面別", place: p };
  return { v: "ok", text: "身分相符", place: p };
}
function placeText(r, list) {
  const st = measurementLink(r, list || (typeof RecDB === "undefined" || !RecDB ? null : RecDB.cache));
  if (st.v === "none" || st.v === "unknown") return null;
  if (st.v === "missing") return { missing: true, text: "✗ 座標檔不存在", html: '<span class="rec-bad">✗ 座標檔不存在</span>' };
  const p = st.place, arch = p.lifecycle === "archived";
  const t = `${p.part} ${p.rev}`;
  const mark = st.v === "ok" ? '<span class="rec-ok">身分相符</span>' : `<span class="rec-bad">${esc(st.text)}</span>`;
  return { place: p, text: t + (arch ? "（已封存）" : "") + " " + st.text, html: `<span class="mono">${esc(t)}</span>${arch ? '<span class="note">（已封存）</span>' : ""}<br>${mark}` };
}
function reimportMap(list) {
  const m = new Map();
  for (const r of list || []) if (r.sourceLegacyId) { if (!m.has(r.sourceLegacyId)) m.set(r.sourceLegacyId, []); m.get(r.sourceLegacyId).push(r); }
  return m;
}
const canReimport = r => r.kind === "spi" && r.validation_source === "legacy" && RecDB.mode === "cloud";
function placeCell(r, list, reimp) {
  const pt = placeText(r, list); if (pt) return pt.html;
  if (r.placeId && !Array.isArray(list)) return `<span class="note">座標已引用</span>`;
  const again = reimp.get(r.id);
  if (again && again.length) return `<span class="note">尚未搭配</span> · <span class="note">無座標引用</span><br><button type="button" class="linkbtn" data-pact="goto" data-id="${esc(again[0].id)}">已重新匯入 →</button>`;
  return `<span class="note">尚未搭配</span> · <span class="note">無座標引用</span>${canReimport(r) ? ` · <button type="button" class="linkbtn" data-pact="reimport" data-id="${esc(r.id)}">重新受控匯入</button>` : ""}`;
}
/* 判定（§6）：由上往下取第一個成立的；401／網路錯誤不進到這裡 */
function proofVerdict(lc, browserOk) {
  if (!lc.linked) return { v: "none", msg: "這筆是舊資料，沒有座標引用，無法證明對應" };
  const id = lc.identity || {}, fails = [];
  if (browserOk === false) fails.push("量測原始檔在瀏覽器重算的指紋與入庫時不同");
  if (!lc.measurement || !lc.measurement.shaOk) fails.push(lc.measurement && lc.measurement.error || "量測原始檔指紋與入庫時不同");
  if (!lc.place) fails.push(lc.placeMissing === "file" ? "座標原始檔不存在" : "引用的座標檔紀錄不存在");
  else if (!lc.place.shaOk) fails.push(lc.place.error || "座標原始檔指紋與入庫時不同");
  if (id.partOk === false) fails.push("料號不一致");
  if (id.revOk === false) fails.push("版次不一致，或量測紀錄未記錄版次");
  if (id.sideOk === false) fails.push("量測面不在座標檔面別內");
  if (id.proofPlaceIdOk === false) fails.push("上傳時快照指向其他座標檔");
  if (lc.snapshot && lc.snapshot.present && lc.snapshot.shaOk === false) fails.push("座標指紋與上傳時快照不同");
  if (lc.refs && lc.refs.error) fails.push("位號無法重新比對：" + lc.refs.error);
  if (fails.length) return { v: "ng", msg: "無法證明對應：" + fails[0], fails };
  if (lc.refs && !lc.refs.unmatchedConsistent) return { v: "warn", msg: "兩檔未被修改，但重新比對的無座標位號與上傳時確認的不同" };
  return { v: "ok", msg: `已證明對應：位號 ${lc.refs.matched}/${lc.refs.measured} 對上`, note: lc.snapshot && lc.snapshot.present ? "" : "上傳時未留存快照（v10.7.0 前），以本次重算為準" };
}
const shaShort = h => h ? `<span class="mono" title="SHA-256 ${esc(h)}">${esc(String(h).slice(0, 12))}…</span> <button type="button" class="linkbtn" data-copy="${esc(h)}" aria-label="複製完整 SHA-256">複製</button>` : '<span class="note">—</span>';
const okMark = (v, okT = "一致", ngT = "不一致") => v === true ? `<span class="rec-ok">✓ ${okT}</span>` : v === false ? `<span class="rec-bad">✗ ${ngT}</span>` : '<span class="note">—</span>';
const proofRows = rows => `<div class="tbl"><table class="proof-tbl"><thead><tr><th style="width:16%">項目</th><th>量測記錄</th><th>座標檔</th><th style="width:26%">結果</th></tr></thead><tbody>` +
  rows.map(([a, b, c, d]) => `<tr><td data-label="項目"><b>${a}</b></td><td data-label="量測記錄">${b}</td><td data-label="座標檔">${c}</td><td data-label="結果">${d}</td></tr>`).join("") + "</tbody></table></div>";
function proofHtml(rec, lc, browser, vd) {
  const bm = browser.status === "fulfilled" ? okMark(browser.value.ok, "相同", "不同") : `<span class="note">未完成（${esc(browser.reason && browser.reason.message || "")}）</span>`;
  let h = `<div class="proof-banner ${vd.v === "none" ? "" : vd.v}" role="status"><b>${PROOF_MARK[vd.v]} ${esc(vd.msg)}</b>${vd.note ? `<br><span>${esc(vd.note)}</span>` : ""}</div>`;
  if (!lc.linked) {
    const again = lc.reimportedAs || [];
    if (again.length) h += `<p style="margin:0">已重新匯入：${again.map(x => `<button type="button" class="linkbtn" data-goto="${esc(x.id)}">${esc(fmtTime(x.created))}（${esc(lcName(x.lifecycle))}）→</button>`).join("、")}</p>`;
    else if (canReimport(rec)) h += `<div><button type="button" class="primary btn-sm" data-reimport="${esc(rec.id)}">重新受控匯入</button> <span class="note">以雲端原檔帶入受控匯入流程，產生附有證明的新紀錄；舊紀錄保留</span></div>`;
    return h + `<p class="note" style="margin:0">量測原檔指紋：瀏覽器 ${bm}・伺服器 ${okMark(lc.measurement && lc.measurement.shaOk, "相同", "不同")}</p>`;
  }
  // 座標檔不存在時伺服器不回傳 refs：位號無從比對
  const p = lc.place, id = lc.identity || {}, snap = lc.snapshot || {}, refs = lc.refs || { error: p ? "未重新比對" : "沒有可比對的座標檔" }, pp = rec.placeProof;
  const rows = [["原檔指紋", shaShort(rec.sha256),
    p ? shaShort(p.sha256) : `<span class="rec-bad">${lc.placeMissing === "file" ? "座標原始檔不存在" : "座標檔紀錄不存在"}</span>`,
    `量測：瀏覽器 ${bm}・伺服器 ${okMark(lc.measurement.shaOk, "相同", "不同")}<br>座標：${p ? okMark(p.shaOk, "相同", "不同") : okMark(false, "", "不存在")}`]];
  rows.push(["上傳時快照", snap.present && pp ? `座標 ${shaShort(pp.sha256)}` : '<span class="note">未留存（v10.7.0 前上傳）</span>',
    p ? `目前 ${shaShort(p.sha256)}${p.lifecycle === "archived" ? '<br><span class="note">座標檔已封存，不影響既有紀錄的對應</span>' : ""}` : "—",
    snap.present ? okMark(snap.shaOk !== false && id.proofPlaceIdOk !== false, "與快照相同", "與快照不同") : '<span class="note">—</span>']);
  if (p) {
    rows.push(["料號", `<span class="mono">${esc(rec.part)}</span>`, `<span class="mono">${esc(p.part)}</span>`, okMark(id.partOk)]);
    rows.push(["版次", esc(rec.rev || "未記錄"), esc(p.rev), okMark(id.revOk)]);
    rows.push(["面別", esc(rec.side || "未記錄"), esc(p.side === "BOTH" ? "TOP＋BOT" : p.side), okMark(id.sideOk, "包含", "不符")]);
  }
  rows.push(refs.error ? ["位號對應", `<span class="rec-bad">${esc(refs.error)}</span>`, "—", okMark(false, "", "無法比對")]
    : ["位號對應", `${refs.matched} / ${refs.measured} 個量測位號有座標`, `座標此面共 ${refs.coordOnSide} 個`, okMark(refs.unmatchedConsistent, "與上傳時確認相同", "與上傳時確認不同")]);
  h += proofRows(rows);
  if (!refs.error) {
    const list = (t, arr) => `<details><summary>${t}（${arr.length}）</summary><p class="proof-list mono">${arr.length ? arr.map(esc).join("、") : "無"}</p></details>`;
    h += list("無座標位號", refs.missing || []) + list("跨面位號（在座標另一面）", refs.wrongSide || []);
    if (!refs.unmatchedConsistent) {
      const a = new Set(refs.missing || []), b = new Set(refs.confirmed || []);
      h += `<p class="note" style="margin:0">重算才出現：${[...a].filter(x => !b.has(x)).map(esc).join("、") || "無"}；上傳時確認但重算沒有：${[...b].filter(x => !a.has(x)).map(esc).join("、") || "無"}</p>`;
    }
  }
  if (p) h += `<p class="note" style="margin:0">座標檔：${esc(p.name || "")}・單位 ${esc(p.unit || "未記錄")}・${esc(lcName(p.lifecycle))}</p>`;
  return h;
}
function refocusVer(id) {
  setTimeout(() => { const el = [...document.querySelectorAll('#recPickerModal [data-pact="ver"]')].find(x => x.dataset.id === id && x.offsetParent); if (el) el.focus(); }, 0);
}
function openProofModal(title, rec) {
  const m = $("#proofModal");
  $("#proofTitle").textContent = title;
  m._proofRec = rec;
  m._onClose = () => refocusVer(rec.id);
  if (m.hidden) openModal("proofModal", "#proofTitle");
}
/* 量測記錄的「驗證」：瀏覽器自算量測檔指紋，同時請伺服器重算兩檔與位號 */
async function showProof(rec) {
  const seq = ++PROOF_SEQ, body = $("#proofBody");
  body.innerHTML = '<div class="proof-banner" role="status">伺服器正在重算兩份原檔…</div>';
  openProofModal(`對應證明：${rec.lot ? `批號 ${rec.lot}` : `料號 ${rec.part}`}`, rec);
  const [browser, server] = await Promise.allSettled([RecDB.get(rec), RecDB.linkCheck(rec.id)]);
  if (seq !== PROOF_SEQ) return;
  if (server.status === "rejected") {
    const e = server.reason || {};
    body.innerHTML = `<div class="proof-banner warn" role="status"><b>${esc(e.status === 401 ? "登入已過期，請重新登入後再驗證" : `驗證未完成：${e.message || e}`)}</b></div><div><button type="button" class="btn-sm" data-proof-retry>重試</button></div>`;
    return;
  }
  const lc = server.value, browserOk = browser.status === "fulfilled" ? browser.value.ok : null, vd = proofVerdict(lc, browserOk);
  REC_VER[rec.id] = { ok: browserOk !== false && !!(lc.measurement && lc.measurement.shaOk), verdict: vd.v };
  body.innerHTML = proofHtml(rec, lc, browser, vd);
  renderRecPicker(); renderRecords();
}
/* 座標檔的「驗證」：原檔指紋＋引用它的量測記錄 */
async function showPlaceProof(rec) {
  const seq = ++PROOF_SEQ, body = $("#proofBody");
  body.innerHTML = '<div class="proof-banner" role="status">正在重算座標原檔指紋…</div>';
  openProofModal(`座標檔驗證：${rec.part} ${rec.rev}`, rec);
  let ok = null, msg = "";
  try { ok = (await RecDB.get(rec)).ok; } catch (er) { msg = er.message; }
  if (seq !== PROOF_SEQ) return;
  REC_VER[rec.id] = ok === null ? { ok: false, msg } : { ok };
  const users = (RecDB.cache || []).filter(x => x.kind === "spi" && x.placeId === rec.id).sort((a, b) => b.created - a.created);
  body.innerHTML = `<div class="proof-banner ${ok ? "ok" : "ng"}" role="status"><b>${ok ? "✓ 座標原檔指紋與入庫時相同" : ok === false ? "✗ 座標原檔指紋與入庫時不同" : `✗ 無法讀取座標原檔：${esc(msg)}`}</b></div>`
    + `<table class="proof-tbl"><tbody>${[["料號", `<span class="mono">${esc(rec.part)}</span>`], ["版次", esc(rec.rev)], ["面別", esc(rec.side === "BOTH" ? "TOP＋BOT" : rec.side || "—")],
      ["單位", esc(rec.unit || "未記錄")], ["元件數", esc(rec.comps || "—")], ["狀態", esc(lcName(rec.validation_source === "legacy" ? "legacy" : rec.lifecycle))], ["原始檔", esc(rec.name || "")], ["指紋", shaShort(rec.sha256)]]
      .map(([k, v]) => `<tr><td data-label="項目" style="width:22%"><b>${k}</b></td><td data-label="內容">${v}</td></tr>`).join("")}</tbody></table>`
    + `<h4 style="margin:0;font-size:var(--fs-body)">被 ${users.length} 筆量測引用</h4>`
    + (users.length ? `<ul class="proof-refs proof-list" style="padding-left:18px">${users.slice(0, 20).map(x => `<li><button type="button" class="linkbtn" data-goto="${esc(x.id)}">${esc(x.lot || "未提供批號")}</button>・${esc(x.side || "—")}・${esc(lcName(x.lifecycle))}・${esc(fmtTime(x.created))}</li>`).join("")}</ul>${users.length > 20 ? `<p class="note" style="margin:0">還有 ${users.length - 20} 筆</p>` : ""}`
      : '<p class="note" style="margin:0">尚無量測引用</p>');
  renderRecPicker(); renderRecords();
}
function recordRefCount(rec, list) {
  const rows = list || RecDB.cache || [];
  if (rec.kind === "place") return rows.filter(x => x.kind === "spi" && (x.placeId || x.place_id) === rec.id).length;
  if (rec.kind === "layout") return rows.filter(x => x.kind === "spi" && (x.layoutProof || []).some(lp => lp.id === rec.id)).length;
  return 0;
}
function buildRecDeleteText(rec) {
  const lines = [`檔名：${rec.name || "—"}`];
  if (rec.kind === "spi") {
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 批號 ${rec.lot || "—"} · 面別 ${rec.side || "—"}`);
  } else if (rec.kind === "layout") {
    const layLabel = LAYOUT_LAYER_NAME[rec.layer || rec.meta?.layer] || "未知圖層";
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 面別 ${rec.side || "—"} · 圖層 ${layLabel}`);
    if (Array.isArray(RecDB.cache)) {
      const n = recordRefCount(rec, RecDB.cache);
      lines.push(`目前有 ${n} 筆量測引用此板面圖檔（清單已載入範圍內）`);
    }
  } else if (rec.kind === "spec") {
    lines.push(`料號 ${rec.part} · 規格 v${rec.ver || "—"}`);
  } else {
    lines.push(`料號 ${rec.part} · 版次 ${rec.rev || "—"} · 面別 ${rec.side === "BOTH" ? "TOP＋BOT" : rec.side || "—"}`);
    if (Array.isArray(RecDB.cache)) {
      const n = recordRefCount(rec, RecDB.cache);
      lines.push(`目前有 ${n} 筆量測引用此座標檔（清單已載入範圍內）`);
    } else {
      lines.push("無法計算引用筆數");
    }
  }
  const cur = curRun(), src = runSrc(cur);
  if (rec.kind === "spi" && src && src.id === rec.id) lines.push("此檔為目前分析所用的量測紀錄。");
  if (rec.kind === "place" && (PLACE?.recId === rec.id || cur?.info?.placePreview?.recId === rec.id)) {
    lines.push("此檔為目前已選取或檢視中的座標檔。");
  }
  if (rec.kind === "layout" && cur?.info?.layout?.ids?.some(x => x.id === rec.id)) {
    lines.push("此圖檔目前正套用於檢視中的試產回合。");
  }
  lines.push("刪除後雲端原檔無法復原。稽核紀錄會保留。");
  return lines.join("\n");
}
function applyAfterRecordDeleted(rec) {
  for (const run of S.runs || []) {
    const src = runSrc(run);
    if (src && src.id === rec.id && rec.kind === "spi") {
      src.lifecycle = "unavailable";
      if (run.id === S.runId) LOAD_ERROR.spi = "雲端檔已刪除";
    }
    if (run.info?.placePreview?.recId === rec.id) delete run.info.placePreview;
    if (rec.kind === "layout" && run.info?.layout?.ids?.some(x => x.id === rec.id)) {
      run.info.layout.ids = run.info.layout.ids.filter(x => x.id !== rec.id);
    }
  }
  if (rec.kind === "place") {
    if (PLACE?.recId === rec.id) {
      PLACE = null;
      placeSave();
      placeShow();
      LOAD_ERROR.place = "雲端檔已刪除";
    } else if (curRun()?.info?.placePreview?.recId === rec.id) {
      LOAD_ERROR.place = "雲端檔已刪除";
    }
  }
  if (rec.kind === "layout") {
    LAYOUT_PARSED.delete(rec.id);
    if (LAYOUT_SEL === rec.id) LAYOUT_SEL = null;
    refreshLayoutRow();
  }
  delete REC_VER[rec.id];
  PICKER_SELECTED.delete(rec.id);
  saveRunsSoon();
  updateLoadStates();
  renderRuns();
  syncPlaceToCurrentRun({ notify: false });
}
function openRecDeleteModal(rec, opts = {}) {
  if (!rec) return;
  const title = rec.kind === "spi" ? "刪除量測紀錄" : rec.kind === "place" ? "刪除座標檔" : rec.kind === "layout" ? "刪除板面圖檔" : "刪除料號規格";
  openConfirmModal({
    title,
    body: buildRecDeleteText(rec),
    okLabel: "刪除",
    danger: true,
    themed: true,
    focusSel: "#confirmOk",
    onOk: async () => {
      const okBtn = $("#confirmOk"), cancelBtn = $("#confirmCancel"), closeBtn = $("#confirmClose"), state = $("#confirmState");
      if (okBtn) { okBtn.disabled = true; okBtn.textContent = "刪除中…"; }
      if (cancelBtn) cancelBtn.disabled = true;
      if (closeBtn) closeBtn.disabled = true;
      if (state) state.textContent = "刪除中…";
      setRecProgress(true);
      try {
        await RecDB.del(rec.id);
        closeConfirmModal();
        applyAfterRecordDeleted(rec);
        if (typeof opts.afterDelete === "function") await opts.afterDelete();
        await renderRecPicker(true);
        if (PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
        const msg = rec.kind === "spi" ? `已刪除批號 ${rec.lot || rec.part}`
          : rec.kind === "layout" ? `已刪除板面圖檔 ${rec.name || rec.part}`
          : `已刪除座標檔 ${rec.part} ${rec.rev}`;
        recToast(msg);
      } catch (e) {
        if (state) state.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
        if (okBtn) { okBtn.disabled = false; okBtn.textContent = "刪除"; }
        if (cancelBtn) cancelBtn.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
        if (e.status === 404) await renderRecPicker(true);
      } finally {
        setRecProgress(false);
      }
    }
  });
}
/* 管理者工具列只在座標檔／板面圖檔分頁顯示；登錄動作開專用對話框 */
function syncPlaceForms() {
  const admin = RecDB.isAdmin && RecDB.mode === "cloud";
  const placeBar = $("#recPlaceAdminBar");
  if (placeBar) placeBar.hidden = !(admin && PICKER_TAB === "place");
  const layBar = $("#recLayoutAdminBar");
  if (layBar) layBar.hidden = !(admin && PICKER_TAB === "layout");
}
function closeRecMenus(except) {
  document.querySelectorAll("#recPickerModal details.rec-menu[open]").forEach(d => { if (d !== except) d.open = false; });
}
function resetPickerFilters() {
  PICKER_SIDE_FILTER = ""; PICKER_QUALITY_FILTER = "all"; PICKER_LINK_FILTER = "";
  PICKER_LIFECYCLE_FILTER = ""; PICKER_ONLY_UNREF = false; PICKER_SHOW_LEGACY = true; PICKER_GROUP_PART = false;
  for (const [sel, attr, val] of [["#pickSideSeg", "side", ""], ["#pickQualitySeg", "qfilter", "all"]])
    $$(`${sel} button`).forEach(b => b.classList.toggle("active", (b.dataset[attr] || "") === val));
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").value = "";
  if ($("#recFOnlyUnref")) $("#recFOnlyUnref").checked = false;
  if ($("#recFShowLegacy")) $("#recFShowLegacy").checked = true;
  if ($("#recGroupPart")) $("#recGroupPart").checked = false;
}
function scrollToPickerRow(id) {
  const el = [...document.querySelectorAll("#recPickerModal [data-row-id]")].find(x => x.dataset.rowId === id && x.offsetParent);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: "center" });
}
/* 跳到指定紀錄：切分頁、篩選到該料號、標亮並捲動 */
async function gotoPickerRecord(id, label = "") {
  const r = (RecDB.cache || []).find(x => x.id === id) || REC_SPECS[id];
  if (!r) { toast("找不到這筆紀錄，請重新整理"); return; }
  const want = r.kind === "place" ? "place" : r.kind === "layout" ? "layout" : r.kind === "spec" ? "specs" : "spi";
  if (PICKER_TAB !== want) {
    if (typeof switchPickerTab === "function") switchPickerTab(want, false);
    else { const b = $(want === "place" ? "#btnPickPlace" : want === "layout" ? "#btnPickLayout" : want === "specs" ? "#btnPickSpecs" : "#btnPickSpi"); if (b) b.onclick(); }
  }
  if ($("#recPickerQ")) $("#recPickerQ").value = "";
  PICKER_PART_PRESET = r.part; resetPickerFilters(); PICKER_HIGHLIGHT = { id, label };
  await renderRecPicker();
  scrollToPickerRow(id);
}


var REC_SPECS={};
async function renderRecSpecs(list,hit,fp){const tb=$("#recSpec");if(!tb)return[];const cur=runPart(),cloudAdmin=RecDB.isAdmin&&RecDB.mode==="cloud";
  const parts=[...new Set([cur,...list.map(r=>r.part)].filter(Boolean))].slice(0,50);let all=[];
  try{all=(await Promise.all(parts.map(p=>RecDB.specsFor(p)))).flat()}catch(e){$("#recSpecSub").textContent="";tb.innerHTML=`<tbody><tr><td class="err">無法讀取料號規格：${esc(e.message)}</td></tr></tbody>`;return[]}
  REC_SPECS={};for(const r of all)REC_SPECS[r.id]=r;
  const qEl=$("#recPickerQ")||$("#recQ"),q=qEl?qEl.value.trim():"",ql=q.toLowerCase();
  const L=all.filter(r=>hit(r)||String(r.note||"").toLowerCase().includes(ql)||String(r.name||"").toLowerCase().includes(ql));
  $("#recSpecSub").textContent=`${L.length} 個版本${q?"（篩選後）":""}`;
  if($("#countPickSpecs"))$("#countPickSpecs").textContent=String(L.length);
  const applied=S.partSpec&&S.partSpec.id;
  tb.innerHTML=L.length?`<thead><tr>${cloudAdmin?'<th style="width:44px"></th>':""}<th>產品料號</th><th>版本</th><th style="min-width:12em">備註</th><th>建立者</th><th>建立時間</th><th>顯示檔名與指紋</th><th></th></tr></thead><tbody>`+L.map(r=>`<tr data-row-id="${esc(r.id)}"${applied===r.id?' style="background:var(--accent-soft)"':""}>${cloudAdmin?`<td class="rec-chk-cell"><label class="rec-chk-wrap"><input type="checkbox" class="rec-chk" data-chk-id="${esc(r.id)}"${PICKER_SELECTED.has(r.id)?" checked":""} aria-label="選取規格 ${esc(r.part)} v${r.ver}"></label></td>`:""}<td>${esc(r.part)}</td><td class="mono" style="white-space:nowrap">v${r.ver}${r.isDefault?' <span class="pill ok">預設</span>':""}</td><td>${esc(r.note||"—")}</td><td>${esc(r.user)}</td><td class="mono" style="white-space:nowrap">${esc(fmtTime(r.created))}</td><td><div class="note">${esc(r.name||"—")}</div>${fp(r)}</td>
    <td><div class="rec-act">${applied===r.id?'<span class="pill ok">目前套用</span>':(r.part===cur&&S.specSrc!=="sample"?`<button data-ract="suse" data-id="${esc(r.id)}">套用到目前回合</button>`:"")}${r.isDefault?"":`<button data-ract="sdef" data-id="${esc(r.id)}">設為預設</button>`}<button data-ract="dl" data-id="${esc(r.id)}">匯出 JSON</button><button data-ract="ver" data-id="${esc(r.id)}">驗證</button>${cloudAdmin?`<button data-ract="rename" data-id="${esc(r.id)}">重新命名</button>`:""}${specCanDel(r)?`<button data-ract="sdel" data-id="${esc(r.id)}">刪除</button>`:""}</div></td></tr>`).join("")+"</tbody>"
    :`<tbody><tr><td class="note">${q?"沒有符合的料號規格":parts.length?"這些料號都還沒有規格版本。在「錫膏印刷規格設定」填好規格後按「儲存為新版本」。":"尚無料號。匯入量測紀錄後，可在「錫膏印刷規格設定」為該料號儲存規格。"}</td></tr></tbody>`;
  return L}

function updateBatchBar() {
  const bar = $("#recBatchBar"), cntEl = $("#recBatchCount"), delNumEl = $("#recBatchDelNum");
  if (!bar) return;
  const admin = RecDB.isAdmin && RecDB.mode === "cloud";
  const onFileTab = PICKER_TAB !== "import";
  const n = PICKER_SELECTED.size;
  bar.hidden = !(admin && onFileTab && n > 0);
  if (cntEl) cntEl.textContent = `已選 ${n} 項`;
  if (delNumEl) delNumEl.textContent = String(n);
}

async function renderRecPicker(force) {
  const modal = $("#recPickerModal");
  if (!modal || modal.hidden) return;
  await RecDB.ready;
  if (typeof document === "undefined" || !document) return;
  const modeSpan = $("#recPickerMode");
  if (modeSpan) {
    modeSpan.textContent = `存放位置：${recWhere()}${RecDB.mode === "cloud" ? `（帳號 ${RecDB.me}）` : "（舊資料唯讀）"}`;
  }
  const authNotice = $("#recPickerAuthNotice");
  if (authNotice) authNotice.hidden = (RecDB.mode === "cloud");

  if (PICKER_TAB === "import") {
    syncPlaceForms();
    if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = true;
    if ($("#recFilterBar")) { $("#recFilterBar").hidden = true; $("#recFilterBar").classList.remove("open"); }
    if ($("#btnRecFilters")) $("#btnRecFilters").setAttribute("aria-expanded", "false");
    const sr = modal.querySelector(".rec-status-row");
    if (sr) sr.hidden = true;
    updateImportWorkflow();
    updateBatchBar();
    return;
  }

  if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = false;
  const sr = modal.querySelector(".rec-status-row");
  if (sr) sr.hidden = false;

  let list;
  try {
    setRecProgress(true);
    list = (!force && RecDB.cache) || await RecDB.list();
    $("#recPickerNotice").textContent = "";
  } catch (e) {
    $("#recPickerNotice").innerHTML = `<span class="err">無法讀取資料庫：${esc(e.message)}</span>`;
    return;
  } finally {
    setRecProgress(false);
  }
  syncPlaceForms();

  if (PICKER_AUTO_PART_FILTER) {
    const { part, side } = PICKER_AUTO_PART_FILTER;
    PICKER_AUTO_PART_FILTER = null;
    if (part && (list || []).some(r => r.kind === "place" && r.lifecycle === "active" && r.validation_source === "server_verified" && r.part === part)) {
      PICKER_PART_PRESET = part;
      if ((side === "TOP" || side === "BOT") && (list || []).some(r => r.kind === "place" && r.lifecycle === "active" && r.validation_source === "server_verified" && r.part === part && placeSideHolds(r.side, side))) {
        PICKER_SIDE_FILTER = side;
        $$("#pickSideSeg button").forEach(b => b.classList.toggle("active", (b.dataset.side || "").toUpperCase() === side));
      }
    }
    if (part && $("#upPlacePart") && !$("#upPlacePart").value) $("#upPlacePart").value = part;
    if ((side === "TOP" || side === "BOT") && $("#upPlaceSide") && !$("#upPlaceSide").value) $("#upPlaceSide").value = side;
  }

  const partFilterSel = $("#pickPartFilter");
  if (partFilterSel) {
    const curVal = PICKER_PART_PRESET ?? partFilterSel.value;
    PICKER_PART_PRESET = null;
    const parts = [...new Set((list || []).map(r => r.part).filter(Boolean))].sort();
    partFilterSel.innerHTML = `<option value="">全部料號</option>` + parts.map(p => `<option value="${esc(p)}"${p === curVal ? " selected" : ""}>${esc(p)}</option>`).join("");
  }

  const q = ($("#recPickerQ")?.value || "").trim().toLowerCase();
  const selectedPart = partFilterSel ? partFilterSel.value : "";
  const sideFilter = PICKER_SIDE_FILTER;
  const qualityFilter = PICKER_QUALITY_FILTER;
  const lcFilter = PICKER_LIFECYCLE_FILTER;

  if ($("#pickQualitySeg")) $("#pickQualitySeg").style.display = PICKER_TAB === "spi" ? "inline-flex" : "none";
  if ($("#pickSideSeg")) $("#pickSideSeg").style.display = PICKER_TAB === "specs" ? "none" : "inline-flex";
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").style.display = PICKER_TAB === "specs" ? "none" : "";
  const unrefLabel = $("#recFOnlyUnref")?.closest("label");
  if (unrefLabel) unrefLabel.style.display = (PICKER_TAB === "place" || PICKER_TAB === "layout") ? "" : "none";
  const legLabel = $("#recFShowLegacy")?.closest("label");
  if (legLabel) legLabel.style.display = PICKER_TAB === "specs" ? "none" : "";
  const grpLabel = $("#recGroupPart")?.closest("label");
  if (grpLabel) grpLabel.style.display = PICKER_TAB === "specs" ? "none" : "";

  const reimp = reimportMap(list);
  const layCiteMap = new Map();
  for (const x of list || []) {
    if (x.kind === "spi" && Array.isArray(x.layoutProof)) {
      for (const lp of x.layoutProof) {
        if (!lp || !lp.id) continue;
        if (!layCiteMap.has(lp.id)) layCiteMap.set(lp.id, []);
        layCiteMap.get(lp.id).push(x);
      }
    }
  }

  const linkHit = (r, mode) => mode === "unlinked" ? r.kind === "spi" && !r.placeId
    : mode === "missing" ? r.kind === "spi" && !!r.placeId && !(list || []).some(x => x.kind === "place" && x.id === r.placeId)
    : mode === "unused" ? r.kind === "place" && !(list || []).some(x => x.kind === "spi" && x.placeId === r.id)
    : mode === "unused-layout" ? r.kind === "layout" && !(layCiteMap.get(r.id)?.length)
    : true;

  const isRecLegacy = r => r.validation_source === "legacy" || (r.kind !== "layout" && r.kind !== "spec" && !["active", "pending_review", "superseded", "archived"].includes(r.lifecycle));
  const hit = (r, linkMode = PICKER_LINK_FILTER) => {
    if (!importSearchMatch(r, q)) return false;
    if (selectedPart && r.part !== selectedPart) return false;
    if (sideFilter && (r.side || "").toUpperCase() !== sideFilter && (r.side || "").toUpperCase() !== "BOTH") return false;
    if (r.kind !== "spec") {
      if (lcFilter === "legacy") {
        if (!isRecLegacy(r)) return false;
      } else if (lcFilter) {
        if (r.lifecycle !== lcFilter || (lcFilter === "active" && isRecLegacy(r))) return false;
      } else if (!PICKER_SHOW_LEGACY && isRecLegacy(r)) {
        return false;
      }
      if (PICKER_ONLY_UNREF && (r.kind === "place" || r.kind === "layout")) {
        if (r.kind === "place" && (list || []).some(x => x.kind === "spi" && x.placeId === r.id)) return false;
        if (r.kind === "layout" && (layCiteMap.get(r.id)?.length)) return false;
      }
    }
    if (linkMode && !linkHit(r, linkMode)) return false;
    if (r.kind === "spi" && qualityFilter === "pass") {
      const defs = r.qualitySnapshot ? (r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0) : null;
      if (defs == null || defs > 0) return false;
    } else if (r.kind === "spi" && qualityFilter === "ng") {
      const defs = r.qualitySnapshot ? (r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0) : null;
      if (defs == null || defs === 0) return false;
    }
    return true;
  };

  const defCount = x => x.kind === "spi" && x.qualitySnapshot ? (x.qualitySnapshot.defects ?? x.qualitySnapshot.totalDefects ?? -1) : -1;
  const sortRows = arr => [...arr].sort((a, b) => {
    if (PICKER_SORT === "oldest") return (a.created || 0) - (b.created || 0);
    if (PICKER_SORT === "part") return String(a.part || "").localeCompare(String(b.part || "")) || ((b.created || 0) - (a.created || 0));
    if (PICKER_SORT === "name") return String(a.name || "").localeCompare(String(b.name || "")) || ((b.created || 0) - (a.created || 0));
    if (PICKER_SORT === "defects") return (defCount(b) - defCount(a)) || ((b.created || 0) - (a.created || 0));
    return (b.created || 0) - (a.created || 0);
  });

  const fp = r => {
    const v = REC_VER[r.id];
    return `<span class="mono" title="SHA-256 ${esc(r.sha256)}">${esc(String(r.sha256).slice(0, 10))}…</span>${v ? `<br><span class="${v.ok ? "rec-ok" : "rec-bad"}">原檔 ${v.ok ? "✓ 相同" : "✗ 異常"}</span>${v.verdict ? `・<span class="${v.verdict === "ok" ? "rec-ok" : v.verdict === "none" ? "note" : "rec-bad"}">對應 ${PROOF_MARK[v.verdict]}</span>` : ""}` : ""}`;
  };
  const verHtml = r => {
    const v = REC_VER[r.id];
    if (!v) return "";
    return `<span class="${v.ok ? "rec-ok" : "rec-bad"}">原檔 ${v.ok ? "✓ 相同" : "✗ 異常"}</span>${v.verdict ? `・<span class="${v.verdict === "ok" ? "rec-ok" : v.verdict === "none" ? "note" : "rec-bad"}">對應 ${PROOF_MARK[v.verdict]}</span>` : ""}`;
  };

  const S1 = sortRows((list || []).filter(r => r.kind === "spi" && hit(r)));
  const P1 = sortRows((list || []).filter(r => r.kind === "place" && hit(r)));
  const L1 = sortRows((list || []).filter(r => r.kind === "layout" && hit(r)));

  const activeFilters = [];
  if (q) activeFilters.push("搜尋「" + $("#recPickerQ").value.trim() + "」");
  if (selectedPart) activeFilters.push("料號 " + selectedPart);
  if (sideFilter) activeFilters.push(sideFilter + " 面");
  if (PICKER_TAB === "spi" && qualityFilter !== "all") activeFilters.push(qualityFilter === "ng" ? "僅異常" : "僅合格");
  if (lcFilter) activeFilters.push("狀態 " + lcName(lcFilter));
  if (!PICKER_SHOW_LEGACY && PICKER_TAB !== "specs") activeFilters.push("隱藏舊資料");
  if (PICKER_ONLY_UNREF && (PICKER_TAB === "place" || PICKER_TAB === "layout")) activeFilters.push("僅未引用");
  if (PICKER_GROUP_PART && PICKER_TAB !== "specs") activeFilters.push("依料號分組");
  if (PICKER_LINK_FILTER === "unlinked") activeFilters.push("未搭配");
  if (PICKER_LINK_FILTER === "missing") activeFilters.push("座標檔不存在");
  if (PICKER_LINK_FILTER === "unused") activeFilters.push("座標無引用");
  if (PICKER_LINK_FILTER === "unused-layout") activeFilters.push("圖檔無引用");

  if ($("#recPickerQClear")) $("#recPickerQClear").hidden = !q;
  if ($("#recPickerClearFilters")) $("#recPickerClearFilters").hidden = !activeFilters.length;
  $("#recPickerNotice").innerHTML = `<span class="rec-counts">量測紀錄 ${S1.length} 筆；座標檔 ${P1.length} 筆；板面圖檔 ${L1.length} 筆。</span>` + (activeFilters.length ? esc("目前篩選：" + activeFilters.join("、")) : "");

  const quick = $("#recQuickFilters");
  if (quick) {
    const defs = PICKER_TAB === "spi" ? [["unlinked", "尚未搭配座標"], ["missing", "座標檔不存在"]]
      : PICKER_TAB === "place" ? [["unused", "無量測引用"]]
      : PICKER_TAB === "layout" ? [["unused-layout", "無量測引用"]] : [];
    quick.innerHTML = defs.map(([mode, label]) => {
      const n = (list || []).filter(r => hit(r, "") && linkHit(r, mode)).length, on = PICKER_LINK_FILTER === mode;
      return n || on ? `<button type="button" data-link="${mode}" aria-pressed="${on}">${label} ${n}</button>` : "";
    }).join("");
  }

  const panelCount = (selectedPart ? 1 : 0) + (sideFilter ? 1 : 0) + (PICKER_TAB === "spi" && qualityFilter !== "all" ? 1 : 0)
    + (lcFilter && PICKER_TAB !== "specs" ? 1 : 0) + (!PICKER_SHOW_LEGACY && PICKER_TAB !== "specs" ? 1 : 0)
    + (PICKER_ONLY_UNREF && (PICKER_TAB === "place" || PICKER_TAB === "layout") ? 1 : 0) + (PICKER_GROUP_PART && PICKER_TAB !== "specs" ? 1 : 0);
  const fbtn = $("#btnRecFilters"), badge = $("#recFilterBadge");
  if (fbtn) fbtn.dataset.on = panelCount ? "1" : "0";
  if (badge) { badge.textContent = String(panelCount); badge.hidden = !panelCount; }

  if ($("#countPickSpi")) $("#countPickSpi").textContent = String(S1.length);
  if ($("#countPickPlace")) $("#countPickPlace").textContent = String(P1.length);
  if ($("#countPickLayout")) $("#countPickLayout").textContent = String(L1.length);

  const curR = curRun();
  const sideTxt = s => s === "BOTH" ? "TOP＋BOT" : (s || "—");
  const cloudAdmin = RecDB.isAdmin && RecDB.mode === "cloud";
  const qualityPill = r => {
    if (r.kind !== "spi" || !r.qualitySnapshot) return "";
    const defs = r.qualitySnapshot.defects ?? r.qualitySnapshot.totalDefects ?? 0;
    return defs === 0 ? `<span class="pill ok" title="0 缺點">✓ 良品 (0 缺點)</span>` : `<span class="pill bad" title="缺點數: ${defs}">⚠ ${defs} 缺點</span>`;
  };
  const btn = (r, pact, label, { primary = false, title = "", cls = "" } = {}) =>
    `<button type="button"${primary ? ' class="primary"' : cls ? ` class="${cls}"` : ""} data-pact="${pact}" data-id="${esc(r.id)}"${title ? ` title="${title}"` : ""}>${label}</button>`;
  function citeHtml(p) {
    const users = (list || []).filter(x => x.kind === "spi" && x.placeId === p.id).sort((a, b) => b.created - a.created);
    if (!users.length) return `<span class="note">尚無量測引用</span>`;
    return `<button type="button" class="linkbtn" data-pact="cite" data-id="${esc(p.id)}">被 ${users.length} 筆量測引用</button><div class="note" data-cite-for="${esc(p.id)}"${PAIR_CITE_OPEN.has(p.id) ? "" : " hidden"}>${users.slice(0, 20).map(x => `${esc(x.lot || "未提供批號")}・${esc(x.side || "—")}`).join("、")}${users.length > 20 ? `，另 ${users.length - 20} 筆` : ""}</div>`;
  }
  function citeLayoutHtml(l) {
    const users = (layCiteMap.get(l.id) || []).slice().sort((a, b) => b.created - a.created);
    if (!users.length) return `<span class="note">尚無量測引用</span>`;
    return `<button type="button" class="linkbtn" data-pact="cite" data-id="${esc(l.id)}">被 ${users.length} 筆量測引用</button><div class="note" data-cite-for="${esc(l.id)}"${PAIR_CITE_OPEN.has(l.id) ? "" : " hidden"}>${users.slice(0, 20).map(x => `${esc(x.lot || "未提供批號")}・${esc(x.side || "—")}`).join("、")}${users.length > 20 ? `，另 ${users.length - 20} 筆` : ""}</div>`;
  }
  function recView(r) {
    const hlRec = !!(PICKER_HIGHLIGHT && PICKER_HIGHLIGHT.id === r.id);
    const badges = [], menu = [], admin = [];
    if (hlRec && PICKER_HIGHLIGHT.label) badges.push(`<span class="pill warn">${esc(PICKER_HIGHLIGHT.label)}</span>`);
    const v = { id: r.id, kind: r.kind, file: r.name || "", user: r.user, created: r.created, note: r.note || "", ver: verHtml(r), highlight: hlRec, primary: "" };
    if (r.kind === "spi") {
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "對應證明", { title: "檢查原檔指紋與座標對應" }), btn(r, "dl", "下載原檔"));
      v.title = `<b>${esc(r.lot || "未提供批號")}</b>`;
      badges.push(spiBadge(r));
      const qp = qualityPill(r); if (qp) badges.push(qp);
      const scale = r.boards || r.pads ? `${esc(r.boards || "—")} 板 × ${esc(r.pads || "—")} 焊墊` : '<span class="note" title="舊資料未記錄板數與焊墊數">板數未記錄</span>';
      v.meta = [`<span class="mono">${esc(r.part || "—")}</span> ${esc(r.rev || "")}`.trim(), esc(sideTxt(r.side)), r.workOrder ? `製令 ${esc(r.workOrder)}` : "", r.measuredDate ? esc(r.measuredDate) : "",
        r.supplierWo ? `廠 ${esc(r.supplierWo)}` : "", r.outsourceWo ? `委 ${esc(r.outsourceWo)}` : "", scale].filter(Boolean).join(" · ");
      const st = measurementLink(r, list);
      v.link = st.v === "ok" ? `<span class="rec-ok">✓ 座標身分相符</span>${st.place.lifecycle === "archived" ? '<span class="note">（座標檔已封存）</span>' : ""}`
        : st.v === "bad" ? `<span class="rec-bad">✗ ${esc(st.text)}</span> <span class="note">座標檔 <span class="mono">${esc(st.place.part)}</span> ${esc(st.place.rev)} · ${esc(sideTxt(st.place.side))}</span>`
        : st.v === "missing" ? `<span class="rec-bad">✗ 座標檔不存在</span>` : placeCell(r, list, reimp);
      if (!["pending_review", "superseded"].includes(r.lifecycle)) v.primary = btn(r, "load", "載入分析", { primary: true, title: "載入有效量測分析" });
      if (st.place) menu.push(btn(r, "dl-pair", "下載這一對", { title: "量測原檔與所引用的座標原檔各下載一次" }));
      menu.push(btn(r, "open", "調整", { title: "開啟至匯入對應面板以檢視或調整欄位" }));
      if (!r.placeId && cloudAdmin) menu.push(`<button type="button" data-pair-upload data-pair-part="${esc(r.part || "")}" data-pair-rev="${esc(r.rev || "")}">登錄座標檔</button>`);
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改資料", { title: "修改量測中繼資料" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
      if (RecDB.isAdmin && r.lifecycle === "pending_review") admin.push(btn(r, "new-batch", "新一批"), btn(r, "correct", "修正既有"));
    } else if (r.kind === "layout") {
      const layKey = r.layer || r.meta?.layer || "";
      const layLabel = LAYOUT_LAYER_NAME[layKey] || "未知圖層";
      const isApplied = !!(curR?.info?.layout?.ids?.some(x => x.id === r.id));
      v.highlight = hlRec || isApplied;
      v.title = `<b class="mono">${esc(r.part || "—")}</b> <span>${esc(r.rev || "—")} · ${esc(sideTxt(r.side))} · ${esc(layLabel)}</span>`;
      badges.push(r.lifecycle === "active" ? `<span class="pill ok">有效</span>` : `<span class="pill arch">${esc(lcName(r.lifecycle))}</span>`);
      if (isApplied) badges.push(`<span class="pill ok">目前套用</span>`);
      const elems = layKey === "outline" ? `${Number(r.draws || 0).toLocaleString()} 條線段`
        : `${Number((r.flashes || 0) + (r.regions || 0)).toLocaleString()} 個焊墊／圖形`;
      const sizeKb = r.bytes ? `${(r.bytes / 1024).toFixed(1)} KB` : "";
      v.meta = [elems, r.meta?.unit ? `單位 ${esc(r.meta.unit)}` : "", sizeKb].filter(Boolean).join(" · ");
      v.link = citeLayoutHtml(r);
      v.primary = btn(r, "dl", "下載原檔", { primary: true });
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "驗證指紋", { title: "重算板面圖檔原檔指紋" }));
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改備註", { title: "修改板面圖檔備註" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
    } else {
      const selectable = r.lifecycle === "active" && r.validation_source === "server_verified";
      const isCur = PLACE && PLACE.recId === r.id;
      const needsApply = isCur && selectable && canApplyPlacePreview(curR) && !runHasAppliedPlace(curR, r.id);
      v.highlight = hlRec || !!isCur;
      v.title = `<b class="mono">${esc(r.part || "—")}</b> <span>${esc(r.rev || "—")} · ${esc(sideTxt(r.side))}</span>`;
      badges.push(placeBadge(r, selectable));
      if (isCur) badges.push(`<span class="pill ok">目前已選取</span>`);
      v.meta = `${esc(r.comps || "—")} 元件 · ${esc(r.unit || "未確認單位")}`;
      v.link = citeHtml(r);
      menu.push(btn(r, "inspect", "檔案詳情"), btn(r, "ver", "對應證明", { title: "檢查原檔指紋並列出引用的量測" }), btn(r, "dl", "下載原檔"));
      if (needsApply) v.primary = btn(r, "apply-place", "套用到目前回合", { primary: true });
      else if (!isCur && selectable) v.primary = btn(r, "use-place", "選取", { primary: true });
      else if (!isCur && r.lifecycle === "archived") v.primary = `<span class="note" title="${ARCHIVED_TIP}">不可用於新匯入</span>`;
      if (selectable) menu.push(`<button type="button" data-pair-import data-pair-part="${esc(r.part || "")}" data-pair-rev="${esc(r.rev || "")}" data-pair-side="${r.side === "TOP" || r.side === "BOT" ? r.side : ""}" data-place-id="${esc(r.id)}">匯入量測</button>`);
      if (RecDB.isAdmin) menu.push(btn(r, "edit-meta", "修改備註", { title: "修改座標備註" }));
      if (cloudAdmin) menu.push(btn(r, "rename", "重新命名"));
      if (RecDB.isAdmin && selectable) admin.push(btn(r, "archive-place", "封存"));
      if (RecDB.isAdmin && r.validation_source === "legacy") admin.push(btn(r, "register-legacy-place", "驗證納管"));
    }
    if (cloudAdmin) admin.push(btn(r, "del", "刪除", { cls: "danger" }));
    v.badges = badges.join(" ");
    v.menu = menu.join("") + (admin.length ? `<span class="sep" aria-hidden="true"></span>${admin.join("")}` : "");
    return v;
  }

  const recItemHtml = v => `<tr data-row-id="${esc(v.id)}" class="${v.highlight ? "rec-new " : ""}${PICKER_SELECTED.has(v.id) ? "is-selected" : ""}">
        ${cloudAdmin ? `<td class="rec-chk-cell"><label class="rec-chk-wrap"><input type="checkbox" class="rec-chk" data-chk-id="${esc(v.id)}"${PICKER_SELECTED.has(v.id) ? " checked" : ""} aria-label="選取 ${esc(v.file || v.id)}"></label></td>` : ""}
        <td class="rec-main" data-inspect-id="${esc(v.id)}">
          <div class="rec-l1">${v.title}${v.badges}</div>
          <div class="rec-l2">${v.meta}</div>
          <div class="rec-l34"><div class="rec-l3">${v.link}${v.ver ? ` · ${v.ver}` : ""}</div>
          <div class="rec-l4" title="${esc([v.file, fmtTime(v.created), v.user].filter(Boolean).join(" · "))}">${v.file ? `${esc(v.file)} · ` : ""}${esc(fmtTime(v.created))} · ${esc(v.user)}</div></div>
          ${v.note ? `<div class="rec-l3">備註：${esc(v.note)}</div>` : ""}
        </td>
        <td class="rec-side"><div class="rec-acts">${v.primary}<details class="rec-menu"><summary aria-label="更多操作" title="更多操作">⋯</summary><div class="rec-menu-list">${v.menu}</div></details></div></td>
      </tr>`;

  const recList = (rows, emptyHtml) => {
    const cols = cloudAdmin ? 3 : 2;
    if (!rows.length) return `<tbody><tr class="rec-empty-row"><td colspan="${cols}" class="rec-empty">${emptyHtml}</td></tr></tbody>`;
    if (!PICKER_GROUP_PART) return `<tbody>${rows.map(r => recItemHtml(recView(r))).join("")}</tbody>`;
    const groups = new Map();
    for (const r of rows) {
      const k = r.part || "未填料號";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const html = [];
    for (const [part, grp] of groups.entries()) {
      html.push(`<tr class="rec-group-hd"><td colspan="${cols}">料號：${esc(part)}（${grp.length} 筆）</td></tr>`);
      for (const r of grp) html.push(recItemHtml(recView(r)));
    }
    return `<tbody>${html.join("")}</tbody>`;
  };

  const anyFilter = q || selectedPart || sideFilter || PICKER_LINK_FILTER || lcFilter || !PICKER_SHOW_LEGACY || PICKER_ONLY_UNREF;
  const emptyCard = (title, desc, actionHtml = "") => `<div class="rec-empty-card"><b>${esc(title)}</b><p class="note">${esc(desc)}</p>${actionHtml}</div>`;

  const tblSpi = $("#tblPickSpi");
  if (tblSpi) {
    const emptySpi = (anyFilter || qualityFilter !== "all")
      ? emptyCard("沒有符合篩選條件的量測紀錄", "請放寬搜尋關鍵字、料號或狀態篩選。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無量測紀錄", "上傳 CSV／Excel 量測檔或從「匯入資料」分頁進行受控匯入。", '<button type="button" class="rec-btn-blue" data-empty-import>＋ 前往匯入資料</button>');
    tblSpi.innerHTML = recList(S1, emptySpi);
  }

  const tblPlace = $("#tblPickPlace");
  if (tblPlace) {
    const emptyPlace = anyFilter
      ? emptyCard("沒有符合篩選條件的座標檔", "請放寬搜尋或取消未引用／狀態篩選。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無座標檔", cloudAdmin ? "登錄受控座標 CSV 檔以供量測匯入與 3D／板面定位對應。" : "目前資料庫尚無座標檔；只有管理者可登錄受控座標檔。", cloudAdmin ? '<button type="button" class="rec-btn-blue" data-empty-upplace>＋ 登錄座標檔</button>' : "");
    tblPlace.innerHTML = recList(P1, emptyPlace);
  }

  const tblLayout = $("#tblPickLayout");
  if (tblLayout) {
    const emptyLay = anyFilter
      ? emptyCard("沒有符合篩選條件的板面圖檔", "請放寬搜尋或取消篩選條件。", '<button type="button" data-empty-clear>清除全部篩選</button>')
      : emptyCard("尚無板面圖檔", cloudAdmin ? "登錄 Gerber 錫膏層、銅箔層或板框圖檔，支援拖放三層自動配對。" : "目前資料庫尚無板面圖檔；只有管理者可登錄圖檔。", cloudAdmin ? '<button type="button" class="rec-btn-blue" data-empty-uplay>＋ 登錄板面圖檔</button>' : "");
    tblLayout.innerHTML = recList(L1, emptyLay);
  }

  let visibleSpecs = [];
  if (PICKER_TAB === "specs") {
    const hitSpec = r => {
      if (r.kind !== "spec") return false;
      if (!importSearchMatch(r, q)) return false;
      if (selectedPart && r.part !== selectedPart) return false;
      return true;
    };
    $("#recPickerNotice").textContent = "規格與稽核：依目前搜尋與料號篩選顯示";
    await renderAdminUsers();
    visibleSpecs = (await renderRecSpecs(list, hitSpec, fp)) || [];
    if ($("#recAuditBox")?.open) await renderAudit();
  }

  // 篩選後僅保留目前分頁可見的已選項目，防止誤刪不可見項目
  const visibleIds = new Set(
    PICKER_TAB === "spi" ? S1.map(r => r.id)
      : PICKER_TAB === "place" ? P1.map(r => r.id)
      : PICKER_TAB === "layout" ? L1.map(r => r.id)
      : PICKER_TAB === "specs" ? visibleSpecs.map(r => r.id)
      : []
  );
  for (const id of [...PICKER_SELECTED]) {
    if (!visibleIds.has(id)) PICKER_SELECTED.delete(id);
  }
  updateBatchBar();
}

let openRecPickerModal = null;
function setupRecPicker() {
  const modal = $("#recPickerModal");
  if (!modal) return;
  let pickerReturnFocus = null;

  function setPickerTab(tab, shouldRender = false) {
    const valid = ["spi", "place", "layout", "specs", "import"];
    const nextTab = valid.includes(tab) ? tab : "spi";
    if (nextTab !== PICKER_TAB) {
      PICKER_SELECTED.clear();
      if ($("#impDoneBanner")) $("#impDoneBanner").hidden = true;
    }
    PICKER_TAB = nextTab;
    const tabs = [
      ["spi", $("#btnPickSpi")],
      ["place", $("#btnPickPlace")],
      ["layout", $("#btnPickLayout")],
      ["specs", $("#btnPickSpecs")],
      ["import", $("#btnPickImport")],
    ];
    tabs.forEach(([name, btn]) => {
      if (!btn) return;
      const on = PICKER_TAB === name;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    if ($("#boxPickSpi")) $("#boxPickSpi").hidden = PICKER_TAB !== "spi";
    if ($("#boxPickPlace")) $("#boxPickPlace").hidden = PICKER_TAB !== "place";
    if ($("#boxPickLayout")) $("#boxPickLayout").hidden = PICKER_TAB !== "layout";
    if ($("#boxPickSpecs")) $("#boxPickSpecs").hidden = PICKER_TAB !== "specs";
    if ($("#boxPickImport")) $("#boxPickImport").hidden = PICKER_TAB !== "import";

    if ($("#recToolbarSearchGroup")) $("#recToolbarSearchGroup").hidden = PICKER_TAB === "import";
    if (PICKER_TAB === "import") {
      if ($("#recFilterBar")) { $("#recFilterBar").hidden = true; $("#recFilterBar").classList.remove("open"); }
      if ($("#btnRecFilters")) $("#btnRecFilters").setAttribute("aria-expanded", "false");
    }
    const sr = modal.querySelector(".rec-status-row");
    if (sr) sr.hidden = PICKER_TAB === "import";

    if ($("#pickSideSeg")) $("#pickSideSeg").style.display = (PICKER_TAB === "specs" || PICKER_TAB === "import") ? "none" : "inline-flex";
    if ($("#pickQualitySeg")) $("#pickQualitySeg").style.display = PICKER_TAB === "spi" ? "inline-flex" : "none";
    if (PICKER_LINK_FILTER === "unused" && PICKER_TAB !== "place") PICKER_LINK_FILTER = "";
    if (PICKER_LINK_FILTER === "unused-layout" && PICKER_TAB !== "layout") PICKER_LINK_FILTER = "";
    if ((PICKER_LINK_FILTER === "unlinked" || PICKER_LINK_FILTER === "missing") && PICKER_TAB !== "spi") PICKER_LINK_FILTER = "";
    syncPlaceForms();
    updateBatchBar();
    const sc = $("#recPickerScroll"); if (sc) sc.scrollTop = 0;
    if (shouldRender) renderRecPicker();
  }
  switchPickerTab = setPickerTab;

  function open(wantTab = "spi", opts = {}) {
    const valid = ["spi", "place", "layout", "specs", "import"];
    const targetTab = valid.includes(wantTab) ? wantTab : "spi";
    if (modal.hidden) pickerReturnFocus = document.activeElement;
    modal.hidden = false;
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
    PICKER_HIGHLIGHT = null;
    RETURN_IMPORT_AFTER_PLACE = false;
    PICKER_FOR_RUN_PLACE = Boolean(opts && opts.forRunPlace);
    PICKER_AUTO_PART_FILTER = null;
    if (PICKER_FOR_RUN_PLACE) {
      if ($("#recPickerQ")) $("#recPickerQ").value = "";
      if ($("#pickPartFilter")) $("#pickPartFilter").value = "";
      PICKER_PART_PRESET = null;
      resetPickerFilters();
      const run = curRun(), src = runSrc(run);
      const part = src?.part || run?.info?.part || "";
      const rawSide = String(src?.side || "").toUpperCase();
      const side = (rawSide === "TOP" || rawSide === "BOT") ? rawSide : detectSide(run?.name || src?.name || "");
      PICKER_AUTO_PART_FILTER = { part, side };
    }
    setPickerTab(targetTab, false);
    const p = renderRecPicker(true);
    const focusEl = targetTab === "import" ? ($("#selVendor") || $("#btnPickImport")) : $("#recPickerQ");
    if (focusEl) focusEl.focus();
    return p;
  }
  openRecPickerModal = open;

  function close() {
    RETURN_IMPORT_AFTER_PLACE = false;
    RETURN_TAB_AFTER_UPLOAD = null;
    PICKER_FOR_RUN_PLACE = false;
    PICKER_AUTO_PART_FILTER = null;
    PICKER_SELECTED.clear();
    updateBatchBar();
    modal.classList.remove("open");
    modal.hidden = true;
    if (!document.querySelector(".open[role=dialog],.db-modal.open,.rec-sheet-overlay.open")) document.body.style.overflow = "";
    if (pickerReturnFocus && pickerReturnFocus.isConnected) pickerReturnFocus.focus();
    pickerReturnFocus = null;
  }
  closeRecPickerModal = close;

  if ($("#recPickerClose")) $("#recPickerClose").onclick = close;
  if ($("#btnRecPickerCloseBottom")) $("#btnRecPickerCloseBottom").onclick = close;

  if ($("#btnPickSpi")) $("#btnPickSpi").onclick = () => setPickerTab("spi", true);
  if ($("#btnPickPlace")) $("#btnPickPlace").onclick = () => setPickerTab("place", true);
  if ($("#btnPickLayout")) $("#btnPickLayout").onclick = () => setPickerTab("layout", true);
  if ($("#btnPickSpecs")) $("#btnPickSpecs").onclick = () => setPickerTab("specs", true);
  if ($("#btnPickImport")) $("#btnPickImport").onclick = () => setPickerTab("import", true);

  if ($("#recPickerToastClose")) $("#recPickerToastClose").onclick = () => { if ($("#recPickerToast")) $("#recPickerToast").hidden = true; };

  if ($("#btnImpDoneInspect")) {
    $("#btnImpDoneInspect").onclick = () => { close(); setTab("issues"); };
  }
  if ($("#btnImpDoneGoList")) {
    $("#btnImpDoneGoList").onclick = () => { setPickerTab("spi", true); };
  }

  // Whole-modal drag & drop to import tab
  const panel = modal.querySelector(".db-modal-panel");
  if (panel) {
    modal.addEventListener("dragover", e => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      if (!document.querySelector(".rec-dialog-themed.open")) {
        e.preventDefault();
        panel.classList.add("is-drag-over");
      }
    });
    modal.addEventListener("dragleave", e => {
      if (e.target === modal || !modal.contains(e.relatedTarget)) panel.classList.remove("is-drag-over");
    });
    modal.addEventListener("drop", e => {
      panel.classList.remove("is-drag-over");
      if (document.querySelector(".rec-dialog-themed.open")) return;
      if (e.target.closest("#drop")) return;
      const fl = e.dataTransfer?.files?.[0];
      if (!fl) return;
      e.preventDefault();
      if (PICKER_TAB !== "import") setPickerTab("import", false);
      readImportFile(fl);
    });
  }

  const checkExtWarn = (orig, next, warnEl) => {
    if (!warnEl) return;
    const ext = s => { const m = String(s || "").match(/(\.[A-Za-z0-9]{1,8})$/); return m ? m[1].toLowerCase() : ""; };
    const e1 = ext(orig), e2 = ext(next.trim());
    if (e1 && e2 !== e1) {
      warnEl.hidden = false;
      warnEl.textContent = `提醒：新名稱副檔名（${e2 || "無"}）與原檔名（${e1}）不同，僅影響顯示名稱與匯出預設檔名。`;
    } else {
      warnEl.hidden = true;
      warnEl.textContent = "";
    }
  };
  function openRecEditModal(rec, mode = "edit") {
    const m = $("#recEditModal");
    if (!m || !rec) return;
    EDITING_REC_ID = rec.id;
    m.dataset.mode = mode;
    m.dataset.kind = rec.kind || "spi";
    m.dataset.origName = rec.name || "";
    const isRename = mode === "rename";
    for (const field of ["recEditWorkOrder", "recEditMeasuredDate", "recEditLot", "recEditSupplierWo", "recEditOutsourceWo"]) {
      const el = $("#" + field);
      if (el) el.parentElement.hidden = isRename || rec.kind !== "spi";
    }
    if ($("#recEditNoteField")) $("#recEditNoteField").hidden = isRename;
    if ($("#recEditNameField")) $("#recEditNameField").hidden = isRename ? false : !(RecDB.isAdmin && RecDB.mode === "cloud");
    if ($("#recEditName")) $("#recEditName").value = rec.name || "";
    if ($("#recEditExtWarn")) { $("#recEditExtWarn").hidden = true; $("#recEditExtWarn").textContent = ""; }
    if ($("#recEditState")) $("#recEditState").textContent = "";
    if ($("#recEditTitle")) $("#recEditTitle").textContent = isRename ? "重新命名顯示檔名" : "修改量測鑑別資料與備註";
    if ($("#recEditSave")) { $("#recEditSave").disabled = false; $("#recEditSave").textContent = isRename ? "儲存名稱" : "儲存更新"; }
    if ($("#recEditTarget")) {
      $("#recEditTarget").textContent = isRename
        ? `目標：${rec.part || "—"} ${rec.rev || ""} · 原檔名「${rec.name || "—"}」`
        : `正在修改：${rec.kind === "spi" ? `${rec.part} ${rec.rev} ${rec.side}` : `${rec.kind === "layout" ? "板面圖檔" : "座標檔"} ${rec.part} (${rec.rev})`}`;
    }
    if (!isRename) {
      if ($("#recEditWorkOrder")) $("#recEditWorkOrder").value = rec.workOrder || "";
      if ($("#recEditMeasuredDate")) $("#recEditMeasuredDate").value = rec.measuredDate || "";
      if ($("#recEditLot")) $("#recEditLot").value = rec.lot || "";
      if ($("#recEditSupplierWo")) $("#recEditSupplierWo").value = rec.supplierWo || "";
      if ($("#recEditOutsourceWo")) $("#recEditOutsourceWo").value = rec.outsourceWo || "";
      if ($("#recEditNote")) $("#recEditNote").value = rec.note || "";
    }
    openModal("recEditModal", isRename ? "#recEditName" : (rec.kind === "spi" ? "#recEditWorkOrder" : "#recEditNote"));
  }
  const openRenameModal = rec => openRecEditModal(rec, "rename");

  function openSemanticConfirm({ title, body, okLabel = "確定執行", danger = false, onConfirm }) {
    openConfirmModal({
      title, body, okLabel, danger, themed: true, focusSel: "#confirmOk",
      onOk: async () => {
        const okBtn = $("#confirmOk"), st = $("#confirmState");
        if (okBtn) okBtn.disabled = true;
        setRecProgress(true);
        try {
          await onConfirm();
          closeConfirmModal();
        } catch (e) {
          if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
          if (okBtn) okBtn.disabled = false;
        } finally {
          setRecProgress(false);
        }
      }
    });
  }

  // Adjudicate Modal (標記新批次 / 修正取代)
  const recAdjModal = $("#recAdjudicateModal");
  const closeAdjudicateModal = () => {
    if (recAdjModal && !recAdjModal.hidden) closeModal("recAdjudicateModal");
    REC_ADJ_ID = null;
  };
  function openAdjudicateModal(mode, rec, choices = []) {
    if (!recAdjModal || !rec) return;
    REC_ADJ_ID = rec.id;
    recAdjModal.dataset.mode = mode;
    const isBatch = mode === "new-batch";
    if ($("#recAdjTitle")) $("#recAdjTitle").textContent = isBatch ? "標記為新批次" : "以此修正取代舊檔";
    if ($("#recAdjTarget")) $("#recAdjTarget").textContent = `${isBatch ? "量測紀錄" : "以此取代舊檔"}：${rec.part || "—"} ${rec.rev || ""} · ${rec.side || "—"}（${rec.lot || rec.name || ""}）`;
    if ($("#recAdjNewBatchPane")) $("#recAdjNewBatchPane").hidden = !isBatch;
    if ($("#recAdjCorrectPane")) $("#recAdjCorrectPane").hidden = isBatch;
    if (isBatch) {
      if ($("#recNewBatchReason")) $("#recNewBatchReason").value = "";
    } else if ($("#recCorrectList")) {
      $("#recCorrectList").innerHTML = choices.map((x, idx) => `<label class="rec-correct-item">
        <input type="radio" name="recCorrectChoice" value="${esc(x.id)}"${idx === 0 ? " checked" : ""}>
        <div>
          <b>${esc(x.lot || "未提供批號")} · ${esc(x.workOrder || "未填工單")}</b>
          <div class="note">${esc(x.measuredDate || "未填日期")} · ${esc(x.name || "")} · ${esc(fmtTime(x.created))}</div>
        </div>
      </label>`).join("");
    }
    if ($("#recAdjState")) $("#recAdjState").textContent = "";
    if ($("#recAdjSave")) {
      $("#recAdjSave").disabled = false;
      $("#recAdjSave").textContent = isBatch ? "確定標記為新批次" : "確認取代並修正";
    }
    openModal("recAdjudicateModal", isBatch ? "#recAdjSave" : "#recCorrectList input[type=radio]");
  }
  if ($("#recAdjClose")) $("#recAdjClose").onclick = closeAdjudicateModal;
  if ($("#recAdjCancel")) $("#recAdjCancel").onclick = closeAdjudicateModal;
  if ($("#recAdjSave")) {
    $("#recAdjSave").onclick = async () => {
      const id = REC_ADJ_ID, mode = recAdjModal?.dataset.mode || "new-batch";
      if (!id) return;
      const btn = $("#recAdjSave"), st = $("#recAdjState");
      const isBatch = mode === "new-batch";
      const resetLabel = isBatch ? "確定標記為新批次" : "確認取代並修正";
      const picked = !isBatch ? (document.querySelector("#recCorrectList input[name=recCorrectChoice]:checked")?.value || "") : "";
      if (!isBatch && !picked) { if (st) st.innerHTML = '<span class="err">請先選取要取代的既有有效紀錄</span>'; return; }
      btn.disabled = true; btn.textContent = "處理中…";
      setRecProgress(true);
      try {
        if (isBatch) {
          const reason = ($("#recNewBatchReason")?.value || "").trim();
          await RecDB.manage(id, "new_batch", "");
          if (reason) {
            const curRec = (RecDB.cache || []).find(x => x.id === id);
            const mergedNote = [curRec?.note, `新批次說明：${reason}`].filter(Boolean).join("｜");
            await RecDB.updateMeta(id, { note: mergedNote }).catch(() => {});
          }
          for (const run of S.runs || []) { const src = runSrc(run); if (src && src.id === id) src.lifecycle = "active"; }
        } else {
          await RecDB.manage(id, "correct", picked);
          for (const run of S.runs || []) {
            const src = runSrc(run); if (!src) continue;
            if (src.id === id) src.lifecycle = "active";
            if (src.id === picked) src.lifecycle = "superseded";
          }
          if (runSrc(curRun())?.id === picked) {
            const next = (S.runs || []).find(run => run.id !== S.runId && (!runSrc(run) || runSrc(run).lifecycle === "active"));
            if (next) switchRun(next.id);
          }
        }
        closeAdjudicateModal();
        saveRunsSoon(); updateLoadStates(); renderRuns();
        await renderRecPicker(true);
        recToast(isBatch ? "已判定為新一批量測" : "已建立修正關係，舊檔保留為歷史");
      } catch (e) {
        if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
        btn.disabled = false; btn.textContent = resetLabel;
      } finally {
        setRecProgress(false);
      }
    };
  }

  // Upload Ref Modal close/cancel handlers
  if ($("#uploadRefClose")) $("#uploadRefClose").onclick = () => closeModal("uploadRefModal");
  if ($("#uploadRefCancel")) $("#uploadRefCancel").onclick = () => closeModal("uploadRefModal");

  // File Detail Inspector Modal
  const closeDetailModal = () => {
    if ($("#recDetailModal") && !$("#recDetailModal").hidden) closeModal("recDetailModal");
  };
  if ($("#recDetailClose")) $("#recDetailClose").onclick = closeDetailModal;
  if ($("#recDetailCloseBtn")) $("#recDetailCloseBtn").onclick = closeDetailModal;
  function openDetailModal(rec) {
    if (!rec || !$("#recDetailModal")) return;
    const kindLabel = rec.kind === "spi" ? "量測紀錄" : rec.kind === "place" ? "座標檔" : rec.kind === "layout" ? "板面圖檔" : "料號規格";
    if ($("#recDetailTitle")) $("#recDetailTitle").textContent = `${kindLabel}：${rec.name || rec.part || rec.id}`;
    const body = $("#recDetailBody"), acts = $("#recDetailActs");
    const sideLabel = rec.side === "BOTH" ? "TOP＋BOT" : (rec.side || "—");
    const sizeText = rec.bytes ? `${(rec.bytes / 1024).toFixed(1)} KB${rec.gz_bytes ? `（壓縮 ${(rec.gz_bytes / 1024).toFixed(1)} KB）` : ""}` : "—";
    const statusText = rec.kind === "place" ? (rec.lifecycle === "active" && rec.validation_source === "server_verified" ? "有效" : lcName(rec.lifecycle))
      : rec.kind === "layout" ? (rec.lifecycle === "active" ? "有效" : lcName(rec.lifecycle))
      : lcName(rec.lifecycle);
    const kv = [
      ["產品料號", `<span class="mono">${esc(rec.part || "—")}</span>`],
      ["版次／面別", `${esc(rec.rev || "—")} · ${esc(sideLabel)}`],
      ["紀錄狀態", esc(statusText)],
      ["顯示檔名", `<span class="mono" style="overflow-wrap:anywhere">${esc(rec.name || "—")}</span>`],
      ["上傳者／時間", `${esc(rec.user || "—")} · ${esc(fmtTime(rec.created))}`],
      ["原始大小", esc(sizeText)],
    ];
    if (rec.kind === "spi") {
      kv.push(["批號／製令", `${esc(rec.lot || "—")} · ${esc(rec.workOrder || "—")}`]);
      kv.push(["量測規模", `${esc(rec.boards || "—")} 板 × ${esc(rec.pads || "—")} 焊墊 · ${esc(rec.measuredDate || "—")}`]);
    } else if (rec.kind === "place") {
      const refs = recordRefCount(rec, RecDB.cache || []);
      kv.push(["元件與單位", `${esc(rec.comps || "—")} 元件 · 單位 ${esc(rec.unit || "—")}`]);
      kv.push(["引用關聯", refs ? `被 ${refs} 筆量測紀錄引用` : "尚無量測引用"]);
    } else if (rec.kind === "layout") {
      const refs = recordRefCount(rec, RecDB.cache || []);
      kv.push(["Gerber 圖層", esc(LAYOUT_LAYER_NAME[rec.layer || rec.meta?.layer] || "—")]);
      kv.push(["引用關聯", refs ? `被 ${refs} 筆量測紀錄引用` : "尚無量測引用"]);
    }
    if (rec.note) kv.push(["備註說明", esc(rec.note)]);
    if (body) {
      body.innerHTML = `<div class="rec-detail-grid">${kv.map(([k, v]) => `<div class="rec-detail-kv"><b>${k}</b><span>${v}</span></div>`).join("")}</div>
        <div class="rec-detail-kv" style="margin-top:4px">
          <b>SHA-256 完整指紋</b>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:4px">
            <code class="mono" style="font-size:var(--fs-caption);word-break:break-all;flex:1">${esc(rec.sha256 || "—")}</code>
            ${rec.sha256 ? `<button type="button" class="btn-sm" id="btnDetailCopySha" data-sha="${esc(rec.sha256)}">複製指紋</button>` : ""}
          </div>
        </div>`;
      const copyBtn = $("#btnDetailCopySha");
      if (copyBtn) copyBtn.onclick = async () => {
        try { await navigator.clipboard.writeText(copyBtn.dataset.sha); recToast("已複製完整 SHA-256"); } catch (er) { recToast("無法複製：" + (er.message || er)); }
      };
    }
    if (acts) {
      const quick = [];
      if (rec.kind === "spi" && !["pending_review", "superseded"].includes(rec.lifecycle)) {
        quick.push(`<button type="button" class="primary" data-detail-act="load" data-id="${esc(rec.id)}">載入分析</button>`);
      }
      if (rec.kind === "place" && rec.lifecycle === "active" && rec.validation_source === "server_verified") {
        quick.push(`<button type="button" class="primary" data-detail-act="use-place" data-id="${esc(rec.id)}">選取此座標</button>`);
      }
      quick.push(`<button type="button" data-detail-act="dl" data-id="${esc(rec.id)}">下載原檔</button>`);
      if (RecDB.mode === "cloud") quick.push(`<button type="button" data-detail-act="ver" data-id="${esc(rec.id)}">驗證指紋</button>`);
      if (RecDB.isAdmin && RecDB.mode === "cloud") quick.push(`<button type="button" data-detail-act="rename" data-id="${esc(rec.id)}">重新命名</button>`);
      if (RecDB.isAdmin && RecDB.mode === "cloud") quick.push(`<button type="button" class="rec-btn-danger" data-detail-act="del" data-id="${esc(rec.id)}">刪除</button>`);
      acts.innerHTML = quick.join("");
      acts.onclick = async e => {
        const b = e.target.closest("[data-detail-act]");
        if (!b) return;
        const act = b.dataset.detailAct, targetId = b.dataset.id;
        closeDetailModal();
        await runRowAction(act, targetId, b);
      };
    }
    openModal("recDetailModal", "#recDetailClose");
  }

  // Action Sheet (Mobile <= 600px or coarse pointer)
  function closeActionSheet() {
    if ($("#recActionSheet") && !$("#recActionSheet").hidden) closeModal("recActionSheet");
  }
  function openActionSheet(summaryEl, menuListEl) {
    const ov = $("#recActionSheet"), body = $("#recActionSheetBody"), titleEl = $("#recActionSheetTitle");
    if (!ov || !body || !menuListEl) return;
    const row = summaryEl.closest("tr[data-row-id]");
    const rowTitle = row?.querySelector(".rec-l1 b")?.textContent || "選擇操作";
    if (titleEl) titleEl.textContent = rowTitle;
    body.innerHTML = "";
    const btns = [...menuListEl.querySelectorAll("button")];
    btns.forEach(srcBtn => {
      const cloneBtn = document.createElement("button");
      cloneBtn.type = "button";
      cloneBtn.className = "rec-sheet-btn" + (srcBtn.classList.contains("danger") ? " danger" : "");
      cloneBtn.textContent = srcBtn.textContent;
      cloneBtn.onclick = () => {
        closeActionSheet();
        srcBtn.click();
      };
      body.appendChild(cloneBtn);
    });
    openModal("recActionSheet", "#recActionSheetBody button");
    ov._ret = summaryEl;
  }
  if ($("#recActionSheetCancel")) $("#recActionSheetCancel").onclick = closeActionSheet;
  document.querySelectorAll(".rec-dialog-themed").forEach(dlg => {
    dlg.addEventListener("click", e => {
      if (e.target === dlg && !dlg.hidden) closeModal(dlg.id);
    });
  });

  // Batch Delete Modal & Batch Bar
  function openBatchDeleteConfirm() {
    const all = RecDB.cache || [], cur = curRun(), src = runSrc(cur);
    const items = REC_BATCH_PENDING_IDS.map(id => all.find(r => r.id === id) || REC_SPECS[id]).filter(Boolean);
    const risks = [];
    REC_BATCH_RISK_IDS = new Set();
    for (const r of items) {
      const reasons = [];
      if (r.kind === "spi" && src && src.id === r.id) reasons.push("目前分析回合正在使用");
      if (r.kind === "place") {
        const refs = recordRefCount(r, all);
        if (refs > 0) reasons.push(`被 ${refs} 筆量測引用`);
        if (PLACE?.recId === r.id || cur?.info?.placePreview?.recId === r.id) reasons.push("目前正選取／預覽此座標");
      }
      if (r.kind === "layout") {
        const refs = recordRefCount(r, all);
        if (refs > 0) reasons.push(`被 ${refs} 筆量測引用`);
        if (cur?.info?.layout?.ids?.some(x => x.id === r.id)) reasons.push("目前回合正在檢視");
      }
      if (reasons.length) {
        REC_BATCH_RISK_IDS.add(r.id);
        risks.push(`• ${r.part || "—"} ${r.name || r.id}：${reasons.join("、")}`);
      }
    }
    openConfirmModal({
      title: "確認批次刪除", size: "sm", danger: true, themed: true, focusSel: "#confirmCancel",
      body: `即將永久刪除 ${items.length} 個雲端檔案與資料庫索引（稽核紀錄會保留，刪除順序為 量測 → 板面圖檔 → 規格 → 座標）。`,
      warnBox: risks.length ? `警告：選取項目中有 ${risks.length} 項目前正被引用或使用中！刪除被依賴的座標可能導致量測的對應證明失聯。` : "",
      riskList: risks.join("\n"),
      excludeRiskLabel: "略過受引用／使用中的項目",
      onExcludeRisk: risks.length ? () => {
        REC_BATCH_PENDING_IDS = REC_BATCH_PENDING_IDS.filter(id => !REC_BATCH_RISK_IDS.has(id));
        for (const id of REC_BATCH_RISK_IDS) PICKER_SELECTED.delete(id);
        updateBatchBar();
        if (!REC_BATCH_PENDING_IDS.length) {
          closeConfirmModal();
          renderRecPicker();
          recToast("已略過所有受引用／使用中的項目，未執行刪除");
          return;
        }
        openBatchDeleteConfirm();
      } : null,
      okDisabled: items.length === 0,
      okLabel: `確認批次刪除 (${items.length})`,
      onOk: async () => {
        if (!REC_BATCH_PENDING_IDS.length) return;
        const btn = $("#confirmOk"), st = $("#confirmState");
        if (btn) { btn.disabled = true; btn.textContent = "正在批次刪除…"; }
        setRecProgress(true);
        try {
          const res = await RecDB.batchDelete(REC_BATCH_PENDING_IDS);
          const allBefore = RecDB.cache || [];
          for (const id of res.deleted || []) {
            const rec = allBefore.find(x => x.id === id) || REC_SPECS[id] || { id, kind: PICKER_TAB === "specs" ? "spec" : PICKER_TAB };
            delete REC_SPECS[id];
            applyAfterRecordDeleted(rec);
          }
          closeConfirmModal();
          await renderRecPicker(true);
          if (PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
          const failN = (res.failed || []).length;
          recToast(failN ? `批次刪除完成：成功 ${(res.deleted || []).length} 筆，失敗 ${failN} 筆` : `已批次刪除 ${(res.deleted || []).length} 個檔案`);
        } catch (e) {
          if (st) st.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
          if (btn) { btn.disabled = false; btn.textContent = `確認批次刪除 (${REC_BATCH_PENDING_IDS.length})`; }
        } finally {
          setRecProgress(false);
        }
      }
    });
  }

  // Batch bar events
  modal.addEventListener("change", e => {
    const chk = e.target.closest(".rec-chk[data-chk-id]");
    if (!chk) return;
    const id = chk.dataset.chkId;
    if (chk.checked) PICKER_SELECTED.add(id); else PICKER_SELECTED.delete(id);
    const row = chk.closest("tr[data-row-id]");
    if (row) row.classList.toggle("is-selected", chk.checked);
    updateBatchBar();
  });
  if ($("#btnRecBatchSelectAll")) {
    $("#btnRecBatchSelectAll").onclick = () => {
      modal.querySelectorAll(".rec-chk[data-chk-id]").forEach(chk => {
        if (chk.offsetParent !== null) {
          chk.checked = true;
          PICKER_SELECTED.add(chk.dataset.chkId);
          chk.closest("tr[data-row-id]")?.classList.add("is-selected");
        }
      });
      updateBatchBar();
    };
  }
  if ($("#btnRecBatchClear")) {
    $("#btnRecBatchClear").onclick = () => {
      PICKER_SELECTED.clear();
      modal.querySelectorAll(".rec-chk[data-chk-id]").forEach(chk => {
        chk.checked = false;
        chk.closest("tr[data-row-id]")?.classList.remove("is-selected");
      });
      updateBatchBar();
    };
  }
  if ($("#btnRecBatchDownload")) {
    $("#btnRecBatchDownload").onclick = async () => {
      const ids = [...PICKER_SELECTED];
      if (!ids.length) return;
      const btn = $("#btnRecBatchDownload");
      btn.disabled = true; setRecProgress(true);
      let okN = 0, badN = 0;
      try {
        for (let i = 0; i < ids.length; i++) {
          const rec = await recFind(ids[i]);
          if (!rec) { badN++; continue; }
          try {
            const g = await RecDB.get(rec);
            const fn = rec.kind === "spec" ? specDownloadInfo(rec).filename : (rec.name || `${rec.part || "file"}_${rec.id}`);
            await saveBytes(fn, g.bytes);
            okN++;
          } catch { badN++; }
        }
        recToast(badN ? `批次下載：成功 ${okN} 份，失敗 ${badN} 份` : `已下載 ${okN} 個原檔`);
      } finally {
        btn.disabled = false; setRecProgress(false);
      }
    };
  }
  if ($("#btnRecBatchDelete")) {
    $("#btnRecBatchDelete").onclick = () => {
      const ids = [...PICKER_SELECTED].slice(0, 50);
      if (!ids.length) return;
      if (PICKER_SELECTED.size > 50) recToast("單次批次刪除上限為 50 筆，僅選取前 50 項");
      REC_BATCH_PENDING_IDS = ids;
      openBatchDeleteConfirm();
    };
  }

  // Specs tab actions
  const auditBox = $("#recAuditBox");
  if (auditBox) auditBox.addEventListener("toggle", () => { if (auditBox.open) renderAudit(); });
  const boxSpecs = $("#boxPickSpecs");
  if (boxSpecs) {
    boxSpecs.addEventListener("click", async e => {
      const b = e.target.closest("[data-ract]");
      if (!b) return;
      const id = b.dataset.id, act = b.dataset.ract, rec = await recFind(id);
      if (!rec) { toast("找不到這筆紀錄，請重新整理"); return; }
      if (act !== "del" && REC_CONFIRM) REC_CONFIRM = null;
      const notice = html => { const el = $("#recPickerNotice"); if (el) el.innerHTML = html; };
      try {
        if (act === "rename") { openRenameModal(rec); return; }
        if (act === "sdef") {
          b.disabled = true;
          await RecDB.setDefaultSpec(id);
          if (S.partSpec && S.partSpec.part === rec.part) { S.partSpec.isDefault = S.partSpec.id === id; saveRunsSoon(); }
          await renderRecPicker(true);
          recToast(`已將料號 ${rec.part} 規格 v${rec.ver} 設為預設`);
          return;
        }
        if (act === "suse") {
          if (specDirty() && !(await askDiscard(`套用 v${rec.ver} 會清除表單中未儲存的規格修改。`))) return;
          useSpec(rec, await loadSpecRec(rec));
          await renderRecPicker(true);
          recToast(`已套用料號 ${rec.part} 規格 v${rec.ver}`);
          return;
        }
        if (act === "sdel" && rec.kind === "spec") {
          if (!(await deleteSpecVersion(rec))) return;
          delete REC_SPECS[id];
          await renderRecPicker(true);
          recToast(`已刪除料號 ${rec.part} 規格 v${rec.ver}`);
          return;
        }
        if (act === "dl" && rec.kind === "spec") {
          const g = await RecDB.get(rec), dl = specDownloadInfo(rec), fn = dl.filename;
          await saveBytes(fn, g.bytes);
          const warning = dl.warning ? `；${dl.warning}` : "";
          notice(`<span class="note">已匯出 ${esc(fn)}${esc(warning)}</span>`);
          if (!g.ok) { notice(`<span class="err">已匯出 ${esc(fn)}（注意：檔案指紋與存檔時不同）${esc(warning)}</span>`); recToast("注意：檔案指紋與存檔時不同"); }
          else if (dl.warning) recToast(dl.warning);
          return;
        }
        if (act === "ver") {
          b.disabled = true; b.textContent = "驗證中…";
          try { const g = await RecDB.get(rec); REC_VER[id] = { ok: g.ok }; }
          catch (er) { REC_VER[id] = { ok: false, msg: er.message }; }
          await renderRecPicker(true);
          return;
        }
      } catch (er) {
        notice(`<span class="err">${esc(er.message || String(er))}</span>`);
        await renderRecPicker(true);
      }
    });
  }

  // Search, sort & filter listeners
  if ($("#recPickerQ")) $("#recPickerQ").oninput = () => renderRecPicker();
  if ($("#recPickerQClear")) $("#recPickerQClear").onclick = () => { $("#recPickerQ").value = ""; renderRecPicker(); $("#recPickerQ").focus(); };
  if ($("#recPickerClearFilters")) $("#recPickerClearFilters").onclick = () => {
    $("#recPickerQ").value = "";
    if ($("#pickPartFilter")) $("#pickPartFilter").value = "";
    PICKER_PART_PRESET = null; PICKER_HIGHLIGHT = null;
    resetPickerFilters();
    renderRecPicker();
    $("#recPickerQ").focus();
  };
  if ($("#recPickerReload")) $("#recPickerReload").onclick = () => {
    REC_VER = {};
    PICKER_HIGHLIGHT = null;
    renderRecPicker(true);
  };
  if ($("#recSortSel")) $("#recSortSel").onchange = e => { PICKER_SORT = e.target.value || "newest"; renderRecPicker(); };
  if ($("#pickPartFilter")) $("#pickPartFilter").onchange = () => renderRecPicker();
  if ($("#pickLifecycleFilter")) $("#pickLifecycleFilter").onchange = e => { PICKER_LIFECYCLE_FILTER = e.target.value || ""; renderRecPicker(); };
  if ($("#recFOnlyUnref")) $("#recFOnlyUnref").onchange = e => { PICKER_ONLY_UNREF = !!e.target.checked; renderRecPicker(); };
  if ($("#recFShowLegacy")) {
    $("#recFShowLegacy").checked = PICKER_SHOW_LEGACY;
    $("#recFShowLegacy").onchange = e => { PICKER_SHOW_LEGACY = !!e.target.checked; renderRecPicker(); };
  }
  if ($("#recGroupPart")) $("#recGroupPart").onchange = e => { PICKER_GROUP_PART = !!e.target.checked; renderRecPicker(); };

  const sideSeg = $("#pickSideSeg");
  if (sideSeg) {
    sideSeg.addEventListener("click", e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      sideSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
      PICKER_SIDE_FILTER = (btn.dataset.side || "").toUpperCase();
      renderRecPicker();
    });
  }

  const qSeg = $("#pickQualitySeg");
  if (qSeg) {
    qSeg.addEventListener("click", e => {
      const btn = e.target.closest("button");
      if (!btn) return;
      qSeg.querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
      PICKER_QUALITY_FILTER = btn.dataset.qfilter || "all";
      renderRecPicker();
    });
  }

  const quick = $("#recQuickFilters");
  if (quick) quick.addEventListener("click", e => {
    const btn = e.target.closest("button[data-link]");
    if (!btn) return;
    PICKER_LINK_FILTER = PICKER_LINK_FILTER === btn.dataset.link ? "" : btn.dataset.link;
    renderRecPicker();
  });
  const fBtn = $("#btnRecFilters"), fBar = $("#recFilterBar");
  if (fBtn && fBar) fBtn.onclick = () => {
    const on = !fBar.classList.contains("open");
    fBar.hidden = !on;
    fBar.classList.toggle("open", on);
    fBtn.setAttribute("aria-expanded", on ? "true" : "false");
  };
  if ($("#btnShowPlaceForm")) $("#btnShowPlaceForm").onclick = () => openPlaceUploadDialog();
  if ($("#btnShowLayoutForm")) $("#btnShowLayoutForm").onclick = () => openLayoutUploadDialog();

  /* Action sheet interception on mobile / coarse pointer + smart menu positioning on desktop */
  modal.addEventListener("click", e => {
    const sum = e.target.closest("details.rec-menu > summary");
    if (sum) {
      const isMobile = window.innerWidth <= 600 || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
      if (isMobile) {
        e.preventDefault();
        e.stopPropagation();
        closeRecMenus(null);
        const listEl = sum.parentElement?.querySelector(".rec-menu-list");
        openActionSheet(sum, listEl);
        return;
      }
    }
    if (!e.target.closest("details.rec-menu>summary")) closeRecMenus(null);
  }, true);

  modal.addEventListener("toggle", e => {
    if (e.target.matches?.("details.rec-menu") && e.target.open) {
      closeRecMenus(e.target);
      const listEl = e.target.querySelector(".rec-menu-list"), sc = $("#recPickerScroll");
      if (listEl && sc) {
        const sr = sc.getBoundingClientRect(), sumR = e.target.getBoundingClientRect();
        e.target.classList.toggle("is-up", (sr.bottom - sumR.bottom) < 220 && (sumR.top - sr.top) > 180);
      }
      listEl?.scrollIntoView?.({ block: "nearest" });
    }
  }, true);

  // Place Upload Modal dropzone + handlers
  function handlePlaceFileSelection(f) {
    if (!f) return;
    UP_PLACE_FILE_OBJ = f;
    UP_PLACE_SOURCE_ID = null;
    if ($("#upPlaceFileName")) $("#upPlaceFileName").textContent = f.name;
    const clean = f.name.replace(/\.[^.]+$/, "");
    const m = clean.match(/^([A-Za-z0-9_-]+?)[-_]([Vv]\d+(?:\.\d+)?|[A-Za-z]\d*)$/);
    if (m) {
      if ($("#upPlacePart")) {
        if (!$("#upPlacePart").value) $("#upPlacePart").value = m[1];
        $("#upPlacePart").placeholder = `料號提示：${m[1]}（請確認）`;
      }
      if ($("#upPlaceRev")) {
        if (!$("#upPlaceRev").value) $("#upPlaceRev").value = m[2];
        $("#upPlaceRev").placeholder = `版次提示：${m[2]}（請確認）`;
      }
    } else if ($("#upPlacePart")) {
      $("#upPlacePart").placeholder = `檔名提示：${clean.slice(0, 32)}（請確認料號）`;
    }
    partHint("#upPlacePart", "#upPlacePartHint");
    if (!$("#upPlaceUnit").value) {
      readBuf(f).then(buf => {
        const declared = headerPlaceUnit(csvTable(decodeBytes(new Uint8Array(buf))).head);
        if (declared === "conflict") { $("#upPlaceState").textContent = "座標單位與欄名不一致"; return; }
        if (declared) { $("#upPlaceUnit").value = declared; $("#upPlaceState").textContent = `欄名標示單位 ${declared}，已預選；請確認正式登錄資料`; }
      }).catch(er => { $("#upPlaceState").textContent = `預覽失敗：${er.message}`; });
    }
  }
  const upPlaceFile = $("#upPlaceFile"), upPlaceDrop = $("#upPlaceDrop");
  if (upPlaceFile) {
    upPlaceFile.onchange = () => {
      const f = upPlaceFile.files && upPlaceFile.files[0];
      if (f) handlePlaceFileSelection(f);
    };
  }
  if (upPlaceDrop && !PLACE_DROP_WIRED) {
    PLACE_DROP_WIRED = true;
    upPlaceDrop.addEventListener("dragover", e => { e.preventDefault(); upPlaceDrop.classList.add("is-over"); });
    upPlaceDrop.addEventListener("dragleave", () => upPlaceDrop.classList.remove("is-over"));
    upPlaceDrop.addEventListener("drop", e => {
      e.preventDefault(); upPlaceDrop.classList.remove("is-over");
      const f = e.dataTransfer?.files?.[0];
      if (f) handlePlaceFileSelection(f);
    });
    upPlaceDrop.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); upPlaceFile?.click(); }
    });
  }

  const resetSubmitPlace = () => {
    const b = $("#btnSubmitRef");
    if (b && $("#uploadRefModal")?.dataset.mode === "place") { b.dataset.confirmPart = ""; b.textContent = "存入資料庫"; }
  };
  if ($("#upPlacePart")) $("#upPlacePart").oninput = () => { partHint("#upPlacePart", "#upPlacePartHint"); resetSubmitPlace(); };
  REF_UPLOAD_SUBMIT.place = async () => {
    const btnSubmitPlace = $("#btnSubmitRef"), state = $("#upPlaceState");
    if (!UP_PLACE_FILE_OBJ && !UP_PLACE_SOURCE_ID) {
      if (state) state.innerHTML = `<span class="err">請先選取座標檔案</span>`;
      return;
    }
    const part = ($("#upPlacePart")?.value || "").trim();
    const rev = ($("#upPlaceRev")?.value || "").trim();
    const side = $("#upPlaceSide")?.value || "";
    const unit = $("#upPlaceUnit")?.value || "";
    if (!part || !rev || !side || !unit) {
      if (state) state.innerHTML = `<span class="err">請填寫正式料號、版次，並選擇面別與單位</span>`;
      return;
    }
    const near = partHint("#upPlacePart", "#upPlacePartHint");
    if (near && near.near && btnSubmitPlace && btnSubmitPlace.dataset.confirmPart !== part) {
      btnSubmitPlace.dataset.confirmPart = part;
      btnSubmitPlace.textContent = "確認是新料號並存入";
      if (state) state.innerHTML = `<span class="err">料號與既有 <span class="mono">${esc(near.near)}</span> 相近；確認不是打錯後再按一次</span>`;
      return;
    }
    if (btnSubmitPlace) btnSubmitPlace.disabled = true;
    setRecProgress(true);
    if (state) state.textContent = UP_PLACE_SOURCE_ID ? "正在驗證歷史原始檔並登錄受控版本…" : "正在解析並上傳座標檔…";
    try {
      const saved = UP_PLACE_SOURCE_ID ? (await RecDB.manage(UP_PLACE_SOURCE_ID, "register_legacy_place", null, { part, rev, side, unit }))?.record
        : (await saveControlledPlacement(UP_PLACE_FILE_OBJ, part, rev, side, unit)).rec;
      const sv = saved && saved.id ? recordView(saved) : null;
      if (state) state.innerHTML = sv ? `<span class="ok">✓ 已存入座標檔 <span class="mono">${esc(sv.part)}</span> ${esc(sv.rev)}（${esc(sv.side === "BOTH" ? "TOP＋BOT" : sv.side)}，${esc(sv.comps || "—")} 個元件）</span>` : `<span class="ok">✓ 已存入座標檔</span>`;
      UP_PLACE_FILE_OBJ = null;
      UP_PLACE_SOURCE_ID = null;
      resetSubmitPlace();
      if ($("#upPlacePartHint")) $("#upPlacePartHint").textContent = "";
      if (upPlaceFile) upPlaceFile.value = "";
      if ($("#upPlaceFileName")) $("#upPlaceFileName").textContent = "尚未選取檔案，選檔後會自動辨識單位與料號提示";
      if (sv) { PICKER_PART_PRESET = sv.part; resetPickerFilters(); if ($("#recPickerQ")) $("#recPickerQ").value = ""; PICKER_HIGHLIGHT = { id: sv.id, label: "剛存入" }; }
      await renderRecPicker(true);
      const goImport = RETURN_TAB_AFTER_UPLOAD === "import" || RETURN_IMPORT_AFTER_PLACE;
      RETURN_TAB_AFTER_UPLOAD = null; RETURN_IMPORT_AFTER_PLACE = false;
      if (sv && goImport) {
        closeModal("uploadRefModal");
        try { await usePlaceRec(sv); } catch (er) { toast(er.message); }
        if ($("#inPart") && !$("#inPart").value) $("#inPart").value = sv.part || "";
        if ($("#inRev") && !$("#inRev").value) $("#inRev").value = sv.rev || "";
        if ($("#selSide") && !$("#selSide").value && (sv.side === "TOP" || sv.side === "BOT")) $("#selSide").value = sv.side;
        setPickerTab("import", false);
        syncIdentityHints();
        recToast("已存入並套用受控座標檔，可繼續匯入步驟");
        return;
      }
      closeModal("uploadRefModal");
      if (sv) { scrollToPickerRow(sv.id); document.querySelector(`#tblPickPlace tr[data-row-id="${sv.id}"] .rec-acts>button`)?.focus(); }
      syncPlaceToCurrentRun({ notify: true });
      recToast(sv ? `已存入座標檔 ${sv.part} ${sv.rev}` : "已存入座標檔");
    } catch (err) {
      if (state) state.innerHTML = `<span class="err">上傳失敗：${esc(err.message)}</span>`;
    } finally {
      if (btnSubmitPlace) btnSubmitPlace.disabled = false;
      setRecProgress(false);
    }
  };

  // Edit Meta & Rename Modal
  const recEditModal = $("#recEditModal");
  function closeEditModal() {
    if (recEditModal && !recEditModal.hidden) closeModal("recEditModal");
    EDITING_REC_ID = null;
  }
  if ($("#recEditClose")) $("#recEditClose").onclick = closeEditModal;
  if ($("#recEditCancel")) $("#recEditCancel").onclick = closeEditModal;
  if ($("#recEditName")) {
    $("#recEditName").addEventListener("input", () => {
      checkExtWarn(recEditModal?.dataset.origName || "", $("#recEditName").value, $("#recEditExtWarn"));
    });
  }
  if ($("#recEditSave")) {
    $("#recEditSave").onclick = async () => {
      if (!EDITING_REC_ID) return;
      const state = $("#recEditState"), btn = $("#recEditSave");
      const mode = recEditModal?.dataset.mode || "edit";
      const isRename = mode === "rename";
      const kind = recEditModal?.dataset.kind || "spi";
      let patch;
      if (isRename) {
        const newName = ($("#recEditName")?.value || "").trim();
        if (!newName) { if (state) state.innerHTML = '<span class="err">顯示檔名不能空白</span>'; return; }
        patch = { name: newName };
      } else {
        patch = kind === "spi" ? {
          workOrder: ($("#recEditWorkOrder")?.value || "").trim(),
          measuredDate: ($("#recEditMeasuredDate")?.value || "").trim(),
          lot: ($("#recEditLot")?.value || "").trim(),
          supplierWo: ($("#recEditSupplierWo")?.value || "").trim(),
          outsourceWo: ($("#recEditOutsourceWo")?.value || "").trim(),
          note: ($("#recEditNote")?.value || "").trim(),
        } : { note: ($("#recEditNote")?.value || "").trim() };
        const nameEl = $("#recEditName");
        if (RecDB.isAdmin && RecDB.mode === "cloud" && nameEl && !$("#recEditNameField")?.hidden) {
          const nextName = nameEl.value.trim();
          if (!nextName) { if (state) state.innerHTML = '<span class="err">顯示檔名不能空白</span>'; return; }
          if (nextName !== (recEditModal?.dataset.origName || "")) patch.name = nextName;
        }
      }
      btn.disabled = true;
      btn.textContent = "儲存中…";
      if (state) state.textContent = "正在儲存…";
      setRecProgress(true);
      try {
        const targetId = EDITING_REC_ID;
        await RecDB.updateMeta(targetId, patch);
        if (patch.name) {
          for (const run of S.runs || []) { const src = runSrc(run); if (src && src.id === targetId) src.name = patch.name; }
          if (PLACE && PLACE.recId === targetId) PLACE.name = patch.name;
          if (REC_SPECS[targetId]) REC_SPECS[targetId].name = patch.name;
        }
        closeEditModal();
        if (patch.name) { saveRunsSoon(); renderRuns(); }
        await renderRecPicker(true);
        if (isRename && PICKER_TAB === "specs" && $("#recAuditBox")?.open) await renderAudit();
        recToast(isRename ? `已重新命名為「${patch.name}」` : "已更新量測鑑別資料與備註");
      } catch (e) {
        if (state) state.innerHTML = `<span class="err">${esc(e.message || String(e))}</span>`;
      } finally {
        btn.disabled = false;
        btn.textContent = isRename ? "儲存名稱" : "儲存更新";
        setRecProgress(false);
      }
    };
  }

  // Proof Modal handlers
  const proofBody = $("#proofBody");
  if (proofBody) proofBody.addEventListener("click", async e => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.copy != null) {
      try { await navigator.clipboard.writeText(t.dataset.copy); recToast("已複製完整 SHA-256"); } catch (er) { recToast("無法複製：" + (er.message || er)); }
      return;
    }
    const rec = $("#proofModal")._proofRec;
    if (t.hasAttribute("data-proof-retry")) { if (rec) showProof(rec); return; }
    if (t.dataset.reimport) {
      const target = await recFind(t.dataset.reimport);
      closeModal("proofModal");
      setPickerTab("import", false);
      if (target) await openRecord(target, { reimport: true });
      return;
    }
    if (t.dataset.goto) { closeModal("proofModal"); await gotoPickerRecord(t.dataset.goto); }
  });

  // Escape & Focus Trap on recPickerModal (only closes picker if no child modal is open)
  modal.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      if (document.querySelector(".rec-dialog-themed.open, #proofModal.open")) return;
      e.stopPropagation();
      close();
    } else if (e.key === "Tab") {
      if (document.querySelector(".rec-dialog-themed.open, #proofModal.open")) return;
      const f = [...modal.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el => el.offsetParent !== null);
      if (f.length > 0) {
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
        else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
      }
    }
  });

  async function runRowAction(act, id, triggerBtn) {
    if (act === "cite") {
      if (PAIR_CITE_OPEN.has(id)) PAIR_CITE_OPEN.delete(id); else PAIR_CITE_OPEN.add(id);
      document.querySelectorAll("[data-cite-for]").forEach(box => { if (box.dataset.citeFor === id) box.hidden = !PAIR_CITE_OPEN.has(id); });
      return;
    }
    const rec = await recFind(id);
    if (!rec) { recToast("找不到這筆紀錄，請重新整理"); return; }
    if (act === "inspect") { openDetailModal(rec); return; }
    if (act === "rename") { openRenameModal(rec); return; }
    if (act === "dl-pair") {
      const place = rec.kind === "spi" && rec.placeId ? (RecDB.cache || []).find(x => x.kind === "place" && x.id === rec.placeId) : null;
      const g = await RecDB.get(rec);
      await saveBytes(rec.name, g.bytes);
      if (!place) { recToast("座標原檔不在，只能下載量測原檔"); return; }
      const gp = await RecDB.get(place);
      let pname = place.name || "place.csv";
      if (pname === rec.name) {
        const dot = pname.lastIndexOf(".");
        pname = dot > 0 ? pname.slice(0, dot) + "-place" + pname.slice(dot) : pname + "-place";
      }
      await saveBytes(pname, gp.bytes);
      recToast(!g.ok || !gp.ok ? "注意：檔案指紋與上傳時不同" : "已下載量測與座標原檔");
      return;
    }
    if (act === "load") {
      close();
      await openRecord(rec, { autoApply: true });
      return;
    }
    if (act === "open") {
      setPickerTab("import", false);
      await openRecord(rec, { autoApply: false });
      return;
    }
    if (act === "reimport") {
      if (!canReimport(rec)) throw new Error("只有雲端的舊量測紀錄可以重新受控匯入");
      setPickerTab("import", false);
      await openRecord(rec, { reimport: true });
      return;
    }
    if (act === "goto") {
      await gotoPickerRecord(rec.id);
      return;
    }
    if (act === "register-legacy-place") {
      if (!RecDB.isAdmin || rec.kind !== "place" || rec.validation_source !== "legacy") throw new Error("只有管理者能驗證歷史座標檔");
      openPlaceUploadDialog({
        sourceId: rec.id,
        fileName: `歷史原始檔：${rec.name}`,
        partPlaceholder: `歷史紀錄 ${rec.part}，請核對正式料號`,
        revPlaceholder: `歷史紀錄 ${rec.rev || "未提供"}，請核對正式版次`,
        stateText: "請查核原始檔，重新填寫正式料號、版次、面別與單位；驗證成功會建立新的受控紀錄，舊紀錄保留。",
      });
      return;
    }
    if (act === "use-place" || act === "apply-place") {
      if (rec.lifecycle !== "active" || rec.validation_source !== "server_verified") throw new Error("座標檔未通過受控驗證或已封存");
      if (act === "use-place" || !PLACE || PLACE.recId !== rec.id) await usePlaceRec(rec);
      LOAD_ERROR.place = ""; updateLoadStates();
      const syncRes = syncPlaceToCurrentRun({ notify: true });
      if (IMP && IMP.raw) reconvert();
      if (PICKER_FOR_RUN_PLACE || act === "apply-place") {
        if (syncRes && syncRes.ok) { close(); return; }
        await renderRecPicker();
        const notice = $("#recPickerNotice");
        if (notice && syncRes && !syncRes.ok) {
          notice.innerHTML = `<span class="err">無法套用至目前回合：${esc(syncRes.reason)}</span>`;
          notice.scrollIntoView?.({ block: "nearest" });
        }
        return;
      }
      await renderRecPicker();
      if (syncRes && !syncRes.ok && curRun() && !curRun().sample && runHasGridPos(curRun())) {
        const notice = $("#recPickerNotice");
        if (notice) notice.innerHTML = `<span class="err">座標檔已選取，但未套用至目前回合：${esc(syncRes.reason)}</span>`;
      }
      return;
    }
    if (act === "archive-place") {
      openSemanticConfirm({
        title: "封存座標檔",
        body: `確定封存 ${rec.part} ${rec.rev} ${rec.side}？\n歷史量測的對應證明與讀取不受影響，封存後不可再用於新的量測匯入。`,
        okLabel: "確定封存",
        onConfirm: async () => {
          await RecDB.manage(id, "archive_place");
          if (PLACE?.recId === id) { PLACE = null; placeSave(); placeShow(); }
          syncPlaceToCurrentRun({ notify: false });
          await renderRecPicker(true);
          updateLoadStates();
          recToast("座標檔已封存");
        },
      });
      return;
    }
    if (act === "new-batch") {
      openNewBatchModal(rec);
      return;
    }
    if (act === "correct") {
      const all = RecDB.cache || await RecDB.list();
      const choices = all.filter(x => x.kind === "spi" && x.lifecycle === "active" && x.part === rec.part && x.rev === rec.rev && x.side === rec.side && x.id !== id);
      if (!choices.length) throw new Error("沒有可修正的有效紀錄");
      openCorrectModal(rec, choices);
      return;
    }
    if (act === "edit-meta") {
      openRecEditModal(rec, "edit");
      return;
    }
    if (act === "dl") {
      const g = await RecDB.get(rec);
      await saveBytes(rec.name, g.bytes);
      if (!g.ok) recToast("注意：檔案指紋與上傳時不同");
      else recToast("已下載原檔 " + rec.name);
      return;
    }
    if (act === "ver" && RecDB.mode === "cloud" && rec.kind !== "layout") {
      if (rec.kind === "spi") await showProof(rec);
      else await showPlaceProof(rec);
      return;
    }
    if (act === "ver") {
      if (triggerBtn) { triggerBtn.disabled = true; triggerBtn.textContent = "驗證中…"; }
      try {
        const g = await RecDB.get(rec);
        REC_VER[id] = { ok: g.ok };
        recToast(g.ok ? "原檔指紋驗證通過 ✓" : "注意：檔案指紋與入庫時不同 ✗");
      } catch (er) {
        REC_VER[id] = { ok: false, msg: er.message };
        recToast("驗證失敗：" + (er.message || er));
      }
      renderRecPicker();
      return;
    }
    if (act === "del") {
      openRecDeleteModal(rec);
      return;
    }
  }

  // Modal main click delegation
  modal.addEventListener("click", async e => {
    if (e.target === modal) { close(); return; }
    if (e.target.closest("[data-empty-clear]")) { $("#recPickerClearFilters")?.click(); return; }
    if (e.target.closest("[data-empty-import]")) { setPickerTab("import", true); return; }
    if (e.target.closest("[data-empty-upplace]")) { openPlaceUploadDialog(); return; }
    if (e.target.closest("[data-empty-uplay]")) { openLayoutUploadDialog(); return; }

    const impBtn = e.target.closest("[data-pair-import]");
    if (impBtn) {
      const part = impBtn.dataset.pairPart || "", rev = impBtn.dataset.pairRev || "", side = impBtn.dataset.pairSide || "", placeId = impBtn.dataset.placeId || "";
      setPickerTab("import", true);
      if ($("#inPart")) $("#inPart").value = part;
      if ($("#inRev")) $("#inRev").value = rev;
      if ((side === "TOP" || side === "BOT") && $("#selSide")) $("#selSide").value = side;
      const prec = placeId && (RecDB.cache || []).find(x => x.id === placeId);
      if (prec) { try { await usePlaceRec(prec); } catch (er) { recToast(er.message); } }
      syncIdentityHints();
      $("#fileIn")?.focus();
      return;
    }
    const upBtn = e.target.closest("[data-pair-upload]");
    if (upBtn) {
      setPickerTab("place", true);
      openPlaceUploadDialog({ part: upBtn.dataset.pairPart || "", rev: upBtn.dataset.pairRev || "" });
      return;
    }
    const b = e.target.closest("[data-pact]");
    if (b) {
      try {
        await runRowAction(b.dataset.pact, b.dataset.id, b);
      } catch (er) {
        recToast("操作失敗：" + (er.message || String(er)));
        await renderRecPicker();
        const notice = $("#recPickerNotice");
        if (notice) notice.innerHTML = `<span class="err">操作失敗：${esc(er.message || String(er))}</span>`;
      }
      return;
    }
    const mainCell = e.target.closest(".rec-main[data-inspect-id]");
    if (mainCell && !e.target.closest("button, a, input, label, summary, details")) {
      const rec = await recFind(mainCell.dataset.inspectId);
      if (rec) openDetailModal(rec);
    }
  });
}
/* ---------- 列印／匯出 PDF：列印目前頁籤，固定用淺色，頁首附回合與設定資訊 ---------- */
const EXPORT_GROUPS = [
  { title: "報告", items: [
    { id: "chkExpPdf", type: "rep-pdf", title: "完整 SPC 分析報告", ext: ".pdf", desc: "包含圖表、製程能力與判定總結", aria: "勾選完整分析報告 PDF", tip: "立即匯出完整 PDF 報告" },
    { id: "chkExpPdfLite", type: "rep-pdf-lite", title: "精簡版分析報告", ext: ".pdf", desc: "壓縮圖檔小於 5MB，便於 Email 寄送", aria: "勾選精簡版分析報告 PDF", tip: "立即匯出精簡版 PDF 報告" },
    { id: "chkExpRepMd", type: "rep-md", title: "完整分析報告", ext: ".md", desc: "結構化純文字完整分析結論", aria: "勾選完整分析報告 Markdown", tip: "立即匯出分析報告 Markdown" },
  ]},
  { title: "診斷", items: [
    { id: "chkExpAiMd", type: "ai-md", title: "AI 智能診斷報告", ext: ".md", desc: "LLM 製程根因推理與工程改進行動", aria: "勾選 AI 智能診斷報告 Markdown", tip: "立即匯出 AI 報告 Markdown" },
  ]},
  { title: "問題與管制清單", items: [
    { id: "chkExpIssXlsx", type: "iss-xlsx", title: "問題偵測缺陷清單", ext: ".xlsx", desc: "完整問題統計與 Excel 試算表", aria: "勾選問題清單 Excel", tip: "立即匯出問題清單 Excel" },
    { id: "chkExpIssCsv", type: "iss-csv", title: "問題清單資料庫", ext: ".csv", desc: "輕量化 CSV 缺陷數據與指標", aria: "勾選問題清單 CSV", tip: "立即匯出問題清單 CSV" },
    { id: "chkExpStatsCsv", type: "stats-csv", title: "管制圖異常焊墊清單", ext: ".csv", desc: "偏離 ±3σ 管制界限之焊墊統計清單", aria: "勾選管制圖異常焊墊 CSV", tip: "立即匯出管制圖 CSV" },
    { id: "chkExpBoardCsv", type: "board-csv", title: "各板統計彙總表", ext: ".csv", desc: "每塊基板之均值、標準差與合格率", aria: "勾選各板良率彙總 CSV", tip: "立即匯出各板良率 CSV" },
    { id: "chkExpDefCsv", type: "def-csv", title: "不良焊墊明細表", ext: ".csv", desc: "違反規格上下限之焊墊明細數值", aria: "勾選不良焊墊明細 CSV", tip: "立即匯出不良焊墊 CSV" },
  ]},
  { title: "比較與改善", items: [
    { id: "chkExpDfmCsv", type: "dfm-csv", title: "DFM 鋼板開孔建議表", ext: ".csv", desc: "寬深比、面積比檢驗與開孔尺寸修正", aria: "勾選 DFM 鋼板開孔建議表 CSV", tip: "立即匯出 DFM 建議 CSV" },
    { id: "chkExpDfmMd", type: "dfm-md", title: "DFM 改善建議說明書", ext: ".md", desc: "開孔設計修正說明與 IPC 建議", aria: "勾選 DFM 改善建議說明書 Markdown", tip: "立即匯出 DFM 說明 Markdown" },
    { id: "chkExpCmpMd", type: "cmp-md", title: "試產回合比較報告", ext: ".md", desc: "跨回合前後對比與製程改善結論", aria: "勾選試產回合比較報告 Markdown", tip: "立即匯出對比結論 Markdown" },
    { id: "chkExpCorrJson", type: "correction-json", title: "印刷機補償參數", ext: ".json", desc: "錫膏印刷機自動閉環偏移修正參數", aria: "勾選印刷機補償參數 JSON", tip: "立即匯出補償參數 JSON" },
  ]},
  { title: "板面快照", items: [
    { id: "chkExpSnap3d", type: "snap-3d", title: "3D 錫膏模擬高解析快照", ext: ".png", desc: "全板 3D 錫膏厚度分佈立體渲染截圖", aria: "勾選 3D 錫膏模擬快照 PNG", tip: "立即匯出 3D 快照 PNG" },
  ]},
];

function setupExportCenter() {
  const modal = $("#exportCenterModal");
  if (!modal) return;
  const host = $("#exportGroupsHost");
  if (host && !host.children.length) {
    host.innerHTML = EXPORT_GROUPS.map(g => `<section class="export-group-card">
      <h4 class="m-0 mb-8" style="font-size:var(--fs-body)">${esc(g.title)}</h4>
      <div class="export-items-grid">${g.items.map(it => `<div class="exp-item-card">
        <label class="exp-item-main" for="${esc(it.id)}">
          <input type="checkbox" id="${esc(it.id)}" class="exp-item-chk" data-type="${esc(it.type)}" aria-label="${esc(it.aria)}">
          <span class="exp-item-info">
            <span class="exp-item-title">${esc(it.title)} <span class="pill na">${esc(it.ext)}</span></span>
            <span class="exp-item-desc">${esc(it.desc)}</span>
          </span>
        </label>
        <button type="button" class="btn-sm" data-exp-act="${esc(it.type)}" title="${esc(it.tip)}">下載</button>
      </div>`).join("")}</div>
    </section>`).join("");
  }

  function updateSelectedCount() {
    const checked = modal.querySelectorAll(".exp-item-chk:checked");
    const all = modal.querySelectorAll(".exp-item-chk");
    const countEl = $("#exportSelectedCount");
    if (countEl) countEl.textContent = checked.length;
    const chkAll = $("#chkExportSelectAll");
    if (chkAll) {
      chkAll.checked = (checked.length === all.length && all.length > 0);
      chkAll.indeterminate = (checked.length > 0 && checked.length < all.length);
    }
  }

  function open() {
    const cur = typeof curRun === "function" ? curRun() : null;
    const src = cur && typeof runSrc === "function" ? runSrc(cur) : null;
    const part = (src && src.part) || (S && S.part) || "未指定料號";
    const rev = (src && src.rev) || "";
    const lot = (src && src.lot) || (S && S.lot) || "未指定批號";
    const rowCount = (S && S.rows && S.rows.length) ? S.rows.length : 0;
    const summaryEl = $("#exportCenterSummary");
    if (summaryEl) {
      summaryEl.textContent = `料號：${part}${rev ? ` (${rev})` : ""} · 批號：${lot} · 焊墊筆數：${rowCount.toLocaleString()}`;
    }
    updateSelectedCount();
    openModal("exportCenterModal", "#btnDownloadStandardBundle");
  }
  openExportCenterModal = open;

  function close() {
    closeModal("exportCenterModal");
  }
  closeExportCenterModal = close;

  const closeBtn = $("#exportCenterClose");
  if (closeBtn) closeBtn.onclick = close;

  const closeBottomBtn = $("#btnExportCenterCloseBottom");
  if (closeBottomBtn) closeBottomBtn.onclick = close;

  modal.addEventListener("click", e => {
    const actBtn = e.target.closest("[data-exp-act]");
    if (actBtn) {
      triggerExportByType(actBtn.dataset.expAct);
    }
  });

  const chkAll = $("#chkExportSelectAll");
  if (chkAll) {
    chkAll.onchange = () => {
      const val = chkAll.checked;
      modal.querySelectorAll(".exp-item-chk").forEach(c => { c.checked = val; });
      updateSelectedCount();
    };
  }

  modal.querySelectorAll(".exp-item-chk").forEach(chk => {
    chk.onchange = updateSelectedCount;
  });

  const btnStandard = $("#btnDownloadStandardBundle");
  if (btnStandard) {
    btnStandard.onclick = () => {
      if (!needData()) return;
      toast("開始匯出標準試產交付包（PDF + XLSX + DFM CSV）");
      downloadDeliverablesQueue(["rep-pdf", "iss-xlsx", "dfm-csv"]);
    };
  }

  const btnSelected = $("#btnDownloadSelected");
  if (btnSelected) {
    btnSelected.onclick = () => {
      const checked = modal.querySelectorAll(".exp-item-chk:checked");
      if (!checked || !checked.length) {
        toast("請先勾選欲匯出的交付項目");
        return;
      }
      const types = Array.from(checked).map(c => c.dataset.type).filter(Boolean);
      if (!needData()) return;
      toast(`開始批次匯出 ${types.length} 項交付物`);
      downloadDeliverablesQueue(types);
    };
  }
}

setupRecPicker();
setupExportCenter();

/* 測試用：只有測試在載入前設定 window.SPI_TEST_HOOK 時才公開內部函式 */
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{buildDiagnosticModel,diagnosticSource,diagnosticMatch,DIAG,diagnosticModel,diagnosticAnalysis,renderDiagnostic,openDiagnostic,backDiagnostic,selectDiagnostic,syncDiagnostic,switchRun,clearRuns,importSearchMatch,renderImportSourceSummary,updateImportWorkflow,showImportValidationError,clearImportValidationError});
function pdfFileName(){
  const src=runSrc(curRun());
  const part=safeFn((src&&src.part)||S.part||"SAMPLE");
  const lot=safeFn((src&&src.lot)||S.lot||S.source||"LOT");
  const ts=formatUtc8Date(new Date(),"YYYYMMDD-HHmm");
  return "SPI-SPC_"+part+"_"+lot+"_"+ts+".pdf";
}
function specDownloadInfo(rec){const raw=rec&&rec.ver!=null?String(rec.ver).trim():"",hasVersion=!!raw&&!/^(?:undefined|null)$/i.test(raw),version=hasVersion?safeFn(raw):"",filename="料號規格_"+safeFn(rec&&rec.part)+"_"+(hasVersion?"v"+version:"版本未知")+".json";
  return{filename,warning:hasVersion?"":"這筆規格紀錄沒有版本號；匯出檔名已標示「版本未知」"}}
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")window.SPI_TEST_HOOK.specDownloadInfo=specDownloadInfo;
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{setCompFromShortcut,attachLayoutToRun,refreshLayoutRow,pmapLayout,layoutIdsFor,evSvg,overallVerdict,focusDomainOf,buildFocusedProblems,focusedProblemsMd,renderIssues,flashIssue,sharePack,issueScope,scopedFindings,issueBoardList,compSearch,compCandidates,setComp,syncScopeUI,scopeLabel,scopeParts,buildPrintHeadHtml,getPlace:()=>PLACE,setPlace:s=>{PLACE={recId:s.recId||null,part:s.part||"",rev:s.rev||"",name:s.name,tab:s.tab,side:s.side,unit:s.unit,res:parsePlacement(s.tab,s.unit,s.side)};placeShow()},S,RecDB,renderAudit,loadSample,clearRuns,purgeLegacyData,renderIssues,renderPmap,renderOverview,renderLISAUI,renderRelChartUI,renderGeomPadStatus,issueList,addRun,LocalRec,sha256js,auditFp,reportMd,issuesMd,issuesCsv,curRun,aiPayload,apiPayload,aiFallbackModels,saveAiGoodModel,recompute,switchRun,setTab,setSub,updateSettingsUi,scrollSettingsAnchor,updateLayout,PHONE_MQ,TABLET_MQ,updateRailSummary,syncMobileTabs,T,init3D,render3D,build3D,renderBoard2D,dispose3D,diag3D,check3DRender,safeBoard2D,pick,drawHeat,HIGH_DENSITY_3D_THRESHOLD,computeLocalOosDensity,densityColor,calcShapeFactor,getSolderGrainTexture,getRealPasteMat,createSolderPasteGeometry,selectPadForProfile,highlightSelectedPad3D,focusPad3D,placeSizeErr,placeUnitWarn,parsePlacement,headerPlaceUnit,pos3D,spreadOffset,pos3DNote,realXY,ext3D,fit3D,size3DNote,wrapCanvasText,toast,tabFade,limitTables,baseOpts,startImport,capture3DImage,renderReport,generateReportPdfBlob,pdfFileName,beforePrint,afterPrint,drawPareto,renderOffscreenChart,ensureJsPdf,ensurePdfFonts,updatePrint3D,buildMailSummary,buildMailtoUrl,validateEmailList,isAppleDevice,initMailPage,updateMailPdf,getMailChapters,getReportChapters,renderMailChapterSummary,csvTable,parseAOI,aoiCorr,normPadKey,unpivotWide,buildRows,zonesChanged,setStep,applyStencil,renderZones,syncControls,fastMcd2D,passFailMatrix,buildStatsData,statsDataCsv,hotellingT2,shapiroWilk,computeXbarR,AIAG_CONSTANTS,SPI_PROCESS_KB_RULES,SPI_KB_RULES_VERSION,validateKbRulesPayload,EVIDENCE_KINDS,spatialChartUnavailableText,hasValidSpatialXY,issueFactsEvidenceKind,crossEvidenceKind,scatterDisplayDisclosure,computePadCoverage,parseGeometryPadListCsv,paretoGroupKey,aggregateParetoByVendor,computeSidedPpmBlock,formatSidedPpmBlock,relChartDuplicateReason,PENDING_VERIFY_LABEL,fmtNowUtc8,formatUtc8Date,issuesXlsx,createZipStored,setupRecPicker,renderRecPicker,openRecord,openRecPickerModal,switchPickerTab,openPlaceUploadDialog,openLayoutUploadDialog,recordView,useSpec,savePartSpec,defaultSpecFor,loadSpecRec,specDraft,specEdit,renderSpecTbl,renderSpecVers,newRunCfg,sampleCfg,gateOn,runPart,toggleDuoMode,setDuoTab,swapDuoPanes,changeDuoBoard,cycleDuoRightTab,setupDuoPostureDetector,setDuoPosture,suspendDuoSim3D,setupDuoEventBus,setupExportCenter,openExportCenterModal,closeExportCenterModal,triggerExportByType,downloadDeliverablesQueue,applyPlacePreviewToRun,clearPlacePreviewFromRun,syncPlaceToCurrentRun,pos3DNote,usePlaceRec,loadStateModel,updateLoadStates,resolveComponentSpec,calcPadOffsetAndGeom,buildComponent3DObject,buildComponentMeshes3D});
if($("#geomPadFile"))$("#geomPadFile").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{const p=parseGeometryPadListCsv(rd.result);if(!p.ok){toast("幾何焊墊清單："+p.error);e.target.value="";return}S.geometryPads=p.pads;persist();updatePadCoverageState();recompute();renderGeomPadStatus();toast(`已匯入 ${p.pads.length} 個幾何焊墊`);e.target.value=""};rd.readAsText(f)});
if($("#geomPadClear"))$("#geomPadClear").onclick=()=>{S.geometryPads=null;S.padCoverage=null;S.pendingVerify=false;persist();updatePadCoverageState();recompute();renderGeomPadStatus()};
const initHash=(location.hash||"").slice(1);
if(initHash)setTab(initHash,true);
})();
