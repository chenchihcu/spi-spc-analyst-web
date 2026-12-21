/* ui/ai.mjs：由 src/ui/app.mjs 的單一閉包依區段拆出（P1-2 階段 3）。 */
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { DEFECTS, FACT, METRICS, S, advAnalyze, calcAcfPacf, calcApertureOrientation, calcCaCpQuadrant, calcGChart, calcOffsetEllipse, calcVarianceComponents, classify, doeAnalyze, f, fmtNowUtc8, fmtPpm, fmtSpecSpan, isAllGrp, scopeLabel, specSrcText, stabilityText } from "../core/core.mjs";
import { caCpScopeSpec } from "../render/capability.mjs";
import { LVL, currentAnalysisResult, scopedFindings } from "../render/issues.mjs";
import { chartName } from "../render/overview.mjs";
import { curRun, esc, toast } from "./data-import.mjs";
import { $, $$ } from "./dom.mjs";
import { save } from "./report-export.mjs";
import { getExtStats } from "./shell.mjs";
/* ---------- AI ---------- */
let aiAbort=null;
function mdLite(t){const esc=s=>s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));let html="",inList=false;
  for(let l of t.split("\n")){l=esc(l).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");if(/^#{1,4}\s/.test(l)){if(inList){html+="</ul>";inList=false}html+="<h4>"+l.replace(/^#+\s/,"")+"</h4>"}else if(/^\s*([-*]|\d+\.)\s/.test(l)){if(!inList){html+="<ul>";inList=true}html+="<li>"+l.replace(/^\s*([-*]|\d+\.)\s/,"")+"</li>"}else if(l.trim()){if(inList){html+="</ul>";inList=false}html+="<p>"+l+"</p>"}}
  return html+(inList?"</ul>":"")}
/* 報告與 AI 共用：能力細節、X̄ 管制狀態、失效模式交叉比對、多重比較揭露（巢狀層數與字串長度配合 /api/analyze 的限制） */
function capInfo(A){const c=A.cap;if(!c)return null;const ci=x=>`${f(x.ci[0])}–${f(x.ci[1])}`;
  const mShort=METRICS[A.m].short||METRICS[A.m].label;
  const defPpm=currentAnalysisResult().defectPpm??0;
  return{Cp:+f(c.cp),Cpk:+f(c.cpk),Cpk95信賴區間:ci(c),信賴區間有效板數:c.nb,Pp:+f(c.pp),Ppk:+f(c.ppk),...( !isFinite(c.cpk)&&c.reason?{Cpk無法估計原因:c.reason}:{}),預估PPM:+fmtPpm(c.ppmExp).replace(/,/g,""),...(c.mixed?{全部群組預估PPM:+fmtPpm(c.ppmExpAll).replace(/,/g,""),全部群組超規PPM:+fmtPpm(c.ppmObsAll).replace(/,/g,"")}:{}),不良PPM_全部判定項目:defPpm,[`超規PPM_${mShort}`]:+fmtPpm(c.ppmObs).replace(/,/g,""),
    製程穩定:A.stable,製程穩定狀態:stabilityText(A),能力計算方式:(c.mixed?`逐元件群組（組內 σ），以${isFinite(c.cpk)?"最差群組":"Ppk 最差可估群組"} ${c.worst} 代表`:"組內 σ"),規格窗:fmtSpecSpan({lsl:c.lsl!=null?c.lsl:A.sp.lsl,usl:c.usl!=null?c.usl:A.sp.usl},1),
    逐群組:c.mixed?c.groups.slice(0,15).map(g=>({群組:g.g,n:g.n,規格:fmtSpecSpan(g,0),Cpk:+f(g.cpk),Cpk95信賴區間:ci(g),Ppk:+f(g.ppk)})):undefined}}
