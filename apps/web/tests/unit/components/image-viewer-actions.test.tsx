import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ImageViewerActions } from '@/components/image-viewer-actions';

const getUser = vi.fn();
const findById = vi.fn();

vi.mock('@/src/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock('@/src/services/user-profile-service', () => ({
  buildUserProfileService: () => ({ findById }),
}));
vi.mock('@/components/image-detail-actions', () => ({
  ImageDetailActions: () => <div data-testid="owner-actions" />,
}));
vi.mock('@/components/image-regenerate-action', () => ({
  ImageRegenerateAction: () => <div data-testid="admin-actions" />,
}));

async function renderActions(uploaderId = 'owner') {
  render(
    await ImageViewerActions({
      imageId: 'image-1',
      uploaderId,
      originalUrl: 'https://example.com/a.png',
    }),
  );
}

beforeEach(() => {
  getUser.mockReset();
  findById.mockReset().mockResolvedValue({ isAdmin: false });
});

describe('ImageViewerActions', () => {
  it('未ログインなら何も出さず、プロフィールも取得しない', async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await renderActions();

    expect(screen.queryByTestId('owner-actions')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-actions')).not.toBeInTheDocument();
    expect(findById).not.toHaveBeenCalled();
  });

  it('所有者には削除だけを出す', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'owner' } } });
    await renderActions();

    expect(screen.getByTestId('owner-actions')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-actions')).not.toBeInTheDocument();
  });

  it('所有者でない管理者には再生成だけを出す', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'admin' } } });
    findById.mockResolvedValue({ isAdmin: true });
    await renderActions();

    expect(screen.queryByTestId('owner-actions')).not.toBeInTheDocument();
    expect(screen.getByTestId('admin-actions')).toBeInTheDocument();
  });

  it('プロフィール取得に失敗しても所有者の削除は出す', async () => {
    getUser.mockResolvedValue({ data: { user: { id: 'owner' } } });
    findById.mockRejectedValue(new Error('db down'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await renderActions();

    expect(screen.getByTestId('owner-actions')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-actions')).not.toBeInTheDocument();
    spy.mockRestore();
  });
});
