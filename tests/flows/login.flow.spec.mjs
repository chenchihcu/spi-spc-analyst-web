import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loadCredentials, loginFromLoginPage, submitLogin } from '../ui-gate/helpers.mjs';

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

test('[AC-11] 「顯示」按鈕在密碼欄旁，按下後切換密碼顯示', async ({ page }) => {
  await page.goto('/__login');
  const pass = page.locator('#pass');
  const toggle = page.getByRole('button', { name: '切換密碼顯示' });
  await pass.fill('Example-123');
  const field = await pass.boundingBox();
  const button = await toggle.boundingBox();
  expect(button.x, '按鈕要在密碼欄右側，不可疊在欄位上').toBeGreaterThanOrEqual(field.x + field.width);
  expect(Math.abs((button.y + button.height / 2) - (field.y + field.height / 2)), '按鈕要與密碼欄同一列').toBeLessThanOrEqual(1);
  await toggle.click();
  await expect(pass).toHaveAttribute('type', 'text');
  await expect(pass).toHaveValue('Example-123');
  await expect(toggle).toHaveText('隱藏');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(pass).toHaveAttribute('type', 'password');
  await expect(toggle).toHaveText('顯示');
});

test('取消「記住此裝置上的帳號」後登出，登入頁不帶出帳號', async ({ page }) => {
  await page.goto('/__login');
  await page.getByRole('checkbox', { name: '記住此裝置上的帳號' }).uncheck();
  await submitLogin(page, loadCredentials());
  await page.getByRole('button', { name: '登出' }).click();
  await expect(page.getByRole('heading', { name: '登入', exact: true })).toBeVisible();
  await expect(page.locator('#user')).toBeVisible();
  await expect(page.locator('#user')).toHaveValue('');
});

// 用另外開的頁面試：被擋下的腳本一定會在主控台留下錯誤，不能算進關卡對正常頁面的檢查
test('CSP：登入頁與首頁真的擋下注入的內嵌腳本，頁面自己的腳本照常執行', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  try {
    const inject = () => page.evaluate(async () => {
      const seen = [];
      document.addEventListener('securitypolicyviolation', (e) => seen.push(`${e.disposition} ${e.effectiveDirective} ${e.blockedURI}`));
      const s = document.createElement('script');
      s.textContent = 'window.__injected = 1';
      document.body.append(s);
      const b = document.createElement('button');
      b.setAttribute('onclick', 'window.__injected = 2');
      document.body.append(b);
      b.click();
      const t0 = Date.now();
      while (new Set(seen).size < 2 && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 20));
      s.remove(); b.remove();
      return { injected: window.__injected ?? null, seen: [...new Set(seen)].sort() };
    });
    const blocked = { injected: null, seen: ['enforce script-src-attr inline', 'enforce script-src-elem inline'] };
    const policy = async (res) => { const h = await res.allHeaders(); return [/script-src [^;]*/.exec(h['content-security-policy'])[0], h['content-security-policy-report-only']]; };

    const [src, reportOnly] = await policy(await page.goto('/__login'));
    expect(src).toMatch(/^script-src 'self'( 'sha256-[^']+')+$/);
    expect(reportOnly).toBeUndefined();
    expect(await inject()).toEqual(blocked);
    await page.locator('#tg').click(); // 頁面自己的內嵌腳本仍然有作用
    await expect(page.locator('#pass')).toHaveAttribute('type', 'text');

    await submitLogin(page, loadCredentials());
    await expect(page.locator('#h-load')).toBeVisible(); // 首頁由內嵌腳本畫出來
    expect(await inject()).toEqual(blocked);
  } finally {
    await page.context().close();
  }
});
