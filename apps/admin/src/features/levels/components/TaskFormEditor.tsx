import type { TaskType } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId } from 'react';
import {
  answerSummary,
  newTask,
  SKILLS,
  TYPE_LABELS,
  type FormTask,
} from '@/features/levels/model/task-form';

export interface TaskFormEditorProps {
  tasks: FormTask[];
  onChange: (tasks: FormTask[]) => void;
}

const fieldClass = 'rounded-lg border border-ink/30 p-3 text-parent';
const labelClass = 'flex flex-col gap-1 text-parent';
const choiceClass = 'flex min-h-touch items-center gap-2 text-parent';

interface TaskFieldsProps {
  task: FormTask;
  index: number;
  count: number;
  onChange: (task: FormTask) => void;
  onMove: (offset: -1 | 1) => void;
  onRemove: () => void;
}

function TaskFields({ task, index, count, onChange, onMove, onRemove }: TaskFieldsProps) {
  const id = useId();
  const set = (patch: Partial<FormTask>) => onChange({ ...task, ...patch });
  const answer = answerSummary(task);
  const legend = `第 ${index + 1} 題`;
  const knownSkill = SKILLS.some((skill) => skill.code === task.skill);

  return (
    <fieldset
      className="flex flex-col gap-3 rounded-xl border border-ink/15 p-4"
      data-testid={`task-form-${index + 1}`}
    >
      <legend className="px-1 text-parent font-bold">{legend}</legend>
      <div className="flex flex-wrap gap-3">
        <label className={labelClass}>
          題型
          <select
            className={fieldClass}
            value={task.type}
            onChange={(e) => set({ type: e.target.value as TaskType })}
          >
            {(Object.keys(TYPE_LABELS) as TaskType[]).map((type) => (
              <option key={type} value={type}>
                {TYPE_LABELS[type]}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          技能
          <select
            className={fieldClass}
            value={task.skill}
            onChange={(e) => set({ skill: e.target.value })}
          >
            {knownSkill ? null : <option value={task.skill}>{task.skill}（原有代碼）</option>}
            {SKILLS.map((skill) => (
              <option key={skill.code} value={skill.code}>
                {skill.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={labelClass}>
        題目（孩子看到的文字）
        <textarea
          className={fieldClass}
          rows={2}
          value={task.prompt}
          onChange={(e) => set({ prompt: e.target.value })}
        />
      </label>

      {task.type === 'distribute' ? (
        <>
          <div className="flex flex-wrap gap-3">
            <label className={labelClass}>
              物品數量
              <input
                className={fieldClass}
                inputMode="numeric"
                value={task.objects}
                onChange={(e) => set({ objects: e.target.value })}
              />
            </label>
            <label className={labelClass}>
              籃子數
              <input
                className={fieldClass}
                inputMode="numeric"
                value={task.targets}
                onChange={(e) => set({ targets: e.target.value })}
              />
            </label>
          </div>
          <label className={choiceClass}>
            <input
              type="checkbox"
              className="size-5"
              checked={task.customCounts}
              onChange={(e) => set({ customCounts: e.target.checked })}
            />
            答案不是平均分
          </label>
          {task.customCounts ? (
            <label className={labelClass}>
              每籃答案（依序，用逗號分開）
              <input
                className={fieldClass}
                placeholder="例：3, 3, 6"
                value={task.counts}
                onChange={(e) => set({ counts: e.target.value })}
              />
            </label>
          ) : null}
        </>
      ) : (
        <>
          <label className={labelClass}>
            各組數量（依序，用逗號分開）
            <input
              className={fieldClass}
              placeholder="例：5, 3, 8"
              value={task.groups}
              onChange={(e) => set({ groups: e.target.value })}
            />
          </label>
          {task.type === 'compare' ? (
            <fieldset className="flex flex-wrap gap-4">
              <legend className="text-parent">孩子要選</legend>
              <label className={choiceClass}>
                <input
                  type="radio"
                  name={`${id}-pick`}
                  className="size-5"
                  checked={task.pick === 'more'}
                  onChange={() => set({ pick: 'more' })}
                />
                最多的一組
              </label>
              <label className={choiceClass}>
                <input
                  type="radio"
                  name={`${id}-pick`}
                  className="size-5"
                  checked={task.pick === 'fewer'}
                  onChange={() => set({ pick: 'fewer' })}
                />
                最少的一組
              </label>
            </fieldset>
          ) : (
            <fieldset className="flex flex-wrap gap-4">
              <legend className="text-parent">排列方式</legend>
              <label className={choiceClass}>
                <input
                  type="radio"
                  name={`${id}-direction`}
                  className="size-5"
                  checked={task.direction === 'ascending'}
                  onChange={() => set({ direction: 'ascending' })}
                />
                由少到多
              </label>
              <label className={choiceClass}>
                <input
                  type="radio"
                  name={`${id}-direction`}
                  className="size-5"
                  checked={task.direction === 'descending'}
                  onChange={() => set({ direction: 'descending' })}
                />
                由多到少
              </label>
            </fieldset>
          )}
        </>
      )}

      <label className={labelClass}>
        提示（一行一個，依序出現）
        <textarea
          className={fieldClass}
          rows={3}
          value={task.hints}
          onChange={(e) => set({ hints: e.target.value })}
        />
      </label>
      <p className="text-parent text-ink/80" data-testid="task-answer">
        {answer ?? '填好數量後，這裡會顯示標準答案。'}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="secondary"
          size="parent"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          aria-label={`${legend}上移`}
        >
          上移
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="parent"
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          aria-label={`${legend}下移`}
        >
          下移
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="parent"
          onClick={onRemove}
          aria-label={`刪除${legend}`}
        >
          刪除
        </Button>
      </div>
    </fieldset>
  );
}

/** Task-by-task form (ADR-038): authors never write JSON; answers are derived where possible. */
export function TaskFormEditor({ tasks, onChange }: TaskFormEditorProps) {
  const replace = (index: number, next: FormTask) =>
    onChange(tasks.map((task, i) => (i === index ? next : task)));
  const move = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    const current = tasks[index];
    const other = tasks[target];
    if (!current || !other) return;
    const next = [...tasks];
    next[index] = other;
    next[target] = current;
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-4">
      {tasks.length === 0 ? <p className="text-parent">還沒有題目，請按「新增一題」。</p> : null}
      {tasks.map((task, index) => (
        <TaskFields
          key={task.id}
          task={task}
          index={index}
          count={tasks.length}
          onChange={(next) => replace(index, next)}
          onMove={(offset) => move(index, offset)}
          onRemove={() => onChange(tasks.filter((_, i) => i !== index))}
        />
      ))}
      <div>
        <Button
          type="button"
          variant="secondary"
          size="parent"
          onClick={() => onChange([...tasks, newTask(tasks)])}
        >
          新增一題
        </Button>
      </div>
    </div>
  );
}
