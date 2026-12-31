import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { formatBuilt } from './build-time.mjs';
import { buildOffline } from './build-offline.mjs';
import { renderNextHtml } from './build-next.mjs';
import { inlineScriptHashes } from '../lib/csp.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const allowed = new Set(['index.html', 'vendor', '_headers', 'offline']);
// 舊版主畫面已移除：上次建置留下的 dist/classic 直接清掉，不再部署
const retired = new Set(['classic']);

export { formatBuilt } from './build-time.mjs';

// 首頁（index.html）是新版面（src/next，React），也是唯一的主畫面；舊網址 /classic 由 Worker 轉到首頁。
// #appBuilt 換成本次 build 時間；登入頁經 package.json 的 #build-info 條件匯入讀同一個值
export async function build({ out = join(root, 'dist'), info = join(root, '.build', 'build-info.mjs'), now = new Date(), minify = false } = {}) {
  await mkdir(out, { recursive: true });
  const existing = await readdir(out);
  for (const entry of existing.filter((e) => retired.has(e))) await rm(join(out, entry), { recursive: true, force: true });
  const unexpected = existing.filter((entry) => !allowed.has(entry) && !retired.has(entry));
  if (unexpected.length) throw new Error(`Unexpected deploy asset in dist: ${unexpected.join(', ')}`);
  const built = formatBuilt(now);
  const marker = /(id="appBuilt">)[^<]*(<)/;
  const { APP_VERSION } = await import('../lib/version.mjs');
  const nextSrc = await renderNextHtml({ minify });
  if (!marker.test(nextSrc)) throw new Error('新版面找不到 #appBuilt，無法注入更新時間');
  const next = nextSrc.replace(marker, `$1${built}$2`);
  await writeFile(join(out, 'index.html'), next);
  await mkdir(dirname(info), { recursive: true });
  // 正式 CSP 用：首頁與登入／登出頁的內嵌 script 雜湊（不在清單內的內嵌 script 會被瀏覽器擋下）
  const scriptHashes = await cspScriptHashes(next);
  await writeFile(info, `// 由 tools/build-cloudflare.mjs 產生，勿手改\nexport const APP_VERSION = ${JSON.stringify(APP_VERSION)};\nexport const APP_BUILT = ${JSON.stringify(built)};\nexport const CSP_SCRIPT_HASHES = ${JSON.stringify(scriptHashes)};\n`);
  await cp(join(root, 'vendor'), join(out, 'vendor'), { recursive: true, force: true });
  // 離線版單檔：只經 Worker 的 /download/offline（需登入）提供下載。
  // 副檔名用 .bin：Workers 靜態資產會把 .html 路徑轉址成無副檔名網址，ASSETS.fetch 拿不到 200
  await buildOffline({ out: join(out, 'offline'), now, name: 'spi-spc-offline.bin', minify });
  try {
    await cp(join(root, '_headers'), join(out, '_headers'), { force: true });
  } catch {}
  return { built, bytes: Buffer.byteLength(next), scriptHashes };
}

/** 部署頁面的內嵌 script 雜湊：首頁（含本次注入的更新時間）＋登入頁＋登出確認頁 */
export async function cspScriptHashes(homeHtml) {
  const { loginPage, logoutPage } = await import('../lib/auth-handler.mjs');
  const home = inlineScriptHashes(homeHtml), login = inlineScriptHashes(await loginPage('/').text());
  // 首頁與登入頁都靠內嵌 script 運作；算不出雜湊就部署，正式站會打不開
  if (!home.length) throw new Error('首頁找不到內嵌 script，算不出 CSP 雜湊');
  if (!login.length) throw new Error('登入頁找不到內嵌 script，算不出 CSP 雜湊');
  const others = [await loginPage('/', 600000, true).text(), await logoutPage().text()].flatMap(inlineScriptHashes);
  return [...new Set([...home, ...login, ...others])];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { built, bytes } = await build({ minify: true });
  console.log(`Cloudflare assets: index.html（新版面 ${bytes} bytes）, vendor/, offline/, _headers, built ${built} (UTC+8)`);
}
