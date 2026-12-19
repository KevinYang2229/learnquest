import {
  REVIEW_CHECKS,
  type ReviewAttempt,
  type ReviewResult,
  type AdminVersion,
  type StaffRole,
} from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState } from 'react';
import { ContentPreview } from './ContentPreview';
import { ReviewGame } from './ReviewGame';
import { StatusBadge } from './StatusBadge';

const CHECK_LABEL: Record<(typeof REVIEW_CHECKS)[number], string> = {
  curriculum: '教師已確認題目、年級與課綱適切',
  assets: '圖片、音效等素材授權已確認',
  device: '已在平板或手機實機試玩',
};

const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  dateStyle: 'medium',
  timeStyle: 'short',
});

export interface VersionActions {
  preview: (input: ReviewAttempt) => Promise<ReviewResult>;
  edit: (version: AdminVersion) => void;
  copy: (version: AdminVersion) => void;
  submit: (version: AdminVersion) => Promise<void>;
  reject: (version: AdminVersion, note: string) => Promise<void>;
  publish: (version: AdminVersion) => Promise<void>;
  archive: (version: AdminVersion) => Promise<void>;
}

/** One version with the actions the caller's roles and its status allow (F08). */
export function VersionCard({
  version,
  roles,
  actions,
}: {
  version: AdminVersion;
  roles: readonly StaffRole[];
  actions: VersionActions;
}) {
  const id = useId();
  const isEditor = roles.includes('editor');
  const isReviewer = roles.includes('reviewer');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allChecked = REVIEW_CHECKS.every((check) => checks[check]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError('操作失敗：狀態可能已被其他人變更，請重新整理後再試。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li
      className="flex flex-col gap-3 rounded-xl bg-white p-4 text-left text-parent"
      data-testid={`version-${version.version}`}
      aria-labelledby={`${id}-title`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <h3 id={`${id}-title`} className="font-bold">
          第 {version.version} 版
        </h3>
        <StatusBadge status={version.status} />
        {version.authoredByMe ? <span>（你撰寫的）</span> : null}
        {version.publishedAt ? (
          <span>發布於 {dateFormat.format(new Date(version.publishedAt))}</span>
        ) : null}
      </div>
      {version.reviewNote ? (
        <p className="rounded-lg bg-surface p-3" data-testid="review-note">
          審核意見：{version.reviewNote}
        </p>
      ) : null}
      <ContentPreview level={version.publicPayload} />
      {isReviewer && version.status === 'in_review' && (
        <ReviewGame version={version} preview={actions.preview} />
      )}

      <div className="flex flex-wrap gap-3">
        {isEditor && version.status === 'draft' && version.authoredByMe ? (
          <>
            <Button
              size="parent"
              variant="secondary"
              disabled={busy}
              onClick={() => actions.edit(version)}
            >
              編輯草稿
            </Button>
            <Button
              size="parent"
              disabled={busy}
              onClick={() => void run(() => actions.submit(version))}
            >
              送出審核
            </Button>
          </>
        ) : null}
        {isEditor && version.status !== 'draft' ? (
          <Button
            size="parent"
            variant="secondary"
            disabled={busy}
            onClick={() => actions.copy(version)}
          >
            以此版本建立新草稿
          </Button>
        ) : null}
        {isReviewer && version.status === 'published' ? (
          <Button
            size="parent"
            variant="secondary"
            disabled={busy}
            onClick={() => void run(() => actions.archive(version))}
          >
            封存（從地圖下架）
          </Button>
        ) : null}
      </div>

      {isReviewer && version.status === 'in_review' ? (
        version.authoredByMe ? (
          <p className="font-bold" data-testid="same-author">
            你是這個版本的作者，需由另一位審核者審核與發布。
          </p>
        ) : (
          <section
            className="flex flex-col gap-3 rounded-lg border-2 border-brand p-3"
            aria-label="審核"
          >
            <fieldset className="flex flex-col gap-2">
              <legend className="font-bold">發布前確認</legend>
              {REVIEW_CHECKS.map((check) => (
                <label key={check} className="flex min-h-touch items-center gap-2">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={checks[check] ?? false}
                    onChange={(e) => setChecks({ ...checks, [check]: e.target.checked })}
                  />
                  {CHECK_LABEL[check]}
                </label>
              ))}
            </fieldset>
            <Button
              size="parent"
              disabled={busy || !allChecked}
              onClick={() => void run(() => actions.publish(version))}
            >
              核准並發布
            </Button>
            <label htmlFor={`${id}-note`}>退回意見（給作者）</label>
            <textarea
              id={`${id}-note`}
              value={note}
              maxLength={500}
              rows={3}
              onChange={(e) => setNote(e.target.value)}
              className="rounded-lg border border-ink/30 p-3"
            />
            <Button
              size="parent"
              variant="secondary"
              disabled={busy || note.trim() === ''}
              onClick={() => void run(() => actions.reject(version, note.trim()))}
            >
              退回修改
            </Button>
          </section>
        )
      ) : null}
      <p role="alert" className="font-bold">
        {error ?? ''}
      </p>
    </li>
  );
}
