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

export async function submitLogin(page, cred) {
  await page.locator('#user').fill(cred.user);
  await page.locator('#pass').fill(cred.password);
  await page.locator('#go').scrollIntoViewIfNeeded();
  await Promise.all([
    page.waitForURL((url) => !url.pathname.includes('__login'), { timeout: 120_000 }),
    page.locator('#go').click(),
  ]);
}

/** Same-origin form login as verify-spi-spc journeys.login。
 *  start：登入後要回到的頁面。首頁（/）是唯一的主畫面；舊網址 /classic 轉到首頁，未登入時都先導到登入頁。 */
export async function loginViaForm(page, start = '/') {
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
  // 登入後的首頁：載入頁與版本號；舊版畫面已移除，不再有入口
  await expect(page.locator('#appVer')).toHaveText(`v${cred.version}`);
  await expect(page.locator('#h-load')).toBeVisible();
  await expect(page.locator('[data-testid=classic-link]')).toHaveCount(0);
  return cred;
}