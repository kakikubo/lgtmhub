import { expect, test } from '@playwright/test';

// Issue #433: アイコンが無いと /favicon.ico が (site) の catch-all に落ち、
// 404 のたびに Header の認証往復が走る。アイコンとして配信されることを確認する。
test.describe('favicon', () => {
  test('/favicon.ico が画像として 200 を返す', async ({ request }) => {
    const response = await request.get('/favicon.ico');

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/x-icon');
  });

  test('head の icon リンクが SVG を指し、200 を返す', async ({ page, request }) => {
    await page.goto('/');

    const icon = page.locator('link[rel="icon"][type="image/svg+xml"]');
    await expect(icon).toHaveCount(1);
    const href = await icon.getAttribute('href');
    expect(href).toMatch(/^\/icon\.svg/);

    const response = await request.get(href ?? '');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('image/svg+xml');
  });
});
