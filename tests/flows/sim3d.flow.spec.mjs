import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';

/** 3D 畫布的像素：不同顏色數與有畫到的比例（同一張截圖，不讀 WebGL 緩衝） */
async function canvasStats(page) {
  const png = await page.locator('#view3d canvas').screenshot();
  return page.evaluate(async (b64) => {
    const im = new Image();
    im.src = 'data:image/png;base64,' + b64;
    await im.decode();
    const cv = document.createElement('canvas');
    cv.width = im.width; cv.height = im.height;
    const g = cv.getContext('2d');
    g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    const colors = new Set();
    let green = 0;
    for (let i = 0; i < d.length; i += 4) {
      colors.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3);
      if (d[i + 1] > d[i] + 4 && d[i + 1] > d[i + 2]) green++; // 板面底色是淡綠色
    }
    return { colors: colors.size, board: green / (d.length / 4) };
  }, png.toString('base64'));
}

test('[AC-3D] 真實瀏覽器：主選單進入 3D 自動載入元件、可旋轉與全螢幕、跨頁同步；他頁不載 3D；PDF 只載精簡字型', async ({ page }) => {
  const vendor = [];
  const csp = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/vendor/')) vendor.push(u.pathname); });
  page.on('console', (m) => { if (/Content Security Policy|3D 錫膏模擬未繪出畫面/.test(m.text())) csp.push(m.text()); });
  await loginViaForm(page, '/');
  // FR-1 負向：未開始分析前 3D 錫膏模擬為停用且不載入 three.js
  await expect(page.getByRole('button', { name: '3D 錫膏模擬' })).toBeDisabled();
  await page.getByRole('button', { name: /載入範例資料/ }).click();
  await page.getByRole('button', { name: '填入範例值' }).click();
  await page.getByRole('button', { name: /開始分析/ }).click();
  await page.getByRole('button', { name: '3 板與焊墊細節' }).click();
  await expect(page.getByTestId('sim3d')).toHaveCount(0);
  await expect(page.getByTestId('detail-open-3d')).toBeVisible();
  expect(vendor.filter((p) => /three|NotoSans/.test(p)), '首頁與其他分析頁不載入 3D 元件與中文字型').toEqual([]);

  // FR-2：點主選單「3D 錫膏模擬」直接載入互動式 3D
  await page.getByRole('button', { name: '3D 錫膏模擬' }).click();
  await expect(page.locator('#view3d canvas')).toBeVisible();
  await expect(page.locator('#view3d .webgl-fallback')).toHaveCount(0);
  await expect(page.getByTestId('sim3d-err')).toHaveCount(0);
  expect(vendor.filter((p) => /three/.test(p))).toEqual(['/vendor/three-r188.min.js']);

  await expect.poll(async () => (await canvasStats(page)).colors, { message: '3D 場景有多種顏色' }).toBeGreaterThan(40);
  const real = await canvasStats(page);
  expect(real.board, '看得到淡綠色板面').toBeGreaterThan(0.05);

  // 預設是全板地形；繪製次數固定在 20 次以內
  const calls = () => page.locator('#view3d canvas').evaluate((c) => Number(c.dataset.calls));
  await expect(page.locator('#view3d')).toContainText('依量測值模擬，非掃描影像');
  await expect(page.locator('#view3d')).toContainText('柱高＝體積和同封裝平均的差');
  expect(await calls()).toBeLessThanOrEqual(20);

  // §8 手機非全螢幕：控制列不重疊圖例且無水平溢出
  const vp = page.viewportSize();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  if (vp.width <= 760) {
    const ctlBox = await page.locator('.view3d-ctl').boundingBox();
    const legBox = await page.getByTestId('sim3d-legend').boundingBox();
    expect(ctlBox.y + ctlBox.height).toBeLessThanOrEqual(legBox.y + 1);
  }

  // 旋轉後畫面不同
  const canvas = page.locator('#view3d canvas');
  const before = await canvas.screenshot();
  await page.getByRole('button', { name: '向右轉' }).click();
  await expect.poll(async () => Buffer.compare(before, await canvas.screenshot())).not.toBe(0);

  // FR-3：全螢幕展開 → canvas 放大、鎖捲動、touch-action:none、z-index:45/46、按鈕在視窗內且可旋轉 → Escape 還原與焦點歸位
  const boxBefore = await canvas.boundingBox();
  const expandBtn = page.getByTestId('sim3d-expand');
  await expandBtn.click();
  await expect(page.locator('#view3d')).toHaveClass(/expanded/);
  await expect(expandBtn).toHaveAttribute('aria-pressed', 'true');
  const fsState = await page.evaluate(() => {
    const v = document.querySelector('#view3d'), c = document.querySelector('.view3d-ctl');
    return {
      overflow: getComputedStyle(document.documentElement).overflow,
      touchAction: getComputedStyle(v).touchAction,
      zView: getComputedStyle(v).zIndex,
      zCtl: getComputedStyle(c).zIndex,
    };
  });
  expect(fsState.overflow).toBe('hidden');
  expect(fsState.touchAction).toBe('none');
  expect(fsState.zView).toBe('45');
  expect(fsState.zCtl).toBe('46');
  await expect.poll(async () => (await canvas.boundingBox()).height).toBeGreaterThan(boxBefore.height);
  for (const b of await page.locator('.view3d-ctl button').all()) {
    const r = await b.boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(-1);
    expect(r.y).toBeGreaterThanOrEqual(-1);
    expect(r.x + r.width).toBeLessThanOrEqual(vp.width + 1);
    expect(r.y + r.height).toBeLessThanOrEqual(vp.height + 1);
  }
  const fsBefore = await canvas.screenshot();
  await page.getByRole('button', { name: '向右轉' }).click();
  await expect.poll(async () => Buffer.compare(fsBefore, await canvas.screenshot())).not.toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#view3d')).not.toHaveClass(/expanded/);
  await expect(expandBtn).toBeFocused();
  await expect.poll(async () => (await canvas.boundingBox()).height).toBeLessThanOrEqual(boxBefore.height + 2);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe('hidden');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

  // 重複進出 3D 分頁：畫布尺寸不累積放大
  await page.getByRole('button', { name: '1 總覽' }).click();
  await page.getByRole('button', { name: '3D 錫膏模擬' }).click();
  await expect(canvas).toBeVisible();
  await expect.poll(async () => Math.abs((await canvas.boundingBox()).width - boxBefore.width)).toBeLessThanOrEqual(2);

  // 清單點零件 → 特寫；點焊墊同步至 3 板與焊墊細節；再從細節頁點「在 3D 檢視」跳回
  await page.getByTestId('sim3d-top').locator('tbody button').first().click();
  await expect(page.getByTestId('sim3d-ranges')).toBeVisible();
  const firstPad = page.locator('[data-testid=sim3d-ranges] [data-pad]').first();
  const padKey = await firstPad.getAttribute('data-pad');
  await firstPad.click();
  await page.getByRole('button', { name: '3 板與焊墊細節' }).click();
  await expect(page.getByTestId('pad')).toContainText(padKey);
  await page.getByTestId('detail-open-3d').click();
  await expect(page.locator('#view3d canvas')).toBeVisible();

  // 靠近看焊墊 → 換成焊墊錫膏
  await page.getByRole('button', { name: '靠近看焊墊' }).click();
  await expect(page.locator('#view3d')).toContainText('高度放大 4 倍');
  await expect.poll(async () => (await canvasStats(page)).colors).toBeGreaterThan(10);
  expect(await calls()).toBeLessThanOrEqual(20);
  await expect(page.locator('#view3d .webgl-fallback')).toHaveCount(0);

  // PDF：含 3D 快照與中文字型
  await page.getByRole('button', { name: '比較與報告' }).click();
  await page.getByRole('tab', { name: '匯出與分享' }).click();
  const dl = page.waitForEvent('download');
  await page.getByTestId('exp-rep-pdf').click();
  expect((await dl).suggestedFilename()).toMatch(/\.pdf$/);
  const fonts = vendor.filter((p) => /NotoSans/.test(p));
  expect(fonts.length).toBe(2);
  for (const f of fonts) expect(f).toMatch(/-core\./);
  expect(csp).toEqual([]);
});
