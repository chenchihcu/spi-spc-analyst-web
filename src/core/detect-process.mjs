/* core/detect-process.mjs：問題偵測——空間梯度、刮刀與對位、設計與量測 */
import { PENDING_VERIFY_LABEL } from "../../lib/windows-parity.mjs";
import { tP, welch, wipeScan, geomAssumed, areaRatio, aspectRatio, maxThkForAR, msaCheck } from "./advanced.mjs";
import { f } from "./analyze.mjs";
import { fmtP } from "./num-fmt.mjs";
import { mean, pearson, padReps } from "./stats-base.mjs";
import { hasAnySpec, fmtSpecSpan, specTgtFallback } from "../domain/scope.mjs";
import { padThk } from "../domain/state.mjs";
import { winsor, detrend } from "./issues-stats.mjs";
import { strokeCalP, wipeCalP, CAL_B } from "./issues-scan.mjs";

/* 階段 6：空間梯度 */
function detectGradient(C){
  const{st,MS,isOff,R,groups,add,lab,subOf,topList,sgn,u,ACT,evBars}=C;
  // 4. 空間梯度：扣除元件群組差異後，焊墊平均與座標的相關
  for(const k of MS.filter(k=>!isOff(k))){const pads={};R.filter(r=>r[k]!=null&&r.x!=null&&!r.gridPos).forEach(r=>(pads[r.pad]=pads[r.pad]||{r,v:[]}).v.push(r[k]));
    const P=Object.values(pads).map(p=>({pad:p.r.pad,r:p.r,x:p.r.x,y:p.r.y,g:p.r.group,m:mean(p.v)}));if(P.length<12)continue;
    const gm={},gx={},gy={};groups.forEach(g=>{const q=P.filter(p=>p.g===g);if(q.length){gm[g]=mean(q.map(p=>p.m));gx[g]=mean(q.map(p=>p.x));gy[g]=mean(q.map(p=>p.y))}});
    P.forEach(p=>{p.res=p.m-gm[p.g];p.cx=p.x-gx[p.g];p.cy=p.y-gy[p.g]});   // 群組內置中：取群組內的位置效應（偏相關）
    const df=P.length-Object.keys(gm).length-1;
    if(df<=0)continue;
    for(const ax of ["x","y"]){const xs=P.map(p=>ax==="x"?p.cx:p.cy),ys=P.map(p=>p.res),r=pearson(xs,ys);if(!isFinite(r))continue;
      const tt=r*Math.sqrt(df/Math.max(1e-12,1-r*r)),p=tP(Math.abs(tt),df);if(!(Math.abs(r)>=.3&&p<.001))continue;
      const mx=mean(xs),my=mean(ys);let sxy=0,sxx=0;xs.forEach((x,i)=>{sxy+=(x-mx)*(ys[i]-my);sxx+=(x-mx)**2});const sl=sxy/sxx,rg=Math.max(...xs)-Math.min(...xs);
      add({lv:"warn",cat:"空間分布",sig:{t:"grad",k,ax,sl,along:ax===(st.sqDir==="X"?"x":"y")},title:`${lab(k)}沿 ${ax.toUpperCase()} 方向有梯度（${ax==="x"?(sl<0?"左高右低":"左低右高"):(sl<0?"下高上低":"下低上高")}）`,ents:["s:"+ax],score:2+Math.abs(r)*2,
        rule_id:"空間偏相關 |r|≥0.30 且 p<0.001",rule_name:"扣除元件群組平均後焊墊殘差與座標之 Pearson 相關檢定（自由度 N−群組數−1）",metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${P.length} 個真實座標位置）`,
        observed:`斜率 ${sgn(sl)}${f(sl,3)} ${u(k)}/mm（跨距 ${f(rg,0)} mm 約變化 ${f(Math.abs(sl*rg),1)} ${u(k)}）`,
        limit:"|r| ≥ 0.30 且 p < 0.001",z:`r = ${f(r,2)}（t = ${f(tt,2)}，df = ${df}）`,p:p<.001?"< 0.001":f(p,4),
        facts:[`扣除 ${Object.keys(gm).length} 個元件群組效果後（全部板／全部焊墊），${lab(k)}與 ${ax.toUpperCase()} 座標相關 r = ${f(r,2)}（t = ${f(tt,2)}，df = ${df}，p ${p<.001?"< 0.001":"= "+f(p,3)}，門檻 |r| ≥ 0.30）`,`板面 ${f(rg,0)} mm 範圍內變化約 ${f(Math.abs(sl*rg),1)} ${u(k)}`],
        cause:ax===(st.sqDir==="X"?"x":"y")?`沿刮刀行程方向（${(st.sqDir||"Y")} 向）：錫膏滾動量沿行程變化、刮刀速度／壓力不穩、脫模不平行或支撐不平`:`垂直刮刀行程方向：刮刀兩端壓力不均或平行度偏差、刮刀刃口局部磨耗、PCB 支撐不平`,conf:"中",action:ACT.grad,ev:(()=>{const raw=P.map(p=>p[ax]),lo=Math.min(...raw),hi=Math.max(...raw),nbin=6,w=(hi-lo)/nbin||1,L=[],V=[];for(let i=0;i<nbin;i++){const q=P.filter(p=>p[ax]>=lo+i*w&&(i===nbin-1?p[ax]<=hi:p[ax]<lo+(i+1)*w));L.push(`${ax.toUpperCase()} ${f(lo+i*w,0)}–${f(lo+(i+1)*w,0)}`);V.push(q.length?mean(q.map(p=>p.res)):NaN)}return evBars(`沿 ${ax.toUpperCase()} 座標的偏差（扣除群組平均）`,L,V,[],u(k),[0])})(),go:{tab:"cross",metric:k,group:"ALL"}})}}}

/* 階段 7：刮刀與對位 */
function detectStrokeAlign(C){
  const{st,MS,isOff,boardMeans,nb,SK,figs,lab,add,subOf,R,topList,groups,nPads,u,ACT,evBars,sgn,boards,fmtBoards,boardRows,dOf,evSeries,al,tr,ro,sc}=C;
  // 5. 刮刀前後（優先讀方向欄位，無則依板序奇偶推定，D-61、D-64）/ 6. 擦拭週期（板平均先縮尾，參數式自助法校準，D-64）
  const N=Math.max(2,Math.round(st.wipe||5)),mShape=MS.filter(k=>!isOff(k)),aB=.05/Math.max(1,mShape.length)/4;
  for(const k of mShape){const raw=boardMeans(k);if(nb<8||raw.some(v=>!isFinite(v)))continue;const bm=winsor(raw);
    const rs2=detrend(bm,4),n0=SK.cls.filter(c=>c===0).length,n1=SK.cls.filter(c=>c===1).length;
    const t=SK.insufficient||(!SK.fromField&&figs.length>=2)?null:welch(rs2.filter((_,i)=>SK.cls[i]===0),rs2.filter((_,i)=>SK.cls[i]===1));
    const calS=t&&t.p<0.1?strokeCalP(bm,SK.cls):null,pCal=calS&&isFinite(calS.p)?calS.p:(t?t.p:NaN);
    if(t&&isFinite(pCal)&&pCal<aB){
      // D-61：沒有方向欄位（SK.fromField===false）時，最高只到資訊，標題加「（方向為推定）」，不影響 6.1 整體判定
      const lv=!SK.fromField?"info":(pCal<aB/5?"warn":"info");
      const title=`${lab(k)}在${SK.label[0]}／${SK.label[1]}行程有差異${SK.fromField?"":"（方向為推定）"}`;
      add({lv,cat:"刮刀方向",sig:{t:"stroke",k,d:t.ma-t.mb,fromField:SK.fromField},title,ents:["s:stroke"],score:1.5+(pCal<.01?1:0),
        rule_id:"刮刀方向檢定（D-64 迴歸校準）",rule_name:`${nb} 片板平均扣除趨勢後 ${SK.label[0]} ${n0} 片 vs ${SK.label[1]} ${n1} 片（OLS 二次趨勢＋奇偶指標校準）`,metric:lab(k),
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
        observed:`${SK.label[0]}比${SK.label[1]}${t.ma-t.mb>0?"高":"低"} ${f(Math.abs(t.ma-t.mb),2)} ${u(k)}`,
        limit:`校準後 p < ${f(aB,5)}（M=${mShape.length} 項目門檻）`,
        z:`Welch t = ${f(t.t,2)}；迴歸 t = ${calS&&isFinite(calS.t)?f(-calS.t,2):"—"}`,   // strokeCalP 以 cls=1 為指標，取負號使方向與 Welch（cls0 − cls1）一致
        p:`名目 p ${fmtP(t.p)}；校正後 p ${fmtP(pCal)}`,
        facts:[
          `${nb} 片板的板平均（全部焊墊），扣除 4 片移動平均趨勢後，${SK.label[0]} ${n0} 片 vs ${SK.label[1]} ${n1} 片，Welch t：${SK.label[0]}比${SK.label[1]}${t.ma-t.mb>0?"高":"低"} ${f(Math.abs(t.ma-t.mb),2)} ${u(k)}（名目 p ${fmtP(t.p)}，校正後 p ${fmtP(pCal)}，Bonferroni 門檻 α = ${f(aB,5)}，效應量 Cohen's d = ${isFinite(t.d)?f(t.d,2):(t.d>0?"∞":"−∞")}）`,
          SK.fromField?"行程方向取自資料欄位":"資料沒有刮刀方向欄，依板序奇偶推定；請在匯入時對應方向欄或在「錫膏印刷規格設定」指定印刷方式"
        ],
        cause:"前後刮刀壓力、角度或磨耗不一致",conf:SK.fromField?"中":"低",action:ACT.stroke,ev:evBars(`刮刀方向平均${lab(k)}`,SK.label,[mean(bm.filter((_,i)=>SK.cls[i]===0)),mean(bm.filter((_,i)=>SK.cls[i]===1))],[],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}
    const rw=detrend(bm,N),WS=wipeScan(rw,N);if(!WS||WS.p>0.2)continue;const{r,p:pBonf,p0,ph,slope:sl}=WS,pos=WS.pos;
    const pWipe=wipeCalP(bm,N);if(!(isFinite(pWipe)&&pWipe<aB))continue;
    add({lv:pWipe<aB/5?"warn":"info",cat:"擦拭週期",sig:{t:"wipe",k,sl,ph},title:`${lab(k)}隨擦拭後片數${sl>0?"上升":"下降"}（每 ${N} 片擦拭）`,ents:["s:wipe"],score:1.5+(pWipe<.01?1:0),
      rule_id:"擦拭週期檢定（D-64 自助法校準）",rule_name:`板平均縮尾去趨勢後對 ${N} 個擦拭起點取最大 |r|（參數式自助法 B=${CAL_B} 校準）`,metric:lab(k),
      boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`每多印 1 片變化 ${sgn(sl)}${f(sl,2)} ${u(k)}（r = ${f(r,2)}）`,
      limit:`校準後 p < ${f(aB,5)}（每 ${N} 片週期）`,
      z:`r = ${f(r,2)}`,p:`名目 p ${fmtP(p0!=null?p0:pBonf/N)}；校正後 p ${fmtP(pWipe)}`,
      facts:[`扣除長期趨勢後（全部板／全部焊墊），每多印 1 片變化 ${sgn(sl)}${f(sl,2)} ${u(k)}，r = ${f(r,2)}（名目 p ${fmtP(p0!=null?p0:pBonf/N)}，校正後 p ${fmtP(pWipe)}，參數式自助法 B = ${CAL_B} 校準 ${N} 種擦拭起點）`,`擦拭間隔依「錫膏印刷規格設定」（目前每 ${N} 片）；推定擦拭後第 1 片為 ${boards[ph]}${ph?"（前 "+ph+" 片屬上一個週期）":""}，請對照印刷機擦拭紀錄`],
      cause:k==="area"&&sl>0?"鋼板底面殘錫逐片累積使錫膏外擴（連錫風險上升）；可縮短擦拭間隔或改濕擦／真空擦":"孔壁殘留逐片累積影響脫模",conf:"中",action:ACT.wipe,ev:evBars(`擦拭後第 n 片平均${lab(k)}`,Array.from({length:N},(_,i)=>`第 ${i+1} 片`),Array.from({length:N},(_,i)=>{const v=bm.filter((_,j)=>pos[j]===i);return v.length?mean(v):NaN}),[],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}

  // 7. 對位：平移 / 旋轉 / 伸縮
  const addAl=(arr,title,fact,cause,vf,vt,ty,rId,rName,limTxt,actTxt)=>{if(!arr.length)return;
    const bIdxs=arr.map(x=>boards.indexOf(x.b)).filter(i=>i>=0),bStr=fmtBoards(bIdxs),aRs=arr.flatMap(x=>boardRows(x.b));
    const maxV=Math.max(...arr.map(x=>vf(x.a))),spOx=st.specs.offx,spStr=spOx&&hasAnySpec(spOx)?`（偏移規格 ${fmtSpecSpan(spOx,0)} µm）`:"";
    add({lv:arr.length>1||arr.some(x=>dOf(x.b))?"ng":"warn",cat:"對位",sig:{t:"align",ty,bs:arr.map(x=>x.b)},title,ents:arr.map(x=>"b:"+x.b),score:2.5+arr.length*.3,
      rule_id:rId,rule_name:rName,metric:"X 偏移; Y 偏移",
      boards:bStr,subboard:subOf(aRs),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:topList(arr.map(fact),6),limit:limTxt+spStr,z:`最大 ${f(maxV,1)} µm`,p:"不適用（最小平方法幾何擬合）",
      facts:arr.slice(0,6).map(x=>`${fact(x)}（界限：${limTxt}，全部焊墊）`),cause,conf:"中",action:actTxt,
      ev:evSeries("offx",null,arr.map(x=>x.b),vt,boards.map(b=>{const a=al.find(x=>x.b===b);return a?vf(a.a):NaN})),go:{tab:"adv",board:arr[0].b}})};
  const alTitle=(arr,suffix)=>`${arr.slice(0,5).map(x=>x.b).join("、")}${arr.length>5?` 等 ${arr.length} 片板`:""} ${suffix}`;
  addAl(tr,alTitle(tr,"整板平移"),x=>`${x.b}：平移 X ${f(x.a.tx,1)}、Y ${f(x.a.ty,1)} µm（擬合殘差 ${f(x.a.resid,1)} µm）`,"印刷機對位補償或 Mark 點辨識誤差",a=>Math.hypot(a.tx,a.ty),"各板整板平移量 µm","tr","對位分解：平移 >25 µm","剛體對位最小平方法分解（|tx| 或 |ty| > 25 µm）","|tx| 或 |ty| ≤ 25 µm",ACT.align_tr);
  addAl(ro,alTitle(ro,"旋轉偏移"),x=>`${x.b}：旋轉 ${f(x.a.thDeg,3)}°，板邊位移約 ${f(x.a.rotEdge,0)} µm`,"PCB 定位銷／夾持不正或 Mark 點辨識誤差",a=>a.rotEdge,"各板旋轉造成的板邊位移 µm","ro","對位分解：旋轉板邊位移 >20 µm","剛體對位最小平方法分解（旋轉板邊位移 |θ|·R > 20 µm）","旋轉板邊位移 ≤ 20 µm",ACT.align_ro);
  addAl(sc,alTitle(sc,"伸縮（漲縮）"),x=>`${x.b}：伸縮 X ${f(x.a.ex*1000,0)} / Y ${f(x.a.ey*1000,0)} ppm，板邊約 ${f(x.a.strEdge,0)} µm`,"鋼板張力不足或 PCB 批次漲縮，需鋼板補償",a=>a.strEdge,"各板伸縮造成的板邊位移 µm","sc","對位分解：伸縮板邊位移 >20 µm","剛體對位最小平方法分解（伸縮板邊位移 max(|ex|,|ey|)·R > 20 µm）","伸縮板邊位移 ≤ 20 µm",ACT.align_sc);}

/* 階段 8：設計與量測 */
function detectDesignMsa(C){
  const{st,groups,gIdx,add,subOf,refOf,topList,ACT,evBars,R,padPos}=C;
  // 8. 設計（DFM）：面積比、寬厚比、轉移效率
  for(const g of groups){const grs=gIdx[g]||[],rsAll=padReps(grs);if(!rsAll.length)continue;
    // 只用有真實尺寸（CSV 開孔、群組指定尺寸或資料焊墊尺寸）的焊墊算幾何；全為估算時面積比無法判定（NaN）
    const rs=rsAll.filter(r=>!geomAssumed(r,st)),geo=rs.length>0;
    const ar=geo?Math.min(...rs.map(r=>areaRatio(r,st))):NaN,asp=geo?Math.min(...rs.map(r=>aspectRatio(r,st))):NaN,tmax=geo?Math.min(...rs.map(r=>maxThkForAR(r,st))):NaN,thk=Math.max(...rsAll.map(r=>padThk(r,st)));
    const tv=grs.filter(r=>r.volume!=null).map(r=>r.volume),te=tv.length?mean(tv):NaN,vt=specTgtFallback(st.specs.volume,100),dimNote=geo&&rs.length<rsAll.length?"（尺寸未知的焊墊已排除）":"";
    const worstPads=geo?[...rs].sort((a,b)=>areaRatio(a,st)-areaRatio(b,st)):rsAll;
    if(!geo){if(isFinite(te)&&te<vt*.9)add({lv:"warn",cat:"設計 DFM",sig:{t:"lowte",g,ar,te},title:`${g} 轉移效率偏低（${f(te,1)}%，焊墊尺寸未知，面積比無法判定）`,ents:["g:"+g],score:2.5,
      rule_id:"轉移效率 <90% 目標",rule_name:"群組平均體積轉移效率 < 0.90 × 目標值（缺焊墊尺寸，未判定面積比）",metric:"體積",
      boards:"全部板",subboard:subOf(rsAll),group:g,refdes:refOf(rsAll),pads:topList(rsAll.map(padPos),10),
      observed:`平均轉移效率 ${f(te,1)}%（面積比：${PENDING_VERIFY_LABEL}，缺焊墊尺寸）`,limit:`目標 ${vt}%（門檻 ≥ ${f(vt*.9,1)}%）`,z:"不適用（群組平均效率）",p:"不適用（群組平均效率）",
      facts:[`全部板（${g} 焊墊 ${rsAll.slice(0,5).map(padPos).join("、")}${rsAll.length>5?` 等 ${rsAll.length} 個`:""}）：平均轉移效率 ${f(te,1)}%（目標 ${vt}%，門檻 ${f(vt*.9,1)}%）`,`資料沒有焊墊／開孔尺寸，面積比與最大可用厚度無法計算；請在「載入資料 → 鋼板設定」填寫指定 L × W 後再判讀，目前鋼板 ${thk} µm`],
      cause:"面積比未知，無法區分開孔幾何（面積比不足）或非幾何因素（孔壁粗糙、錫膏粒徑、開孔殘留）",conf:"低",action:ACT.lowte,go:{tab:"dfm",group:"ALL",metric:"volume"}});
      continue}
    if(ar<.66||asp<1.5)add({lv:"ng",cat:"設計 DFM",sig:{t:"dfm",g,ar,asp,te},title:`${g} 開孔設計不符 IPC-7525（${ar<.66?"面積比 "+f(ar,2):"寬厚比 "+f(asp,2)}）`,ents:["g:"+g],score:4,
      rule_id:"IPC-7525 開孔幾何（AR<0.66 或 AspR<1.5）",rule_name:"面積比 AR = L·W/(2(L+W)t) ≥ 0.66 且寬厚比 W/t ≥ 1.5",metric:"體積; 面積",
      boards:"全部板",subboard:subOf(rs),group:g,refdes:refOf(rs),pads:topList(worstPads.map(padPos),10),
      observed:`最小面積比 ${f(ar,2)}、寬厚比 ${f(asp,2)}（目前鋼板 ${thk} µm）`,limit:"IPC-7525 面積比 ≥ 0.66、寬厚比 ≥ 1.5",z:"不適用（幾何設計規則）",p:"不適用（幾何設計規則）",
      facts:[`全部板（${g} 代表焊墊 ${worstPads.slice(0,5).map(padPos).join("、")}${worstPads.length>5?` 等 ${worstPads.length} 個`:""}）：最小面積比 ${f(ar,2)}（建議 ≥ 0.66）、寬厚比 ${f(asp,2)}（建議 ≥ 1.5）${dimNote}`,`目前鋼板 ${thk} µm；要達 AR 0.66 需 ≤ ${f(tmax,0)} µm`],cause:"設計因素：開孔過小或鋼板過厚，錫膏脫模困難",conf:"高",action:ACT.dfm,ev:evBars("各元件群組最小面積比",groups,groups.map(x=>{const q=padReps(gIdx[x]||[]).filter(r=>!geomAssumed(r,st));return q.length?Math.min(...q.map(r=>areaRatio(r,st))):NaN}),[groups.indexOf(g)],"",[.66]),go:{tab:"dfm",group:"ALL"}});
    else if(isFinite(te)&&te<vt*.9)add({lv:"warn",cat:"設計 DFM",sig:{t:"lowte",g,ar,te},title:`${g} 面積比合格但轉移效率偏低（${f(te,1)}%）`,ents:["g:"+g],score:2.5,
      rule_id:"轉移效率 <90% 目標（AR≥0.66）",rule_name:"面積比 ≥ 0.66 且群組平均體積轉移效率 < 0.90 × 目標值",metric:"體積",
      boards:"全部板",subboard:subOf(rs),group:g,refdes:refOf(rs),pads:topList(worstPads.map(padPos),10),
      observed:`平均轉移效率 ${f(te,1)}%（最小面積比 ${f(ar,2)}）`,limit:`目標 ${vt}%（門檻 ≥ ${f(vt*.9,1)}%）`,z:"不適用（群組平均效率）",p:"不適用（群組平均效率）",
      facts:[`全部板（${g} 焊墊 ${worstPads.slice(0,5).map(padPos).join("、")}${worstPads.length>5?` 等 ${worstPads.length} 個`:""}）：平均轉移效率 ${f(te,1)}%（目標 ${vt}%，門檻 ${f(vt*.9,1)}%），最小面積比 ${f(ar,2)}${dimNote}`,`AR 0.66 下最大可用厚度 ${f(tmax,0)} µm，目前 ${thk} µm`],
      cause:"非幾何因素：孔壁粗糙（未拋光或未塗層）、錫膏粒徑過大、開孔角落殘留；可評估奈米塗層、電鑄鋼板或 Type 4/5 錫膏",conf:"中",action:ACT.lowte,ev:evBars("各元件群組平均轉移效率",groups,groups.map(x=>{const v=(gIdx[x]||[]).filter(r=>r.volume!=null).map(r=>r.volume);return v.length?mean(v):NaN}),[groups.indexOf(g)],"%",[vt]),go:{tab:"dfm",group:"ALL",metric:"volume"}})}

  // 9. 量測一致性（N7-5：寫「全部板／全部焊墊」並附體積÷預測值偏離最大的 5 個焊墊）
  const MC=msaCheck(R,st);
  if(MC&&!MC.derived){const r=MC.rW;
    if(r<.75){
      const hv=R.filter(x=>x.height!=null&&x.area!=null&&x.volume!=null&&x.area>0&&x.height>0);
      const devList=hv.map(x=>{const pr=x.area*x.height/padThk(x,st),rt=x.volume/pr;return{r:x,pr,rt,dev:Math.abs(rt-MC.med)}}).sort((a,b)=>b.dev-a.dev);
      const top5=[];const seenP=new Set();for(const d of devList){const p=padPos(d.r);if(!seenP.has(p)){seenP.add(p);top5.push(d);if(top5.length>=5)break}}
      const top5Txt=top5.map(d=>`${d.r.board}/${d.r.pad}（實測 ${f(d.r.volume,1)}% vs 預測 ${f(d.pr,1)}%，比值 ${f(d.rt,2)}）`).join("、");
      add({lv:"warn",cat:"量測",sig:{t:"msa",r},title:`體積與高度×面積不一致（組內 r = ${f(r,2)}）`,ents:["s:msa"],score:3,
        rule_id:"量測一致性組內 r<0.75",rule_name:"體積與（高度×面積÷鋼板厚度）扣除元件群組平均後之相關係數 r < 0.75",metric:"體積; 高度%厚; 面積",
        boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:refOf(top5.map(d=>d.r)),
        pads:`全部焊墊（偏離最大：${top5.map(d=>padPos(d.r)).join("; ")}）`,
        observed:`組內相關 r = ${f(r,3)}（未扣除群組 r = ${f(MC.r,3)}）；體積÷預測值中位數 ${f(MC.med,3)}`,
        limit:"組內相關 r ≥ 0.75（理論比值 ≈ 1.00）",z:`r = ${f(r,3)}`,p:"不適用（相關門檻檢定）",
        facts:[
          `全部板／全部焊墊：理論上 體積 ≈ 高度 × 面積 ÷ 鋼板厚度；扣除元件群組平均後相關 r = ${f(r,3)} < 界限 0.75（未扣除 r = ${f(MC.r,3)}）`,
          `體積 ÷ 預測值 中位數 ${f(MC.med,3)}；偏離最大的 5 個焊墊：${top5Txt}`
        ],
        cause:"SPI 程式內鋼板厚度（含階梯區）設定與此處不一致，或基準面／翹曲補償問題；先確認再採信其他結論",conf:"中",action:ACT.msa,go:{tab:"data",sub:"stencil-spec"}})}}
  Object.assign(C,{MC})}
export { detectGradient, detectStrokeAlign, detectDesignMsa };
