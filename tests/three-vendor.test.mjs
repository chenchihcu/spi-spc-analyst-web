// 3D 元件（vendor/three-r*.min.js）由 npm 的 three 打包：內容要和 package.json 鎖定的版本一致，且程式用到的 THREE.* 都在裡面。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import { renderThree } from "../tools/build-three.mjs";

const src = ["src/render/view3d.mjs", "src/render/sim3d-scene.mjs"].map((p) => readFileSync(new URL("../" + p, import.meta.url), "utf8")).join("\n");
const vendorDir = new URL("../vendor/", import.meta.url);

test("vendor 的 three.js 與 package.json 鎖定版本的打包結果一致，且只有一個版次", async () => {
  const { file, code } = await renderThree();
  assert.deepEqual(readdirSync(vendorDir).filter((f) => /^three-.*\.js$/.test(f)), [file]);
  assert.equal(readFileSync(new URL(file, vendorDir), "utf8").replace(/\r\n/g, "\n"), code, "請執行 node tools/build-three.mjs");
  assert.ok(src.includes(`loadScript("vendor/${file}"`), "3D 頁載入的檔名要一致");
});

test("程式用到的 THREE.* 都有打包進來；色碼照原值、不做色彩空間換算", () => {
  const [file] = readdirSync(vendorDir).filter((f) => /^three-.*\.js$/.test(f));
  const ctx = vm.createContext({ console });
  vm.runInContext(readFileSync(new URL(file, vendorDir), "utf8"), ctx);
  const T = ctx.THREE;
  const used = [...new Set([...src.matchAll(/\bTHREE_?\.([A-Za-z]\w*)/g)].map((m) => m[1]))];
  assert.ok(used.length > 15);
  assert.deepEqual(used.filter((k) => !(k in T)), [], "tools/three-entry.mjs 漏列");
  const c = new T.Color("#808080");
  assert.ok(Math.abs(c.r - 128 / 255) < 1e-9, "灰階 128 應維持 0.502，不轉成線性 0.216");
  // WebGLRenderer 的顏色與光源：互動 3D 與匯出快照兩處都要用同一套設定
  assert.equal((src.match(/new THREE\.WebGLRenderer\(/g) || []).length, (src.match(/(?:enderer|\br)\.outputColorSpace ?= ?THREE\.LinearSRGBColorSpace/g) || []).length);
  for (const m of src.matchAll(/new THREE\.(?:Hemisphere|Directional)Light\(([^)]*)\)/g)) assert.match(m[1], /\* ?LIGHT_K$/, "光源強度需乘 LIGHT_K");
});
