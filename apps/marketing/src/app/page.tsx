import { buttonClasses } from '@learnquest/ui';
import { demoUrl } from '@/config/env';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col items-center justify-center gap-6 px-6 text-center">
      <h1 className="text-4xl font-bold text-brand">LearnQuest</h1>
      <p className="text-child">陪孩子在冒險中練習數學文字題。</p>
      <a href={demoUrl} data-testid="primary-button" className={buttonClasses()}>
        免費試玩
      </a>
    </main>
  );
}
