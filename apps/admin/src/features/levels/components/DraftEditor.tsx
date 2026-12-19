import { loadLevelWithScoring, type SaveDraftRequest } from '@learnquest/contracts';
import { Button } from '@learnquest/ui';
import { useId, useState, type FormEvent } from 'react';

export interface DraftEditorProps {
  title: string;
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

/**
 * JSON editor for the public content and the private scoring. The same release validation the
 * server runs (schema, semantics, answer reachability) runs here first, with readable issues.
 */
export function DraftEditor({
  title,
  initialPublic,
  initialScoring,
  versionId,
  onSave,
  onCancel,
}: DraftEditorProps) {
  const id = useId();
  const [publicText, setPublicText] = useState(pretty(initialPublic));
  const [scoringText, setScoringText] = useState(pretty(initialScoring));
  const [issues, setIssues] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const publicPayload = parse(publicText);
    const privateScoring = parse(scoringText);
    if (!publicPayload.ok || !privateScoring.ok) {
      setIssues([!publicPayload.ok ? '教材內容不是有效的 JSON。' : '判分規則不是有效的 JSON。']);
      return;
    }
    const loaded = loadLevelWithScoring(publicPayload.value, privateScoring.value);
    if (!loaded.ok) {
      setIssues(loaded.issues.map((issue) => `${issue.path || '（根）'}：${issue.message}`));
      return;
    }
    setBusy(true);
    setIssues([]);
    try {
      await onSave({
        ...(versionId ? { versionId } : {}),
        publicPayload: publicPayload.value,
        privateScoring: privateScoring.value,
      });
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
      <h3 id={`${id}-title`} className="text-parent font-bold">
        {title}
      </h3>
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
