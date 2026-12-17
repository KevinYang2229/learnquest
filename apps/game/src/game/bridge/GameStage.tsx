import type { InteractionSnapshot, LevelTask, SceneToHostEvents } from '@learnopia/contracts';
import { useEffect, useRef, useState } from 'react';
import { TaskControls } from '@/features/learning/components/TaskControls';
import { mountGame, type GameHandle } from './game-bridge';

export interface GameStageProps {
  levelId: string;
  task: LevelTask;
  onLevelReady?: (event: SceneToHostEvents['level:ready']) => void;
  onSubmit?: (event: SceneToHostEvents['task:submit']) => void;
}

/**
 * Owns exactly one Phaser game per mount, plus the accessible DOM controls for the current task.
 * The game is never stored in React state or Zustand; unmount destroys it with every listener.
 */
export function GameStage({ levelId, task, onLevelReady, onSubmit }: GameStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<GameHandle | null>(null);
  const callbacks = useRef({ onLevelReady, onSubmit });
  const taskRef = useRef(task);
  const [ready, setReady] = useState(false);
  const [snapshot, setSnapshot] = useState<{ taskId: string; state: InteractionSnapshot } | null>(
    null,
  );

  useEffect(() => {
    callbacks.current = { onLevelReady, onSubmit };
  }, [onLevelReady, onSubmit]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const handle = mountGame(container, { levelId });
    handleRef.current = handle;
    handle.host.on('level:ready', (event) => {
      setReady(true);
      handle.host.emit('task:start', { task: taskRef.current });
      callbacks.current.onLevelReady?.(event);
    });
    handle.host.on('interaction:state', setSnapshot);
    handle.host.on('task:submit', (event) => callbacks.current.onSubmit?.(event));
    return () => {
      handleRef.current = null;
      setReady(false);
      setSnapshot(null);
      handle.destroy();
    };
  }, [levelId]);

  useEffect(() => {
    taskRef.current = task;
    if (ready) handleRef.current?.host.emit('task:start', { task });
  }, [task, ready]);

  const current = snapshot?.taskId === task.id ? snapshot.state : null;

  return (
    <div className="flex w-full max-w-5xl flex-col items-center gap-6">
      <div
        ref={containerRef}
        data-testid="game-stage"
        className="aspect-video w-full touch-none overflow-hidden rounded-xl bg-surface"
      />
      {current ? (
        <TaskControls
          state={current}
          onAction={(action) =>
            handleRef.current?.host.emit('interaction:action', { taskId: task.id, action })
          }
        />
      ) : null}
    </div>
  );
}

export default GameStage;
