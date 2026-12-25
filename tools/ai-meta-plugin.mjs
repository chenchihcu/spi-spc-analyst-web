// Vite 外掛：建置時由 lib/ai-providers.mjs 產生 AI 服務商型錄（virtual:ai-providers-meta），首頁、離線版與測試共用。
import { formatAiProvidersMetaObjectLiteral } from "../lib/ai-providers.mjs";

const VIRTUAL = "virtual:ai-providers-meta";

export const aiProvidersMetaPlugin = {
  name: "spi-ai-providers-meta",
  resolveId(id) { return id === VIRTUAL ? "\0" + VIRTUAL : null; },
  load(id) { return id === "\0" + VIRTUAL ? `export default ${formatAiProvidersMetaObjectLiteral()};` : null; },
};
