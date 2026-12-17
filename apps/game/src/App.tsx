import type { SceneToHostEvents } from '@learnopia/contracts';
import { Button } from '@learnopia/ui';
import { lazy, Suspense, useState } from 'react';
import { DEMO_LEVEL_ID, DEMO_TASKS, type DemoTaskId } from '@/features/learning/demo-tasks';

// Phaser is large: load it only when a level is opened.
const GameStage = lazy(() => import('@/game/bridge/GameStage'));

const TEMPLATE_LABELS: Record<DemoTaskId, string> = {
  'demo-distribute': '分配',
  'demo-compare': '比較',
  'demo-order': '排序',
};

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

export function App() {
  const [playing, setPlaying] = useState(false);
  const [taskId, setTaskId] = useState<DemoTaskId>('demo-distribute');
  const [status, setStatus] = useState('尚未進入關卡');
  const task = DEMO_TASKS.find((t) => t.id === taskId) ?? DEMO_TASKS[0];

  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-6 px-4 py-8 text-center">
      <h1 className="text-3xl font-bold text-brand">Learnopia 數學冒險</h1>
      <p className="text-child" role="status" data-testid="level-status">
        {status}
      </p>
      <div className="flex flex-wrap justify-center gap-4">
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
        <Button variant="secondary" size="parent">
          家長登入
        </Button>
      </div>
      {playing ? (
        <>
          <div role="group" aria-label="互動模板" className="flex flex-wrap justify-center gap-3">
            {DEMO_TASKS.map((t) => (
              <Button
                key={t.id}
                size="parent"
                variant={t.id === taskId ? 'primary' : 'secondary'}
                aria-pressed={t.id === taskId}
                onClick={() => setTaskId(t.id)}
              >
                {TEMPLATE_LABELS[t.id]}
              </Button>
            ))}
          </div>
          <Suspense fallback={<p className="text-child">載入中…</p>}>
            <GameStage
              levelId={DEMO_LEVEL_ID}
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
