/* 料號清單快取：同一頁面只查一次；失敗不快取（下次重查），並回傳上一份成功的清單，不用空清單蓋掉（從未成功才是空的）；
   refresh 清掉快取並通知已掛載的元件重查（存入新紀錄後舊清單不留畫面）。 */
export function createPartCatalogCache(fetchFn) {
  let cache = null, last = [];
  const listeners = new Set();
  return {
    get() {
      if (!cache) {
        const p = Promise.resolve().then(fetchFn).then((list) => {
          if (cache === p) last = list; // 已被 refresh 換掉的舊查詢不更新
          return list;
        }, () => {
          if (cache === p) cache = null; // 失敗不快取；已被 refresh 換掉的新查詢不動
          return last;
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
