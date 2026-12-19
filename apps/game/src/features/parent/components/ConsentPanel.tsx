import { CONSENT_POLICY_VERSION } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useId, useState } from 'react';
import { Link } from 'react-router';

export interface ConsentPanelProps {
  onAccept: () => Promise<void>;
}

/** Parent consent before any child profile exists (F02, SECURITY-PRIVACY). Draft text. */
export function ConsentPanel({ onAccept }: ConsentPanelProps) {
  const id = useId();
  const [checked, setChecked] = useState(false);
  const [declined, setDeclined] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (declined) {
    return (
      <section className="flex flex-col items-center gap-4" aria-labelledby={`${id}-declined`}>
        <h2 id={`${id}-declined`} className="text-2xl font-bold">
          未同意，無法建立兒童檔案
        </h2>
        <p className="text-parent">你仍可以使用免費試玩；之後想建立檔案時再回來同意即可。</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/demo" className={buttonClasses({ size: 'parent' })}>
            前往試玩
          </Link>
          <Button variant="secondary" size="parent" onClick={() => setDeclined(false)}>
            重新閱讀說明
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 text-left" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-2xl font-bold">
        家長同意
      </h2>
      <p className="text-parent">建立兒童檔案前，請先閱讀我們如何處理孩子的資料：</p>
      <ul className="text-parent list-disc pl-6">
        <li>只收集孩子的暱稱、年級與必要的學習紀錄。</li>
        <li>不收集生日、學校、定位或聲音，也不使用廣告追蹤。</li>
        <li>孩子不需要電子信箱，所有帳號設定由家長管理。</li>
        <li>你可以申請匯出或刪除家庭資料。</li>
      </ul>
      <p className="text-parent">版本：{CONSENT_POLICY_VERSION}（草稿，待法律審查）</p>
      <label className="flex min-h-touch items-center gap-3 text-parent">
        <input
          type="checkbox"
          className="size-6"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
        />
        我是孩子的家長或監護人，已閱讀並同意上述說明。
      </label>
      <div className="flex flex-wrap gap-3">
        <Button
          size="parent"
          disabled={!checked || busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            onAccept().catch(() => {
              setError('目前無法完成，請稍後再試。');
              setBusy(false);
            });
          }}
        >
          同意並繼續
        </Button>
        <Button variant="secondary" size="parent" onClick={() => setDeclined(true)}>
          不同意
        </Button>
      </div>
      <p role="alert" className="text-parent font-bold">
        {error ?? ''}
      </p>
    </section>
  );
}
