import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

// 展開的摺疊手機（890×626，觸控）：左右兩頁對齊正中間的摺線，圖不跨過摺線；直向與一般橫放手機維持原本排版
test('[AC-5] 摺疊手機展開時板圖與焊墊資料分在摺線兩側', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', '用觸控的 phone 專案改尺寸執行一次');
  await loginViaForm(page, '/');
  await page.setViewportSize({ width: 890, height: 626 });
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();
  await page.getByRole('button', { name: '3 板與焊墊細節' }).click();
  const pair = page.locator('.l3 > .two.wide-first > *');
  await expect(pair).toHaveCount(2);
  const at = async () => {
    const [a, b] = [await pair.nth(0).boundingBox(), await pair.nth(1).boundingBox()];
    return { left: a.x, foldL: a.x + a.width, foldR: b.x, right: b.x + b.width, sameRow: Math.abs(a.y - b.y) < 2 };
  };
  const open = await at();
  expect(open.sameRow).toBe(true);
  expect(Math.abs((open.foldL + open.foldR) / 2 - 445)).toBeLessThanOrEqual(1);
  expect(open.foldR - open.foldL).toBeGreaterThanOrEqual(24);
  for (const label of ['1 總覽', '2 單項分析', '4 關聯分析', '3D 錫膏模擬', '比較與報告', '3 板與焊墊細節']) {
    await page.getByRole('button', { name: label }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await page.getByTestId('board-next').click();
  await expect(page.getByTestId('board-prev')).toBeEnabled();
  await testInfo.attach('fold-890x626', { body: await page.screenshot(), contentType: 'image/png' });
  // 直向展開：上下一欄
  await page.setViewportSize({ width: 626, height: 890 });
  expect((await at()).sameRow).toBe(false);
});
