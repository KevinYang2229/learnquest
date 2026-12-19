# LearnQuest — AI coding agent instructions
先讀 README、MVP-SCOPE、PRD、DECISIONS，再讀任務對應規格。既有建議書為背景；本套 v0.6 契約優先，遇到衝突停止並記錄 ADR，不自行擴大範圍。
- 每次只做一個 backlog ID；先列變更檔案、驗收與測試，完成後回報實際執行結果及未完成事項。
- TypeScript strict；pnpm workspace；不得使用 any 逃避型別；Zod 驗證外部輸入；不得將秘密或真實兒童資料寫入 repo。
- Game core 不得直接呼叫 DB、Auth、金流；learning 為純函式；contracts 不依賴 UI；React 透過 typed events 連接 Phaser。
- 伺服器判分、權益與獎勵；禁止前端直接寫入。所有家庭資源驗證 ownership；禁止關閉 RLS 解決問題。
- 教材與 Scene 分離；AI 草稿不得直接發布；不傳兒童資料給模型。禁止公開聊天、廣告、付費抽獎及強迫連續登入。
- 不自行部署正式環境、執行破壞性 migration 或啟用真實收費。版本鎖定、提交 lockfile；依賴升級須說明。
- DoD：lint/typecheck/unit/build 通過；涉及 UI 加 E2E，涉及權限加跨家庭負向測試；更新文件與 ADR。未執行不得宣稱通過。

## 強制前端樣式規範（ADR-009）
- 所有 React/Next.js/Vite DOM 介面使用 Tailwind CSS v4 + Native CSS；共用元件與 token 放在 packages/ui。不得引入 SCSS/SASS、Bootstrap、Material UI 或 CSS-in-JS 樣式框架。
- 先讀 docs/04-design/DESIGN-SYSTEM.md；禁止任意新增品牌色、重複 token 或在 JSX 拼接動態 utility class。Phaser Canvas/WebGL 不使用 Tailwind 渲染場景。
- T00 必須完成三個 app 的 Tailwind 整合、共用元件掃描與 production build 驗證；UI 任務須驗證觸控、鍵盤、響應式及 reduced motion。Motion 非必要依賴，新增須說明。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md
AI Agent 必須遵守目錄、公開 exports、依賴方向、環境隔離；不得自行建立平行模組。T00 先驗證 workspace 與依賴規則。

## 階段性學習（必讀）
先讀 docs/03-learning/CURRICULUM-ROADMAP.md。P0 僅數學；後續科目須另立項，不自行擴大範圍或修改契約。

## v0.6 必讀
先讀 docs/09-visual/VISUAL-DIRECTION.md、VERTICAL-SLICE.md、VISUAL-ACCEPTANCE.md。T05 後執行 V01；不得跳過人工美術與試玩驗收直接量產。跨平台及部署見 docs/05-architecture/CROSS-PLATFORM-ARCHITECTURE.md、MOBILE-APP-SPECIFICATION.md、CROSS-PLATFORM-BILLING.md 與 docs/08-devops。後續平台不得提前實作。
