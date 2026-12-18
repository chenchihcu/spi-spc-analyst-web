/* 新版面預覽的入口：只掛上 React 外框（建置見 tools/build-next.mjs） */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

const el = document.getElementById("root");
if (el) createRoot(el).render(<StrictMode><App /></StrictMode>);
