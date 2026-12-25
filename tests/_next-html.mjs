// 測試用的新版面首頁：和 tools/build-next.mjs 同一個打包函式，同一份原始碼只打包一次（見 _bundle-cache.mjs）
import { renderNextHtml as build } from "../tools/build-next.mjs";
import { cachedText } from "./_bundle-cache.mjs";

export async function renderNextHtml(opts = {}) {
  if (opts.entry) return build(opts);
  return cachedText(opts.minify === false ? "next-dev.html" : "next-min.html", () => build(opts));
}
