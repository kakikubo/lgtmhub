import { expect, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { SEED_IMAGE_COUNT, SEED_IMAGES } from './fixtures/seed-images';
import { serviceRoleClient } from './fixtures/supabase-clients';

// Issue #379: 重複判定とランダム抽出を DB 側の RPC に寄せた。SQL は unit テストではモックされるため、
// 実 DB で判定の境界と実行権限を確認する。

// supabase/seed.sql の 1 件目の pHash (`left(repeat('0', 1) || repeat('01', 512), 1024)`)
const SEED_P_HASH = `0${'01'.repeat(512)}`.slice(0, 1024);

/**
 * 末尾から count ビットを反転する。seed の pHash 同士は先頭付近の数ビットしか違わないため、
 * 先頭を反転すると別の seed 画像に近づいてしまう。
 */
function flipBits(pHash: string, count: number): string {
  const head = pHash.slice(0, pHash.length - count);
  const tail = pHash.slice(pHash.length - count);
  return head + tail.replace(/[01]/g, (bit) => (bit === '0' ? '1' : '0'));
}

test.describe('find_similar_lgtm_image', () => {
  test('ハミング距離が閾値以下なら id、超えたら null を返す', async () => {
    const service = serviceRoleClient();

    const within = await service.rpc('find_similar_lgtm_image', {
      p_p_hash: flipBits(SEED_P_HASH, 10),
      p_max_distance: 10,
    });
    expect(within.error).toBeNull();
    expect(within.data).toBe(SEED_IMAGES[0].id);

    const beyond = await service.rpc('find_similar_lgtm_image', {
      p_p_hash: flipBits(SEED_P_HASH, 11),
      p_max_distance: 10,
    });
    expect(beyond.error).toBeNull();
    expect(beyond.data).toBeNull();
  });

  test('p_exclude_id で自分自身を除外できる', async () => {
    const { data, error } = await serviceRoleClient().rpc('find_similar_lgtm_image', {
      p_p_hash: SEED_P_HASH,
      p_max_distance: 10,
      p_exclude_id: SEED_IMAGES[0].id,
    });

    expect(error).toBeNull();
    // 次に近いのは 1 ビット違いの 3 件目
    expect(data).toBe(SEED_IMAGES[2].id);
  });

  test('anon ロールは実行できない', async () => {
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { error } = await anon.rpc('find_similar_lgtm_image', {
      p_p_hash: SEED_P_HASH,
      p_max_distance: 10,
    });

    expect(error?.code).toBe('42501');
  });
});

test('GET /api/images/random は公開画像を重複なく返す', async ({ request }) => {
  const response = await request.get('/api/images/random');
  expect(response.status()).toBe(200);

  const body: { images: { id: string }[] } = await response.json();
  const ids = body.images.map((image) => image.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBeGreaterThanOrEqual(SEED_IMAGE_COUNT);
  expect(ids).toEqual(expect.arrayContaining(SEED_IMAGES.map((image) => image.id)));
});
