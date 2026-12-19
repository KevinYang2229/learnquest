import type { AdminLevelDetailResponse, AdminVersion, StaffRole } from '@learnquest/contracts';
import { Button, buttonClasses } from '@learnquest/ui';
import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { DraftEditor } from '@/features/levels/components/DraftEditor';
import { LevelSettingsForm } from '@/features/levels/components/LevelSettingsForm';
import { VersionCard, type VersionActions } from '@/features/levels/components/VersionCard';
import { AdminLayout } from './AdminLayout';
import { useAdminServices, type AdminServices } from './admin-services';
import { StaffGate } from './StaffGate';

type Editing = {
  title: string;
  publicPayload: unknown;
  privateScoring: unknown;
  versionId?: string;
};

const backLinkClass = buttonClasses({ variant: 'secondary', size: 'parent' });

function skeleton(detail: AdminLevelDetailResponse): Omit<Editing, 'title'> {
  const latest = detail.versions[0];
  if (latest) return { publicPayload: latest.publicPayload, privateScoring: latest.privateScoring };
  const { slug, grade } = detail.level;
  return {
    publicPayload: { schemaVersion: 1, levelId: slug, grade, tasks: [] },
    privateScoring: { levelId: slug, rules: {} },
  };
}

function Level({
  services,
  roles,
  levelId,
}: {
  services: AdminServices;
  roles: StaffRole[];
  levelId: string;
}) {
  const [detail, setDetail] = useState<AdminLevelDetailResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(
    () =>
      services.api.getLevel(levelId).then(
        (next) => {
          setDetail(next);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [services, levelId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  if (failed) {
    return (
      <p role="alert" className="text-parent">
        找不到這個關卡，或目前無法連線。
      </p>
    );
  }
  if (!detail) {
    return (
      <p role="status" className="text-parent">
        載入中…
      </p>
    );
  }

  const after = (action: Promise<unknown>) => action.then(load).then(() => undefined);
  const actions: VersionActions = {
    preview: (input) => services.api.preview(levelId, input),
    edit: (v: AdminVersion) =>
      setEditing({
        title: `編輯第 ${v.version} 版草稿`,
        publicPayload: v.publicPayload,
        privateScoring: v.privateScoring,
        versionId: v.versionId,
      }),
    copy: (v) =>
      setEditing({
        title: `以第 ${v.version} 版建立新草稿`,
        publicPayload: v.publicPayload,
        privateScoring: v.privateScoring,
      }),
    submit: (v) => after(services.api.submit(v.versionId)),
    reject: (v, note) => after(services.api.reject(v.versionId, note)),
    publish: (v) => after(services.api.publish(levelId, v.versionId)),
    archive: (v) => after(services.api.archive(v.versionId)),
  };

  const { level } = detail;
  return (
    <>
      <p className="text-parent" data-testid="level-summary">
        {level.slug}｜{level.grade === 2 ? '小二' : '小三'}｜
        {level.accessTier === 'free' ? '免費' : '訂閱'}｜
        {level.publishedVersion === null ? '未發布' : `上線中：第 ${level.publishedVersion} 版`}
      </p>
      {roles.includes('editor') ? (
        <LevelSettingsForm
          key={`${level.grade}-${level.accessTier}-${level.inReview}-${level.publishedVersion ?? 0}`}
          level={level}
          onSave={async (input) => {
            await services.api.updateSettings(levelId, input);
            await load();
          }}
        />
      ) : null}
      {roles.includes('editor') && !editing ? (
        <div>
          <Button
            size="parent"
            onClick={() => setEditing({ title: '新增草稿', ...skeleton(detail) })}
          >
            新增草稿
          </Button>
        </div>
      ) : null}
      {editing ? (
        <DraftEditor
          key={`${editing.title}-${editing.versionId ?? 'new'}`}
          title={editing.title}
          level={{ slug: level.slug, grade: level.grade }}
          initialPublic={editing.publicPayload}
          initialScoring={editing.privateScoring}
          {...(editing.versionId ? { versionId: editing.versionId } : {})}
          onCancel={() => setEditing(null)}
          onSave={async (input) => {
            await services.api.saveDraft(levelId, input);
            setEditing(null);
            await load();
          }}
        />
      ) : null}
      {detail.versions.length === 0 ? (
        <p className="text-parent" data-testid="versions-empty">
          還沒有任何版本。
        </p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label="版本">
          {detail.versions.map((version) => (
            <VersionCard
              key={version.versionId}
              version={version}
              roles={roles}
              actions={actions}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** /admin/levels/:levelId: draft, review, publish and archive one level's versions (F08). */
export function LevelRoute() {
  const services = useAdminServices();
  const { levelId = '' } = useParams();
  return (
    <AdminLayout title="關卡版本" services={services}>
      <div>
        <Link to="/admin/levels" className={backLinkClass}>
          回教材管理
        </Link>
      </div>
      {services ? (
        <StaffGate services={services}>
          {(roles) => <Level services={services} roles={roles} levelId={levelId} />}
        </StaffGate>
      ) : (
        <Navigate to="/admin/login" replace />
      )}
    </AdminLayout>
  );
}

export default LevelRoute;
