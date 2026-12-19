import type { AdminLevelSummary } from '@learnquest/contracts';
import { Link } from 'react-router';

const GRADE = { 2: '小二', 3: '小三' } as const;
const TIER = { free: '免費', premium: '訂閱' } as const;

export function LevelTable({ levels }: { levels: readonly AdminLevelSummary[] }) {
  if (levels.length === 0) {
    return (
      <p className="text-parent" data-testid="levels-empty">
        還沒有關卡。
      </p>
    );
  }
  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left text-parent">
        <thead>
          <tr className="border-b-2 border-ink/20">
            <th scope="col" className="p-2">
              關卡
            </th>
            <th scope="col" className="p-2">
              年級
            </th>
            <th scope="col" className="p-2">
              方案
            </th>
            <th scope="col" className="p-2">
              上線版本
            </th>
            <th scope="col" className="p-2">
              待審核
            </th>
            <th scope="col" className="p-2">
              草稿
            </th>
          </tr>
        </thead>
        <tbody>
          {levels.map((level) => (
            <tr key={level.levelId} className="border-b border-ink/10" data-testid="level-row">
              <td className="p-2">
                <Link
                  to={`/admin/levels/${level.levelId}`}
                  className="font-bold text-brand underline underline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
                >
                  {level.slug}
                </Link>
              </td>
              <td className="p-2">{GRADE[level.grade]}</td>
              <td className="p-2">{TIER[level.accessTier]}</td>
              <td className="p-2">
                {level.publishedVersion === null ? '未發布' : `v${level.publishedVersion}`}
              </td>
              <td className="p-2">{level.inReview}</td>
              <td className="p-2">{level.drafts}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
