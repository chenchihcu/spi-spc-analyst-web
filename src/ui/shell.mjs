/* ui/shell.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { METRICS, S, anHas, anKey, anPutKey, anUnpack, analyze, aperture, areaRatio, aspectRatio, buildPartSpecsG, computePadCoverage, csvTable, detectIssues, f, fmtSpecSpan, geomAssumed, hasAnySpec, hpctToH, isNumLim, maxThkForAR, mean, minMax, normalizeScope, padReps, padThk, rescaleHpct, safeId, scopeSpecGroup, specOfGroup, specReady, updatePadCoverageState, wideCols, wideRole, zoneOf } from "../core/core.mjs";
import { renderCompare } from "../render/compare-lab.mjs";
import { ISS_OPEN, renderIssues, renderTab } from "../render/issues.mjs";
import { openRecord } from "../render/problem-map.mjs";
import { applyScope, setTab, syncScopeUI } from "./comp-scope.mjs";
import { IMP, curRun, decodeBytes, esc, renderRuns, renderSpecTbl, saveRunsSoon, switchRun, toast, xlsxTable } from "./data-import.mjs";
import { $, $$, OFFLINE, css } from "./dom.mjs";
import { RecDB, recFind } from "./records-db.mjs";
/* 版本單一來源：主頁標題的版本與更新時間，報告與匯出一律讀這裡 */
/* 離線版（tools/build-offline.mjs 產生）：不連雲端、不存檔，匯入只在記憶體分析；網站版沒有此旗標，維持雲端受控匯入 */

const APP={get ver(){return ($("#appVer")||{}).textContent||""},get built(){return ($("#appBuilt")||{}).textContent||""}};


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

function setStep(on){S.step.on=on;if(on&&S.metric==="height")S.metric="hpct";zonesChanged()}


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
function __set_zDrag(v){zDrag=v;return v}
function __set_F_SIG(v){F_SIG=v;return v}
function __set_detGen(v){detGen=v;return v}
export { APP, CORE_FP, DET_SKIP, DetCache, EXT_STATS_CACHE, F_SIG, F_TABS, GEN, HPCT_SRC, LIMIT_NARROW, PERF_LOG, PERF_ON, REL_CHART_UI, RENDER_HOLD, WORKER_MIN, WORKER_SRC, ZCOL, __set_F_SIG, __set_detGen, __set_zDrag, applyF, applyStencil, baseOpts, boardBounds, busy, chartCaptionFontPx, charts, detCacheKey, detGen, detSeq, detState, detW, detWorker, detectSig, detectSync, drawZoneMap, dupRunName, fillSelect, genN, genOf, getExtStats, holdRender, hpctBusy, hpctHead, hpctKey, legacyHpct, legacyHpctNote, limitLabels, mapXf, mk, nextPrecompute, normalizeRelChart, onPrecompute, perfNote, perfSpan, perfT, persist, preKey, preQ, preSet, probeLegacyHpct, recompute, reimportRun, renderAperture, renderGeomPadStatus, renderZones, runBusy, runLab, schedulePrecompute, setStep, startWorkerDetect, stencilRescale, syncControls, vlines, withLimits, zDrag, zoneCounts, zoneRect, zonesChanged };
