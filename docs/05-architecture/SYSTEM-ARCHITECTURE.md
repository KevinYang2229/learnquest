# 系統架構

版本 0.4｜2026-12-17｜待實作與審核

參閱 diagrams/architecture.svg。Next.js marketing、Vite game（含家長中心）、Vite admin；Supabase Auth、Edge Functions、Postgres、Storage。API Gateway 為邏輯入口，非另建服務。
```mermaid
flowchart TD
 A[React / Phaser] --> B[Edge Functions API]
 C[Admin] --> B
 B --> D[Learning pure functions]
 B --> E[(Postgres / RLS)]
 A --> F[Storage CDN]
 G[Payment provider] --> B
```
packages/contracts 不依賴其他 package；game-core 與 learning 依賴 contracts；apps 組裝；服務端負責權益與交易。

DOM 樣式層：三個 app → packages/ui（React components + Tailwind CSS v4 + Native CSS tokens）；Phaser 使用獨立 Canvas/WebGL 渲染，透過 typed events 與 React overlay 溝通。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md
