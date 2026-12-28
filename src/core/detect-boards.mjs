/* core/detect-boards.mjs：問題偵測——子板、單板異常與系統性問題 */
import { alignFit, welch, specFor } from "./advanced.mjs";
import { f } from "./analyze.mjs";
import { anova1, strokeOf } from "./runs-compare.mjs";
import { mean, sd } from "./stats-base.mjs";
import { hasAnySpec, fmtSpecSpan, hasTwoSpec, calcCpkVal, isNumLim, hasLsl, hasUsl, specTgtFallback } from "../domain/scope.mjs";
import { specOfGroup } from "../domain/state.mjs";
import { med, robust, robZThr, robZBig, robZpTxt } from "./issues-stats.mjs";
import { isoScan } from "./issues-scan.mjs";

/* 階段 1：規格與拼板 */
function detectSubBoards(C){
  const{st,R,MS,isOff,boards,boardRows,spanOf,add,lab,topList,groups,nPads,u,ACT,evBars,dg,bPos,subOf}=C;
  // 0. 拼板子板位置效應（先算：顯著時，後續單板異常改用扣除子板效應後的值，避免同一原因重複列出）
  const figAdj={};
  const figs=[...new Set(R.map(r=>r.figure).filter(x=>x!=null))];
  if(figs.length>=2)for(const k of MS.filter(k=>!isOff(k))){const bm=boards.map(b=>{const rs=boardRows(b),v=rs.map(r=>r[k]).filter(v=>v!=null);return{fg:rs[0]&&rs[0].figure,m:v.length?mean(v):NaN}}).filter(x=>x.fg!=null&&isFinite(x.m));
    const grp=figs.map(fg=>bm.filter(x=>x.fg===fg).map(x=>x.m)).filter(g=>g.length>=2);if(grp.length<2)continue;
    const a=anova1(grp),fm=grp.map(mean),rng=Math.max(...fm)-Math.min(...fm),sp=spanOf(k),spObj=st.specs[k];
    if(a.p<.01&&(!isFinite(sp)||rng>=sp*.04)){const om=mean(bm.map(x=>x.m));figAdj[k]={};figs.forEach(fg=>{const v=bm.filter(x=>x.fg===fg).map(x=>x.m);if(v.length)figAdj[k][fg]=mean(v)-om});const lo=figs[fm.indexOf(Math.min(...fm))],hi=figs[fm.indexOf(Math.max(...fm))];
      add({lv:"warn",cat:"子板位置",sig:{t:"fig",k},title:`${lab(k)}有拼板子板位置效應（子板 ${lo} 最低、${hi} 最高）`,ents:["s:figure"],score:2.5+rng/(sp||rng)*5,
        rule_id:"子板 ANOVA p<0.01",rule_name:"單因子變異數分析（子板間差 ≥ 4% 規格寬且 p<0.01）",metric:lab(k),
        boards:"全部板",subboard:figs.map(x=>"子板 "+x).join("; "),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
        observed:`子板平均差 ${f(rng,1)} ${u(k)}（子板 ${lo} ${f(Math.min(...fm),1)} vs 子板 ${hi} ${f(Math.max(...fm),1)} ${u(k)}）`,
        limit:spObj&&hasAnySpec(spObj)?`規格 ${fmtSpecSpan(spObj,0)} ${u(k)}${isFinite(sp)?`（差門檻 ≥ ${f(sp*.04,1)} ${u(k)}）`:""}`:"p < 0.01",
        z:`F = ${f(a.F,2)}`,p:a.p<.001?"< 0.001":f(a.p,4),
        facts:[`各子板平均（全部板／全部焊墊）：${figs.map(fg=>`子板 ${fg} ${f(mean(bm.filter(x=>x.fg===fg).map(x=>x.m)),1)}`).join("、")} ${u(k)}`,`單因子變異數分析 F = ${f(a.F,2)}，p ${a.p<.001?"< 0.001":"= "+f(a.p,3)}，最大差 ${f(rng,1)} ${u(k)}（規格 ${spObj&&hasAnySpec(spObj)?fmtSpecSpan(spObj,0)+" "+u(k):"—"}）`],
        cause:"拼板支撐不足或頂針位置不均、拼板翹曲、刮刀壓力在子板間分布不均",conf:"中",action:ACT.fig,ev:evBars(`各子板平均${lab(k)}`,figs.map(x=>"子板 "+x),figs.map(fg=>{const v=bm.filter(x=>x.fg===fg).map(x=>x.m);return v.length?mean(v):NaN}),[figs.indexOf(lo),figs.indexOf(hi)],u(k)),go:{tab:"adv",metric:k,group:"ALL"}})}}

  // 對位先算：已被平移／旋轉／伸縮解釋的板，偏移類單板異常不重複列出
  const al=MS.some(isOff)?boards.map(b=>({b,a:alignFit(boardRows(b))})).filter(x=>x.a):[];
  const tr=al.filter(x=>Math.max(Math.abs(x.a.tx),Math.abs(x.a.ty))>25),ro=al.filter(x=>!x.a.noCoords&&x.a.rotEdge>20),sc=al.filter(x=>!x.a.noCoords&&x.a.strEdge>20);
  const alB=new Set([...tr,...ro,...sc].map(x=>x.b));
  // 每板 × 群組不良數中位數，用於判斷「不良是否明顯多於平常」
  const dgMed={};groups.forEach(g=>dgMed[g]=med(dg[g]));
  const excess=(g,b)=>{const v=dg[g],i=bPos.get(b);return i!=null?v[i]-dgMed[g]:0};
  // 各「量測項目 × 元件群組」的能力（組內 σ＝板×群組 cell 合併標準差；n<10 或 σ=0 不計，M-02）與群組內 AD（供 D-47 佐證與 6.1 整體判定）
  const capSp=(g,k)=>specOfGroup(st,g,k);
  const capCells=[],gIdx={};for(const r of R)(gIdx[r.group]=gIdx[r.group]||[]).push(r);
  for(const k of MS)for(const g of groups){const rs=(gIdx[g]||[]).filter(r=>r[k]!=null&&isFinite(r[k]));if(rs.length<10)continue;
    const sp=capSp(g,k);if(!sp||!hasAnySpec(sp)||(hasTwoSpec(sp)&&!(sp.usl>sp.lsl)))continue;
    const v=rs.map(r=>r[k]),mu=mean(v);let ss=0,df=0;
    const cellVals=new Map();for(let ri=0;ri<rs.length;ri++){const r=rs[ri],val=r[k];let a=cellVals.get(r.board);if(!a)cellVals.set(r.board,a=[]);a.push(val)}
    for(const a of cellVals.values()){if(a.length<=1)continue;let sum=0;for(let i=0;i<a.length;i++)sum+=a[i];const m2=sum/a.length,cnt=a.length;for(let i=0;i<cnt;i++)ss+=(a[i]-m2)**2;df+=cnt-1;}
    const sw=df>0?Math.sqrt(ss/df):NaN;if(!(sw>0))continue;const cpk=calcCpkVal(mu,sw,sp);
    capCells.push({k,g,n:rs.length,mu,sw,cpk,_v:v})}
  const worstCap=k=>capCells.filter(c=>!k||c.k===k).reduce((w,c)=>!w||c.cpk<w.cpk?c:w,null);
  // 單位／尺度不符偵測（M-03）：和問題卡使用同一批逐群組組內 Cpk，避免 UI 宣告了門檻卻沒有對應觸發條件。
  for(const k of MS){const s=st.specs&&st.specs[k];
    if(!s||!hasAnySpec(s)||(hasTwoSpec(s)&&!(s.usl>s.lsl)))continue;
    const sc=hasTwoSpec(s)?(s.usl+s.lsl)/2:isNumLim(s.tgt)?s.tgt:NaN,kv=R.map(r=>r[k]).filter(v=>v!=null&&isFinite(v));if(kv.length<2)continue;
    const kMu=mean(kv),kSd=sd(kv);
    const zDiff=isFinite(sc)?(kSd>0?Math.abs(sc-kMu)/kSd:(sc===kMu?0:Infinity)):NaN;
    const oneCenterHit=!isFinite(sc)&&((hasLsl(s)&&(kSd>0?kMu<s.lsl-10*kSd:kMu<s.lsl))||(hasUsl(s)&&(kSd>0?kMu>s.usl+10*kSd:kMu>s.usl)));
    const centerHit=(isFinite(sc)&&((kSd>0&&zDiff>10)||(kSd===0&&zDiff>0)))||oneCenterHit;
    const cpkHits=capCells.filter(c=>c.k===k&&Math.abs(c.cpk)>50);
    if(!centerHit&&!cpkHits.length)continue;
    const cpkWitness=cpkHits.reduce((w,c)=>!w||Math.abs(c.cpk)>Math.abs(w.cpk)?c:w,null);
    const evidence=[];
    if(centerHit){
      if(isFinite(sc))evidence.push(`${lab(k)} 規格中心 ${f(sc,1)} ${u(k)}，資料平均 ${f(kMu,1)} ${u(k)}，相差 ${isFinite(zDiff)?f(zDiff,1)+"σ":"非零（σ=0）"}（門檻 >10σ），涵蓋全部焊墊`);
      else evidence.push(`${lab(k)} 單邊規格 ${fmtSpecSpan(s,1)} ${u(k)}，資料平均 ${f(kMu,1)} ${u(k)} 偏離規格界限（門檻 >10σ），涵蓋全部焊墊`);
    }
    for(const c of cpkHits)evidence.push(`群組 ${c.g} 的 Cpk = ${f(c.cpk)}（|Cpk| > 50；n = ${c.n}，組內 σ = ${f(c.sw,2)} ${u(k)}）`);
    add({lv:"warn",cat:"規格設定",sig:{t:"unit",k},title:`疑似單位不符（${centerHit?"規格中心距資料平均 >10σ":"|Cpk|>50"}）`,ents:[`s:${k}`],score:5,
      rule_id:"M-03 單位不符",rule_name:"規格中心距資料平均 >10σ（σ=0 時中心不等即觸發）",metric:lab(k),
      boards:"全部板",subboard:subOf(R),group:topList(groups,10),refdes:"全部元件",pads:`全部焊墊（${nPads} 個）`,
      observed:`平均 ${f(kMu,1)} ${u(k)}${cpkWitness?`；群組 ${cpkWitness.g} Cpk ${f(cpkWitness.cpk)}`:""}`,
      limit:`規格 ${fmtSpecSpan(s,1)} ${u(k)}（中心距資料平均 >10σ 或 |Cpk|>50 觸發）`,
      z:`${isFinite(zDiff)?f(zDiff,1)+"σ":oneCenterHit?"單邊 >10σ":"σ=0"}${cpkWitness?`；${cpkWitness.g} |Cpk|=${f(Math.abs(cpkWitness.cpk))}`:""}`,p:"不適用（非機率檢定）",
      facts:evidence,
      cause:"資料量測單位與規格單位可能不一致，或規格寬度／群組規格尺度異常；請確認規格設定與匯入單位。",conf:"高",action:ACT.unit,go:{tab:"data",sub:"paste-spec"}});
  }
  Object.assign(C,{figAdj,figs,al,tr,ro,sc,alB,excess,capSp,capCells,gIdx,worstCap})}