function ctrlInfo(A){const N=A.nelX||A.nel;return{依據:"X̄ 圖（每板平均，三向法 MR̄/1.128，8 條 Nelson 規則）",σ̂板平均:+f(A.xs.sigmaBM,3),σ̂板間:+f(A.xs.sigmaB,3),製程穩定:A.stable,製程穩定狀態:stabilityText(A),...(A.stable===null?{穩定性原因:A.xs.reason}:{}),觸發規則:N.rules.filter(r=>r.idx.length).map(r=>({規則:r.name,板:r.idx.map(i=>A.xs.pts[i].lab).join(" ")})),Pprime_sigmaZ:+f(A.pc.sigZ,2)}}
function fmInfo(){const Me=S.F&&S.F.meta;if(!Me||!Me.modes)return[];return Me.modes.map(m=>({模式:m.name,判讀:m.verdict,支持面向:m.dims.join("、"),必要面向:m.key||"",支持證據:m.sup.map(e=>e.d+"："+e.txt),矛盾證據:m.con.map(e=>e.d+"："+e.txt),資料不足:m.need||""}))}
function mcInfo(){const Me=S.F&&S.F.meta;return Me&&Me.tests?{單板異常檢定次數:Me.tests,每次誤報率:+Me.alpha.toExponential(2),預期誤報數:+f(Me.expFA,2),門檻:"依板數校準（i.i.d. 穩定製程模擬）",涵蓋範圍:"僅單板異常；其他偵測各有誤報率"}:null}
/* 與伺服器端 lib/analyze-core.mjs 的 SYSTEM_PROMPT 相同的證據規則（測試會核對兩邊一致） */
const AI_EVIDENCE_RULE="錫膏印刷的失效通常是多因素的：「失效模式交叉比對」是系統依形狀、時間、空間、設計、對位、量測六個獨立面向整理的支持與矛盾證據。判斷根因時，至少兩個獨立面向一致且沒有矛盾證據才可列為「可能原因」；只有單一現象者只能列為「待確認」並說明還缺哪個面向的證據。「管制狀態」顯示製程未穩定時，能力指標只能作參考。「多重比較」為大量檢定下的預期誤報數，單一發現請據此評估是否為假訊號。SPI 量測的是印刷後、貼片前的錫膏；吸嘴、供料器、貼片與回焊不在此資料可解釋範圍，不得列為原因。「開孔」指鋼板開孔，不是 PCB。「焊墊位置」指同一焊墊編號跨板統計，不是 X/Y 偏移；每項問題的量測項目以「量測項目」欄為準。同一份資料衍生的發現（例如重複犯焊墊與同群組焊墊位置 Cpk）不算兩個獨立面向；沒有新證據時不得調高系統標示的信心。空陣列或「無異常」代表已檢查且未觸發，不是缺資料；缺資料會以「無…資料」或「估算」明示。";
function aiPayload(runName=curRun()?curRun().name:""){const A=S.A;return{試產回合:runName,量測項目:METRICS[A.m].label,單位:METRICS[A.m].unit,元件群組:isAllGrp(S.group)?"全部":S.group,分析範圍:scopeLabel(S),管制圖:chartName(),規格:A.sp,鋼板厚度µm:S.stencil,階梯鋼板:S.step.on?S.step.zones.map(z=>({區域:z.name,厚度µm:z.t,範圍:z.mode==="group"?"元件群組 "+z.group:`X ${z.x0}~${z.x1} mm, Y ${z.y0}~${z.y1} mm`})):"未啟用",高度規格佔厚度:`${S.htol.lo??"—"}%–${S.htol.hi??"—"}%`,樣本數:A.N,板數:A.boards.length,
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
/* 使用量摘要一行（現行版快速列與新版面設定抽屜共用）：usage 為伺服器回傳的用量，lim 為該服務商的上限設定 */
function aiUsageSummary(usage,lim,act){
  const meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai;
  const dLim=Math.max(1,(lim&&lim.dailyReqLimit)||20);
  const uLim=Math.max(0.5,(lim&&lim.monthlyUsdLimit)||5.0);
  const dUsed=(usage&&usage.dailyRequests)||0;
  const tUsed=(usage&&usage.monthlyTotalTokens)||0;
  const uUsed=(usage&&usage.monthlyUsd)||0;
  const dPct=Math.min(100,Math.round((dUsed/dLim)*100));
  return meta.free?`今日 ${dUsed} / ${dLim} 次 (${dPct}%) · 本月 ${tUsed.toLocaleString()} tokens · 免費`:`今日 ${dUsed} / ${dLim} 次 (${dPct}%) · 本月 $${uUsed.toFixed(2)} / $${uLim.toFixed(2)} USD`;
}
/* 把各服務商的使用量上限存到伺服器（現行版與新版面共用）；回傳伺服器回應，無法連線時回 null */
async function saveAiLimitsToServer(cfg){
  if(typeof fetch!=="function")return null;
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
    if(j.usage)AI_LAST_USAGE=j.usage;
    return j;
  }catch(e){return null}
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
  if($("#aiQuickUsage"))$("#aiQuickUsage").textContent=aiUsageSummary(usage,{dailyReqLimit:dLim,monthlyUsdLimit:uLim},act);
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
    aiServerInfo().then(j=>{
      if(!j.ok&&j.error){$("#aiState").textContent=j.error;$("#btnAI").disabled=true;return}
      $("#btnAI").disabled=false;
      syncAiCfgInputs();
      maybeAutoRefreshAiModels();
      if(j.logPayload){$("#aiGatewayLogNotice").innerHTML="<b>注意：</b>伺服器已啟用 AI 記錄保存。"}
      else{$("#aiGatewayLogNotice").innerHTML="預設不保存提示詞與回應內容（已帶 <code>cf-aig-collect-log-payload: false</code>，僅統計呼叫次數與 token 用量）。"}
    }).catch(()=>{});
  }
}
/* 讀伺服器的 AI 服務狀態（各服務商是否有伺服器金鑰、用量與上限），更新 AI_SERVER_META；回傳伺服器的回應 */
async function aiServerInfo(){
  const cfg=loadAiCfg();
  const j=await (await fetch("/api/analyze?provider="+encodeURIComponent(cfg.activeProvider))).json();
  if(!j.ok&&j.error)return j;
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
  return j;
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
/* anon：是否去識別化（預設讀頁面的勾選）；runName：試產回合名稱 */
function apiPayload(anon=Boolean($("#aiAnon")&&$("#aiAnon").checked),runName){
  const p=aiPayload(runName);delete p["前15不良焊墊"];
  if(anon)return fitAiPayload(anonymizePayload(p));
  AI_ANON_MAP=null;
  return fitAiPayload(p);
}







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
/* 模型檢查（現行版「設定 → AI」與新版面設定抽屜共用同一份）：查詢清單 → liveModels 服務商存即時清單、必要時改選並實測可用模型；
   其他服務商核對預設模型。onStep(note, phase)：改選並存檔後通知一次（phase "verify" 表示開始實測）。回傳最後的說明文字，不拋錯。 */
async function checkAiModels(onStep=()=>{}){
  const cfg=snapshotAiInputsToCfg(loadAiCfg());saveAiCfg(cfg);
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai,pCfg=cfg.providers[act];
  const sig=aiModelSig(act,pCfg);
  const headers={"X-AI-Provider":act};
  if(pCfg.apiKey){headers[meta.headerName]=pCfg.apiKey;headers["X-AI-Key"]=pCfg.apiKey}
  if(pCfg.endpoint)headers["X-AI-Endpoint"]=pCfg.endpoint;
  const live=Boolean(meta.liveModels),verb="模型檢查";
  try{
    const r=await fetch("/api/analyze?models=1&provider="+encodeURIComponent(act),{headers});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok){
      return `${meta.label} ${verb}失敗：${j.error||"伺服器回應 "+r.status}`+(live&&loadAiLiveModels(act)?"；沿用上次的清單":"");
    }
    if(!Array.isArray(j.models)){
      return "自訂端點無法查詢模型清單，請自行確認模型名稱";
    }
    if(live&&!j.models.length)return `${meta.label} 回傳的模型清單是空的，沿用原清單`;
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
      onStep(note+"；驗證可用模型中…","verify");
      return note+"；"+await probeAiModels(act,headers,sig);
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
    return note;
  }catch(e){
    return `${meta.label} ${verb}失敗：${e&&e.message||e}`;
  }
}
async function refreshAiModels(opt){
  const silent=Boolean(opt&&opt.silent);
  const btn=$("#btnAiCheckModels"),msg=$("#aiCfgMsg");
  if(!btn||btn.disabled)return;
  const say=note=>{if(msg)msg.textContent=note;if(!silent)toast(note)};
  btn.disabled=true;btn.textContent="檢查中…";
  try{
    const note=await checkAiModels((n)=>{syncAiCfgInputs();say(n);btn.textContent="驗證中…"});
    syncAiCfgInputs();
    say(note);
  }finally{btn.disabled=false;btn.textContent=aiCheckBtnText()}
}


