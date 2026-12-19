import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { routes } from './router';

vi.mock('@/game/bridge/GameStage', () => ({ default: () => <div data-testid="game-stage" /> }));

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

describe('game routes', () => {
  it('redirects / to the guest demo', async () => {
    const router = renderAt('/');
    expect(await screen.findByRole('button', { name: '開始冒險' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/demo');
  });

  it('the demo intro links to the parent area', async () => {
    renderAt('/demo');
    expect(await screen.findByRole('link', { name: '家長區' })).toHaveAttribute(
      'href',
      '/parent/children',
    );
  });

  it('shows a friendly not-found page with a way back', async () => {
    renderAt('/nope');
    expect(await screen.findByRole('heading', { name: '找不到這一頁' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '回到試玩' })).toHaveAttribute('href', '/demo');
  });
});
