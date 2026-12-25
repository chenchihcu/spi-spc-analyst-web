/* 新版面預覽的入口：只掛上 React 外框（建置見 tools/build-next.mjs） */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ErrorBoundary } from "./error-boundary.tsx";
import { installSortableTables } from "./sortable.ts";

const el = document.getElementById("root");
if (el) createRoot(el).render(<StrictMode><ErrorBoundary what="SPI·SPC 分析台" root><App /></ErrorBoundary></StrictMode>);
installSortableTables();
