#!/usr/bin/env node
/**
 * UI gate prepare: isolated Worker stage (mirrors verify-spi-spc scratch layout).
 * Env: STATE_DIR (D1 persist), optional UI_GATE_RUN_DIR (default .ui-gate/run/stage).
 */
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { deriveClientD, hashPasswordRecord } from './hash-password.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = process.env.STATE_DIR;
if (!stateDir) {
  console.error('ui-gate-stage: STATE_DIR is required');
  process.exit(1);
}
const runRoot = resolve(process.env.UI_GATE_RUN_DIR || join(root, '.ui-gate/run'));
const stage = join(runRoot, 'stage');
const distSrc = join(root, process.env.UI_GATE_DIST || 'dist');
const wranglerBin = join(root, 'node_modules/wrangler/bin/wrangler.js');

const GATE_USER = 'ui-gate@example.invalid';

function gateWorker(productEntry) {
  return `import product from ${JSON.stringify(productEntry)};
import { COOKIE, issueToken } from './lib/auth-handler.mjs';

export default {
  ...product,
  async fetch(req, env, ctx) {
    if (new URL(req.url).pathname === '/__ui-gate/home') {
      const token = await issueToken(env, ${JSON.stringify(GATE_USER)});
      return new Response(null, {
        status: 303,
        headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': COOKIE + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax' },
      });
    }
    return product.fetch(req, env, ctx);
  },
};
`;
}

async function main() {
  await mkdir(stage, { recursive: true });
  for (const folder of ['cloudflare', 'lib']) {
    await cp(join(root, folder), join(stage, folder), { force: true, recursive: true });
  }
  await cp(join(root, 'package.json'), join(stage, 'package.json'));
  if (!existsSync(distSrc)) {
    console.error(`ui-gate-stage: missing build output at ${distSrc}; run build first`);
    process.exit(1);
  }
  await cp(distSrc, join(stage, 'dist'), { force: true, recursive: true });
  const buildInfo = join(root, '.build');
  if (existsSync(buildInfo)) {
    await cp(buildInfo, join(stage, '.build'), { force: true, recursive: true });
  }

  const source = JSON.parse(readFileSync(join(root, 'wrangler.jsonc'), 'utf8'));
  const iter = Number(source.vars?.AUTH_KDF_ITER || 600000);
  // 只存在於隔離測試環境的入口：關卡的頁面檢查不會登入，/__ui-gate/home 以測試帳號發一張正常的登入憑證再轉到首頁。
  // 產品的 Worker 不含這個路徑；帳號、密碼與金鑰每次執行都重新亂數產生，只在 127.0.0.1 使用。
  await writeFile(join(stage, 'gate-worker.mjs'), gateWorker(source.main));
  const config = {
    main: './gate-worker.mjs',
    compatibility_date: source.compatibility_date,
    assets: {
      directory: './dist',
      binding: 'ASSETS',
      run_worker_first: ['/*', '!/vendor/*'],
    },
    // UI gate 同一 IP 連跑 6 viewport × 2 flow 登入（12 POST）；正式站維持 10/60
    ratelimits: [
      {
        name: 'LOGIN_LIMIT',
        namespace_id: source.ratelimits?.[0]?.namespace_id || '1001',
        simple: { limit: 500, period: 60 },
      },
    ],
    name: 'spi-spc-ui-gate',
    vars: { AUTH_KDF_ITER: String(iter), AI_ENABLED: 'true' },
    d1_databases: [{ binding: 'DB', database_name: 'spi-spc', database_id: randomUUID(), migrations_dir: 'cloudflare/migrations' }],
    r2_buckets: [{ binding: 'BLOBS', bucket_name: 'spi-spc-ui-gate' }],
  };
  if (source.compatibility_flags) config.compatibility_flags = source.compatibility_flags;
  await writeFile(join(stage, 'wrangler.json'), JSON.stringify(config, null, 2) + '\n');

  const user = GATE_USER;
  const password = randomBytes(24).toString('hex');
  const pepper = randomBytes(32).toString('hex');
  const secret = randomBytes(32).toString('hex');
  const digest = await deriveClientD(user, password, iter);
  const authUsers = { [user]: await hashPasswordRecord(digest, pepper, iter) };
  const devVars = [
    `AUTH_USERS='${JSON.stringify(authUsers)}'`,
    `AUTH_PEPPER=${pepper}`,
    `AUTH_SECRET=${secret}`,
    `INITIAL_ADMIN_USER=${user}`,
  ].join('\n');
  await writeFile(join(stage, '.dev.vars'), devVars, { mode: 0o600 });

  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  let built = '';
  const builtInfo = join(root, '.build/build-info.mjs');
  if (existsSync(builtInfo)) {
    const mod = await import(pathToFileURL(builtInfo).href);
    built = mod.APP_BUILT || '';
  }
  await writeFile(
    join(runRoot, 'credentials.json'),
    JSON.stringify({ user, password, built, version: pkg.version }, null, 2) + '\n',
    { mode: 0o600 },
  );

  const mig = spawnSync(
    process.execPath,
    [wranglerBin, 'd1', 'migrations', 'apply', 'spi-spc', '--config', 'wrangler.json', '--local', '--persist-to', stateDir],
    {
      cwd: stage,
      env: { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false' },
      stdio: 'inherit',
    },
  );
  if (mig.status !== 0) {
    process.exit(mig.status || 1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});