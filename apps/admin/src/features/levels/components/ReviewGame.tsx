import {
  reviewGameMessage,
  type AdminVersion,
  type ReviewAttempt,
  type ReviewResult,
} from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';

type Props = { version: AdminVersion; preview: (input: ReviewAttempt) => Promise<ReviewResult> };

function gameOrigin() {
  const { origin } = window.location;
  const local =
    origin === 'http://localhost:5274'
      ? 'http://localhost:5273'
      : origin === 'http://localhost:4174'
        ? 'http://localhost:4173'
        : undefined;
  const url = z
    .url({ protocol: /^https?$/ })
    .safeParse(import.meta.env.VITE_REVIEW_GAME_ORIGIN ?? local);
  return url.success ? new URL(url.data).origin : null;
}

export function ReviewGame({ version, preview }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const origin = gameOrigin();
  useEffect(() => {
    if (!open || !origin) return;
    const timer = window.setTimeout(() => setStatus('failed'), 15000);
    let active = true;
    function receive(event: MessageEvent<unknown>) {
      if (event.origin !== origin || !frame.current || event.source !== frame.current.contentWindow)
        return;
      const parsed = reviewGameMessage.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      const target = frame.current.contentWindow;
      if (!target) return;
      if (message.type === 'exit') {
        dialog.current?.close();
        return;
      }
      if (message.type === 'ready') {
        window.clearTimeout(timer);
        target.postMessage(
          { type: 'start', level: version.publicPayload, version: version.version },
          origin,
        );
        setStatus('ready');
        return;
      }
      const { attempt } = message;
      const reply = (result: ReviewResult | null) => {
        if (active)
          target.postMessage({ type: 'feedback', id: attempt.clientEventId, result }, origin);
      };
      void preview({ ...attempt, versionId: version.versionId }).then(reply, () => reply(null));
    }
    window.addEventListener('message', receive);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('message', receive);
    };
  }, [open, origin, preview, version]);
  return (
    <div>
      <Button
        size="parent"
        variant="secondary"
        onClick={() => {
          setStatus('loading');
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        遊戲試玩
      </Button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-label="遊戲試玩"
        className="m-auto h-[96dvh] max-h-none w-[96vw] max-w-5xl rounded-xl bg-surface text-ink backdrop:bg-ink/60"
      >
        {open && (
          <div className="flex h-full flex-col">
            <header className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-2">
              <div>
                <h3 className="font-bold">第 {version.version} 版 · 遊戲試玩</h3>
                <p>不記錄進度、不發放獎勵</p>
              </div>
              <Button size="parent" variant="secondary" onClick={() => dialog.current?.close()}>
                關閉試玩
              </Button>
            </header>
            {!origin || status === 'failed' ? (
              <p role="alert" className="p-4">
                無法載入遊戲，請確認遊戲服務和試玩網址設定後重新開啟。
              </p>
            ) : (
              <>
                {status === 'loading' && (
                  <p role="status" className="p-4">
                    正在載入遊戲…
                  </p>
                )}
                <iframe
                  ref={frame}
                  title="關卡試玩"
                  referrerPolicy="no-referrer"
                  className="min-h-0 w-full flex-1 border-0"
                  src={origin + '/review-play'}
                />
              </>
            )}
          </div>
        )}
      </dialog>
    </div>
  );
}
