# T11 十關放進 dev 供內部測試｜2026-12-19
- 依十關大綱產生教材檔與判分檔，放在 `content/t11/`。
- `pnpm seed:dev` 新增 `--set t11`，把十關送進 dev 的審核佇列；只送審、不發布。
- 這是例外：沒有教師審核、V01 也還沒通過，所以只給團隊內部試玩，不給真實家庭。決策見 ADR-039。
- 新增整合測試確認十關都通過發布驗證，並檢查答案不會出現在前端程式。

# T11 十關教材大綱（草稿）｜2026-12-19
- 新增 `docs/03-learning/T11-LEVEL-PLAN.md`：加減比較 4 關、乘法等量分組 3 關、除法平均分配 3 關，共 35 題。每題寫好題目、數量、三層提示與標準答案，可以直接照著填後台表單。
- 每關附「算式步驟」預定內容，供決定是否加入「選算式與理由」題型（T11-B）時參考；並列出現有題型做不到的題目。
- 附教師審核欄。內容是草稿，年級與題目須由教師確認；V01 通過前不建立到後台。

# 後台表單式題目編輯器｜2026-12-19
- 新增或編輯草稿時，改用一題一個區塊的表單：選題型與技能，填題目、數量和提示，不用再寫 JSON。
- 判分規則自動算出：比較和排序依題目內容決定答案，平均分配預設每籃一樣多；需要不平均的答案時可以自訂。每題下方會顯示標準答案。
- 錯誤會用中文指出第幾題、哪裡要改，例如「12 個不能平均分成 5 籃」或「有兩組一樣多，答案不唯一」。
- 仍可按「改用 JSON 編輯」切換成進階模式。存出去的內容格式不變，遊戲和伺服器都不受影響。

決策見 ADR-038。

# 修正 CI 上點擊操作偶發失敗｜2026-12-19
- 分東西模板：E2E 診斷的點擊區改成等到 Phaser 真的能點中才回報。新畫出的蘋果要等下一幀才收得到點擊，測試先點下去就會點穿到底下的籃子，多放一顆。玩家的操作方式沒有改變。
- 新增回歸測試：蘋果的點擊區一回報就立刻點下去，必須選中蘋果、不能點穿到籃子。
- 後台遊戲試玩的 E2E 時間上限從 60 秒放寬到 150 秒，和教材流程測試一致。CI 用軟體算圖，每次作答重畫要 1～1.5 秒，原本的上限沒有餘裕。

# 教材流程串接：後台設定、端到端驗證、dev 種子教材｜2026-12-19
- 後台關卡頁新增「關卡設定」：可以修改方案（免費／訂閱），會立即反映在遊戲地圖。年級只能在還沒有送審或上線的版本時修改，因為教師是依年級審核的。
- 新增端到端測試，驗證「後台發布的版本就是孩子玩到的內容」，包括改成訂閱後上鎖、封存後下架。
- 新增 `pnpm seed:dev`：把範例教材送進 dev 的審核佇列，由真人審核人在後台核准發布，不會自動發布。

決策見 ADR-036。

# 試玩頁加上家長區入口｜2026-12-19
- 試玩開始畫面新增「家長區」按鈕：未登入會到家長登入頁，已登入直接進家長中心。
- 放在村莊頂端工具列，和「開啟音效／開啟音樂／暫停」同一排，字級用家長尺寸、比孩子用的按鈕小一號。
- 空間不夠的平板與矮桌機視窗，工具列會改用較緊湊的間距，不折行、不增加頁面高度，畫面仍在一屏內。
- 只在開始畫面顯示；孩子作答或在村莊中途時看不到，遊戲中的工具列不受影響。

# 家長 PIN：兒童模式後鎖住家長區｜2026-12-19
- 第一次讓孩子開始遊玩前，家長要設定 4–6 位數的家長 PIN。
- 孩子離開兒童模式、遊玩時間到、重新整理或直接輸入家長區網址，都會先看到 PIN 畫面；輸入正確才看得到報告、兒童檔案與訂閱。
- 連續輸入錯誤 5 次會鎖 15 分鐘。忘記 PIN 可以寄登入連結，點回來後設定新的 PIN。
- 伺服器只存 PIN 的雜湊值，也由伺服器計算錯誤次數。

決策見 ADR-035。

# T11 招募與同意材料草稿｜2026-12-19
- 新增 docs/07-management/T11-RECRUITMENT.md：合格家庭定義與計數規則、招募訊息與報名表欄位、試用說明同意書草稿、聯絡節奏、結束問卷、未達門檻訪談大綱、人工刪除流程、待決策 R1～R5、招募前檢查清單。
- 同意書與隱私說明須經專業審查後才能使用；招募要等 V01 通過與試用環境就緒。

# CI 的 E2E 改為單一 worker｜2026-12-19
- 修正 CI 間歇失敗：CI 機器沒有 GPU，兩個 worker 同時跑遊戲頁面會搶 CPU，使 templates.spec、play.spec 逾時。CI 改為 1 個 worker，本機不變。

