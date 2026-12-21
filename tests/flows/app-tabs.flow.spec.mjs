import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

// 舊版主畫面已移除：舊網址 /classic 登入後落在首頁，可載入範例並進入第 1 層「大方向」
test('[AC-2] 舊網址 /classic 登入後到首頁，可進入第 1 層大方向', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'duo-landscape', '由 [AC-3] duo-landscape.flow 覆蓋');
  await loginViaForm(page, '/classic');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('#h-load')).toBeVisible();
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();
  await expect(page.locator('#h-l1')).toBeAttached();
  await expect(page.getByRole('button', { name: '1 大方向' })).toBeEnabled();
});
