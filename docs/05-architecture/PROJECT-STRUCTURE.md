# 專案目錄規範
v0.4｜架構基準｜待 T00 驗證

採 pnpm workspace + TypeScript strict。以下為目標結構，不要求 T00 建立尚未使用的空目錄；不得自行新增平行架構。

```text
learnquest/
├── apps/
│   ├── marketing/        # Next.js App Router
│   ├── game/             # Vite React、兒童及家長中心
│   └── admin/            # Vite React、教材管理
├── packages/
│   ├── contracts/        # 公開 DTO、Zod、事件契約
│   ├── game-core/        # 可重用 Phaser 邏輯
│   ├── learning/         # 純學習領域函式
│   └── ui/               # 共用 React 元件與 CSS
├── contracts/            # JSON Schema、OpenAPI
├── content/fixtures/     # 測試教材及私有判分 fixture
├── supabase/
│   ├── migrations/
│   ├── functions/
│   ├── tests/
│   ├── config.toml
│   └── seed.sql
├── tests/{integration,e2e}/
├── docs/
├── .github/workflows/ci.yml
├── .gitignore
├── .env.example
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── tsconfig.base.json
├── AGENTS.md
└── README.md
```

## 共用套件內部
```text
packages/contracts/src/{api,content,events,index.ts}
packages/game-core/src/{entities,systems,interactions,animations,events,index.ts}
packages/learning/src/{scoring,mastery,recommendation,index.ts}
packages/ui/components/{Button,Dialog,Card,Progress,Feedback}/
packages/ui/styles/{index,tokens,theme,typography,animations,utilities}.css
```
各 package 有 package.json、tsconfig.json、公開 exports；測試與來源同置 *.test.ts(x)。跨應用整合測試放根 tests。content schema 是教材契約來源，Zod 與 JSON Schema 必須有一致性測試；不得各自擴充。正式教材由後台發布，fixture 不進正式 bundle（明確公開試玩資料除外，須另建白名單）。

## 命名與設定
目錄 kebab-case；React 元件 PascalCase.tsx；一般模組 kebab-case.ts；hook useXxx.ts；測試 *.test.ts(x)、E2E *.spec.ts。套件名稱 @learnquest/contracts、@learnquest/game-core、@learnquest/learning、@learnquest/ui；app 內 @/ 指向 src（marketing 亦採 src）。跨 package 只用公開 exports，不使用相對路徑穿越。各 app 自有 .env.example，實際 .env.local 不提交。根 scripts dev/lint/typecheck/test/build/test:e2e；T00 鎖定 Node、pnpm、依賴版本並驗證乾淨 checkout。
