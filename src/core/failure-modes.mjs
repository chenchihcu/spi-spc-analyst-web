/* core/failure-modes.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { areaRatio, geomAssumed, tP, wipeScan } from "./advanced.mjs";
import { f } from "./analyze.mjs";
import { fmtP } from "./num-fmt.mjs";
import { detrend, med, winsor } from "./issues.mjs";
import { hasSpatialXY, realXY, spatialXY } from "./spatial.mjs";
import { mean, padReps, pearson } from "./stats-base.mjs";
import { hasUsl, specTgtFallback } from "../domain/scope.mjs";
import { METRICS, S } from "../domain/state.mjs";
/* ============ 失效模式交叉比對 ============
   錫膏印刷的失效通常是多因素的：每個候選失效模式列出「支持」與「矛盾」的證據，證據分屬六個獨立面向
   （形狀＝體積／面積／高度的組合、時間＝板序、空間＝座標、設計＝開孔、對位、量測）。
   至少兩個面向支持且無矛盾才判「可能」；只有一個面向為「待確認」；同時有支持與矛盾為「證據矛盾」 */
const FM_DIMS=["形狀","時間","空間","設計","對位","量測"];
function failureModes(st,F,c){
  if(!st)st=S;
  if(!F)F=[];
  if(!c){
    const R=(st&&st.rows)||[];
    const boards=[...new Set(R.map(r=>r.board))];
    const groups=[...new Set(R.map(r=>r.group))];
    const MS=(st&&st.metrics)||["volume","area","height"];
    c={R,boards,groups,MS,MC:groups,nb:boards.length,boardMeans:{},idx:{},gIdx:{}};
  }
  const{R,boards,groups,MS,nb}=c,sg=t=>F.filter(x=>x.sig&&x.sig.t===t).map(x=>({...x.sig,id:x.id})),gRows=g=>(c.gIdx&&c.gIdx[g])||R.filter(r=>r.group===g);
  const tg=st.specs,has=k=>MS.includes(k),hasXY=R.some(hasSpatialXY),f1=v=>f(v,1),gmed=(g,k)=>{const v=gRows(g).filter(r=>r[k]!=null).map(r=>r[k]);return v.length?med(v):NaN};
  const ar={};for(const g of groups){const rs=padReps(gRows(g)).filter(r=>!geomAssumed(r,st));ar[g]=rs.length?Math.min(...rs.map(r=>areaRatio(r,st))):NaN}
  const lowAR=groups.filter(g=>ar[g]<.66),tightAR=groups.filter(g=>ar[g]<.75);
  const GM={};for(const g of groups)GM[g]={v:gmed(g,"volume"),a:gmed(g,"area"),h:gmed(g,"hpct"),n:gRows(g).length};
  const tv=specTgtFallback(tg.volume,100),ta=specTgtFallback(tg.area,100);
  // C4 坍塌外擴：面積 ≥ 110%、高度 ≤ 92% 厚度、體積在目標 ±10 內（錫量正常但攤開）
  const slump=groups.filter(g=>GM[g].a>=ta+10&&GM[g].h<=92&&Math.abs(GM[g].v-tv)<=10);
  // C3 堵孔：開孔緊（AR < 0.75）的群組，各板平均體積隨擦拭後片數下降（鋸齒）
  const N=Math.max(2,Math.round(st.wipe||5)),clog=[];
  if(nb>=2*N&&has("volume"))for(const g of tightAR){const bm=boards.map(b=>{const v=((c.idx[b]||{})[g]||[]).map(r=>r.volume).filter(v=>v!=null);return v.length?mean(v):NaN});if(bm.some(v=>!isFinite(v)))continue;
    const w=wipeScan(detrend(winsor(bm),N),N);if(w&&w.slope<0&&-w.slope*(N-1)>=5&&w.p<.01/Math.max(1,tightAR.length))clog.push({g,p:w.p,sl:w.slope,b:boards[w.ph]})}
  // 支撐／密合：焊墊體積殘差（扣群組平均）若與「鄰近其他元件群組焊墊」的殘差相關，代表偏差跟著位置走（局部縫隙、支撐不足、鋼板變形），
  // 而不是同一封裝內的設計差異（那種差異只會在同群組內重複，不會傳到旁邊的其他元件）
  let persist=null;
  if(hasXY&&has("volume")){const hasPadXY=R.some(realXY);const acc={};for(const r of R)if(r.volume!=null){const xy=hasPadXY?(realXY(r)?{x:r.x,y:r.y}:null):spatialXY(r);if(!xy)continue;const k=hasPadXY?r.pad:(r.comp||r.pad);const a=acc[k]||(acc[k]={g:r.group,x:xy.x,y:xy.y,s:0,n:0});a.s+=r.volume;a.n++}
    let P=Object.values(acc).map(a=>({g:a.g,x:a.x,y:a.y,m:a.s/a.n}));
    if(P.length>=30&&groups.length>=3){const gm={};for(const p of P){const q=gm[p.g]||(gm[p.g]={s:0,n:0});q.s+=p.m;q.n++}P.forEach(p=>p.res=p.m-gm[p.g].s/gm[p.g].n);
      if(P.length>500){const st2=Math.ceil(P.length/500);P=P.filter((_,i)=>i%st2===0)}
      const K=5,own=[],nbr=[];for(const p of P){const ds=[];for(const q of P)if(q.g!==p.g){const d=(q.x-p.x)**2+(q.y-p.y)**2;if(ds.length<K){ds.push([d,q.res]);ds.sort((a,b)=>a[0]-b[0])}else if(d<ds[K-1][0]){ds[K-1]=[d,q.res];ds.sort((a,b)=>a[0]-b[0])}}
        if(ds.length===K){own.push(p.res);nbr.push(mean(ds.map(x=>x[1])))}}
      if(own.length>=30){const r=pearson(own,nbr),t=r*Math.sqrt((own.length-2)/Math.max(1e-12,1-r*r));persist={r,p:tP(Math.abs(t),own.length-2),n:own.length}}}}
  const D=sg("drift"),W=sg("wipe"),SK=sg("stroke"),GR=sg("grad"),AL=sg("align"),LOC=sg("local"),BRD=sg("board"),SYS=sg("sys"),DFM=sg("dfm"),LTE=sg("lowte"),MSA=sg("msa"),FIG=sg("fig");
  const ids=a=>a.map(x=>x.id);
  // key：此失效模式的必要面向；沒有它，其他面向再多也只到「待確認」（避免共用的趨勢、梯度證據被重複計入其他模式）
  const modes=[];const M=(name,cause,ev,need,key,rules=[])=>{const sup=ev.filter(e=>e.s===1),con=ev.filter(e=>e.s===-1),dims=[...new Set(sup.map(e=>e.d))],hasKey=!key||dims.includes(key);
    const v=need?"資料不足":dims.length>=2?(con.length?"證據矛盾":hasKey?"可能":"待確認"):dims.length===1?(con.length?"證據矛盾":"待確認"):"未見跡象";
    modes.push({name,cause,verdict:v,dims,sup,con,need:need||null,key:key||null,rules,kbRules:rules})};
  const E=(d,s,txt,ref)=>({d,s,txt,ref:ref||[]});
  // 1 開孔設計
  {const ev=[];if(lowAR.length)ev.push(E("設計",1,`${lowAR.join("、")} 面積比 < 0.66（IPC-7525）`,ids(DFM)));
    const lowV=lowAR.filter(g=>GM[g].v<tv*.9);if(lowV.length)ev.push(E("形狀",1,`${lowV.join("、")} 體積中位 ${lowV.map(g=>f1(GM[g].v)).join("／")}%，低於目標 90%`,ids(SYS.filter(x=>lowV.includes(x.g)))));
    const okV=lowAR.filter(g=>GM[g].v>=tv*.95);if(okV.length)ev.push(E("形狀",-1,`${okV.join("、")} 面積比低但體積正常（${okV.map(g=>f1(GM[g].v)).join("／")}%）`));
    const lteAR=LTE.filter(x=>isFinite(x.ar));   // 焊墊尺寸未知的群組不能當成「面積比合格」的設計證據
    if(lteAR.length)ev.push(E("設計",1,`${lteAR.map(x=>x.g).join("、")} 面積比合格但轉移效率偏低（孔壁品質）`,ids(lteAR)));
    M("開孔設計（面積比／寬厚比不足）","開孔過小或鋼板過厚，脫模不完全",ev,groups.every(g=>!isFinite(ar[g]))?"缺焊墊尺寸，無法計算面積比":null,"設計",["R016","R026"])}
  // 2 堵孔
  {const ev=[],lteG=LTE.map(x=>x.g).filter(g=>!tightAR.includes(g)),cand=[...tightAR,...lteG];if(tightAR.length)ev.push(E("設計",1,`${tightAR.join("、")} 面積比 < 0.75，屬易堵孔開孔`));
    if(lteG.length)ev.push(E("設計",1,`${lteG.join("、")} 轉移效率偏低（孔壁殘留傾向）`,ids(LTE)));
    if(clog.length)ev.push(E("時間",1,`${clog.map(x=>`${x.g} 擦拭後體積逐片下降 ${f(x.sl,2)}%/片（p ${fmtP(x.p)}）`).join("；")}`));
    const lc=LOC.filter(x=>x.low&&cand.includes(x.g));if(lc.length)ev.push(E("形狀",1,`${lc.map(x=>x.b+" "+x.g).join("、")} 局部體積／面積偏低`,ids(lc)));
    const hiT=tightAR.filter(g=>GM[g].v>=tv);if(tightAR.length&&hiT.length===tightAR.length)ev.push(E("形狀",-1,"易堵孔群組體積中位數皆達目標以上"));
    M("開孔堵塞（Clogging）","細間距開孔孔壁殘錫累積，擦拭後逐片少錫",ev,!has("volume")?"缺體積欄位":null,null,["R001","R024"])}
  // 3 擦拭不足／底面污染
  {const ev=[],wa=W.filter(x=>(x.k==="area"||x.k==="volume")&&x.sl>0),wd=W.filter(x=>x.k==="area"&&x.sl<0);
    if(wa.length)ev.push(E("時間",1,`擦拭後${wa.map(x=>METRICS[x.k].short).join("、")}逐片上升`,ids(wa)));
    if(wa.some(x=>x.k==="area")&&!W.some(x=>x.k==="hpct"&&x.sl>0))ev.push(E("形狀",1,"面積隨擦拭後片數增加、高度未增加：錫膏在鋼板底面外擴，而非錫量增加"));if(wd.length)ev.push(E("時間",-1,"擦拭後面積逐片下降（與底面殘錫外擴相反）",ids(wd)));
    const brg=R.filter(r=>tg.area&&hasUsl(tg.area)&&r.area!=null&&r.area>tg.area.usl).length/Math.max(1,R.filter(r=>r.area!=null).length);
    if(has("area")&&brg>.005)ev.push(E("形狀",1,`面積超上限（連錫風險）比例 ${f(brg*100,2)}%`));
    M("擦拭不足／鋼板底面污染","底面殘錫使錫膏外擴、連錫風險隨片數升高",ev,nb<2*N?`板數少於 2 個擦拭週期（${2*N} 片）`:null,"時間",["R008","R021"])}
  // 4 密合不良／支撐
  {const ev=[];if(persist&&persist.r>=.3&&persist.p<.001)ev.push(E("空間",1,`焊墊體積偏差與鄰近其他元件的偏差相關 r = ${f(persist.r,2)}（${persist.n} 個焊墊）：偏差跟著板上位置走`));
    else if(persist&&persist.r<.1)ev.push(E("空間",-1,`焊墊偏差與鄰近其他元件無關（r = ${f(persist.r,2)}），屬各封裝自身差異`));
    if(FIG.length)ev.push(E("空間",1,"拼板子板位置效應",ids(FIG)));
    const lh=LOC.filter(x=>x.high&&!x.off);if(lh.length)ev.push(E("形狀",1,`${lh.slice(0,4).map(x=>x.b+" "+x.g).join("、")}${lh.length>4?" 等 "+lh.length+" 處":""} 局部體積／面積偏高（溢錫）`,ids(lh)));
    M("鋼板密合不良／PCB 支撐不足","局部縫隙使錫膏溢出、位置固定重複",ev,!hasXY?"缺座標，無法做空間分析":null,"空間",["R015","R022","R028"])}
  // 5 錫膏過多
  {const ev=[],hv=groups.filter(g=>GM[g].v>tv+10&&GM[g].a>ta+5);if(hv.length)ev.push(E("形狀",1,`${hv.join("、")} 體積與面積皆高於目標（體積 ${hv.map(g=>f1(GM[g].v)).join("／")}%）`));
    const du=D.filter(x=>x.k==="volume"&&x.dir>0);if(du.length)ev.push(E("時間",1,`體積自 ${du[0].b} 起上升`,ids(du)));
    const dd=D.filter(x=>x.k==="volume"&&x.dir<0);if(dd.length)ev.push(E("時間",-1,"體積呈下降趨勢",ids(dd)));
    M("錫膏過多（開孔過大／鋼板過厚）","整體錫量偏高，連錫風險",ev,!has("volume")?"缺體積欄位":null,"形狀",["R023"])}
  // 6 坍塌外擴（C4）
  {const ev=[];if(slump.length)ev.push(E("形狀",1,`${slump.join("、")} 面積 ≥ ${ta+10}%、高度 ≤ 92% 厚度、體積正常：錫膏攤開`));
    const da=D.filter(x=>x.k==="area"&&x.dir>0),dh=D.filter(x=>x.k==="hpct"&&x.dir<0);if(da.length||dh.length)ev.push(E("時間",1,`隨板序${da.length?"面積上升":""}${da.length&&dh.length?"、":""}${dh.length?"高度下降":""}（錫膏吸濕／回溫過久）`,ids([...da,...dh])));
    const hh=groups.filter(g=>GM[g].h>=105&&GM[g].a>=ta+10);if(hh.length)ev.push(E("形狀",-1,`${hh.join("、")} 面積大但高度也高，屬錫量多而非坍塌`));
    M("錫膏坍塌外擴（Slump）","黏度下降、吸濕或溫度過高使錫膏攤開",ev,!(has("area")&&has("hpct"))?"缺面積或高度欄位":null,"形狀",["R010","R019"])}
  // 7 刮刀方向
  {const ev=[];if(SK.length)ev.push(E("時間",1,`前後刮刀行程差異（${SK.map(x=>METRICS[x.k].short).join("、")}）`,ids(SK)));
    const ga=GR.filter(x=>x.along),gx=GR.filter(x=>!x.along&&x.k!=="offx"&&x.k!=="offy");if(ga.length)ev.push(E("空間",1,`沿刮刀行程（${st.sqDir||"Y"} 向）有梯度：錫膏滾動量沿行程變化`,ids(ga)));
    if(gx.length)ev.push(E("空間",1,`垂直刮刀行程有梯度（${gx.map(x=>METRICS[x.k].short).join("、")}）：刮刀兩端壓力不均或平行度`,ids(gx)));
    M("刮刀（壓力／角度／磨耗）","前後刮刀不一致或沿行程錫膏滾動不均",ev,nb<6?"板數太少":null,null,["R004","R005","R006","R007"])}
  // 8 錫膏老化／漂移
  {const ev=[],dv=D.filter(x=>x.k==="volume"||x.k==="hpct");if(dv.length)ev.push(E("時間",1,`${dv.map(x=>`${METRICS[x.k].short}自 ${x.b} 起${x.dir>0?"上升":"下降"}`).join("；")}`,ids(dv)));
    const dirs=[...new Set(dv.map(x=>x.dir))];if(dv.length>=2&&dirs.length===1)ev.push(E("形狀",1,"體積與高度同向漂移（錫膏流變性改變）"));else if(dirs.length>1)ev.push(E("形狀",-1,"體積與高度漂移方向相反"));
    M("錫膏老化／黏度漂移","錫膏乾化、滾動量變化或補錫時點",ev,nb<8?"板數少於 8 片":null,"時間",["R002","R003","R009","R011","R012"])}
  // 9 對位平移
  {const ev=[],tr=AL.filter(x=>x.ty==="tr");if(tr.length)ev.push(E("對位",1,`整板平移：${tr[0].bs.join("、")}`,ids(tr)));
    const ob=BRD.filter(x=>x.off);if(ob.length)ev.push(E("時間",1,`單板突發偏移：${ob.map(x=>x.b).join("、")}`,ids(ob)));
    const sh=tr.length?LOC.concat(BRD).filter(x=>tr[0].bs.includes(x.b)&&!x.off&&x.nd):[];if(sh.length)ev.push(E("形狀",1,"偏移板同時有錫量／面積異常與不良",ids(sh)));
    M("對位平移","印刷機對位補償或 Mark 點辨識誤差",ev,!(has("offx")&&has("offy"))?"缺 X／Y 偏移欄位":null,"對位",["R013","R014","R018"])}
  // 10 旋轉／伸縮
  {const ev=[],rs=AL.filter(x=>x.ty==="ro"||x.ty==="sc");if(rs.length)ev.push(E("對位",1,rs.map(x=>`${x.ty==="ro"?"旋轉":"伸縮"}：${x.bs.join("、")}`).join("；"),ids(rs)));
    const dO=D.filter(x=>x.k==="offx"||x.k==="offy");if(dO.length)ev.push(E("時間",1,"偏移量隨板序漂移",ids(dO)));
    const gO=GR.filter(x=>x.k==="offx"||x.k==="offy");if(gO.length)ev.push(E("空間",1,"偏移量隨座標變化",ids(gO)));
    M("旋轉／伸縮（PCB 漲縮、鋼板張力）","夾持不正、鋼板張力不足或 PCB 批次漲縮",ev,!(has("offx")&&has("offy")&&hasXY)?"缺偏移或座標欄位":null,"對位",["R017","R025","R029"])}
  // 11 鋼板厚度／磨耗
  {const ev=[],hs=groups.filter(g=>isFinite(GM[g].h)),lo=hs.filter(g=>GM[g].h<90),hi=hs.filter(g=>GM[g].h>110);
    if(hs.length&&(lo.length>=hs.length*.7||hi.length>=hs.length*.7))ev.push(E("形狀",1,`${lo.length>=hi.length?lo.length:hi.length}/${hs.length} 個群組高度中位 ${lo.length>=hi.length?"< 90%":"> 110%"} 鋼板厚度`));
    const gh=GR.filter(x=>x.k==="hpct");if(gh.length)ev.push(E("空間",1,"高度有空間梯度",ids(gh)));
    const dh=D.filter(x=>x.k==="hpct");if(dh.length)ev.push(E("時間",1,"高度隨板序漂移",ids(dh)));
    M("鋼板厚度不符／磨耗","實際厚度與設定不同、局部磨耗或階梯區設定錯誤",ev,!has("hpct")?"缺高度欄位":null,"形狀",["R027","R030"])}
  // 12 量測假象
  {const ev=[];if(MSA.length)ev.push(E("量測",1,`體積與高度×面積組內相關 r = ${f(MSA[0].r,2)}`,ids(MSA)));
    else if(c.MC&&!c.MC.derived)ev.push(E("量測",-1,`體積與高度×面積組內相關 r = ${f(c.MC.rW,2)}，三項量測互相吻合`));
    const allM=BRD.filter(x=>x.ks.length>=3);if(allM.length)ev.push(E("時間",1,`${allM.map(x=>x.b).join("、")} 多個量測項目同時整板偏移（基準面／翹曲）`,ids(allM)));
    M("量測假象（基準面、翹曲、程式設定）","SPI 基準面校正、PCB 翹曲或程式厚度設定",ev,c.MC&&c.MC.derived&&!BRD.length?"機台體積由面積×高度計算，無法以內部一致性檢驗；請以 GR&R 評估":null,"量測",["R014","R020","R022"])}
  const ord={"可能":0,"證據矛盾":1,"待確認":2,"未見跡象":3,"資料不足":4};
  return modes.sort((a,b)=>ord[a.verdict]-ord[b.verdict]||b.dims.length-a.dims.length)}
export { FM_DIMS, failureModes };
