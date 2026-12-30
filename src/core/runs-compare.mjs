import { isFlat } from "../../lib/special-fns.mjs";
import { areaRatio, geomAssumed, ibeta, welch } from "./advanced.mjs";
import { hpctOf } from "./analyze.mjs";
import { mean, padReps, sd } from "./stats-base.mjs";
import { calcCpkVal, classify, fmtSpecSpan, isNumLim, specTgtFallback, stepHLim, stepHpct } from "../domain/scope.mjs";
import { METRICS, padThk, specOfGroup } from "../domain/state.mjs";
/* ============ 共用小工具 ============ */
function anova1(groups){const all=groups.flat(),gm=mean(all),N=all.length,k=groups.length;
  const ssb=isFlat(groups.map(g=>mean(g)))?0:groups.reduce((s,g)=>s+g.length*(mean(g)-gm)**2,0),ssw=groups.every(g=>isFlat(g))?0:groups.reduce((s,g)=>{const m=mean(g);return s+g.reduce((t,v)=>t+(v-m)**2,0)},0);
  const d1=k-1,d2=N-k;
  // B15：組內零變異（ssw=0）特判——組間有差 p=0、無差 p=1，揭露零變異，不回 NaN
  if(d1>0&&d2>0&&ssw===0)return{F:ssb>0?Infinity:0,p:ssb>0?0:1,d1,d2,note:"組內零變異"};
  const F=d1>0&&d2>0&&ssw>0?(ssb/d1)/(ssw/d2):NaN;return{F,p:isFinite(F)?ibeta(d2/2,d1/2,d2/(d2+d1*F)):NaN,d1,d2}}
function wilson(k,n,z=1.96){if(!n)return[NaN,NaN];const p=k/n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[Math.max(0,c-h),Math.min(1,c+h)]}
/* 刮刀方向：有方向欄位就用欄位，否則依板序奇偶 */
function strokeOf(st){const first=new Map();for(const r of st.rows){if(!first.has(r.board))first.set(r.board,null);if(r.stroke!=null&&first.get(r.board)==null)first.set(r.board,r.stroke)}const boards=[...first.keys()],dir=boards.map(b=>first.get(b));
  const vals=[...new Set(dir.filter(x=>x!=null))];
  if(vals.length===2&&dir.every(x=>x!=null))return{fromField:true,label:vals.map(v=>"方向 "+v),cls:dir.map(x=>vals.indexOf(x))};
  // 有方向欄位但不完整（只有一種方向、超過兩種或部分板缺值）：不可再用奇偶推定，否則與實際資料矛盾
  if(vals.length)return{fromField:true,insufficient:true,label:vals.map(v=>"方向 "+v),cls:dir.map(()=>-1),why:vals.length===1?`所有板都是同一方向（${vals[0]}）`:vals.length>2?`方向超過兩種（${vals.join("、")}）`:"部分板缺少方向"};
  return{fromField:false,label:["奇數板（推定前刮）","偶數板（推定後刮）"],cls:boards.map((_,i)=>i%2)}}

/* ============ 試產回合比較 ============ */
function runGroupStats(st,m){const R=st.rows;for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],out={};
  // 一次分好各群組的列（順序與 R.filter 相同），不再每個群組都掃全部列（健檢 Low：5 萬列 × 600 群組約 620 ms）
  const byG=new Map();for(const r of R){let l=byG.get(r.group);if(!l)byG.set(r.group,l=[]);l.push(r)}const groups=[...byG.keys()];
  // N17：n/nb/不良率分母只計實際納入統計的有限值；缺值/NaN 列不計入、不毒化平均，
  // 全缺值板不進 br/bm 稀釋檢定。n=有限 metric 筆數、nb=有有限 metric 的板數
  const fin=Number.isFinite,eligible=r=>["volume","area","offx","offy"].some(k=>fin(r[k]))||(st.heightUnit!=="unknown"&&fin(r.height));
  for(const g of ["整體",...groups]){const rs=g==="整體"?R:byG.get(g)||[];if(!rs.length)continue;
    const v=rs.map(r=>r[m]).filter(fin),te=rs.map(r=>r.volume).filter(fin),sp=specOfGroup(st,g==="整體"?null:g,m);
    const bv=new Map();for(const r of rs)if(fin(r.volume)){let l=bv.get(r.board);if(!l)bv.set(r.board,l=[]);l.push(r.volume)}
    const bm=boards.map(b=>{const x=bv.get(b);return x&&x.length?mean(x):NaN}).filter(fin);
    const mu=v.length?mean(v):NaN,s=v.length>1?sd(v):NaN,ppk=sp&&s>0?calcCpkVal(mu,s,sp):NaN;
    const one=padReps(rs).filter(r=>!geomAssumed(r,st)),bd=new Map();let nElig=0;
    for(const r of rs){if(!eligible(r))continue;nElig++;let x=bd.get(r.board);if(!x)bd.set(r.board,x={n:0,d:0});x.n++;if(classify(r,st.specs,st).length)x.d++}
    const br=[...bd.values()].map(x=>x.d/x.n),d=[...bd.values()].reduce((sum,x)=>sum+x.d,0);
    out[g]={br,g,n:v.length,nb:new Set(rs.filter(r=>fin(r[m])).map(r=>r.board)).size,mu,ppk,te:te.length?mean(te):NaN,cv:te.length>1?sd(te)/mean(te)*100:NaN,bm,d,
      ar:g==="整體"||!one.length?NaN:Math.min(...one.map(r=>areaRatio(r,st))),thk:g==="整體"||!one.length?NaN:Math.max(...one.map(r=>padThk(r,st)))};out[g].rate=nElig?d/nElig:NaN}
  // 整體 Ppk 在任何規格模式下都取最差群組（與機台模式、能力頁相同），標籤旁寫出群組名稱 (D-46)；
  // nb 隨 Ppk 改為最差群組板數（標準誤基準）
  if(out["整體"]&&groups.length>1){const gs=groups.map(g=>out[g]).filter(x=>x&&isFinite(x.ppk));if(gs.length){const w=gs.reduce((a,b)=>b.ppk<a.ppk?b:a);Object.assign(out["整體"],{ppk:w.ppk,nb:w.nb,ppkGroup:w.g})}}
  return out}
