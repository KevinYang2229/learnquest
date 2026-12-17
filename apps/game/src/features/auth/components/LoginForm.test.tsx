import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ParentAuth } from '../api/auth';
import { LoginForm } from './LoginForm';

const REDIRECT = 'http://localhost:5273/parent/children';

function fakeAuth(sendLink: ParentAuth['sendLink']): ParentAuth {
  return {
    sendLink,
    signOut: vi.fn(() => Promise.resolve()),
    currentUserId: vi.fn(() => Promise.resolve(null)),
    currentEmail: () => Promise.resolve('parent@example.com'),
    accessToken: vi.fn(() => Promise.resolve(null)),
    onChange: vi.fn(() => () => undefined),
  };
}

describe('LoginForm', () => {
  it('sends a magic link that returns to the parent area', async () => {
    const user = userEvent.setup();
    const sendLink = vi.fn<ParentAuth['sendLink']>().mockResolvedValue({ ok: true });
    render(<LoginForm auth={fakeAuth(sendLink)} redirectTo={REDIRECT} />);

    await user.type(screen.getByLabelText('家長電子信箱'), ' parent@example.com ');
    await user.click(screen.getByRole('button', { name: '寄送登入連結' }));
    expect(sendLink).toHaveBeenCalledWith('parent@example.com', REDIRECT);
    expect(screen.getByRole('heading', { name: '請到信箱收信' })).toBeInTheDocument();
    expect(screen.getByText(/這台裝置、這個瀏覽器/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '沒收到？重新寄送' }));
    expect(screen.getByLabelText('家長電子信箱')).toBeInTheDocument();
  });

  it('explains rate limiting and expired links', async () => {
    const user = userEvent.setup();
    const sendLink = vi
      .fn<ParentAuth['sendLink']>()
      .mockResolvedValue({ ok: false, reason: 'rate_limited' });
    render(<LoginForm auth={fakeAuth(sendLink)} redirectTo={REDIRECT} linkExpired />);
    expect(screen.getByRole('alert')).toHaveTextContent('登入連結已失效');

    await user.type(screen.getByLabelText('家長電子信箱'), 'parent@example.com');
    await user.click(screen.getByRole('button', { name: '寄送登入連結' }));
    expect(screen.getByRole('alert')).toHaveTextContent('寄送太頻繁');
  });
});
