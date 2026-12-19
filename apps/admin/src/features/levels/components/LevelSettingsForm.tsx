import type { AdminLevelSummary, UpdateLevelSettingsRequest } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';

/** The grade is part of the reviewed content: it is fixed once a version is in review or live. */
export function isGradeLocked(level: AdminLevelSummary): boolean {
  return level.inReview > 0 || level.publishedVersion !== null;
}

/** Grade and access tier of one level (editor role, ADR-036). */
export function LevelSettingsForm({
  level,
  onSave,
}: {
  level: AdminLevelSummary;
  onSave: (input: UpdateLevelSettingsRequest) => Promise<void>;
}) {
  const id = useId();
  const [grade, setGrade] = useState<2 | 3>(level.grade);
  const [accessTier, setAccessTier] = useState<'free' | 'premium'>(level.accessTier);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const locked = isGradeLocked(level);
  const unchanged = grade === level.grade && accessTier === level.accessTier;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await onSave({ grade, accessTier });
      setMessage('已儲存。');
    } catch {
      setMessage('無法儲存：年級可能已被鎖定，或目前無法連線。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex w-full flex-col gap-3 rounded-xl bg-white p-4 text-left"
      onSubmit={(e) => void submit(e)}
      aria-labelledby={`${id}-title`}
      data-testid="level-settings"
      noValidate
    >
      <h2 id={`${id}-title`} className="text-parent font-bold">
        關卡設定
      </h2>
      <fieldset
        className="flex flex-wrap gap-4"
        disabled={locked}
        aria-describedby={`${id}-grade-note`}
      >
        <legend className="text-parent">年級</legend>
        {([2, 3] as const).map((value) => (
          <label key={value} className="flex min-h-touch items-center gap-2 text-parent">
            <input
              type="radio"
              name={`${id}-grade`}
              className="size-5"
              checked={grade === value}
              onChange={() => setGrade(value)}
            />
            {value === 2 ? '小二' : '小三'}
          </label>
        ))}
      </fieldset>
      <p id={`${id}-grade-note`} className="text-parent text-ink/80">
        {locked
          ? '已有審核中或上線的版本，年級不能再改（教師是依這個年級審核的）。要給其他年級使用，請建立新關卡。'
          : '還沒有送審或上線的版本，可以修改年級；現有草稿會一起改成新的年級。'}
      </p>
      <label htmlFor={`${id}-tier`} className="text-parent">
        方案
      </label>
      <select
        id={`${id}-tier`}
        value={accessTier}
        onChange={(e) => setAccessTier(e.target.value === 'premium' ? 'premium' : 'free')}
        className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        aria-describedby={`${id}-tier-note`}
      >
        <option value="free">免費</option>
        <option value="premium">訂閱</option>
      </select>
      <p id={`${id}-tier-note`} className="text-parent text-ink/80">
        方案會立刻套用到遊戲地圖：改成「訂閱」後，沒有訂閱的家庭會看到這一關上鎖。
      </p>
      <Button type="submit" size="parent" disabled={busy || unchanged}>
        儲存設定
      </Button>
      <p role="status" className="text-parent font-bold">
        {message ?? ''}
      </p>
    </form>
  );
}
