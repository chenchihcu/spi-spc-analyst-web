// ESLint（健檢：AI 冗餘碼與死碼檢查）。只檢查新版程式與伺服器端；舊版頁面 src/ui、src/core 等待退役，不列入。
// 規則刻意精簡：未使用的變數與 import、React hooks 規則、常見錯誤；風格交給既有寫法，不在此處強制。
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

const unused = ["error", { args: "after-used", argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none", ignoreRestSiblings: true }];

export default tseslint.config(
  { ignores: ["dist/**", ".build/**", ".ui-gate/**", "node_modules/**", "vendor/**", "spi-spc.html", "src/ui/**", "src/core/**", "src/vendor/**", "**/*.min.js"] },
  {
    files: ["src/next/**/*.{ts,tsx,mts,mjs}", "src/app/**/*.{ts,tsx,mts,mjs}", "src/infra/**/*.mjs", "lib/**/*.mjs", "cloudflare/**/*.mjs", "tools/**/*.mjs"],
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
