/* 應用層：大量資料點的顯示降採樣（稽核 A11/D10/D11）。
   原則：統計、判定、匯出永遠用全部資料；只有畫面上的 DOM 節點／3D 實例有量化上限。
   降採樣一律揭露原始/顯示數量（downsampleNote），不得默默丟資料；
   不良/標記等優先點全留，即使因此超過上限（正確性優先於效能上限）。 */

/** 點雲圖（散佈、偏移向量）單圖 DOM 點數上限 */
export const CHART_POINT_CAP = 5000;
/** 平行座標單圖線數上限（每條一筆量測） */
export const PARALLEL_CAP = 1000;
/** 板面位置圖單圖位置數上限（每點一個 SVG 節點） */
export const BOARD_MAP_CAP = 5000;
/** 圖表資料表單表列數上限（讀屏替代面同樣是 DOM） */
export const CHART_TABLE_CAP = 500;
/** 不良焊墊表每次渲染列數（視窗化；逐列按鈕的 Tab 停駐隨之有界） */
export const DEFECT_PAGE = 100;
/** 3D 單場景實例上限（錫膏位置／地形柱；InstancedMesh 仍逐實例佔矩陣與繪製） */
export const SIM3D_CAP = 20000;

/**
 * 從 total 個位置等距抽出至多 cap 個索引（決定性、維持原順序、覆蓋頭尾）。
 * priority（不良/標記/選取）全留；priority 本身 ≥ cap 時回傳全部 priority（可超上限）。
 * total ≤ cap 時回傳全部索引。
 */
export function sampleIndices(total: number, cap: number, priority?: Iterable<number>): number[] {
  const n = Math.max(0, Math.floor(total) || 0), c = Math.max(1, Math.floor(cap) || 1);
  if (n <= c) return Array.from({ length: n }, (_, i) => i);
  const pri = [...new Set(priority ?? [])].filter((i) => Number.isInteger(i) && i >= 0 && i < n).sort((a, b) => a - b);
  if (pri.length >= c) return pri;
  const priSet = new Set(pri), rest: number[] = [];
  for (let i = 0; i < n; i++) if (!priSet.has(i)) rest.push(i);
  const need = c - pri.length, out = [...pri];
  for (let j = 0; j < need; j++) out.push(rest[Math.floor(((j + 0.5) * rest.length) / need)]);
  return out.sort((a, b) => a - b);
}

/** 降採樣揭露句；未降採樣（shown ≥ total）回空字串。unit 例：「點」「個位置」「列」 */
export function downsampleNote(total: number, shown: number, unit: string): string {
  if (!(total > shown)) return "";
  const f = (v: number) => v.toLocaleString("zh-Hant");
  return `原始 ${f(total)} ${unit}，顯示 ${f(shown)} ${unit}（等距降採樣；統計與判定仍用全部資料）`;
}

/** 視窗化表格「顯示更多」後的顯示列數：每次加一頁，不超過總數 */
export function windowShown(total: number, shown: number, page: number = DEFECT_PAGE): number {
  return Math.min(Math.max(0, total), Math.max(0, shown) + Math.max(1, page));
}
