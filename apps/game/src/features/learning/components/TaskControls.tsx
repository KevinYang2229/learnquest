import type { InteractionAction, InteractionSnapshot } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';

export interface TaskControlsProps {
  market?: boolean;
  state: InteractionSnapshot;
  onAction: (action: InteractionAction) => void;
  /** Status shown while the answer is locked; null hides it (e.g. feedback is shown elsewhere). */
  lockedMessage?: string | null;
}

/**
 * Accessible DOM alternative to canvas gestures (keyboard, switch and screen-reader users).
 * Mirrors the scene's state snapshot; it never decides correctness.
 */
export function TaskControls({
  market = false,
  state,
  onAction,
  lockedMessage = '已送出，等待結果',
}: TaskControlsProps) {
  const help = {
    compare: '點選籃子或拖曳星星',
    distribute: '點籃子放入蘋果',
    order: '點兩籃交換位置',
  };
  const locked = state.status !== 'interact';

  return (
    <section aria-label="按鈕操作" className="flex w-full flex-col gap-4 text-left">
      <h2 className="text-child font-bold">{market ? help[state.kind] : '也可以用按鈕作答'}</h2>
      {state.kind === 'distribute' ? (
        <>
          <p className="text-child" data-testid="pool-count">
            {market ? '剩下 ' : '還沒放的：'}
            {state.pool} 個
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {state.counts.map((count, index) => (
              <li key={index} className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3">
                <span className="text-child" data-testid={`basket-count-${index}`}>
                  {market ? (
                    <>
                      <span className="sr-only">第 {index + 1} 籃：</span>
                      {count} 顆
                    </>
                  ) : (
                    <>
                      第 {index + 1} 籃：{count} 個
                    </>
                  )}
                </span>
                <Button
                  size="parent"
                  disabled={locked || state.pool === 0}
                  onClick={() => onAction({ type: 'place', target: index })}
                  aria-label={`放一個到第 ${index + 1} 籃`}
                >
                  放入
                </Button>
                <Button
                  size="parent"
                  variant="secondary"
                  disabled={locked || count === 0}
                  onClick={() => onAction({ type: 'remove', target: index })}
                  aria-label={`從第 ${index + 1} 籃拿出一個`}
                >
                  拿出
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {state.kind === 'compare' ? (
        <div role="group" aria-label="選擇一組" className="flex flex-wrap gap-3">
          {state.groups.map((count, index) => (
            <Button
              key={index}
              variant={state.selected === index ? 'primary' : 'secondary'}
              aria-pressed={state.selected === index}
              disabled={locked}
              data-testid={`group-option-${index}`}
              onClick={() => onAction({ type: 'select', group: index })}
            >
              {market ? (
                <>
                  {state.selected === index ? '✓ ' : ''}
                  {index === 0 ? '左籃' : '右籃'}
                  <span className="sr-only">（{count} 個）</span>
                </>
              ) : (
                <>
                  第 {index + 1} 組（{count} 個）
                </>
              )}
            </Button>
          ))}
        </div>
      ) : null}
      {state.kind === 'order' ? (
        <ol className="flex flex-col gap-3" aria-label="目前順序">
          {state.sequence.map((group, position) => (
            <li
              key={group}
              className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3"
              data-testid={`order-position-${position}`}
            >
              <span className="text-child">
                {market ? (
                  <>
                    <span className="sr-only">第 {position + 1} 位：</span>
                    {state.groups[group]} 顆
                  </>
                ) : (
                  <>
                    第 {position + 1} 位：第 {group + 1} 組（{state.groups[group]} 個）
                  </>
                )}
              </span>
              <Button
                size="parent"
                variant="secondary"
                disabled={locked || position === 0}
                onClick={() => onAction({ type: 'swap', a: position, b: position - 1 })}
                aria-label={market ? `第 ${position + 1} 籃左移` : `第 ${group + 1} 組往前`}
              >
                {market ? '左移' : '往前'}
              </Button>
              <Button
                size="parent"
                variant="secondary"
                disabled={locked || position === state.sequence.length - 1}
                onClick={() => onAction({ type: 'swap', a: position, b: position + 1 })}
                aria-label={market ? `第 ${position + 1} 籃右移` : `第 ${group + 1} 組往後`}
              >
                {market ? '右移' : '往後'}
              </Button>
            </li>
          ))}
        </ol>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" disabled={locked} onClick={() => onAction({ type: 'reset' })}>
          {market ? (state.kind === 'compare' ? '重選' : '重排') : '重新開始'}
        </Button>
        <Button
          data-testid="submit-answer"
          disabled={!state.canSubmit}
          onClick={() => onAction({ type: 'submit' })}
        >
          {market ? '送出' : '送出答案'}
        </Button>
      </div>
      {locked && lockedMessage ? (
        <p className="text-child" role="status">
          {lockedMessage}
        </p>
      ) : null}
    </section>
  );
}
