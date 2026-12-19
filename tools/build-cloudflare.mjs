import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { formatBuilt } from './build-time.mjs';
import { buildOffline } from './build-offline.mjs';
import { renderHtml } from './build-spa.mjs';
import { renderNextHtml } from './build-next.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const allowed = new Set(['index.html', 'classic', 'vendor', '_headers', 'offline']);

export { formatBuilt } from './build-time.mjs';

// 首頁（index.html）是新版面（src/next，React）；舊版主畫面放在 classic/index.html，由 Worker 以 /classic 提供。
// 舊版的 #appBuilt 換成本次 build 時間；登入頁經 package.json 的 #build-info 條件匯入讀同一個值
export async function build({ out = join(root, 'dist'), info = join(root, '.build', 'build-info.mjs'), now = new Date(), minify = false } = {}) {
  await mkdir(out, { recursive: true });
  const existing = await readdir(out);
  const unexpected = existing.filter((entry) => !allowed.has(entry));
  if (unexpected.length) throw new Error(`Unexpected deploy asset in dist: ${unexpected.join(', ')}`);
  const built = formatBuilt(now);
  // 部署（命令列）用 minify：從 src/ 重新打包並壓縮空白、註解；測試呼叫 build() 時用已提交的 spi-spc.html
  const source = minify ? await renderHtml(undefined, { minify: true }) : await readFile(join(root, 'spi-spc.html'), 'utf8');
  const marker = /(id="appBuilt">)[^<]*(<)/;
  if (!marker.test(source)) throw new Error('spi-spc.html 找不到 #appBuilt，無法注入更新時間');
  const html = source.replace(marker, `$1${built}$2`);
  const { APP_VERSION } = await import('../lib/version.mjs');
  await mkdir(join(out, 'classic'), { recursive: true });
  await writeFile(join(out, 'classic', 'index.html'), html);
  const nextSrc = await renderNextHtml({ minify });
  if (!marker.test(nextSrc)) throw new Error('新版面找不到 #appBuilt，無法注入更新時間');
  const next = nextSrc.replace(marker, `$1${built}$2`);
  await writeFile(join(out, 'index.html'), next);
  await mkdir(dirname(info), { recursive: true });
  await writeFile(info, `// 由 tools/build-cloudflare.mjs 產生，勿手改\nexport const APP_VERSION = ${JSON.stringify(APP_VERSION)};\nexport const APP_BUILT = ${JSON.stringify(built)};\n`);
  await cp(join(root, 'vendor'), join(out, 'vendor'), { recursive: true, force: true });
  // 離線版單檔：只經 Worker 的 /download/offline（需登入）提供下載。
  // 副檔名用 .bin：Workers 靜態資產會把 .html 路徑轉址成無副檔名網址，ASSETS.fetch 拿不到 200
  await buildOffline({ out: join(out, 'offline'), now, name: 'spi-spc-offline.bin', minify });
  try {
    await cp(join(root, '_headers'), join(out, '_headers'), { force: true });
  } catch {}
  return { built, bytes: Buffer.byteLength(next), classicBytes: Buffer.byteLength(html) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { built, bytes, classicBytes } = await build({ minify: true });
  console.log(`Cloudflare assets: index.html（新版面 ${bytes} bytes）, classic/（舊版 ${classicBytes} bytes）, vendor/, offline/, _headers, built ${built} (UTC+8)`);
}