/* 階段 2：單板異常 */
function detectBoardOutliers(C){
  const{st,figs,MS,groups,boards,isOff,alB,idx,figAdj,spanOf,excess,sgn,R,gIdx,dg,bad,boardRows,dOf,topList,lab,u,add,subOf,refOf,pOut,ACT,evSeries,padPos}=C;
  // 1. 單板異常（整板 / 板 × 元件群組）：以其他板的穩健中位數與 MAD 比較；若刮刀前後行程有效且該 (k, g) 兩行程 Welch p<0.01，複核該板在同行程內是否仍成立
  const SK=strokeOf(st),useStrokeAdj=!SK.insufficient&&(SK.fromField||figs.length<2);
  const hits=[];let nT1=0;const gBm={};
  for(const k of MS)for(const g of groups){
    const bm=boards.map(b=>{if(isOff(k)&&alB.has(b))return NaN;const rs=(idx[b]||{})[g]||[],v=rs.map(r=>r[k]).filter(v=>v!=null);if(!v.length)return NaN;const fa=figAdj[k]&&rs[0]&&rs[0].figure!=null?figAdj[k][rs[0].figure]||0:0;return mean(v)-fa});
    (gBm[k]=gBm[k]||{})[g]=bm;
    // 門檻依該 cell 的有效板數校準（M-19）：每次檢定誤報 2(1−Φ(3.5))，大效果門檻每次 1e-6
    const vals=bm.filter(isFinite);if(vals.length<5)continue;const{m,s}=robust(vals),sp=spanOf(k),n=vals.length,zT=robZThr(n),zB=robZBig(n);
    let sameStChk=null;
    if(useStrokeAdj&&!isOff(k)){
      const v0=[],v1=[];bm.forEach((v,i)=>{if(!isFinite(v))return;if(SK.cls[i]===0)v0.push(v);else if(SK.cls[i]===1)v1.push(v)});
      if(v0.length>=4&&v1.length>=4){const wt=welch(v0,v1);if(wt&&isFinite(wt.p)&&wt.p<0.01)sameStChk=[robust(v0),robust(v1)]}
    }
    bm.forEach((v,i)=>{if(!isFinite(v))return;nT1++;const z=(v-m)/s,d=v-m,ex=excess(g,boards[i]);
      if(Math.abs(z)>=zT&&(!isFinite(sp)||Math.abs(d)>=sp*.08)&&(Math.abs(z)>=zB||ex>=3)){
        if(sameStChk&&(SK.cls[i]===0||SK.cls[i]===1)){const rS=sameStChk[SK.cls[i]];if(rS&&isFinite(rS.s)&&rS.s>0&&Math.abs((v-rS.m)/rS.s)<3.5)return}
        hits.push({k,g,b:boards[i],z,d,v,m,ex,n})}})}
  /* 整板一致偏移：除「≥60% 群組各自達門檻」外，已有 ≥2 個同向群組命中、整板偏移（各群組先減去該群組各板中位數，再依焊墊數加權平均）跨板穩健 z 達校準門檻，
     且 ≥80% 焊墊所在群組同向時，也視為整板現象，不拆成多張單板×群組卡。小群組雜訊大、單獨難達門檻，只數群組會漏判（2026-11-19：B03 面積 58 群組 57 個同向偏低，僅 15 個單獨達門檻，拆成 15 張卡） */
  const WB={},nk=(b,g,k)=>{let n=0;for(const r of (idx[b]||{})[g]||[])if(r[k]!=null)n++;return n};
  const wbOf=k=>{if(WB[k])return WB[k];const gm={},dev=boards.map(()=>0),wt=boards.map(()=>0);
    for(const g of groups){const bm=gBm[k]&&gBm[k][g];if(!bm)continue;const vals=bm.filter(isFinite);if(vals.length<5)continue;const m0=med(vals);gm[g]=m0;
      bm.forEach((v,i)=>{if(!isFinite(v))return;const n=nk(boards[i],g,k);dev[i]+=n*(v-m0);wt[i]+=n})}
    const d=dev.map((x,i)=>wt[i]>0?x/wt[i]:NaN),vals=d.filter(isFinite);
    return WB[k]={gm,d,rz:vals.length>=5?robust(vals):null,n:vals.length}};
  const coherentOf=(b,k,hk)=>{if(hk.length<2||!(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))return false;
    const W=wbOf(k),bi=boards.indexOf(b),sgn=Math.sign(hk[0].d);if(!W.rz||!(W.rz.s>0)||!isFinite(W.d[bi]))return false;
    const z=(W.d[bi]-W.rz.m)/W.rz.s;if(Math.sign(z)!==sgn||Math.abs(z)<robZThr(W.n))return false;
    let agree=0,tot=0;for(const g of Object.keys(W.gm)){const v=gBm[k][g][bi];if(!isFinite(v))continue;const n=nk(b,g,k);tot+=n;if(Math.sign(v-W.gm[g])===sgn)agree+=n}
    return tot>0&&agree/tot>=.8};
  // D-30 孤立極端焊墊：候選掃描與 (a) 板級現象排除（先於單板卡組裝：≤2 個候選移除該值重判，>2 個一律視為板級現象）
  const ISO={cells:[],cands:[],explained:[],left:[]};
  {for(const k of MS){const s=isoScan(R,st,k,gIdx);ISO.cells.push(...s.cells);ISO.cands.push(...s.cands)}
    const wholeOf=(b,k)=>{const hk=hits.filter(h=>h.b===b&&h.k===k),gs=groups.filter(g=>((idx[b]||{})[g]||[]).some(r=>r[k]!=null));return(hk.length>=Math.max(2,Math.ceil(gs.length*.6))&&(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))||coherentOf(b,k,hk)};
    const hitNow=(b,g,k,excl)=>{const bmv=gBm[k][g].slice(),bi=boards.indexOf(b);
      let rs=(idx[b]||{})[g]||[];if(excl.size)rs=rs.filter(r=>!excl.has(r));const rv=rs.map(r=>r[k]).filter(v=>v!=null);
      const fa=figAdj[k]&&rs[0]&&rs[0].figure!=null?figAdj[k][rs[0].figure]||0:0;
      bmv[bi]=rv.length?mean(rv)-fa:NaN;
      const vals=bmv.filter(isFinite);if(vals.length<5)return null;const{m,s}=robust(vals),sp=spanOf(k),v=bmv[bi],n=vals.length;if(!isFinite(v))return null;
      const z=(v-m)/s,d=v-m,dgv=dg[g].slice();dgv[bi]=rs.filter(bad).length;const ex=dgv[bi]-med(dgv);
      return(Math.abs(z)>=robZThr(n)&&(!isFinite(sp)||Math.abs(d)>=sp*.08)&&(Math.abs(z)>=robZBig(n)||ex>=3))?{k,g,b,z,d,v,m,ex,n}:null};
    const grp=new Map();for(const c of ISO.cands){const key=c.r.board+"\u0001"+c.g+"\u0001"+c.k;let a=grp.get(key);if(!a)grp.set(key,a=[]);a.push(c)}
    for(const Cs of grp.values()){const b=Cs[0].r.board,g=Cs[0].g,k=Cs[0].k,hi=hits.findIndex(h=>h.b===b&&h.g===g&&h.k===k),wh=wholeOf(b,k);
      if(hi<0&&!wh){ISO.left.push(...Cs);continue}
      if(Cs.length>2||hi<0){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}
      const h2=hitNow(b,g,k,new Set(Cs.map(c=>c.r)));
      if(!wh){if(h2){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}hits.splice(hi,1);ISO.left.push(...Cs);continue}
      hits.splice(hi,1);if(h2)hits.push(h2);
      if(wholeOf(b,k)){Cs.forEach(c=>ISO.explained.push({c,b,g,k}));continue}
      ISO.left.push(...Cs)}}
  // 輔助：從板×群組列中找出指定量測項目組的超規焊墊（依偏離排序，供 8.0 單板卡欄位與事實列使用）
  const oosPadsInfo=(rs,ks)=>{const items=[];
    for(const r of rs)for(const k of ks){const sp=specFor(r,k,st),x=r[k];if(x==null||!isFinite(x)||!sp)continue;
      const denom=hasTwoSpec(sp)?(sp.usl-sp.lsl||1):(Math.abs(hasLsl(sp)?sp.lsl:sp.usl)||1);
      if(hasLsl(sp)&&x<sp.lsl)items.push({r,pad:r.pad,k,x,lim:`LSL ${f(sp.lsl,0)}`,sp,dev:(sp.lsl-x)/denom});
      else if(hasUsl(sp)&&x>sp.usl)items.push({r,pad:r.pad,k,x,lim:`USL ${f(sp.usl,0)}`,sp,dev:(x-sp.usl)/denom})}
    items.sort((a,b)=>b.dev-a.dev);
    const seen=new Set(),uItems=[];for(const it of items)if(!seen.has(it.pad+"|"+it.k)){seen.add(it.pad+"|"+it.k);uItems.push(it)}
    return uItems};
  const byB={};hits.forEach(h=>(byB[h.b]=byB[h.b]||[]).push(h));
  for(const b of boards.filter(b=>byB[b])){const hs=byB[b],whole=new Set();
    for(const k of MS){const hk=hs.filter(h=>h.k===k),gs=groups.filter(g=>((idx[b]||{})[g]||[]).some(r=>r[k]!=null));
      if((hk.length>=Math.max(2,Math.ceil(gs.length*.6))&&(hk.every(h=>h.d>0)||hk.every(h=>h.d<0)))||coherentOf(b,k,hk))whole.add(k)}
    if(whole.size){const ks=[...whole],hk=hs.filter(h=>whole.has(h.k)),bRs=boardRows(b),nd=dOf(b),off=ks.every(isOff),zmax=Math.max(...hk.map(h=>Math.abs(h.z)));
      const oos=oosPadsInfo(bRs,ks),expP=ISO.explained.filter(e=>e.b===b&&whole.has(e.k)).map(e=>`${e.b}/${padPos(e.c.r)}`);
      const padList=oos.length?topList([...new Set(oos.map(o=>o.pad))],10):`整板焊墊（${bRs.length} 個，無單點超規）`;
      const obsList=oos.length?topList(oos.map(o=>`${o.pad} ${ks.length>1?lab(o.k)+" ":""}${f(o.x,1)}`),10):ks.map(k=>{const x=hk.filter(h=>h.k===k);return`${lab(k)}平均差 ${sgn(mean(x.map(h=>h.d)))}${f(mean(x.map(h=>h.d)),1)} ${u(k)}`}).join("; ");
      const limList=oos.length?topList([...new Set(oos.map(o=>`${ks.length>1?lab(o.k)+" ":""}${o.lim} ${u(o.k)}`))],10):ks.map(k=>{const sp=st.specs[k];return sp&&hasAnySpec(sp)?`${lab(k)} 規格 ${fmtSpecSpan(sp,0)} ${u(k)}`:"穩健 |z| ≥ 校準門檻"}).join("; ");
      const oosFact=oos.length?[`超規焊墊：${oos.slice(0,10).map(o=>`${o.pad}（${f(o.x,1)} vs ${o.lim} ${u(o.k)}）`).join("、")}${oos.length>10?` 等另 ${oos.length-10} 個`:""}`]:[];
      /* 嚴重只看偏移的量測項目（ks）的超規焊墊：板上其他項目或其他位置的不良與這次偏移無關，不可把整板卡升為嚴重 */
      const noos=new Set(oos.map(o=>o.r)).size,hz=hk.reduce((a,h)=>Math.abs(h.z)>Math.abs(a.z)?h:a);
      add({lv:noos?"ng":"warn",cat:"單板異常", /* 規格內的整板偏移不論 z 多大都只到警示 */sig:{t:"board",b,ks,off,nd,noos,d:Object.fromEntries(ks.map(k=>[k,mean(hk.filter(h=>h.k===k).map(h=>h.d))]))},title:`${b} 整片板${ks.map(lab).join("、")}偏移`,ents:["b:"+b],score:zmax+noos*.3,
        rule_id:"穩健 z 校準門檻（整板異常）",rule_name:`≥60% 元件群組同向偏離其他板中位數（|z| ≥ ${f(robZThr(hz.n),2)}（${hz.n} 板校準）且差 ≥8% 規格寬），或 ≥2 個群組同向達門檻、整板加權偏移達校準門檻且 ≥80% 焊墊所在群組同向；偏移的量測項目有超規焊墊才判嚴重`,metric:ks.map(lab).join("; "),
        boards:b,subboard:subOf(bRs),group:topList([...new Set(hk.map(h=>h.g))],10),refdes:refOf(oos.length?oos.map(o=>o.r):bRs),
        pads:padList,observed:obsList,limit:limList,z:`最大 |z| = ${f(zmax,2)}`,p:`${robZpTxt(hz.n,hz.z)}（${hz.n} 板校準，單次檢定）`,
        explained_pads:[...new Set(expP)],
        facts:ks.map(k=>{const x=hk.filter(h=>h.k===k),d=mean(x.map(h=>h.d));return`${lab(k)}：${x.length} 個元件群組同向偏移，平均差 ${sgn(d)}${f(d,1)} ${u(k)}（穩健 z 最大 ${f(Math.max(...x.map(h=>Math.abs(h.z))),1)}）`}).concat([`本板不良焊墊 ${nd} 個（全部量測項目），其中${ks.map(lab).join("、")}超規 ${noos} 個${pOut.has(b)?"，P′ 圖越界":""}`],oosFact),
        cause:off?"PCB 定位、Mark 點辨識或印刷機對位補償異常（整板平移）":"該板印刷條件與其他板不同：換錫膏、停機後首片、擦拭後首片或支撐異常",conf:off?"高":"中",action:off?ACT.board_off:ACT.board_sh,
        ev:evSeries(ks[0],null,[b]),go:{tab:"sim3d",board:b,metric:ks[0],group:"ALL"}})}
    const loc={};hs.filter(h=>!whole.has(h.k)).forEach(h=>(loc[h.g]=loc[h.g]||[]).push(h));
    for(const g of Object.keys(loc)){const hk=loc[g],ks=hk.map(h=>h.k),rs=(idx[b]||{})[g]||[],nd=rs.filter(bad).length,zmax=Math.max(...hk.map(h=>Math.abs(h.z)));
      const pa=h=>h.k==="volume"||h.k==="area",low=hk.some(h=>pa(h)&&h.d<0),high=hk.some(h=>pa(h)&&h.d>0),off=hk.every(h=>isOff(h.k));
      const oos=oosPadsInfo(rs,ks),expP=ISO.explained.filter(e=>e.b===b&&e.g===g&&ks.includes(e.k)).map(e=>`${e.b}/${padPos(e.c.r)}`);
      const padList=oos.length?topList([...new Set(oos.map(o=>o.pad))],10):topList(rs.map(r=>r.pad),10);
      const obsList=oos.length?topList(oos.map(o=>`${o.pad} ${ks.length>1?lab(o.k)+" ":""}${f(o.x,1)}`),10):hk.map(h=>`${lab(h.k)}平均 ${f(h.v,1)} ${u(h.k)}`).join("; ");
      const limList=oos.length?topList([...new Set(oos.map(o=>`${ks.length>1?lab(o.k)+" ":""}${o.lim}`))],10):hk.map(h=>{const sp=specOfGroup(st,g,h.k);return sp&&hasAnySpec(sp)?`${lab(h.k)} 規格 ${fmtSpecSpan(sp,0)} ${u(h.k)}`:`穩健 |z| ≥ ${f(robZThr(h.n),2)}（${h.n} 板校準）`}).join("; ");
      const oosFact=oos.length?[`超規焊墊：${oos.slice(0,10).map(o=>`${o.pad}（${f(o.x,1)} vs ${o.lim} ${u(o.k)}）`).join("、")}${oos.length>10?` 等另 ${oos.length-10} 個`:""}`]:[];
      /* 嚴重需有偏移量測項目（ks）的超規焊墊：|z| 再大，該區這些項目都在規格內就只到警示；同區其他項目的不良與這次偏移無關。
         原本的 |z| ≥ 6 同樣是常態漸近值，改用校準後的大效果門檻（不低於 6） */
      const noos=new Set(oos.map(o=>o.r)).size,hz=hk.reduce((a,h)=>Math.abs(h.z)>Math.abs(a.z)?h:a);
      const lvLocal=(noos>=2&&hk.some(h=>h.ex>=3))||(noos>=1&&hk.some(h=>Math.abs(h.z)>=robZBig(h.n,6)))?"ng":"warn";
      add({lv:lvLocal,cat:"單板異常",sig:{t:"local",b,g,ks,low,high,off,nd,noos,d:Object.fromEntries(hk.map(h=>[h.k,h.d]))},title:`${b} 的 ${g}：${hk.map(h=>lab(h.k)+(h.d<0?"偏低":"偏高")).join("、")}`,ents:["b:"+b,"g:"+g],score:zmax+noos*.3,
        rule_id:"穩健 z 校準門檻（單板異常）",rule_name:`單板×元件群組平均偏離其他板中位數（|z| ≥ ${f(robZThr(hz.n),2)}（${hz.n} 板校準）、差 ≥8% 規格寬，且 |z| ≥ ${f(robZBig(hz.n),2)} 或超額不良 ≥3；偏移的量測項目有超規焊墊才判嚴重）`,metric:ks.map(lab).join("; "),
        boards:b,subboard:subOf(rs),group:g,refdes:refOf(oos.length?oos.map(o=>o.r):rs),
        pads:padList,observed:obsList,limit:limList,z:hk.map(h=>`${lab(h.k)} z=${f(h.z,2)}`).join("; "),p:`${robZpTxt(hz.n,hz.z)}（${hz.n} 板校準，單次檢定）`,
        explained_pads:[...new Set(expP)],
        facts:hk.map(h=>`${lab(h.k)} 平均 ${f(h.v,1)} ${u(h.k)}，其他板中位數 ${f(h.m,1)}（差 ${sgn(h.d)}${f(h.d,1)}，穩健 z = ${f(h.z,1)}）`).concat([`該區不良焊墊 ${nd} / ${rs.length} 個（全部量測項目），其中${ks.map(lab).join("、")}超規 ${noos} 個${pOut.has(b)?"；本板 P′ 圖越界":""}`],oosFact),
        cause:off?"局部 PCB 漲縮或鋼板開孔位置偏差":low?"該區開孔堵塞、鋼板底面殘錫或擦拭不足；只出現在這片板，屬突發":high?"鋼板與 PCB 局部密合不良（支撐不足、鋼板變形）造成溢錫":"刮刀局部壓力或錫膏滾動異常",conf:low&&noos?"中":"低",action:off?ACT.local_off:low?ACT.local_low:high?ACT.local_high:ACT.local_other,
        ev:evSeries(hk[0].k,g,[b]),go:{tab:"sim3d",board:b,metric:hk[0].k,group:"ALL"}})}}
  Object.assign(C,{SK,hits,nT1,ISO})}

