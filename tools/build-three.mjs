// 3D 元件：把 npm 的 three（版本鎖在 package.json）只取用到的部分，打包成一般腳本 vendor/three-r<版次>.min.js（全域 THREE）。
// three.js 從 r160 起不再提供一般腳本版；自行打包後仍由本站載入，離線版也能內嵌，CSP 不需放寬。
// 用法：node tools/build-three.mjs            → 寫入 vendor/（舊版次的檔案一併移除）
//       node tools/build-three.mjs --check    → 與現有檔案比對，不同則非零退出
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const vendor = join(root, "vendor");

export async function renderThree() {
  const { version } = JSON.parse(await readFile(join(root, "node_modules", "three", "package.json"), "utf8"));
  const out = await build({
    root,
    configFile: false,
    logLevel: "warn",
    esbuild: { legalComments: "none" },
    build: {
      write: false,
      minify: "esbuild",
      target: "es2022",
      lib: { entry: join(root, "tools", "three-entry.mjs"), formats: ["iife"], name: "THREE", fileName: "three" },
    },
  });
  const res = Array.isArray(out) ? out[0] : out;
  const chunk = res.output.find((o) => o.type === "chunk");
  if (!chunk) throw new Error("Vite 沒有輸出腳本");
  const code = `/* three.js ${version}，MIT 授權（LICENSE-threejs.txt）；只含用到的部分，由 tools/build-three.mjs 產生，勿手改 */\n${chunk.code.trim()}\n`;
  return { file: `three-r${version.split(".")[1]}.min.js`, code };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { file, code } = await renderThree();
  if (process.argv.includes("--check")) {
    const cur = (await readFile(join(vendor, file), "utf8").catch(() => "")).replace(/\r\n/g, "\n");
    if (cur !== code) { console.log(`DRIFT: vendor/${file} 與 package.json 的 three 版本或 tools/three-entry.mjs 不同；請執行 node tools/build-three.mjs`); process.exit(1); }
    console.log(`OK: vendor/${file} 與建置結果一致`);
  } else {
    for (const f of await readdir(vendor)) if (/^three-.*\.js$/.test(f) && f !== file) await rm(join(vendor, f));
    await writeFile(join(vendor, file), code);
    console.log(`vendor/${file}（${Buffer.byteLength(code)} bytes）`);
  }
}
