import type { FeedbackCode, LevelTask, SceneToHostEvents } from '@learnquest/contracts';
import { createLevelFlow, reduceLevelFlow } from '@learnquest/game-core';
import { Button } from '@learnquest/ui';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { VillageAudio } from '../demo/village-audio';
import { gradeDemo } from '../demo/demo-grader';
import { DEMO_ANSWER_KEY, DEMO_LEVEL } from '../demo/demo-level';
import { feedbackMessage } from '../feedback-messages';

// Phaser is large: load it only once the child starts playing.
// V01 art loads in dev, E2E and the Access-protected staging build only (ADR-020, ADR-029).
const preview =
  import.meta.env.DEV || import.meta.env.MODE === 'e2e' || import.meta.env.MODE === 'staging';
const GameStage = preview
  ? lazy(() => import('./MarketStage'))
  : lazy(() => import('@/game/bridge/GameStage'));

const Village = preview ? lazy(() => import('./Village')) : null;
const milestones = {
  compare: { place: '森林市集', skill: '比較多少', thanks: '謝謝你！你找到了蘋果比較多的那一籃。' },
  distribute: { place: '松鼠果園', skill: '平均分配', thanks: '分好了！每個籃子的蘋果都一樣多。' },
  order: { place: '貓頭鷹倉庫', skill: '由少到多', thanks: '排好了！從左到右，蘋果越來越多。' },
};
const TASK_IDS = DEMO_LEVEL.tasks.map((t) => t.id);

/**
 * The market demo draws baskets, so it says 籃 where shared feedback says 組
 * (official compare templates show groups and keep the shared wording).
 */
function marketFeedback(task: LevelTask, code: FeedbackCode): string {
  if (task.type === 'compare' && code === 'relation') {
    return task.pick === 'more' ? '再比一比，哪一籃比較多？' : '再比一比，哪一籃比較少？';
  }
  return feedbackMessage(task, code);
}

/**
 * Guest demo (F01, T05): play one public level without logging in.
 * Nothing is stored (no localStorage/sessionStorage/cookies) and no rewards are granted.
 */
export interface GuestDemoProps {
  /** The parent-area entry: in the village toolbar, or under the intro without the village. */
  introFooter?: ReactNode;
}

