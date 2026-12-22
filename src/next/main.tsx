/* 新版面預覽的入口：只掛上 React 外框（建置見 tools/build-next.mjs） */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { installSortableTables } from "./sortable.ts";
import { applyTheme, savedTheme } from "./settings.tsx";

// 主題：與現行版同一個 localStorage 鍵（spi-theme）；沒設定時跟隨系統
applyTheme(savedTheme());

const el = document.getElementById("root");
if (el) createRoot(el).render(<StrictMode><App /></StrictMode>);
installSortableTables();