/* AI 診斷報告 Markdown；runName 為試產回合名稱（沒有時用資料來源） */
function aiMdFile(runName=curRun()?curRun().name:S.source){
  if(!S.ai)return null;
  const cfg=loadAiCfg(),act=cfg.activeProvider,effM=effectiveModelOf(cfg.providers[act],act);
  return{filename:"spi-ai-analysis.md",data:`# SPI·SPC AI 品質工程診斷報告（${effM}）\n\n- 產生時間：${fmtNowUtc8()}\n- 試產回合：${runName}\n\n${S.ai}\n`};
}
function exportAiMd(){
  const x=aiMdFile();if(!x)return;
  save(x.filename,x.data);
}
/* 在 claude.ai 頁面內直接請 Claude 分析時用的提示詞（含統計摘要） */
function aiSamplePrompt(runName){return `你是資深 SQE／SMT 製程工程師，熟悉錫膏印刷（SPI）、SPC 與 8D。以下是 SPI 統計分析結果（JSON，全部為計算出的事實）。請用繁體中文、條列式回覆，總長約 600–900 字，並嚴格區分「事實」（直接來自數據）與「推論」（需驗證，標註信心 高/中/低）。
${AI_EVIDENCE_RULE}

輸出段落（使用 ### 標題）：
### 結論摘要（最該先處理的 3 個問題）
### 審查系統偵測清單（逐項判斷：同意 / 存疑 / 可能是假訊號，並說明理由；相互佐證的項目是否其實是同一根因）
### 系統可能漏抓的問題（從資料中找出清單沒列、但值得追查的訊號）
### 推論：可能原因（依錫膏印刷 4M1E：鋼板開孔/張力/堵孔、刮刀壓力速度角度、PCB 支撐與對位、錫膏黏度與回溫/放置時間、擦拭頻率、環境溫濕度；每項標信心）
### 驗證實驗（每個主要問題給一個最快能確認或排除根因的現場驗證方法，例如換鋼板對照、單板重印、調整擦拭頻率）
### 試產 / DFM 建議（開孔、鋼板厚度、參數的具體修改方向）

資料：
${JSON.stringify(aiPayload(runName))}`}
/* AI 診斷（與畫面無關的部分）：依設定送出統計摘要、串流接收、處理失敗與備援說明。
   o：{ anon, runName, signal, onStatus(文字), onText(已還原代號的全文), onUsage(usage, pCfg, prov) }；回傳 { text }（S.ai 同步更新） */
