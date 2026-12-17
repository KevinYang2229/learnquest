import type { SceneToHostEvents } from '@learnopia/contracts';
import { createLevelFlow, reduceLevelFlow } from '@learnopia/game-core';
import { Button } from '@learnopia/ui';
import { lazy, Suspense, useCallback, useReducer } from 'react';
import { gradeDemo } from '../demo/demo-grader';
import { DEMO_ANSWER_KEY, DEMO_LEVEL } from '../demo/demo-level';
import { feedbackMessage } from '../feedback-messages';

// Phaser is large: load it only once the child starts playing.
const GameStage = lazy(() => import('@/game/bridge/GameStage'));

const TASK_IDS = DEMO_LEVEL.tasks.map((t) => t.id);

/**
 * Guest demo (F01, T05): play one public level without logging in.
 * Nothing is stored (no localStorage/sessionStorage/cookies) and no rewards are granted.
 */
export function GuestDemo() {
  const [flow, dispatch] = useReducer(reduceLevelFlow, TASK_IDS, createLevelFlow);
  const task = DEMO_LEVEL.tasks[flow.taskIndex];

  const handleSubmit = useCallback(
    ({ taskId, clientEventId, response }: SceneToHostEvents['task:submit']) => {
      dispatch({ type: 'submit', taskId, clientEventId });
      const submitted = DEMO_LEVEL.tasks.find((t) => t.id === taskId);
      const rule = DEMO_ANSWER_KEY.rules[taskId];
      if (!submitted || !rule) return;
      const grade = gradeDemo(submitted, response, rule);
      dispatch({ type: 'result', feedback: { taskId, clientEventId, ...grade } });
    },
    [],
  );

  if (flow.phase === 'intro' || !task) {
    return (
      <section className="flex flex-col items-center gap-6" aria-labelledby="demo-title">
        <h1 id="demo-title" className="text-3xl font-bold text-brand">
          Learnopia 數學冒險
        </h1>
        <p className="text-child">兔子村需要你的幫忙！一起完成 {TASK_IDS.length} 個小任務吧。</p>
        <Button data-testid="primary-button" onClick={() => dispatch({ type: 'start' })}>
          開始冒險
        </Button>
        <p className="text-parent">試玩不需要登入，也不會保存任何紀錄。</p>
      </section>
    );
  }

  const completed = flow.phase === 'complete';
  const hints = task.hints.slice(0, flow.hintsShown);
  const canHint = flow.phase === 'interact' && flow.hintsShown < task.hints.length;
  const isLast = flow.taskIndex === TASK_IDS.length - 1;
  const feedback = flow.feedback?.taskId === task.id ? flow.feedback : null;

  return (
    <section className="flex w-full flex-col items-center gap-4" aria-label="試玩關卡">
      <div className="flex w-full max-w-5xl flex-wrap items-center justify-between gap-3">
        <p className="text-child font-bold" data-testid="demo-progress">
          {completed ? '試玩完成' : `第 ${flow.taskIndex + 1} / ${TASK_IDS.length} 題`}
        </p>
        <Button variant="secondary" size="parent" onClick={() => dispatch({ type: 'restart' })}>
          離開試玩
        </Button>
      </div>

      <Suspense fallback={<p className="text-child">載入中…</p>}>
        <GameStage
          levelId={DEMO_LEVEL.levelId}
          task={task}
          feedback={flow.feedback}
          completed={completed}
          onSubmit={handleSubmit}
        />
      </Suspense>

      {completed ? (
        <section
          aria-labelledby="demo-result"
          className="flex w-full max-w-5xl flex-col items-center gap-4 rounded-xl bg-white p-6"
        >
          <h2 id="demo-result" className="text-2xl font-bold text-success">
            你完成了 {TASK_IDS.length} 個任務！
          </h2>
          <p className="text-child">兔子村的大家都很謝謝你。</p>
          <Button onClick={() => dispatch({ type: 'restart' })}>再玩一次</Button>
          <p className="text-parent">試玩不會保存紀錄。家長帳號與進度保存即將開放。</p>
        </section>
      ) : (
        <div className="flex w-full max-w-5xl flex-col gap-4 text-left">
          <p
            role="status"
            data-testid="feedback"
            className={feedback?.correct ? 'text-child font-bold text-success' : 'text-child'}
          >
            {feedback
              ? `${feedback.correct ? '✓ ' : '↻ '}${feedbackMessage(task, feedback.feedbackCode)}`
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
                onClick={() => dispatch({ type: 'hint' })}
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
        </div>
      )}
    </section>
  );
}
