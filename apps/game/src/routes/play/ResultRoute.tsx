import { completeSessionResponseSchema, type CompleteSessionResponse } from '@learnquest/contracts';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { z } from 'zod';
import { RewardResult } from '@/features/rewards/components/RewardResult';

export interface ResultState {
  levelId: string;
  result: CompleteSessionResponse;
}

const resultStateSchema = z.object({ levelId: z.string(), result: completeSessionResponseSchema });

/** /play/result: shown once after completing a level; a reload goes back to the map. */
export function ResultRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const parsed = resultStateSchema.safeParse(location.state as unknown);
  if (!parsed.success) return <Navigate to="/play/map" replace />;
  const { levelId, result } = parsed.data;
  return (
    <RewardResult
      result={result}
      onMap={() => void navigate('/play/map')}
      onReplay={() => void navigate(`/play/level/${encodeURIComponent(levelId)}`)}
    />
  );
}

export default ResultRoute;
