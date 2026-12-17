import type {
  CompleteSessionResponse,
  CreateSessionResponse,
  SceneToHostEvents,
  TaskResponse,
} from '@learnopia/contracts';
import { reduceLevelFlow, resumeLevelFlow, type LevelFlowState } from '@learnopia/game-core';
import { Button } from '@learnopia/ui';
import { lazy, Suspense, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { PlayApi } from '@/features/adventure/api/play-api';
import { ApiFailure } from '@/services/api/client';
import { feedbackMessage } from '../feedback-messages';

// Phaser is large: load it only once the child starts playing.
const GameStage = lazy(() => import('@/game/bridge/GameStage'));

type Failure = 'attempt' | 'hint' | 'complete' | 'fatal';

export interface PlayLevelProps {
  session: CreateSessionResponse;
  api: Pick<PlayApi, 'submitAttempt' | 'requestHint' | 'complete'>;
  onCompleted: (result: CompleteSessionResponse) => void;
  /** Child token refused or expired. */
  onExpired: () => void;
  /** Back to the map (progress is already saved on the server). */
  onExit: () => void;
}

function initFlow(session: CreateSessionResponse): LevelFlowState {
  return resumeLevelFlow(
    session.level.tasks.map((t) => t.id),
    session.progress.solvedTaskIds,
    session.progress.hintsUsed,
  );
}

/**
 * A level played against the server (T08): every answer and hint is recorded by the Edge API,
 * which also decides correctness and the reward. Resends reuse the same clientEventId, so a retry
 * after a network error never counts twice.
 */
export function PlayLevel({ session, api, onCompleted, onExpired, onExit }: PlayLevelProps) {
  const { level, sessionId } = session;
  const [flow, dispatch] = useReducer(reduceLevelFlow, session, initFlow);
  const flowRef = useRef(flow);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busyHint, setBusyHint] = useState(false);
  const pendingAttempt = useRef<{ taskId: string; clientEventId: string; response: TaskResponse }>(
    null,
  );
  const pendingHint = useRef<{ taskId: string; clientEventId: string } | null>(null);
  const completing = useRef(false);
  const taskCount = level.tasks.length;
  const task = level.tasks[flow.taskIndex];

  useEffect(() => {
    flowRef.current = flow;
  }, [flow]);

  const fail = useCallback(
    (kind: Exclude<Failure, 'fatal'>, error: unknown) => {
      if (error instanceof ApiFailure && error.unauthenticated) {
        onExpired();
        return;
      }
      const retryable = error instanceof ApiFailure && ['network', 'internal'].includes(error.code);
      setFailure(retryable ? kind : 'fatal');
    },
    [onExpired],
  );

  const sendAttempt = useCallback(() => {
    const pending = pendingAttempt.current;
    if (!pending) return;
    setFailure(null);
    api.submitAttempt(sessionId, pending).then(
      (result) => {
        pendingAttempt.current = null;
        dispatch({
          type: 'result',
          feedback: {
            taskId: pending.taskId,
            clientEventId: pending.clientEventId,
            correct: result.correct,
            feedbackCode: result.feedbackCode,
          },
        });
      },
      (error: unknown) => fail('attempt', error),
    );
  }, [api, sessionId, fail]);

  const handleSubmit = useCallback(
    ({ taskId, clientEventId, response }: SceneToHostEvents['task:submit']) => {
      const current = flowRef.current;
      // Only the current task, and only while the child is answering (no stray submissions).
      if (current.phase !== 'interact' || level.tasks[current.taskIndex]?.id !== taskId) return;
      pendingAttempt.current = { taskId, clientEventId, response };
      dispatch({ type: 'submit', taskId, clientEventId });
      sendAttempt();
    },
    [level.tasks, sendAttempt],
  );

  const sendHint = useCallback(() => {
    const pending = pendingHint.current;
    if (!pending) return;
    setFailure(null);
    setBusyHint(true);
    api.requestHint(sessionId, pending).then(
      () => {
        pendingHint.current = null;
        setBusyHint(false);
        dispatch({ type: 'hint' });
      },
      (error: unknown) => {
        setBusyHint(false);
        // The server has no more hints: keep the button disabled, nothing else to show.
        if (error instanceof ApiFailure && error.code === 'no_more_hints') {
          pendingHint.current = null;
          return;
        }
        fail('hint', error);
      },
    );
  }, [api, sessionId, fail]);

  const sendComplete = useCallback(() => {
    setFailure(null);
    api.complete(sessionId).then(onCompleted, (error: unknown) => fail('complete', error));
  }, [api, sessionId, onCompleted, fail]);

  // Every task solved: the server completes the session and decides the reward (idempotent).
  useEffect(() => {
    if (flow.phase !== 'complete' || completing.current) return;
    completing.current = true;
    sendComplete();
  }, [flow.phase, sendComplete]);

  if (flow.phase === 'intro' && task) {
    const resumed = session.progress.solvedTaskIds.length > 0;
    return (
      <section className="flex flex-col items-center gap-6" aria-labelledby="level-title">
        <h1 id="level-title" className="text-3xl font-bold text-brand">
          {resumed ? '歡迎回來！' : '準備好了嗎？'}
        </h1>
        <p className="text-child">
          {resumed
            ? `從第 ${flow.taskIndex + 1} 題繼續，已完成的題目都保存好了。`
            : `一起完成 ${taskCount} 個小任務吧。`}
        </p>
        <Button data-testid="primary-button" onClick={() => dispatch({ type: 'start' })}>
          {resumed ? '繼續冒險' : '開始冒險'}
        </Button>
        <Button variant="secondary" size="parent" onClick={onExit}>
          回地圖
        </Button>
      </section>
    );
  }

  const completed = flow.phase === 'complete';
  if (!task) return null;
  const hints = task.hints.slice(0, flow.hintsShown);
  const canHint =
    flow.phase === 'interact' && flow.hintsShown < task.hints.length && !busyHint && !failure;
  const isLast = flow.taskIndex === taskCount - 1;
  const feedback = flow.feedback?.taskId === task.id ? flow.feedback : null;

  return (
    <section className="flex w-full flex-col items-center gap-4" aria-label="關卡">
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <p className="text-child font-bold" data-testid="play-progress">
          {completed ? '關卡完成' : `第 ${flow.taskIndex + 1} / ${taskCount} 題`}
        </p>
        <Button variant="secondary" size="parent" onClick={onExit}>
          回地圖
        </Button>
      </div>

      <Suspense fallback={<p className="text-child">載入中…</p>}>
        <GameStage
          levelId={level.levelId}
          task={task}
          feedback={flow.feedback}
          completed={completed}
          onSubmit={handleSubmit}
        />
      </Suspense>

      <div className="flex w-full max-w-5xl flex-col gap-4 text-left">
        {failure ? (
          <div className="flex flex-wrap items-center gap-3" role="alert" data-testid="play-error">
            <p className="text-child">
              {failure === 'fatal'
                ? '這一關暫時無法繼續，請回地圖再試一次。'
                : '連線不太穩定，剛剛的動作還沒送出。'}
            </p>
            {failure === 'fatal' ? (
              <Button size="parent" onClick={onExit}>
                回地圖
              </Button>
            ) : (
              <Button
                size="parent"
                onClick={() => {
                  if (failure === 'attempt') sendAttempt();
                  else if (failure === 'hint') sendHint();
                  else sendComplete();
                }}
              >
                再試一次
              </Button>
            )}
          </div>
        ) : null}
        {completed ? (
          <p role="status" className="text-child">
            正在保存成果…
          </p>
        ) : (
          <>
            <p
              role="status"
              data-testid="feedback"
              className={feedback?.correct ? 'text-child font-bold text-success' : 'text-child'}
            >
              {feedback
                ? `${feedback.correct ? '✓ ' : '↻ '}${feedbackMessage(task, feedback.feedbackCode)}`
                : flow.phase === 'check'
                  ? '檢查中…'
                  : ''}
            </p>
            <div className="flex flex-wrap gap-3">
              {flow.phase === 'feedback' ? (
                <Button data-testid="next-task" onClick={() => dispatch({ type: 'next' })}>
                  {isLast ? '看看成果' : '下一題'}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  size="parent"
                  disabled={!canHint}
                  onClick={() => {
                    pendingHint.current = { taskId: task.id, clientEventId: crypto.randomUUID() };
                    sendHint();
                  }}
                >
                  {flow.hintsShown === 0 ? '提示' : '再一個提示'}
                </Button>
              )}
            </div>
            {hints.length > 0 ? (
              <ol aria-label="提示" className="text-child list-decimal pl-6" data-testid="hints">
                {hints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ol>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
