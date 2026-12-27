/* core/detect-verdict.mjs：問題偵測——佐證整理與整體判定 */
import { f } from "./analyze.mjs";
import { failureModes } from "./failure-modes.mjs";
import { andersonDarling, adSample } from "./stats-base.mjs";
import { FAMILY, LVL_MAP, buildProblemCases } from "./issue-cases.mjs";
import { ROBZ_A1 } from "./issues-stats.mjs";

/* 階段 11：佐證整理與整體判定 */
function corroborate(C){
  const{st,nb,boards,MC,F,worstCap,capCells,lab,nT1,hits,R,groups,MS,boardMeans,idx,gIdx,extCore}=C;
  // D-29 佐證與同一現象：只有來自不同證據族（FAMILY）且非衍生關係的發現才互相佐證；
  // 同期間、同量測項目的 Nelson 卡與趨勢／單板／孤立極端焊墊卡，或同族／衍生關係（MC.derived 為真時的 volume 與 hpct/area）列為 same_phenomenon
  /* 每張卡的涉及板與量測項目只算一次（兩兩比對時問題數上千，不可每對重建） */
  const cbC=new Map(),cmC=new Map();
  const cardBoards=x=>{let s=cbC.get(x);if(s)return s;s=new Set();cbC.set(x,s);if(!x.sig)return s;
    if(x.sig.b)s.add(x.sig.b);
    if(x.sig.bs)x.sig.bs.forEach(b=>s.add(b));
    if(x.sig.boards)x.sig.boards.forEach(b=>s.add(b));
    if(x.sig.t==="drift"&&x.sig.s0!=null)for(let i=x.sig.s0;i<nb;i++)s.add(boards[i]);
    return s};
  const cardMetrics=x=>{let m=cmC.get(x);if(!m){m=!x.sig?[]:x.sig.ks?x.sig.ks:x.sig.k?[x.sig.k]:[];cmC.set(x,m)}return m};
  const isDerivedPair=(a,b)=>{if(!(MC&&MC.derived))return false;const dSet=new Set(["volume","hpct","area"]);
    const ma=cardMetrics(a),mb=cardMetrics(b);if(!ma.length||!mb.length)return false;
    return ma.every(k=>dSet.has(k))&&mb.every(k=>dSet.has(k))&&ma.some(k=>!mb.includes(k))};
  /* 不同證據族的互相佐證需同一（或衍生關係的）量測項目；同族或衍生關係照舊列為同一現象。兩張卡都有量測項目卻沒有共同項目時：否則 offx 的漂移或 Nelson 規則 2／6／8 卡
     （涵蓋整段板、ents 為 b:各板）會和每片板上無關項目（例如體積）的單板卡都「互相佐證」，灌高佐證數與排序 */
  const dSet=new Set(["volume","hpct","area"]);
  const relatedM=(a,b,sameM)=>{const ma=cardMetrics(a),mb=cardMetrics(b);if(!ma.length||!mb.length||sameM)return true;
    return !!(MC&&MC.derived)&&ma.some(k=>dSet.has(k))&&mb.some(k=>dSet.has(k))};
  const shareEnt=(a,b)=>{if(b.ents.some(e=>a.ents.includes(e)))return true;
    const ba=cardBoards(a),bb=cardBoards(b);for(const x of ba)if(bb.has(x))return true;return false};
  const isSameSourceLowte=(a,b)=>{
    const chk=(l,s)=>l&&l.sig&&l.sig.t==="lowte"&&!isFinite(l.sig.ar)&&s&&s.sig&&s.sig.t==="sys"&&s.sig.g===l.sig.g&&s.sig.k==="volume";
    return chk(a,b)||chk(b,a);
  };
  const isNelStroke=(n,s)=>n&&n.sig&&n.sig.t==="nelson"&&n.sig.ruleId===4&&s&&s.sig&&s.sig.t==="stroke";
  F.forEach(a=>{a.corrob=[];a.same_phenomenon=[];a._sameTitles=[]});
  for(let i=0;i<F.length;i++)for(let j=i+1;j<F.length;j++){const a=F[i],b=F[j];
    const fa=a.sig&&FAMILY[a.sig.t],fb=b.sig&&FAMILY[b.sig.t];
    const ma=cardMetrics(a),mb=cardMetrics(b),sameM=ma.some(k=>mb.includes(k));
    const ba=cardBoards(a),bb=cardBoards(b);let overlapB=false;for(const x of ba)if(bb.has(x)){overlapB=true;break}
    // D-47：Nelson 卡與同期間、同量測項目的趨勢卡、單板卡、刮刀行程卡（規則 4）或孤立極端焊墊卡列為 same_phenomenon
    const nelPair=(a.sig&&a.sig.t==="nelson"&&(b.sig&&(b.sig.t==="drift"||b.sig.t==="board"||b.sig.t==="local"||(a.sig.ruleId===1&&b.sig.t==="iso"))))
                ||(b.sig&&b.sig.t==="nelson"&&(a.sig&&(a.sig.t==="drift"||a.sig.t==="board"||a.sig.t==="local"||(b.sig.ruleId===1&&a.sig.t==="iso"))))
                ||isNelStroke(a,b)||isNelStroke(b,a);
    const isStrokePair=isNelStroke(a,b)||isNelStroke(b,a);
    if(nelPair&&sameM&&(overlapB||isStrokePair)){
      a.same_phenomenon.push(b.id);b.same_phenomenon.push(a.id);
      a._sameTitles.push(b.title);b._sameTitles.push(a.title);continue}
    if(!shareEnt(a,b))continue;
    if(fa&&fb&&fa!==fb&&!isDerivedPair(a,b)&&!isSameSourceLowte(a,b)){
      if(relatedM(a,b,sameM)){a.corrob.push(b.id);b.corrob.push(a.id)}
    }else{
      a.same_phenomenon.push(b.id);b.same_phenomenon.push(a.id);
      a._sameTitles.push(b.title);b._sameTitles.push(a.title);
    }}
  const lvR={ng:0,warn:1,info:2};
  F.sort((a,b)=>lvR[a.lv]-lvR[b.lv]||(b.corrob.length-a.corrob.length)||b.score-a.score);
  // 重新編號 1..N，並把 corrob 與 same_phenomenon 的舊 id 映射為排序後的新編號（畫面 #id、CSV no/corroborated_by/same_phenomenon 一致）
  const idMap=new Map();F.forEach((x,i)=>{idMap.set(x.id,i+1);x.id=i+1;x.no=i+1});
  F.forEach(x=>{
    x.corrob=[...new Set(x.corrob.map(old=>idMap.get(old)).filter(Boolean))].sort((a,b)=>a-b);
    x.same_phenomenon=[...new Set(x.same_phenomenon.map(old=>idMap.get(old)).filter(Boolean))].sort((a,b)=>a-b);
    x.corroborated_by=x.corrob.slice();
    x.level=LVL_MAP[x.lv];x.category=x.cat;x.inference=x.cause;x.confidence=x.conf;
  });
  // 6.1 整體判定（與畫面選擇無關：只由卡片嚴重度與最差群組 Cpk / 該群組內 AD 常態性決定）
  const wAll=worstCap(null),ngCards=F.filter(x=>x.lv==="ng"),warnCards=F.filter(x=>x.lv==="warn");
  if(wAll&&wAll._v){const v=wAll._v,sampled=adSample(v);wAll.adP=andersonDarling(sampled).p;wAll.adSampled=sampled.length<v.length?sampled.length:0}
  for(const c of capCells)delete c._v;
  const reasons=[];let vLevel="ok";
  if(ngCards.length){vLevel="ng";reasons.push(`有 ${ngCards.length} 張嚴重問題卡（${ngCards.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")}${ngCards.length>3?"…":""}）`)}
  if(wAll&&wAll.cpk<1.00){vLevel="ng";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} < 1.00（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
  if(vLevel!=="ng"){
    if(warnCards.length){vLevel="warn";reasons.push(`有 ${warnCards.length} 張警示問題卡（${warnCards.slice(0,3).map(x=>"#"+x.id+" "+x.title).join("、")}${warnCards.length>3?"…":""}）`)}
    if(wAll&&wAll.cpk<1.33){vLevel="warn";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} ∈ [1.00, 1.33)（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
    else if(wAll&&wAll.cpk<1.67&&isFinite(wAll.adP)&&wAll.adP<0.05){vLevel="warn";reasons.push(`最差群組 Cpk = ${f(wAll.cpk)} ∈ [1.00, 1.67) 且該群組內 AD 常態性檢定 p = ${wAll.adP<.001?"< 0.001":f(wAll.adP,3)} < 0.05${wAll.adSampled?`（AD 抽樣 n=${wAll.adSampled}）`:""}（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`)}
  }
  // B7：無能力資料（無可估 Cpk 的群組）不得判正常——沒有證據不等於製程正常
  if(!wAll||!isFinite(wAll.cpk)){if(vLevel==="ok")vLevel="warn";reasons.push("無可估計的製程能力資料（樣本不足、組內變異不可用或無規格），能力無法判定，不列為正常")}
  if(!reasons.length)reasons.push(`無嚴重或警示問題卡，且最差群組 Cpk = ${f(wAll.cpk)} ≥ 1.33（${lab(wAll.k)} · ${wAll.g}，n = ${wAll.n}）`);
  const verdictLabel={ok:"正常",warn:"警示",ng:"異常"}[vLevel];
  // 多重比較揭露：單板異常每個「板 × 元件群組 × 量測項目」各做一次檢定；門檻已依板數校準（M-19），每次檢定誤報為 2(1−Φ(3.5))；全無異常時的預期誤報數（另有效果量與不良數門檻，實際更少）
  const alpha=ROBZ_A1;
  const problemCases=buildProblemCases(F,st);
  F.meta={tests:nT1,hits:hits.length,alpha,expFA:nT1*alpha,verdict:{level:vLevel,label:verdictLabel,worstCap:wAll,reasons},modes:failureModes(st,F,{R,boards,groups,MS,MC,nb,boardMeans,idx,gIdx}),cases:problemCases,extCore};
  return F}
export { corroborate };
