/* core/detect-setup.mjs：問題偵測的準備——索引、快取、不良板界限與產生問題卡的輔助函式 */
import { hpctOf } from "./analyze.mjs";
import { mean } from "./stats-base.mjs";
import { hasTwoSpec, classify } from "../domain/scope.mjs";
import { padThk, METRICS, metricUnit } from "../domain/state.mjs";
import { med } from "./issues-stats.mjs";

/* 階段 0：共用的索引、快取、不良板界限與輔助函式 */
function setupDetect(st){
  const R=st.rows;
  const stOff=!st.step||!st.step.on,baseThk=st.stencil||120;for(const r of R)if(st.heightUnit!=="unknown"&&r.height!=null)r.hpct=hpctOf(r.height,stOff?baseThk:padThk(r,st));else delete r.hpct;
  const boards=[...new Set(R.map(r=>r.board))],groups=[...new Set(R.map(r=>r.group))],nb=boards.length,nPads=new Set(R.map(r=>r.pad)).size;
  const MS=["volume",st.heightUnit!=="unknown"&&R.some(r=>r.height!=null)?"hpct":null,"area","offx","offy"].filter(k=>k&&R.some(r=>r[k]!=null));
  const lab=k=>METRICS[k].short,u=k=>metricUnit(k,st),isOff=k=>k==="offx"||k==="offy",sgn=v=>v>0?"+":"";
  const spanOf=k=>{const s=st.specs[k];return s&&hasTwoSpec(s)&&s.usl>s.lsl?s.usl-s.lsl:NaN};
  const idx={};for(const r of R)((idx[r.board]=idx[r.board]||{})[r.group]=idx[r.board][r.group]||[]).push(r);
  const brC={},boardRows=b=>brC[b]||(brC[b]=Object.values(idx[b]||{}).flat());
  const badM=new Map(),bad=r=>{let v=badM.get(r);if(v===undefined){v=classify(r,st.specs,st).length>0;badM.set(r,v)}return v};
  const fmtBoards=idxs=>{const s=[...new Set(idxs)].sort((a,b)=>a-b);if(!s.length)return"不適用";let con=s.length>=2;for(let i=1;i<s.length;i++)if(s[i]!==s[i-1]+1){con=false;break}return con?`${boards[s[0]]}–${boards[s[s.length-1]]}`:topList(s.map(i=>boards[i]),10)};
  const topList=(arr,max=10)=>arr.length<=max?arr.join("; "):arr.slice(0,max).join("; ")+`; 另 ${arr.length-max} 個`;
  const refOf=rs=>{const cs=[...new Set(rs.map(r=>r.comp||(r.pad&&r.pad.includes("-")?r.pad.split("-")[0]:null)).filter(Boolean))];return cs.length?topList(cs,10):"不適用（無元件位號欄）"};
  const subOf0=rs=>{const fs=[...new Set(rs.map(r=>r.figure).filter(x=>x!=null))];return fs.length?topList(fs.map(x=>"子板 "+x),10):"不適用（單板或無子板欄）"};
  let subAll=null;const subOf=rs=>rs===R?(subAll===null?(subAll=subOf0(R)):subAll):subOf0(rs); /* 全部列的子板清單只算一次 */
  const ACT={
    unit:"檢查匯入欄位的量測單位與規格設定（LSL／目標／USL）是否一致",
    fig:"檢查拼板各子板的頂針支撐位置、拼板翹曲與刮刀壓力分布",
    board_off:"檢查 PCB 定位夾持、Mark 點辨識與印刷機對位補償參數",
    board_sh:"確認該板是否為停機／換錫膏／擦拭後首片，並檢查板底支撐",
    local_off:"檢查該元件區域的鋼板開孔位置與局部 PCB 漲縮",
    local_low:"清潔該區鋼板開孔與底面殘錫，確認擦拭與脫模狀況",
    local_high:"檢查該區 PCB 支撐頂針與鋼板密合度，防止溢錫",
    local_other:"檢查該區刮刀局部壓力與錫膏滾動狀況",
    sys_va:"檢討該元件群組的鋼板開孔面積比、孔壁品質與錫膏粒徑匹配",
    sys_off:"檢討鋼板開孔座標或焊墊設計偏移，執行常數對位補償",
    sys_h:"檢討鋼板厚度（或階梯局部減薄）與刮刀壓力／速度參數",
    pad:"檢查該焊墊對應之鋼板開孔（毛邊、局部堵塞、尺寸誤差）與焊墊設計",
    drift_off:"檢查印刷機對位機構漂移或不同批次 PCB 漲縮差異",
    drift_dn:"確認加錫膏與擦拭時間點，檢查錫膏是否乾化、滾動量不足或開孔逐漸堵塞",
    drift_up:"確認是否剛補加新錫膏、刮刀壓力變化或擦拭後殘錫累積",
    grad:"檢查刮刀兩端壓力平衡、平行度、刃口磨耗與 PCB 支撐平整度",
    stroke:"校正前後刮刀的壓力、角度與速度至一致，並檢查刀刃磨耗",
    wipe:"縮短鋼板自動擦拭間隔，或改用濕擦／真空擦拭並檢查溶劑量",
    align_tr:"調整印刷機 X／Y 對位補償值並檢查 Mark 點光學辨識設定",
    align_ro:"檢查 PCB 輸送夾持定位機構、頂針高度與兩側 Mark 點對位",
    align_sc:"檢查鋼板張力是否衰減或 PCB 批次漲縮，必要時套用鋼板縮放補償",
    dfm:"依 IPC-7525 調整開孔尺寸或改用階梯鋼板減薄，使面積比 ≥ 0.66、寬厚比 ≥ 1.5",
    lowte:"評估採用奈米塗層／電鑄鋼板、改用較細錫膏粒徑（Type 4/5）或微調脫模速度",
    msa:"核對 SPI 機台程式內的鋼板厚度（含階梯區）與基準面校正設定",
    iso:"於 AOI／目檢特別確認所列極端焊墊是否少錫、連錫或拉尖，並清潔對應鋼板開孔",
    nelson:"對照命中板的生產紀錄（換線、補錫、擦拭、停機）與其他問題卡，確認特殊原因",
    repeated:"檢查該焊墊對應之鋼板開孔磨損／堵塞、孔壁殘錫與底面清潔度，並確認該處 PCB 支撐（頂針）是否到位",
    mcd:"檢查該元件群組對應開孔形狀與脫模狀況，並確認目檢或 AOI 是否有連錫或少錫風險"
  };
  const F=[];let id=0;const add=o=>F.push({id:++id,explained_pads:[],same_phenomenon:[],corrob:[],...o});
  const bPos=new Map(boards.map((b,i)=>[b,i]));
  const dg={};groups.forEach(g=>{dg[g]=new Array(nb).fill(0)});
  const bDef=boards.map((b,bi)=>{const bg=idx[b]||{};let totN=0,totD=0;for(const g of groups){const rs=bg[g];if(!rs)continue;totN+=rs.length;let d=0;for(let j=0;j<rs.length;j++)if(bad(rs[j]))d++;dg[g][bi]=d;totD+=d}return{b,n:totN,d:totD}});
  const bDefMap=new Map(bDef.map(x=>[x.b,x])),dOf=b=>bDefMap.get(b)?.d||0;
  const pbar=bDef.reduce((s,x)=>s+x.d,0)/Math.max(1,bDef.reduce((s,x)=>s+x.n,0));
  // P' 圖（Laney）界限：σz 由標準化值的移動全距估計，避免每板焊墊多時大量誤報
  const pzs=bDef.map(x=>x.n&&pbar>0&&pbar<1?(x.d/x.n-pbar)/Math.sqrt(pbar*(1-pbar)/x.n):0),pzm=pzs.slice(1).map((z,i)=>Math.abs(z-pzs[i])),sigZ=pzm.length&&pbar>0&&pbar<1?mean(pzm)/1.128||1:1;
  const pOut=new Set(bDef.filter(x=>x.n&&x.d/x.n>pbar+3*sigZ*Math.sqrt(pbar*(1-pbar)/x.n)).map(x=>x.b));
  const bMeanCache={},bCountCache={};
  const boardMeans=k=>{if(bMeanCache[k])return bMeanCache[k];const res=new Array(nb),counts=new Array(nb);for(let bi=0;bi<nb;bi++){const bg=idx[boards[bi]]||{};let sum=0,cnt=0;for(const g of groups){const rs=bg[g];if(!rs)continue;for(let j=0;j<rs.length;j++){const val=rs[j][k];if(val!=null){sum+=val;cnt++}}}counts[bi]=cnt;res[bi]=cnt?sum/cnt:NaN}bCountCache[k]=counts;return bMeanCache[k]=res};
  // 證據小圖資料：每個發現附一張可直接在卡片上看的迷你圖
  const evSeries=(k,g,hi,title,values,mark)=>({type:"series",title:title||`各板平均${lab(k)}${g?"（"+g+"）":""}`,unit:u(k),labels:boards,values:values||boards.map(b=>{const rs=g?((idx[b]||{})[g]||[]):boardRows(b),v=rs.map(r=>r[k]).filter(v=>v!=null);return v.length?mean(v):NaN}),hi:hi.map(b=>boards.indexOf(b)).filter(i=>i>=0),mark});
  const evBars=(title,labels,values,hi,unit,ref)=>({type:"bars",title,labels,values,hi,unit,ref:ref||[]});
  const gRows=new Map(groups.map(g=>[g,[]]));for(const r of R)gRows.get(r.group).push(r);   // 群組索引（列順序與逐群組篩選相同）
  const gmC={},grpMed=k=>gmC[k]||(gmC[k]=groups.map(x=>med(gRows.get(x).map(r=>r[k]).filter(v=>v!=null))));
  return{st,R,boards,groups,nb,nPads,MS,lab,u,isOff,sgn,spanOf,idx,boardRows,bad,fmtBoards,topList,refOf,subOf,ACT,F,add,bPos,dg,dOf,pOut,boardMeans,evSeries,evBars,gRows,grpMed}}
export { setupDetect };
