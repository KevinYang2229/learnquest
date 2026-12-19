# LearnQuest Development Kit
兒童互動數學冒險，Web 優先。T00–T10、T12 已實作 pnpm workspace、教材契約、Phaser bridge、三種互動模板（佔位圖形）、純判分與提示、訪客試玩（/demo）、家長登入與兒童檔案（RLS）、session／作答／提示 Edge API（去重與版本固定）、兒童模式地圖與首次完成獎勵（重玩不重複發獎）、家長學習報告（資料不足標示與提示排除）、教材審核後台（未審核不可發布）、金流 sandbox 與權益（不會實際扣款）；其餘任務待實作。
## 開始
1. 將本目錄內容放到 repository 根目錄。
2. AI Agent 先讀 AGENTS.md、docs/01-product/MVP-SCOPE.md、docs/05-architecture/DECISIONS.md。
3. 依 docs/07-management/DEVELOPMENT-BACKLOG.md 從 T00 開始。初始化後才可執行 pnpm install、pnpm dev、pnpm lint、pnpm typecheck、pnpm test、pnpm build、pnpm test:e2e（由 T00 建立 scripts）。
4. 使用 Supabase CLI 本機環境與假資料；金流使用 sandbox。
## 文件索引
- 01-product：需求與範圍、商業背景
- 02-game：玩法、引擎、美術
- 03-learning：學習與教材契約
- 04-design：頁面、流程、UI
- 05-architecture：架構、資料、API、隱私、ADR
- 06-development：開發與測試
- 07-management：任務與里程碑
- contracts：JSON Schema、OpenAPI；content/fixtures：未審核示例，僅測試
市場缺口、付費、教材成效尚未驗證；正式上線須通過家長測試、教師及隱私審查。

## 前端樣式基準（v0.4）
React + TypeScript + Tailwind CSS v4 + Native CSS；Phaser 負責遊戲場景。樣式入口與整合範例見 [DESIGN-SYSTEM](docs/04-design/DESIGN-SYSTEM.md)，決策見 ADR-009。此版僅更新規格，未安裝依賴或執行應用程式。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md

## 階段性學習（v0.5）
多科目平台，P0 數學、P1 國語閱讀理解、P2 英文與邏輯、P3 自然與生活知識。詳見 docs/03-learning/CURRICULUM-ROADMAP.md；後續階段非 MVP。

## v0.6 新增
09-visual：視覺、世界、角色、動畫、特效、音效、素材與垂直切片驗收。08-devops：部署選型與 CI/CD。05-architecture 新增跨平台、App 與付費規格。所有新增內容為規格，未實作或實測。

## 本機開發
需求：Node 24.14.0（見 .nvmrc）、pnpm 10.33.0。
```bash
pnpm install --frozen-lockfile
pnpm dev          # marketing :3200、game :5273（/demo 試玩、/play 兒童模式、/__templates 模板預覽）、admin :5274
pnpm lint         # ESLint + 依賴邊界／循環檢查 + Prettier
pnpm typecheck
pnpm test         # Vitest（unit + integration）
pnpm build        # 三 app production build
pnpm exec playwright install chromium   # 首次
pnpm test:e2e     # 需先 pnpm build；預覽埠 3100/4173/4174/4175
pnpm test:rls     # RLS 整合測試，連 .env.local 指定的 Supabase dev project
pnpm test:api     # Edge API 整合測試（真實 adapter），同樣只連 dev project
pnpm --filter @learnquest/edge build   # 打包 Edge Function 至 supabase/functions/dist
node scripts/deploy-staging.mjs        # V01 試玩部署至 Cloudflare Pages 預覽分支（需 Access 保護，ADR-029）
```
各 app 的環境變數範例在 apps/*/.env.example；根目錄 .env.example 列出 RLS 測試所需的 SUPABASE_*（只用 dev project）。實際 .env.local 不提交。版本與工具選型見 ADR-014。CI 的真後端測試需要 GitHub Environment `dev`（variables `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`，secret `SUPABASE_SECRET_KEY`），見 ADR-027。
