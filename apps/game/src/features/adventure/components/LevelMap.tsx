import type { LevelSummary } from '@learnquest/contracts';
import { buttonClasses } from '@learnquest/ui';

export interface LevelMapProps {
  levels: readonly LevelSummary[];
  totalStars: number;
  onSelect: (levelId: string) => void;
}

/**
 * Adventure map (F03): published levels up to the child's grade (lower grades first, ADR-040),
 * with completion and stars.
 * The server decides `locked` from the family's subscription (T12). Child mode never shows a
 * price or a purchase prompt: only that a parent can open the level.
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
            const { locked } = level;
            const label = `第 ${index + 1} 關`;
            const status = locked ? '需要家長開通' : level.completed ? '已完成' : '還沒完成';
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
