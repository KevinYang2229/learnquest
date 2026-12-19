import type {
  CompleteSessionResponse,
  CreateSessionResponse,
  LevelTask,
  TaskResponse,
} from '@learnquest/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { GameStageProps } from '@/game/bridge/GameStage';
import { ApiFailure } from '@/services/api/client';
import { DEMO_LEVEL } from '../demo/demo-level';
import { PlayLevel, type PlayLevelProps } from './PlayLevel';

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

let eventSeq = 0;

// Phaser needs a real canvas (covered by E2E); this stub submits like the scene would.
vi.mock('@/game/bridge/GameStage', () => ({
  default: ({ task, onSubmit }: GameStageProps) => {
    const submit = (response: TaskResponse) => {
      eventSeq += 1;
      onSubmit?.({ taskId: task.id, clientEventId: `e${eventSeq}`, response });
    };
    return (
      <div data-testid="game-stage" data-task={task.id}>
        <button onClick={() => submit(RIGHT[task.type])}>stub-right</button>
        <button onClick={() => submit(WRONG[task.type])}>stub-wrong</button>
      </div>
    );
  },
}));

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const RESULT: CompleteSessionResponse = {
  firstCompletion: true,
  starsAwarded: 10,
  totalStars: 10,
  duplicate: false,
};

function session(
  progress: CreateSessionResponse['progress'] = { solvedTaskIds: [], hintsUsed: {} },
) {
  return {
    sessionId: SESSION_ID,
    versionId: '22222222-2222-4222-8222-222222222222',
    version: 1,
    level: DEMO_LEVEL,
    resumed: progress.solvedTaskIds.length > 0,
    progress,
  } satisfies CreateSessionResponse;
}

/** Server stand-in: grades with the RIGHT table, like the real rules for the demo level. */
function fakeApi() {
  return {
    submitAttempt: vi.fn((_id: string, body: { taskId: string; response: TaskResponse }) => {
      const task = DEMO_LEVEL.tasks.find((t) => t.id === body.taskId);
      const correct = !!task && JSON.stringify(RIGHT[task.type]) === JSON.stringify(body.response);
      return Promise.resolve({
        attemptId: crypto.randomUUID(),
        correct,
        feedbackCode: correct ? ('correct' as const) : ('relation' as const),
        duplicate: false,
      });
    }),
    requestHint: vi.fn<PlayLevelProps['api']['requestHint']>(() =>
      Promise.resolve({ hint: 'h', index: 0, remaining: 1, duplicate: false }),
    ),
    complete: vi.fn(() => Promise.resolve(RESULT)),
  };
}

function renderLevel(overrides: Partial<PlayLevelProps> = {}) {
  const api = fakeApi();
  const props = {
    session: session(),
    api,
    onCompleted: vi.fn(),
    onExpired: vi.fn(),
    onExit: vi.fn(),
    ...overrides,
  };
  render(<PlayLevel {...props} />);
  return { ...props, api: props.api as ReturnType<typeof fakeApi> };
}

async function solveCurrent(user: ReturnType<typeof userEvent.setup>, last = false) {
  await user.click(await screen.findByRole('button', { name: 'stub-right' }));
  await user.click(await screen.findByRole('button', { name: last ? '看看成果' : '下一題' }));
}

