'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AUTH_ERROR_PARAM, authErrorMessage } from '@/src/lib/auth/auth-error-message';

/**
 * `?auth_error=` 付きでリダイレクトされてきた理由を表示する (Issue #376)。
 *
 * 再読み込みや URL 共有で同じエラーが出続けないよう、表示したらクエリを消す。
 * クエリが消えてもメッセージは残す必要があるため、state に写してから replace する。
 */
export function AuthErrorNotice() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const code = searchParams.get(AUTH_ERROR_PARAM);
  const [shownCode, setShownCode] = useState<string | null>(null);

  if (code && code !== shownCode) setShownCode(code);

  useEffect(() => {
    if (!code) return;

    const rest = new URLSearchParams(searchParams);
    rest.delete(AUTH_ERROR_PARAM);
    const query = rest.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [code, searchParams, pathname, router]);

  // cacheComponents 下では別ページへ遷移しても state が保持され得る。
  // 戻ってきたときに古いエラーを出さないよう、離れるときに消す。
  useEffect(() => () => setShownCode(null), []);

  if (!shownCode) return null;

  return (
    <p
      role="alert"
      data-testid="auth-error"
      className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
    >
      {authErrorMessage(shownCode)}
    </p>
  );
}
