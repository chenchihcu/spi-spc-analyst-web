/* ui/boot.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { AIAG_CONSTANTS, EVIDENCE_KINDS, HIGH_DENSITY_3D_THRESHOLD, PENDING_VERIFY_LABEL, S, SPI_KB_RULES_VERSION, SPI_PROCESS_KB_RULES, aggregateParetoByVendor, analyze, aoiCorr, buildDiagnosticModel, buildFocusedProblems, buildRows, buildStatsData, compXY, computeLocalOosDensity, computePadCoverage, computeSidedPpmBlock, computeXbarR, createZipStored, crossEvidenceKind, csvTable, densityColor, diagnosticMatch, diagnosticSource, fastMcd2D, fmtNowUtc8, focusDomainOf, focusedProblemsMd, formatSidedPpmBlock, formatUtc8Date, hasSpatialXY, hasValidSpatialXY, headerPlaceUnit, hotellingT2, issueFactsEvidenceKind, issuesCsv, issuesMd, issuesXlsx, minMax, normPadKey, overallVerdict, paretoGroupKey, parseAOI, parseGRR, parseGeometryPadListCsv, passFailMatrix, realXY, relChartDuplicateReason, safeId, sampleAOI, sampleData, sampleGRR, samplePhmeCSV, scatterDisplayDisclosure, scopeLabel, scopePart, scopeParts, shapiroWilk, spatialChartUnavailableText, specWin, statsDataCsv, updatePadCoverageState, validateKbRulesPayload } from "../core/core.mjs";
import { drawVec, getT2BoardsData, renderAdv, renderBoardProfileXYUI, renderHotellingT2UI, renderLISAUI, renderOrientationUI, renderRelChartUI, setWipe } from "../render/advanced.mjs";
import { renderCap, renderRollingCpk } from "../render/capability.mjs";
import { renderAOI, renderCompare, renderDOE, renderGRR } from "../render/compare-lab.mjs";
import { renderControl } from "../render/control-charts.mjs";
import { DIAG, backDiagnostic, diagnosticAnalysis, diagnosticModel, enterDiagnostic, evSvg, flashIssue, gateOn, issueBoardList, issueList, issueScope, openDiagnostic, renderDiagnostic, renderIssues, renderPmap, renderTab, scopedFindings, selectDiagnostic, showCtx, syncDiagnostic } from "../render/issues.mjs";
import { goPad, hasData, renderOverview } from "../render/overview.mjs";
import { drawHeat, drawPareto } from "../render/pareto-cross.mjs";
import { initHash, pdfFileName, setupExportCenter, specDownloadInfo } from "../render/print.mjs";
import { PHONE_MQ, TABLET_MQ, afterPrint, anonCheck, applyChartFontDefaults, applyTheme, beforePrint, buildMailSummary, buildMailtoUrl, buildPrintHeadHtml, buildReportChapterCheckboxes, capture3DImage, changeDuoBoard, closeExportCenterModal, closeRecPickerModal, cycleDuoRightTab, downloadDeliverablesQueue, ensureJsPdf, ensurePdfFonts, generateReportPdfBlob, getMailChapters, getReportChapters, initMailPage, isAppleDevice, mailFile, moreSheetCtrl, openExportCenterModal, openLayoutUploadDialog, openPlaceUploadDialog, openRecord, pmapLayout, renderMailChapterSummary, renderOffscreenChart, renderReport, setDuoPosture, setDuoTab, setupDuoEventBus, setupDuoPostureDetector, suspendDuoSim3D, swapDuoPanes, switchPickerTab, syncMailLength, toggleDuoMode, toggleTheme, triggerAppPrint, triggerDuoHaptic, triggerExportByType, updateLayout, updateMailPdf, updatePrint3D, updateRailSummary, usePlaceRec, validateEmailList, wrapCanvasText } from "../render/problem-map.mjs";
import { T, __set_playT, build3D, buildComponent3DObject, buildComponentMeshes3D, calcPadOffsetAndGeom, calcShapeFactor, check3DRender, createSolderPasteGeometry, diag3D, dispose3D, drawCrossSectionProfile, ext3D, fit3D, focusPad3D, getRealPasteMat, getSolderGrainTexture, highlightSelectedPad3D, init3D, pick, playT, pos3D, pos3DNote, render3D, renderBoard2D, resolveComponentSpec, safeBoard2D, selectPadForProfile, size3DNote, spreadOffset, stopPlay } from "../render/view3d.mjs";
import { AI_EVIDENCE_RULE, AI_SERVER_META, __set_AI_LAST_USAGE, __set_aiAbort, aiAbort, aiFallbackModels, aiPayload, analyzeViaApi, apiPayload, loadAiCfg, maybeAutoRefreshAiModels, mdLite, refreshAiModels, renderAiKeyCards, renderAiUsageUI, saveAiCfg, saveAiGoodModel, snapshotAiInputsToCfg, syncAiCfgInputs, updateAiKeyBadge, updateAiPreview, updateAiStatusLabels } from "./ai.mjs";
import { HAS_API, HOLD, USER_MENU_ACTIONS, __set_COLLAPSED, __set_csRsT, __set_enhT, __set_lastY, closeMore, confirmCreateShare, createShare, csRsT, enhT, enhancePanel, enhancing, lastY, limitTables, loadMyShares, meP, openShareFromUrl, railH, revokeCurrentShare, scrollSettingsAnchor, setSub, sharePack, sheetData, sheetTools, syncMoreTools, updateMore, updateSettingsUi, updateVars } from "./boot-share.mjs";
import { COMP_ACT, COMP_OPTS, __set_COMP_ACT, applyScope, closeCompList, compActive, compCandidates, compSearch, renderCompList, setComp, setCompFromShortcut, setTab, syncMobileTabs, syncScopeUI, tabFade } from "./comp-scope.mjs";
import { IMP, IMPORT_FLOW_ERROR_TARGET, PLACE, __set_IMP, __set_IMPORT_FLOW_COMPLETE, __set_IMPORT_FLOW_PHASE, __set_IMPORT_FLOW_RESULT, __set_PLACE, addRun, applyPlacePreviewToRun, applyProfile, askDiscard, clearImportFieldErrors, clearImportValidationError, clearPlacePreviewFromRun, clearRuns, closeModal, convertImp, curRun, defaultSpecFor, drop, esc, gotoSpecCard, impFlowHost, impOpts, impThk, importSearchMatch, initRuns, loadSample, loadSpecRec, newRunCfg, openModal, parsePlacement, placeLoad, placeSave, placeShow, placeSizeErr, placeUnitWarn, prefillImpThk, previewImport, profileOpts, profiles, purgeLegacyData, readImportFile, recFields, recPartNote, reconvert, reconvertThk, renderImportSourceSummary, renderMap, renderSpecTbl, renderSpecVers, runMetrics, runPart, sampleCfg, savePartSpec, saveProfiles, saveRunsSoon, showImportFieldError, showImportValidationError, showSideAuto, specDirty, specDraft, specEdit, startImport, switchRun, syncIdentityHints, syncPlaceToCurrentRun, thkOk, toast, unpivotWide, updateImportWorkflow, useSpec, vendorUI } from "./data-import.mjs";
import { $, $$, OFFLINE } from "./dom.mjs";
import { __set_PICKER_HIGHLIGHT, openRecPickerModal, partHint, renderRecPicker, setupRecPicker } from "./place-proof.mjs";
import { LOAD_ERROR, LocalRec, RecDB, attachLayoutToRun, auditFp, computeQualitySnapshot, fmtTime, initLayoutForm, layoutIdsFor, loadStateModel, openLayoutRegister, recFind, recordView, refreshLayoutRow, renderAudit, renderRecords, runSrc, sha256js, srcInfo, updateLoadStates } from "./records-db.mjs";
import { NO_DATA_MSG, closeAppSettings, needData, openAppSettings, reportMd, setupSubtabs } from "./report-export.mjs";
import { APP, __set_zDrag, applyStencil, baseOpts, boardBounds, busy, chartCaptionFontPx, detWorker, drawZoneMap, holdRender, limitLabels, mapXf, normalizeRelChart, persist, recompute, renderGeomPadStatus, renderZones, runBusy, setStep, syncControls, vlines, zDrag, zonesChanged } from "./shell.mjs";
if(OFFLINE&&$("#offlineBanner"))$("#offlineBanner").hidden=false;
if($("#moreAppVer"))$("#moreAppVer").textContent=APP.ver;
if($("#moreAppBuilt"))$("#moreAppBuilt").textContent=APP.built;
if(window.Chart)Chart.register(vlines,limitLabels);
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{limitLabels,chartCaptionFontPx});
$("#railSpecBtn").onclick=$("#btnGoStencilThk").onclick=()=>{setTab("data");setSub("stencil-spec","thk");const el=$("#inStencil2");if(el)el.focus({preventScroll:true})};
(function(){const cv=$("#zoneMap");const pt=e=>{const rc=cv.getBoundingClientRect(),X=mapXf(cv);return X.toMm((e.clientX-rc.left)*cv.width/rc.width,(e.clientY-rc.top)*cv.height/rc.height)};
  cv.addEventListener("pointerdown",e=>{if(!S.step.zones.length)return;cv.setPointerCapture(e.pointerId);const[x,y]=pt(e);__set_zDrag({x0:x,y0:y,x1:x,y1:y})});
  cv.addEventListener("pointermove",e=>{if(!zDrag)return;const[x,y]=pt(e);zDrag.x1=x;zDrag.y1=y;drawZoneMap()});
  const end=()=>{if(!zDrag)return;const d=zDrag;__set_zDrag(null);if(Math.abs(d.x1-d.x0)<.5||Math.abs(d.y1-d.y0)<.5){drawZoneMap();return}
    const z=S.step.zones.find(z=>z.id===S.selZone)||S.step.zones[0];S.selZone=z.id;Object.assign(z,{mode:"rect",x0:+Math.min(d.x0,d.x1).toFixed(1),y0:+Math.min(d.y0,d.y1).toFixed(1),x1:+Math.max(d.x0,d.x1).toFixed(1),y1:+Math.max(d.y0,d.y1).toFixed(1)});zonesChanged()};
  cv.addEventListener("pointerup",end);cv.addEventListener("pointercancel",end)})();
$("#chkStep").onchange=e=>setStep(e.target.checked);
$("#btnAddZone").onclick=()=>{const id=Math.max(0,...S.step.zones.map(z=>z.id))+1,B=boardBounds(),cx=(B.x0+B.x1)/2,cy=(B.y0+B.y1)/2;
  S.step.zones.push({id,name:"區域 "+id,mode:"rect",group:S.rows[0]?.group||"",x0:+(cx-6).toFixed(1),y0:+(cy-6).toFixed(1),x1:+(cx+6).toFixed(1),y1:+(cy+6).toFixed(1),t:S.stencil});S.selZone=id;zonesChanged()};
$("#inStencil2").onchange=e=>applyStencil(parseFloat(e.target.value));
(window.requestIdleCallback||(f=>setTimeout(f,1500)))(()=>{if(typeof Worker!=="undefined")detWorker()});
$("#ctxBack").onclick=()=>{const id=S.ctx&&S.ctx.id;S.ctx=null;setTab("issues/list");if(id)setTimeout(()=>flashIssue(id),60)};
$("#ctxClose").onclick=()=>{S.ctx=null;showCtx()};
$("#btnGateSpec").onclick=()=>{setTab("data");gotoSpecCard();const el=$("#btnSpecSave");if(el&&!el.disabled)el.focus({preventScroll:true})};
$("#btnGateRuns").onclick=()=>{setTab("data");setSub("runs")};
$("#diagBack").onclick=backDiagnostic;
$("#diagClear").onclick=()=>{DIAG.source=null;DIAG.board=null;DIAG.entity=null;DIAG.detailPage=0;renderDiagnostic()};
for(const [id,field]of[["diagMatrixBy","matrixBy"],["diagBoxBy","boxBy"],["diagFactor","factor"],["diagMetric","metric"]])$("#"+id).onchange=e=>{DIAG[field]=e.target.value;DIAG.page=0;DIAG.boxPage=0;DIAG.factorPage=0;DIAG.detailPage=0;if(field==="matrixBy")DIAG.entity=null;renderDiagnostic()};
$("#diagnosticPanel").addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.diagPage){DIAG[b.dataset.diagPage]+=+b.dataset.step;renderDiagnostic();return}if(b.dataset.dboard!=null){const M=diagnosticModel();selectDiagnostic(M.boards[+b.dataset.dboard],b.dataset.dentity!=null?M.entities[+b.dataset.dentity]?.key:null)}});
$("#issList").addEventListener("click",e=>{const b=e.target.closest("[data-diag-issue]");if(!b)return;e.preventDefault();e.stopPropagation();const issue=S.F.find(x=>String(x.id)===b.dataset.diagIssue);if(issue)openDiagnostic(issue)});
$("#selMetric").onchange=e=>{S.metric=e.target.value;syncControls();recompute()};
$("#selGroup").onchange=e=>{S.group=e.target.value;recompute()};
(()=>{const inp=$("#inComp"),ul=$("#compList");if(!inp||!ul)return;
  inp.addEventListener("focus",()=>{inp.select();__set_COMP_ACT(-1);renderCompList("")});
  inp.addEventListener("input",()=>{__set_COMP_ACT(-1);renderCompList(inp.value)});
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
$$(".tab").forEach(t=>{const p=$("#p-"+t.dataset.tab);t.id="tab-"+t.dataset.tab;t.setAttribute("aria-controls","p-"+t.dataset.tab);if(p)p.setAttribute("aria-labelledby",t.id);t.onclick=()=>setTab(t.dataset.tab)});
$(".tabs").addEventListener("keydown",e=>{const T=$$(".tab"),i=T.findIndex(t=>t.dataset.tab===S.tab);let j=null;if(e.key==="ArrowRight")j=(i+1)%T.length;else if(e.key==="ArrowLeft")j=(i-1+T.length)%T.length;else if(e.key==="Home")j=0;else if(e.key==="End")j=T.length-1;if(j==null)return;e.preventDefault();setTab(T[j].dataset.tab);T[j].focus()});
if($("#tabScrollL"))$("#tabScrollL").onclick=()=>{const bar=$(".tabs");if(!bar)return;bar.scrollLeft=Math.max(0,bar.scrollLeft-Math.max(180,bar.clientWidth*0.6));tabFade()};
if($("#tabScrollR"))$("#tabScrollR").onclick=()=>{const bar=$(".tabs");if(!bar)return;bar.scrollLeft=Math.min(bar.scrollWidth-bar.clientWidth,bar.scrollLeft+Math.max(180,bar.clientWidth*0.6));tabFade()};
if($("#selRollWin"))$("#selRollWin").onchange=()=>{if(S.tab==="capability")renderRollingCpk()};
if($("#segHeatMode"))$$("#segHeatMode button").forEach(b=>b.onclick=()=>{S.heatMode=b.dataset.hm==="density"?"density":"avg";$$("#segHeatMode button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));if(hasData())drawHeat()});
$("#heat").addEventListener("click",e=>{const A=S.A;if(!A||!hasValidSpatialXY(A.rows,hasSpatialXY))return;const hasPadXY=A.rows.some(realXY),hRows=A.rows.filter(r=>hasPadXY?realXY(r):compXY(r)),xyOf=r=>hasPadXY?{x:r.x,y:r.y}:{x:r.componentX,y:r.componentY},cv=$("#heat"),rc=cv.getBoundingClientRect(),px=(e.clientX-rc.left)*cv.width/rc.width,py=(e.clientY-rc.top)*cv.height/rc.height;
  const[xa,xb]=minMax(hRows,r=>xyOf(r).x),[ya,yb]=minMax(hRows,r=>xyOf(r).y),x0=xa-3,x1=xb+3,y0=ya-3,y1=yb+3,pad=24,sc=Math.min((cv.width-2*pad)/(x1-x0),(cv.height-2*pad)/(y1-y0));
  let best=null,bd=1e9;for(const r of hRows){const xy=xyOf(r),d=Math.hypot(pad+(xy.x-x0)*sc-px,pad+(y1-xy.y)*sc-py);if(d<bd){bd=d;best=r}}if(best&&bd<30)goPad(best.pad)});
$("#heat").style.cursor="pointer";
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
$("#selAlignBoard").onchange=e=>{S.board=e.target.value;renderAdv()};
$("#inVec").oninput=e=>{$("#vecOut").textContent=e.target.value+"×";drawVec()};
$("#inWipe2").onchange=e=>setWipe(e.target.value);
$("#selSqDir").onchange=e=>{S.sqDir=e.target.value==="X"?"X":"Y";persist();syncControls();recompute()};
["cmpA","cmpB","cmpM"].forEach(id=>$("#"+id).onchange=e=>{S[id]=id==="cmpM"?e.target.value:+e.target.value;renderCompare()});
$("#aoiFile").onchange=e=>{const fl=e.target.files[0];if(!fl)return;if(!curRun()){e.target.value="";toast(NO_DATA_MSG);return}fl.text().then(t=>{try{curRun().aoi=parseAOI(t);saveRunsSoon();renderAOI()}catch(er){$("#aoiState").textContent=er.message}})};
$("#btnAoiSample").onclick=()=>{if(!curRun()){toast(NO_DATA_MSG);return}curRun().aoi=parseAOI(sampleAOI(S));saveRunsSoon();renderAOI()};
$("#aoiM").onchange=e=>{S.aoiM=e.target.value;renderAOI()};
$("#aoiBw").onchange=e=>{const v=+e.target.value;if(v>0){S.aoiBw=v;renderAOI()}};
$("#doeResp").onchange=e=>{S.doeResp=e.target.value;renderDOE()};
$("#btnDoeSample").onclick=()=>{const ex=S.runs.find(r=>r.name.startsWith("DOE"));const id=ex?ex.id:addRun("DOE · 印刷參數 2³ 全因子",sampleData({variant:"DOE"}),["volume","height","area","offx","offy"],sampleCfg());if(!ex)S.runs.find(r=>r.id===id).sample=true;switchRun(id);setTab("improve/lab")};
$("#grrFile").onchange=e=>{const fl=e.target.files[0];if(!fl)return;fl.text().then(t=>{try{S.grr=parseGRR(t);renderGRR()}catch(er){$("#grrState").textContent=er.message}})};
$("#btnGrrSample").onclick=()=>{S.grr=parseGRR(sampleGRR(S));renderGRR()};
$("#grrM").onchange=e=>{S.grrM=e.target.value;renderGRR()};
$("#selBoard").onchange=e=>{S.board=e.target.value;if(!T.ok){renderBoard2D();return}build3D()};
$("#btnWorst").onclick=()=>{if(S.A.worst){S.board=S.A.worst.board;$("#selBoard").value=S.board;if(!T.ok){renderBoard2D();return}build3D()}};
$("#btnPlay").onclick=()=>{if(!T.ok)return;if(playT)return stopPlay();$("#btnPlay").setAttribute("aria-pressed","true");$("#btnPlay").textContent="停止播放";__set_playT(setInterval(()=>{if(!T.ok)return stopPlay();const B=S.A.boards,i=(B.indexOf(S.board)+1)%B.length;S.board=B[i];$("#selBoard").value=S.board;build3D()},900))};
if($("#btn3dTouch"))$("#btn3dTouch").onclick=()=>{const b=$("#btn3dTouch"),el=$("#view3d"),on=b.getAttribute("aria-pressed")!=="true";b.setAttribute("aria-pressed",String(on));b.textContent=on?"完成 3D 操作":"操作 3D";if(el)el.classList.toggle("touch-3d",on)};
if($("#seg3dRenderMode"))$$("#seg3dRenderMode button").forEach(b=>b.onclick=()=>{S.sim3dMode=b.dataset.m;$$("#seg3dRenderMode button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(!T.ok){renderBoard2D();return}build3D()});
if($("#seg3dCompMode"))$$("#seg3dCompMode button").forEach(b=>b.onclick=()=>{S.comp3dMode=b.dataset.m;$$("#seg3dCompMode button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(!T.ok)return;build3D()});
$$("#segColor button").forEach(b=>b.onclick=()=>{S.colorMode=b.dataset.v;$$("#segColor button").forEach(x=>x.setAttribute("aria-pressed",x===b));if(S.colorMode==="density"&&S.sim3dMode==="real"){S.sim3dMode="heatmap";$$("#seg3dRenderMode button").forEach(x=>x.setAttribute("aria-pressed",x.dataset.m==="heatmap"))}if(!T.ok){renderBoard2D();return}build3D()});
$("#inExag").oninput=e=>{S.exag=+e.target.value;$("#exagOut").textContent=S.exag+"×";if(!T.ok)return;build3D()};
$("#chkGhost").onchange=e=>{S.ghost=e.target.checked;if(!T.ok){renderBoard2D();return}build3D()};
if($("#chkBridgeWarn"))$("#chkBridgeWarn").onchange=e=>{S.bridgeWarn=e.target.checked;if(!T.ok){renderBoard2D();return}build3D()};
if($("#segCsAxis"))$$("#segCsAxis button").forEach(b=>b.onclick=()=>{S.csAxis=b.dataset.axis;$$("#segCsAxis button").forEach(x=>x.setAttribute("aria-pressed",x===b));drawCrossSectionProfile(S.selectedPad)});
$("#btnSpecGrpAdd").onclick=()=>{const g=$("#selSpecGrp").value,k=$("#selSpecGrpM").value;if(!g||!runPart())return;const d=specDraft();
  if(d.groups[g]&&d.groups[g][k]){toast("這個元件群組已有此項目的覆寫");return}(d.groups[g]=d.groups[g]||{})[k]=specWin(d.specs[k]);d.dirty=true;saveRunsSoon();renderSpecTbl()};
$("#btnSpecSave").onclick=async()=>{const part=runPart();if(!part||S.specSrc==="sample")return;const d=specDraft();
  if(OFFLINE){try{toast(await savePartSpec("",false))}catch(e){$("#specTblErr").textContent="無法套用："+e.message}return}
  $("#specSaveTarget").textContent=`料號 ${part} · 鋼板厚度 ${S.stencil} µm${S.partSpec?` · 依據 v${S.partSpec.ver}`:""}`;
  $("#specSaveNote").value=d.pendingNote||"";$("#specSaveErr").textContent="";$("#specSaveDefault").checked=!S.partSpec||!!S.partSpec.isDefault;openModal("specSaveModal","#specSaveNote")};
$("#specSaveOk").onclick=async()=>{const b=$("#specSaveOk");b.disabled=true;$("#specSaveErr").textContent="";
  try{const msg=await savePartSpec($("#specSaveNote").value,$("#specSaveDefault").checked);closeModal("specSaveModal");toast(msg)}catch(e){$("#specSaveErr").textContent="無法儲存："+e.message}finally{b.disabled=false}};
$("#btnSpecDiscard").onclick=async()=>{if(!S.specDraft)return;if(specDirty()&&!(await askDiscard("表單中未儲存的規格修改會被清除，回到目前套用的版本。")))return;S.specDraft=null;saveRunsSoon();renderSpecTbl()};
$("#btnSpecVers").onclick=()=>{if(!runPart())return;openModal("specVerModal");renderSpecVers()};
$("#selRun").onchange=e=>switchRun(+e.target.value);
$("#btnAddB").onclick=()=>{const cb=sampleCfg();cb.aperture={groups:{"U2 BGA":{red:-8}}};cb.wipe=3;const id=addRun("改版 B 範例 "+(S.runs.length+1),sampleData({variant:"B",seed:20261020+S.runs.length}),["volume","height","area","offx","offy"],cb);S.runs.find(r=>r.id===id).sample=true;S.cmpB=id;switchRun(id)};
$("#btnSample").onclick=loadSample;
document.addEventListener("click",e=>{if(!e.target.closest)return;if(e.target.closest("[data-load-sample]")){e.preventDefault();loadSample()}else if(e.target.closest("[data-goto-import]")){e.preventDefault();if(typeof openRecPickerModal==="function")openRecPickerModal("import")}});
try{const v=localStorage.getItem("spi-vendor");if(v&&[...$("#selVendor").options].some(o=>o.value===v))$("#selVendor").value=v}catch(e){}
placeLoad();
vendorUI();
$("#inPart").oninput=()=>{partHint("#inPart","#inPartHint");recPartNote()};
$("#inPart").onchange=()=>prefillImpThk();
$("#inRev").oninput=()=>syncIdentityHints();
$("#inImpStencil").onchange=()=>{$("#inImpStencil").removeAttribute("aria-invalid");reconvertThk()};
$("#selVendor").onchange=()=>{try{localStorage.setItem("spi-vendor",$("#selVendor").value)}catch(e){}vendorUI();reconvert()};
$("#selSide").onchange=()=>{delete $("#selSide").dataset.auto;if(IMP)IMP.sideAuto=null;showSideAuto();syncIdentityHints();reconvert()};
$("#placeClear").onclick=()=>{__set_PLACE(null);placeSave();placeShow();reconvert();clearImportFieldErrors("btnSelectPlace");renderImportSourceSummary();updateImportWorkflow();syncIdentityHints();syncPlaceToCurrentRun({notify:false})};
$("#btnSelectPlace").onclick=()=>{if(typeof openRecPickerModal==="function")openRecPickerModal("place");else{$("#btnOpenRecModal")?.click();$("#btnPickPlace")?.click()}};
$("#btnGridApplyPlace").onclick=()=>{if(typeof openRecPickerModal==="function")openRecPickerModal("place",{forRunPlace:true});else $("#btnSelectPlace").onclick()};
$("#btnRegisterPlace").onclick=()=>{const side=$("#selSide")?.value||"";if(typeof openRecPickerModal==="function")openRecPickerModal("place");if(typeof openPlaceUploadDialog==="function")openPlaceUploadDialog({part:safeId($("#inPart")?.value),rev:($("#inRev")?.value||"").trim(),side:(side==="TOP"||side==="BOT")?side:"",returnToImport:true})};
$("#btnRegisterLayout").onclick=()=>openLayoutRegister();
$("#placeChoices").onclick=async e=>{const b=e.target.closest("[data-pick-place]");if(!b)return;const rec=(RecDB.cache||[]).find(x=>x.id===b.dataset.pickPlace);if(!rec){toast("找不到這份座標檔，請重新整理");return}try{await usePlaceRec(rec);syncPlaceToCurrentRun({notify:true});if(IMP&&IMP.raw)reconvert()}catch(er){toast(er.message)}};
$("#impValidationSummary")?.querySelector("[data-import-error-jump]")?.addEventListener("click",()=>{const target=IMPORT_FLOW_ERROR_TARGET;if(target?.focus){target.focus();target.scrollIntoView?.({block:"center"})}});
impFlowHost?.addEventListener("input",e=>{if(e.target.matches("input,select,textarea")){clearImportValidationError();clearImportFieldErrors(e.target.id);syncIdentityHints();if($("#recNote")?.querySelector(".err"))$("#recNote").textContent="";renderImportSourceSummary();updateImportWorkflow()}});
impFlowHost?.addEventListener("change",e=>{if(e.target.matches("input,select,textarea")){clearImportValidationError();clearImportFieldErrors(e.target.id);syncIdentityHints();if($("#recNote")?.querySelector(".err"))$("#recNote").textContent="";renderImportSourceSummary();updateImportWorkflow()}});
["optOff","optH","optVol","inSub","optDateFmt","optDupMode","optGrpFallback"].forEach(id=>{const el=$("#"+id);if(el)el.onchange=()=>IMP&&previewImport()});
$("#selProfile").onchange=e=>{if(!IMP)return;applyProfile(e.target.value);renderMap()};
$("#btnSaveProfile").onclick=()=>{if(!IMP)return;const name=safeId($("#inProfileName").value)||"自訂設定檔",cols={};Object.entries(IMP.map).forEach(([k,i])=>cols[k]=IMP.tab.head[i]);
  const ps=profiles().filter(p=>p.name!==name);ps.push({name,cols,opts:impOpts()});saveProfiles(ps);profileOpts("u"+(ps.length-1));$("#parseErr").textContent="";$("#mapPrev").insertAdjacentHTML("afterbegin",`<span class="pill ok">已儲存設定檔「${esc(name)}」</span> `)};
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
  __set_IMPORT_FLOW_RESULT(demo?"範例資料已載入並開始分析。":OFFLINE?(locked?"資料已載入記憶體（未存檔）；請設定規格後開始分析。":"資料已載入記憶體（未存檔）並開始分析。"):locked?"資料已保存；請完成規格設定後開始分析。":"資料已保存並開始分析。");
  runBusy(`正在分析 ${rows.length.toLocaleString()} 筆資料…`,()=>{
  holdRender(()=>{if(mode==="replace"&&curRun()){const c=curRun();c.rows=rows;c.metrics=runMetrics(metrics,info.heightUnit);c.name=name;c.info=info;c.aoi=null;c.sample=demo;c.cfg=cfg;S.runId=null;switchRun(c.id)}
    else{const id=addRun(name,rows,metrics,cfg,info);if(demo)S.runs.find(r=>r.id===id).sample=true;switchRun(id)}});
  $("#mapBox").hidden=true;__set_IMP(null);__set_IMPORT_FLOW_COMPLETE(true);__set_IMPORT_FLOW_PHASE("");updateImportWorkflow();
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
    if(btnGoList)btnGoList.onclick=()=>{banner.hidden=true;if(src&&src.id)__set_PICKER_HIGHLIGHT({id:src.id,label:"剛匯入"});if(typeof switchPickerTab==="function")switchPickerTab("spi",true)};
  }
  if(typeof renderRecPicker==="function")renderRecPicker(true);})};
const applyImportHandler=$("#btnApply").onclick;
$("#btnApply").onclick=async function(event){clearImportValidationError();clearImportFieldErrors();__set_IMPORT_FLOW_PHASE("apply");updateImportWorkflow();try{return await applyImportHandler.call(this,event)}finally{__set_IMPORT_FLOW_PHASE("");const message=$("#parseErr")?.textContent||$("#recNote")?.querySelector(".err")?.textContent||"";if(message)showImportValidationError(message,document.activeElement);updateImportWorkflow()}};
$("#btnRead").onclick=()=>startImport($("#pasteIn").value,"貼上資料.csv");
$("#btnPhme").onclick=()=>{$("#pasteIn").value=samplePhmeCSV();startImport($("#pasteIn").value,"PHME 格式範例");if(IMP){IMP.demo=true;recFields()}};
$("#fileIn").onchange=e=>{const fl=e.target.files[0];if(fl)readImportFile(fl);e.target.value=""};
["dragover","dragenter"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.add("over")}));
["dragleave","drop"].forEach(ev=>drop.addEventListener(ev,e=>{e.preventDefault();drop.classList.remove("over")}));
drop.addEventListener("drop",e=>{const fl=e.dataTransfer.files[0];if(fl)readImportFile(fl)});
setupSubtabs("#p-issues .subtabs","data-subnav-issues",v=>v==="diagnostic"?enterDiagnostic():setTab("issues/"+v));
setupSubtabs("#p-control .subtabs","data-subnav-control",v=>setTab(v==="multi"?"control/multi":v==="acf"?"control/acf":"control"));
if($("#selGScale"))$("#selGScale").onchange=()=>{if(S.tab==="control"&&S.chart==="g")renderControl()};
setupSubtabs("#p-deep .subtabs","data-subnav-deep",v=>setTab("deep/"+v));
if($("#selOrientMode"))$("#selOrientMode").onchange=()=>{if(S.tab==="deep")renderOrientationUI()};
if($("#selProfBins"))$("#selProfBins").onchange=()=>{if(S.tab==="deep")renderBoardProfileXYUI()};
if($("#chkProfStroke"))$("#chkProfStroke").onchange=()=>{if(S.tab==="deep")renderBoardProfileXYUI()};
setupSubtabs("#p-improve .subtabs","data-subnav-improve",v=>setTab("improve/"+v));
if($("#appSettingsClose"))$("#appSettingsClose").onclick=closeAppSettings;
if($("#appSettingsDone"))$("#appSettingsDone").onclick=closeAppSettings;
if ($("#btnGoAiCfg")) $("#btnGoAiCfg").onclick = () => openAppSettings("ai");
if($("#btnGoWipeSpec"))$("#btnGoWipeSpec").onclick=()=>{setTab("data");setSub("paste-spec","spec");const el=$("#inWipe2");if(el)el.focus({preventScroll:true})};
$("#btnAI").onclick=async()=>{const out=$("#aiOut"),st=$("#aiState");
  if(!(S.rows&&S.rows.length)){st.textContent=NO_DATA_MSG;return}
  let sample=null;try{sample=window.claude&&await window.claude.use("sample")}catch(e){}
  if(!sample)return analyzeViaApi(out,st);
  __set_aiAbort(new AbortController());$("#btnAI").disabled=true;$("#btnAIStop").hidden=false;st.textContent="分析中…";out.innerHTML="";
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
  finally{$("#btnAI").disabled=false;$("#btnAIStop").hidden=true;__set_aiAbort(null)}};
$("#btnAIStop").onclick=()=>aiAbort&&aiAbort.abort();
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
      if(j.usage){__set_AI_LAST_USAGE(j.usage);renderAiUsageUI(j.usage,pCfg,cfg.activeProvider)}
    }catch(e){}
  }
};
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
try{matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>renderTab());new MutationObserver(()=>renderTab()).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]})}catch(e){}
try{__set_COLLAPSED(new Set(JSON.parse(localStorage.getItem("spi-collapsed")||"[]")))}catch(e){}
new MutationObserver(ms=>{if(enhancing)return;if(!ms.some(m=>m.type==="childList"&&m.target.closest&&m.target.closest(".panel:not([hidden])")))return;clearTimeout(enhT);__set_enhT(setTimeout(enhancePanel,30))}).observe(document.querySelector(".wrap")||document.body,{childList:true,subtree:true});
addEventListener("scroll",()=>{const y=scrollY,st=$(".sticky");if(!st)return;if(Date.now()<HOLD){__set_lastY(y);$("#toTop").hidden=y<innerHeight*0.6;return}const head=$("header.top"),past=y>(head?head.offsetHeight:0)+railH()+40;
  if(y>lastY+6&&past){if(!st.classList.contains("compact")){st.classList.add("compact");updateVars()}}else if(y<lastY-6||!past){if(st.classList.contains("compact")){st.classList.remove("compact");updateVars()}}
  if(Math.abs(y-lastY)>6)__set_lastY(y);$("#toTop").hidden=y<innerHeight*0.6},{passive:true});
addEventListener("resize",()=>{updateVars();clearTimeout(enhT);__set_enhT(setTimeout(enhancePanel,120))});
addEventListener("resize",()=>{clearTimeout(csRsT);__set_csRsT(setTimeout(()=>{const p=$("#p-sim3d");if(p&&!p.hidden)drawCrossSectionProfile(S.selectedPad)},150))});
$("#toTop").onclick=()=>scrollTo({top:0,behavior:"smooth"});
if(sheetData&&!sheetData.children.length){
  sheetData.innerHTML=[
    '<button type="button" class="sheet-row" id="mBtnOpenRecModal"><span>記錄庫</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" data-mtab="data"><span>資料與規格</span><span class="sheet-arrow">›</span></button>',
    '<button type="button" class="sheet-row" id="mBtnOpenExportModal"><span>匯出</span><span class="sheet-arrow">›</span></button>',
  ].join("");
}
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
USER_MENU_ACTIONS.forEach(({desk,mob,fn})=>{
  if(!fn)return;
  const d=$(desk),m=$(mob);
  if(d)d.onclick=fn;
  if(m)m.onclick=()=>{if(typeof moreSheetCtrl!=="undefined"&&moreSheetCtrl)moreSheetCtrl.close();fn()};
});
$("#btnMore").onclick=e=>{e.stopPropagation();const open=$("#moreMenu").hidden;$("#moreMenu").hidden=!open;$("#btnMore").setAttribute("aria-expanded",String(open));if(open){const f=$("#moreMenu").querySelector("button:not([hidden]),a:not([hidden])");f&&f.focus()}};
document.addEventListener("click",e=>{if(!e.target.closest("#moreWrap"))closeMore()});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#moreMenu").hidden){closeMore();$("#btnMore").focus()}});
$("#moreMenu").addEventListener("click",e=>{if(e.target.closest("button,a"))closeMore()});
new MutationObserver(updateMore).observe($("#moreMenu"),{attributes:true,subtree:true,attributeFilter:["hidden"]});
setupSubtabs("#p-data .subtabs","data-sub",v=>setSub(v));
$(".tabs").addEventListener("scroll",tabFade,{passive:true});
addEventListener("resize",tabFade);
setTimeout(tabFade,0);
setTimeout(()=>{updateMore();updateVars()},0);
if(!window.Chart)$("#libWarn").hidden=false;
meP.then(j=>{if(!j)return;$("#userName").textContent=j.user;$("#userChip").hidden=false;$("#logoutLink").hidden=false;if(!OFFLINE)$("#offlineLink").hidden=false;if(window.CompressionStream)$("#btnShare").hidden=false});
RecDB.ready=meP.then(j=>{if(j&&j.user){RecDB.mode="cloud";RecDB.me=j.user}}).catch(()=>{});
RecDB.ready.then(()=>{if(window.document)refreshLayoutRow()});
$("#stateSpi").onclick=()=>{const refs=runSrc(curRun())?.unmatchedRefs||[];if(!refs.length)return;$("#proofModal")._proofRec=null;$("#proofTitle").textContent=`無座標位號（${refs.length}）`;$("#proofBody").innerHTML=`<p class="note rec-prewrap">${esc(refs.join("、"))}</p>`;openModal("proofModal","[data-close]")};
initLayoutForm();
if($("#selSide"))$("#selSide").addEventListener("change",()=>refreshLayoutRow());
addEventListener("beforeprint",beforePrint);
addEventListener("afterprint",afterPrint);
buildReportChapterCheckboxes();
if($("#btnRepPrint")){
  $("#btnRepPrint").onclick=()=>{setTab("report");triggerAppPrint()};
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
if(anonCheck)anonCheck.onchange=updateAiPreview;
window.addEventListener("popstate",e=>{
  const target=e.state?.tab||(location.hash||"").slice(1);if(target)setTab(target,true);
});
S.runs=[];
S.cmpA=null;
S.cmpB=null;
S.aoiBw=10;
S.grr=null;
if(window.SPI_TEST_HOOK&&window.SPI_TEST_HOOK.bootSample===true)initRuns(false);else clearRuns();
purgeLegacyData().then(()=>meP).then(j=>{if((j||HAS_API)&&window.DecompressionStream)return openShareFromUrl()});
updateLayout();
try {
  window.matchMedia(PHONE_MQ).addEventListener("change", updateLayout);
  window.matchMedia(TABLET_MQ).addEventListener("change", updateLayout);
} catch(e) {}
$$("#moreSheet [data-mtab]").forEach(b=>{
  b.onclick=()=>{if(moreSheetCtrl)moreSheetCtrl.close();const sub=b.dataset.mtabSub;setTab(sub?b.dataset.mtab+"/"+sub:b.dataset.mtab)};
});
$$(".mtab [data-tab]").forEach(b=>{
  b.onclick=()=>setTab(b.dataset.tab);
});
if(typeof window!=="undefined"&&window.matchMedia){
  try{window.matchMedia(PHONE_MQ).addEventListener("change",applyChartFontDefaults)}catch(e){}
}
$("#selRun").addEventListener("change",updateRailSummary);
$("#selMetric").addEventListener("change",updateRailSummary);
$("#selGroup").addEventListener("change",updateRailSummary);
updateRailSummary();
syncMoreTools();
try{const svT=localStorage.getItem("spi-theme");applyTheme(svT==="dark"?"dark":"light",false)}catch(e){applyTheme("light",false)}
if($("#btnThemeSettings"))$("#btnThemeSettings").onclick=toggleTheme;
if($("#duoExitBtn"))$("#duoExitBtn").onclick=()=>{if(S.duo)S.duo.manualOverride=true;toggleDuoMode(false)};
if($("#duoPrevBoardBtn"))$("#duoPrevBoardBtn").onclick=()=>{triggerDuoHaptic();changeDuoBoard(-1)};
if($("#duoNextBoardBtn"))$("#duoNextBoardBtn").onclick=()=>{triggerDuoHaptic();changeDuoBoard(1)};
if($("#duoRightTabBtn"))$("#duoRightTabBtn").onclick=()=>{triggerDuoHaptic();cycleDuoRightTab()};
if($("#duoSwapPaneBtn"))$("#duoSwapPaneBtn").onclick=()=>{triggerDuoHaptic();swapDuoPanes()};
setupDuoEventBus();
setupDuoPostureDetector();
setupRecPicker();
setupExportCenter();
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{buildDiagnosticModel,diagnosticSource,diagnosticMatch,DIAG,diagnosticModel,diagnosticAnalysis,renderDiagnostic,openDiagnostic,backDiagnostic,selectDiagnostic,syncDiagnostic,switchRun,clearRuns,importSearchMatch,renderImportSourceSummary,updateImportWorkflow,showImportValidationError,clearImportValidationError});
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")window.SPI_TEST_HOOK.specDownloadInfo=specDownloadInfo;
if(window.SPI_TEST_HOOK&&typeof window.SPI_TEST_HOOK==="object")Object.assign(window.SPI_TEST_HOOK,{setCompFromShortcut,attachLayoutToRun,refreshLayoutRow,pmapLayout,layoutIdsFor,evSvg,overallVerdict,focusDomainOf,buildFocusedProblems,focusedProblemsMd,renderIssues,flashIssue,sharePack,issueScope,scopedFindings,issueBoardList,compSearch,compCandidates,setComp,syncScopeUI,scopeLabel,scopeParts,buildPrintHeadHtml,getPlace:()=>PLACE,setPlace:s=>{__set_PLACE({recId:s.recId||null,part:s.part||"",rev:s.rev||"",name:s.name,tab:s.tab,side:s.side,unit:s.unit,res:parsePlacement(s.tab,s.unit,s.side)});placeShow()},S,RecDB,renderAudit,loadSample,clearRuns,purgeLegacyData,renderIssues,renderPmap,renderOverview,renderLISAUI,renderRelChartUI,renderGeomPadStatus,issueList,addRun,LocalRec,sha256js,auditFp,reportMd,issuesMd,issuesCsv,curRun,aiPayload,apiPayload,aiFallbackModels,saveAiGoodModel,recompute,switchRun,setTab,setSub,updateSettingsUi,scrollSettingsAnchor,updateLayout,PHONE_MQ,TABLET_MQ,updateRailSummary,syncMobileTabs,T,init3D,render3D,build3D,renderBoard2D,dispose3D,diag3D,check3DRender,safeBoard2D,pick,drawHeat,HIGH_DENSITY_3D_THRESHOLD,computeLocalOosDensity,densityColor,calcShapeFactor,getSolderGrainTexture,getRealPasteMat,createSolderPasteGeometry,selectPadForProfile,highlightSelectedPad3D,focusPad3D,placeSizeErr,placeUnitWarn,parsePlacement,headerPlaceUnit,pos3D,spreadOffset,pos3DNote,realXY,ext3D,fit3D,size3DNote,wrapCanvasText,toast,tabFade,limitTables,baseOpts,startImport,capture3DImage,renderReport,generateReportPdfBlob,pdfFileName,beforePrint,afterPrint,drawPareto,renderOffscreenChart,ensureJsPdf,ensurePdfFonts,updatePrint3D,buildMailSummary,buildMailtoUrl,validateEmailList,isAppleDevice,initMailPage,updateMailPdf,getMailChapters,getReportChapters,renderMailChapterSummary,csvTable,parseAOI,aoiCorr,normPadKey,unpivotWide,buildRows,zonesChanged,setStep,applyStencil,renderZones,syncControls,fastMcd2D,passFailMatrix,buildStatsData,statsDataCsv,hotellingT2,shapiroWilk,computeXbarR,AIAG_CONSTANTS,SPI_PROCESS_KB_RULES,SPI_KB_RULES_VERSION,validateKbRulesPayload,EVIDENCE_KINDS,spatialChartUnavailableText,hasValidSpatialXY,issueFactsEvidenceKind,crossEvidenceKind,scatterDisplayDisclosure,computePadCoverage,parseGeometryPadListCsv,paretoGroupKey,aggregateParetoByVendor,computeSidedPpmBlock,formatSidedPpmBlock,relChartDuplicateReason,PENDING_VERIFY_LABEL,fmtNowUtc8,formatUtc8Date,issuesXlsx,createZipStored,setupRecPicker,renderRecPicker,openRecord,openRecPickerModal,switchPickerTab,openPlaceUploadDialog,openLayoutUploadDialog,recordView,useSpec,savePartSpec,defaultSpecFor,loadSpecRec,specDraft,specEdit,renderSpecTbl,renderSpecVers,newRunCfg,sampleCfg,gateOn,runPart,toggleDuoMode,setDuoTab,swapDuoPanes,changeDuoBoard,cycleDuoRightTab,setupDuoPostureDetector,setDuoPosture,suspendDuoSim3D,setupDuoEventBus,setupExportCenter,openExportCenterModal,closeExportCenterModal,triggerExportByType,downloadDeliverablesQueue,applyPlacePreviewToRun,clearPlacePreviewFromRun,syncPlaceToCurrentRun,pos3DNote,usePlaceRec,loadStateModel,updateLoadStates,resolveComponentSpec,calcPadOffsetAndGeom,buildComponent3DObject,buildComponentMeshes3D});
if($("#geomPadFile"))$("#geomPadFile").addEventListener("change",e=>{const f=e.target.files&&e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{const p=parseGeometryPadListCsv(rd.result);if(!p.ok){toast("幾何焊墊清單："+p.error);e.target.value="";return}S.geometryPads=p.pads;persist();updatePadCoverageState();recompute();renderGeomPadStatus();toast(`已匯入 ${p.pads.length} 個幾何焊墊`);e.target.value=""};rd.readAsText(f)});
if($("#geomPadClear"))$("#geomPadClear").onclick=()=>{S.geometryPads=null;S.padCoverage=null;S.pendingVerify=false;persist();updatePadCoverageState();recompute();renderGeomPadStatus()};
if(initHash)setTab(initHash,true);
export { applyImportHandler };
