// 暫時：升級前後 3D 畫面比對（範例資料），比對完移除
import fs from 'node:fs';
import { test, expect } from '../ui-gate/gate-fixture.mjs';
import { loginViaForm } from '../ui-gate/helpers.mjs';
test('compare', async ({ page }, info) => {
  test.skip(page.viewportSize().width < 1200, 'desktop only');
  test.setTimeout(170000);
  const shots = {}, out = [];
  for (const v of ['r128', 'r188']) {
    await page.unrouteAll();
    if (v === 'r128') await page.route('**/vendor/three-r188.min.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync('tests/tmp-compare/r128.js', 'utf8') }));
    if (v === 'r128') await loginViaForm(page, '/'); else await page.reload();
    await page.getByRole('button', { name: /載入範例資料/ }).click();
    await page.getByRole('button', { name: '填入範例值' }).click();
    await page.getByRole('button', { name: /開始分析/ }).click();
    await page.getByRole('button', { name: '3 板與焊墊細節' }).click();
    await page.getByTestId('sim3d-open').click();
    const cv = page.locator('#view3d canvas');
    await expect(cv).toBeVisible();
    const rev = await page.evaluate(() => window.THREE.REVISION);
    const snap = async (k) => { await page.waitForTimeout(700); const b = await cv.screenshot(); (shots[k] ||= {})[v] = b; await info.attach(`${k}-${v}`, { body: b, contentType: 'image/png' }); };
    await snap('real');
    await page.getByRole('button', { name: '實心' }).click(); await snap('real-solid');
    await page.getByRole('button', { name: '品質熱圖' }).click(); await snap('heat-status');
    await page.getByRole('button', { name: '高度偏差' }).click(); await snap('heat-height');
    out.push(`REV ${v} ${rev}`);
  }
  for (const [k, s] of Object.entries(shots)) {
    const r = await page.evaluate(async ([a, b]) => {
      const px = async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [i.width, i.height, g.getImageData(0, 0, c.width, c.height).data]; };
      const A = await px(a), B = await px(b); let sum = 0, big = 0, max = 0, ma = 0, mb = 0; const n = A[2].length / 4;
      for (let i = 0; i < A[2].length; i += 4) { const d = Math.max(Math.abs(A[2][i] - B[2][i]), Math.abs(A[2][i + 1] - B[2][i + 1]), Math.abs(A[2][i + 2] - B[2][i + 2])); sum += d; if (d > 16) big++; if (d > max) max = d; ma += A[2][i] + A[2][i + 1] + A[2][i + 2]; mb += B[2][i] + B[2][i + 1] + B[2][i + 2]; }
      return { size: [A[0], A[1], B[0], B[1]], meanDiff: +(sum / n).toFixed(3), over16pct: +(100 * big / n).toFixed(3), max, brightness: [+(ma / n / 3).toFixed(2), +(mb / n / 3).toFixed(2)] };
    }, [s.r128.toString('base64'), s.r188.toString('base64')]);
    out.push(`CMP ${k} ${JSON.stringify(r)}`);
    const small = async (b) => page.evaluate(async (x) => { const i = new Image(); i.src = 'data:image/png;base64,' + x; await i.decode(); const c = document.createElement('canvas'); c.width = 480; c.height = Math.round(480 * i.height / i.width); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7).split(',')[1]; }, b.toString('base64'));
    for (const v of ['r128', 'r188']) { const t = await small(s[v]); for (let i = 0; i * 4000 < t.length; i++) out.push(`IMG|${k}|${v}|${i}|${t.slice(i * 4000, i * 4000 + 4000)}|END`); }
  }
  fs.writeFileSync('.ui-gate/cmp.txt', out.join('\n'));
  expect(true, '比對用，刻意失敗以上傳圖片').toBe(false);
});
