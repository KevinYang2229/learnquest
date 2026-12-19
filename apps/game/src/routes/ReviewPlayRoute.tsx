import {
  reviewHostMessage,
  type AttemptRequest,
  type Level,
  type ReviewResult,
} from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { LevelPlayer } from '@/features/learning/components/PlayLevel';
import { NotFoundRoute } from './NotFoundRoute';

function adminOrigin() {
  const { origin } = window.location;
  const local =
    origin === 'http://localhost:5273'
      ? 'http://localhost:5274'
      : origin === 'http://localhost:4173'
        ? 'http://localhost:4174'
        : undefined;
  const url = z
    .url({ protocol: /^https?$/ })
    .safeParse(import.meta.env.VITE_REVIEW_ADMIN_ORIGIN ?? local);
  return url.success ? new URL(url.data).origin : null;
}

interface Pending {
  id: string;
  timer: number;
  resolve: (result: ReviewResult) => void;
  reject: (error: Error) => void;
}

function ReviewPlayer({ origin }: { origin: string }) {
  const [level, setLevel] = useState<Level | null>(null);
  const [finished, setFinished] = useState(false);
  const pending = useRef<Pending | null>(null);
  const exit = () => window.parent.postMessage({ type: 'exit' }, origin);
  useEffect(() => {
    function receive(event: MessageEvent<unknown>) {
      if (event.source !== window.parent || event.origin !== origin) return;
      const parsed = reviewHostMessage.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === 'start') {
        setLevel((current) => current ?? message.level);
        return;
      }
      const current = pending.current;
      if (!current || current.id !== message.id) return;
      window.clearTimeout(current.timer);
      pending.current = null;
      if (message.result) current.resolve(message.result);
      else current.reject(new Error('Review unavailable'));
    }
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: 'ready' }, origin);
    return () => {
      window.removeEventListener('message', receive);
      if (pending.current) window.clearTimeout(pending.current.timer);
      pending.current = null;
    };
  }, [origin]);
  function submitAttempt(attempt: AttemptRequest) {
    return new Promise<ReviewResult>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        pending.current = null;
        reject(new Error('Review timeout'));
      }, 20000);
      pending.current = { id: attempt.clientEventId, resolve, reject, timer };
      window.parent.postMessage({ type: 'answer', attempt }, origin);
    });
  }
  if (!level) return <p role="status">等待審核頁面載入題目…</p>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center gap-6 px-4 py-6 text-center">
      {finished ? (
        <section className="flex flex-col items-center gap-4">
          <h1 className="text-3xl font-bold text-brand">試玩完成</h1>
          <p>已完成 {level.tasks.length} 題。教材仍需由審核者決定是否發布。</p>
          <Button onClick={() => setFinished(false)}>再玩一次</Button>
          <Button variant="secondary" onClick={exit}>
            返回審核
          </Button>
        </section>
      ) : (
        <LevelPlayer
          preview
          session={{ level, progress: { solvedTaskIds: [], hintsUsed: {} } }}
          onExit={exit}
          onExpired={exit}
          submitAttempt={submitAttempt}
          requestHint={() => Promise.resolve()}
          complete={() => {
            setFinished(true);
            return Promise.resolve();
          }}
        />
      )}
    </main>
  );
}

export default function ReviewPlayRoute() {
  const origin = adminOrigin();
  return origin && window.parent !== window ? <ReviewPlayer origin={origin} /> : <NotFoundRoute />;
}
