// ESLint（健檢：AI 冗餘碼與死碼檢查）。檢查 src/、伺服器端與工具（舊版頁面已於 v10.151.0 退役）。
// 規則刻意精簡：未使用的變數與 import、React hooks 規則、常見錯誤；風格交給既有寫法，不在此處強制。
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

const unused = ["error", { args: "after-used", argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none", ignoreRestSiblings: true }];

export default tseslint.config(
  { ignores: ["dist/**", ".build/**", ".ui-gate/**", "node_modules/**", "vendor/**", "**/*.min.js"] },
  {
    files: ["src/next/**/*.{ts,tsx,mts,mjs}", "src/app/**/*.{ts,tsx,mts,mjs}", "src/{core,domain,infra,render,ui}/**/*.mjs", "lib/**/*.mjs", "cloudflare/**/*.mjs", "tools/**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: { ...globals.browser, ...globals.node, ...globals.worker } },
    rules: {
      "no-unused-vars": unused,
      "no-empty": ["error", { allowEmptyCatch: true }],
      // 清除控制字元的正則是刻意的（檔名、欄位、串流解析）
      "no-control-regex": "off",
      // 中文排版用全形空白（U+3000）寫在介面文字裡是刻意的
      "no-irregular-whitespace": ["error", { skipStrings: true, skipTemplates: true, skipJSXText: true, skipRegExps: true, skipComments: true }],
    },
  },
  {
    // 統計核心與共用繪圖：第三方函式庫由頁面以 script 載入成全域變數；數值程式刻意先給初值，不列為錯誤
    files: ["src/{core,domain,render,ui}/**/*.mjs"],
    languageOptions: { globals: { THREE: "readonly", Chart: "readonly" } },
    rules: { "no-useless-assignment": "off", "no-useless-escape": "off", "no-prototype-builtins": "off" },
  },
  {
    files: ["src/next/**/*.{ts,tsx,mts}", "src/app/**/*.{ts,tsx,mts}"],
    extends: [tseslint.configs.recommended],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "no-unused-vars": "off",
      "@typescript-eslint/no-unused-vars": unused,
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": ["warn", { additionalHooks: "(useCalc)" }],
    },
  },
);
