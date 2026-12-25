/* 背景執行緒入口：首頁的程式在 Worker 裡執行時由 main.tsx 呼叫。Worker 由 calc-client.mjs 以 blob 啟動，符合現行 CSP 的 worker-src 'self' blob:。 */
import { createCalcHost } from "./calc-host.mjs";

export function startCalcWorker() {
  const handle = createCalcHost((msg, transfer) => self.postMessage(msg, transfer || []));
  self.onmessage = (e) => handle(e.data || {});
}
