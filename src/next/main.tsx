/* 新版面預覽的入口：只掛上 React 外框（建置見 tools/build-next.mjs） */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ErrorBoundary } from "./error-boundary.tsx";
import { installSortableTables } from "./sortable.ts";
import { startCalcWorker } from "./calc-worker.mjs";

// 背景執行緒載入同一份程式，沒有 document：只啟動計算，不掛畫面。
// 因此所有模組在載入時（函式以外）都不得直接用 document 或 window，tests/calc-worker.test.mjs 會檢查。
if (typeof document === "undefined") {
  startCalcWorker();
} else {
  const el = document.getElementById("root");
  if (el) createRoot(el).render(<StrictMode><ErrorBoundary what="SPI·SPC 分析台" root><App /></ErrorBoundary></StrictMode>);
  installSortableTables();
}
