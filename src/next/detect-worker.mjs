/* 問題偵測背景執行緒入口（健檢階段 2-2）：由 Vite ?worker&inline 打包成 blob，
   符合現行 CSP 的 worker-src 'self' blob:，不需改 CSP。
   訊息：load（gen＋rows＋設定，資料只傳一次留在這裡）→ detect（gen＋seq＋設定差異）→
   stage 進度（11 階段）→ result（問題清單＋meta＋hpct）或 err。 */
import { runDetect } from "./detect-core.mjs";

let CUR = null; // { gen, st }：目前載入的資料世代與狀態

self.onmessage = (e) => {
  const d = e.data || {};
  if (d.op === "load") {
    CUR = { gen: d.gen, st: d.st };
    return;
  }
  if (d.op !== "detect") return;
  try {
    if (!CUR || CUR.gen !== d.gen) throw new Error("stale");
    const st = CUR.st;
    for (const k in d.set) st[k] = d.set[k];
    const t0 = Date.now();
    const out = runDetect(st, (i, n, t) => self.postMessage({ op: "stage", seq: d.seq, gen: d.gen, i, n, t }));
    self.postMessage({ op: "result", seq: d.seq, gen: d.gen, F: out.F, meta: out.meta, hpct: out.hpct, ms: Date.now() - t0 }, [out.hpct.buffer]);
  } catch (er) {
    self.postMessage({ op: "err", seq: d.seq, gen: d.gen, err: String((er && er.message) || er) });
  }
};
