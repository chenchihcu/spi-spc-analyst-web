// 測試用的打包結果快取：內容鍵＝打包會讀到的每個檔案的內容。檔案沒變就沿用，任何一個字改了就重新打包。
// 以前每個測試檔各打包一次同一份首頁，佔全部測試時間約三分之一。
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const INPUTS = ["src", "lib", "tools/build-next.mjs", "tools/ai-meta-plugin.mjs", "tests/_engine-bundle.mjs", "tests/_bundle-cache.mjs", "package-lock.json", "tsconfig.json"];
function* files(p) {
  try {
    for (const e of readdirSync(p, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) if (e.isDirectory()) yield* files(join(p, e.name)); else yield join(p, e.name);
  } catch (e) {
    if (e.code !== "ENOTDIR") throw e;
    yield p;
  }
}
/** 目前原始碼的內容鍵 */
export function sourceKey(tag) {
  const h = createHash("sha256").update(process.version + "\0" + tag);
  for (const i of INPUTS) for (const f of files(join(root, i))) h.update("\0" + relative(root, f) + "\0").update(readFileSync(f));
  return h.digest("hex").slice(0, 32);
}
/** 有同一份內容的結果就用，沒有就呼叫 make() 產生並存起來 */
export async function cachedText(tag, make) {
  const key = sourceKey(tag), dir = join(root, ".build", "test-cache"), file = join(dir, `${tag}-${key}`);
  try {
    return readFileSync(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const text = await make();
  // 打包途中有檔案被改（例如鑑別力檢查）就不存，避免鍵和內容對不上
  if (sourceKey(tag) === key) {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}`;
    writeFileSync(tmp, text);
    renameSync(tmp, file); // 同時執行的測試不會讀到寫一半的檔案
    // 一小時前的舊內容不留，免得本機越積越多；同時執行的測試只會用剛產生的
    for (const f of readdirSync(dir)) if (f.startsWith(tag + "-") && Date.now() - statSync(join(dir, f), { throwIfNoEntry: false })?.mtimeMs > 3600000) rmSync(join(dir, f), { force: true });
  }
  return text;
}
