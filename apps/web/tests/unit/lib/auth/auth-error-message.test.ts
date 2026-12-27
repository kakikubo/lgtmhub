import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '@/src/lib/auth/auth-error-message';

describe('authErrorMessage', () => {
  it.each([
    ['login_required', 'ログインが必要です'],
    ['missing_code', 'ログインが完了しませんでした'],
    ['signin_failed', 'ログインに失敗しました'],
    ['exchange_failed', 'ログインに失敗しました'],
  ])('%s を対応するメッセージに変換する', (code, expected) => {
    expect(authErrorMessage(code)).toContain(expected);
  });

  it('未知のコードは値を出さず汎用メッセージにする', () => {
    const message = authErrorMessage('<b>evil</b>');
    expect(message).toContain('ログインに失敗しました');
    expect(message).not.toContain('evil');
  });
});
