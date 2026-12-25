// 離線版：把新版面（src/next）與 vendor/ 的函式庫、PDF 字型、規則檔打包成單一 HTML。
// 產物不連網、不登入：window.SPI_OFFLINE 讓新版面不顯示記錄庫、設定與登出（不連雲端），只用本機檔案與範例資料分析。
// 用法：npm run build:offline → dist-offline/spi-spc-offline-v<版本>.html
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { formatBuilt } from './build-time.mjs';
import { renderNextHtml } from './build-next.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BYTES = 15 * 1024 * 1024; // claude.ai 頁面上限 16 MB，留 1 MB 餘裕

const vendor = (p) => join(root, 'vendor', p);
// 內嵌腳本裡的 "</script" 會提早結束標籤，改成等義的 "<\/script"
const inlineJs = (code) => code.replace(/<\/script/gi, '<\\/script');

export async function buildOffline({ out = join(root, 'dist-offline'), now = new Date(), name, minify = false } = {}) {
  const { APP_VERSION } = await import('../lib/version.mjs');
  let html = await renderNextHtml({ minify });
  const built = formatBuilt(now);

  const marker = /(id="appBuilt">)[^<]*(<)/;
  if (!marker.test(html)) throw new Error('新版面找不到 #appBuilt，無法注入更新時間');
  html = html.replace(marker, `$1${built}$2`);

  // 1) 離線旗標、函式庫與內嵌資料放在 <head>，比新版面的程式（都在 <body>）先執行。
  //    新版面載入 Chart.js、three.js、jsPDF、PDF 字型與製程規則前都會先看 window 上是否已有，因此不會再去下載。
  const [chart, three, jspdf, reg, bold, kb] = await Promise.all([
    readFile(vendor('chart-4.4.1.umd.min.js'), 'utf8'),
    readFile(vendor('three-r188.min.js'), 'utf8'),
    readFile(vendor('jspdf-4.2.1.umd.min.js'), 'utf8'),
    readFile(vendor('NotoSansTC-400.5b3c86b4.ttf')),
    readFile(vendor('NotoSansTC-700.8a7ba365.ttf')),
    readFile(vendor('spi-process-kb-rules.json'), 'utf8'),
  ]);
  JSON.parse(kb);
  const head = [
    '<script>window.SPI_OFFLINE=true</script>',
    `<script>${inlineJs(chart)}</script>`,
    `<script>${inlineJs(three)}</script>`,
    `<script>${inlineJs(jspdf)}</script>`,
    `<script>window.SPI_PDF_FONTS={reg:"${reg.toString('base64')}",bold:"${bold.toString('base64')}"};window.SPI_KB_RULES=${inlineJs(kb.trim())};</script>`,
  ].join('\n');
  // 程式碼字串裡也有 '<head>'（例如列印報告的範本），只取文件本身、在第一個 <script> 之前的那一個
  const at = html.indexOf('<head>');
  if (at < 0 || at > html.indexOf('<script')) throw new Error('離線打包：找不到文件的 <head>');
  html = html.slice(0, at) + `<head>\n${head}` + html.slice(at + '<head>'.length);

  // 2) 守衛：不可有外部腳本或 vendor 資源
  const leftovers = [...html.matchAll(/<script[^>]*\ssrc=|<link[^>]*\shref="vendor\/|url\(vendor\//g)];
  if (leftovers.length) throw new Error(`離線打包：仍有 ${leftovers.length} 個外部資源引用`);
  const bytes = Buffer.byteLength(html);
  if (bytes > MAX_BYTES) throw new Error(`離線打包：產物 ${(bytes / 1048576).toFixed(1)} MB 超過 15 MB`);

  await mkdir(out, { recursive: true });
  const file = join(out, name || `spi-spc-offline-${APP_VERSION}.html`);
  await writeFile(file, html);
  return { file, bytes, built, version: APP_VERSION };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { file, bytes, built } = await buildOffline({ minify: true });
  console.log(`Offline build: ${file} (${(bytes / 1048576).toFixed(2)} MB), built ${built} (UTC+8)`);
}
