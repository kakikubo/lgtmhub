import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getCachedImageDetail,
  getCachedUploaderProfile,
  imageDetailCacheTag,
} from '@/src/services/cache/get-image-detail';

const cacheTag = vi.fn();
const cacheLife = vi.fn();
const getImageDetail = vi.fn();
const findById = vi.fn();

vi.mock('next/cache', () => ({
  cacheTag: (...args: unknown[]) => cacheTag(...args),
  cacheLife: (...args: unknown[]) => cacheLife(...args),
}));
vi.mock('@/src/lib/supabase/anon', () => ({ createAnonClient: () => ({}) }));
vi.mock('@/src/services/image-service', () => ({
  buildImageService: () => ({ getImageDetail }),
}));
vi.mock('@/src/services/user-profile-service', () => ({
  buildUserProfileService: () => ({ findById }),
}));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('getCachedImageDetail', () => {
  it('画像ごとのタグを付け、存在する画像は最長で保持する', async () => {
    const image = { id: 'image-1' };
    getImageDetail.mockResolvedValue(image);

    await expect(getCachedImageDetail('image-1')).resolves.toBe(image);
    expect(cacheTag).toHaveBeenCalledWith(imageDetailCacheTag('image-1'));
    expect(cacheLife).toHaveBeenCalledWith('max');
  });

  it('存在しない画像は短命にする', async () => {
    getImageDetail.mockResolvedValue(null);

    await expect(getCachedImageDetail('image-1')).resolves.toBeNull();
    expect(cacheLife).toHaveBeenCalledWith('minutes');
  });

  it('取得エラーは null に倒さず throw する', async () => {
    getImageDetail.mockRejectedValue(new Error('db down'));

    await expect(getCachedImageDetail('image-1')).rejects.toThrow('db down');
  });
});

describe('getCachedUploaderProfile', () => {
  it('投稿者プロフィールを時間単位で保持する', async () => {
    const profile = { id: 'user-1' };
    findById.mockResolvedValue(profile);

    await expect(getCachedUploaderProfile('user-1')).resolves.toBe(profile);
    expect(findById).toHaveBeenCalledWith('user-1');
    expect(cacheLife).toHaveBeenCalledWith('hours');
  });
});
