import path from 'node:path';
import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import {
  buildContentSecurityPolicy,
  STRICT_TRANSPORT_SECURITY,
} from './src/lib/security/security-headers';

// sharp 0.35 以降は libvips が `@img/sharp-libvips-<platform>` という platform-specific
// optional dep に分離された。Next.js は sharp を external 扱いするため、
// Vercel ランタイム (linux-x64 glibc) のバンドルに `.so` がトレースされず
// `ERR_DLOPEN_FAILED: libvips-cpp.so.*` で落ちる。trace に明示して .nft.json に含める。
//
// pnpm は `node_modules/@img/...` を `.pnpm/...` への symlink にするため、
// symlink 経由のパスで trace すると Vercel が「invalid deployment package
// (files in symlinked directories)」で reject する。.pnpm 配下の実体パスを直接指す。
// pnpm workspace では .pnpm の実体が monorepo ルートの node_modules に置かれる。
const SHARP_LINUX_X64_TRACE = [
  '../../node_modules/.pnpm/@img+sharp-libvips-linux-x64@*/node_modules/@img/sharp-libvips-linux-x64/**/*',
  '../../node_modules/.pnpm/@img+sharp-linux-x64@*/node_modules/@img/sharp-linux-x64/**/*',
];

// LGTM 画像合成 (src/lib/image/compose-lgtm.ts) が実行時に読むフォント。
// public/ 配下は静的配信用にデプロイされるが、関数側のファイルシステムからの読み出しは
// file tracing で検出されたファイルしか保証されないため、文字列パス参照分を補う。
// public/fonts/_preview はフォント比較スクリプト専用なので含めない。
const LGTM_FONT_TRACE = './public/fonts/ArchivoBlack-Regular.ttf';

const nextConfig: NextConfig = {
  // Cache Components (旧 PPR)。静的シェルを先行配信し、動的部分は Suspense 境界で
  // ストリーミングする。トップページの初期画像一覧は `'use cache'` でキャッシュする。
  cacheComponents: true,
  // TypeScript 7 (Go 製ネイティブ移植版) は Next.js が使う JS Compiler API を提供しない。
  // このフラグを立てると型チェックを compiler API 呼び出しではなく tsc CLI の
  // サブプロセス実行に切り替えるため、TS7 でも `next build` が通る。
  // Next.js が TS7 の compiler API に対応したら削除する。
  experimental: {
    useTypeScriptCli: true,
  },
  // monorepo ルート。依存の実体 (node_modules/.pnpm) がアプリ外にあるため、
  // ここを apps/web にすると関数バンドルへ依存がトレースされない。
  outputFileTracingRoot: path.resolve(__dirname, '../..'),
  // キーは picomatch の部分一致 (contains) で評価される。'/api/images' は配下の route にも、
  // '/' は全 route にも効く。一致の仕様に頼らず読めるよう、必要な route は個別に書く。
  // '/api/images/[id]' (DELETE) は合成しないが、image-service 経由で sharp を読み込むため必要。
  outputFileTracingIncludes: {
    '/api/images': [LGTM_FONT_TRACE, ...SHARP_LINUX_X64_TRACE],
    '/api/images/[id]': SHARP_LINUX_X64_TRACE,
    '/api/images/[id]/regenerate': [LGTM_FONT_TRACE, ...SHARP_LINUX_X64_TRACE],
    '/api/images/random': SHARP_LINUX_X64_TRACE,
    '/': SHARP_LINUX_X64_TRACE,
    '/images/[id]': SHARP_LINUX_X64_TRACE,
  },
  // CSP / HSTS は vercel.json ではなくここで付ける。vercel.json の headers は
  // next start / next dev に適用されず e2e で検証できないため (Issue #276)。
  // CSP は Report-Only で導入し、違反がないことを確認してから enforce に切り替える。
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy-Report-Only',
            value: buildContentSecurityPolicy({
              supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
              sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
              isDev: process.env.NODE_ENV === 'development',
            }),
          },
          { key: 'Strict-Transport-Security', value: STRICT_TRANSPORT_SECURITY },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
      },
      {
        protocol: 'https',
        hostname: 'avatars.githubusercontent.com',
      },
    ],
  },
};

// org / project / authToken は SENTRY_ORG / SENTRY_PROJECT / SENTRY_AUTH_TOKEN から読まれる。
// トークンは Vercel の Production スコープにだけ置くため、source map のアップロードは本番ビルドだけで行う。
// アップロード後の .map はデフォルトで削除され、本番に配信されない (Issue #175)
export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  widenClientFileUpload: true,
  telemetry: false,
});