const DEFECT_METRICS = ["volume", "area", "height", "offx", "offy"];
const INCOMPARABLE = "不可直接比較";
const limits = (sp, upperOnly = false) => [!upperOnly && isNumLim(sp?.lsl) ? sp.lsl : null, isNumLim(sp?.usl) ? sp.usl : null];
const validLimits = ([lo, hi]) => (lo !== null || hi !== null) && (lo === null || hi === null || lo < hi);
const span = ([lsl, usl]) => fmtSpecSpan({ lsl, usl });
const unit = (m) => m === "height" ? "µm" : METRICS[m]?.unit || "";
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// PPM 按 classify 的實際判定項目與界限；Ppk 保留 runGroupStats 原本採用的界限。
function comparisonBasis(st, m, stats) {
  const groups = new Map();
  for (const r of st.rows) {
    let g = groups.get(r.group);
    if (!g) {
      g = { defect: new Map(), pads: new Map(), hasMetric: false, thickness: new Set(), unknown: false };
      groups.set(r.group, g);
    }
    if (isNumLim(r[m])) g.hasMetric = true;
    const sp = st.specsG?.[r.group] || st.specs;
    for (const k of DEFECT_METRICS) {
      if (!isNumLim(r[k])) continue;
      if (k === "height" && st.heightUnit === "unknown") {
        g.unknown = true;
        continue;
      }
      const steppedHeight = k === "height" && st.step?.on;
      if (!steppedHeight && g.defect.has(k)) continue;
      let applied = sp?.[k];
      if (steppedHeight) {
        const t = padThk(r, st), h = stepHpct(st, r.group);
        applied = { lsl: stepHLim(t, h.lo), usl: stepHLim(t, h.hi) };
      }
      const lim = limits(applied, k === "area");
      if (lim.some(x => x !== null) && !validLimits(lim)) g.unknown = true;
      if (!g.defect.has(k)) g.defect.set(k, new Set());
      g.defect.get(k).add(JSON.stringify(lim));
      if (steppedHeight) addPadBasis(g.pads, "height", r, lim);
    }
    if (m === "hpct" && isNumLim(r.hpct)) {
      const thickness = padThk(r, st);
      g.thickness.add(thickness);
      addPadBasis(g.pads, "hpct", r, thickness);
    }
  }

  const noSpec = st.specSrc === "none";
  const target = specTgtFallback(st.specs?.volume, 100);
  for (const [name, g] of groups) {
    g.ppk = limits(specOfGroup(st, name, m));
    g.unknown ||= noSpec || !g.hasMetric || !validLimits(g.ppk);
    g.metrics = DEFECT_METRICS.flatMap(k => g.defect.has(k) ? [[k, [...g.defect.get(k)].sort()]] : []);
    g.detail = noSpec ? `${name}：未提供規格` : `${name}：Ppk ${METRICS[m]?.short || m} ${span(g.ppk)} ${unit(m)}；`
      + (g.metrics.map(([k, variants]) => `${METRICS[k].short} ${variants.map(v => span(JSON.parse(v))).join("／")} ${unit(k)}`).join("；") || "無不良判定項目")
      + (g.thickness.size ? `；高度換算鋼板厚 ${[...g.thickness].sort((a,b) => a-b).join("／")} µm` : "")
      + (g.unknown ? "（規格、量測項目或單位不足）" : "");
  }
  // 多群組時，整體 Ppk 來自各群組最差值；否則才使用全板界限。
  const overall = stats["整體"]?.ppkGroup ? null : limits(specOfGroup(st, null, m));
  const source = st.specSrc === "sample" ? "內建示範規格；" : st.partSpec?.part
    ? `料號 ${st.partSpec.part}${st.partSpec.ver ? ` 規格 v${st.partSpec.ver}` : ""}；` : "";
  const details = noSpec ? ["未提供規格"] : [
    `${source}轉移效率目標 ${target}%` + (overall ? `；整體 Ppk ${METRICS[m]?.short || m} ${span(overall)} ${unit(m)}` : `；整體 Ppk 取最差群組 ${stats["整體"].ppkGroup}`),
    ...[...groups.values()].map(g => g.detail),
  ];
  return { groups, overall, target, details };
}

