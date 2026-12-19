import type { SceneToHostEvents } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { lazy, Suspense, useState } from 'react';
import { DEMO_LEVEL } from '@/features/learning/demo/demo-level';

// Developer-only playground for the T03 interaction templates (dev server and E2E build).
const GameStage = lazy(() => import('@/game/bridge/GameStage'));

const PLAYGROUND_LEVEL_ID = 'template-demo';
const TEMPLATE_LABELS = { distribute: '分配', compare: '比較', order: '排序' } as const;

function describeSubmit({ response }: SceneToHostEvents['task:submit']): string {
  switch (response.kind) {
    case 'distribute':
      return `每籃 ${response.counts.join('、')} 個`;
    case 'compare':
      return `選了第 ${response.selectedIndex + 1} 組`;
    case 'order':
      return `順序 ${response.sequence.map((g) => g + 1).join(' → ')}`;
  }
}

export function TemplatePlayground() {
  const tasks = DEMO_LEVEL.tasks;
  const [playing, setPlaying] = useState(false);
  const [taskId, setTaskId] = useState(tasks.find((t) => t.type === 'distribute')?.id);
  const [status, setStatus] = useState('尚未進入關卡');
  const task = tasks.find((t) => t.id === taskId) ?? tasks[0];
  if (!task) return null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-6 px-4 py-8 text-center">
      <h1 className="text-3xl font-bold text-brand">互動模板（開發用）</h1>
      <p className="text-child" role="status" data-testid="level-status">
        {status}
      </p>
      {playing ? (
        <Button
          data-testid="primary-button"
          onClick={() => {
            setPlaying(false);
            setStatus('已離開關卡');
          }}
        >
          離開關卡
        </Button>
      ) : (
        <Button
          data-testid="primary-button"
          onClick={() => {
            setStatus('關卡載入中…');
            setPlaying(true);
          }}
        >
          進入關卡
        </Button>
      )}
      {playing ? (
        <>
          <div role="group" aria-label="互動模板" className="flex flex-wrap justify-center gap-3">
            {tasks.map((t) => (
              <Button
                key={t.id}
                size="parent"
                variant={t.id === task.id ? 'primary' : 'secondary'}
                aria-pressed={t.id === task.id}
                onClick={() => setTaskId(t.id)}
              >
                {TEMPLATE_LABELS[t.type]}
              </Button>
            ))}
          </div>
          <Suspense fallback={<p className="text-child">載入中…</p>}>
            <GameStage
              levelId={PLAYGROUND_LEVEL_ID}
              task={task}
              onLevelReady={({ levelId }) => setStatus(`關卡 ${levelId} 已就緒`)}
              onSubmit={(event) => setStatus(`已送出：${describeSubmit(event)}`)}
            />
          </Suspense>
        </>
      ) : null}
    </main>
  );
}

export default TemplatePlayground;