export function GuestDemo({ introFooter }: GuestDemoProps = {}) {
  const [audio] = useState(() => (preview ? new VillageAudio() : null));
  const [sound, setSound] = useState<'off' | 'on' | 'unavailable'>('off');
  const [volume, setVolume] = useState(0.35);
  useEffect(() => {
    if (!audio) return;
    const silence = () => {
      audio.close();
      setSound('off');
    };
    const visibility = () => {
      if (document.hidden) silence();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', silence);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', silence);
      audio.close();
    };
  }, [audio]);
  const toggle =
    preview &&
    audio &&
    (sound === 'unavailable' ? (
      <span role="status">音效無法使用</span>
    ) : (
      <Button
        variant="secondary"
        aria-pressed={sound === 'on'}
        onClick={() => {
          if (sound === 'on') {
            audio.close();
            setSound('off');
          } else
            void audio
              .enable(volume)
              .then((ok) => setSound(ok ? 'on' : document.hidden ? 'off' : 'unavailable'));
        }}
      >
        {sound === 'on' ? '關閉音效' : '開啟音效'}
      </Button>
    ));
  const settings = preview && audio && (
    <div className="mb-4 flex flex-col items-center gap-2">
      {toggle}
      <label className="flex flex-col text-child">
        音效音量
        <input
          className="min-h-touch accent-brand"
          type="range"
          min="0"
          max="100"
          value={Math.round(volume * 100)}
          onChange={(event) => {
            const value = event.currentTarget.valueAsNumber / 100;
            setVolume(value);
            audio.volume(value);
          }}
        />
      </label>
    </div>
  );
  // Cosmetic preview for this mounted demo only. No account or reward ledger.
  const [companion, setCompanion] = useState(false);
  const [visiting, setVisiting] = useState(false);
  const [exploring, setExploring] = useState(false);
  const pause = useRef<HTMLDialogElement>(null);
  const [flow, dispatch] = useReducer(reduceLevelFlow, TASK_IDS, createLevelFlow);
  const task = DEMO_LEVEL.tasks[flow.taskIndex];
  const market = preview && !visiting && flow.phase !== 'complete';
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const response = useRef<HTMLDivElement>(null);
  const hintDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (preview && flow.phase === 'complete') resultTitle.current?.focus();
    if (market && flow.feedback) {
      response.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  }, [market, flow.phase, flow.feedback]);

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

  useEffect(() => {
    if (flow.feedback) audio?.play(flow.feedback.correct ? 'correct' : 'retry');
  }, [audio, flow.feedback]);

  // Before the first task only: never while a child plays or walks back between tasks.
  const showIntroFooter = flow.phase === 'intro' && !visiting;
  if (flow.phase === 'intro' || visiting || !task) {
    return (
      <section
        className="forest-panel my-auto flex w-full max-w-5xl flex-col items-center gap-4"
        aria-labelledby="demo-title"
      >
        {!Village && (
          <h1 id="demo-title" className="text-3xl font-bold text-brand">
            LearnQuest 數學冒險
          </h1>
        )}
        {Village && (
          <Suspense fallback={<div className="aspect-video w-full" />}>
            <Village
              companion={companion}
              effectsToggle={toggle}
              hudExtra={showIntroFooter ? introFooter : undefined}
              audio={audio}
              settings={settings}
              taskIndex={flow.taskIndex}
              accept={() => {
                setExploring(true);
                setVisiting(false);
                dispatch({ type: 'start' });
              }}
            />
          </Suspense>
        )}
        {!Village && (
          <p className="text-child">兔子村需要你的幫忙！一起完成 {TASK_IDS.length} 個小任務吧。</p>
        )}
        <Button
          data-testid="primary-button"
          onClick={() => {
            setExploring(false);
            setVisiting(false);
            dispatch({ type: 'start' });
          }}
        >
          {visiting ? '直接開始下一題' : '開始冒險'}
        </Button>
        <p className="text-parent">試玩不需要登入，也不會保存任何紀錄。</p>
        {!Village && showIntroFooter && introFooter}
      </section>
    );
  }

  const completed = flow.phase === 'complete';
  function restart() {
    if (preview && completed) setCompanion(true);
    setExploring(false);
    audio?.stop();
    dispatch({ type: 'restart' });
  }
  const hints = task.hints.slice(0, flow.hintsShown);
  const canHint = flow.phase === 'interact' && flow.hintsShown < task.hints.length;
  const isLast = flow.taskIndex === TASK_IDS.length - 1;
  const feedback = flow.feedback?.taskId === task.id ? flow.feedback : null;

  const hintLabel = flow.hintsShown === 0 ? '提示' : '再一個提示';
  const showHint = () => {
    audio?.play('hint');
    dispatch({ type: 'hint' });
  };
  // Market tasks fill one screen, so hints open in a dialog instead of below the board,
  // where they were easy to miss. The HUD button can reopen it to read the hints again.
  const marketHintButton = (
    <Button
      variant="secondary"
      aria-label={flow.hintsShown === 0 ? '提示' : '看提示'}
      disabled={flow.phase !== 'interact' || task.hints.length === 0}
      onClick={() => {
        if (flow.hintsShown === 0) showHint();
        hintDialog.current?.showModal();
      }}
    >
      提示
    </Button>
  );
  const hintButton = (
    <Button variant="secondary" aria-label={hintLabel} disabled={!canHint} onClick={showHint}>
      {hintLabel}
    </Button>
  );

  return (
    <section
      className={
        market ? 'market' : 'forest-panel flex w-full max-w-4xl flex-col items-center gap-3'
      }
      data-village-finale={preview && completed ? true : undefined}
      data-task={task.type}
      data-solved={!!feedback?.correct}
      aria-label="試玩關卡"
    >
      <div
        className={
          market
            ? 'market-bar'
            : 'flex w-full max-w-5xl flex-wrap items-center justify-between gap-3'
        }
      >
        <Button aria-label="離開試玩" variant="secondary" onClick={restart}>
          {market ? '返回' : '離開試玩'}
        </Button>
        {market && <strong>{milestones[task.type].place}</strong>}
        <p className="text-child font-bold" data-testid="demo-progress">
          {completed ? '試玩完成' : `第 ${flow.taskIndex + 1} / ${TASK_IDS.length} 題`}
        </p>
        {market && (
          <ol className="market-trail" aria-label="任務進度">
            {DEMO_LEVEL.tasks.map((step, index) => {
              const done =
                index < flow.taskIndex || (index === flow.taskIndex && feedback?.correct === true);
              return (
                <li
                  key={step.id}
                  data-done={done}
                  aria-current={index === flow.taskIndex ? 'step' : undefined}
                >
                  <span aria-hidden="true">{done ? '✓' : index + 1}</span>
                  <span className="sr-only">
                    {milestones[step.type].place}
                    {done ? '已完成' : '尚未完成'}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        {market && marketHintButton}
        {!completed && (
          <Button
            variant="secondary"
            onClick={() => {
              audio?.pause(true);
              pause.current?.showModal();
            }}
          >
            暫停
          </Button>
        )}
        <dialog
          className="m-auto rounded-3xl bg-surface p-8 text-ink backdrop:bg-ink/60"
          aria-label="冒險暫停"
          ref={pause}
          onClose={() => audio?.pause(false)}
        >
          <h2 className="mb-6 text-2xl font-bold">休息一下</h2>
          {settings}
          <Button onClick={() => pause.current?.close()}>繼續冒險</Button>
        </dialog>
        {market && (
          <dialog
            className="m-auto w-[min(34rem,92vw)] rounded-3xl bg-surface p-6 text-ink backdrop:bg-ink/60"
            aria-labelledby="hint-title"
            ref={hintDialog}
          >
            <h2 id="hint-title" className="text-child mb-3 font-bold text-brand">
              村長的提示
            </h2>
            {hints.length > 0 && (
              <ol
                aria-label="提示"
                className="text-child list-decimal pl-6 text-left"
                data-testid="hints"
              >
                {hints.map((hint) => (
                  <li key={hint}>{hint}</li>
                ))}
              </ol>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {canHint && (
                <Button variant="secondary" onClick={showHint}>
                  再一個提示
                </Button>
              )}
              <Button onClick={() => hintDialog.current?.close()}>知道了</Button>
            </div>
          </dialog>
        )}
      </div>

      {!market && !completed && (
        <h1 className="text-child font-bold text-brand sm:hidden">{task.prompt}</h1>
      )}
      {!market && Village && (
        <Suspense fallback={null}>
          <Village backdrop />
        </Suspense>
      )}
      <div className={completed ? 'hidden' : market ? 'market-play' : 'flex w-full justify-center'}>
        <Suspense fallback={<p className="text-child">載入中…</p>}>
          <GameStage
            levelId={DEMO_LEVEL.levelId}
            task={task}
            feedback={flow.feedback}
            completed={completed}
            onSubmit={handleSubmit}
          />
        </Suspense>
      </div>

      {completed ? (
        <section
          aria-labelledby="demo-result"
          className="flex w-full max-w-5xl flex-col items-center gap-4 rounded-xl bg-white p-6"
        >
          <span className="village-stars text-5xl text-brand" aria-hidden="true">
            {preview ? (
              <>
                <span>✦</span>
                <span className="starling-reveal" data-hatch={!companion}>
                  <i className="starling-art" data-form="egg" />
                  <i className="starling-art" data-form="bird" />
                </span>
                <span>✦</span>
              </>
            ) : (
              '✦ ★ ✦'
            )}
          </span>
          <h2
            ref={resultTitle}
            tabIndex={-1}
            id="demo-result"
            className="text-2xl font-bold text-success"
          >
            你完成了 {TASK_IDS.length} 個任務！
          </h2>
          {Village && (
            <Suspense fallback={<div className="aspect-video w-full" />}>
              <Village />
            </Suspense>
          )}
          <p className="text-child">
            {preview ? (
              <>
                <strong className="block text-brand">
                  {companion ? '小星仔又陪你完成了冒險！' : '小星仔孵出來了！'}
                </strong>
                帶牠去小橋看蝴蝶吧！
              </>
            ) : (
              '兔子村的大家都很謝謝你。'
            )}
          </p>
          {preview && (
            <ul className="village-stamps" aria-label="完成的任務">
              {DEMO_LEVEL.tasks.map((step) => (
                <li key={step.id} data-skill={step.type}>
                  <span aria-hidden="true">✓</span>
                  <span className="sr-only">{milestones[step.type].place}</span>
                  {milestones[step.type].skill}
                </li>
              ))}
            </ul>
          )}
          <Button onClick={restart}>再玩一次</Button>
          <p className="text-parent">試玩不會保存紀錄。</p>
        </section>
      ) : (
        <div
          ref={response}
          className={market ? 'market-response' : 'flex w-full max-w-5xl flex-col gap-4 text-left'}
        >
          {market && feedback?.correct && !companion && (
            <div className="egg-progress" data-testid="egg-progress" aria-hidden="true">
              <span className="starling-art" data-form="egg" />
              <span>
                {'★'.repeat(flow.taskIndex + 1)}
                {'☆'.repeat(TASK_IDS.length - flow.taskIndex - 1)}
              </span>
            </div>
          )}
          <p
            role="status"
            data-testid="feedback"
            className={feedback?.correct ? 'text-child font-bold text-success' : 'text-child'}
          >
            {market && feedback?.correct ? (
              <>
                ✓ 答對了！{milestones[task.type].thanks}
                {!companion && (
                  <span className="block text-brand">
                    {isLast
                      ? '三顆星亮齊了！快看看誰要孵出來。'
                      : '星星蛋還差 ' + (TASK_IDS.length - flow.taskIndex - 1) + ' 顆星！'}
                  </span>
                )}
              </>
            ) : feedback ? (
              `${feedback.correct ? '✓ ' : '↻ '}${(market ? marketFeedback : feedbackMessage)(task, feedback.feedbackCode)}`
            ) : (
              ''
            )}
          </p>
          {(!market || flow.phase === 'feedback') && (
            <div className="flex flex-wrap gap-3">
              {flow.phase === 'feedback' ? (
                <>
                  <Button
                    data-testid="next-task"
                    onClick={() => {
                      setVisiting(exploring && !isLast);
                      audio?.stop();
                      dispatch({ type: 'next' });
                    }}
                  >
                    {isLast ? '看看成果' : exploring ? '回到村莊' : '下一題'}
                  </Button>
                  {preview && !isLast && !exploring && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setVisiting(true);
                        audio?.stop();
                        dispatch({ type: 'next' });
                      }}
                    >
                      回到村莊
                    </Button>
                  )}
                </>
              ) : (
                hintButton
              )}
            </div>
          )}
          {!market && hints.length > 0 && !feedback?.correct ? (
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
