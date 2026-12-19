import { Button } from '@learnquest/ui';
import { useEffect, useRef, useState } from 'react';
import { detectEffectsLevel } from '@/game/config/effects';
import { downloaded, formatBytes, FrameStats, type FrameSummary } from './frame-stats';

/**
 * On-device measure mode for V01 G4 (ADR-031): `/demo?measure=1` in dev, E2E and staging builds.
 * Everything stays on the device: nothing is sent, stored or logged.
 */
type Scene = 'village' | 'compare' | 'distribute' | 'order' | 'finale' | 'other';
const SCENES: readonly Scene[] = ['village', 'compare', 'distribute', 'order', 'finale', 'other'];
const SCENE_LABEL: Record<Scene, string> = {
  village: '村莊',
  compare: '比較',
  distribute: '分配',
  order: '排序',
  finale: '成果',
  other: '其他',
};

function currentScene(): Scene {
  if (document.querySelector('[data-testid="village-stage"]')) return 'village';
  const section = document.querySelector<HTMLElement>('section[data-task]');
  if (!section) return 'other';
  if (section.dataset.villageFinale === 'true') return 'finale';
  const task = section.dataset.task;
  return task === 'compare' || task === 'distribute' || task === 'order' ? task : 'other';
}

function loadBytes(): { bytes: number; estimated: boolean } {
  // Navigation timing extends resource timing, so the HTML document is included.
  const entries = performance
    .getEntries()
    .filter((e): e is PerformanceResourceTiming => e instanceof PerformanceResourceTiming);
  return downloaded(entries);
}

function device(): string {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const parts = [
    `${screen.width}×${screen.height} @${window.devicePixelRatio}x`,
    `CPU ${nav.hardwareConcurrency || '?'} 核`,
    nav.deviceMemory === undefined ? '記憶體 未提供' : `記憶體 ${nav.deviceMemory} GB`,
  ];
  return parts.join('，');
}

const fixed = (n: number) => (n === 0 ? '—' : n.toFixed(1));

function report(
  summaries: Record<Scene, FrameSummary>,
  load: { bytes: number; estimated: boolean },
  reduced: boolean,
  backgrounded: number,
): string {
  const lines = [
    `UA：${navigator.userAgent}`,
    `裝置：${device()}`,
    `載入量：${formatBytes(load.bytes)}${load.estimated ? '（部分為估算）' : ''}`,
    `reduced motion：${reduced ? '開' : '關'}，特效：${detectEffectsLevel()}，切到背景 ${backgrounded} 次`,
    '場景｜幀數｜平均 ms｜p95 ms｜最差 ms｜長幀（>50 ms）｜FPS',
  ];
  for (const scene of SCENES) {
    const s = summaries[scene];
    if (s.frames === 0) continue;
    lines.push(
      `${SCENE_LABEL[scene]}｜${s.frames}｜${fixed(s.meanMs)}｜${s.p95Ms}｜${fixed(s.worstMs)}｜${s.longFrames}｜${fixed(s.fps)}`,
    );
  }
  return lines.join('\n');
}

function freshStats(): Record<Scene, FrameStats> {
  return {
    village: new FrameStats(),
    compare: new FrameStats(),
    distribute: new FrameStats(),
    order: new FrameStats(),
    finale: new FrameStats(),
    other: new FrameStats(),
  };
}

interface Session {
  stats: Record<Scene, FrameStats>;
  backgrounded: number;
}

interface Snapshot {
  summaries: Record<Scene, FrameSummary>;
  backgrounded: number;
  load: { bytes: number; estimated: boolean };
}

function snapshot(session: Session): Snapshot {
  return {
    summaries: Object.fromEntries(
      SCENES.map((scene) => [scene, session.stats[scene].summary()]),
    ) as Record<Scene, FrameSummary>,
    backgrounded: session.backgrounded,
    load: loadBytes(),
  };
}

const newSession = (): Session => ({ stats: freshStats(), backgrounded: 0 });

