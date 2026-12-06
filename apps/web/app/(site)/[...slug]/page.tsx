import { notFound } from 'next/navigation';

// どのルートにも一致しない URL を (site) レイアウトに取り込み、(site)/not-found.tsx を
// ヘッダー付きで描画させる (Issue #398)。catch-all は静的・動的ルートより優先度が低いため
// 既存ルートは奪わない。params を読むと cacheComponents 下で Suspense か
// generateStaticParams が要るので、読まずに notFound() だけを呼ぶ
export default function CatchAllNotFound(): never {
  notFound();
}
