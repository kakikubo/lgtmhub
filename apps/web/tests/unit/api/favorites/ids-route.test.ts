import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseError } from '@/src/lib/errors';
import { favoriteImageIdsResponseSchema } from '@/src/lib/validation/favorite';

const createClient = vi.fn();
const buildFavoriteService = vi.fn();

// route は cacheComponents 下で dynamic 化するため `connection()` を呼ぶ。
// 単体テストには Next のリクエストスコープが無いので no-op に差し替える (NextResponse は実物を維持)。
vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    connection: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('@/src/lib/supabase/server', () => ({
  createClient: () => createClient(),
}));

vi.mock('@/src/services/favorite-service', () => ({
  buildFavoriteService: () => buildFavoriteService(),
}));

interface AuthState {
  user: { id: string } | null;
}

function buildSupabase(auth: AuthState) {
  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: auth.user } }),
    },
  };
}

beforeEach(() => {
  createClient.mockReset();
  buildFavoriteService.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

const ID_1 = '00000000-0000-4000-8000-000000000001';
const ID_2 = '00000000-0000-4000-8000-000000000002';

async function callGet(query = `?imageIds=${ID_1},${ID_2}`) {
  const { GET } = await import('@/app/api/favorites/ids/route');
  return GET(new NextRequest(`http://localhost/api/favorites/ids${query}`));
}

describe('GET /api/favorites/ids', () => {
  it('未ログインなら 401 を返し Service を呼ばない', async () => {
    createClient.mockResolvedValue(buildSupabase({ user: null }));

    const res = await callGet();

    expect(res.status).toBe(401);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(buildFavoriteService).not.toHaveBeenCalled();
  });

  it('成功時は favoriteImageIdsResponseSchema 準拠の JSON を返す', async () => {
    createClient.mockResolvedValue(buildSupabase({ user: { id: 'user-1' } }));
    const listFavoriteImageIds = vi.fn().mockResolvedValue([ID_2]);
    buildFavoriteService.mockReturnValue({ listFavoriteImageIds });

    const res = await callGet();

    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    const parsed = favoriteImageIdsResponseSchema.parse(await res.json());
    expect(parsed.lgtmImageIds).toEqual([ID_2]);
    expect(listFavoriteImageIds).toHaveBeenCalledWith('user-1', [ID_1, ID_2]);
  });

  it.each([
    ['imageIds が無い', ''],
    ['imageIds が空', '?imageIds='],
    ['UUID でない値を含む', `?imageIds=${ID_1},abc`],
    ['上限 (50 件) を超える', `?imageIds=${Array.from({ length: 51 }, () => ID_1).join(',')}`],
  ])('%s なら 400 を返し Service を呼ばない', async (_label, query) => {
    createClient.mockResolvedValue(buildSupabase({ user: { id: 'user-1' } }));

    const res = await callGet(query);

    expect(res.status).toBe(400);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(buildFavoriteService).not.toHaveBeenCalled();
  });

  it('AppError (DatabaseError) は 500 を返す', async () => {
    createClient.mockResolvedValue(buildSupabase({ user: { id: 'user-1' } }));
    buildFavoriteService.mockReturnValue({
      listFavoriteImageIds: vi.fn().mockRejectedValue(new DatabaseError('ids boom')),
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await callGet();

    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    consoleErrorSpy.mockRestore();
  });

  it('想定外のエラーも 500 を返す', async () => {
    createClient.mockResolvedValue(buildSupabase({ user: { id: 'user-1' } }));
    buildFavoriteService.mockReturnValue({
      listFavoriteImageIds: vi.fn().mockRejectedValue(new Error('unexpected')),
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const res = await callGet();

    expect(res.status).toBe(500);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    consoleErrorSpy.mockRestore();
  });
});
