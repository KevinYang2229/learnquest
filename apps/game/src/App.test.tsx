import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

// Phaser needs a real canvas; the bridge is covered by E2E in Chromium.
vi.mock('@/game/bridge/GameStage', () => ({
  default: () => <div data-testid="game-stage" />,
}));

describe('App', () => {
  it('renders the shared Button from @learnopia/ui', () => {
    render(<App />);
    expect(screen.getByTestId('primary-button').tagName).toBe('BUTTON');
  });

  it('mounts and unmounts the game stage', async () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '進入關卡' }));
    expect(await screen.findByTestId('game-stage')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '離開關卡' }));
    expect(screen.queryByTestId('game-stage')).not.toBeInTheDocument();
  });
});
