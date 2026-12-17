# Learning World｜開發規格書

v0.1｜2026-12-17｜供工程實作與 MVP 驗收

## 1. 範圍與技術決策

P0：小二、小三數學文字題、40關（10免費）、家長帳號與兒童子檔案、角色裝扮、學習紀錄、弱點報告、教材後台、Web 訂閱。P1：PWA安裝與離線練習、家長週報、閱讀理解。P2：Capacitor App、英文、家庭方案。排除多人即時遊戲、公開聊天、3D、即時生成兒童對話、廣告。

採 TypeScript monorepo；Next.js 靜態 SEO 官網、React/Vite 遊戲及家長中心、Phaser 2D、Zustand UI 狀態、Supabase Auth/PostgreSQL/Storage/Edge Functions。Phaser 僅在瀏覽器載入；React 與 Phaser 透過 typed event bus 交換事件，不共享可變場景物件。後端採模組化單體，暫不導入微服務、Redis 或 Kubernetes。Capacitor 可重用 Vite build，仍需原生相容及商店審核。技術版本在 PoC 後鎖定。

## 2. 使用者與功能驗收

| ID  | 功能     | 驗收條件                                                 |
| --- | -------- | -------------------------------------------------------- |
| F01 | 訪客試玩 | 無帳號可玩一關，不蒐集可識別兒童資料                     |
| F02 | 家長註冊 | 驗證信箱、同意條款、建立暱稱及年級；兒童不需信箱         |
| F03 | 兒童模式 | 選角色、進地圖、選關、操作、提示、完成；家長區需重新驗證 |
| F04 | 關卡引擎 | 支援分組、比較、等量、順序；可重玩，提示不扣既有獎勵     |
| F05 | 學習分析 | 紀錄首次正確、提示、錯因、技能；報告區分練習與評量       |
| F06 | 獎勵     | 完成關卡由伺服器發放固定獎勵，重送不重複入帳             |
| F07 | 訂閱     | 家長付款、取消、查詢權益；未付款仍可玩免費關             |
| F08 | 教材後台 | 草稿→審核→發布→封存；版本可追溯、可回退                  |
| F09 | 資料權利 | 家長可匯出與申請刪除家庭資料，管理員操作留稽核           |

## 3. 學習與遊戲設計

40關分四章，每章10關：加減比較、乘法等量分組、除法分配、兩步驟情境。每關3–5個任務，每次10–15分鐘；課綱與年級適切性由教師審核。例：NPC 有12顆水果，分給3個籃子，孩子拖曳等量分配，再選出算式與理由。判斷錯因：數量取錯、關係判錯、運算錯；不能只用拖曳成功推定理解。提供點選替代拖曳、文字與語音提示、無時間壓力。

關卡狀態：INTRO → INTERACT → CHECK → FEEDBACK → COMPLETE；錯誤回到 INTERACT，離開可恢復。技能熟練度 MVP 使用最近5筆未提示首次作答：至少4筆正確且至少兩種情境才標記「初步掌握」；不足5筆顯示資料不足；推薦未掌握技能，禁止把它當臨床或正式能力診斷。

## 4. 專案結構

```text
apps/marketing       # Next.js SEO
apps/game            # Vite React + Phaser
apps/admin           # 教材後台
packages/contracts   # Zod schema / API types
packages/game-core   # scene / interaction / event bus
packages/learning    # scoring / recommendation pure functions
packages/ui          # shared components
supabase/migrations  # SQL / RLS / functions
supabase/functions   # API / webhook / jobs
content/fixtures     # original reviewed sample content
tests/               # unit / integration / e2e
```

## 5. 資料模型

所有家庭資料以 family_id 隔離；UUID PK、UTC timestamptz、FK 與索引。教材版本發布後不可變。

| Table          | 核心欄位／約束                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------ |
| families       | id, owner_user_id, created_at                                                                                      |
| family_members | family_id, user_id, role; unique(family_id,user_id)                                                                |
| children       | id, family_id, nickname, grade, avatar_id                                                                          |
| consents       | family_id, policy_version, accepted_at, accepted_by                                                                |
| skills         | id, code unique, grade, description                                                                                |
| levels         | id, slug unique, access_tier, current_version_id                                                                   |
| level_versions | id, level_id, version, status, public_payload, private_scoring, reviewer_id; unique(level_id,version)              |
| sessions       | id, family_id, child_id, version_id, status, started_at, completed_at                                              |
| attempts       | id, session_id, task_id, client_event_id, response, correct, hints, error_code; unique(session_id,client_event_id) |
| skill_progress | child_id, skill_id, mastery, sample_count, updated_at; composite PK                                                |
| reward_ledger  | id, child_id, session_id, reason, amount; unique(child_id,session_id,reason)                                       |
| inventory      | child_id, item_id; composite PK                                                                                    |
| subscriptions  | family_id, provider, external_id unique, status, period_end                                                        |
| payment_events | provider, event_id, processed_at; composite PK                                                                     |
| audit_logs     | actor_id, action, target_id, created_at                                                                            |

RLS：家長僅讀寫所屬家庭允許欄位；兒童模式使用短效 scoped token 經 API 操作，不直接持有家長 JWT；教材公開版本僅傳 public_payload，private_scoring 僅服務端讀取。獎勵、權益、作答判分禁止客戶端直接寫入。管理員角色由伺服器驗證。

