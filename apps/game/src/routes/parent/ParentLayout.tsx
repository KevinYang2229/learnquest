import type { ReactNode } from 'react';

export function ParentLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center gap-6 px-4 py-8 text-center">
      <h1 className="text-3xl font-bold text-brand">{title}</h1>
      {children}
    </main>
  );
}

export function NotConfigured() {
  return <p className="text-parent">家長功能尚未設定，請稍後再試。</p>;
}
