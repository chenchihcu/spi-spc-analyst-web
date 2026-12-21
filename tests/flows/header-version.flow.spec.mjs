import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

test('[AC-4] 登入後頁面直接顯示版本與更新時間，且與登入頁一致', async ({ page }) => {
  // 未登入時先導到登入頁，讀登入頁的版本列
  await page.goto('/');
  const loginVer = (await page.locator('.ver').innerText()).trim();
  await loginViaForm(page);
  const ver = page.locator('p.ver');
  // 不開任何選單就看得到版本與更新時間，且與同一次 build 的登入頁相同
  await expect(ver).toBeVisible();
  await expect(page.locator('#appVer')).toHaveText(/^v\d+\.\d+\.\d+$/);
  await expect(page.locator('#appBuilt')).toHaveText(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  const appVer = (await page.locator('#appVer').innerText()).trim();
  const built = (await page.locator('#appBuilt').innerText()).trim();
  expect(loginVer).toContain(appVer);
  expect(loginVer).toContain(built);
  // 開關設定抽屜後版本列仍在原位、內容不變
  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '關閉' }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.locator('#appVer')).toHaveText(appVer);
  await expect(ver).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
