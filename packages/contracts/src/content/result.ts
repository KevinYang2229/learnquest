/** A validation problem. `path` uses dot/bracket notation relative to the validated document. */
export interface ContentIssue {
  code: ContentIssueCode;
  path: string;
  message: string;
}

export type ContentIssueCode =
  | 'schema'
  | 'duplicate_task_id'
  | 'level_id_mismatch'
  | 'missing_rule'
  | 'unknown_rule_task'
  | 'groups_target_mismatch'
  | 'groups_total_mismatch'
  | 'ambiguous_answer'
  | 'rule_type_mismatch'
  | 'rule_answer_mismatch'
  | 'rule_target_count_mismatch'
  | 'rule_total_mismatch';

export type ContentResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: readonly ContentIssue[] };

export function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((acc, key) => {
    if (typeof key === 'number') return `${acc}[${key}]`;
    const name = String(key);
    return acc === '' ? name : `${acc}.${name}`;
  }, '');
}
