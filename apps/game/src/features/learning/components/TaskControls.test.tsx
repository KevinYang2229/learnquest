import type { InteractionSnapshot } from '@learnquest/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TaskControls } from './TaskControls';

const distribute: InteractionSnapshot = {
  kind: 'distribute',
  status: 'interact',
  pool: 2,
  counts: [0, 1],
  canSubmit: false,
};

describe('TaskControls', () => {
  it('lets keyboard users place and remove objects', async () => {
    const onAction = vi.fn();
    const user = userEvent.setup();
    render(<TaskControls state={distribute} onAction={onAction} />);
    await user.tab();
    expect(screen.getByRole('button', { name: '放一個到第 1 籃' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onAction).toHaveBeenLastCalledWith({ type: 'place', target: 0 });
    await user.click(screen.getByRole('button', { name: '從第 2 籃拿出一個' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'remove', target: 1 });
    expect(screen.getByRole('button', { name: '從第 1 籃拿出一個' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '送出答案' })).toBeDisabled();
  });

  it('marks the selected compare group with aria-pressed', async () => {
    const onAction = vi.fn();
    render(
      <TaskControls
        state={{
          kind: 'compare',
          status: 'interact',
          groups: [5, 7],
          selected: 1,
          canSubmit: true,
        }}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('button', { name: '第 2 組（7 個）' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(screen.getByRole('button', { name: '第 1 組（5 個）' }));
    expect(onAction).toHaveBeenCalledWith({ type: 'select', group: 0 });
    await userEvent.click(screen.getByRole('button', { name: '送出答案' }));
    expect(onAction).toHaveBeenLastCalledWith({ type: 'submit' });
  });

  it('moves order items with forward/back buttons and disables the edges', async () => {
    const onAction = vi.fn();
    render(
      <TaskControls
        state={{
          kind: 'order',
          status: 'interact',
          groups: [4, 2, 3],
          sequence: [0, 1, 2],
          canSubmit: true,
        }}
        onAction={onAction}
      />,
    );
    expect(screen.getByRole('button', { name: '第 1 組往前' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '第 3 組往後' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: '第 2 組往前' }));
    expect(onAction).toHaveBeenCalledWith({ type: 'swap', a: 1, b: 0 });
  });

  it('locks every control after submitting', () => {
    render(<TaskControls state={{ ...distribute, status: 'submitted' }} onAction={vi.fn()} />);
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('已送出');
  });
});
