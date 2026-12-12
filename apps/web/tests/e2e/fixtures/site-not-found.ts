import { expect, type Page } from '@playwright/test';

/**
 * app/(site)/not-found.tsx の日本語 404 が (site) レイアウト内でヘッダー付きで描画されていることを検証する。
 * HTTP ステータス (404 / soft 404 の 200) は経路ごとに違うので呼び出し側で検証する。
 */
export async function expectSiteNotFoundPage(page: Page): Promise<void> {
  await expect(page.getByTestId('not-found-page')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'ページが見つかりません' })).toBeVisible();
  await expect(page.getByTestId('not-found-home-link')).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'LGTMHub' })).toBeVisible();
}
