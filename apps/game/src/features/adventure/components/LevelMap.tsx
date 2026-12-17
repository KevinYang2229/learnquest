import type { LevelSummary } from '@learnopia/contracts';
import { buttonClasses } from '@learnopia/ui';

export interface LevelMapProps {
  levels: readonly LevelSummary[];
  totalStars: number;
  onSelect: (levelId: string) => void;
}

/**
 * Adventure map (F03): published levels of the child's grade in order, with completion and stars.
 * Premium levels stay locked until entitlements exist (T12); there is no purchase prompt here.
 */
export function LevelMap({ levels, totalStars, onSelect }: LevelMapProps) {
  return (
    <section className="flex w-full flex-col items-center gap-6" aria-labelledby="map-title">
      <h1 id="map-title" className="text-3xl font-bold text-brand">
        冒險地圖
      </h1>
      <p className="text-child" data-testid="total-stars">
        ⭐ 我的星星：{totalStars}
      </p>
      {levels.length === 0 ? (
        <p className="text-child" data-testid="map-empty">
          目前還沒有可以玩的關卡，請晚點再來。
        </p>
      ) : (
        <ol className="grid w-full gap-4 sm:grid-cols-2" aria-label="關卡">
          {levels.map((level, index) => {
            const locked = level.accessTier !== 'free';
            const label = `第 ${index + 1} 關`;
            const status = locked ? '尚未開放' : level.completed ? '已完成' : '還沒完成';
            return (
              <li key={level.levelId}>
                <button
                  type="button"
                  disabled={locked}
                  data-testid={`map-level-${level.levelId}`}
                  aria-label={`${label}，${status}${level.completed ? `，得到 ${level.stars} 顆星` : ''}`}
                  className={`${buttonClasses({ variant: 'secondary' })} w-full flex-col py-4`}
                  onClick={() => onSelect(level.levelId)}
                >
                  <span className="text-child font-bold">{label}</span>
                  <span className="text-parent">
                    {status}
                    {level.completed ? ` · ⭐ ${level.stars}` : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
