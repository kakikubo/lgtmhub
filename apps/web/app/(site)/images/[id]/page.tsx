import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';
import { CopyMarkdownButton } from '@/components/copy-markdown-button';
import { FavoriteButton } from '@/components/favorite-button';
import { ImageViewerActions } from '@/components/image-viewer-actions';
import { UploaderProfileRow } from '@/components/uploader-profile-row';
import { buildImageDetailMetadata } from '@/src/lib/metadata/image-detail';
import {
  getCachedImageDetail,
  getCachedUploaderProfile,
} from '@/src/services/cache/get-image-detail';
import { getHomeImagesInitial } from '@/src/services/cache/list-home-images';
import type { PublicLgtmImageDetail } from '@/src/types/image';
import type { UserProfile } from '@/src/types/user';

interface ImageDetailPageProps {
  params: Promise<{ id: string }>;
}

interface DetailViewProps {
  image: PublicLgtmImageDetail;
  uploader: UserProfile | null;
}

const imageIdSchema = z.guid();

// cacheComponents 下の generateStaticParams は最低 1 件を返す必要がある。
// 画像が 0 件 / ビルド時に DB へ届かない場合のダミーで、ページ側は DB を引かずに 404 にする。
const PLACEHOLDER_IMAGE_ID = '00000000-0000-0000-0000-000000000000';

/**
 * トップに並ぶ画像だけをビルド時に生成する。それ以外の ID は初回アクセス時に生成して
 * 以降使い回す (ISR)。破棄は imageDetailCacheTag で行う (Issue #43)。
 */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  const ids = await getHomeImagesInitial()
    .then((result) => result.images.map((image) => image.id))
    .catch((err: unknown): string[] => {
      console.error('[ImageDetailPage] failed to list images for static params', err);
      return [];
    });
  return (ids.length > 0 ? ids : [PLACEHOLDER_IMAGE_ID]).map((id) => ({ id }));
}

async function loadImage(id: string): Promise<PublicLgtmImageDetail | null> {
  if (id === PLACEHOLDER_IMAGE_ID || !imageIdSchema.safeParse(id).success) return null;
  return getCachedImageDetail(id);
}

function DetailView({ image, uploader }: DetailViewProps) {
  return (
    <section data-testid="image-detail-page" className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <Link
        href="/"
        data-testid="image-detail-back-link"
        className="inline-block text-sm text-gray-600 hover:text-gray-900"
      >
        ← 一覧に戻る
      </Link>

      <div
        data-testid="image-detail-image"
        className="mx-auto max-w-[400px] overflow-hidden rounded border bg-gray-50"
      >
        <Image
          src={image.imageUrl}
          alt="LGTM"
          width={image.width}
          height={image.height}
          sizes="(min-width: 768px) 400px, 100vw"
          priority
          // Next.js Image Optimizer はアニメーション WebP のフレームを 1 枚に
          // 潰してしまうため、アニメ画像のときだけ最適化をスキップする (Issue #201)。
          // 静止画は Optimizer のサイズ圧縮 / フォーマット選択を活かす。
          unoptimized={image.isAnimated}
          className="h-auto w-full"
        />
      </div>

      <UploaderProfileRow profile={uploader} />

      <CopyMarkdownButton imageUrl={image.imageUrl} />

      <FavoriteButton lgtmImageId={image.id} />

      <Suspense fallback={null}>
        <ImageViewerActions
          imageId={image.id}
          uploaderId={image.uploaderId}
          originalUrl={image.originalUrl}
        />
      </Suspense>
    </section>
  );
}

export async function generateMetadata({ params }: ImageDetailPageProps): Promise<Metadata> {
  const { id } = await params;

  // 取得失敗・存在しない場合は空を返し、ページ本体のエラー画面 / notFound() (noindex) に任せる
  const image = await loadImage(id).catch((err: unknown): PublicLgtmImageDetail | null => {
    console.error('[ImageDetailPage] failed to load image for metadata', err);
    return null;
  });

  return image ? buildImageDetailMetadata(image) : {};
}

export default async function ImageDetailPage({ params }: ImageDetailPageProps) {
  const { id } = await params;

  // この結果はページごと保存されるため、DB 障害を notFound() に倒さず throw して
  // error.tsx に任せる。404 にすると障害が復旧しても 404 が残り続ける。
  const image = await loadImage(id);
  if (!image) {
    notFound();
  }

  // 投稿者の取得失敗は Unknown 表示へ degrade する
  const uploader = await getCachedUploaderProfile(image.uploaderId).catch((err: unknown) => {
    console.error('[ImageDetailPage] failed to load uploader profile', err);
    return null;
  });

  return <DetailView image={image} uploader={uploader} />;
}
