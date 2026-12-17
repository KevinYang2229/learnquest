# 系統架構

版本 0.2｜2026-12-17｜待實作與審核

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