function addPadBasis(pads, metric, r, value) {
  const key = JSON.stringify([metric, r.figure ?? null, r.pad ?? null]);
  if (!pads.has(key)) pads.set(key, new Set());
  pads.get(key).add(JSON.stringify(value));
}

function sameGroupBasis(a, b) {
  if (!a || !b || a.unknown || b.unknown || !same(a.ppk, b.ppk) || !same(a.metrics, b.metrics)) return false;
  // 相同上下限組合也可能被套在不同焊墊；檢查階梯高度與高度百分比的換算基準。
  if (!same([...a.thickness].sort(), [...b.thickness].sort())) return false;
  const variableHeight = (a.defect.get("height")?.size || 0) > 1;
  const variableThickness = a.thickness.size > 1;
  if (!variableHeight && !variableThickness) return true;
  const ordered = (g) => [...g.pads].filter(([k]) => k.startsWith('["height",') ? variableHeight : variableThickness)
    .sort(([x], [y]) => x < y ? -1 : x > y ? 1 : 0).map(([k, values]) => [k, [...values].sort()]);
  return same(ordered(a), ordered(b));
}

function compareRuns(sa,sb,m){const A=runGroupStats(sa,m),B=runGroupStats(sb,m), aBasis=comparisonBasis(sa,m,A), bBasis=comparisonBasis(sb,m,B), tgt=aBasis.target;
  const groupComparable = k => tgt === bBasis.target && sameGroupBasis(aBasis.groups.get(k), bBasis.groups.get(k));
  const overallComparable = aBasis.groups.size === bBasis.groups.size
    && [...aBasis.groups.keys()].every(groupComparable)
    && same(aBasis.overall, bBasis.overall) && (!aBasis.overall || validLimits(aBasis.overall));
  return Object.keys(A).filter(k=>B[k]).map(k=>{const a=A[k],b=B[k], comparable=k==="整體"?overallComparable:groupComparable(k);
    const specA = k==="整體" ? aBasis.details : [aBasis.groups.get(k).detail];
    const specB = k==="整體" ? bBasis.details : [bBasis.groups.get(k).detail];
    if (!comparable) return { g:k,a,b,tTE:null,pD:null,dC:NaN,sigC:false,sigTE:false,
      better:[],worse:[],verdict:INCOMPARABLE,comparable,specA,specB };
    const t=welch(b.bm,a.bm);
    // 實驗單位是「板」不是焊墊：不良率以每板不良率做 Welch 檢定；Ppk 標準誤以板數計（同板焊墊不獨立）
    // 檢定不可用（板數不足、p 非有限）與「檢定後不顯著」分開：pD 回 null，不冒充 p=1；
    // 三項都沒顯著但有項目無法檢定時，判定是「無法檢定」不是「無顯著差異」。
    const tD=a.br.length>1&&b.br.length>1?welch(b.br,a.br):null;
    // 例外：兩邊觀察到的不良皆為 0 且板數足夠時，精確檢定 p=1（不是冒充 Welch 結果；不宣稱真實差異為 0）
    const pD=tD&&isFinite(tD.p)?tD.p:(a.br.length>1&&b.br.length>1&&a.d===0&&b.d===0?1:null);
    const seC=x=>x.nb>1?Math.sqrt(1/(9*x.nb)+x.ppk*x.ppk/(2*(x.nb-1))):NaN,dC=b.ppk-a.ppk,sigC=isFinite(dC)&&Math.abs(dC)>2*Math.sqrt(seC(a)**2+seC(b)**2);
    const sigTE=!!(t&&isFinite(t.p)&&t.p<.05),teBetter=Math.abs(b.te-tgt)<Math.abs(a.te-tgt);let better=[],worse=[];
    if(sigTE)(teBetter?better:worse).push("轉移效率");
    if(pD!=null&&pD<.05&&a.d+b.d>=5)(b.rate<a.rate?better:worse).push("不良率");
    if(sigC)(dC>0?better:worse).push("Ppk");
    const untestable=!(t&&isFinite(t.p))||pD==null||!isFinite(dC)||a.nb<=1||b.nb<=1;
    const verdict=better.length&&!worse.length?"改善":worse.length&&!better.length?"惡化":better.length?"有好有壞":untestable?"無法檢定":"無顯著差異";
    return{g:k,a,b,tTE:t,pD,dC,sigC,sigTE,better,worse,verdict,comparable,specA,specB}})}

export { anova1, compareRuns, runGroupStats, strokeOf, wilson };
