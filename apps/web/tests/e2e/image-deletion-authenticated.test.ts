import { expect, test } from '@playwright/test';
import { expectSiteNotFoundPage } from './fixtures/site-not-found';
import { serviceRoleClient, signedInClient } from './fixtures/supabase-clients';

// Issue #43: 詳細ページはページごとキャッシュされる。所有者にだけ操作が出ることと、
// 削除した画像のページが 1 回も配信されないことを実際のキャッシュで確認する。
// playwright.config.ts の `authenticated` プロジェクトでのみ実行する。

// favorites-authenticated.test.ts / seed.sql の pHash と十分離れたパターン
const FIXTURE_P_HASH = '00001111'.repeat(128);

test('キャッシュ済みの詳細ページは、所有者が削除すると即座に 404 表示になる', async ({
  page,
  browser,
}) => {
  const { userId } = await signedInClient();
  const { data, error } = await serviceRoleClient()
    .rpc('create_lgtm_image', {
      p_uploader_id: userId,
      p_original_url: 'https://example.com/e2e-deletion-fixture.png',
      p_image_url: '/default-avatar.svg',
      p_p_hash: FIXTURE_P_HASH,
      p_width: 266,
      p_height: 199,
      p_file_size_bytes: 1024,
      p_mime_type: 'image/webp',
      p_is_animated: false,
    })
    .select('id')
    .single();
  if (error) throw new Error(`[e2e:deletion] フィクスチャ投入失敗: ${error.message}`);
  const path = `/images/${data.id}`;

  // 未ログインの閲覧でページをキャッシュさせる。所有者向けの操作は含まれない
  const anonymous = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const anonymousPage = await anonymous.newPage();
  for (let i = 0; i < 2; i++) {
    await anonymousPage.goto(path);
    await expect(anonymousPage.getByTestId('image-detail-page')).toBeVisible();
    await expect(anonymousPage.getByTestId('image-delete-trigger')).toHaveCount(0);
  }

  // 同じキャッシュを使っても、所有者には削除ボタンが出る
  await page.goto(path);
  await expect(page.getByTestId('image-delete-trigger')).toBeVisible();

  const response = await page.request.delete(`/api${path}`);
  expect(response.status()).toBe(204);

  await anonymousPage.goto(path);
  await expectSiteNotFoundPage(anonymousPage);
  await anonymous.close();
});
