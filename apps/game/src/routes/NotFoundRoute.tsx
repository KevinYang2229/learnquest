import { buttonClasses } from '@learnquest/ui';
import { Link } from 'react-router';

export function NotFoundRoute() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col items-center justify-center gap-6 px-4 py-8 text-center">
      <h1 className="text-3xl font-bold text-brand">找不到這一頁</h1>
      <Link to="/demo" className={buttonClasses()}>
        回到試玩
      </Link>
    </main>
  );
}
