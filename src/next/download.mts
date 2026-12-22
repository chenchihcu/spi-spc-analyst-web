// 以瀏覽器下載一個 Blob（健檢：App 與匯出各有一份相同的 createObjectURL＋a.click() 寫法）
export function downloadBlob(filename: string, blob: Blob, revokeMs = 10000): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), revokeMs);
}
