import type { InteractionSnapshot, LevelTask, SceneToHostEvents } from '@learnquest/contracts';
import type { TaskFeedback } from '@learnquest/game-core';
import { useEffect, useRef, useState } from 'react';
import { TaskControls } from '@/features/learning/components/TaskControls';
import { mountGame, type GameHandle, type MountGameOptions } from './game-bridge';

export interface GameStageProps extends MountGameOptions {
  task: LevelTask;
  /** Latest checked result; forwarded to the scene once per clientEventId. */
  feedback?: TaskFeedback | null;
  /** When true the scene shows its level-complete state. */
  completed?: boolean;
  onLevelReady?: (event: SceneToHostEvents['level:ready']) => void;
  onSubmit?: (event: SceneToHostEvents['task:submit']) => void;
}

/**
 * Owns exactly one Phaser game per mount, plus the accessible DOM controls for the current task.
 * Declarative: the host passes task/feedback/completed and this component emits the matching
 * typed events. The game is never stored in React state; unmount destroys it with every listener.
 */
export function GameStage({
  levelId,
  artwork,
  task,
  feedback = null,
  completed = false,
  onLevelReady,
  onSubmit,
}: GameStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<GameHandle | null>(null);
  const callbacks = useRef({ onLevelReady, onSubmit });
  const taskRef = useRef(task);
  const sentFeedback = useRef<string | null>(null);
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
    const handle = mountGame(container, { levelId, artwork });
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
      sentFeedback.current = null;
      setReady(false);
      setSnapshot(null);
      handle.destroy();
    };
  }, [levelId, artwork]);

  useEffect(() => {
    taskRef.current = task;
    if (ready) handleRef.current?.host.emit('task:start', { task });
  }, [task, ready]);

  useEffect(() => {
    if (!ready || !feedback || feedback.taskId !== task.id) return;
    if (sentFeedback.current === feedback.clientEventId) return;
    sentFeedback.current = feedback.clientEventId;
    handleRef.current?.host.emit('task:feedback', feedback);
  }, [feedback, task.id, ready]);

  useEffect(() => {
    if (ready && completed) handleRef.current?.host.emit('level:complete', { levelId });
  }, [completed, ready, levelId]);

  const current = !completed && snapshot?.taskId === task.id ? snapshot.state : null;
  const answeredCorrectly = feedback?.taskId === task.id && feedback.correct;

  return (
    <div className="flex w-full max-w-5xl flex-col items-center gap-6">
      <div
        ref={containerRef}
        data-testid="game-stage"
        className="game-canvas aspect-video w-full touch-none overflow-hidden rounded-xl bg-surface"
      />
      {current ? (
        <TaskControls
          market={!!artwork}
          state={current}
          lockedMessage={answeredCorrectly ? null : '已送出，等待結果'}
          onAction={(action) =>
            handleRef.current?.host.emit('interaction:action', { taskId: task.id, action })
          }
        />
      ) : null}
    </div>
  );
}

export default GameStage;
