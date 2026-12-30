/* core/detect-features.mjs：問題偵測——進階特徵 */
import { calcAcfPacf, calcGChart, _extStrokeNorm, calcOffsetEllipse, padAxisDims, orientationWithinGroups, calcApertureOrientation } from "../../lib/spi-stats-ext.mjs";
import { f } from "./analyze.mjs";
import { buildSpatialPoints } from "./spatial.mjs";
import { classify } from "../domain/scope.mjs";
import { metricUnit, specOfGroup } from "../domain/state.mjs";
import { analyzePauseDecay, calcMoranAndLISA } from "./process-signs.mjs";

/* 形貌門檻單一來源（B22）：問題判定、深挖風險清單、3D 橋接標記與畫面色階一律共用這組常數，
   不得在各處另寫數字（曾出現深挖把 25/35 互換，同一焊墊一處判 ng、另一處不列風險）。 */
export const MORPH_BRIDGE_MARGIN_MIN = 25; // 橋接餘裕 %：低於此值為橋接風險
export const MORPH_BRIDGE_GAP_MIN = 40; // 橋接間距 µm：低於此值為橋接風險
export const MORPH_PEAKING_MAX = 35; // 脫模拉尖 µm：高於此值超標
const finite = (v) => typeof v === "number" && Number.isFinite(v);
/** 有橋接量測（餘裕或間距任一欄） */
export const hasBridge = (r) => finite(r.bridgemargin) || finite(r.bridgegap);
/** 橋接風險的唯一判定：餘裕或間距任一低於門檻（問題清單、深挖風險清單、3D 橋接標記共用） */
export const isBridgeRisk = (r) => (finite(r.bridgemargin) && r.bridgemargin < MORPH_BRIDGE_MARGIN_MIN) || (finite(r.bridgegap) && r.bridgegap < MORPH_BRIDGE_GAP_MIN);
/** 排序用：離門檻的比例，越小越嚴重；兩欄都有時取較嚴重的 */
export const bridgeSeverity = (r) => Math.min(finite(r.bridgemargin) ? r.bridgemargin / MORPH_BRIDGE_MARGIN_MIN : Infinity, finite(r.bridgegap) ? r.bridgegap / MORPH_BRIDGE_GAP_MIN : Infinity, 1e9);
const bridgeText = (r) => [finite(r.bridgemargin) ? `裕度 ${f(r.bridgemargin, 1)}%` : "", finite(r.bridgegap) ? `間距 ${f(r.bridgegap, 1)}µm` : ""].filter(Boolean).join("，");
const pctOf = (x, n) => { const v = n ? (x / n) * 100 : 0; return v > 0 && v < 0.1 ? "<0.1" : f(v, 1); };