describe('PlayLevel (server graded)', () => {
  it('records answers and hints on the server and completes once', async () => {
    const user = userEvent.setup();
    const { api, onCompleted } = renderLevel();
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('第 1 / 3 題');

    await user.click(await screen.findByRole('button', { name: 'stub-wrong' }));
    expect(await screen.findByTestId('feedback')).toHaveTextContent('↻');
    // The hint button sits in the top row and opens a dialog (ADR-033).
    await user.click(screen.getByRole('button', { name: '提示' }));
    expect(screen.getByRole('dialog', { name: '提示' })).toBeInTheDocument();
    expect(await screen.findByTestId('hints')).toBeInTheDocument();
    expect(api.requestHint).toHaveBeenCalledWith(SESSION_ID, {
      taskId: DEMO_LEVEL.tasks[0]?.id,
      clientEventId: expect.any(String) as string,
    });
    await user.click(screen.getByRole('button', { name: '再一個提示' }));
    await vi.waitFor(() => expect(screen.getByTestId('hints').children).toHaveLength(2));
    expect(api.requestHint).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: '知道了' }));
    expect(screen.queryByRole('dialog', { name: '提示' })).not.toBeInTheDocument();
    // Reopening only shows the hints again: no new request to the server.
    await user.click(screen.getByRole('button', { name: '看提示' }));
    expect(screen.getByTestId('hints').children).toHaveLength(2);
    expect(api.requestHint).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: '知道了' }));

    await solveCurrent(user);
    await solveCurrent(user);
    await solveCurrent(user, true);

    await vi.waitFor(() => expect(onCompleted).toHaveBeenCalledWith(RESULT));
    expect(api.complete).toHaveBeenCalledTimes(1);
    expect(api.submitAttempt).toHaveBeenCalledTimes(4);
  });

  it('a network failure keeps the answer and resends the same clientEventId', async () => {
    const user = userEvent.setup();
    const props = renderLevel();
    props.api.submitAttempt.mockRejectedValueOnce(new ApiFailure('network', 0));
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    await user.click(await screen.findByRole('button', { name: 'stub-right' }));

    expect(await screen.findByTestId('play-error')).toHaveTextContent('還沒送出');
    await user.click(screen.getByRole('button', { name: '再試一次' }));
    expect(await screen.findByTestId('next-task')).toBeInTheDocument();

    const [first, second] = props.api.submitAttempt.mock.calls;
    expect(second?.[1]).toEqual(first?.[1]);
  });

  it('a hint that fails to load can be retried inside the dialog with the same event id', async () => {
    const user = userEvent.setup();
    const props = renderLevel();
    props.api.requestHint.mockRejectedValueOnce(new ApiFailure('network', 0));
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    await user.click(await screen.findByRole('button', { name: '提示' }));
    const dialog = screen.getByRole('dialog', { name: '提示' });
    expect(await within(dialog).findByTestId('hint-error')).toHaveTextContent('提示還沒拿到');
    await user.click(within(dialog).getByRole('button', { name: '再試一次' }));
    expect(await within(dialog).findByTestId('hints')).toBeInTheDocument();
    const [first, second] = props.api.requestHint.mock.calls;
    expect(second?.[1]).toEqual(first?.[1]);
  });

  it('resumes at the first unsolved task with its hints shown', async () => {
    const user = userEvent.setup();
    const [t1, t2] = DEMO_LEVEL.tasks;
    renderLevel({
      session: session({ solvedTaskIds: [t1?.id ?? ''], hintsUsed: { [t2?.id ?? '']: 1 } }),
    });
    expect(screen.getByRole('heading', { name: '歡迎回來！' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '繼續冒險' }));
    expect(await screen.findByTestId('play-progress')).toHaveTextContent('第 2 / 3 題');
    await user.click(screen.getByRole('button', { name: '看提示' }));
    expect(screen.getByTestId('hints').children).toHaveLength(1);
  });

  it('every task already solved: completes right away', async () => {
    const { api, onCompleted } = renderLevel({
      session: session({ solvedTaskIds: DEMO_LEVEL.tasks.map((t) => t.id), hintsUsed: {} }),
    });
    await vi.waitFor(() => expect(onCompleted).toHaveBeenCalledWith(RESULT));
    expect(api.complete).toHaveBeenCalledTimes(1);
  });

  it('completion can be retried after a network error', async () => {
    const api = fakeApi();
    api.complete.mockRejectedValueOnce(new ApiFailure('network', 0));
    const user = userEvent.setup();
    const { onCompleted } = renderLevel({
      api,
      session: session({ solvedTaskIds: DEMO_LEVEL.tasks.map((t) => t.id), hintsUsed: {} }),
    });
    await user.click(await screen.findByRole('button', { name: '再試一次' }));
    await vi.waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(api.complete).toHaveBeenCalledTimes(2);
  });

  it('an expired child token leaves child mode', async () => {
    const user = userEvent.setup();
    const props = renderLevel();
    props.api.submitAttempt.mockRejectedValueOnce(new ApiFailure('unauthenticated', 401));
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    await user.click(await screen.findByRole('button', { name: 'stub-right' }));
    await vi.waitFor(() => expect(props.onExpired).toHaveBeenCalled());
  });

  it('a non-retryable error only offers the way back to the map', async () => {
    const user = userEvent.setup();
    const props = renderLevel();
    props.api.submitAttempt.mockRejectedValueOnce(new ApiFailure('session_closed', 409));
    await user.click(screen.getByRole('button', { name: '開始冒險' }));
    await user.click(await screen.findByRole('button', { name: 'stub-right' }));
    expect(await screen.findByTestId('play-error')).toHaveTextContent('請回地圖再試一次');
    expect(screen.queryByRole('button', { name: '再試一次' })).not.toBeInTheDocument();
  });
});
