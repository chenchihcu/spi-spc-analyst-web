/* core/detect-trend.mjs：問題偵測——持續漂移、雙變數離群與管制圖規則 */
import { welch, specFor } from "./advanced.mjs";
import { f } from "./analyze.mjs";
import { mean, Phi, invPhi, threeWaySigma, nelson, XBAR_FA, XBAR_FA_AI } from "./stats-base.mjs";
import { hasUsl, hasLsl } from "../domain/scope.mjs";
import { specOfGroup } from "../domain/state.mjs";
import { winsor, fastMcd2D, MCD_CHI2, filterFalseNelsonR2, nelson1Level } from "./issues-stats.mjs";
import { genRow, poissonSf } from "./issues-scan.mjs";

/* 階段 4：持續漂移 */
function detectDrift(C){
  const{st,MS,boardMeans,nb,spanOf,fmtBoards,add,boards,lab,subOf,R,topList,groups,nPads,u,sgn,isOff,ACT,evSeries,bad,F,evBars,ISO,refOf,padPos}=C;
  // 3. 持續漂移：CUSUM（板平均先縮尾，避免單板突發觸發），回推變化起點
  for(const k of MS){const bm=boardMeans(k);if(nb<8||bm.some(v=>!isFinite(v)))continue;
    const w=winsor(bm),mr=w.slice(1).map((v,i)=>Math.abs(v-w[i])),sB=mean(mr)/1.128,mu=mean(w);if(!(sB>0))continue;
    let cp=0,cm=0;const cps=[],cms=[];
    for(let i=0;i<nb;i++){const z=(w[i]-mu)/sB;cp=Math.max(0,z-.5+cp);cm=Math.max(0,-z-.5+cm);cps.push(cp);cms.push(cm)}
    // 上、下兩個方向各自找第一次越過 h 的板並回推起點；以整批平均為基準時，後段上升會讓前段看起來「偏低」，起點在第 1 片的那一側不是變化點，改看另一側
    const cand=[[1,cps],[-1,cms]].map(([dr,arr])=>{const fi=arr.findIndex(v=>v>5);if(fi<0)return null;let s=fi;while(s>0&&arr[s-1]>0)s--;
      const af=w.slice(s),bf=w.slice(0,s);if(af.length<2||bf.length<3)return null;const tt=welch(af,bf),dd=mean(af)-mean(bf);if(!tt||tt.p>=.01||Math.abs(dd)<(spanOf(k)||0)*.03||Math.sign(dd)!==dr)return null;return{dir:dr,first:fi,s0:s,after:af,before:bf,t:tt,d:dd}}).filter(Boolean).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d));
    if(!cand.length)continue;const{dir,first,s0,after,before,t,d}=cand[0];
    const bRange=fmtBoards(Array.from({length:nb-s0},(_,i)=>s0+i)),cPeak=Math.max(...(dir>0?cps:cms).slice(s0));
    add({lv:Math.abs(d)>=(spanOf(k)||1e9)*.08||(t&&t.p<.001)?"ng":"warn",cat:"趨勢漂移",sig:{t:"drift",k,dir,b:boards[s0],s0},title:`${lab(k)}自 ${boards[s0]} 起持續${dir>0?"上升":"下降"}`,ents:["drift:"+boards[s0]],score:3+Math.abs(d)/sB*.3,
      rule_id:"CUSUM h=5",rule_name:"表格式 CUSUM（k=0.5σ, h=5σ）越界且前後段 Welch t p<0.01",metric:lab(k),
      boards:bRange,subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`${boards[s0]} 起平均 ${f(mean(after),1)} vs 之前 ${f(mean(before),1)} ${u(k)}（差 ${sgn(d)}${f(d,1)}）`,
      limit:`CUSUM 決策界限 h = 5.00σ（σ̂ = ${f(sB,2)} ${u(k)}）`,
      z:`CUSUM 峰值 ${f(cPeak,2)}σ（平均位移 ${sgn(d/sB)}${f(d/sB,2)}σ）`,p:t?(t.p<.001?"< 0.001":f(t.p,4)):"不適用",
      facts:[`${bRange}（${after.length} 片板，全部焊墊）平均 ${f(mean(after),1)} ${u(k)}，之前 ${f(mean(before),1)}（差 ${sgn(d)}${f(d,1)}${t?`，p ${t.p<.001?"< 0.001":"= "+f(t.p,3)}`:""}）`,`CUSUM 於 ${boards[first]} 超過決策界限 h = 5σ（σ 取自板平均移動全距 ${f(sB,2)} ${u(k)}）`],
      cause:isOff(k)?"印刷機對位逐漸飄移或 PCB 批次漲縮差異":dir<0?"錫膏乾化或滾動量不足、刮刀壓力衰減、開孔逐漸堵塞；請對照加錫膏與擦拭時間點":"加入新錫膏後黏度改變、刮刀壓力上升或擦拭後殘錫",conf:"中",action:isOff(k)?ACT.drift_off:dir<0?ACT.drift_dn:ACT.drift_up,
      ev:evSeries(k,null,boards.slice(s0),`各板實測平均${lab(k)}（自 ${boards[s0]} 起標示）`,bm,s0),go:{tab:"control",chart:"cusum",metric:k,group:"ALL"}})}

  // M-09 重複犯焊墊（≥k 片板不良，預設 k=3）
  {const badByPad=new Map();
    for(const r of R){if(bad(r)){
      const pad=padPos(r);let pEntry=badByPad.get(pad);
      if(!pEntry)badByPad.set(pad,pEntry={pad,refdes:r.comp||r.refdes,group:r.group,r,boards:new Set(),rows:[]});
      pEntry.boards.add(r.board);pEntry.rows.push(r);
    }}
    const offenders=[];
    for(const entry of badByPad.values()){
      if(entry.boards.size>=3)offenders.push({pad:entry.pad,refdes:entry.refdes,group:entry.group,r:entry.r,boards:[...entry.boards].sort(),count:entry.boards.size,rows:entry.rows});
    }
    if(offenders.length){
      offenders.sort((a,b)=>b.count-a.count);
      const sysGroupSet=new Set(F.filter(x=>x.sig&&x.sig.t==="sys").map(x=>x.sig.g));
      const padCoveredSet=new Set(F.filter(x=>x.sig&&x.sig.t==="pad").flatMap(x=>x.sig.pads||[]));
      const localOnly=offenders.filter(o=>!sysGroupSet.has(o.group)&&!padCoveredSet.has(o.pad));
      const sysCovered=offenders.filter(o=>sysGroupSet.has(o.group)||padCoveredSet.has(o.pad));
      if(localOnly.length)offenders.splice(0,offenders.length,...localOnly,...sysCovered);
      let highCnt=0,lowCnt=0,offCnt=0;
      const allOffRows=[];
      for(const o of offenders)for(const r of o.rows){
        allOffRows.push(r);
        for(const mk of MS){
          const x=r[mk],sp=specFor(r,mk,st);if(x==null||!isFinite(x)||!sp)continue;
          const isH=hasUsl(sp)&&x>sp.usl,isL=hasLsl(sp)&&x<sp.lsl;
          if(!isH&&!isL)continue;
          if(isOff(mk))offCnt++;else if(isH)highCnt++;else lowCnt++;
        }
      }
      const allOffBoards=[...new Set(offenders.flatMap(o=>o.boards))].sort();
      const topOffStr=offenders.slice(0,3).map(o=>`${o.pad}（${o.count} 片板）`).join("、");
      let dirTitle,dirCause;
      if(highCnt>lowCnt*2&&highCnt>=offCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以過高／溢錫為主），疑似鋼板開孔偏大、印刷壓力過大或支撐不足`;
        dirCause=`以高於 USL 為主（高於 USL ${highCnt} 筆 vs 低於 LSL ${lowCnt} 筆）：疑似鋼板開孔偏大／階梯區偏厚、刮刀壓力過大、PCB 局部支撐不足使鋼板貼合不良或拉尖溢錫，非開孔堵塞所致`;
      }else if(lowCnt>highCnt*2&&lowCnt>=offCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以少錫／偏低為主），疑似鋼板開孔局部磨損、堵塞或擦拭不足`;
        dirCause=`以低於 LSL 為主（低於 LSL ${lowCnt} 筆 vs 高於 USL ${highCnt} 筆）：鋼板開孔局部磨損／堵塞、孔壁殘錫或該處 PCB 支撐不足（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }else if(offCnt>highCnt+lowCnt){
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（以位置偏移為主），疑似局部開孔位置偏移或張力不均`;
        dirCause=`以位置偏移為主（偏移 ${offCnt} 筆）：鋼板局部開孔偏移、張力局部衰減或 PCB 局部變形（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }else{
        dirTitle=`${offenders.length} 個焊墊於 ≥ 3 片板重複出現異常（高於 USL ${highCnt}／低於 LSL ${lowCnt}${offCnt?`／偏移 ${offCnt}`:""}）`;
        dirCause=`多方向不良並存：高於 USL 處檢討鋼板開孔偏大／溢錫／密合不良，低於 LSL 處檢討開孔堵塞／殘錫，偏移處檢討局部對位（SPI 在貼片前量測，與吸嘴、供料器無關）`;
      }
      const repFacts=[];
      if(sysCovered.length>0)repFacts.push(`純局部重複不良（未歸屬系統性／焊墊位置卡）：${localOnly.length} 個；另 ${sysCovered.length} 個已屬系統性能力或焊墊位置卡群組（${topList([...new Set(sysCovered.map(o=>o.group))],6)}）`);
      repFacts.push(`超規方向統計：高於 USL ${highCnt} 筆、低於 LSL ${lowCnt} 筆${offCnt?`、偏移超規 ${offCnt} 筆`:""}`);
      repFacts.push(...offenders.slice(0,10).map(o=>`焊墊 ${o.pad}（${o.group}${sysGroupSet.has(o.group)||padCoveredSet.has(o.pad)?"；屬系統／焊墊位置卡":""}）於 ${o.boards.length} 片板不良：${o.boards.join(", ")}`));
      add({
        lv:"ng",cat:"重複犯焊墊",sig:{t:"repeated",pads:offenders.map(o=>o.pad),padObjs:offenders,highCnt,lowCnt,offCnt},
        title:dirTitle,
        ents:offenders.map(o=>"p:"+o.pad),score:3.8+Math.min(2,offenders.length*0.2),
        rule_id:"跨板重複不良焊墊（M-09）",rule_name:"同一焊墊在 ≥ 3 片板發生不良（依規格判定）",metric:"全部量測項目",
        boards:topList(allOffBoards,10),subboard:subOf(allOffRows),
        group:topList([...new Set(offenders.map(o=>o.group))],10),
        refdes:topList([...new Set(offenders.map(o=>o.refdes).filter(Boolean))],10),
        pads:topList(offenders.map(o=>o.pad),10),
        observed:`${offenders.length} 個焊墊於 ≥ 3 片板出現不良${sysCovered.length?`（純局部 ${localOnly.length}／系統或位置群組 ${sysCovered.length}）`:""}（最嚴重：${topOffStr}）`,
        limit:"同一焊墊不良板數 < 3",z:"不適用",p:"不適用",
        facts:repFacts,
        cause:dirCause,conf:"中",action:ACT.repeated,
        ev:evBars(`重複不良板數（前 10 焊墊）`,offenders.slice(0,10).map(o=>o.pad),offenders.slice(0,10).map(o=>o.count),[0,1,2],"板",[3]),go:{tab:"issues",pad:offenders[0].pad}
      });
    }
  }

  // D-30 孤立極端焊墊：(b) 系統性／焊墊位置卡排除 → (c) 趨勢漂移卡排除 → 剩餘候選依 6.1 超規數 Poisson 檢定組裝卡片
  {const sysCards=F.filter(x=>x.sig&&x.sig.t==="sys"),padCards=F.filter(x=>x.sig&&x.sig.t==="pad"),driftCards=F.filter(x=>x.sig&&x.sig.t==="drift"),repCards=F.filter(x=>x.sig&&x.sig.t==="repeated");
    const rem=[];
    for(const c of ISO.left){const pad=padPos(c.r),tag=`${c.r.board}/${pad}`;
      // (b) 同項目、該群組有系統性能力卡且 |z|<5；或同／跨項目（跨項目須 |zSelf|<5）同一焊墊有焊墊位置長期偏離卡；或同一焊墊有 M-09 重複犯焊墊卡
      const sc2=Math.abs(c.z)<5?sysCards.find(x=>x.sig.k===c.k&&x.sig.g===c.g):null;
      if(sc2){if(!sc2.explained_pads.includes(tag))sc2.explained_pads.push(tag);continue}
      const zPadChk=c.zSelf!=null&&isFinite(c.zSelf)?Math.abs(c.zSelf):Math.abs(c.z);
      const pc=padCards.find(x=>x.sig.pads&&x.sig.pads.includes(pad)&&(x.sig.k===c.k||zPadChk<5));
      if(pc){if(!pc.explained_pads.includes(tag))pc.explained_pads.push(tag);continue}
      const rc=repCards.find(x=>x.sig.pads&&x.sig.pads.includes(pad));
      if(rc){if(!rc.explained_pads.includes(tag))rc.explained_pads.push(tag);continue}
      // (c) 同項目有涵蓋該板的趨勢／漂移卡，偏離方向與趨勢相同，且 |z|<5
      const bi=boards.indexOf(c.r.board),dev=c.x-c.S.m;
      const dc=Math.abs(c.z)<5?driftCards.find(x=>x.sig.k===c.k&&bi>=x.sig.s0&&Math.sign(dev)===x.sig.dir):null;
      if(dc){if(!dc.explained_pads.includes(tag))dc.explained_pads.push(tag);continue}
      rem.push(c)}
    const C=Math.max(1,ISO.cells.length),thr=0.01/C,gr=genRow(nb);
    const faNote=gr?`預期誤報：穩定製程下約 ${gr.over?"≥ ":""}${f(gr.iso_z5_rate*100,1)}% 的資料集會出現至少一筆只靠 |z|≥5 的候選（依 tools/gen-stable-table.json ${gr.nbUsed} 板模擬；本表以 116 焊墊、4 群組的範本模擬，您的資料為 ${nPads} 焊墊／${groups.length} 群組，僅供參考）`:"";
    for(const k of MS){const ks=rem.filter(c=>c.k===k);if(!ks.length)continue;
      // 每個元件群組×量測項目：λ = n_g × [Φ((LSL−median_g)/σ̂_g) + 1 − Φ((USL−median_g)/σ̂_g)]，P(Poisson(λ) ≥ k_oos) < 0.01 / C
      const cellSev=new Map(),cellP=new Map();
      for(const g of [...new Set(ks.map(c=>c.g))]){const oos=ks.filter(c=>c.g===g&&c.over);if(!oos.length){cellSev.set(g,"warn");continue}
        const S0=ks.find(c=>c.g===g).S,sp=specOfGroup(st,g,k);
        let tail=0;if(hasLsl(sp))tail+=Phi((sp.lsl-S0.m)/S0.sg);if(hasUsl(sp))tail+=1-Phi((sp.usl-S0.m)/S0.sg);
        const cell=ISO.cells.find(c=>c.g===g&&c.k===k),nG=cell?cell.n:R.filter(r=>r.group===g&&r[k]!=null).length;
        const lam=nG*tail,pv=poissonSf(oos.length,lam);cellP.set(g,{lam,pv,k:oos.length});
        cellSev.set(g,pv<thr?"ng":"warn")}
      ks.forEach(c=>{c.lv=c.over?cellSev.get(c.g):"warn";
        c.limStr=c.over?(hasLsl(c.sp)&&c.x<c.sp.lsl?`LSL ${f(c.sp.lsl,0)}`:`USL ${f(c.sp.usl,0)}`):`|z|≥5（群組中位 ${f(c.S.m,1)}）`;
        c.cmpStr=c.over?(hasLsl(c.sp)&&c.x<c.sp.lsl?`${f(c.x,1)} < LSL ${f(c.sp.lsl,0)}`:`${f(c.x,1)} > USL ${f(c.sp.usl,0)}`):`${f(c.x,1)}（群組中位 ${f(c.S.m,1)}）`});
      ks.sort((a,b)=>((a.lv==="ng")!==(b.lv==="ng")?(a.lv==="ng"?-1:1):Math.abs(b.z)-Math.abs(a.z)));   // 嚴重子項在前，同等級再依 |z|（括號不可省：=== 與 !== 同優先序、由左至右結合）
      const cardLv=ks.some(c=>c.lv==="ng")?"ng":"warn",zmax=Math.max(...ks.map(c=>Math.abs(c.z)));
      const bIdxs=[...new Set(ks.map(c=>boards.indexOf(c.r.board)).filter(i=>i>=0))],bStr=topList(bIdxs.map(i=>boards[i]),10);
      const gList=[...new Set(ks.map(c=>c.g))],ents=[...bIdxs.map(i=>"b:"+boards[i]),...gList.map(g=>"g:"+g),...ks.map(c=>"p:"+padPos(c.r))];
      const rowFacts=ks.slice(0,10).map(c=>`${lab(k)}｜${c.r.board}｜${c.g}｜${padPos(c.r)}｜${c.cmpStr}｜z = ${f(c.z,2)}（${c.lv==="ng"?"嚴重":"警示"}）`);
      if(ks.length>10)rowFacts.push(`另 ${ks.length-10} 筆極端焊墊（共 ${ks.length} 筆）`);
      if(faNote)rowFacts.push(faNote);
      const pVals=[...cellP.entries()].map(([g,x])=>({g,...x})).sort((a,b)=>a.pv-b.pv);
      const pStr=pVals.length?topList(pVals.map(x=>`${x.g}: Poisson p=${x.pv<.0001?x.pv.toExponential(2):f(x.pv,4)}（λ=${x.lam<.001?x.lam.toExponential(2):f(x.lam,4)}, k=${x.k}, 門檻 ${thr<.0001?thr.toExponential(2):f(thr,4)}）`),10):"不適用（僅 |z|≥5 候選）";
      const uniqPads=[...new Set(ks.map(c=>padPos(c.r)))];
      add({lv:cardLv,cat:"孤立極端焊墊",sig:{t:"iso",k,boards:bIdxs.map(i=>boards[i]),pads:uniqPads,rows:ks},
        title:`${lab(k)}有 ${ks.length} 處孤立極端焊墊（${ks.slice(0,3).map(c=>`${c.r.board}/${c.r.pad}`).join("、")}${ks.length>3?"…":""}）`,
        ents:[...new Set(ents)],score:zmax+ks.length*.2,
        rule_id:"孤立極端焊墊（D-30）",rule_name:"超規或群組內穩健 |z|≥5 且達最小效果量（排除板級、系統性、焊墊位置與同向趨勢後）",metric:lab(k),
        boards:bStr,subboard:subOf(ks.map(c=>c.r)),group:topList(gList,10),refdes:refOf(ks.map(c=>c.r)),
        pads:topList(uniqPads,10),
        observed:topList(ks.map(c=>`${f(c.x,1)}`),10),
        limit:topList(ks.map(c=>c.limStr),10),
        z:topList(ks.map(c=>`${f(c.z,2)}`),10),
        p:pStr,
        facts:rowFacts,
        cause:"單一焊墊於單片板的突發異常（局部鋼板開孔偶發堵塞、錫膏團塊、焊墊異物或拉尖），未形成整區或跨板重複偏移",
        conf:cardLv==="ng"?"高":"中",action:ACT.iso,
        // 小圖畫事實清單列出的同一批焊墊（同順序）：板平均會稀釋單一焊墊，且只能畫一個群組，與跨群組的清單對不上
        ev:(()=>{const top=ks.slice(0,10),ref=[...new Set(top.filter(c=>c.over).map(c=>hasLsl(c.sp)&&c.x<c.sp.lsl?c.sp.lsl:c.sp.usl).filter(isFinite))];
          return{type:"bars",title:`各極端焊墊${lab(k)}實測值`,unit:u(k),labels:top.map(c=>`${c.r.board}/${c.r.pad}`),values:top.map(c=>c.x),ref,hi:top.map((c,i)=>c.lv===cardLv?i:-1).filter(i=>i>=0)}})(),
        go:{tab:"sim3d",board:ks[0].r.board,metric:k,group:"ALL"}})}}}

/* 階段 5：雙變數離群 */
function detectPairOutliers(C){
  const{MS,F,groups,gIdx,bad,add,lab,nb,subOf,refOf,topList,u,ACT,evBars,padPos}=C;
  // M-18 雙變數離群值偵測 (FastMCD 2D)
  {const hM=MS.includes("hpct")?"hpct":"height",mcdPairs=[["area",hM],["area","offx"],["area","offy"]],padMs=["area",hM,"offx","offy"];
    // explained_pads 是「板/焊墊」；MCD 用焊墊跨板平均，只要該焊墊已被焊墊位置、重複犯或孤立極端卡涵蓋即排除，避免已知異常重複列出
    const isoPadSet=new Set();
    for(const x of F){
      if(!x.sig)continue;
      if(x.sig.t==="pad"||x.sig.t==="repeated"||x.sig.t==="iso"){
        if(Array.isArray(x.sig.pads))x.sig.pads.forEach(p=>isoPadSet.add(p));
        if(Array.isArray(x.explained_pads))x.explained_pads.forEach(t=>isoPadSet.add(t.slice(t.lastIndexOf("/")+1)));
      }
    }
    for(const g of groups){
      const gRows=gIdx[g]||[];
      const padMap={};
      for(const r of gRows){
        const pad=padPos(r);if(!padMap[pad])padMap[pad]={r,pad,vals:{area:[],height:[],hpct:[],offx:[],offy:[]}};
        for(const m of padMs){if(r[m]!=null&&isFinite(r[m]))padMap[pad].vals[m].push(r[m])}
      }
      const pads=Object.values(padMap);
      if(pads.length<30)continue;
      for(const[m1,m2]of mcdPairs){
        const validPads=pads.filter(p=>p.vals[m1].length&&p.vals[m2].length);
        if(validPads.length<30)continue;
        const pts=validPads.map(p=>[mean(p.vals[m1]),mean(p.vals[m2])]);
        const res=fastMcd2D(pts);
        if(!res||!res.outliers.length)continue;
        const outItems=[];
        for(const out of res.outliers){
          const pObj=validPads[out.index];
          const r=pObj.r;
          if(isoPadSet.has(pObj.pad))continue;
          outItems.push({r,pad:pObj.pad,board:r.board,x:out.point,d2:out.d2});
        }
        if(!outItems.length)continue;
        outItems.sort((a,b)=>b.d2-a.d2);
        const cardLv="info";
        const outPadSet=new Set(outItems.map(o=>o.pad)),hasOosOut=gRows.some(r=>outPadSet.has(padPos(r))&&bad(r));
        const mcdCause=hasOosOut?"多變數空間組合異常（部份離群焊墊亦曾出現單項超規），可能為局部脫模拉扯、溢錫／連錫或鋼網開孔局部損傷":"焊墊各單項測量值均在規格內，但多變數空間組合異常（例如面積偏大伴隨高度偏低，或偏移異常），可能為局部脫模拉扯或鋼網開孔局部損傷";
        const thr=res.threshold,thrS=f(thr,2),thrNote=thr>MCD_CHI2+.005?`小樣本校準門檻（n=${validPads.length}），χ² 漸近值 18.42`:"χ²₀.₉₉₉₉(2)";
        add({
          lv:cardLv,cat:"多變量離群",sig:{t:"mcd",g,pair:[m1,m2],pads:outItems.map(o=>o.pad)},
          title:`${g} 有 ${outItems.length} 個焊墊多變量離群（${lab(m1)} / ${lab(m2)} 組合異常）`,
          ents:outItems.map(o=>"p:"+o.pad),score:2.2+outItems.length*0.15,
          rule_id:"FastMCD 2D 雙變數離群（M-18）",rule_name:`穩健 Mahalanobis 距離 d² > ${thrS}（${thrNote}，每點誤報 10⁻⁴）`,
          metric:`${lab(m1)} / ${lab(m2)}`,
          boards:`全部板（焊墊位置跨 ${nb} 板平均）`,subboard:subOf(outItems.map(o=>o.r)),
          group:g,refdes:refOf(outItems.map(o=>o.r)),
          pads:topList(outItems.map(o=>o.pad),10),
          observed:topList(outItems.map(o=>`${o.pad} d²=${f(o.d2,1)}`),10),
          limit:`d² ≤ ${thrS}（${thrNote}）`,z:topList(outItems.map(o=>`d²=${f(o.d2,1)}`),10),
          p:"p < 0.0001",
          facts:outItems.slice(0,10).map(o=>`焊墊 ${o.pad}（跨 ${nb} 板平均）：${lab(m1)} ${f(o.x[0],1)} ${u(m1)}、${lab(m2)} ${f(o.x[1],1)} ${u(m2)}，d² = ${f(o.d2,1)} > ${thrS}（預期誤報數 ${f(validPads.length*0.0001,3)} 個）`),
          cause:mcdCause,
          conf:"中",action:ACT.mcd,
          ev:evBars(`穩健馬氏距離 d²（前 10 焊墊）`,outItems.slice(0,10).map(o=>o.pad),outItems.slice(0,10).map(o=>o.d2),[0,1,2],"",[thr]),
          go:{tab:"multi",pad:outItems[0].pad}
        });
      }
    }
  }}

/* 階段 9：管制圖規則 */
function detectControlRules(C){
  const{st,MS,nb,R,bPos,boards,worstCap,fmtBoards,boardRows,u,topList,add,lab,subOf,nPads,ACT,evSeries}=C;
  // 10. D-47 Nelson 規則卡（與畫面選擇無關：重用每個量測項目、群組＝全部的 X̄ 圖分析與板別界限）
  {const M=MS.length,zFW=nb>0&&M>0?invPhi(1-0.05/(2*M*nb)):3.5;
    for(const k of MS){
      const sums=new Array(nb).fill(0),counts=new Array(nb).fill(0),cells=Array.from({length:nb},()=>new Map());let total=0,Nx=0;
      for(const row of R){const v=row[k];if(v==null||!isFinite(v))continue;const bi=bPos.get(row.board);if(bi==null)continue;
        total+=v;Nx++;sums[bi]+=v;counts[bi]++;let a=cells[bi].get(row.group);if(!a)cells[bi].set(row.group,a=[]);a.push(v)}
      let ssw=0,dfw=0;for(const cell of cells)for(const vals of cell.values())if(vals.length>1){const cm=mean(vals);for(const v of vals)ssw+=(v-cm)**2;dfw+=vals.length-1}
      const mu=Nx?total/Nx:NaN,sW=dfw>0?Math.sqrt(ssw/dfw):NaN,bm=sums.map((v,i)=>counts[i]?v/counts[i]:NaN);
      if(nb<5||!(sW>0)||bm.some(v=>!isFinite(v)))continue;
      const tw=threeWaySigma(bm,counts,sW);if(!tw.se.every(v=>v>0))continue;
      const pts=bm.map((v,i)=>{const se=tw.se[i];return{lab:boards[i],v,sd:se,ucl:mu+3*se,lcl:mu-3*se,z:(v-mu)/se}}),z=pts.map(p=>p.z),nel=filterFalseNelsonR2(bm,counts,mu,tw.se,nelson(z)),wCap=worstCap(k);
      for(const r of nel.rules){if(!r.idx.length||r.id===7)continue;
        const hitB=r.idx.map(i=>boards[i]),bStr=fmtBoards(r.idx);
        const zHits=r.idx.map(i=>z[i]),zMaxIdx=r.idx.reduce((best,i)=>Math.abs(z[i])>Math.abs(z[best])?i:best,r.idx[0]);
        let lv="info";
        if(r.id===1){
          const hasOos=hitB.some(b=>boardRows(b).some(row=>{const rsp=specFor(row,k,st),v=row[k];return v!=null&&rsp&&((hasLsl(rsp)&&v<rsp.lsl)||(hasUsl(rsp)&&v>rsp.usl))}));
          const lowCpk=!!(wCap&&wCap.cpk<1.33);
          lv=nelson1Level({zMax:Math.max(...zHits.map(Math.abs)),zFW,hasOos,lowCpk});
        }
        const faFact=`預期誤報：${XBAR_FA}`;
        const sigTxt=`σ̂板平均 = ${f(tw.sigmaBM,3)}（板平均 MR̄ ÷ 1.128，三向法），σ̂板間 = ${f(tw.sigmaB,3)}，σ̂組內 = ${f(sW,3)} ${u(k)}`;
        const limTxt=r.id===1?`各板 3σ 界限：${topList(r.idx.map(i=>{const p=pts[i];return `${p.lab} ${f(p.lcl,2)}–${f(p.ucl,2)}（n=${counts[i]}）`}),10)} ${u(k)}（CL = ${f(mu,2)}，${sigTxt}，族系門檻 z_FW = ${f(zFW,2)}）`:`CL = ${f(mu,2)} ${u(k)}；UCL/LCL = CL ± 3σᵢ，σᵢ 為 σ̂板平均依各板焊墊數 nᵢ 比例調整（${sigTxt}）`;
        add({lv,cat:"管制圖規則",sig:{t:"nelson",k,ruleId:r.id,idx:r.idx,boards:hitB},
          title:`${lab(k)} X̄ 圖觸發 Nelson 規則 ${r.id}（${bStr}）`,
          ents:hitB.map(b=>"b:"+b),score:(lv==="ng"?3.5:lv==="warn"?2:1)+Math.abs(z[zMaxIdx])*.1,
          rule_id:`Nelson 規則 ${r.id}`,rule_name:r.name,metric:lab(k),
          boards:bStr,subboard:subOf(R),group:"ALL（全部元件）",refdes:"全部元件",pads:`全部焊墊（${nPads} 個，以每板平均計）`,
          observed:topList(r.idx.map(i=>`${boards[i]} 平均 ${f(bm[i],2)} ${u(k)}`),10),
          limit:limTxt,
          z:topList(r.idx.map(i=>`${boards[i]} z=${f(z[i],2)}`),10),
          p:r.id===1?"每點約 0.27%（10–25 板穩定製程模擬）":"不適用（連串型規則，見預期誤報）",
          aiFacts:[`${boards[zMaxIdx]} 平均 ${f(bm[zMaxIdx],2)} ${u(k)}；z=${f(z[zMaxIdx],2)}；n=${counts[zMaxIdx]}；CL=${f(mu,2)}；LCL=${f(pts[zMaxIdx].lcl,2)}；UCL=${f(pts[zMaxIdx].ucl,2)}`,XBAR_FA_AI],
          facts:[
            `${lab(k)} X̄ 圖（每板平均、群組＝全部）：Nelson 規則 ${r.id}（${r.name}）於 ${bStr} 觸發；最大偏離板 ${boards[zMaxIdx]} 平均 ${f(bm[zMaxIdx],2)} ${u(k)}（z = ${f(z[zMaxIdx],2)}），${limTxt}`,
            ...(faFact?[faFact]:[])
          ],
          cause:r.hint,conf:lv==="ng"?"高":lv==="warn"?"中":"低",action:ACT.nelson,
          ev:evSeries(k,null,hitB,`各板平均${lab(k)}（X̄ 圖 Nelson 規則 ${r.id}）`,bm),go:{tab:"control",chart:"xbars",metric:k,group:"ALL"}})}}}}
export { detectDrift, detectPairOutliers, detectControlRules };
