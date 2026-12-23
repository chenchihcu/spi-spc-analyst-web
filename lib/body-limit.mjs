// 讀取請求本文但不超過上限：邊讀邊累計，一超過就停止讀取並回 null（健檢 Low：先讀完整本文才檢查大小）。
// 沒帶 Content-Length（分段傳輸）的請求也不會把整個本文讀進記憶體。
export async function readBodyLimited(req, max) {
  const len = Number(req.headers.get("content-length"));
  if (Number.isFinite(len) && len > max) return null;
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try { await reader.cancel(); } catch { /* 對方已關閉 */ }
      return null;
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.byteLength; }
  return out;
}
