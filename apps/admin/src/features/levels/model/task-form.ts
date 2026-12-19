import {
  derivedCompareIndex,
  derivedOrder,
  levelSchema,
  scoringRulesSchema,
  type ComparePick,
  type LevelTask,
  type OrderDirection,
  type ScoringRule,
  type TaskType,
} from '@learnquest/contracts';

/**
 * Form model of a draft (ADR-038): what an author fills in, task by task, without JSON. It maps
 * one-to-one to the level and scoring contracts; compare/order answers and the default
 * distribute answer (an equal share) are derived, so authors rarely touch scoring at all.
 * Number fields stay text while typing; `toDraft` reports readable issues before any JSON exists.
 */

export const SKILLS = [
  { code: 'add_compare', label: '加減與比較' },
  { code: 'multiply_groups', label: '乘法：幾個一組' },
  { code: 'division_equal_groups', label: '除法：平均分配' },
  { code: 'two_step', label: '兩步驟問題' },
] as const;

export const TYPE_LABELS: Record<TaskType, string> = {
  distribute: '平均分配',
  compare: '比較多少',
  order: '排順序',
};

export interface FormTask {
  /** Stable task id (kept when editing; new tasks get the next free `tN`). */
  id: string;
  type: TaskType;
  skill: string;
  prompt: string;
  /** One hint per line, in the order they are shown. */
  hints: string;
  /** distribute */
  objects: string;
  targets: string;
  customCounts: boolean;
  counts: string;
  /** compare / order: quantities, comma or space separated. */
  groups: string;
  pick: ComparePick;
  direction: OrderDirection;
}

export interface DraftPayload {
  publicPayload: unknown;
  privateScoring: unknown;
}

export type DraftResult = { ok: true; draft: DraftPayload } | { ok: false; issues: string[] };

const DEFAULT_SKILL = 'division_equal_groups';

function nextId(existing: readonly FormTask[]): string {
  const used = new Set(existing.map((task) => task.id));
  let n = existing.length + 1;
  while (used.has(`t${n}`)) n += 1;
  return `t${n}`;
}

export function newTask(existing: readonly FormTask[], type: TaskType = 'distribute'): FormTask {
  return {
    id: nextId(existing),
    type,
    skill: type === 'distribute' ? DEFAULT_SKILL : 'add_compare',
    prompt: '',
    hints: '',
    objects: '',
    targets: '',
    customCounts: false,
    counts: '',
    groups: '',
    pick: 'more',
    direction: 'ascending',
  };
}

const list = (values: readonly number[]) => values.join(', ');

function fromTask(task: LevelTask, rule: ScoringRule | undefined): FormTask {
  const base: FormTask = {
    ...newTask([], task.type),
    id: task.id,
    skill: task.skill,
    prompt: task.prompt,
    hints: task.hints.join('\n'),
    objects: String(task.objects),
    targets: String(task.targets),
  };
  switch (task.type) {
    case 'distribute': {
      const counts = rule && 'expectedCounts' in rule ? rule.expectedCounts : [];
      const share = task.objects / task.targets;
      const equal = counts.length === task.targets && counts.every((count) => count === share);
      return { ...base, customCounts: counts.length > 0 && !equal, counts: list(counts) };
    }
    case 'compare':
      return { ...base, groups: list(task.groups), pick: task.pick };
    case 'order':
      return { ...base, groups: list(task.groups), direction: task.direction };
  }
}

/** The form for stored content, or null when it is not a valid level (edit it as JSON first). */
export function fromDraft(publicPayload: unknown, privateScoring: unknown): FormTask[] | null {
  if (
    typeof publicPayload === 'object' &&
    publicPayload !== null &&
    'tasks' in publicPayload &&
    Array.isArray(publicPayload.tasks) &&
    publicPayload.tasks.length === 0
  ) {
    return [];
  }
  const level = levelSchema.safeParse(publicPayload);
  if (!level.success) return null;
  const scoring = scoringRulesSchema.safeParse(privateScoring);
  const rules = scoring.success ? scoring.data.rules : {};
  return level.data.tasks.map((task) =>
    fromTask(task, Object.hasOwn(rules, task.id) ? rules[task.id] : undefined),
  );
}

/** Whole numbers from "3, 3, 6" or "3 3 6"; null when any entry is not one. */
export function parseNumbers(text: string): number[] | null {
  const parts = text
    .split(/[\s,，、]+/u)
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length === 0 || parts.some((part) => !/^\d+$/.test(part))) return null;
  return parts.map(Number);
}

