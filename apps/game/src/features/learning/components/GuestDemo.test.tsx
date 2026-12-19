import type { LevelTask, TaskResponse } from '@learnopia/contracts';
import type { GameStageProps } from '@/game/bridge/GameStage';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GuestDemo } from './GuestDemo';

const RIGHT: Record<LevelTask['type'], TaskResponse> = {
  compare: { kind: 'compare', selectedIndex: 1 },
  distribute: { kind: 'distribute', counts: [4, 4, 4] },
  order: { kind: 'order', sequence: [1, 2, 0] },
};
const WRONG: Record<LevelTask['type'], TaskResponse> = {
  compare: { kind: 'compare', selectedIndex: 0 },
  distribute: { kind: 'distribute', counts: [1, 1, 1] },
  order: { kind: 'order', sequence: [0, 1, 2] },
};

vi.mock('@/game/bridge/village-bridge', () => ({ mountVillage: () => () => {} }));
let eventSeq = 0;

// Phaser needs a real canvas (covered by E2E); this stub submits like the scene would.
vi.mock('@/game/bridge/GameStage', () => ({
  default: ({ task, completed, onSubmit }: GameStageProps) => {
    const submit = (response: TaskResponse) => {
      eventSeq += 1;
      onSubmit?.({ taskId: task.id, clientEventId: `e${eventSeq}`, response });
    };
    return (
      <div data-testid="game-stage" data-task={task.id} data-completed={String(completed)}>
        <button onClick={() => submit(RIGHT[task.type])}>stub-right</button>
        <button onClick={() => submit(WRONG[task.type])}>stub-wrong</button>
      </div>
    );
  },
}));

// jsdom has no modal dialogs; the pause and hint dialogs only need open/close here.
beforeAll(() => {
  const proto = HTMLDialogElement.prototype as Partial<HTMLDialogElement>;
  if (typeof proto.showModal !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      value(this: HTMLDialogElement) {
        this.open = true;
      },
    });
  }
  if (typeof proto.close !== 'function') {
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      value(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GuestDemo', () => {
  it('plays the whole level without login: wrong → feedback → hint → right → next → complete', async () => {
    const user = userEvent.setup();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<GuestDemo />);
    expect(screen.getByText(/不會保存任何紀錄/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '開始冒險' }));

    expect(await screen.findByTestId('game-stage')).toBeInTheDocument();
    expect(screen.getByTestId('demo-progress')).toHaveTextContent('第 1 / 3 題');

    await user.click(screen.getByRole('button', { name: 'stub-wrong' }));
    expect(screen.getByTestId('feedback')).toHaveTextContent('再比一比，哪一籃比較多？');
    expect(screen.queryByTestId('next-task')).not.toBeInTheDocument();

    // Hints open in a dialog (market layout); the HUD button then only reopens it.
    await user.click(screen.getByRole('button', { name: '提示' }));
    expect(screen.getByRole('dialog', { name: '村長的提示' })).toBeInTheDocument();
    expect(screen.getByTestId('hints').children).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '再一個提示' }));
    expect(screen.getByTestId('hints').children).toHaveLength(2);
    expect(screen.queryByRole('button', { name: '再一個提示' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '知道了' }));
    expect(screen.queryByRole('dialog', { name: '村長的提示' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '看提示' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'stub-right' }));
    expect(screen.getByTestId('feedback')).toHaveTextContent('答對了');
    await user.click(screen.getByRole('button', { name: '下一題' }));
    expect(screen.getByTestId('demo-progress')).toHaveTextContent('第 2 / 3 題');
    expect(screen.getByTestId('feedback')).toBeEmptyDOMElement();
    expect(screen.queryByTestId('hints')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'stub-wrong' }));
    expect(screen.getByTestId('feedback')).toHaveTextContent('數一數');
    await user.click(screen.getByRole('button', { name: 'stub-right' }));
    await user.click(screen.getByRole('button', { name: '下一題' }));

    await user.click(screen.getByRole('button', { name: 'stub-right' }));
    await user.click(screen.getByRole('button', { name: '看看成果' }));
    expect(screen.getByRole('heading', { name: '你完成了 3 個任務！' })).toBeInTheDocument();
    expect(screen.getByTestId('game-stage')).toHaveAttribute('data-completed', 'true');

    await user.click(screen.getByRole('button', { name: '再玩一次' }));
    expect(screen.getByRole('button', { name: '開始冒險' })).toBeInTheDocument();
    expect(screen.queryByTestId('game-stage')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    for (const action of ['下一題', '下一題', '看看成果']) {
      await user.click(await screen.findByRole('button', { name: 'stub-right' }));
      expect(screen.queryByTestId('egg-progress')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: action }));
    }
    expect(screen.getByText('小星仔又陪你完成了冒險！')).toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
  });

  it('leaving the demo unmounts the game stage', async () => {
    const user = userEvent.setup();
    render(<GuestDemo />);
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    expect(await screen.findByTestId('game-stage')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '離開試玩' }));
    expect(screen.queryByTestId('game-stage')).not.toBeInTheDocument();
  });
});