/* 階段 3：系統性問題 */
function detectSystemic(C){
  const{st,groups,gIdx,MS,capSp,capCells,nb,u,add,lab,subOf,refOf,topList,isOff,ACT,evBars,grpMed,spanOf,padPos}=C;
  // 2. 系統性問題：元件群組整體能力不足 / 個別焊墊位置長期偏離（焊墊位置穩健 Cpk，排除單板突發，D-62、N7-5）
  const gPads={};for(const g of groups){const pads={};(gIdx[g]||[]).forEach(r=>{const pad=padPos(r),p=pads[pad]||(pads[pad]={r,pad,rows:[]});p.rows.push(r)});gPads[g]=Object.values(pads).filter(p=>p.rows.length>=5)}
  for(const k of MS)for(const g of groups){
    const sp=capSp(g,k);
    if(!sp||!hasAnySpec(sp)||(hasTwoSpec(sp)&&!(sp.usl>sp.lsl)))continue;
    const P=gPads[g].map(p=>{
      const spP=specFor(p.r,k,st);
      if(!spP||!hasAnySpec(spP)||(hasTwoSpec(spP)&&!(spP.usl>spP.lsl)))return null;
      const vals=p.rows.map(r=>r[k]).filter(v=>v!=null);
      if(vals.length<5)return null;
      const{m,s}=robust(vals);
      return{pad:p.pad,r:p.r,n:vals.length,m,s,cpk:calcCpkVal(m,s,spP)};
    }).filter(p=>p&&isFinite(p.cpk));
    if(P.length<2)continue;const mc=med(P.map(p=>p.cpk));
    if(mc<1){
      const mcFmt=mc>=0.995&&mc<1?f(mc,3):f(mc);
      const worstP=[...P].sort((a,b)=>a.cpk-b.cpk),cc=capCells.find(c=>c.k===k&&c.g===g),nB=P[0]?P[0].n:nb;
      const limStr=`規格 ${fmtSpecSpan(sp,0)} ${u(k)}${k==="hpct"&&st.step&&st.step.on?"（依區域厚度）":""}`;
      const padDetails=worstP.slice(0,10).map(p=>`${p.pad}（中位數 ${f(p.m,1)} ${u(k)}，穩健 Cpk ${p.cpk>=0.995&&p.cpk<1?f(p.cpk,3):f(p.cpk)}）`).join("、")+(worstP.length>10?` 等另 ${worstP.length-10} 個`:"");
      const capCmp=cc?`能力頁 Cpk（板×群組合併 σ）${f(cc.cpk)}（n = ${cc.n}；前者先對每個焊墊位置跨板取中位數與 MAD 再取中位數以排除單板突發與位置間設計差，後者以板×群組組內合併標準差衡量群組整體能力）`:`能力頁 Cpk（板×群組合併 σ）不適用（n < 10）`;
      const refVal=specTgtFallback(sp,hasLsl(sp)&&!hasUsl(sp)?sp.lsl:sp.usl);
      const ruleFormula=hasTwoSpec(sp)?"min(USL−中位數, 中位數−LSL)/(3×1.4826×MAD)":hasLsl(sp)?"(中位數−LSL)/(3×1.4826×MAD)":"(USL−中位數)/(3×1.4826×MAD)";
      add({lv:mc<.67?"ng":"warn",cat:"系統性能力",sig:{t:"sys",g,k,lowSide:med(P.map(p=>p.m))<refVal},title:`${g} ${lab(k)}：焊墊位置穩健 Cpk（中位數）${mcFmt}`,ents:["g:"+g],score:2+(1-mc)*4,
        rule_id:"焊墊位置穩健 Cpk<1.00",rule_name:`每個焊墊位置跨 ${nB} 板：${ruleFormula}，${P.length} 個焊墊位置取中位數 < 1.00`,metric:lab(k),
        boards:"全部板",subboard:subOf(gIdx[g]||[]),group:g,refdes:refOf(worstP.map(p=>p.r)),
        pads:topList(worstP.map(p=>p.pad),10),
        observed:`焊墊位置穩健 Cpk（中位數）${mcFmt}；群組中位數 ${f(med(P.map(p=>p.m)),1)} ${u(k)}`,
        limit:limStr,z:`等效 ${f(3*mc,2)}σ`,p:"不適用（能力指標）",
        facts:[
          `全部板（${nb} 片）：${P.length} 個焊墊位置中 ${P.filter(p=>p.cpk<1).length} 個焊墊位置穩健 Cpk < 1.00；最差位置：${padDetails}`,
          `群組中位數 ${f(med(P.map(p=>p.m)),1)} ${u(k)}，${limStr}`,
          `定義：每個焊墊位置跨 ${nB} 板計算 ${ruleFormula}，${P.length} 個焊墊位置取中位數 = ${f(mc)}；${capCmp}`
        ],
        cause:k==="volume"||k==="area"?"每片板都會發生的系統性問題：開孔設計（面積比）、孔壁品質或錫膏粒徑不適合此元件":isOff(k)?"系統性對位偏差：鋼板開孔或焊墊座標設計偏移":"鋼板厚度或刮刀參數不適合此元件",conf:"中",action:k==="volume"||k==="area"?ACT.sys_va:isOff(k)?ACT.sys_off:ACT.sys_h,
        ev:evBars(`各元件群組${lab(k)}中位數`,groups,grpMed(k),[groups.indexOf(g)],u(k),[sp.lsl,sp.usl].filter(isNumLim)),go:{tab:"capability",group:g,metric:k}})}
    else{const{m:cm,s:cs}=robust(P.map(p=>p.m)),out=P.filter(p=>p.cpk<1&&Math.abs((p.m-cm)/cs)>=4&&Math.abs(p.m-cm)>=(spanOf(k)||0)*.12).sort((a,b)=>a.cpk-b.cpk);
      if(out.length){const limStr=`規格 ${fmtSpecSpan(sp,0)} ${u(k)}（同群組中位數 ${f(cm,1)} ${u(k)}）`;
        add({lv:out.some(p=>p.cpk<.67)?"ng":"warn",cat:"焊墊位置",sig:{t:"pad",g,k,pads:out.map(p=>p.pad)},title:`${g} 有 ${out.length} 個焊墊位置的${lab(k)}長期偏離`,ents:["g:"+g,...out.map(p=>"p:"+p.pad)],score:2+out.length*.3,
          rule_id:"焊墊位置長期偏離（穩健 Cpk<1.00 且 |z|≥4）",rule_name:"個別焊墊位置跨板穩健 Cpk < 1.00 且偏離同群組中位數 |z| ≥ 4、差 ≥ 12% 規格寬",metric:lab(k),
          boards:"全部板",subboard:subOf(out.map(p=>p.r)),group:g,refdes:refOf(out.map(p=>p.r)),
          pads:topList(out.map(p=>p.pad),10),
          observed:topList(out.map(p=>`${p.pad} 中位數 ${f(p.m,1)}（穩健 Cpk ${f(p.cpk)}）`),10),
          limit:limStr,z:topList(out.map(p=>`${p.pad} z=${f((p.m-cm)/cs,1)}`),10),p:"不適用（穩健位置檢定）",
          facts:out.slice(0,10).map(p=>`${p.pad}（全部板）：中位數 ${f(p.m,1)} ${u(k)}（同群組中位 ${f(cm,1)}，規格 ${fmtSpecSpan(sp,0)} ${u(k)}），焊墊位置穩健 Cpk ${f(p.cpk)}`),
          cause:"該位置開孔個別問題（孔壁毛邊、局部堵塞、開孔尺寸誤差）或焊墊設計差異，每片板都會重複",conf:"中",action:ACT.pad,
          ev:evBars(`${g} 各焊墊位置${lab(k)}中位數`,P.map(p=>p.pad),P.map(p=>p.m),out.map(o=>P.indexOf(o)),u(k),[cm]),go:{tab:"control",chart:"imr",pad:out[0].pad,metric:k,group:"ALL"}})}}}}
export { detectSubBoards, detectBoardOutliers, detectSystemic };
