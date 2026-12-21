import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

test('[AC-4] 正式首頁新版面可載入範例、切換六層並開啟設定且無橫向溢出', async ({ page }) => {
  await loginViaForm(page, '/');
  await expect(page.getByRole('heading', { name: '載入資料' })).toBeVisible();
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();

  for (const label of ['1 總覽', '2 單項分析', '3 板與焊墊細節', '4 關聯分析', '比較與報告']) {
    await page.getByRole('button', { name: label }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  }

  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '關閉' }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
});