# T11 實作計畫草案｜2026-12-19
- 新增 docs/07-management/T11-PLAN.md：10 關試用與市場驗證的目標、門檻、現有缺口、工作分解（T11-A～H）、待決策事項（D1～D7）、建議順序與粗估工時。
- 只是計畫，T11 仍等待 V01 通過，未開始實作。

# 正式兒童關卡提示移到頂部｜2026-12-19
- 正式兒童關卡的「提示」移到頂部列（捲動時固定在畫面頂端），改用對話框顯示，可以重看，重看不會多算提示次數。
- 拿提示失敗時，可以在對話框內重試。
- 原本的提示按鈕在手機與桌面都要往下捲才看得到。

決策見 ADR-033。

# V01 試玩用字統一與教師審核表｜2026-12-19
- 任務二題目與答對回饋的「水果」改為「蘋果」，和松鼠的台詞、畫面一致。
- 市集比較題的答錯回饋改說「哪一籃」，和題目一致。正式版兒童關卡的比較題畫面是「組」，所以共用回饋維持原樣。
- 新增 docs/09-visual/v01/TEACHER-REVIEW.md，含三題手機截圖、逐項判定欄與待請教問題，對應驗收清單 G2。

# 市集提示對話框與點擊誤觸修正｜2026-12-19
- V01 市集任務的提示改為置中的「村長的提示」對話框，不再落在一頁版面之外；提示給完後，HUD 按鈕可以重看提示。
- 修正：點擊疊在作答區上方的對話框按鈕，會同時選到底下的籃子或物件。現在點擊與拖曳只接受在遊戲畫布上開始的按下。

決策見 ADR-032。

# V01 G4 手機量測模式｜2026-12-19
staging、dev 與 E2E 建置的 `/demo?measure=1` 會顯示量測面板，production 建置不含這段程式。
- 顯示載入量、依場景分開的平均／p95／最差幀時間、reduced motion、特效等級與切到背景的次數。
- 可複製報告，貼到 G4 裝置表。
- 只在本機計算，不傳送、不儲存。

決策見 ADR-031。

# V01 G3 工程驗收｜2026-12-18
補齊 V01 驗收清單 G3 的六個工程項目。
- 村莊星光上限 6、淡出 620 ms，抵達只觸發一次。
- 新增自動低效能模式：Save-Data、記憶體或 CPU 核心數 ≤ 2 時關閉純裝飾特效。
- 村莊納入 E2E 診斷：掛載數、tween 與監聽器殘留。
- bundle 檢查新增私有答案比對，涵蓋 staging 建置與 public 目錄。
- 新增 v01-g3 E2E：只用鍵盤完成、20 px 文字、背景停止音訊、離場清理、粒子上限。

正式素材與授權核准仍待美術與人工審核。決策見 ADR-030。

# V01 staging 試玩部署｜2026-12-18
新增 game 的 staging 建置模式（訪客試玩與 V01 素材，不連任何 Supabase 專案）與 scripts/deploy-staging.mjs：只部署到 Cloudflare Pages 預覽分支，部署前後檢查 Cloudflare Access 保護，未受保護即拒絕或刪除部署。試玩改用 learnquest-staging。決策見 ADR-029。

# 兒童 token 背景續期｜2026-12-18
兒童模式開啟期間，於 token 到期前 2 分鐘以本裝置上的家長登入換新 token，關卡不中斷也不重新載入；家長已登出時停止續期，到期後回家長區。伺服器與 token 有效期不變。新增單元、路由測試與真後端 E2E（Playwright clock）。決策見 ADR-028。

# CI 真後端測試｜2026-12-17
CI 拆成 verify（無 secret）與 backend 兩個 job；backend 使用 GitHub Environment `dev`，對 dev project 跑 test:rls、test:api 與 E2E，並以 REQUIRE_SUPABASE=1 讓缺少設定時失敗而非 skip；同時間只跑一個 backend job。決策見 ADR-027。

