import type { Level } from '@learnquest/contracts';

const TYPE = { distribute: '平均分配', compare: '比較', order: '排序' } as const;

/** What children will see, task by task: reviewers read this instead of raw JSON. */
export function ContentPreview({ level }: { level: Level }) {
  return (
    <ol className="flex flex-col gap-2" data-testid="content-preview">
      {level.tasks.map((task) => (
        <li key={task.id} className="rounded-lg border border-ink/15 p-3 text-parent">
          <p className="font-bold">
            {task.id}｜{TYPE[task.type]}｜{task.skill}
          </p>
          <p>{task.prompt}</p>
          {task.hints.length > 0 ? (
            <p className="text-ink/80">提示：{task.hints.join(' → ')}</p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
