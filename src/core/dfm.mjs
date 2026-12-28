/* core/dfm.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { aperture, areaRatio, aspectRatio, geomAssumed, maxThkForAR } from "./advanced.mjs";
import { anStore, cacheKeyOf, clsOf, clsSig, f } from "./analyze.mjs";
import { med, robust } from "./issues.mjs";
import { mean, minMax, padPosOf, padReps, sd } from "./stats-base.mjs";
import { calcCpkVal, scopeFilter, scopeIsNarrow, specTgtFallback } from "../domain/scope.mjs";
import { S, padThk } from "../domain/state.mjs";
/* ============ DFM 開孔修改建議 ============ */
/* DFM 建議表：同一份資料、規格與開孔設定沿用上次結果（回傳新陣列，項目唯讀共用） */
function dfmTable(st){const R=st.rows;if(!R.length)return[];const s=anStore(R),sig=clsSig(st)+cacheKeyOf(st.aperture||null);
  if(!(s.dfm&&s.dfm.sig===sig))s.dfm={sig,res:dfmTable0(st,R,clsOf(st))};return s.dfm.res.slice()}
function scopedDfmTable(st=S){const D=dfmTable(st);if(!scopeIsNarrow(st))return D;const gs=new Set(st.rows.filter(scopeFilter(st)).map(r=>r.group));return D.filter(d=>gs.has(d.group))}
function dfmTable0(st,R,clsF){const groups=[...new Set(R.map(r=>r.group))],sp=st.specs.volume,vt=specTgtFallback(sp,100),pos=padPosOf(R).of;
  return groups.map(g=>{const all=R.filter(r=>r.group===g),one=padReps(all);if(!one.length)return null;
    /* 0.7 mm 估算幾何不計入面積比／寬厚比（與 detectIssues 同一規則）；全群組皆為估算時為 NaN，風險分數不計幾何項 */
    const geo=one.filter(r=>!geomAssumed(r,st)),noGeo=!geo.length,gx=noGeo?one:geo;
    const ar=noGeo?NaN:Math.min(...geo.map(r=>areaRatio(r,st))),asp=noGeo?NaN:Math.min(...geo.map(r=>aspectRatio(r,st))),tmax=noGeo?NaN:Math.min(...geo.map(r=>maxThkForAR(r,st))),thk=Math.max(...one.map(r=>padThk(r,st))),ap=aperture(gx[0],st);
    const tv=all.map(r=>r.volume).filter(v=>v!=null),te=tv.length?mean(tv):NaN,cv=tv.length>1?sd(tv)/te*100:NaN;
    const pads={};all.forEach(r=>{if(r.volume==null)return;const p=pos(r);(pads[p]=pads[p]||[]).push(r.volume)});
    const cpks=Object.values(pads).filter(v=>v.length>=5).map(v=>{const{m,s}=robust(v);return calcCpkVal(m,s,sp)}).filter(isFinite),cpk=cpks.length?med(cpks):NaN;
    const cls=all.map(clsF),nd=cls.filter(c=>c.length).length,ppm=nd/all.length*1e6,brg=cls.filter(c=>c.includes("BRG")).length,ins=cls.filter(c=>c.includes("INS")).length;
    const sc={ar:isFinite(ar)?Math.max(0,(.8-ar)/.14)*3:0,asp:isFinite(asp)?Math.max(0,(1.7-asp)/.2)*2:0,te:isFinite(te)?Math.abs(te-vt)/10:0,cv:isFinite(cv)?Math.max(0,(cv-8)/4):0,cpk:isFinite(cpk)?Math.max(0,1.33-cpk)*3:0,d:Math.log10(1+ppm)/2};
    const score=Object.values(sc).reduce((a,b)=>a+b,0),acts=[],pct=x=>f(x*100,0);
    if(noGeo)acts.push({act:"於「載入資料 → 鋼板設定」填寫指定 L × W",why:"缺焊墊／開孔尺寸，面積比與寬厚比無法判定",exp:"可判讀 IPC-7525 面積比與寬厚比"});
    if(ar<.66){acts.push({act:`階梯減薄至 ≤ ${f(tmax,0)} µm`,why:`面積比 ${f(ar,2)} < 0.66`,exp:"面積比達 0.66 以上，脫模改善"});
      acts.push({act:`或開孔線性加大 ${pct(.66/ar-1)}%`,why:"不改鋼板厚度時的替代方案",exp:`面積比 ${f(ar,2)} → 0.66；需確認不超出焊墊與相鄰間距（連錫風險）`})}
    if(asp<1.5)acts.push({act:`開孔短邊加寬至 ≥ ${f(1.5*thk/1000,3)} mm，或減薄鋼板`,why:`寬厚比 ${f(asp,2)} < 1.5`,exp:"降低堵孔風險"});
    if(isFinite(te)&&te<vt*.9&&ar>=.66){if(ap.shape==="round")acts.push({act:"圓形開孔改為圓角方形（邊長 = 原直徑）",why:`轉移效率 ${f(te,1)}% 偏低`,exp:"開孔面積約 +27%、面積比不變，錫量約 +27%"});
      acts.push({act:`開孔線性加大約 ${pct(Math.sqrt(vt/te)-1)}%`,why:`錫量補足至目標 ${vt}%`,exp:`預估錫量 ${f(te,1)}% → ${vt}%`});
      acts.push({act:"評估奈米塗層或電鑄鋼板、Type 4/5 錫膏",why:"非幾何因素：孔壁脫模",exp:"轉移效率上升、變異下降"})}
    if(isFinite(te)&&(te>vt*1.05||brg>0)){const k=Math.sqrt(vt/Math.max(te,vt*1.02));acts.push({act:`開孔縮減約 ${pct(1-k)}%${/^(C|R|L)\b/.test(g)?"，或改 Home-plate／倒 U 形":""}`,why:brg?`連錫風險 ${brg} 處`:`錫量 ${f(te,1)}% 偏多`,exp:`預估錫量 → ${vt}%，降低連錫`})}
    if(isFinite(cv)&&cv>12)acts.push({act:"檢查開孔孔壁品質、擦拭頻率與 PCB 支撐",why:`錫量變異 CV ${f(cv,1)}%`,exp:"降低變異"});
    if(!tv.length)acts.unshift({act:"補量測資料",why:score>=2?"無體積量測，轉移效率與能力無法判定；面積比／寬厚比幾何風險判定保留":"無體積量測，DFM 無法判定",exp:"可判讀轉移效率與能力"});
    else if(!acts.length)acts.push({act:"維持現有設計",why:"各項指標正常",exp:"—"});
    const padDim=noGeo?"未提供":gx[0].shape==="round"?"Ø"+f(gx[0].w,3):f(gx[0].w,3)+"×"+f(gx[0].d,3),apDim=noGeo?"未提供":ap.shape==="round"?"Ø"+f(ap.L,3):f(ap.L,3)+"×"+f(ap.W,3),stLvl=!tv.length&&score<2?"na":score>=4?"ng":score>=2?"warn":"ok";
    /* N25：padDim/apDim 只是代表焊墊 gx[0] 的尺寸；揭露群組尺寸種類數與寬/深範圍（同 stencil-view D15 基準），避免誤認全群組同一尺寸 */
    const sizeKinds=noGeo?0:new Set(gx.map(p=>`${p.shape}|${Math.round(p.w*1000)}|${Math.round(p.d*1000)}`)).size;
    const wRange=noGeo?[NaN,NaN]:minMax(gx,p=>p.w),dRange=noGeo?[NaN,NaN]:minMax(gx,p=>p.d);
    return{g,group:g,padDim,apDim,sizeKinds,wRange,dRange,st:stLvl,geomAssumed:noGeo,ap,thk,ar,asp,tmax,te,cv,cpk,ppm,brg,ins,score,sc,lvl:!tv.length&&score<2?"無法判定":score>=4?"高":score>=2?"中":"低",acts,n:one.length}}).filter(Boolean).sort((a,b)=>b.score-a.score)}

export { dfmTable, dfmTable0, scopedDfmTable };
