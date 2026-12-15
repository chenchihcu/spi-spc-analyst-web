/* domain/sample-data.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { gauss, rng } from "../core/stats-base.mjs";
/* ============ 範例資料：25 片板 × 116 焊墊 ============ */
function buildLayout(){
  const L=[];
  // U1 QFP-48，0.5mm pitch，四邊各 12 pin，本體中心 (16,20)
  const cx=16,cy=20;
  for(let s=0;s<4;s++)for(let k=0;k<12;k++){const o=(k-5.5)*0.5*1.6;let x,y,w,d;
    if(s===0){x=cx+o;y=cy-7;w=0.4;d=1.5}else if(s===1){x=cx+7;y=cy+o;w=1.5;d=0.4}else if(s===2){x=cx-o;y=cy+7;w=0.4;d=1.5}else{x=cx-7;y=cy-o;w=1.5;d=0.4}
    L.push({comp:"U1",group:"U1 QFP",pad:"U1-"+(s*12+k+1),x,y,w,d,shape:"rect"})}
  // U2 BGA 6x6，0.8mm pitch，中心 (42,14)
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)L.push({comp:"U2",group:"U2 BGA",pad:"U2-"+"ABCDEF"[i]+(j+1),x:42+(j-2.5)*1.6,y:14+(i-2.5)*1.6,w:0.55,d:0.55,shape:"round"});
  // C1-C10 0402
  for(let c=0;c<10;c++)for(let p=0;p<2;p++)L.push({comp:"C"+(c+1),group:"C 0402",pad:"C"+(c+1)+"-"+(p+1),x:34+(c%5)*4.6+p*1.0,y:28+Math.floor(c/5)*4.5,w:0.6,d:0.55,shape:"rect"});
  // R1-R6 0603
  for(let r=0;r<6;r++)for(let p=0;p<2;p++)L.push({comp:"R"+(r+1),group:"R 0603",pad:"R"+(r+1)+"-"+(p+1),x:4+(r%3)*5.5+p*1.6,y:33+Math.floor(r/3)*4,w:0.9,d:0.85,shape:"rect"});
  return L;
}
/* 範例資料
   A：原始試產（含 B13 BGA 堵孔、B09 平移、B21 旋轉、B18 起漂移、刮刀梯度、擦拭週期、刮刀前後差）
   B：改版試產（BGA 開孔加大 + 奈米塗層、縮短補錫週期、擦拭改每 3 片）
   DOE：2³ 全因子印刷參數實驗，每組 3 片 */
function sampleData(opt={}){
  const v=opt.variant||"A",r=rng(opt.seed||(v==="A"?20261013:v==="B"?20261020:20261027)),L=buildLayout(),rows=[],NB=v==="DOE"?24:25;
  for(let b=1;b<=NB;b++){
    let drift=b>=18?-(b-17)*1.6:0,shiftX=b===9?58:0,rot=b===21?1.6:0,clog=b===13,wipeK=1;
    const stroke=b%2?2.2:-2.2,wipePos=(b-1)%(v==="B"?3:5);
    let fac=null,dH=0,dA=0,noise=1;
    if(v!=="A"){drift=0;shiftX=0;rot=0;clog=false}
    if(v==="B")wipeK=.4;
    if(v==="DOE"){const c=Math.floor((b-1)/3);fac={pressure:c&1?9:6,speed:c&2?80:40,sep:c&4?3:.5};
      dH=(fac.pressure===9?-5:0)+(fac.speed===80?-3:0);dA=(fac.speed===80?-2:0)+(fac.sep===3?-3:0);noise=fac.sep===3?1.35:1}
    for(const p of L){
      let hMu=120,aMu=100;
      if(p.group==="U2 BGA"){hMu=113;aMu=v==="B"?99:91}
      if(p.group==="R 0603"){hMu=124;aMu=103}
      hMu+=4-(p.x/60)*8;
      let h=hMu+drift+stroke+dH+gauss(r)*5.2*noise,a=aMu+dA+wipePos*wipeK*(p.group==="U1 QFP"?1.5:0.5)+gauss(r)*5.5*noise;
      if(clog&&p.group==="U2 BGA"&&r()<0.45){a=44+r()*16;h-=14}
      if(p.group==="U1 QFP"&&r()<0.004){a=138+r()*10}
      const vol=(h/120)*a*(1+gauss(r)*0.025);
      const row={board:"B"+String(b).padStart(2,"0"),pad:p.pad,comp:p.comp,group:p.group,x:p.x,y:p.y,w:p.w,d:p.d,shape:p.shape,stroke:b%2?"前":"後",
        height:+h.toFixed(1),area:+a.toFixed(1),volume:+vol.toFixed(1),offx:+(shiftX-rot*(p.y-20)+gauss(r)*13).toFixed(1),offy:+(rot*(p.x-30)+gauss(r)*13).toFixed(1)};
      if(fac)Object.assign(row,fac);rows.push(row);
    }
  }
  return rows;
}
/* PHME 2022（Bitron 產線）欄位格式的範例 CSV：拼板 × 子板、偏移以焊墊尺寸 %、含機台判定碼；子板 4 支撐不足（高度偏低） */
function samplePhmeCSV(){const r=rng(424200),L=buildLayout().filter(p=>p.group!=="U2 BGA"),out=["PanelID,FigureID,ComponentID,PinNumber,PadID,Date,Time,PosX(mm),PosY(mm),Volume(%),Height(um),Area(%),OffsetX(%),OffsetY(%),SizeX,SizeY,Result"];
  let t=8*3600;for(let pn=1;pn<=8;pn++)for(let fg=1;fg<=4;fg++){t+=40;const hh=String(Math.floor(t/3600)).padStart(2,"0"),mm=String(Math.floor(t%3600/60)).padStart(2,"0"),ss=String(t%60).padStart(2,"0");
    L.forEach((p,i)=>{let h=120+gauss(r)*5-(fg===4?7:0),a=100+gauss(r)*5.5;if(r()<.004)a=55+r()*10;const v=h/120*a*(1+gauss(r)*.025);
      const ox=gauss(r)*13/(p.w*10),oy=gauss(r)*13/(p.d*10),res=v<70?"W.Insufficient":Math.abs(ox*p.w*10)>60||Math.abs(oy*p.d*10)>60?"E.Position":"OK";
      out.push([`PN${String(pn).padStart(3,"0")}`,fg,p.comp,p.pad.split("-")[1],i+1,"2026/10/12",`${hh}:${mm}:${ss}`,p.x.toFixed(2),p.y.toFixed(2),v.toFixed(1),h.toFixed(1),a.toFixed(1),ox.toFixed(1),oy.toFixed(1),p.w,p.d,res].join(","))})}
  return out.join("\n")}

export { buildLayout, sampleData, samplePhmeCSV };
