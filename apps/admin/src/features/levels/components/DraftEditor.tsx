import { loadLevelWithScoring, type SaveDraftRequest } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';
import { fromDraft, toDraft, type FormTask } from '@/features/levels/model/task-form';
import { TaskFormEditor } from './TaskFormEditor';

export interface DraftEditorProps {
  title: string;
  /** The level the draft belongs to: its slug and grade are written into the content. */
  level: { slug: string; grade: 2 | 3 };
  initialPublic: unknown;
  initialScoring: unknown;
  /** Editing an existing draft of the caller; omitted for a new draft. */
  versionId?: string;
  onSave: (input: SaveDraftRequest) => Promise<void>;
  onCancel: () => void;
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

function parse(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

type Mode = 'form' | 'json';

/**
 * Draft editor (ADR-038). Authors fill in a task-by-task form by default; JSON stays available
 * as an advanced mode. Either way the release validation the server runs (schema, semantics,
 * answer reachability) runs here first, with readable issues.
 */
export function DraftEditor({
  title,
  level,
  initialPublic,
  initialScoring,
  versionId,
  onSave,
  onCancel,
}: DraftEditorProps) {
  const id = useId();
  const initialForm = fromDraft(initialPublic, initialScoring);
  const [mode, setMode] = useState<Mode>(initialForm ? 'form' : 'json');
  const [tasks, setTasks] = useState<FormTask[]>(initialForm ?? []);
  const [publicText, setPublicText] = useState(pretty(initialPublic));
  const [scoringText, setScoringText] = useState(pretty(initialScoring));
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  /** The draft in the current mode, or the issues that stop it. */
  function current():
    { ok: true; value: Omit<SaveDraftRequest, 'versionId'> } | { ok: false; issues: string[] } {
    if (mode === 'form') {
      const built = toDraft(level, tasks);
      if (!built.ok) return built;
      return { ok: true, value: built.draft };
    }
    const publicPayload = parse(publicText);
    const privateScoring = parse(scoringText);
    if (!publicPayload.ok || !privateScoring.ok) {
      return {
        ok: false,
        issues: [!publicPayload.ok ? '教材內容不是有效的 JSON。' : '判分規則不是有效的 JSON。'],
      };
    }
    return {
      ok: true,
      value: { publicPayload: publicPayload.value, privateScoring: privateScoring.value },
    };
  }

  function switchMode() {
    if (mode === 'form' && tasks.length === 0) {
      // Nothing written yet: JSON starts from the level's empty skeleton.
      setPublicText(
        pretty({ schemaVersion: 1, levelId: level.slug, grade: level.grade, tasks: [] }),
      );
      setScoringText(pretty({ levelId: level.slug, rules: {} }));
      setMode('json');
      setIssues([]);
      return;
    }
    const draft = current();
    if (!draft.ok) {
      setIssues(draft.issues);
      return;
    }
    if (mode === 'form') {
      setPublicText(pretty(draft.value.publicPayload));
      setScoringText(pretty(draft.value.privateScoring));
      setMode('json');
      setIssues([]);
      return;
    }
    const form = fromDraft(draft.value.publicPayload, draft.value.privateScoring);
    if (!form) {
      setIssues(['這份 JSON 不完整或格式不符，無法轉成表單。請先修正，或繼續用 JSON 編輯。']);
      return;
    }
    setTasks(form);
    setMode('form');
    setIssues([]);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const draft = current();
    if (!draft.ok) {
      setIssues(draft.issues);
      return;
    }
    const loaded = loadLevelWithScoring(draft.value.publicPayload, draft.value.privateScoring);
    if (!loaded.ok) {
      setIssues(loaded.issues.map((issue) => `${issue.path || '（根）'}：${issue.message}`));
      return;
    }
    setBusy(true);
    setIssues([]);
    try {
      await onSave({ ...(versionId ? { versionId } : {}), ...draft.value });
    } catch {
      setIssues(['無法儲存：內容需與關卡代號、年級一致，或目前無法連線。']);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex w-full flex-col gap-3 rounded-xl bg-white p-4 text-left"
      onSubmit={(e) => void submit(e)}
      aria-labelledby={`${id}-title`}
      noValidate
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={`${id}-title`} className="text-parent font-bold">
          {title}
        </h3>
        <Button type="button" variant="secondary" size="parent" onClick={switchMode}>
          {mode === 'form' ? '改用 JSON 編輯' : '改用表單編輯'}
        </Button>
      </div>
      {mode === 'form' ? (
        <TaskFormEditor tasks={tasks} onChange={setTasks} />
      ) : (
        <>
          <label htmlFor={`${id}-public`} className="text-parent">
            教材內容（公開，JSON）
          </label>
          <textarea
            id={`${id}-public`}
            value={publicText}
            onChange={(e) => setPublicText(e.target.value)}
            rows={14}
            spellCheck={false}
            className="rounded-lg border border-ink/30 p-3 font-mono text-sm"
          />
          <label htmlFor={`${id}-scoring`} className="text-parent">
            判分規則（只存伺服器，JSON）
          </label>
          <textarea
            id={`${id}-scoring`}
            value={scoringText}
            onChange={(e) => setScoringText(e.target.value)}
            rows={6}
            spellCheck={false}
            className="rounded-lg border border-ink/30 p-3 font-mono text-sm"
          />
        </>
      )}
      <div role="alert" className="text-parent" data-testid="draft-issues">
        {issues.length > 0 ? (
          <ul className="list-disc pl-6 font-bold">
            {issues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="parent" disabled={busy}>
          儲存草稿
        </Button>
        <Button type="button" variant="secondary" size="parent" onClick={onCancel}>
          取消
        </Button>
      </div>
    </form>
  );
}
