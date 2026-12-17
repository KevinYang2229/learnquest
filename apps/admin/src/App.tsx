import { Button } from '@learnopia/ui';

export function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col gap-6 px-6 py-10">
      <h1 className="text-2xl font-bold text-ink">Learnopia 教材後台</h1>
      <p className="text-parent">教材草稿、審核與發布（T00 樣式驗證頁）</p>
      <div className="flex flex-wrap gap-4">
        <Button data-testid="primary-button" size="parent">
          新增教材草稿
        </Button>
      </div>
    </main>
  );
}
