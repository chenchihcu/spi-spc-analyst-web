import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatAiProvidersMetaObjectLiteral } from '../lib/ai-providers.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = join(root, 'spi-spc.html');

const START = '/* @ai-providers-meta START */';
const END = '/* @ai-providers-meta END */';

/** 純函式：回傳同步後的 HTML，不寫檔（tools/check-sync.mjs 共用） */
export function renderAiProvidersMeta(html) {
  if (!html.includes(START) || !html.includes(END)) {
    throw new Error('spi-spc.html 缺少 @ai-providers-meta 標記');
  }
  const body = `const AI_PROVIDERS_META=${formatAiProvidersMetaObjectLiteral()};`;
  const block = `${START}\n${body}\n${END}`;
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return { next: html.replace(new RegExp(`${esc(START)}[\\s\\S]*?${esc(END)}`), () => block), bytes: Buffer.byteLength(body) };
}

export async function syncAiProvidersMeta() {
  const html = await readFile(htmlPath, 'utf8');
  const { next, bytes } = renderAiProvidersMeta(html);
  if (next !== html) await writeFile(htmlPath, next);
  return { bytes, changed: next !== html };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bytes, changed } = await syncAiProvidersMeta();
  console.log(`${changed ? 'Synced' : 'Unchanged'} AI_PROVIDERS_META in spi-spc.html (${bytes} bytes)`);
}
