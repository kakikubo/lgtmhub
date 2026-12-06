import { expect, test } from '@playwright/test';

// Issue #398: どのルートにも一致しない URL も (site)/[...slug]/page.tsx で (site) レイアウトに
// 取り込み、ヘッダー付きの日本語 404 を出す。Suspense 境界 (loading.tsx) を通らずに notFound() が
// 呼ばれるため、/images/<存在しない UUID> の soft 404 と違い HTTP ステータスも 404 になる
test.describe('未定義 URL の 404', () => {
  for (const path of ['/foo', '/foo/bar/baz']) {
    test(`${path} でヘッダー付きの日本語 404 が表示される`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(404);
      await expect(page.getByTestId('not-found-page')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
      await expect(page.getByTestId('not-found-home-link')).toHaveAttribute('href', '/');
      await expect(page.getByRole('link', { name: 'LGTMHub' })).toBeVisible();
    });
  }
});