function wholeNumber(text: string, min: number, max: number): number | null {
  const value = text.trim();
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

type Built = { task: LevelTask; rule: ScoringRule } | { issues: string[] };

function buildTask(form: FormTask): Built {
  const issues: string[] = [];
  const prompt = form.prompt.trim();
  if (prompt === '') issues.push('請填寫題目。');
  const hints = form.hints
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const base = { id: form.id, skill: form.skill, prompt, hints };

  if (form.type === 'distribute') {
    const objects = wholeNumber(form.objects, 1, 100);
    const targets = wholeNumber(form.targets, 1, 20);
    if (objects === null) issues.push('物品數量要是 1 到 100 的整數。');
    if (targets === null) issues.push('籃子數要是 1 到 20 的整數。');
    if (objects === null || targets === null) return { issues };
    let counts: number[];
    if (form.customCounts) {
      const parsed = parseNumbers(form.counts);
      if (!parsed) {
        issues.push('每籃答案請填整數，用逗號分開，例如「3, 3, 6」。');
        return { issues };
      }
      if (parsed.length !== targets) issues.push(`每籃答案要填 ${targets} 個數字（一籃一個）。`);
      const sum = parsed.reduce((total, n) => total + n, 0);
      if (sum !== objects) issues.push(`每籃答案加起來是 ${sum}，要等於物品數量 ${objects}。`);
      counts = parsed;
    } else {
      if (objects % targets !== 0) {
        issues.push(
          `${objects} 個不能平均分成 ${targets} 籃。請修改數量，或勾選「答案不是平均分」並填每籃答案。`,
        );
      }
      counts = Array.from({ length: targets }, () => objects / targets);
    }
    if (issues.length > 0) return { issues };
    return {
      task: { ...base, type: 'distribute', objects, targets },
      rule: { expectedCounts: counts },
    };
  }

  const groups = parseNumbers(form.groups);
  if (!groups) {
    issues.push('各組數量請填整數，用逗號分開，例如「5, 3, 8」。');
    return { issues };
  }
  if (groups.length < 2 || groups.length > 20) issues.push('要有 2 到 20 組。');
  if (groups.some((n) => n > 100)) issues.push('每組最多 100 個。');
  const objects = groups.reduce((total, n) => total + n, 0);
  if (objects < 1 || objects > 100) issues.push('各組加起來要在 1 到 100 個之間。');
  if (issues.length > 0) return { issues };
  const shared = { ...base, objects, targets: groups.length, groups };

  if (form.type === 'compare') {
    const expectedIndex = derivedCompareIndex({ groups, pick: form.pick });
    if (expectedIndex === undefined) {
      return {
        issues: [`有兩組以上一樣${form.pick === 'more' ? '最多' : '最少'}，答案不唯一。`],
      };
    }
    return { task: { ...shared, type: 'compare', pick: form.pick }, rule: { expectedIndex } };
  }

  const expectedOrder = derivedOrder({ groups, direction: form.direction });
  if (!expectedOrder) return { issues: ['排順序的各組數量不能重複，否則答案不唯一。'] };
  return {
    task: { ...shared, type: 'order', direction: form.direction },
    rule: { expectedOrder },
  };
}

/** Level and scoring JSON for the form, or readable issues prefixed with the task number. */
export function toDraft(
  level: { slug: string; grade: 2 | 3 },
  tasks: readonly FormTask[],
): DraftResult {
  if (tasks.length === 0) return { ok: false, issues: ['至少要有一題。'] };
  const issues: string[] = [];
  const built: LevelTask[] = [];
  const rules: Record<string, ScoringRule> = {};
  tasks.forEach((form, index) => {
    const result = buildTask(form);
    if ('issues' in result) {
      issues.push(...result.issues.map((issue) => `第 ${index + 1} 題：${issue}`));
      return;
    }
    built.push(result.task);
    rules[result.task.id] = result.rule;
  });
  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    draft: {
      publicPayload: { schemaVersion: 1, levelId: level.slug, grade: level.grade, tasks: built },
      privateScoring: { levelId: level.slug, rules },
    },
  };
}

/** The answer a reviewer should expect, in words (shown under each task). */
export function answerSummary(form: FormTask): string | null {
  const result = buildTask(form);
  if ('issues' in result) return null;
  const { task, rule } = result;
  if ('expectedCounts' in rule) return `標準答案：每籃依序 ${list(rule.expectedCounts)} 個`;
  if ('expectedIndex' in rule && task.type === 'compare') {
    return `標準答案：第 ${rule.expectedIndex + 1} 組（${task.groups[rule.expectedIndex]} 個）`;
  }
  if ('expectedOrder' in rule) {
    return `標準答案：${rule.expectedOrder.map((i) => `第 ${i + 1} 組`).join(' → ')}`;
  }
  return null;
}
