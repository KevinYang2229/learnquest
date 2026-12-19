import type { CompleteSessionResponse } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';

export interface RewardResultProps {
  result: CompleteSessionResponse;
  onReplay: () => void;
  onMap: () => void;
}

/**
 * Level result (F06): stars come only from the server and only for the first completion.
 * Replays are celebrated too, without a reward and without pressure.
 */
export function RewardResult({ result, onReplay, onMap }: RewardResultProps) {
  return (
    <section
      aria-labelledby="result-title"
      className="flex w-full max-w-2xl flex-col items-center gap-4 rounded-xl bg-white p-6"
    >
      <h1 id="result-title" className="text-3xl font-bold text-success">
        關卡完成！
      </h1>
      {result.firstCompletion ? (
        <p className="text-child font-bold" data-testid="stars-awarded">
          第一次完成，得到 ⭐ {result.starsAwarded} 顆星！
        </p>
      ) : (
        <p className="text-child" data-testid="replay-note">
          又完成一次了，練習得很棒！星星只在第一次完成時獲得。
        </p>
      )}
      <p className="text-child" data-testid="result-total">
        我的星星：{result.totalStars}
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Button onClick={onMap}>回地圖</Button>
        <Button variant="secondary" onClick={onReplay}>
          再玩一次
        </Button>
      </div>
    </section>
  );
}
