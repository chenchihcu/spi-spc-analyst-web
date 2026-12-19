import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

const box = async (page, selector) => {
  const b = await page.locator(selector).boundingBox();
  return b && b.width && b.height ? b : null;
};
const overlap = (a, b) => a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

test('[AC-4] 登入後頁首直接顯示版本與更新時間', async ({ page }) => {
  // 舊版主畫面（/classic）的頁首；未登入時先導到登入頁，讀登入頁的版本列
  await page.goto('/classic');
  const loginVer = (await page.locator('.ver').innerText()).trim();
  await loginViaForm(page);
  const ver = page.locator('header.top .brand > .ver');
  // 不開任何選單就看得到，且與同一次 build 的登入頁一致
  await expect(ver).toBeVisible();
  await expect(ver).toBeInViewport({ ratio: 1 });
  await expect(ver).toHaveText(/^v\d+\.\d+\.\d+ · 更新 \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  await expect(ver).toHaveText(loginVer);

  const v = await box(page, 'header.top .brand > .ver');
  const header = await box(page, 'header.top');
  expect(v.y + v.height, '版本列不可超出頁首').toBeLessThanOrEqual(header.y + header.height + 0.5);
  for (const other of ['.brand h1', '.brand .mitcorp-logo', 'header.top .toprow']) {
    const b = await box(page, other);
    if (b) expect(overlap(v, b), `版本列不可與 ${other} 重疊`).toBe(false);
  }
  if (page.viewportSize().width >= 1024) {
    const brand = await box(page, 'header.top .brand');
    const tools = await box(page, 'header.top .toprow');
    expect(tools.y, '桌機品牌區與按鈕需同一列').toBeLessThan(brand.y + brand.height);
  }
  // 「更多」：桌機選單不再收納版本；手機面板底部的版本需與頁首一致
  const more = page.locator('#btnMore:visible, #mtabMore:visible');
  await more.click();
  if (await page.locator('#moreSheet').isVisible()) {
    await expect(page.locator('#moreAppVer')).toHaveText(await page.locator('#appVer').innerText());
    await page.locator('#moreSheetClose').click();
    await expect(page.locator('#moreSheet')).toBeHidden();
  } else {
    await expect(page.locator('#moreMenu')).toBeVisible();
    await expect(page.locator('#moreMenu')).not.toContainText(/v\d+\.\d+\.\d+/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#moreMenu')).toBeHidden();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
