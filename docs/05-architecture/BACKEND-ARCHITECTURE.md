# 後端架構
v0.4｜Supabase 模組化單體｜待實作

```text
supabase/
  migrations/               # 時序 SQL、RLS、交易 RPC
  functions/
    api/index.ts             # /v1 路由入口
    billing-webhook/index.ts # 獨立外部回呼入口
    _shared/
      auth/                  # JWT、scoped token、角色及 ownership
      http/                  # CORS、錯誤、requestId、限流
      db/                    # user/service client factory
      modules/
        families/
        content/
        sessions/
        learning/
        rewards/
        billing/
        privacy/
        admin/
  tests/                     # SQL/RLS/交易負向測試
  config.toml
  seed.sql
```
每個 module 按需分 handler.ts、service.ts、repository.ts、schema.ts；handler 驗證輸入與身分，service 執行用例，repository 封裝 SQL/RPC。交易跨表由 PostgreSQL RPC 完成，禁止多個非原子 HTTP 寫入代替交易。API Gateway 是邏輯入口，部署映射 /v1 至 Edge Function api；webhook 外部 URL 可獨立，須與 OpenAPI、供應商設定同步。Deno Edge runtime 使用 workspace 共用純函式與契約；T00/T07 驗證 bundling/import map，不得複製判分實作規避相容問題。

## 請求流程
1. 解析 requestId、CORS、限流與 JSON/Zod；驗證 Bearer token 簽章、期限、用途。
2. 家長以 Supabase Auth 驗證；兒童短效 token 驗證 child/family/session scope，不能取得家長 JWT；管理員角色由伺服器可信資料判斷。
3. 檢查 ownership、權益、版本及操作狀態，再進入 service；一般查詢優先使用使用者身分與 RLS。service role 僅伺服器特定操作，仍須顯式授權；禁止傳給前端。
4. 作答與提示事件去重；完成關卡以交易鎖 session、驗證必要任務、更新熟練度與首次獎勵；同事件不同 payload 回 409。公開回應只傳白名單欄位。
5. 統一錯誤 {code,message,requestId}；日誌不含 token、完整兒童作答或私有規則。

## 環境變數
| 範圍 | 名稱（初始約定） | 說明 |
|---|---|---|
| marketing | NEXT_PUBLIC_GAME_URL | 公開遊戲 origin |
| game/admin | VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_API_BASE_URL | 公開設定；非 service role |
| Edge | SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY | 由部署環境注入，service key 保密 |
| Edge | CHILD_TOKEN_SIGNING_KEY, ALLOWED_ORIGINS | 兒童 token 簽章、CORS allowlist |
| webhook | PAYMENT_WEBHOOK_SECRET | 金流選定後補供應商設定 |
僅提交 placeholder；本機、測試、正式環境隔離。禁止把秘密放 NEXT_PUBLIC_ 或 VITE_。啟動時驗證必填值；T00 僅要求當期功能需要的設定。

## 驗收與限制
本機 Supabase migration 可重建；RLS 跨家庭拒絕；過期 token、錯誤角色、重送、並發完成、webhook 驗簽及亂序測試。正式金流未選、完整 SQL 與 OpenAPI response 尚待實作；不得自行啟用正式收費或破壞性 migration。教材發布須教師審核，AI 不接收兒童資料。

註（T06，ADR-021）：已建立 supabase/migrations（families、family_members、consents、children＋RLS）與 supabase/types/database.ts；tests/rls 對 dev project 驗證跨家庭拒絕。functions/api 尚未建立（T07）。

註（T07，ADR-022）：supabase/functions 為 workspace 套件 `@learnquest/edge`；`_shared` 分為 modules（families、content、sessions、learning）、auth、http、db（ports 與 Supabase adapter），`createApi` 不依賴 Deno，可在 Vitest 執行。esbuild 打包為 dist/api/index.js 後部署（verify_jwt 關閉，由 API 自行驗證家長 JWT 與兒童 token）。家長寫入走家長 JWT＋RLS；遊玩資料走 service role，表格對 anon／authenticated 不開放。

註（T08，ADR-023）：完成關卡走 PostgreSQL 函式 `complete_session`（鎖 session、檢查每題答對、標記完成、發獎在同一交易），不以多個 HTTP 寫入代替交易。

註（T09，ADR-024）：家長報告先以家長 JWT 經 RLS 確認擁有權，再以 service role 只讀該孩子的 attempts、hint_events、sessions；熟練度由 @learnquest/learning 純函式計算，不另存彙總表。

註（T10，ADR-025）：modules/admin 驗證工作人員 JWT 與 staff_roles 後，呼叫 admin_* 交易函式；未審核不可發布的規則同時由資料庫 trigger 保證，不只依賴 API。

註（T12，ADR-026）：modules/billing 含 PaymentGateway 介面與 sandbox 實作；webhook 目前由 `api` function 處理。PAYMENT_WEBHOOK_SECRET（至少 32 bytes）與 BILLING_PROVIDER=sandbox 為 function secrets，兩者缺一時只有 /billing/* 停用。
