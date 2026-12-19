import { PARENT_PIN_PATTERN } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import type { ParentAuth } from '@/features/auth/api/auth';
import { ApiFailure } from '@/services/api/client';
import type { PinApi } from '../api/parent-pin';
import { SignInLinkButton } from './SignInLinkButton';

const PIN = new RegExp(PARENT_PIN_PATTERN);

export interface ParentPinSetupProps {
  pins: PinApi;
  auth: ParentAuth;
  /** Where the sign-in link returns when changing the PIN needs a fresh sign-in. */
  returnTo: string;
  heading: string;
  intro: string;
  submitLabel: string;
  onDone: () => void | Promise<void>;
  onCancel?: () => void;
}

type Problem = 'format' | 'mismatch' | 'reauth' | 'failed';

const MESSAGES: Record<Exclude<Problem, 'reauth'>, string> = {
  format: 'PIN 要是 4 到 6 位數字。',
  mismatch: '兩次輸入的 PIN 不一樣，請再輸入一次。',
  failed: '目前無法儲存 PIN，請稍後再試。',
};

/** Sets the family PIN (ADR-035): entered twice; changing an existing PIN needs a fresh sign-in. */
export function ParentPinSetup({
  pins,
  auth,
  returnTo,
  heading,
  intro,
  submitLabel,
  onDone,
  onCancel,
}: ParentPinSetupProps) {
  const id = useId();
  const [pin, setPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!PIN.test(pin)) return setProblem('format');
    if (pin !== confirm) return setProblem('mismatch');
    setBusy(true);
    setProblem(null);
    try {
      await pins.set(pin);
      await onDone();
    } catch (error) {
      setProblem(
        error instanceof ApiFailure && error.code === 'reauth_required' ? 'reauth' : 'failed',
      );
    } finally {
      setBusy(false);
    }
  }

  const describedBy = problem && problem !== 'reauth' ? `${id}-problem` : `${id}-hint`;
  return (
    <section
      className="flex w-full flex-col gap-4 rounded-xl bg-white p-4 text-left"
      aria-labelledby={`${id}-title`}
      data-testid="pin-setup"
    >
      <h2 id={`${id}-title`} className="text-2xl font-bold">
        {heading}
      </h2>
      <p className="text-parent">{intro}</p>
      <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
        <label htmlFor={`${id}-pin`} className="text-parent">
          家長 PIN
        </label>
        <input
          id={`${id}-pin`}
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={6}
          value={pin}
          onChange={(event) => setPin(event.target.value.trim())}
          aria-describedby={describedBy}
          aria-invalid={problem === 'format'}
          className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        />
        <label htmlFor={`${id}-confirm`} className="text-parent">
          再輸入一次
        </label>
        <input
          id={`${id}-confirm`}
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={6}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value.trim())}
          aria-describedby={describedBy}
          aria-invalid={problem === 'mismatch'}
          className="min-h-touch rounded-lg border border-ink/30 px-3 text-parent"
        />
        <p id={`${id}-hint`} className="text-parent">
          4 到 6 位數字，請避免生日或 1234 這類容易猜到的數字。
        </p>
        {problem && problem !== 'reauth' ? (
          <p id={`${id}-problem`} role="alert" className="text-parent font-bold">
            {MESSAGES[problem]}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" size="parent" disabled={busy}>
            {submitLabel}
          </Button>
          {onCancel ? (
            <Button type="button" variant="secondary" size="parent" onClick={onCancel}>
              取消
            </Button>
          ) : null}
        </div>
      </form>
      {problem === 'reauth' ? (
        <div role="alert" className="flex flex-col gap-3" data-testid="pin-reauth">
          <p className="text-parent">
            為了安全，更改 PIN 前要先用登入連結確認是本人。點信中的連結回來後，再設定新的 PIN。
          </p>
          <SignInLinkButton auth={auth} returnTo={returnTo} />
        </div>
      ) : null}
    </section>
  );
}
