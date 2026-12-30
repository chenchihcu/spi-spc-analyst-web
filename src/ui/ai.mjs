/* ui/ai.mjs */
import AI_PROVIDERS_META from "virtual:ai-providers-meta";
import { DEFECTS, FACT, METRICS, RESP, S, advAnalyze, boardSeriesOf, calcAcfPacf, calcApertureOrientation, calcCaCpQuadrant, calcGChart, calcOffsetEllipse, calcVarianceComponents, classify, doeAnalyze, f, fmtNowUtc8, fmtPpm, fmtSpecSpan, isAllGrp, orientationWithinGroups, scopeLabel, specOfGroup, specSrcText, stabilityText } from "../core/core.mjs";
import { authFetch } from "../infra/record-api.mjs";
import { caCpScopeSpec } from "../render/capability.mjs";
import { LVL, currentAnalysisResult, scopedFindings } from "../render/issues.mjs";
import { chartName } from "../render/overview.mjs";
import { getExtStats } from "../next/shell.mjs";
function mdLite(t){const esc=s=>s.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));let html="",inList=false;
  for(let l of t.split("\n")){l=esc(l).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>");if(/^#{1,4}\s/.test(l)){if(inList){html+="</ul>";inList=false}html+="<h4>"+l.replace(/^#+\s/,"")+"</h4>"}else if(/^\s*([-*]|\d+\.)\s/.test(l)){if(!inList){html+="<ul>";inList=true}html+="<li>"+l.replace(/^\s*([-*]|\d+\.)\s/,"")+"</li>"}else if(l.trim()){if(inList){html+="</ul>";inList=false}html+="<p>"+l+"</p>"}}
  return html+(inList?"</ul>":"")}
/* 報告與 AI 共用：能力細節、X̄ 管制狀態、失效模式交叉比對、多重比較揭露（巢狀層數與字串長度配合 /api/analyze 的限制） */
/* N12：截斷揭露寫進 payload 本體（AI 看得到），不只顯示在畫面狀態列；total>kept 才記一筆 */
function truncNote(notes,label,total,kept){if(notes&&total>kept)notes.push(`${label}共 ${total} 項，僅送前 ${kept} 項`)}
function capInfo(A,notes){const c=A.cap;if(!c)return null;const ci=x=>`${f(x.ci[0])}–${f(x.ci[1])}`;
  if(c.mixed)truncNote(notes,"能力逐群組",c.groups.length,15);
  const mShort=METRICS[A.m].short||METRICS[A.m].label;
  const defPpm=currentAnalysisResult().defectPpm??0;
  return{Cp:+f(c.cp),Cpk:+f(c.cpk),Cpk95信賴區間:ci(c),信賴區間有效板數:c.nb,Pp:+f(c.pp),Ppk:+f(c.ppk),...( !isFinite(c.cpk)&&c.reason?{Cpk無法估計原因:c.reason}:{}),預估PPM:+fmtPpm(c.ppmExp).replace(/,/g,""),...(c.mixed?{全部群組預估PPM:+fmtPpm(c.ppmExpAll).replace(/,/g,""),全部群組超規PPM:+fmtPpm(c.ppmObsAll).replace(/,/g,"")}:{}),不良PPM_全部判定項目:defPpm,[`超規PPM_${mShort}`]:+fmtPpm(c.ppmObs).replace(/,/g,""),
    製程穩定:A.stable,製程穩定狀態:stabilityText(A),能力計算方式:(c.mixed?`逐元件群組（組內 σ），${c.worst?`以${isFinite(c.cpk)?"最差群組":"Ppk 最差可估群組"} ${c.worst} 代表`:"沒有可估的群組"}`:"組內 σ"),規格窗:fmtSpecSpan({lsl:c.lsl!=null?c.lsl:A.sp.lsl,usl:c.usl!=null?c.usl:A.sp.usl},1),
    逐群組:c.mixed?c.groups.slice(0,15).map(g=>({群組:g.g,n:g.n,規格:fmtSpecSpan(g,0),Cpk:+f(g.cpk),Cpk95信賴區間:ci(g),Ppk:+f(g.ppk)})):undefined}}
