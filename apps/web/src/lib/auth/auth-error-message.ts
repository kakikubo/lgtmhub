export const AUTH_ERROR_PARAM = 'auth_error';

const LOGIN_FAILED_MESSAGE = 'ログインに失敗しました。時間をおいて再度お試しください';

/**
 * `?auth_error=` の値を表示用メッセージに変換する。
 * クエリは誰でも書き換えられるため、値そのものは画面に出さず既知のコードだけを引き当てる。
 */
export function authErrorMessage(code: string): string {
  switch (code) {
    case 'login_required':
      return 'この操作にはログインが必要です。GitHub でログインしてください';
    case 'missing_code':
      return 'ログインが完了しませんでした。もう一度お試しください';
    default:
      // signin_failed / exchange_failed / 未知のコード
      return LOGIN_FAILED_MESSAGE;
  }
}
