import {
  MASTERY_MIN_CORRECT,
  MASTERY_SAMPLE_SIZE,
  type ChildReportResponse,
  type SkillReport,
} from '@learnquest/contracts';

/** Parent-facing names (LDD skill codes). Unknown codes fall back to the code itself. */
const SKILL_NAMES: Record<string, string> = {
  add_compare: '加減與比較',
  multiply_groups: '乘法（幾個一組）',
  division_equal_groups: '除法（平均分配）',
  two_step: '兩步驟問題',
};

const STATUS_LABEL: Record<SkillReport['status'], string> = {
  insufficient: '資料不足',
  practicing: '練習中',
  initial_mastery: '初步掌握',
};

// Complete static class maps (ADR-009): no dynamic utility concatenation.
const STATUS_CLASS: Record<SkillReport['status'], string> = {
  insufficient: 'rounded-full border-2 border-ink/40 px-3 py-1 text-parent font-bold text-ink',
  practicing: 'rounded-full border-2 border-brand px-3 py-1 text-parent font-bold text-brand',
  initial_mastery: 'rounded-full bg-success px-3 py-1 text-parent font-bold text-white',
};

const ERROR_TAG_LABEL = {
  quantity: '數量',
  relation: '數量關係',
  operation: '運算',
  unknown: '其他',
} as const;

const dateFormat = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

function statusDetail(skill: SkillReport): string {
  const { size, correct, contexts } = skill.sample;
  if (skill.status === 'insufficient') {
    return `未用提示的首次作答目前 ${size} 題，滿 ${MASTERY_SAMPLE_SIZE} 題才會判斷。`;
  }
  return `最近 ${size} 題未用提示的首次作答答對 ${correct} 題，涵蓋 ${contexts} 種題型。`;
}

function SkillCard({ skill }: { skill: SkillReport }) {
  const name = SKILL_NAMES[skill.skill] ?? skill.skill;
  const tags = (Object.keys(ERROR_TAG_LABEL) as (keyof typeof ERROR_TAG_LABEL)[]).filter(
    (tag) => skill.errorTags[tag] > 0,
  );
  return (
    <li
      className="flex flex-col gap-3 rounded-xl bg-white p-4 text-parent"
      data-testid="skill-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{name}</h3>
        <span className={STATUS_CLASS[skill.status]} data-testid="skill-status">
          {STATUS_LABEL[skill.status]}
        </span>
      </div>
      <p>{statusDetail(skill)}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
        <div>
          <dt>首次作答</dt>
          <dd className="font-bold">{skill.firstAttempts.total} 題</dd>
        </div>
        <div>
          <dt>首次答對</dt>
          <dd className="font-bold">{skill.firstAttempts.correct} 題</dd>
        </div>
        <div>
          <dt>用了提示</dt>
          <dd className="font-bold" data-testid="skill-with-hints">
            {skill.firstAttempts.withHints} 題
          </dd>
        </div>
        <div>
          <dt>再試練習</dt>
          <dd className="font-bold">{skill.retries} 次</dd>
        </div>
      </dl>
      {tags.length > 0 ? (
        <p>
          常見卡關：
          {tags.map((tag) => `${ERROR_TAG_LABEL[tag]} ${skill.errorTags[tag]} 次`).join('、')}
          （僅供觀察參考）
        </p>
      ) : null}
    </li>
  );
}

/** F05 report: practice is shown apart from the mastery observation; never a diagnosis. */
export function ChildReport({ report }: { report: ChildReportResponse }) {
  const { practice } = report;
  return (
    <section className="flex w-full flex-col gap-6 text-left" aria-labelledby="report-practice">
      <p className="text-parent">
        期間：{dateFormat.format(new Date(report.from))}–{dateFormat.format(new Date(report.to))}
      </p>
      <div className="flex flex-col gap-3 rounded-xl bg-white p-4 text-parent">
        <h2 id="report-practice" className="text-2xl font-bold">
          練習紀錄
        </h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4" data-testid="practice">
          <div>
            <dt>開始關卡</dt>
            <dd className="font-bold">{practice.sessionsStarted} 次</dd>
          </div>
          <div>
            <dt>完成關卡</dt>
            <dd className="font-bold">{practice.levelsCompleted} 次</dd>
          </div>
          <div>
            <dt>作答</dt>
            <dd className="font-bold">{practice.attempts} 次</dd>
          </div>
          <div>
            <dt>提示</dt>
            <dd className="font-bold">{practice.hintsUsed} 次</dd>
          </div>
        </dl>
      </div>
      <h2 className="text-2xl font-bold">技能觀察</h2>
      {report.skills.length === 0 ? (
        <p className="text-parent" data-testid="report-empty">
          這段期間還沒有作答紀錄，資料不足以判斷。
        </p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="skill-list">
          {report.skills.map((skill) => (
            <SkillCard key={skill.skill} skill={skill} />
          ))}
        </ul>
      )}
      <p className="text-parent">
        判斷只採用孩子「沒看提示的第一次作答」：最近 {MASTERY_SAMPLE_SIZE} 題中答對至少{' '}
        {MASTERY_MIN_CORRECT}{' '}
        題、且涵蓋兩種以上題型，才標示「初步掌握」。這是學習觀察，不是正式評量或診斷。
      </p>
    </section>
  );
}
