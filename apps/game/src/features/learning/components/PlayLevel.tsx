import type {
  AttemptRequest,
  HintRequest,
  ReviewResult,
  CompleteSessionResponse,
  CreateSessionResponse,
  SceneToHostEvents,
  TaskResponse,
} from '@learnquest/contracts';
import { reduceLevelFlow, resumeLevelFlow, type LevelFlowState } from '@learnquest/game-core';
import { Button } from '@learnquest/ui';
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

function initFlow(session: Pick<CreateSessionResponse, 'level' | 'progress'>): LevelFlowState {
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
  return (
    <LevelPlayer
      session={session}
      onExit={onExit}
      onExpired={onExpired}
      submitAttempt={(input) => api.submitAttempt(session.sessionId, input)}
      requestHint={(input) => api.requestHint(session.sessionId, input)}
      complete={() => api.complete(session.sessionId).then(onCompleted)}
    />
  );
}

interface PlayerProps {
  session: Pick<CreateSessionResponse, 'level' | 'progress'>;
  onExit: () => void;
  onExpired: () => void;
  submitAttempt: (attempt: AttemptRequest) => Promise<ReviewResult>;
  requestHint: (hint: HintRequest) => Promise<unknown>;
  complete: () => Promise<void>;
  preview?: boolean;
}

export function LevelPlayer({
  session,
  onExit,
  onExpired,
  submitAttempt,
  requestHint: recordHint,
  complete,
  preview = false,
}: PlayerProps) {
  const { level } = session;
  const exitText = preview ? '返回審核' : '回地圖';
  const [flow, dispatch] = useReducer(reduceLevelFlow, session, initFlow);
  const flowRef = useRef(flow);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busyHint, setBusyHint] = useState(false);
  const pendingAttempt = useRef<{ taskId: string; clientEventId: string; response: TaskResponse }>(
    null,
  );
  const pendingHint = useRef<{ taskId: string; clientEventId: string } | null>(null);
  const completing = useRef(false);
  const hintDialog = useRef<HTMLDialogElement>(null);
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
    submitAttempt(pending).then(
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
  }, [submitAttempt, fail]);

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
    recordHint(pending).then(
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
  }, [recordHint, fail]);

  const sendComplete = useCallback(() => {
    setFailure(null);
    complete().catch((error: unknown) => fail('complete', error));
  }, [complete, fail]);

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
          {exitText}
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
  const requestHint = () => {
    pendingHint.current = { taskId: task.id, clientEventId: crypto.randomUUID() };
    sendHint();
  };

  return (
    <section className="flex w-full flex-col items-center gap-4" aria-label="關卡">
      {/* Sticky: the child scrolls down to the answer buttons, the hint stays reachable. */}
      <div className="sticky top-0 z-10 flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 bg-surface py-2">
        <p className="text-child font-bold" data-testid="play-progress">
          {completed ? '關卡完成' : `第 ${flow.taskIndex + 1} / ${taskCount} 題`}
        </p>
        <div className="flex flex-wrap gap-3">
          {/* Top row so it is visible without scrolling (ADR-033); later presses only reopen. */}
          <Button
            variant="secondary"
            size="parent"
            aria-label={hints.length === 0 ? '提示' : '看提示'}
            disabled={
              flow.phase !== 'interact' ||
              task.hints.length === 0 ||
              (hints.length === 0 && !canHint)
            }
            onClick={() => {
              if (hints.length === 0) requestHint();
              hintDialog.current?.showModal();
            }}
          >
            提示
          </Button>
          <Button variant="secondary" size="parent" onClick={onExit}>
            {exitText}
          </Button>
        </div>
      </div>
      <dialog
        className="m-auto w-[min(34rem,92vw)] rounded-3xl bg-surface p-6 text-left text-ink backdrop:bg-ink/60"
        aria-labelledby="hint-title"
        ref={hintDialog}
      >
        <h2 id="hint-title" className="text-child mb-3 font-bold text-brand">
          提示
        </h2>
        {hints.length > 0 ? (
          <ol aria-label="提示內容" className="text-child list-decimal pl-6" data-testid="hints">
            {hints.map((hint) => (
              <li key={hint}>{hint}</li>
            ))}
          </ol>
        ) : null}
        {busyHint ? (
          <p role="status" className="text-child">
            正在拿提示…
          </p>
        ) : null}
        {failure === 'hint' ? (
          <div className="flex flex-wrap items-center gap-3" role="alert" data-testid="hint-error">
            <p className="text-child">連線不太穩定，提示還沒拿到。</p>
            <Button size="parent" onClick={sendHint}>
              再試一次
            </Button>
          </div>
        ) : null}
        {failure === 'fatal' ? (
          <p role="alert" className="text-child">
            這一關暫時無法繼續，請關閉後回地圖再試一次。
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          {canHint && hints.length > 0 ? (
            <Button variant="secondary" size="parent" onClick={requestHint}>
              再一個提示
            </Button>
          ) : null}
          <Button onClick={() => hintDialog.current?.close()}>知道了</Button>
        </div>
      </dialog>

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
                ? preview
                  ? '試玩中斷，請返回審核並重新整理版本。'
                  : '這一關暫時無法繼續，請回地圖再試一次。'
                : '連線不太穩定，剛剛的動作還沒送出。'}
            </p>
            {failure === 'fatal' ? (
              <Button size="parent" onClick={onExit}>
                {exitText}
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
            {preview ? '試玩完成' : '正在保存成果…'}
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
            {flow.phase === 'feedback' ? (
              <div className="flex flex-wrap gap-3">
                <Button data-testid="next-task" onClick={() => dispatch({ type: 'next' })}>
                  {isLast ? '看看成果' : '下一題'}
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
