/* render/view3d.mjs：3D 模擬共用的基礎——載入 three.js、焊墊位置與推估尺寸、WebGL 畫不出來時的判斷。場景在 sim3d-scene.mjs。 */
import { GERBER, aperture, realXY } from "../core/core.mjs";
/* 位置的暫存：同一份量測列與板面圖檔只算一次 */
const T={pos:null};
/* 同一元件的第 i 個焊墊（共 n 個）相對元件中心的示意偏移 [dx,dy]（mm），pitch 為建議間距 */
function spreadOffset(i,n,pitch){
  if(!(n>1))return[0,0];
  /* 置中方格：每列左右置中；最後一列不滿時整體上下平移，讓平均落在元件中心 */
  const c=Math.ceil(Math.sqrt(n)),R=Math.ceil(n/c),last=n-c*(R-1),row=Math.floor(i/c),col=i%c,cnt=row===R-1?last:c;
  const yMean=(last-c)*((R-1)/2)/n;
  return[(col-(cnt-1)/2)*pitch,(row-(R-1)/2-yMean)*pitch];
}
/* 僅在封裝欄明確標註標準 EIA 尺寸碼時作為幾何參考依據，絕不從位號猜測 */
function resolveComponentSpec(pkgRaw, compRaw, pinCount){
  const EIA_CHIP_SPECS=resolveComponentSpec._specs||(resolveComponentSpec._specs={
    "0201":{bodyL:0.60,bodyW:0.30,padL:0.35,padW:0.35,pitchX:0.55},
    "0402":{bodyL:1.00,bodyW:0.50,padL:0.55,padW:0.60,pitchX:1.00},
    "0603":{bodyL:1.60,bodyW:0.80,padL:0.85,padW:0.90,pitchX:1.60},
    "0805":{bodyL:2.00,bodyW:1.25,padL:1.05,padW:1.30,pitchX:2.00},
    "1206":{bodyL:3.20,bodyW:1.60,padL:1.15,padW:1.65,pitchX:3.00},
    "1210":{bodyL:3.20,bodyW:2.50,padL:1.15,padW:2.50,pitchX:3.00},
    "2010":{bodyL:5.00,bodyW:2.50,padL:1.30,padW:2.50,pitchX:4.50},
    "2512":{bodyL:6.35,bodyW:3.20,padL:1.40,padW:3.20,pitchX:5.80}
  });
  const p=String(pkgRaw||"").trim().toUpperCase();
  const c=String(compRaw||"").trim().toUpperCase();
  const n=pinCount||2;
  const mEia=p.match(/(?:^|[^0-9])(0201|0402|0603|0805|1206|1210|2010|2512)(?:[^0-9]|$)/);
  if(mEia&&n<=2){
    const d=EIA_CHIP_SPECS[mEia[1]];
    return{family:"eia_chip",name:p,bodyL:d.bodyL,bodyW:d.bodyW,bodyH:0.25,padL:d.padL,padW:d.padW,padShape:"rect",nPins:2,pitchX:d.pitchX,pitchY:0,grounded:true,basis:"eia"};
  }
  const isBga=/BGA/i.test(p);
  return{family:"schematic",name:p||c||"PART",bodyL:null,bodyW:null,bodyH:null,padL:0.7,padW:0.7,padShape:isBga?"round":"rect",nPins:n,pitchX:0.98,pitchY:0.98,grounded:false,basis:"none"};
}
/* 計算無實測／Gerber 座標時，元件中心示意焊墊旋轉展開位置與尺寸 */
function calcPadOffsetAndGeom(spec, pinIdx, pinCount, rot){
  const n=pinCount||spec.nPins||2;
  const i=pinIdx||0;
  let dx=0,dy=0;
  if(n===1){
    dx=0;dy=0;
  }else if(n===2){
    const p=spec.pitchX||0.98;
    dx=(i===0?-p/2:p/2);
    dy=0;
  }else{
    const pitch=Math.max(spec.padL||0.7,spec.padW||0.7)*1.4;
    if(typeof spreadOffset==="function")[dx,dy]=spreadOffset(i,n,pitch);
    else{const c=Math.ceil(Math.sqrt(n)),R=Math.ceil(n/c),last=n-c*(R-1),row=Math.floor(i/c),col=i%c,cnt=row===R-1?last:c,yMean=(last-c)*((R-1)/2)/n;[dx,dy]=[(col-(cnt-1)/2)*pitch,(row-(R-1)/2-yMean)*pitch]}
  }
  const rad=(rot||0)*Math.PI/180;
  const cos=Math.cos(rad),sin=Math.sin(rad);
  const rx=dx*cos-dy*sin;
  const ry=dx*sin+dy*cos;
  const isRot90=Math.abs(sin)>Math.abs(cos);
  const pL=spec.padL||0.7,pW=spec.padW||0.7;
  const w=isRot90?pW:pL;
  const d=isRot90?pL:pW;
  return{x:rx,y:ry,w,d,shape:spec.padShape||"rect"};
}
function invLayoutTransform(tf, gx, gy){
  if(!tf)return[gx,gy];
  const ux=gx-(tf.tx||0),uy=gy-(tf.ty||0),o=tf.o||0,r=o%4;
  const mx=r===0?ux:r===1?uy:r===2?-ux:-uy;
  const y=r===0?uy:r===1?-ux:r===2?-uy:ux;
  return[o>=4?-mx:mx,y];
}
function fwdLayoutTransform(tf, x, y){
  if(!tf)return[x,y];
  if(typeof GERBER!=="undefined"&&typeof GERBER.layoutTransform==="function")return GERBER.layoutTransform(tf,x,y);
  const o=tf.o||0,mx=o>=4?-x:x,r=o%4;
  const px=r===0?mx:r===1?-y:r===2?-mx:y,py=r===0?y:r===1?mx:r===2?-y:-mx;
  return[px+(tf.tx||0),py+(tf.ty||0)];
}
function gerberPadToBoard(gp, tf, inverse){
  const p=inverse?invLayoutTransform(tf,gp.x,gp.y):[gp.x,gp.y];
  const swap=inverse&&tf&&((tf.o||0)%4)%2===1;
  /* D14：3D 只畫圓／矩形，非圓非矩形（橢圓 o、多邊形 p、巨集 m 等）一律以矩形示意，標記供計數揭露 */
  return{x:p[0],y:p[1],w:swap?gp.h:gp.w,d:swap?gp.w:gp.h,shape:gp.s==="c"?"round":"rect",shapeSimplified:gp.s!=null&&gp.s!=="c"&&gp.s!=="r"};
}
/* 3D 示意位置：優先實測 X/Y → Gerber 板面圖檔焊墊 → 受控元件中心展開 → 虛擬格狀；不寫回量測列 r.x/r.y */
function pos3D(rows,rawL=null){
  let L=rawL&&rawL.level&&rawL.level!=="none"&&!rawL.error&&rawL.geom&&Array.isArray(rawL.geom.pads)?rawL:null;
  if(T.pos&&T.pos.rows===rows&&T.pos.layout===L)return T.pos.map;
  const hasRealBoard=rows.some(realXY);
  /* D13：實測座標與 Gerber 座標混用前先驗證座標框——有實測列時，Gerber 焊墊（經 tf 反轉換回板面框）
     的外框須與實測外框重疊；完全不重疊代表兩者不在同一座標框（X2 對應 tf=null 時尤其），
     不得直接混畫，整份圖檔位置不用，退回元件中心/網格（來源計數會揭露）。 */
  if(L&&hasRealBoard){
    let rx0=Infinity,ry0=Infinity,rx1=-Infinity,ry1=-Infinity;
    for(const r of rows)if(realXY(r)){rx0=Math.min(rx0,r.x);ry0=Math.min(ry0,r.y);rx1=Math.max(rx1,r.x);ry1=Math.max(ry1,r.y)}
    /* 用全板外框 geom.box 比對（對應子集的外框可能合法地不與實測子集重疊）；無外框時不猜、不擋 */
    const box=L.geom.box;
    if(Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)){
      const cs=[[box[0],box[1]],[box[0],box[3]],[box[2],box[1]],[box[2],box[3]]].map(([x,y])=>gerberPadToBoard({x,y,w:0,h:0,s:"r"},L.tf,true));
      const gx0=Math.min(...cs.map(p=>p.x)),gy0=Math.min(...cs.map(p=>p.y)),gx1=Math.max(...cs.map(p=>p.x)),gy1=Math.max(...cs.map(p=>p.y));
      if(gx1<rx0||gx0>rx1||gy1<ry0||gy0>ry1)L=null;
    }
  }
  const map=new Map(),byLayoutComp=new Map(),byComp=new Map(),gridRows=[];
  for(const r of rows){
    if(realXY(r)){map.set(r,{x:r.x,y:r.y,est:false,grid:false});continue}
    if(L&&r.comp!=null&&r.comp!==""){
      const compKey=JSON.stringify([r.figure??"","comp",r.comp]);
      if(L.level==="pad"&&L.pinPad&&L.pinPad[compKey]){
        const pre=String(r.comp)+"-",padStr=String(r.pad??"");
        const pin=padStr.startsWith(pre)?padStr.slice(pre.length):padStr;
        const padIdx=L.pinPad[compKey][pin];
        if(Number.isInteger(padIdx)&&L.geom.pads[padIdx]){
          const gp=gerberPadToBoard(L.geom.pads[padIdx],L.tf,hasRealBoard);
          const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
          const pt={x:gp.x,y:gp.y,est:false,grid:false};
          const props={layout:{value:"pad"},padIdx:{value:padIdx},shapeSimplified:{value:gp.shapeSimplified}};
          if(useGeom){props.w={value:gp.w};props.d={value:gp.d};props.shape={value:gp.shape}}
          Object.defineProperties(pt,props);
          map.set(r,pt);
          continue;
        }
      }
      if(L.matched&&Array.isArray(L.matched[compKey])&&L.matched[compKey].length){
        const k=r.board+"\0"+compKey;
        let g=byLayoutComp.get(k);if(!g)byLayoutComp.set(k,g={compKey,rows:[]});
        g.rows.push(r);
        continue;
      }
    }
    if(Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){
      const k=r.board+"\0"+(r.figure??"")+"\0"+(r.comp||r.pad);let g=byComp.get(k);if(!g)byComp.set(k,g=[]);g.push(r);
      continue;
    }
    if(Number.isFinite(r.x)&&Number.isFinite(r.y)){gridRows.push(r)}
  }
  for(const g of byLayoutComp.values()){
    const idxList=L.matched[g.compKey];
    const pads=[...new Set(g.rows.map(r=>r.pad))].sort(),idx=new Map(pads.map((p,i)=>[p,i]));
    for(const r of g.rows){
      const pi=idx.get(r.pad);
      if(pi<idxList.length&&L.geom.pads[idxList[pi]]){
        const padIdx=idxList[pi];
        const gp=gerberPadToBoard(L.geom.pads[padIdx],L.tf,hasRealBoard);
        const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
        const pt={x:gp.x,y:gp.y,est:true,grid:false};
        const props={layout:{value:L.level},padIdx:{value:padIdx},shapeSimplified:{value:gp.shapeSimplified}};
        if(useGeom){props.w={value:gp.w};props.d={value:gp.d};props.shape={value:gp.shape}}
        Object.defineProperties(pt,props);
        map.set(r,pt);
      }else if(Number.isFinite(r.componentX)&&Number.isFinite(r.componentY)){
        const k=r.board+"\0"+(r.figure??"")+"\0"+(r.comp||r.pad);let fb=byComp.get(k);if(!fb)byComp.set(k,fb=[]);fb.push(r);
      }else if(Number.isFinite(r.x)&&Number.isFinite(r.y)){
        gridRows.push(r);
      }
    }
  }
  for(const g of byComp.values()){
    const pads=[...new Set(g.map(r=>r.pad))].sort(),idx=new Map(pads.map((p,i)=>[p,i]));
    const first=g[0],pkg=first.pkg||first.placePkg,comp=first.comp||first.pad,rot=Number.isFinite(+first.componentRot)?+first.componentRot:0;
    const spec=resolveComponentSpec(pkg,comp,pads.length);
    for(const r of g){
      const pi=idx.get(r.pad);
      const geom=calcPadOffsetAndGeom(spec,pi,pads.length,rot);
      /* 僅於 3D 位置 Map 保存無實測尺寸焊墊的推算封裝幾何，嚴禁原地改寫 rows 污染 DFM／統計 */
      const useGeom=Boolean(r.dimAssumed||r.w==null||r.d==null);
      const xy=(!hasRealBoard&&L&&L.tf)?fwdLayoutTransform(L.tf,r.componentX+geom.x,r.componentY+geom.y):[r.componentX+geom.x,r.componentY+geom.y];
      const swap=!hasRealBoard&&L&&L.tf&&((L.tf.o||0)%4)%2===1;
      const pt={x:xy[0],y:xy[1],est:true,grid:false};
      if(useGeom)Object.defineProperties(pt,{w:{value:swap?geom.d:geom.w},d:{value:swap?geom.w:geom.d},shape:{value:geom.shape}});
      map.set(r,pt);
    }
  }
  for(const r of gridRows){
    map.set(r,{x:r.x,y:r.y,est:true,grid:true});
  }
  T.pos={rows,layout:L,map};return map;
}
function padAperture3D(r,pos,st){
  const ap=aperture(r,st);
  if(pos&&(ap.src==="同焊墊"||ap.src.startsWith("縮減"))&&r.dimAssumed&&pos.w!=null&&pos.d!=null){
    const g=(st.aperture&&st.aperture.groups&&st.aperture.groups[r.group])||{},k=1-(g.red||0)/100;
    const sh=pos.shape||ap.shape;
    return{L:pos.w*k,W:(sh==="round"?pos.w:pos.d)*k,shape:sh,src:ap.src};
  }
  return ap;
}
/* 保守判定：-1 代表量不到，視為正常，避免蓋住正常畫面；底板一定會畫，所以空板 alpha=0 仍算失敗 */
function diag3D(d){
  if(!d)return null;
  if(!d.connected)return"3D 畫布未掛載到頁面。";
  if(!(d.w>0&&d.h>0))return"3D 畫布尺寸為 0，無法繪製。";
  if(d.lost)return"WebGL 繪圖內容已遺失（context lost）。";
  if(d.nan>0)return`3D 場景有 ${d.nan} 個物件座標無效（NaN），是資料座標問題，不是顯示卡問題。`;
  if(d.calls===0)return"WebGL 未執行任何繪製。";
  if(d.alpha===0)return"WebGL 已執行但畫面空白（可能是顯示卡驅動或硬體加速未開啟）。";
  return null;
}
/* three.js 只在第一次開啟 3D 時載入（約 540 KB），只用網站自帶檔：CSP 只允許本站腳本，新版也沒有一般腳本版的 CDN 檔 */
let threeP=null;
function loadScript(src,ms=2500,integrity){return new Promise((ok,no)=>{const s=document.createElement("script");s.src=src;if(integrity){s.integrity=integrity;s.crossOrigin="anonymous"}let done=false;const tm=setTimeout(()=>{if(done)return;done=true;s.remove();no(new Error("載入腳本逾時: "+src))},ms);s.onload=()=>{if(done)return;done=true;clearTimeout(tm);ok()};s.onerror=()=>{if(done)return;done=true;clearTimeout(tm);s.remove();no(new Error(src))};document.head.appendChild(s)})}
function ensureThree(){if(window.THREE)return Promise.resolve();return threeP||(threeP=loadScript("vendor/three-r188.min.js",20000).catch(e=>{threeP=null;throw e}))}
export { T, calcPadOffsetAndGeom, diag3D, ensureThree, loadScript, padAperture3D, pos3D, resolveComponentSpec };
