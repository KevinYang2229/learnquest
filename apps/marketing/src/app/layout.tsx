import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@/styles/index.css';

export const metadata: Metadata = {
  title: 'LearnQuest｜兒童數學冒險',
  description: '小二、小三數學文字題互動冒險。',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body>{children}</body>
    </html>
  );
}