function ctrlInfo(A){const N=A.nelX||A.nel;return{依據:"X̄ 圖（每板平均，三向法 MR̄/1.128，8 條 Nelson 規則）",σ̂板平均:+f(A.xs.sigmaBM,3),σ̂板間:+f(A.xs.sigmaB,3),製程穩定:A.stable,製程穩定狀態:stabilityText(A),...(A.stable===null?{穩定性原因:A.xs.reason}:{}),觸發規則:N.rules.filter(r=>r.idx.length).map(r=>({規則:r.name,板:r.idx.map(i=>A.xs.pts[i].lab).join(" ")})),Pprime_sigmaZ:+f(A.pc.sigZ,2)}}
function fmInfo(){const Me=S.F&&S.F.meta;if(!Me||!Me.modes)return[];return Me.modes.map(m=>({模式:m.name,判讀:m.verdict,支持面向:m.dims.join("、"),必要面向:m.key||"",支持證據:m.sup.map(e=>e.d+"："+e.txt),矛盾證據:m.con.map(e=>e.d+"："+e.txt),資料不足:m.need||""}))}
function mcInfo(){const Me=S.F&&S.F.meta;return Me&&Me.tests?{單板異常檢定次數:Me.tests,每次誤報率:+Me.alpha.toExponential(2),預期誤報數:+f(Me.expFA,2),門檻:"依板數校準（i.i.d. 穩定製程模擬）",涵蓋範圍:"僅單板異常；其他偵測各有誤報率"}:null}
/* 與伺服器端 lib/analyze-core.mjs 的 SYSTEM_PROMPT 相同的證據規則（測試會核對兩邊一致） */
const AI_EVIDENCE_RULE="錫膏印刷的失效通常是多因素的：「失效模式交叉比對」是系統依形狀、時間、空間、設計、對位、量測六個獨立面向整理的支持與矛盾證據。判斷根因時，至少兩個獨立面向一致且沒有矛盾證據才可列為「可能原因」；只有單一現象者只能列為「待確認」並說明還缺哪個面向的證據。「管制狀態」顯示製程未穩定時，能力指標只能作參考。「多重比較」為大量檢定下的預期誤報數，單一發現請據此評估是否為假訊號。SPI 量測的是印刷後、貼片前的錫膏；吸嘴、供料器、貼片與回焊不在此資料可解釋範圍，不得列為原因。「開孔」指鋼板開孔，不是 PCB。「焊墊位置」指同一焊墊編號跨板統計，不是 X/Y 偏移（標有子板的只統計該子板）；每項問題的量測項目以「量測項目」欄為準。同一份資料衍生的發現（例如重複犯焊墊與同群組焊墊位置 Cpk）不算兩個獨立面向；沒有新證據時不得調高系統標示的信心。空陣列或「無異常」代表已檢查且未觸發，不是缺資料；缺資料會以「無…資料」或「估算」明示。";
function aiPayload(runName=""){const A=S.A,notes=[],findings=scopedFindings();
  truncNote(notes,"系統偵測問題清單",findings.length,15);
  const factCut=findings.slice(0,15).filter(x=>!x.aiFacts&&Array.isArray(x.facts)&&x.facts.length>3).length;
  if(factCut)notes.push(`系統偵測問題清單中 ${factCut} 項的事實僅送前 3 條`);
  truncNote(notes,"前15不良焊墊",A.defRows.length,15);
  const adv=advSummary(A,notes),ext=extDiagnosticsSummary(A,notes);
  return{試產回合:runName,量測項目:METRICS[A.m].label,單位:METRICS[A.m].unit,元件群組:isAllGrp(S.group)?"全部":S.group,分析範圍:scopeLabel(S),管制圖:chartName(),規格:A.sp,鋼板厚度µm:S.stencil,階梯鋼板:S.step.on?S.step.zones.map(z=>({區域:z.name,厚度µm:z.t,範圍:z.mode==="group"?"元件群組 "+z.group:`X ${z.x0}~${z.x1} mm, Y ${z.y0}~${z.y1} mm`})):"未啟用",高度規格佔厚度:`${S.htol.lo??"—"}%–${S.htol.hi??"—"}%`,樣本數:A.N,板數:A.boards.length,
  平均:+f(A.gMean,3),σ組內:+f(A.sigmaW,3),σ整體:+f(A.overallSd,3),能力:capInfo(A,notes),規格來源:specSrcText(),管制狀態:ctrlInfo(A),失效模式交叉比對:fmInfo(),多重比較:mcInfo(),截斷揭露:notes,
  常態性:{AD:+f(A.ad.A,3),p:+f(A.ad.p,4),SW:A.sw&&A.sw.valid?{W:+f(A.sw.w,4),p:+f(A.sw.p,4)}:null,偏態:+f(A.sk.skew,2),峰度:+f(A.sk.kurt,2)},Nelson:A.nel.rules.filter(r=>r.idx.length&&!r.na).map(r=>({管制圖:chartName(),規則:r.name,點:r.idx.map(i=>A.series[i].lab)})),
  各板:A.byBoard.map(b=>({板:b.board,平均:+f(b.mean,2),σ:+f(b.sd,2),不良:b.defects})),元件群組統計:A.groups.map(g=>({群組:g.g,平均:+f(g.mean,2),σ:+f(g.sd,2)})),
  不良柏拉圖:Object.fromEntries(Object.entries(A.pareto).map(([k,v])=>[DEFECTS[k],v])),交叉驗證:A.xv.rows.map(x=>({面向:x.k,判定:x.st,依據:x.ev})),
  系統偵測問題清單:findings.slice(0,15).map(x=>({編號:x.id,嚴重度:LVL[x.lv],面向:x.cat,量測項目:x.metric||"",問題:x.title,事實:x.aiFacts||x.facts.slice(0,3),系統推論:x.cause,信心:x.conf,佐證:x.corrob})),
  前15不良焊墊:A.defRows.slice(0,15).map(r=>({板:r.board,焊墊:r.pad,體積:r.volume,高度:r.height,面積:r.area,偏移X:r.offx,偏移Y:r.offy,判定:r.codes.map(c=>DEFECTS[c])})),
  進階:adv,進階統計診斷:ext}}
