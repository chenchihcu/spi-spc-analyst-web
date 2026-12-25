// 等畫面穩定：連續 quiet 毫秒沒有任何 DOM 變動才繼續。用在「確認某個東西沒有出現」或「整頁檢查」這種沒有單一條件可等的地方；
// 有明確條件時用各測試的 until。取代固定秒數：機器慢時不會太早檢查，機器快時不用白等。
export async function settled(w, { quiet = 40, ms = 15000 } = {}) {
  const t0 = performance.now();
  let last = t0, turns = 0;
  const ob = new w.MutationObserver(() => { last = performance.now(); turns = 0; });
  ob.observe(w.document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    // 至少讓事件迴圈轉 3 輪，排隊中的畫面更新才有機會先執行
    while (turns < 3 || performance.now() - last < quiet) {
      if (performance.now() - t0 > ms) throw new Error(`畫面 ${ms} 毫秒內沒有穩定下來`);
      await new Promise((r) => setTimeout(r, 10));
      turns++;
    }
  } finally {
    ob.disconnect();
  }
}
