/* ui/report-export.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import { DEFECTS, LVL_MAP, METRICS, S, f, fmMd, fmtNowUtc8, fmtPpm, fmtSpecSpan, focusedProblemsMd, inScopeS, overallVerdict, scopeLabel, scopedDfmTable, specReady, specSrcText, stabilityText, toCSV, withScopeCsv, xbarSigTxt } from "../core/core.mjs";
import { nextFrame, scopedFindings } from "../render/issues.mjs";
import { chartName } from "../render/overview.mjs";
import { capSummaryMetric, capSummaryValue, repCapRows } from "../render/problem-map.mjs";
import { initAiPage } from "./ai.mjs";
import { updateSettingsUi } from "./boot-share.mjs";
import { PLACE, closeModal, curRun, openModal, renderRuns, saveRunsSoon, toast } from "./data-import.mjs";
import { $ } from "./dom.mjs";
import { RecDB, runSrc, srcLine, updateLoadStates } from "./records-db.mjs";
import { APP, zoneCounts } from "./shell.mjs";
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








function openAppSettings(section){
  const m=$("#appSettingsModal");if(!m)return;
  /* .db-modal 只有加上 .open 才會顯示；統一走 openModal（Esc 關閉、焦點回到開啟按鈕） */
  updateSettingsUi();initAiPage();
  if(m.hidden)openModal("appSettingsModal","#appSettingsClose");
  const id=section==="ai"?"aiSettingsCard":"settingsAnchorUi";
  const el=$("#"+id);if(el)nextFrame(()=>el.scrollIntoView({block:"start"}));
}
function closeAppSettings(){if($("#appSettingsModal"))closeModal("appSettingsModal")}
export { LIFECYCLE_TEXT, NO_DATA_MSG, browserDownload, closeAppSettings, exportBoardStatsCsv, exportDefectPadsCsv, exportReportMd, needData, needSpec, openAppSettings, reportMd, save, setupSubtabs };