function extDiagnosticsSummary(A,notes){
  if(!A||!A.rows||!A.rows.length)return null;
  const acf=getExtStats("acf",()=>calcAcfPacf(boardSeriesOf(S,A)));
  const gc=getExtStats("gchart",()=>calcGChart(A.rows,r=>classify(r,S.specs,S),A.boards));
  const{keyFn,unitLbl}=caCpScopeSpec();
  const cacp=getExtStats("cacp",()=>calcCaCpQuadrant(A.rows,A.m,A.sp,keyFn,r=>specOfGroup(S,r.group,A.m)),unitLbl);
  const vc=getExtStats("variance",()=>calcVarianceComponents(A.rows,A.m));
  const offE=getExtStats("offsetEllipse",()=>calcOffsetEllipse(A.rows,S.specs));
  const ori=getExtStats("orient",()=>calcApertureOrientation(orientationWithinGroups(A.rows,A.m).rows,A.m,S.sqDir==="X"?"X":"Y",{stencilUm:S.stencil||120}));
  const doeD=getExtStats("doeInter",()=>doeAnalyze({...S,rows:A.rows},S.doeResp||"vol"),S.doeResp||"vol");
  const zMap={healthy:"健康",offCenter:"偏心可調",highVar:"變異大",both:"雙失控"};
  if(acf&&!acf.insufficient)truncNote(notes,"板序自相關顯著落後期",acf.sigLags.length,5);
  if(cacp&&!cacp.insufficient)truncNote(notes,"能力四象限重點",cacp.pts.filter(p=>p.cpk!=null&&p.cpk<1.33).length,5);
  return{
    板序自相關:acf&&!acf.insufficient?{r1:+f(acf.acf[0],3),p:+f(acf.lbP,4),顯著落後期:acf.sigLags.slice(0,5),缺板:acf.missingN||0}:null,
    高良率間隔:gc&&!gc.insufficient?{良率:+f(gc.yieldPct,2),平均間隔:+f(gc.gMean,1),叢發次數:gc.burstCount,首尾刪失:[gc.censoredHead,gc.censoredTail],說明:"平均間隔只計完整間隔，不良率以全量校正"}:null,
    能力四象限重點:cacp&&!cacp.insufficient?cacp.pts.filter(p=>p.cpk!=null&&p.cpk<1.33).slice(0,5).map(p=>({名稱:p.key,Ca:+f(p.ca,1),Pp:+f(p.cp,2),Ppk:+f(p.cpk,2),歸類:zMap[p.zone]||""})):[],
    平方和佔比:vc&&!vc.insufficient?{說明:"平方和佔比（非變異成分估計，自由度未校正）",佔比最大:vc.dominant.label,各層:vc.layers.map(l=>`${l.label}:${f(l.pct,1)}%`)}:null,
    雙行程偏移背隙:offE&&!offE.insufficient&&offE.strokeSplit&&offE.strokeSplit.valid?{背隙um:+f(offE.strokeSplit.backlashUm,1),p:offE.strokeSplit.p!=null?+f(offE.strokeSplit.p,4):null}:null,
    開孔方向差異:ori&&!ori.insufficient&&!ori.singleAxisOnly?{刮刀軸:ori.sqDir,差值:+f(ori.diff,2),d:+f(ori.cohenD,2),p:+f(ori.p,4)}:null,
    DOE交互作用:doeD&&doeD.interaction&&!doeD.interaction.insufficient?doeD.interaction.pairs.map(p=>({配對:`${FACT[p.a].label}×${FACT[p.b].label}`,p:p.p!=null?+f(p.p,4):null,顯著:p.significant,反應變數:RESP[S.doeResp||"vol"].label})):null
  };
}
function advSummary(A,notes){const W=advAnalyze(S,A);truncNote(notes,"最差焊墊Ppk",W.padCpk.length,5);return{EWMA越界:A.ewma.filter(p=>p.v>p.ucl||p.v<p.lcl).map(p=>p.lab),CUSUM訊號:A.cusum.pts.filter(p=>p.cp>A.cusum.h||p.cm>A.cusum.h).map(p=>p.lab),
  面積比:W.arGroups.map(g=>({群組:g.g,開孔mm:g.allAssumed?"未提供":g.shape==="round"?"Ø"+f(g.apL,3):f(g.apL,3)+"×"+f(g.apW,3),開孔來源:g.src,鋼板µm:g.thk,AR:+f(g.ar,2),寬厚比:+f(g.asp,2),AR達066最大厚度µm:+f(g.tmax,0),轉移效率:+f(g.te,1),CV:+f(g.cv,1)})),最差焊墊Ppk:W.padCpk.slice(0,5).map(p=>({焊墊:p.pad,Ppk:+f(p.cpk)})),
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
    if(Array.isArray(copy["進階"].最差焊墊Ppk))copy["進階"].最差焊墊Ppk.forEach(x=>{x.焊墊=getP(x.焊墊)});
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
const AI_SERVER_META=Object.fromEntries(Object.keys(AI_PROVIDERS_META).map(p=>[p,{hasServerKey:false,usage:null,limits:null,availableModels:null}]));
/* 即時模型清單（liveModels 服務商）：只存模型 id 與更新時間，不存金鑰 */
const AI_LIVE_MODELS_KEY="spi-ai-models";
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
  }catch(e){/* 瀏覽器不給存或內容損毀：只是下次要重新取得模型清單，不影響分析 */}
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
const AI_SMALL_MODEL_RE=/(?:^|[/_.-])(?:nano|tiny|bolt|lite|mini)(?=$|[/_.-])|(?:^|[/_.-])e\d+(?:\.\d+)?b(?=$|[/_.-])|(?:^|[/_.-])(?:0?\.\d+|[1-8](?:\.\d+)?)b(?=$|[/_.-])/i;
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
  }catch(e){/* 瀏覽器不給存或內容損毀：只是下次要重新取得模型清單，不影響分析 */}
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
  }catch(e){/* 瀏覽器不給存或內容損毀：只是下次要重新取得模型清單，不影響分析 */}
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
  const known=meta.modelPricing&&meta.modelPricing[id];
  const rows=Object.values(meta.modelPricing||{});
  const row=known||(rows.length?{inputPricePerM:Math.max(...rows.map(r=>r.inputPricePerM)),outputPricePerM:Math.max(...rows.map(r=>r.outputPricePerM))}:{inputPricePerM:1,outputPricePerM:5});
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
    return `自訂模型 · 估算依型錄最高費率（輸入 $${r.inputPricePerM} / 1M · 輸出 $${r.outputPricePerM} / 1M tokens）`;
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
    apiKey:"", /* 金鑰只在伺服器（階段 1-5 拿掉 BYOK），本機設定不再保存金鑰 */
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
    const openaiSeed=pRaw.openai||{dailyReqLimit:c.dailyReqLimit,monthlyTokenLimit:c.monthlyTokenLimit,monthlyUsdLimit:c.monthlyUsdLimit};
    /* 遷移清除：舊版 BYOK 金鑰明文存在 localStorage，偵測到就整份重寫去掉金鑰欄位（其他設定保留） */
    const hasLegacyKey=Boolean((typeof c.apiKey==="string"&&c.apiKey.trim())||Object.values(pRaw).some(v=>v&&typeof v.apiKey==="string"&&v.apiKey.trim()));
    if(hasLegacyKey)AI_CFG_MIGRATION_NOTICE=(AI_CFG_MIGRATION_NOTICE?AI_CFG_MIGRATION_NOTICE+" ":"")+"本機保存的 AI 金鑰已清除，改用伺服器金鑰（費用由站方負擔，受配額限制）。";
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
    if(AI_CFG_MIGRATION_NOTICE||effortMigrated||!c.effortDefaultsV1||hasLegacyKey){
      if(!saveAiCfg(cfg)&&hasLegacyKey){
        /* 清除失敗不宣稱已清除：改為警告，請使用者手動清除瀏覽器資料 */
        AI_CFG_MIGRATION_NOTICE=AI_CFG_MIGRATION_NOTICE.replace("本機保存的 AI 金鑰已清除，改用伺服器金鑰（費用由站方負擔，受配額限制）。","本機保存的 AI 金鑰清除失敗，請清除瀏覽器網站資料後重新登入。");
        cfg.migrationNotice=AI_CFG_MIGRATION_NOTICE;
      }
    }
    return cfg;
  }catch(e){
    /* JSON 損壞（可能含舊明文金鑰）：直接刪整份，不留殘留（清單外高 #11） */
    try{localStorage.removeItem(AI_CFG_KEY)}catch(_){/* 儲存不可用時無從清除 */}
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
    cfg.dailyReqLimit=cur.dailyReqLimit;
    cfg.monthlyTokenLimit=cur.monthlyTokenLimit;
    cfg.monthlyUsdLimit=cur.monthlyUsdLimit;
    /* 存檔一律不寫金鑰欄位（頂層與各服務商），舊明文不殘留 */
    const out={...cfg,providers:Object.fromEntries(Object.entries(cfg.providers||{}).map(([id,p])=>{const q={...(p||{})};delete q.apiKey;return[id,q]}))};
    delete out.apiKey;
    localStorage.setItem(AI_CFG_KEY,JSON.stringify(out));
    /* 回讀驗證（清單外高 #11）：寫入失敗或舊金鑰殘留要讓呼叫端知道，不假成功 */
    const back=localStorage.getItem(AI_CFG_KEY)||"";
    if(/"apiKey"\s*:/.test(back))return false;
    return true;
  }catch(e){return false}
}
// 可用模型清單綁定查詢時的服務商＋端點；任一項變更後清單失效，不再據此停用選項
function aiModelSig(provId,pCfg){return provId+"|"+((pCfg&&pCfg.endpoint)||"")}
function effectiveModelOf(pCfg,provId){
  const meta=AI_PROVIDERS_META[provId]||AI_PROVIDERS_META.openai;
  if(!pCfg)return meta.defaultModel;
  if(pCfg.model==="custom")return(pCfg.customModel||"").trim()||meta.defaultModel;
  return pCfg.model||meta.defaultModel;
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
    const r=await authFetch("/api/analyze",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok||j.error)return{error:j.error||("HTTP "+r.status)}; // 清單外高 #12：失敗不假成功
    if(j.providers){
      for(const [pId,pInfo] of Object.entries(j.providers)){
        if(AI_SERVER_META[pId]&&pInfo.usage)AI_SERVER_META[pId].usage=pInfo.usage;
      }
    }
    return j;
  }catch(e){return null}
}
/* 三個服務商共用同一套控制項與文字（與 lib/ai-providers.mjs 的 AI_CHECK_MODELS_BTN 相同，測試核對）；差異只來自型錄能力欄位（liveModels、free、defaultEffort） */
const AI_CHECK_MODELS_BTN="檢查可用模型";
const AI_EFFORT_OPTION_TEXT={high:"高 — 深度工程根因推理",medium:"中 — 均衡推理深度與速度",low:"低 — 快速重點摘要"};
/* 讀伺服器的 AI 服務狀態（各服務商是否有伺服器金鑰、用量與上限），更新 AI_SERVER_META；回傳伺服器的回應 */
async function aiServerInfo(){
  const cfg=loadAiCfg();
  const j=await (await authFetch("/api/analyze?provider="+encodeURIComponent(cfg.activeProvider))).json();
  if(!j.ok&&j.error)return j;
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
    const act=loadAiCfg().activeProvider;
    if(AI_SERVER_META[act])AI_SERVER_META[act].usage=j.usage;
  }
  return j;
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
function aiClip(v,d,maxA,maxT,stats){
  if(d>AI_FIT_LIMITS.maxDepth){if(stats)stats.depth++;return undefined;}
  if(v==null)return null;
  if(typeof v==="number")return Number.isFinite(v)?v:null;
  if(typeof v==="boolean")return v;
  if(typeof v==="string"){const t=v.replace(/[\u0000-\u001f]/g," ");if(stats&&t.length>maxT)stats.text++;return t.slice(0,maxT)}
  if(Array.isArray(v)){if(stats&&v.length>maxA)stats.array++;return v.slice(0,maxA).map(x=>aiClip(x,d+1,maxA,maxT,stats)).filter(x=>x!==undefined)}
  if(typeof v==="object"){
    const o={};
    const entries=Object.entries(v);if(stats&&entries.length>40)stats.keys++;
    for(const [k,x] of entries.slice(0,40)){
      const c=aiClip(x,d+1,maxA,maxT,stats);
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
  const len=(o,k)=>o&&Array.isArray(o[k])?o[k].length:0;
  const adv0=p["進階"]||{};
  const counts0={ar:len(adv0,"面積比"),b:len(p,"各板"),g:len(p,"元件群組統計"),align:len(adv0,"對位異常板"),ewma:len(adv0,"EWMA越界"),cusum:len(adv0,"CUSUM訊號"),nelson:(p["Nelson"]||[]).reduce((a,r)=>a+len(r,"點"),0)};
  let maxA=AI_FIT_LIMITS.maxArray,maxT=AI_FIT_LIMITS.maxText,out=null,bytes=before,notes=[];
  for(let guard=0;guard<12;guard++){
    const stats={text:0,array:0,keys:0,depth:0};
    out=aiClip(aiShapeForFit(p,maxA),0,maxA,maxT,stats);
    if(out&&Array.isArray(out["系統偵測問題清單"]))out["系統偵測問題清單"]=out["系統偵測問題清單"].slice(0,AI_FIT_LIMITS.maxIssues).map(x=>{if(x&&Array.isArray(x["事實"]))x["事實"]=x["事實"].slice(0,AI_FIT_LIMITS.maxFacts);return x});
    /* N12：收斂/截斷結果寫回 payload 的截斷揭露，AI 與使用者都看得到總數與送出數 */
    const adv1=(out&&out["進階"])||{};
    const counts1={ar:len(adv1,"面積比"),b:len(out,"各板"),g:len(out,"元件群組統計"),align:len(adv1,"對位異常板"),ewma:len(adv1,"EWMA越界"),cusum:len(adv1,"CUSUM訊號"),nelson:((out&&out["Nelson"])||[]).reduce((a,r)=>a+len(r,"點"),0)};
    notes=Array.isArray(p["截斷揭露"])?p["截斷揭露"].slice():[];
    if(counts0.b>counts1.b)notes.push(`各板共 ${counts0.b} 板，僅送 ${counts1.b} 板（均勻抽取）`);
    if(counts0.g>counts1.g)notes.push(`元件群組統計共 ${counts0.g} 群組，僅送 ${counts1.g} 群組`);
    if(counts0.ar>counts1.ar)notes.push(`面積比共 ${counts0.ar} 群組，僅送 AR 最低 ${counts1.ar} 群組`);
    if(counts0.align>counts1.align)notes.push(`對位異常板共 ${counts0.align} 板，僅送最嚴重 ${counts1.align} 板`);
    if(counts0.ewma>counts1.ewma)notes.push(`EWMA越界共 ${counts0.ewma} 板，僅送 ${counts1.ewma} 板（均勻抽取）`);
    if(counts0.cusum>counts1.cusum)notes.push(`CUSUM訊號共 ${counts0.cusum} 板，僅送 ${counts1.cusum} 板（均勻抽取）`);
    if(counts0.nelson>counts1.nelson)notes.push(`Nelson觸發點共 ${counts0.nelson} 點，僅送 ${counts1.nelson} 點（均勻抽取）`);
    if(stats.text)notes.push(`字串截斷 ${stats.text} 處（單一字串上限 ${maxT} 字）`);
    if(stats.array)notes.push(`陣列截斷 ${stats.array} 處（單一陣列上限 ${maxA} 項）`);
    if(stats.keys)notes.push(`物件欄位截斷 ${stats.keys} 處（單一物件上限 40 欄）`);
    if(stats.depth)notes.push(`巢狀深度截斷 ${stats.depth} 處（上限 ${AI_FIT_LIMITS.maxDepth} 層）`);
    if(notes.length>19)notes=notes.slice(0,19).concat(`另有 ${notes.length-19} 項截斷揭露未列`);
    if(out)out["截斷揭露"]=notes;
    bytes=new Blob([JSON.stringify({payload:out})]).size;
    if(bytes<=AI_FIT_LIMITS.maxBytes)break;
    if(maxA>8)maxA=Math.max(8,Math.floor(maxA/2));
    else maxT=Math.max(80,Math.floor(maxT/2));
  }
  const adv1=(out&&out["進階"])||{};
  const ar1=len(adv1,"面積比"),b1=len(out,"各板"),g1=len(out,"元件群組統計");
  const trimmed=notes.length>0;
  AI_PAYLOAD_NOTE=trimmed?`，截斷已揭露 ${notes.length} 項（見送出資料的截斷揭露）`:"";
  AI_PAYLOAD_FIT={before,after:bytes,trimmed,ar0:counts0.ar,ar1,b0:counts0.b,b1,g0:counts0.g,g1,notes};
  window.AI_PAYLOAD_FIT=AI_PAYLOAD_FIT;
  return out;
}
/* anon：是否去識別化；runName：試產回合名稱 */
function apiPayload(anon=false,runName){
  const p=aiPayload(runName);delete p["前15不良焊墊"];if(Array.isArray(p["截斷揭露"]))p["截斷揭露"]=p["截斷揭露"].filter(t=>!t.startsWith("前15不良焊墊"));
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
    const r=await authFetch("/api/analyze?probe=1&provider="+encodeURIComponent(act),{headers:{...headers,"X-AI-Probe-Models":cands.join(",")}});
    j=await r.json().catch(()=>({}));
    if(!r.ok||!j.ok)return`模型驗證失敗：${j.error||"伺服器回應 "+r.status}`;
  }catch(e){return`模型驗證失敗：${e&&e.message||e}`}
  const avail=Array.isArray(j.available)?j.available.filter(m=>typeof m==="string"):[];
  saveAiVerified(act,avail);
  if(!avail.length)return`驗證 ${cands.length} 個模型，目前沒有可用模型（${AI_PROVIDERS_META[act].label}${AI_PROVIDERS_META[act].free?" 免費帳號":""}排隊或過載），分析可能失敗，請稍後再按「${AI_CHECK_MODELS_BTN}」`;
  let note=`驗證 ${cands.length} 個模型，可用 ${avail.length} 個：${avail.slice(0,5).join("、")}${avail.length>5?" 等":""}`;
  const cur=loadAiCfg(),curP=cur.providers[act];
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
  const cfg=loadAiCfg();saveAiCfg(cfg);
  const act=cfg.activeProvider,meta=AI_PROVIDERS_META[act]||AI_PROVIDERS_META.openai,pCfg=cfg.providers[act];
  const sig=aiModelSig(act,pCfg);
  const headers={"X-AI-Provider":act};
  if(pCfg.endpoint)headers["X-AI-Endpoint"]=pCfg.endpoint;
  const live=Boolean(meta.liveModels),verb="模型檢查";
  try{
    const r=await authFetch("/api/analyze?models=1&provider="+encodeURIComponent(act),{headers});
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
      const cur=loadAiCfg(),curP=cur.providers[act];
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
    // 查詢期間使用者可能已切換服務商或端點：以最新設定為準，沒變才改選模型
    const cur=loadAiCfg(),curP=cur.providers[act];
    if(cur.activeProvider!==act||aiModelSig(act,curP)!==sig){
      note=`${meta.label} 的設定在檢查期間已變更，本次結果不套用，請重新檢查`;
    }else if(curP.model==="custom"){
      if(curP.customModel&&!j.models.includes(curP.customModel))note+=`；自訂模型 ${curP.customModel} 不在伺服器金鑰的可用清單`;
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

/* AI 診斷報告 Markdown；runName 為試產回合名稱（沒有時用資料來源） */
function aiMdFile(runName=S.source,entry=null){
  if(!S.ai)return null;
  // F06/C10：有產生時戳記就用產生時的模型/時間/範圍/項目，不取匯出當下設定
  if(entry&&entry.text){
    const at=new Date(entry.at).toLocaleString("zh-TW",{timeZone:"Asia/Taipei",hour12:false});
    return{filename:"spi-ai-analysis.md",data:`# SPI·SPC AI 品質工程診斷報告（${entry.model}）\n\n- 產生時間：${at}（Asia/Taipei）\n- 產生時範圍：${entry.scopeLabel||entry.scopeKey}\n- 產生時項目：${entry.metric}\n- 試產回合：${runName}\n\n${entry.text}\n`};
  }
  const cfg=loadAiCfg(),act=cfg.activeProvider,effM=effectiveModelOf(cfg.providers[act],act);
  return{filename:"spi-ai-analysis.md",data:`# SPI·SPC AI 品質工程診斷報告（${effM}）\n\n- 產生時間：${fmtNowUtc8()}\n- 試產回合：${runName}\n\n${S.ai}\n`};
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
  const cfg=loadAiCfg();
  saveAiCfg(cfg);
  let usedProv=cfg.activeProvider;
  let fallbackNotice="";
  const hasKeyFor=p=>Boolean(AI_SERVER_META[p]&&AI_SERVER_META[p].hasServerKey);
  if(!hasKeyFor(usedProv)){
    const alt=Object.keys(AI_PROVIDERS_META).find(p=>p!==usedProv&&hasKeyFor(p));
    if(alt){
      fallbackNotice=`（${AI_PROVIDERS_META[usedProv].label} 伺服器未設定金鑰，已自動備援使用 ${AI_PROVIDERS_META[alt].label}）`;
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
  show("");
  const stBase=`（使用 ${meta.label} · ${effModel} · 推理強度 ${effShown}${fallbackNotice} · 送出統計摘要 ${f(new Blob([body]).size/1024,1)} KB，不含原始 SPI 資料${AI_PAYLOAD_NOTE}）`;
  const t0=Date.now();let text="";
  say("分析中…"+stBase);
  /* 等待上游時顯示經過秒數；收到正文後停止 */
  const tick=setInterval(()=>{if(!text)say(`分析中… ${Math.round((Date.now()-t0)/1000)} 秒`+stBase)},1000);
  try{const res=await authFetch("/api/analyze",{method:"POST",headers,body,signal:o.signal});
    if(!res.ok){let msg=res.status===404?"此網站沒有啟用 AI 分析服務":`伺服器回應 ${res.status}`;try{const j=await res.json();if(j.error)msg=j.error;if(j.usage){if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=j.usage;useU(j.usage,pCfg,usedProv)}}catch(e){/* 不是 JSON：用上面的狀態碼說明 */}say("AI 分析無法使用："+msg);return{text:S.ai||""}}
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
    try{const uHdr=res.headers.get("X-AI-Usage");if(uHdr){const uObj=JSON.parse(uHdr);uObj.dailyRequests=(uObj.dailyRequests||0)+1;if(AI_SERVER_META[usedProv])AI_SERVER_META[usedProv].usage=uObj;useU(uObj,pCfg,usedProv)}}catch(e){/* 用量標頭格式不對：只是不更新用量顯示，分析結果照常 */}
    return{text:S.ai}}
  catch(e){say(e&&e.name==="AbortError"?"已停止":"AI 分析失敗："+(e&&e.message||e));if(text){S.ai=deAnonymizeText(text);show(S.ai)}return{text:S.ai||""}}
  finally{clearInterval(tick)}}
export { aiAnalyzeStream, checkAiModels, saveAiLimitsToServer, aiMdFile, aiSamplePrompt, aiServerInfo, AI_CHECK_MODELS_BTN, AI_EFFORT_OPTION_TEXT, AI_SERVER_META, aiEffortApplies, aiModelOptions, aiModelSig, aiPricingLabel, apiPayload, effectiveModelOf, fmtAiListTime, loadAiCfg, loadAiLiveModels, loadAiVerified, mdLite, saveAiCfg, AI_CFG_KEY, AI_EVIDENCE_RULE, AI_SMALL_MODEL_RE, aiPayload };
