import type { VersionStatus } from '@learnquest/contracts';

const LABEL: Record<VersionStatus, string> = {
  draft: '草稿',
  in_review: '審核中',
  published: '已發布',
  archived: '已封存',
};

// Complete static class maps (ADR-009): no dynamic utility concatenation.
const CLASS: Record<VersionStatus, string> = {
  draft: 'rounded-full border-2 border-ink/40 px-3 py-0.5 text-parent font-bold text-ink',
  in_review: 'rounded-full border-2 border-brand px-3 py-0.5 text-parent font-bold text-brand',
  published: 'rounded-full bg-success px-3 py-0.5 text-parent font-bold text-white',
  archived: 'rounded-full bg-ink/10 px-3 py-0.5 text-parent text-ink',
};

export function StatusBadge({ status }: { status: VersionStatus }) {
  return (
    <span className={CLASS[status]} data-testid="version-status">
      {LABEL[status]}
    </span>
  );
}
