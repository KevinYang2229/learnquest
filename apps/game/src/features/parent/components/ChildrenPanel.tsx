import { childInputSchema, type ChildInput, type ChildProfile } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';

const GRADE_LABELS = { 2: '小二', 3: '小三' } as const;

export interface ChildrenPanelProps {
  profiles: readonly ChildProfile[];
  onCreate: (input: ChildInput) => Promise<void>;
  /** Starts child mode for this profile (T08). Omitted: no play button. */
  onPlay?: (child: ChildProfile) => Promise<void>;
  /** Shows a link to the child's learning report (T09). */
  showReports?: boolean;
}

const reportLinkClass = buttonClasses({ variant: 'secondary', size: 'parent' });

/** Lists and creates child profiles (nickname + grade only). */
export function ChildrenPanel({ profiles, onCreate, onPlay, showReports }: ChildrenPanelProps) {
  const id = useId();
  const [nickname, setNickname] = useState('');
  const [grade, setGrade] = useState<2 | 3>(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [playError, setPlayError] = useState<string | null>(null);

  async function play(child: ChildProfile) {
    if (!onPlay) return;
    setStarting(child.id);
    setPlayError(null);
    try {
      await onPlay(child);
    } catch {
      setPlayError('目前無法開始遊玩，請稍後再試。');
      setStarting(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = childInputSchema.safeParse({ nickname: nickname.trim(), grade });
    if (!parsed.success) {
      setError('暱稱需為 1–12 個字，不能包含信箱或電話號碼。');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate(parsed.data);
      setNickname('');
    } catch {
      setError('目前無法建立，請稍後再試。');
    } finally {
      setBusy(false);
    }
  }

  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;

  return (
    <section className="flex w-full flex-col gap-6 text-left" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-2xl font-bold">
        兒童檔案
      </h2>
      {profiles.length === 0 ? (
        <p className="text-parent" data-testid="children-empty">
          還沒有兒童檔案，先新增一位吧。
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="children-list">
          {profiles.map((child) => (
            <li
              key={child.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 text-parent"
            >
              <span>
                <span className="font-bold">{child.nickname}</span>
                <span>（{GRADE_LABELS[child.grade]}）</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {showReports ? (
                  <Link
                    to={`/parent/report/${child.id}`}
                    state={{ nickname: child.nickname }}
                    className={reportLinkClass}
                    aria-label={`查看 ${child.nickname} 的學習報告`}
                  >
                    學習報告
                  </Link>
                ) : null}
                {onPlay ? (
                  <Button
                    size="parent"
                    disabled={starting !== null}
                    aria-label={`讓 ${child.nickname} 開始遊玩`}
                    onClick={() => void play(child)}
                  >
                    開始遊玩
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      {playError ? (
        <p role="alert" className="text-parent font-bold" data-testid="play-start-error">
          {playError}
        </p>
      ) : null}
      <form
        className="flex flex-col gap-3 rounded-xl bg-white p-4"
        onSubmit={(e) => void submit(e)}
        noValidate
      >
        <h3 className="text-parent font-bold">新增兒童檔案</h3>
        <label htmlFor={`${id}-nickname`} className="text-parent">
          暱稱
        </label>
        <input
          id={`${id}-nickname`}
          value={nickname}
          maxLength={12}
          onChange={(e) => setNickname(e.target.value)}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        />
        <p id={hintId} className="text-parent">
          請用暱稱，不要填真實全名、電話或信箱。
        </p>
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
              {GRADE_LABELS[value]}
            </label>
          ))}
        </fieldset>
        <Button type="submit" size="parent" disabled={busy}>
          新增
        </Button>
        <p id={errorId} role="alert" className="text-parent font-bold">
          {error ?? ''}
        </p>
      </form>
    </section>
  );
}
