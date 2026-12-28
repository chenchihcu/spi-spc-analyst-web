/* 料號清單快取：同一頁面只查一次；失敗不快取（下次重查，不把暫時失敗留成假空清單），
   refresh 清掉快取並通知已掛載的元件重查（存入新紀錄後舊清單不留畫面）。 */
export function createPartCatalogCache(fetchFn) {
  let cache = null;
  const listeners = new Set();
  return {
    get() {
      if (!cache) {
        const p = Promise.resolve().then(fetchFn).catch(() => {
          if (cache === p) cache = null; // 失敗不快取；已被 refresh 換掉的新查詢不動
          return [];
        });
        cache = p;
      }
      return cache;
    },
    refresh() {
      cache = null;
      for (const l of [...listeners]) l();
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}
