import type { CompareTask, OrderTask } from './level-schema';

/**
 * Answers derivable from public compare/order content. Used to validate that authored private
 * rules agree with what the child sees; official scoring still runs server-side (T04).
 * Return undefined when the answer would be ambiguous.
 */
export function derivedCompareIndex(task: Pick<CompareTask, 'groups' | 'pick'>): number | undefined {
  const target = task.pick === 'more' ? Math.max(...task.groups) : Math.min(...task.groups);
  const matches = task.groups.flatMap((value, index) => (value === target ? [index] : []));
  return matches.length === 1 ? matches[0] : undefined;
}

export function derivedOrder(task: Pick<OrderTask, 'groups' | 'direction'>): number[] | undefined {
  if (new Set(task.groups).size !== task.groups.length) return undefined;
  const sign = task.direction === 'ascending' ? 1 : -1;
  return task.groups
    .map((value, index) => ({ value, index }))
    .sort((a, b) => sign * (a.value - b.value))
    .map(({ index }) => index);
}
