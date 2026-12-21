import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

// Duo 橫向（852×393）：登入後可載入範例、進第 1 層（總覽）與比較與報告，且無橫向溢出
test('[AC-3] Duo 橫向書本寬度登入後可切換總覽與比較報告', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'duo-landscape', '僅在 duo-landscape viewport 執行');
  await loginViaForm(page, '/');
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();
  await expect(page.locator('#h-l1')).toBeAttached();
  await page.getByRole('button', { name: '比較與報告' }).click();
  await expect(page.locator('#h-rp')).toBeAttached();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
