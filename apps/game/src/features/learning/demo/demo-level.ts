import type { Level, ScoringRules } from '@learnquest/contracts';

/**
 * Public guest demo (F01). Explicitly whitelisted public data (PROJECT-STRUCTURE): it is NOT
 * official content, its answer key is public by design, and playing it never grants rewards.
 * Official levels keep private scoring on the server only. Content pending teacher review.
 */
export const DEMO_LEVEL: Level = {
  schemaVersion: 1,
  levelId: 'guest-demo',
  grade: 2,
  tasks: [
    {
      id: 'demo-compare',
      type: 'compare',
      skill: 'add_compare',
      prompt: '兔子村長想知道：哪一籃的蘋果比較多？',
      objects: 12,
      targets: 2,
      groups: [5, 7],
      pick: 'more',
      hints: ['一個一個數數看每一籃', '左邊 5 顆，右邊幾顆呢？'],
    },
    {
      id: 'demo-distribute',
      type: 'distribute',
      skill: 'division_equal_groups',
      prompt: '把 12 顆蘋果平均放進 3 個籃子',
      objects: 12,
      targets: 3,
      hints: ['先每個籃子各放一顆，再輪流放', '每個籃子要一樣多', '12 顆分成 3 份，每份幾顆？'],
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
      hints: ['先找出最少的那一籃', '最少的放第 1 位，最多的放最後'],
    },
  ],
};

export const DEMO_ANSWER_KEY: ScoringRules = {
  levelId: 'guest-demo',
  rules: {
    'demo-compare': { expectedIndex: 1 },
    'demo-distribute': { expectedCounts: [4, 4, 4] },
    'demo-order': { expectedOrder: [1, 2, 0] },
  },
};
