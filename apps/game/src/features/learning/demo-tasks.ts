import type { LevelTask } from '@learnopia/contracts';

/**
 * Explicit public demo whitelist for template previews (PROJECT-STRUCTURE: fixtures never enter
 * the bundle; public demo data must be whitelisted). Public fields only — no scoring rules.
 * Content is a placeholder pending teacher review.
 */
export const DEMO_LEVEL_ID = 'template-demo';

export const DEMO_TASKS = [
  {
    id: 'demo-distribute',
    type: 'distribute',
    skill: 'division_equal_groups',
    prompt: '把 12 顆水果平均放進 3 個籃子',
    objects: 12,
    targets: 3,
    hints: ['每個籃子要一樣多'],
  },
  {
    id: 'demo-compare',
    type: 'compare',
    skill: 'add_compare',
    prompt: '哪一籃的蘋果比較多？',
    objects: 12,
    targets: 2,
    groups: [5, 7],
    pick: 'more',
    hints: ['一個一個數數看'],
  },
  {
    id: 'demo-order',
    type: 'order',
    skill: 'add_compare',
    prompt: '把籃子由少排到多',
    objects: 9,
    targets: 3,
    groups: [4, 2, 3],
    direction: 'ascending',
    hints: ['先找出最少的那一籃'],
  },
] as const satisfies readonly LevelTask[];

export type DemoTaskId = (typeof DEMO_TASKS)[number]['id'];
