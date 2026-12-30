/* core/spatial.mjs：由 src/core/core.mjs 依主題拆出（P1-2 階段 2），內容未改動。 */
import { clsOf } from "./analyze.mjs";
import { S } from "../domain/state.mjs";
import { compXY, hasSpatialXY, realXY, spatialXY } from "./xy.mjs";
/* Number.isFinite：空白座標欄解析為 null，全域 isFinite(null) 會當成 0 */
function buildSpatialPoints(rows,metricKey,preRows){
  const coordRows=preRows||[];
  let hasPad=false;
  if(!preRows){
    for(const r of rows){
      const v=r[metricKey];
      if(v==null||!isFinite(v))continue;
      const xy=spatialXY(r);
      if(!xy)continue;
      if(xy.level==="pad")hasPad=true;
      coordRows.push({r,xy,v});
    }
  }else{
    for(const item of coordRows)if(item.xy.level==="pad"){hasPad=true;break}
  }
  const coordLevel=hasPad?"pad":coordRows.length?"comp":"none";
  const grpMeans={};
  for(const{r,xy,v}of coordRows){
    if(coordLevel==="pad"&&xy.level!=="pad")continue;
    (grpMeans[r.group]=grpMeans[r.group]||[]).push(v);
  }
  for(const g in grpMeans){const a=grpMeans[g];grpMeans[g]=a.reduce((s,x)=>s+x,0)/a.length}
  const ptMap=new Map();
  for(const{r,xy,v}of coordRows){
    if(coordLevel==="pad"&&xy.level!=="pad")continue;
    // 連板同名焊墊在不同子板是不同位置：名稱帶子板，不平均成一點（寫法同 app/spot.mts 的 spotLabel）
    const nm=coordLevel==="pad"?r.pad:(r.comp||r.pad),key=r.figure==null||r.figure===""?nm:`${nm} · 子板 ${r.figure}`;
    let p=ptMap.get(key);
    if(!p)ptMap.set(key,p={pad:key,x:xy.x,y:xy.y,resSum:0,cnt:0});
    p.resSum+=(v-(grpMeans[r.group]||0));
    p.cnt++;
  }
  let pts=[];
  for(const p of ptMap.values())pts.push({pad:p.pad,x:p.x,y:p.y,val:p.resSum/p.cnt});
  // B9：超過 500 點系統性抽樣，必須揭露抽樣數/總數，群聚判定不得假裝全量
  const totalN=pts.length;
  if(pts.length>500){
    const step=Math.ceil(pts.length/500);
    pts=pts.filter((_,idx)=>idx%step===0);
  }
  return{coordRows,coordLevel,pts,sampled:pts.length<totalN,sampledN:pts.length,totalN};
}
const HIGH_DENSITY_3D_THRESHOLD=2500;
function densityColor(d){
  // N18：密度未知（NaN/缺值）畫灰，不得以 0 密度（綠，附近沒有不良）代替
  if(d==null||!Number.isFinite(+d))return "#94a3b8";
  const v=Math.max(0,Math.min(1,+d));
  const c0=[16,185,129],c1=[245,158,11],c2=[239,68,68];
  const t=v<=0.25?v/0.25:(v-0.25)/0.75,a=v<=0.25?c0:c1,b=v<=0.25?c1:c2;
  const h=x=>Math.round(x).toString(16).padStart(2,"0");
  return "#"+h(a[0]+(b[0]-a[0])*t)+h(a[1]+(b[1]-a[1])*t)+h(a[2]+(b[2]-a[2])*t);
}
function computeLocalOosDensity(rows,coordGetter,clsFn){
  const out=new Map();
  if(!Array.isArray(rows)||!rows.length)return out;
  const getC=typeof coordGetter==="function"?coordGetter:(r=>realXY(r)?r:null);
  const getCls=typeof clsFn==="function"?clsFn:clsOf(S);
  const byXY=new Map();
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
  for(let i=0;i<rows.length;i++){
    const r=rows[i],p=getC(r);
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))continue;
    if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;
    if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y;
    const key=p.x+"\0"+p.y;
    let node=byXY.get(key);
    if(!node)byXY.set(key,node={x:p.x,y:p.y,tot:0,bad:0,rows:[]});
    node.tot++;
    const codes=getCls(r);
    if(codes&&codes.length)node.bad++;
    node.rows.push(r);
  }
  const nodes=[...byXY.values()];
  if(!nodes.length)return out;
  let R=5;
  if(nodes.length>1){
    const area=Math.max(1,(maxX-minX)*(maxY-minY));
    const cs0=Math.max(0.5,Math.sqrt(area/nodes.length)*2);
    const grid0=new Map();
    for(const n of nodes){
      const k=Math.floor(n.x/cs0)+","+Math.floor(n.y/cs0);
      let b=grid0.get(k);if(!b)grid0.set(k,b=[]);b.push(n);
    }
    const nn=[],step=Math.max(1,Math.floor(nodes.length/200));
    for(let i=0;i<nodes.length;i+=step){
      const u=nodes[i],gx=Math.floor(u.x/cs0),gy=Math.floor(u.y/cs0);
      let best=Infinity;
      for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
        const b=grid0.get((gx+dx)+","+(gy+dy));
        if(!b)continue;
        for(const v of b){
          if(v===u)continue;
          const d2=(v.x-u.x)**2+(v.y-u.y)**2;
          if(d2>0&&d2<best)best=d2;
        }
      }
      if(!Number.isFinite(best)&&nodes.length<=400){
        for(const v of nodes){
          if(v===u)continue;
          const d2=(v.x-u.x)**2+(v.y-u.y)**2;
          if(d2>0&&d2<best)best=d2;
        }
      }
      if(Number.isFinite(best))nn.push(Math.sqrt(best));
    }
    if(nn.length){
      nn.sort((a,b)=>a-b);
      const medP=nn[Math.floor(nn.length/2)];
      R=Math.max(3,Math.min(12,3*medP));
    }else{
      const span=Math.hypot(maxX-minX,maxY-minY);
      R=span>0?Math.max(3,Math.min(12,0.1*span)):5;
    }
  }
  const grid=new Map();
  for(const n of nodes){
    const k=Math.floor(n.x/R)+","+Math.floor(n.y/R);
    let b=grid.get(k);if(!b)grid.set(k,b=[]);b.push(n);
  }
  const R2=R*R+1e-9;
  for(const u of nodes){
    const gx=Math.floor(u.x/R),gy=Math.floor(u.y/R);
    let tot=0,bad=0;
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const b=grid.get((gx+dx)+","+(gy+dy));
      if(!b)continue;
      for(const v of b){
        if((v.x-u.x)**2+(v.y-u.y)**2<=R2){tot+=v.tot;bad+=v.bad;}
      }
    }
    const dens=tot>0?bad/tot:0;
    for(const r of u.rows)out.set(r,dens);
  }
  return out;
}

export { HIGH_DENSITY_3D_THRESHOLD, buildSpatialPoints, compXY, computeLocalOosDensity, densityColor, hasSpatialXY, realXY, spatialXY };
