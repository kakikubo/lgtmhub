import { notFound } from 'next/navigation';

// どのルートにも一致しない URL を (site) レイアウトに取り込み、(site)/not-found.tsx を
// ヘッダー付きで描画させる (Issue #398)。params を読むと cacheComponents 下で Suspense か
// generateStaticParams が要るので、読まずに notFound() だけを呼ぶ
export default function CatchAllNotFound(): never {
  notFound();
}
