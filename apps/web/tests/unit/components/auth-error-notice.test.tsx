import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthErrorNotice } from '@/components/auth-error-notice';

const replace = vi.fn();
const router = { replace };
let searchParams: URLSearchParams;

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/',
  useSearchParams: () => searchParams,
}));

beforeEach(() => {
  replace.mockReset();
  searchParams = new URLSearchParams();
});

describe('AuthErrorNotice', () => {
  it('auth_error が無ければ何も表示せず URL も変えない', () => {
    render(<AuthErrorNotice />);

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it('auth_error があれば理由を表示し、クエリを消した後も表示を保つ', () => {
    searchParams = new URLSearchParams('auth_error=login_required');
    const { rerender } = render(<AuthErrorNotice />);

    expect(screen.getByRole('alert')).toHaveTextContent('ログインが必要です');
    expect(replace).toHaveBeenCalledWith('/', { scroll: false });

    searchParams = new URLSearchParams();
    rerender(<AuthErrorNotice />);

    expect(screen.getByRole('alert')).toHaveTextContent('ログインが必要です');
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('他のクエリは残す', () => {
    searchParams = new URLSearchParams('utm_source=x&auth_error=signin_failed');
    render(<AuthErrorNotice />);

    expect(replace).toHaveBeenCalledWith('/?utm_source=x', { scroll: false });
  });
});