/* 階段 10：進階特徵 */
function detectFeatures(C){
  const{st,R,add,fmtBoards,boards,subOf,topList,evBars,evSeries,MS,boardMeans,F,lab,groups,nb,idx}=C;
  /* ---- 進階分析特徵問題偵測 (RFC-SPI-2026-001) ---- */
  // 1. 形貌缺陷：橋接餘裕不足
  const bmRows=R.filter(hasBridge);
  if(bmRows.length){
    const badBm=bmRows.filter(isBridgeRisk);
    if(badBm.length>=3){
      const worstOf=k=>badBm.map(r=>r[k]).filter(finite),mg=worstOf("bridgemargin"),gp=worstOf("bridgegap");
      const narrow=[mg.length?`餘裕最低 ${f(Math.min(...mg),1)}%`:"",gp.length?`間距最窄 ${f(Math.min(...gp),1)}µm`:""].filter(Boolean).join("，");
      const counts=new Map();for(const r of badBm)counts.set(r.board,(counts.get(r.board)||0)+1);
      const hitB=[...counts.keys()];
      add({lv:"ng",cat:"形貌缺陷",sig:{t:"morph",k:"bridgemargin",boards:hitB},
        title:`焊墊橋接間距餘裕不足（共 ${badBm.length} 處橋接餘裕 < ${MORPH_BRIDGE_MARGIN_MIN}% 或間距 < ${MORPH_BRIDGE_GAP_MIN} µm）`,
        ents:hitB.map(b=>"b:"+b),score:3.2,
        rule_id:"形貌缺陷 橋接餘裕",rule_name:"橋接安全裕度不足",metric:"橋接裕度",
        boards:fmtBoards(hitB.map(b=>boards.indexOf(b)).filter(i=>i>=0)),subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:badBm.slice(0,5).map(r=>`${r.board}:${r.pad}(${bridgeText(r)})`).join("; ")+(badBm.length>5?` 等 ${badBm.length} 處`:""),
        observed:topList(badBm.map(r=>`${r.board} ${r.pad}: ${bridgeText(r)}`),10),
        limit:`LSL = ${MORPH_BRIDGE_MARGIN_MIN}%（或間距 < ${MORPH_BRIDGE_GAP_MIN}µm）`,z:"不適用",p:"不適用",
        facts:[`全批共檢出 ${badBm.length} / 共 ${bmRows.length} 處（${pctOf(badBm.length,bmRows.length)}%）焊墊橋接餘裕低於 ${MORPH_BRIDGE_MARGIN_MIN}% 或間距小於 ${MORPH_BRIDGE_GAP_MIN} µm（${narrow}）`],
        cause:"鋼網開孔邊緣滲錫、開孔與焊墊間隙密封（Gasketing）不良、或下頂針支撐剛性不足導致印刷中下陷",conf:"高",action:"建議檢查鋼板底面清潔、更換擦拭溶劑，並在該元件下方補強頂針支撐",
        ev:evBars("各板橋接風險焊墊數",boards,boards.map(b=>counts.get(b)||0),hitB.map(b=>boards.indexOf(b)),"處"),go:{tab:"adv"}})
    }
  }

  // 2. 形貌缺陷：脫模拉尖
  const pkRows=R.filter(r=>r.peaking!=null&&isFinite(r.peaking));
  if(pkRows.length){
    const badPk=pkRows.filter(r=>r.peaking>MORPH_PEAKING_MAX);
    if(badPk.length>=3){
      const counts=new Map();for(const r of badPk)counts.set(r.board,(counts.get(r.board)||0)+1);
      const hitB=[...counts.keys()];
      add({lv:"warn",cat:"形貌缺陷",sig:{t:"morph",k:"peaking",boards:hitB},
        title:`焊墊脫模拉尖超標（共 ${badPk.length} 處 > ${MORPH_PEAKING_MAX} µm）`,
        ents:hitB.map(b=>"b:"+b),score:2.4,
        rule_id:"形貌缺陷 脫模拉尖",rule_name:"脫模拉尖突起",metric:"拉尖高",
        boards:fmtBoards(hitB.map(b=>boards.indexOf(b)).filter(i=>i>=0)),subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:badPk.slice(0,5).map(r=>`${r.board}:${r.pad}(${f(r.peaking,1)}µm)`).join("; ")+(badPk.length>5?` 等 ${badPk.length} 處`:""),
        observed:topList(badPk.map(r=>`${r.board} ${r.pad}: 拉尖 ${f(r.peaking,1)} µm`),10),
        limit:`USL = ${MORPH_PEAKING_MAX} µm`,z:"不適用",p:"不適用",
        facts:[`全批共檢出 ${badPk.length} / 共 ${pkRows.length} 處（${pctOf(badPk.length,pkRows.length)}%）焊墊拉尖高度超過 ${MORPH_PEAKING_MAX} µm（最高 ${f(Math.max(...badPk.map(r=>r.peaking)),1)} µm）`],
        cause:"鋼網脫模分離速度過快、開孔孔壁粗糙（Laser Burr 未拋光）、或錫膏溶劑過度揮發黏度上升",conf:"中",action:"調降印刷機分離速度（Separation Speed，建議 0.5~1.0 mm/s），或更換新錫膏",
        ev:evBars("各板拉尖超標焊墊數",boards,boards.map(b=>counts.get(b)||0),hitB.map(b=>boards.indexOf(b)),"處"),go:{tab:"adv"}})
    }
  }

  // 3. 停線時效衰退檢定
  const pauseDecayRes=analyzePauseDecay(R,15);
  if(pauseDecayRes&&pauseDecayRes.hasPause&&pauseDecayRes.avgVolumeDropPct>8){
    const postB=pauseDecayRes.events.map(e=>e.postBoard);
    add({lv:"warn",cat:"停線時效",sig:{t:"pause",k:"volume",boards:postB},
      title:`停線後首片印刷品質顯著衰退（平均體積下降 ${pauseDecayRes.avgVolumeDropPct}%）`,
      ents:postB.map(b=>"b:"+b),score:2.6,
      rule_id:"停線時效 PauseDecay",rule_name:"停線首片揮發衰退",metric:"體積 %",
      boards:topList(postB,10),subboard:subOf(R),group:"ALL",refdes:"全部元件",
      pads:`停線後首片板（${topList(postB,10)}），共 ${pauseDecayRes.events.length} 次停線`,
      observed:topList(pauseDecayRes.events.map(e=>`前板 ${e.prevBoard} 停線 ${e.pauseDurationMin} 分鐘 → 首板 ${e.postBoard}`),10),
      limit:"安全靜置上限無法判定（未外推）",z:"不適用",p:"不適用",
      facts:[`檢出 ${pauseDecayRes.events.length} 次停線（≥ 15 分鐘），停線後首片焊墊平均體積較正常穩態板下降 ${pauseDecayRes.avgVolumeDropPct}%`],
      cause:"錫膏長時間暴露於鋼網表面，溶劑揮發使黏度上升，導致脫模轉移效率驟降",conf:"高",action:"停線後首片先執行印刷機自動溶劑擦拭（Wet Wipe）與試刮印，確認後再量產；停線更久的影響未知",
      ev:evSeries("volume",null,postB,"各板實測平均體積（標示停線後首片）"),go:{tab:"adv"}})
  }

  // 4. 空間自相關與群聚 (LISA)
  const spVol=buildSpatialPoints(R,"volume");
  if(spVol.coordRows.length>=10&&spVol.pts.length>=10){
    const padPoints=spVol.pts;
    const isComp=spVol.coordLevel==="comp";
    const sa=calcMoranAndLISA(padPoints,6);
    if(sa.valid&&sa.isSignificant){   // 只依全域 Moran's I 出卡；LISA 象限只用來標出位置（未校正，個別焊墊約 5% 隨機標示）
      add({lv:"warn",cat:"空間群聚",sig:{t:"spatial",k:"volume"},
        title:`${isComp?"元件":"焊墊"}呈現顯著空間群聚效應（Moran's I = ${sa.moranI}，Z = ${sa.zScore}）`,
        ents:[],score:2.5,
        rule_id:"空間自相關 MoranLISA",rule_name:"局部空間聚集 (LISA)",metric:"體積 %",
        boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"多個元件",
        pads:`高錫量熱區 (HH) ${sa.counts.HH} 處，低錫量冷區 (LL) ${sa.counts.LL} 處${isComp?"（依元件中心座標）":""}`,
        observed:`全局 Moran's I = ${sa.moranI} (Z-score = ${sa.zScore} > 2.58，置換檢定 p = ${sa.pPerm})`,
        limit:"Z ≤ 2.58 或置換檢定 p ≥ 0.005（無顯著群聚）",z:String(sa.zScore),p:`置換檢定 p = ${sa.pPerm}`,
        facts:[`${isComp?"元件（依中心座標）":"焊墊"}印刷體積在板面空間非隨機分佈：檢出 ${sa.counts.HH} 處高錫量相鄰熱區與 ${sa.counts.LL} 處低錫量相鄰冷區${spVol.sampled?`（抽樣 ${spVol.sampledN} / 共 ${spVol.totalN} 點，群聚判定基於抽樣子集）`:""}`],
        cause:"PCB 局部壓合下陷或缺乏下頂針支撐（冷區），或載具局部鼓起/頂針過高頂起 PCB（熱區）",conf:"高",action:"對照「4 關聯分析 → 空間群聚（LISA）」，檢查冷區下方是否懸空未落頂針，或熱區頂針高度是否過高",
         ev:(()=>{const top=padPoints.slice().sort((a,b)=>Math.abs(b.val)-Math.abs(a.val)).slice(0,10);return evBars(`${isComp?"元件":"焊墊"}平均體積殘差（絕對值前 10，未依群聚分類）`,top.map(p=>p.pad),top.map(p=>p.val),[],"%")})(),go:{tab:"adv"}})
    }
  }

  // 5. 階段一／二正交規則：M-22 板序自相關（ACF）、M-23 G 圖高良率不良叢發、M-24 雙行程偏移背隙、M-25 開孔方向效應
  const extCore={acf:{},gChart:null,offsetEllipse:null,orientation:null};
  const acfAlpha=0.0005/Math.max(1,MS.length);
  for(const k of MS){
    const bm=boardMeans(k);
    if(!bm||bm.length<15)continue;
    const acfRes=calcAcfPacf(bm,Math.min(10,Math.floor(bm.length/4)));
    extCore.acf[k]=acfRes;
    if(F.some(x=>x.sig&&x.sig.t==="drift"&&x.sig.k===k))continue;
    if(!acfRes.insufficient&&acfRes.lbP<acfAlpha&&(Math.abs(acfRes.acf[0])>=0.50||acfRes.maxAbsVal>=Math.max(0.58,3.4/Math.sqrt(acfRes.n)))){
      const lagTxt=acfRes.sigLags.length?topList(acfRes.sigLags.map(l=>`Lag ${l}`),10):`Lag ${acfRes.maxAbsLag}`;
      add({lv:"warn",cat:"趨勢漂移",sig:{t:"acf",k},
        title:`${lab(k)}板序具顯著自相關（r₁ = ${f(acfRes.acf[0],2)}，最大峰 Lag ${acfRes.maxAbsLag}）`,
        ents:[],score:2.3,
        rule_id:"M-22 板序自相關",rule_name:"Ljung-Box Q 與 ACF 自相關檢定",metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
        pads:`全板板平均序列（N = ${acfRes.n} 板${acfRes.missingN?`，缺板 ${acfRes.missingN} 片，lag 以板序距離計`:""}）`,
        observed:`Ljung-Box Q = ${f(acfRes.lbQ,2)}（p = ${acfRes.lbP<0.001?"<0.001":f(acfRes.lbP,4)}），r₁ = ${f(acfRes.acf[0],3)}，顯著落後期：${lagTxt}`,
        limit:`Ljung-Box p ≥ ${acfAlpha.toExponential(1)} 且無顯著週期峰`,z:"不適用",p:acfRes.lbP<0.001?"<0.001":f(acfRes.lbP,4),
        facts:[`${lab(k)}連續板平均存在顯著時間序列相依（${lagTxt}），違反標準 Shewhart 管制圖獨立性假設`],
        cause:"錫膏滾動黏度緩慢變化、週期性鋼板擦拭未完全恢復，或治具／料架固定週期循環效應",conf:"中",
        action:"至「2 單項分析 → 板序自相關與偏自相關」確認週期落後期，搭配 EWMA／CUSUM 監控並檢查擦拭週期與載具編號",
        ev:{type:"series",title:"各板平均值序列",labels:boards.slice(),values:bm.map(v=>+f(v,2)),mark:[],unit:metricUnit(k,st)},go:{tab:"control/acf"}});
    }
  }
  // M-23 高良率不良叢發：先以既有 idx 與規格邊界零配置預篩，僅於良率 ≥ 99% 且不良 ≥ 4 時呼叫 calcGChart
  const maxDefForM23=Math.floor(R.length*0.01);
  let fastDef=0,overM23=false;
  const spCacheM23={};
  for(const g of groups){
    const arr=[];
    for(const k of MS){const sp=specOfGroup(st,g,k);if(sp&&(sp.lsl!=null||sp.usl!=null))arr.push([k,sp.lsl,sp.usl]);}
    spCacheM23[g]=arr;
  }
  outerM23:for(let bi=0;bi<nb;bi++){
    const bg=idx[boards[bi]];if(!bg)continue;
    for(let gi=0;gi<groups.length;gi++){
      const g=groups[gi],rs=bg[g],sps=spCacheM23[g];
      if(!rs||!sps||!sps.length)continue;
      for(let j=0;j<rs.length;j++){
        const r=rs[j];
        for(let si=0;si<sps.length;si++){
          const s=sps[si],v=r[s[0]];
          if(v!=null&&((s[1]!=null&&v<s[1])||(s[2]!=null&&v>s[2]))){
            if(++fastDef>maxDefForM23){overM23=true;break outerM23;}
            break;
          }
        }
      }
    }
  }
  const gcAll=(!overM23&&fastDef>=4)?calcGChart(R,r=>classify(r,st.specs,st),boards):null;
  extCore.gChart=gcAll;
  if(gcAll&&!gcAll.insufficient&&gcAll.yieldPct>=99&&gcAll.defectCount>=4&&gcAll.burstCount>=1&&gcAll.burstP<0.002){
    const burstBoards=[...new Set(gcAll.pts.filter(p=>p.burst).map(p=>p.board))];
    add({lv:"warn",cat:"高良率叢發",sig:{t:"gburst",boards:burstBoards},
      title:`高良率產線出現連續不良叢發（良率 ${f(gcAll.yieldPct,2)}%，叢發 ${gcAll.burstCount} 次）`,
      ents:burstBoards.map(b=>"b:"+b),score:2.4,
      rule_id:"M-23 G 圖不良叢發",rule_name:"高良率幾何間隔連續叢發檢定",metric:"全指標規格",
      boards:topList(burstBoards,10),subboard:subOf(R),group:"ALL",refdes:"全部元件",
      pads:`總焊墊 ${gcAll.totalPads}、不良 ${gcAll.defectCount}，平均間隔 ${f(gcAll.gMean,1)} 焊墊（首尾刪失 ${gcAll.censoredHead}／${gcAll.censoredTail} 焊墊未計入平均間隔，不良率以全量校正）`,
      observed:`檢出 ${gcAll.burstCount} 次連續不良叢發（校正後 p = ${gcAll.burstP<0.001?"<0.001":f(gcAll.burstP,4)}）`,
      limit:"高良率（≥ 99%）下連續不良叢發校正 p ≥ 0.002",z:"不適用",p:gcAll.burstP<0.001?"<0.001":f(gcAll.burstP,4),
      facts:[`整體良率 ${f(gcAll.yieldPct,2)}% 時，不良並非隨機分散，而是在 ${topList(burstBoards,10)} 集中連續發生`],
      cause:"局部鋼板堵孔、異物附著、單次印刷異常或特定連續焊墊脫模失效",conf:"高",
      action:"至「2 單項分析 → P′（每板不良率）」找出叢發的板號，再到「3 板與焊墊細節」看焊墊位置，檢查鋼板開孔清潔度",
      ev:null,go:{tab:"control"}});
  }
  // M-24 雙行程偏移背隙：快速預篩雙行程 X/Y 偏移皆 ≥ 15 筆後，以雙變量 Hotelling T² 檢定
  if(MS.includes("offx")&&MS.includes("offy")){
    let m24F=0,m24R=0;
    for(let i=0;i<R.length;i++){
      const r=R[i];
      if(r.offx==null||r.offy==null||!Number.isFinite(r.offx)||!Number.isFinite(r.offy))continue;
      const stN=_extStrokeNorm(r);
      if(stN==="F")m24F++;else if(stN==="R")m24R++;
      if(m24F>=15&&m24R>=15)break;
    }
    if(m24F>=15&&m24R>=15){
      const offRes=calcOffsetEllipse(R,st.specs,{coreOnly:true});
      extCore.offsetEllipse=offRes;
      if(offRes&&!offRes.insufficient&&offRes.strokeSplit&&offRes.strokeSplit.valid&&offRes.strokeSplit.p!=null){
        const spX=st.specs&&st.specs.offx,spY=st.specs&&st.specs.offy;
        const hwX=spX&&spX.usl!=null&&spX.lsl!=null?Math.abs(spX.usl-spX.lsl)/2:null;
        const hwY=spY&&spY.usl!=null&&spY.lsl!=null?Math.abs(spY.usl-spY.lsl)/2:null;
        const halfW=hwX&&hwY?Math.min(hwX,hwY):(hwX||hwY);
        const thr=halfW?Math.max(8,halfW*0.20):15;
        if(offRes.strokeSplit.p<0.005&&offRes.strokeSplit.backlashUm>=thr){
          const ss=offRes.strokeSplit;
          add({lv:"warn",cat:"對位偏移",sig:{t:"backlash"},
            title:`前／後行程二維偏移具顯著背隙（Δ = ${f(ss.backlashUm,1)} µm）`,
            ents:[],score:2.5,
            rule_id:"M-24 雙行程偏移背隙",rule_name:"雙變量 Hotelling T² 行程背隙檢定",metric:"X／Y 偏移",
            boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
            pads:`前行程 ${ss.fwd.n} 筆、後行程 ${ss.rev.n} 筆`,
            observed:`質心距離 ${f(ss.backlashUm,1)} µm（ΔX = ${f(ss.dx,1)} µm，ΔY = ${f(ss.dy,1)} µm，Hotelling T² = ${f(ss.t2,1)}，p = ${ss.p<0.001?"<0.001":f(ss.p,4)}）`,
            limit:`背隙 < ${f(thr,1)} µm 或雙變量檢定 p ≥ 0.005`,z:"不適用",p:ss.p<0.001?"<0.001":f(ss.p,4),
            facts:[`前行程質心 (${f(ss.fwd.mx,1)}, ${f(ss.fwd.my,1)}) µm 與後行程質心 (${f(ss.rev.mx,1)}, ${f(ss.rev.my,1)}) µm 顯著分離`],
            cause:"鋼板夾持鬆動、網框張力衰退、PCB 夾板背隙或刮刀前後行程機構偏移",conf:"高",
            action:"至「製程跡象 → 空間與偏移」檢視二維偏移靶心圖，檢查鋼板夾具與 PCB 支撐頂針",
            ev:null,go:{tab:"deep/spatial"}});
        }
      }
    }
  }
  // M-25 開孔方向效應（0° 平行 vs 90° 垂直刮刀）：快速預篩是否具開孔／焊墊長寬
  if(MS.includes("volume")){
    let hasDim=false;
    for(let i=0;i<R.length;i++){
      const r=R[i];
      if(padAxisDims(r)){hasDim=true;break;}
    }
    if(hasDim){
      // 不同元件群組的開孔尺寸與轉移率本來就不同，直接合併比較會把群組差異誤判成方向效應：
      // 只比較同一群組內兩種方向都有的焊墊，並先扣掉群組水準（兩方向平均的中點）
      const oriRows=orientationWithinGroups(R,"volume");
      const oriRes=calcApertureOrientation(oriRows.rows,"volume",st.sqDir==="X"?"X":"Y",{stencilUm:st.stencil||120});
      extCore.orientation=oriRes;
      if(oriRes&&!oriRes.insufficient&&!oriRes.singleAxisOnly&&oriRes.parallel.n>=20&&oriRes.perpendicular.n>=20&&oriRes.p!=null&&oriRes.p<0.005&&Math.abs(oriRes.diff)>=3&&Math.abs(oriRes.cohenD)>=0.4){
        const dirWord=oriRes.diff>0?"平行（0°）高於垂直（90°）":"垂直（90°）高於平行（0°）";
        add({lv:"warn",cat:"開孔方向",sig:{t:"orient",k:"volume"},
          title:`開孔方向效應顯著：${dirWord} ${f(Math.abs(oriRes.diff),1)}%`,
          ents:[],score:2.3,
          rule_id:"M-25 開孔方向效應",rule_name:"0° 平行 vs 90° 垂直刮刀 Welch t 檢定",metric:lab("volume"),
          boards:"全部板",subboard:subOf(R),group:"ALL",refdes:"全部元件",
          pads:`0° 平行 ${oriRes.parallel.n} 個焊墊、90° 垂直 ${oriRes.perpendicular.n} 個焊墊（來源：${oriRes.dimSource}）`,
          observed:`0° 平均 ${f(oriRes.parallel.mean,1)}%、90° 平均 ${f(oriRes.perpendicular.mean,1)}%（差值 ${oriRes.diff>=0?"+":""}${f(oriRes.diff,2)}%，Cohen's d = ${f(oriRes.cohenD,2)}，p = ${oriRes.p<0.001?"<0.001":f(oriRes.p,4)}）`,
          limit:"方向差值 < 3% 或 |d| < 0.4 或 p ≥ 0.005",z:"不適用",p:oriRes.p<0.001?"<0.001":f(oriRes.p,4),
          facts:[`刮刀沿 ${oriRes.sqDir} 軸印刷時，長軸平行與垂直開孔的體積轉移率出現顯著差異`,`只比較同一群組內兩種方向都有的焊墊（${topList(oriRows.groups,10)}），已扣除群組間差異；每個焊墊取各板平均`],
          cause:"刮刀刃口挖錫效應（scooping）、刮刀壓力或角度偏高、開孔長邊方向受印刷壓力不均",conf:"中",
          action:"至「製程跡象 → 變異與開孔」檢視開孔方向效應圖與面積比分層，調整刮刀角度／壓力或評估開孔寬度補償",
          ev:null,go:{tab:"deep/var"}});
      }
    }
  }
  Object.assign(C,{extCore})}
export { detectFeatures };
