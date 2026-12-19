import type { LevelListResponse } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { LevelMap } from '@/features/adventure/components/LevelMap';
import { ApiFailure } from '@/services/api/client';
import { usePlay } from './play-context';

type View =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; map: LevelListResponse };

export function MapRoute() {
  const { api, expire } = usePlay();
  const navigate = useNavigate();
  const [view, setView] = useState<View>({ status: 'loading' });

  const fetchView = useCallback(
    (): Promise<View | null> =>
      api.levels().then(
        (map): View => ({ status: 'ready', map }),
        (error: unknown) => {
          if (error instanceof ApiFailure && error.unauthenticated) {
            expire();
            return null;
          }
          return { status: 'error' };
        },
      ),
    [api, expire],
  );

  useEffect(() => {
    let active = true;
    void fetchView().then((next) => {
      if (active && next) setView(next);
    });
    return () => {
      active = false;
    };
  }, [fetchView]);

  if (view.status === 'loading') {
    return (
      <p className="text-child" role="status">
        地圖載入中…
      </p>
    );
  }
  if (view.status === 'error') {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="text-child" role="alert">
          地圖暫時打不開。
        </p>
        <Button
          size="parent"
          onClick={() => {
            setView({ status: 'loading' });
            void fetchView().then((next) => next && setView(next));
          }}
        >
          重試
        </Button>
      </div>
    );
  }
  return (
    <LevelMap
      levels={view.map.levels}
      totalStars={view.map.totalStars}
      onSelect={(levelId) => void navigate(`/play/level/${encodeURIComponent(levelId)}`)}
    />
  );
}

export default MapRoute;
