/* core/xy.mjs：量測列的座標判斷（不匯入任何模組；健檢 M11 從 spatial.mjs 抽出，讓 domain/state 不必匯入 spatial 形成循環） */
const realXY=r=>Boolean(r&&!r.gridPos&&Number.isFinite(r.x)&&Number.isFinite(r.y));
const compXY=r=>Boolean(r&&Number.isFinite(r.componentX)&&Number.isFinite(r.componentY));
const spatialXY=r=>realXY(r)?{x:r.x,y:r.y,level:"pad"}:compXY(r)?{x:r.componentX,y:r.componentY,level:"comp"}:null;
const hasSpatialXY=r=>Boolean(spatialXY(r));
export { compXY, hasSpatialXY, realXY, spatialXY };
