import { connection, type NextRequest, NextResponse } from 'next/server';
import { AppError, UnauthorizedError } from '@/src/lib/errors';
import { PRIVATE_CACHE_HEADERS } from '@/src/lib/http/cache-headers';
import { createClient } from '@/src/lib/supabase/server';
import { favoriteImageIdsQuerySchema } from '@/src/lib/validation/favorite';
import { buildFavoriteService } from '@/src/services/favorite-service';

/**
 * `?imageIds=` で渡した画像のうち、自分がお気に入り登録済みの画像 ID を返す。
 *
 * トップの一覧は 'use cache' で匿名キャッシュされ、「もっと読み込む」「ランダム表示」は
 * クライアント fetch でカードを増やすため、サーバー側でユーザー固有のハート状態を埋め込めない。
 * クライアントが描画したハートの分だけこれを取得し、初期状態を決める。
 * 全件を返さないのは PostgREST の max_rows で黙って切り詰められるため (Issue #379)。
 *
 * 未ログインは 401 を返す。クライアントはこれを「未ログイン」の判定に使い、
 * ハート押下時に GitHub ログインへ誘導する。
 *
 * 静的セグメント `ids` は動的セグメント `[lgtmImageId]` より優先されるため、
 * DELETE /api/favorites/:lgtmImageId とルートが衝突することはない。
 */
export async function GET(request: NextRequest) {
  // cacheComponents 下では `export const dynamic` が非互換のため connection() で prerender を抑止する
  // (app/api/images/random/route.ts と同方針)。
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: '認証が必要です' },
      { status: 401, headers: PRIVATE_CACHE_HEADERS },
    );
  }

  const parsed = favoriteImageIdsQuerySchema.safeParse({
    imageIds: request.nextUrl.searchParams.get('imageIds') ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? '入力値が不正です' },
      { status: 400, headers: PRIVATE_CACHE_HEADERS },
    );
  }

  try {
    const service = buildFavoriteService(supabase);
    const lgtmImageIds = await service.listFavoriteImageIds(user.id, parsed.data.imageIds);

    return NextResponse.json({ lgtmImageIds }, { status: 200, headers: PRIVATE_CACHE_HEADERS });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json(
        { error: err.message },
        { status: 401, headers: PRIVATE_CACHE_HEADERS },
      );
    }
    if (err instanceof AppError) {
      console.error('[GET /api/favorites/ids] AppError', err);
      return NextResponse.json(
        { error: 'サーバーエラーが発生しました' },
        { status: 500, headers: PRIVATE_CACHE_HEADERS },
      );
    }
    console.error('[GET /api/favorites/ids]', err);
    return NextResponse.json(
      { error: 'サーバーエラーが発生しました' },
      { status: 500, headers: PRIVATE_CACHE_HEADERS },
    );
  }
}
