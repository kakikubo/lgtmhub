import { ImageDetailActions } from '@/components/image-detail-actions';
import { ImageRegenerateAction } from '@/components/image-regenerate-action';
import { createClient } from '@/src/lib/supabase/server';
import { buildUserProfileService } from '@/src/services/user-profile-service';

interface ImageViewerActionsProps {
  imageId: string;
  uploaderId: string;
  originalUrl: string;
}

/**
 * 閲覧者によって変わる操作 (所有者の削除 / 管理者の再生成)。
 *
 * cookies() に依存するため、キャッシュされる詳細ページ本体から切り離し、
 * 呼び出し側で Suspense に包んでリクエスト時にストリーミングする (Issue #43)。
 */
export async function ImageViewerActions({
  imageId,
  uploaderId,
  originalUrl,
}: ImageViewerActionsProps) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const viewerProfile = await buildUserProfileService(supabase)
    .findById(user.id)
    .catch((err: unknown) => {
      console.error('[ImageViewerActions] failed to load viewer profile', err);
      return null;
    });

  // 所有者判定・管理者判定だけクライアントに渡す。認証情報そのものは流さない
  const isOwner = user.id === uploaderId;
  const isAdmin = viewerProfile?.isAdmin === true;

  return (
    <>
      {isOwner ? <ImageDetailActions imageId={imageId} /> : null}
      {isAdmin ? (
        <ImageRegenerateAction imageId={imageId} currentOriginalUrl={originalUrl} />
      ) : null}
    </>
  );
}
