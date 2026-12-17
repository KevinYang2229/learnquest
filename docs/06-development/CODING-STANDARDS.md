# 程式規範

版本 0.4｜2026-12-17｜待實作與審核

strict TS、ESLint、Prettier、pnpm lockfile；UI 不含判分規則；純函式測試；Zod 邊界驗證；禁止 any、硬編碼 secret、跨 package 深層 import。API 錯誤統一；SQL migration 不修改已部署歷史。PR 描述任務 ID、測試結果、風險、畫面（如適用）。

## CSS 規範
使用 Tailwind v4 靜態 utilities；重複 UI 抽成 React 元件，品牌值使用共用 token，特殊樣式才用 Native CSS。禁止新增 SCSS、Bootstrap、MUI、CSS-in-JS；避免全域選擇器、任意 !important、硬編碼品牌色及動態 class 拼接。例外須註明原因並更新 ADR。UI PR 附響應式畫面與 production build 驗證。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md
