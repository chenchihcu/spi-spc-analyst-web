/* render/compare-lab.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { FACT, METRICS, RESP, S, aoiCorr, compareRuns, detectIssues, dfmTable, doeAnalyze, f, fmtNowUtc8, fmtPpm, fmtSpecSpan, grrAnalyze, hasTwoSpec, specSrcText, specTgtFallback, toCSV } from "../core/core.mjs";
import { extPal, renderClosedLoopUI } from "./advanced.mjs";
import { LVL } from "./issues.mjs";
import { kpi } from "./overview.mjs";
import { curRun, esc, runState } from "../ui/data-import.mjs";
import { $, css } from "../ui/dom.mjs";
import { save } from "../ui/report-export.mjs";
import { APP, baseOpts, chartCaptionFontPx, fillSelect, legacyHpctNote, mk, probeLegacyHpct } from "../ui/shell.mjs";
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

function exportCompareMd(){if(!CMP)return;const{ra,rb,R,FA,FB}=CMP;save("run-compare.md",`# 試產回合比較\n\n- 版本：${APP.ver} · 系統更新 ${APP.built} · 產生時間：${fmtNowUtc8()}\n- A（基準）：${ra.name}\n- B（比較）：${rb.name}\n\n| 元件群組 | 面積比 | 轉移效率 % | 錫量 CV % | Ppk（${METRICS[S.cmpM].short}） | 不良 PPM（全部判定項目） | 判定 |\n|---|---|---|---|---|---|---|\n`
  +R.map(x=>{const gLabel=x.g==="整體"&&(x.b.ppkGroup||x.a.ppkGroup)?`整體（最差群組 ${x.b.ppkGroup||x.a.ppkGroup}）`:x.g;
    const detail=(x.better&&x.better.length?"改善："+x.better.join("、"):"")+(x.better&&x.better.length&&x.worse&&x.worse.length?"；":"")+(x.worse&&x.worse.length?"惡化："+x.worse.join("、"):"");
    const verdictCell=detail?`${x.verdict}（${detail}）`:x.verdict;
    return`| ${gLabel} | ${isFinite(x.a.ar)||isFinite(x.b.ar)?f(x.a.ar,2)+" → "+f(x.b.ar,2):"—"} | ${f(x.a.te,1)} → ${f(x.b.te,1)}${x.tTE?`（p ${f(x.tTE.p,3)}）`:""} | ${f(x.a.cv,1)} → ${f(x.b.cv,1)} | ${f(x.a.ppk)} → ${f(x.b.ppk)} | ${fmtPpm(x.a.rate*1e6)} → ${fmtPpm(x.b.rate*1e6)}（p ${f(x.pD,3)}） | ${verdictCell} |`}).join("\n")
  +`\n\n## 問題偵測\n\n- A：${FA.length} 項（嚴重 ${FA.filter(x=>x.lv==="ng").length}）\n- B：${FB.length} 項（嚴重 ${FB.filter(x=>x.lv==="ng").length}）\n\n### B 仍存在的問題\n\n${FB.map(x=>`- ［${LVL[x.lv]}］${x.title}`).join("\n")||"- 無"}\n`)}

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
export { CMP, DFM, buildDoeInteractionChartCfg, dfmRows, exportCompareMd, exportDfmCsv, exportDfmMd, renderAOI, renderCompare, renderDOE, renderDfm, renderGRR, renderLab, runIssues };
