import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

test('[AC-4] 正式首頁新版面可載入範例、切換七層並開啟設定且無橫向溢出', async ({ page }) => {
  await loginViaForm(page, '/');
  await expect(page.getByRole('heading', { name: '載入資料' })).toBeVisible();
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();

  for (const label of ['1 總覽', '2 單項分析', '3 板與焊墊細節', '4 關聯分析', '3D 錫膏模擬', '比較與報告']) {
    await page.getByRole('button', { name: label }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow).toBe(false);
  }

  // 窄螢幕：頁籤列獨立一列且看得到目前頁籤；產品導覽不把內容推到好幾個螢幕以下；報告每個分頁都不橫向溢出
  const width = page.viewportSize().width;
  if (width < 1024) {
    const bar = await page.evaluate(() => {
      const n = document.querySelector('.order').getBoundingClientRect(), on = document.querySelector('.order .step.on').getBoundingClientRect();
      return { w: n.width, seen: on.left >= n.left - 1 && on.right <= n.right + 1 };
    });
    expect(bar.w).toBeGreaterThan(width * 0.9);
    expect(bar.seen).toBe(true);
  }
  if (width <= 760) expect(await page.locator('.side-nav').evaluate((e) => e.offsetHeight)).toBeLessThan(400);
  for (const tab of await page.getByRole('tab').all()) {
    await tab.click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), await tab.textContent()).toBe(0);
  }

  await page.getByRole('button', { name: '設定', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: '關閉' }).first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
});
