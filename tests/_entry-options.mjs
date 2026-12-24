// 測試入口的前置：頁面載入前由測試設定的 window.SPI_MODULES = { bootSample: true } 轉成啟動選項
import { bootOptions } from "../src/next/dom.mjs";
bootOptions.sample = !!(window.SPI_MODULES && window.SPI_MODULES.bootSample === true);
