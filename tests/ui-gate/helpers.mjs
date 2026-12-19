import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const credPath = path.join(root, '.ui-gate/run/credentials.json');

export function loadCredentials() {
  if (!fs.existsSync(credPath)) throw new Error(`missing ${credPath}; run the UI gate prepare step first`);
  return JSON.parse(fs.readFileSync(credPath, 'utf8'));
}

async function submitLogin(page, cred) {
  await page.locator('#user').fill(cred.user);
  await page.locator('#pass').fill(cred.password);
  await page.locator('#go').scrollIntoViewIfNeeded();
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('__login'), { timeout: 120_000 }),
    page.locator('#go').click(),
  ]);
}

/** Same-origin form login as verify-spi-spc journeys.login。
 *  start：登入後要回到的頁面。首頁（/）是新版面；舊版主畫面在 /classic，未登入時兩者都先導到登入頁。 */
export async function loginViaForm(page, start = '/classic') {
  page.setDefaultTimeout(120_000);
  const cred = loadCredentials();
  const version = cred.version;
  await page.goto(start);
  await expect(page.locator('#loginForm')).toBeVisible();
  if (cred.built) {
    await expect(page.locator('.ver')).toContainText(`v${version}`);
  }
  await submitLogin(page, cred);
  await expect(page.locator('#appVer')).toHaveText(`v${version}`);
  return cred;
}

export async function loginFromLoginPage(page) {
  page.setDefaultTimeout(120_000);
  const cred = loadCredentials();
  await page.goto('/__login');
  await expect(page.locator('#loginForm')).toBeVisible();
  await submitLogin(page, cred);
  // 登入後的首頁是新版面：載入頁、版本號與舊版畫面入口
  await expect(page.locator('#appVer')).toHaveText(`v${cred.version}`);
  await expect(page.locator('#h-load')).toBeVisible();
  await expect(page.locator('[data-testid=classic-link]')).toHaveAttribute('href', '/classic');
  return cred;
}