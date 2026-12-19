import { createLevelRequestSchema, type CreateLevelRequest } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';

export function CreateLevelForm({
  onCreate,
}: {
  onCreate: (input: CreateLevelRequest) => Promise<void>;
}) {
  const id = useId();
  const [slug, setSlug] = useState('');
  const [grade, setGrade] = useState<2 | 3>(3);
  const [accessTier, setAccessTier] = useState<'free' | 'premium'>('free');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = createLevelRequestSchema.safeParse({ slug: slug.trim(), grade, accessTier });
    if (!parsed.success) {
      setError('代號只能用小寫英文、數字與連字號（最多 64 字）。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate(parsed.data);
      setSlug('');
    } catch {
      setError('無法建立：代號可能已被使用，或目前無法連線。');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex w-full flex-col gap-3 rounded-xl bg-white p-4 text-left"
      onSubmit={(e) => void submit(e)}
      noValidate
    >
      <h2 className="text-parent font-bold">新增關卡</h2>
      <label htmlFor={`${id}-slug`} className="text-parent">
        關卡代號（例：equal-groups-01）
      </label>
      <input
        id={`${id}-slug`}
        value={slug}
        onChange={(e) => setSlug(e.target.value)}
        className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        aria-describedby={`${id}-error`}
      />
      <fieldset className="flex flex-wrap gap-4">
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
      <label htmlFor={`${id}-tier`} className="text-parent">
        方案
      </label>
      <select
        id={`${id}-tier`}
        value={accessTier}
        onChange={(e) => setAccessTier(e.target.value === 'premium' ? 'premium' : 'free')}
        className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
      >
        <option value="free">免費</option>
        <option value="premium">訂閱</option>
      </select>
      <Button type="submit" size="parent" disabled={busy}>
        建立關卡
      </Button>
      <p id={`${id}-error`} role="alert" className="text-parent font-bold">
        {error ?? ''}
      </p>
    </form>
  );
}
