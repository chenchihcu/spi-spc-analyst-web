import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginFromLoginPage } from '../ui-gate/helpers.mjs';

test('[AC-1] 登入表單送出後進入首頁（新版面）', async ({ page }) => {
  await loginFromLoginPage(page);
});

test('[AC-2] 登入頁完整顯示版本與更新時間', async ({ page }) => {
  await page.goto('/__login');
  const ver = page.locator('.brand .ver');
  await expect(ver).toHaveText(/^v\d+\.\d+\.\d+ · 更新 \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  // 操作表單後再量，確認使用中版本列仍完整
  await page.locator('#user').fill('name@company.com');
  await page.locator('#tg').click();
  await expect(page.locator('#tg')).toHaveText('隱藏');
  await expect(page.locator('#pass')).toHaveAttribute('type', 'text');
  // toBeVisible 不看 overflow:hidden 的裁切，所以直接比對品牌區與版本列的位置
  const m = await page.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; };
    return { brand: r('.brand'), ver: r('.brand .ver'), art: r('.brand .scope') };
  });
  expect(m.ver.bottom, '版本列不可超出品牌區').toBeLessThanOrEqual(m.brand.bottom + 0.5);
  expect(m.ver.top, '版本列不可與圖案重疊').toBeGreaterThanOrEqual(m.art.bottom - 0.5);
});
