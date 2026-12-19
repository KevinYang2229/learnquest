import { PARENT_PIN_PATTERN } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import type { ParentAuth } from '@/features/auth/api/auth';
import type { PinApi } from '../api/parent-pin';
import { SignInLinkButton } from './SignInLinkButton';

const PIN = new RegExp(PARENT_PIN_PATTERN);

export interface ParentPinUnlockProps {
  pins: PinApi;
  auth: ParentAuth;
  /** Where the "forgot PIN" sign-in link returns (the page then asks for a new PIN). */
  resetReturnTo: string;
  onUnlocked: () => void;
  /** The family has no PIN (nothing to check): the caller asks for a first one. */
  onNotSet: () => void;
  onSignOut: () => void;
}

type Notice =
  | { kind: 'format' }
  | { kind: 'incorrect'; remaining: number }
  | { kind: 'locked'; until: string }
  | { kind: 'failed' };

function clock(iso: string): string {
  return new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );
}

function message(notice: Notice): string {
  switch (notice.kind) {
    case 'format':
      return 'PIN 是 4 到 6 位數字。';
    case 'incorrect':
      return `PIN 不正確，還可以再試 ${notice.remaining} 次。`;
    case 'locked':
      return `輸入錯誤太多次，請在 ${clock(notice.until)} 之後再試，或用「忘記 PIN」重新設定。`;
    case 'failed':
      return '目前無法確認 PIN，請稍後再試。';
  }
}

/** The parent area is locked after child mode: the family PIN unlocks it (ADR-035). */
export function ParentPinUnlock({
  pins,
  auth,
  resetReturnTo,
  onUnlocked,
  onNotSet,
  onSignOut,
}: ParentPinUnlockProps) {
  const id = useId();
  const [pin, setPin] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const locked = notice?.kind === 'locked';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!PIN.test(pin)) return setNotice({ kind: 'format' });
    setBusy(true);
    try {
      const result = await pins.verify(pin);
      setPin('');
      switch (result.outcome) {
        case 'ok':
          return onUnlocked();
        case 'not_set':
          return onNotSet();
        case 'incorrect':
          return setNotice({ kind: 'incorrect', remaining: result.remainingAttempts });
        case 'locked':
          return setNotice({ kind: 'locked', until: result.lockedUntil });
      }
    } catch {
      setNotice({ kind: 'failed' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="flex w-full flex-col gap-4 rounded-xl bg-white p-4 text-left"
      aria-labelledby={`${id}-title`}
      data-testid="pin-unlock"
    >
      <h2 id={`${id}-title`} className="text-2xl font-bold">
        請家長輸入 PIN
      </h2>
      <p className="text-parent">家長中心已上鎖。輸入家長 PIN 後才能查看報告與設定。</p>
      <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
        <label htmlFor={`${id}-pin`} className="text-parent">
          家長 PIN
        </label>
        <input
          id={`${id}-pin`}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          value={pin}
          disabled={busy || locked}
          onChange={(event) => setPin(event.target.value.trim())}
          aria-describedby={notice ? `${id}-notice` : undefined}
          aria-invalid={notice?.kind === 'format' || notice?.kind === 'incorrect'}
          className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        />
        {notice ? (
          <p
            id={`${id}-notice`}
            role="alert"
            className="text-parent font-bold"
            data-testid="pin-notice"
          >
            {message(notice)}
          </p>
        ) : null}
        <Button type="submit" size="parent" disabled={busy || locked}>
          解鎖
        </Button>
      </form>
      {forgot ? (
        <div className="flex flex-col gap-3" data-testid="pin-forgot">
          <p className="text-parent">
            我們會寄登入連結到家長信箱。點連結回來後，就可以設定新的 PIN。
          </p>
          <SignInLinkButton auth={auth} returnTo={resetReturnTo} />
        </div>
      ) : (
        <Button type="button" variant="secondary" size="parent" onClick={() => setForgot(true)}>
          忘記 PIN
        </Button>
      )}
      <Button type="button" variant="secondary" size="parent" onClick={onSignOut}>
        登出
      </Button>
    </section>
  );
}
