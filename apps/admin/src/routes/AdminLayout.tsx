import { Button } from '@learnquest/ui';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { AdminServices } from './admin-services';

export function AdminLayout({
  title,
  services,
  children,
}: {
  title: string;
  services?: AdminServices | null;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-parent text-ink/70">LearnQuest 教材後台</p>
          <h1 className="text-2xl font-bold text-ink">{title}</h1>
        </div>
        {services ? (
          <Button
            variant="secondary"
            size="parent"
            onClick={() => {
              void services.auth.signOut().then(() => navigate('/admin/login', { replace: true }));
            }}
          >
            登出
          </Button>
        ) : null}
      </header>
      {children}
    </main>
  );
}
