import type { CreateSessionResponse } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { PlayLevel } from '@/features/learning/components/PlayLevel';
import { ApiFailure } from '@/services/api/client';
import { usePlay } from './play-context';
import type { ResultState } from './ResultRoute';

type View =
  | { status: 'loading' }
  | { status: 'locked' | 'missing' | 'error' }
  | { status: 'ready'; session: CreateSessionResponse };

export function LevelRoute() {
  const { levelId = '' } = useParams();
  const { api, expire } = usePlay();
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ status: 'loading' });
  const toMap = useCallback(() => void navigate('/play/map'), [navigate]);

  useEffect(() => {
    let active = true;
    // Starts a new session or resumes the unfinished one (server decides).
    api.startSession(levelId).then(
      (session) => active && setView({ status: 'ready', session }),
      (error: unknown) => {
        if (!active) return;
        if (error instanceof ApiFailure && error.unauthenticated) expire();
        else if (error instanceof ApiFailure && error.code === 'entitlement_required')
          setView({ status: 'locked' });
        else if (
          error instanceof ApiFailure &&
          ['not_found', 'invalid_request'].includes(error.code)
        )
          setView({ status: 'missing' });
        else setView({ status: 'error' });
      },
    );
    return () => {
      active = false;
    };
  }, [api, levelId, expire]);

  if (view.status === 'loading') {
    return (
      <p className="text-child" role="status">
        關卡準備中…
      </p>
    );
  }
  if (view.status !== 'ready') {
    const message = {
      locked: '這一關需要家長開通，先玩其他關卡吧。',
      missing: '找不到這一關。',
      error: '關卡暫時打不開，請稍後再試。',
    }[view.status];
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-child" role="alert">
          {message}
        </p>
        <Button size="parent" onClick={toMap}>
          回地圖
        </Button>
      </div>
    );
  }
  return (
    <PlayLevel
      key={view.session.sessionId}
      session={view.session}
      api={api}
      onExpired={expire}
      onExit={toMap}
      onCompleted={(result) => {
        const state: ResultState = { levelId, result };
        void navigate('/play/result', { replace: true, state });
      }}
    />
  );
}

export default LevelRoute;
