import { cacheLife, cacheTag } from 'next/cache';
import { createAnonClient } from '@/src/lib/supabase/anon';
import { buildImageService } from '@/src/services/image-service';
import { buildUserProfileService } from '@/src/services/user-profile-service';
import type { PublicLgtmImageDetail } from '@/src/types/image';
import type { UserProfile } from '@/src/types/user';

/** 画像 1 件分の詳細キャッシュのタグ。削除 / 再生成した画像だけを破棄するために ID ごとに分ける */
export function imageDetailCacheTag(id: string): string {
  return `lgtm-images:detail:${id}`;
}

/**
 * 詳細ページ用の画像をタグ付きでキャッシュする (Issue #43)。
 *
 * 削除 / 再生成時は `revalidateTag(imageDetailCacheTag(id), { expire: 0 })` で破棄する。
 * 一覧の `'max'` (stale-while-revalidate) を使わないのは、削除済みの画像や、
 * 再生成で Blob が消えた旧 URL を 1 回でも配信しないため。
 *
 * 取得エラーは握りつぶさず throw する。ここで null に倒すと、一時的な DB 障害が
 * 「存在しない画像」としてキャッシュされてしまう。
 */
export async function getCachedImageDetail(id: string): Promise<PublicLgtmImageDetail | null> {
  'use cache';
  cacheTag(imageDetailCacheTag(id));

  const image = await buildImageService(createAnonClient()).getImageDetail(id);
  // 存在しない ID は無数にあり得るため、短命にしてキャッシュに溜めない
  cacheLife(image ? 'max' : 'minutes');
  return image;
}

/**
 * 投稿者プロフィールをキャッシュする。表示名 / アバターはログイン時に同期されるが、
 * 反映の遅れは許容できるため、タグでの破棄は設けず時間で更新する。
 */
export async function getCachedUploaderProfile(uploaderId: string): Promise<UserProfile | null> {
  'use cache';
  cacheLife('hours');

  return buildUserProfileService(createAnonClient()).findById(uploaderId);
}