export function MeasurePanel() {
  // Mutated per frame, read only from effects and handlers; the UI renders snapshots.
  const session = useRef<Session>(newSession());
  const [view, setView] = useState<Snapshot>(() => snapshot(newSession()));
  const [open, setOpen] = useState(true);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    let scene = currentScene();
    let last: number | null = null;
    let frame = 0;
    const loop = (now: number) => {
      if (last !== null) session.current.stats[scene].add(now - last);
      last = now;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    // Scene changes are rare; a 500 ms check keeps per-frame work to one subtraction.
    const timer = window.setInterval(() => {
      scene = currentScene();
      setView(snapshot(session.current));
    }, 500);
    const visibility = () => {
      // An interval spanning the background would read as one huge frame: drop it.
      last = null;
      if (document.hidden) session.current.backgrounded += 1;
    };
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => setReduced(motion.matches);
    document.addEventListener('visibilitychange', visibility);
    motion.addEventListener('change', onMotion);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      motion.removeEventListener('change', onMotion);
    };
  }, []);

  const { summaries, load, backgrounded } = view;
  const text = report(summaries, load, reduced, backgrounded);

  if (!open)
    return (
      <div className="fixed bottom-2 left-2 z-50">
        <Button variant="secondary" size="parent" onClick={() => setOpen(true)}>
          量測
        </Button>
      </div>
    );

  return (
    <aside
      aria-label="量測模式"
      className="fixed bottom-2 left-2 z-50 max-h-[60dvh] w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border-2 border-brand bg-surface p-3 text-left text-sm text-ink shadow-lg"
      data-testid="measure-panel"
    >
      <h2 className="text-parent font-bold">量測模式</h2>
      <p className="mt-1">只在本機計算，不會傳送或儲存。</p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2">
        <dt>載入量</dt>
        <dd data-testid="measure-load">
          {formatBytes(load.bytes)}
          {load.estimated ? '（部分為估算）' : ''}
        </dd>
        <dt>reduced motion</dt>
        <dd data-testid="measure-reduced">{reduced ? '開' : '關'}</dd>
        <dt>特效</dt>
        <dd>{detectEffectsLevel() === 'low' ? '低效能' : '完整'}</dd>
        <dt>切到背景</dt>
        <dd>{backgrounded} 次</dd>
        <dt>裝置</dt>
        <dd>{device()}</dd>
      </dl>
      <table className="mt-2 w-full tabular-nums">
        <caption className="text-left font-bold">幀時間（ms）</caption>
        <thead>
          <tr>
            <th scope="col">場景</th>
            <th scope="col">平均</th>
            <th scope="col">p95</th>
            <th scope="col">最差</th>
            <th scope="col">長幀</th>
          </tr>
        </thead>
        <tbody>
          {SCENES.filter((scene) => summaries[scene].frames > 0).map((scene) => (
            <tr key={scene} data-testid={`measure-scene-${scene}`}>
              <th scope="row">{SCENE_LABEL[scene]}</th>
              <td>{fixed(summaries[scene].meanMs)}</td>
              <td>{summaries[scene].p95Ms}</td>
              <td>{fixed(summaries[scene].worstMs)}</td>
              <td>{summaries[scene].longFrames}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="parent"
          onClick={() => {
            navigator.clipboard.writeText(text).then(
              () => setCopy('copied'),
              () => setCopy('manual'),
            );
          }}
        >
          複製結果
        </Button>
        <Button
          variant="secondary"
          size="parent"
          onClick={() => {
            session.current = newSession();
            setView(snapshot(session.current));
            setCopy('idle');
          }}
        >
          重設
        </Button>
        <Button variant="secondary" size="parent" onClick={() => setOpen(false)}>
          收合
        </Button>
      </div>
      {copy === 'copied' && <p role="status">已複製，可貼到驗收清單或訊息中。</p>}
      {copy === 'manual' && (
        <label className="mt-2 block">
          無法自動複製，請長按選取：
          <textarea
            readOnly
            value={text}
            className="mt-1 h-32 w-full rounded border border-brand bg-white p-1 text-xs"
          />
        </label>
      )}
    </aside>
  );
}