async function aiAnalyzeStream(o){
  const say=o.onStatus||(()=>{}),show=o.onText||(()=>{}),useU=o.onUsage||(()=>{});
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
  const body=JSON.stringify({payload:apiPayload(o.anon,o.runName)});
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
  show("");
  const stBase=`（使用 ${meta.label} · ${effModel} · 推理強度 ${effShown}${fallbackNotice} · 送出統計摘要 ${f(new Blob([body]).size/1024,1)} KB，不含原始 SPI 資料${AI_PAYLOAD_NOTE}）`;
  const t0=Date.now();let text="";
  say("分析中…"+stBase);
  /* 等待上游時顯示經過秒數；收到正文後停止 */
  const tick=setInterval(()=>{if(!text)say(`分析中… ${Math.round((Date.now()-t0)/1000)} 秒`+stBase)},1000);
  try{const res=await fetch("/api/analyze",{method:"POST",headers,body,signal:o.signal});
    if(!res.ok){let msg=res.status===404?"此網站沒有啟用 AI 分析服務":`伺服器回應 ${res.status}`;try{const j=await res.json();if(j.error)msg=j.error;if(j.usage){AI_LAST_USAGE=j.usage;if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=j.usage;useU(j.usage,pCfg,usedProv)}}catch(e){}say("AI 分析無法使用："+msg);return{text:S.ai||""}}
    const rd=res.body.getReader(),dec=new TextDecoder();
    for(;;){const{done,value}=await rd.read();if(done)break;text+=dec.decode(value,{stream:true});show(deAnonymizeText(text))}
    const failMarker="［AI 分析失敗：";
    const failIdx=text.indexOf(failMarker);
    if(failIdx>=0){
      const failLine=text.slice(failIdx+1).split(/\r?\n/)[0].replace(/］\s*$/,"");
      say(failLine);
      const beforeFail=deAnonymizeText(text.slice(0,failIdx).trim());
      show(beforeFail);
      S.ai=beforeFail||"";
      return{text:S.ai};
    }
    S.ai=deAnonymizeText(text);
    const modelFallback=text.match(/已自動改用模型 (\S+?)）/);
    const usedModelHdr=modelFallback?modelFallback[1]:(res.headers.get("X-AI-Model")||effModel);
    if(meta.liveModels&&S.ai)saveAiGoodModel(usedProv,usedModelHdr);
    S.aiModel=usedModelHdr;
    const effFallback=text.match(/已自動改用推理強度 (\w+) 重試）/);
    const usedEffortHdr=effFallback?effFallback[1]:(res.headers.get("X-AI-Reasoning-Effort")||effEffort);
    const usedEffortText=usedEffortHdr==="none"?"模型預設":usedEffortHdr;
    say(`完成 · ${meta.label} · 模型 ${usedModelHdr}（推理強度 ${usedEffortText}）${fallbackNotice} · 可至「分析報告」或「匯出」匯出含 AI 段落的報告`);
    try{const uHdr=res.headers.get("X-AI-Usage");if(uHdr){const uObj=JSON.parse(uHdr);uObj.dailyRequests=(uObj.dailyRequests||0)+1;AI_LAST_USAGE=uObj;if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=uObj;useU(uObj,pCfg,usedProv)}}catch(e){}
    return{text:S.ai}}
  catch(e){say(e&&e.name==="AbortError"?"已停止":"AI 分析失敗："+(e&&e.message||e));if(text){S.ai=deAnonymizeText(text);show(S.ai)}return{text:S.ai||""}}
  finally{clearInterval(tick)}}