## 6. API 合約（REST / JSON）

Base /v1；Authorization Bearer；錯誤格式 {code,message,requestId}；400 格式、401 未登入、403 無權、409 衝突、429 限流。所有 childId 需驗證家庭及 scoped token。

| Method / path                  | 用途／主要資料                                                     |
| ------------------------------ | ------------------------------------------------------------------ |
| POST /children                 | nickname, grade → childId（家長）                                  |
| POST /child-sessions           | childId → scopedToken, expiresAt（家長）                           |
| GET /levels                    | grade → 可用關卡、accessTier                                       |
| POST /sessions                 | childId, levelId → sessionId, versionId, publicPayload             |
| POST /sessions/:id/attempts    | taskId, clientEventId, response, hintCount → correct, feedbackCode |
| POST /sessions/:id/complete    | 驗證必要任務 → reward, progress                                    |
| GET /children/:id/report       | from,to → skills, practiceCount, assessmentSummary（家長）         |
| POST /billing/checkout         | planId → checkoutUrl（家長）                                       |
| POST /billing/webhook          | 驗簽、事件去重、更新權益                                           |
| POST /admin/levels/:id/publish | versionId → publishedAt（審核者）                                  |
| POST /privacy/export           | 家長申請匯出                                                       |
| DELETE /family                 | 家長重新驗證後提出刪除                                             |

完成關卡、獎勵、熟練度更新以資料庫交易執行；重試返回既有結果。付款回呼須驗簽、核對金額及商品、處理亂序事件；不得相信前端付款成功頁。

## 7. 教材契約範例

```json
{
  "schemaVersion": 1,
  "levelId": "equal-groups-01",
  "grade": 3,
  "tasks": [
    {
      "id": "t1",
      "type": "distribute",
      "skill": "division_equal_groups",
      "prompt": "把12顆水果平均放進3個籃子",
      "objects": 12,
      "targets": 3,
      "hints": ["每個籃子要一樣多"]
    }
  ]
}
```

私有判分規則另存：t1 的三個容器各4顆、總量12。內容 schema 驗證、資產授權、教師審核、實機測試後才能發布。AI 僅可協助生成草稿，不直接發布、不傳兒童作答或個資給模型。

## 8. 系統架構與流程

參閱 architecture.svg（可縮放）及 architecture.png。公開入口→遊戲→API→學習引擎→資料庫→家長報告；資產由 CDN 供應。金流服務透過驗簽 webhook 更新訂閱權益。MVP 線上判分；離線功能 P1 僅使用明確可離線的免費練習包，恢復網路後依事件 ID 去重同步，正式評量與獎勵仍以伺服器為準。

## 9. 非功能與安全

目標：指定中階 Android 平板及 iPad Safari 實測，首關冷啟動≤5秒（10 Mbps測試網路），互動≥30 FPS，API p95≤500ms（不含外部金流），50並發壓測；目標非已實測結果。資產分章載入、限制貼圖尺寸、場景退出釋放資源、低效能模式、音效可關閉。支援鍵盤、點選替代拖曳、對比與文字縮放；家長頁以 WCAG 2.2 AA 為目標。

兒童隱私：只收暱稱、年級及必要學習紀錄；不收精確位置、生日、學校、聲音；不使用廣告追蹤或第三方行為廣告。家長明確同意、可撤回；刪除申請目標30天內處理，備份依保留週期清除，依法需保留交易資料另行隔離。上線前由專業人士檢視台灣個資法、消保、訂閱及未來海外兒童隱私與商店規範。CSP、HTTPS、secret rotation、限流、稽核與跨家庭 RLS 測試；日誌不得包含 token 或完整兒童作答。

## 10. 部署與測試

GitHub PR → lint/typecheck/unit → migration/RLS integration → Playwright E2E → staging → 人工核准 production。dev/staging/prod 各自 Supabase project；密鑰放 CI secret，service role 不進前端。資料庫每日備份，目標 RPO 24h/RTO 8h，正式上線前演練還原。監控錯誤率、延遲、付款回呼失敗、資產載入、每活躍家庭成本。回退前端版本與教材版本；DB migration 採向後相容，不直接破壞資料。

測試：判分邊界、錯因、重複提交、斷網重試、跨家庭越權、兒童 token 過期、付款重送/亂序/取消、教材版本回退、刪除匯出、Safari/Chrome 觸控與鍵盤。正式驗收須全部 P0 通過且無高危資安缺陷。

## 11. 里程碑與工時（估算）

| 階段  | 交付                         |    人時 |
| ----- | ---------------------------- | ------: |
| W1–2  | 訪談、競品、落地頁、互動原型 |   40–60 |
| W3–4  | 10關試玩、家長帳號、基礎判分 |  80–120 |
| W5–6  | 付費、報告、教材後台、權限   |  90–130 |
| W7–10 | 40關內容、美術、測試、部署   | 140–220 |
| 合計  | 工程＋設計＋教材初估         | 350–530 |

單人全職約9–14週，兼職更久；需教師審核及美術協作，未含正式App。每階段先通過建議書的商業驗證門檻再擴建。

## 12. 待決策

品牌命名、教材教師合作、金流供應商與商業登記、部署地區及預算、支援裝置清單、正式訂閱條款、試驗招募管道。架構尚未實作或壓測，所有 SLA、工時、價格均為規劃值。
