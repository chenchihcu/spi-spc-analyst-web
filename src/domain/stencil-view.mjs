/* 鋼板開孔表的每列數值：現行版「鋼板規格設定 → 鋼板開孔設定」與新版面「鋼板設定」共用同一份，判讀規則與 detectIssues 相同。
   st：分析狀態（rows、aperture、stencil、step）。每個元件群組一列：
   g 群組；noGeo 缺焊墊尺寸（0.7 mm 估算幾何不判定面積比）；r 代表焊墊；c 群組開孔設定；a 實際開孔；ars 各焊墊面積比；
   asp 最小寬厚比；arMin 最小面積比；tmax 面積比 ≥ 0.66 的最大鋼板厚度；thk 鋼板厚度（階梯時以 / 分隔）；st 判讀 na/ok/warn/ng；tip 說明 */
import { aperture, areaRatio, aspectRatio, f, geomAssumed, maxThkForAR, padReps, padThk } from "../core/core.mjs";

export function apertureRows(st) {
  const groups = [...new Set(st.rows.map((r) => r.group))];
  return groups.map((g) => {
    const ps0 = padReps(st.rows.filter((r) => r.group === g)), geo = ps0.filter((p) => !geomAssumed(p, st)), noGeo = !geo.length, ps = noGeo ? ps0 : geo, r = ps[0], c = (st.aperture && st.aperture.groups && st.aperture.groups[g]) || {}, a = aperture(r, st), ars = noGeo ? [NaN] : ps.map((p) => areaRatio(p, st)), asp = noGeo ? NaN : Math.min(...ps.map((p) => aspectRatio(p, st))), arMin = Math.min(...ars), tmax = noGeo ? NaN : Math.min(...ps.map((p) => maxThkForAR(p, st))), thk = [...new Set(ps0.map((p) => padThk(p, st)))].join("/");
    /* 0.7 mm 估算幾何不判定面積比（與 detectIssues 同一規則） */
    const lv = noGeo ? "na" : arMin < .66 || asp < 1.5 ? "ng" : arMin < .75 ? "warn" : "ok", tip = noGeo ? "缺焊墊／開孔尺寸，面積比無法判定；請填寫指定 L × W" : arMin < .66 ? `AR 不足：改用 ≤ ${f(tmax, 0)} µm（可用階梯鋼板局部減薄）或加大開孔` : asp < 1.5 ? "寬厚比 < 1.5，細間距易堵孔" : arMin < .75 ? "接近下限，建議使用奈米塗層或電鑄鋼板" : "符合 IPC-7525";
    return { g, noGeo, r, c, a, ars, asp, arMin, tmax, thk, st: lv, tip };
  });
}