async function analyzeViaApi(out,st){
  aiAbort=new AbortController();$("#btnAI").disabled=true;$("#btnAIStop").hidden=false;
  const tools=()=>{if($("#aiResultTools"))$("#aiResultTools").hidden=!S.ai};
  try{await aiAnalyzeStream({signal:aiAbort.signal,onStatus:t=>{st.textContent=t},onText:t=>{out.innerHTML=t?mdLite(t):""},onUsage:renderAiUsageUI});tools()}
  finally{$("#btnAI").disabled=false;$("#btnAIStop").hidden=true;aiAbort=null}}
function __set_aiAbort(v){aiAbort=v;return v}
function __set_AI_LAST_USAGE(v){AI_LAST_USAGE=v;return v}
export { aiAnalyzeStream, checkAiModels, aiUsageSummary, saveAiLimitsToServer, aiMdFile, aiSamplePrompt, aiServerInfo, AI_ANON_MAP, AI_CFG_KEY, AI_CFG_MIGRATION_NOTICE, AI_CHECK_MODELS_BTN, AI_EFFORT_LABELS, AI_EFFORT_OPTION_TEXT, AI_EVIDENCE_RULE, AI_FIT_LIMITS, AI_LAST_USAGE, AI_LIVE_AUTO_TRIED, AI_LIVE_MODELS_KEY, AI_LIVE_MODELS_MAX_AGE_MS, AI_NON_CHAT_RE, AI_PAYLOAD_FIT, AI_PAYLOAD_NOTE, AI_SERVER_HAS_KEY, AI_SERVER_META, AI_SMALL_MODEL_RE, __set_AI_LAST_USAGE, __set_aiAbort, advSummary, aiAbort, aiCheckBtnText, aiClip, aiEffectivePricingRates, aiEffortApplies, aiEvenTake, aiFallbackModels, aiModelOptions, aiModelSig, aiPayload, aiPricingLabel, aiProbeCandidates, aiShapeForFit, analyzeViaApi, anonymizePayload, apiPayload, capInfo, ctrlInfo, deAnonymizeText, effectiveModelOf, exportAiMd, extDiagnosticsSummary, fitAiPayload, fmInfo, fmtAiListTime, initAiPage, loadAiCfg, loadAiGoodModels, loadAiLiveModels, loadAiVerified, maybeAutoRefreshAiModels, mcInfo, mdLite, normAiProvCfg, probeAiModels, refreshAiModels, renderAiKeyCards, renderAiUsageUI, saveAiCfg, saveAiGoodModel, saveAiLiveModels, saveAiVerified, snapshotAiInputsToCfg, syncAiCfgInputs, updateAiKeyBadge, updateAiPreview, updateAiStatusLabels };