# T12｜2026-12-17
金流 sandbox 與權益：供應商中立的 PaymentGateway，加上內建模擬供應商（HMAC 簽章 webhook，不會扣款）。新增 billing_checkouts、subscriptions、payment_events 與 billing_apply_event 交易函式，處理去重、亂序、取消（到期前仍有權益）、到期、退款。新增 /billing/* API，購買與取消需 10 分鐘內登入（reauth_required）。家長區新增「訂閱方案」頁與 sandbox 付款頁；兒童地圖由伺服器回傳 locked，付費關卡需家庭有效訂閱。migration 與 `api` 已套用／部署至 dev project。決策見 ADR-026。

# T10｜2026-12-17
教材審核後台：apps/admin 新增工作人員登入、教材管理列表、關卡版本頁（JSON 草稿編輯與驗證、送審、退回附意見、勾選三項確認後發布、封存、以舊版建立新草稿）。資料庫以 trigger 保證未審核不可發布、作者不可發布自己的版本、審核中內容鎖定、遊戲只指向已發布版本；新增 staff_roles、audit_logs 與 admin_* 交易函式，Edge 新增 /admin/* API。既有測試改為經審核流程建立測試關卡。決策見 ADR-025。

# T09｜2026-12-17
家長報告：家長中心每位孩子有「學習報告」，頁面 `/parent/report/:childId` 分開顯示練習紀錄（開始、完成、作答、提示）與技能觀察（資料不足／練習中／初步掌握）。熟練度只採用沒看提示的第一次作答（最近 5 筆，至少 4 筆答對且涵蓋兩種題型）；有提示的作答與再試都另外列出、不算入判斷。新增 learning `summarizeSkill`／`summarizeSkills`、contracts 報告 schema 與 OpenAPI component、`GET /children/{id}/report`（家長 JWT，跨家庭 403）、單元、test:api 與 E2E。沒有新增 migration。決策見 ADR-024。

# T08｜2026-12-17
兒童模式：家長中心「開始遊玩」取得兒童 token，進入冒險地圖（完成狀態、星星）、伺服器判分的關卡與結果頁。首次完成一關由伺服器在單一交易內發 10 星，重玩與重送都不重複發獎；離開關卡後回來從未完成的題目繼續。新增 migration（reward_ledger、complete_session、每關一個進行中 session）、`POST /sessions/{id}/complete`、`GET /levels` 進度欄位、game-core `resumeLevelFlow`、真後端 E2E。決策見 ADR-023。

# T07｜2026-12-17
新增 Edge API 套件 `@learnquest/edge`（supabase/functions）：建立兒童、兒童短效 token、列出關卡、建立 session、作答與提示。作答以 clientEventId 去重（相同內容重送回原結果，不同內容 409），session 固定教材版本判分，已發布版本不可原地修改。新增 migration（levels、level_versions、sessions、attempts、hint_events，皆 RLS 且只限伺服器存取）、contracts 的 session/attempt/hint schema 與 OpenAPI components、esbuild 單檔打包、`pnpm test:api` 對 dev project 的整合測試；`api` 已部署至 dev project。決策見 ADR-022。

# T06｜2026-12-17
家長登入（信箱登入連結）、家庭與同意、兒童檔案（暱稱、年級），以 RLS 隔離家庭。新增 migration 並套用至 dev project、`accept_consent` RPC、contracts ChildInput 與 OpenAPI 參照、`/login` 與 `/parent/children` 頁面、`pnpm test:rls` 跨家庭負向測試、家長 E2E 與 bundle secret 檢查。決策見 ADR-021。

# V01 送審包｜2026-12-17
新增 docs/09-visual/v01：美術需求書（風格板、場景、角色、HUD 概念稿與切片故事板）、素材清單與授權紀錄、兒童試玩計畫（同意書範本、觀察表）、G1–G5 驗收清單。任務沿用比較、分配、排序三模板；本次無程式、無美術。決策見 ADR-020。

# T05｜2026-12-17
訪客完整試玩：game 新增 React Router（`/`→`/demo`），三題公開試玩關（比較、分配、排序）可不登入完成，含答錯回饋、逐步提示、下一題、結果頁與再玩一次；game-core 新增純函式關卡流程；獨立公開示例判分並以整合測試對齊正式判分；官網「免費試玩」連到試玩頁。試玩不寫入任何瀏覽器儲存、不呼叫 API。決策見 ADR-019。

# T04｜2026-12-17
contracts 新增作答 Zod schema 並細化 openapi TaskResponse；learning 新增純函式 grade（正誤與 LDD 錯因標籤）與逐步提示 nextHint／countHints（重送去重）；fixture 整合測試確認標準答案判為正確。決策見 ADR-018。

# T00–T03 實作｜2026-12-17
- T00：pnpm workspace（三 app、四 package）、Tailwind v4、packages/ui tokens 與 Button、ESLint 邊界與 dependency-cruiser、Vitest、Playwright、CI workflow（ADR-014）。
- T01：教材 Zod schema、私有判分 schema、語意與答案可達性驗證、Zod⇔JSON Schema 一致性測試、測試專用 fixture loader（ADR-015）。
- T02：typed 事件契約、event bus／雙向 channel／scene scope、Phaser Boot/Level 場景、bridge 與 GameStage、listener 洩漏 E2E（ADR-016）。
- T03：契約新增 compare/order 欄位與私有規則、互動事件、三模板純函式互動模型、Phaser 分配／比較／排序畫面（拖曳＋點選，佔位圖形）、DOM 無障礙按鈕（ADR-017）。
- v0.6 文件覆蓋後：還原 T03 契約（level.schema.json、compare-order-01 fixtures），ADR 改號為 014–017 以避開 v0.6 的 011–013。

# v0.5
新增階段性學習路線圖並同步八份文件；保留 MVP 數學範圍及現有契約。此次未補 App 或部署細部規格，未實作教材或程式。

# v0.4
新增四份詳細架構文件，更新 Agent 指引、索引、開發與測試規範、ADR、backlog。保留 v0.3 Tailwind v4 規範及原始契約。僅文件更新，未安裝套件、編譯或部署。

## v0.6
新增12份視覺規格及參考索引、3份跨平台規格、2份部署規格；同步 AI Agent、開發順序、ADR、測試及路線圖。未新增實際美術素材、程式碼或部署。
