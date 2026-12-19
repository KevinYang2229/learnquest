# ADR 決策紀錄

版本 0.4｜2026-12-17｜待實作與審核

| ADR | 決策 | 理由／狀態 |
|---|---|---|
| 001 | LearnQuest 專案名稱 | 商標未查核 |
| 002 | pnpm workspace、TypeScript | 共用契約；待 PoC 鎖版本 |
| 003 | Web/Phaser 2D、App 延後 | 降低驗證成本 |
| 004 | Supabase 模組化單體 | 避免過早微服務 |
| 005 | 伺服器判分與獎勵 | 防竄改與重送 |
| 006 | 教材資料驅動 | 降低擴充成本 |
| 007 | 首次關卡獎勵10星、15分鐘 token | 本版新增暫定值，待驗證 |
| 008 | hint event 與每關獎勵唯一鍵 | 修正舊規格信任前端與重玩歧義 |
新 ADR 記錄日期、背景、替代方案、影響、狀態；未經確認不變更產品範圍。

## ADR-009｜前端樣式技術
狀態：採用，待 T00 實作驗證。日期：2026-12-17。
決策：Tailwind CSS v4 + Native CSS + CSS Variables，使用 CSS-first @theme；packages/ui 共用 token 與 React 元件。Next.js 採 PostCSS 整合，Vite 採官方 Vite plugin。Phaser 保留獨立渲染。Motion 為選用，不預裝。
理由：統一三個 app 的樣式、降低 AI Agent 自行選型與重複 CSS 的風險。替代方案 SCSS、Bootstrap、Material UI、CSS-in-JS 不採用。代價：需驗證 monorepo class 掃描與目標瀏覽器相容性；若舊裝置不支援 v4，提出 ADR 而非自行降版。

## ADR-010｜詳細專案結構與依賴
採用四份 v0.4 架構文件；維持既有三 app 四 package，不新增微服務。React Router、環境變數名稱、Edge 路由分工與 import alias 為本版初始約定，待 T00/T07 驗證。理由：降低 AI Agent 架構漂移。替代方案：單一 app 或獨立 Content package 暫不採用。

## ADR-011｜視覺優先
採2D等角2.5D與 V01 驗收，不採真正3D。
## ADR-012｜跨平台
Capacitor 為 P2 方向，React Native 不採用；adapter 延後按需求建立。
## ADR-013｜部署
Vercel/Cloudflare/Supabase/GitHub Actions 為建議基準，待 PoC、成本及隱私審核。

## ADR-014｜T00 工具鏈、版本鎖定與樣式入口
狀態：採用（T00 實作，待人工審核）。日期：2026-12-17。（原編號 ADR-011，因 v0.6 新增 ADR-011～013 改號）
背景：T00 須鎖定版本、選定依賴檢查工具，並發現 DESIGN-SYSTEM（v0.3）與 FRONTEND-ARCHITECTURE（v0.4）的入口 CSS 路徑不一致。
決策：
1. 版本（package.json 精確鎖定、提交 pnpm-lock.yaml）：Node 24.14.0（.nvmrc／engines）、pnpm 10.33.0、TypeScript 6.0.3、React 19.3.1、Next.js 16.5.3、Vite 8.4.4、@vitejs/plugin-react 6.3.1、Tailwind CSS 4.3.5（@tailwindcss/vite、@tailwindcss/postcss）、Vitest 5.1.2、jsdom 29.1.1、Playwright 1.66.0、ESLint 10.17.0、typescript-eslint 8.76.0、dependency-cruiser 18.9.1、Prettier 3.10.3；之後任務加入 Zod 4.6.7、Ajv 8.20.0（僅測試）、Phaser 4.3.0、@testing-library/user-event 14.6.15。
   - 不採 TypeScript 7.x：typescript-eslint 8.76 peer 限 <6.1。
   - 不採 jsdom 30/31：需 Node ≥24.15，與鎖定的 Node 24.14 不符。
2. 依賴檢查：ESLint no-restricted-imports 檢查 MODULE-DEPENDENCIES 邊界與 deep import；dependency-cruiser（pnpm deps:check，含於 pnpm lint）檢查循環依賴、跨 app、未宣告／無法解析的 import、browser 端引用 content/。已以刻意違規驗證會失敗。
3. 樣式入口依 v0.4：apps/marketing/src/styles/index.css、apps/game|admin/src/styles/index.css；共用樣式以 `@import '@learnquest/ui/styles.css'` 匯入，`@source` 以相對路徑掃描 packages/ui/components。
4. 內部 packages 以 TypeScript 原始碼作為 exports（無獨立 build）；Next 以 transpilePackages 編譯。
5. 開發埠：marketing 3200、game 5273、admin 5274；E2E 預覽埠 3100/4173/4174，game e2e build 4175。
6. apps/marketing/AGENTS.md 由 `next dev` 自動產生，保留不手改。
替代方案：madge（僅循環）；Turborepo/Nx（目前規模不需要）。
影響：升級上述版本須說明理由並更新本 ADR。repo 尚非 git repository，CI workflow 未於 GitHub 實際執行。

## ADR-015｜T01 教材 schema 與 fixture loader
狀態：採用（T01 實作，待人工審核）。日期：2026-12-17。（原編號 ADR-012）
決策：
1. packages/contracts/src/content 提供 Zod schema 與 `parseLevel`、`parseScoringRules`、`checkAnswerReachability`、`loadLevelWithScoring`；回傳 `{ok,value}|{ok,issues}`（code/path/message），不拋例外。
2. contracts/level.schema.json 為契約來源；Zod 不收緊也不放寬，以 Ajv 對同一組合法／非法樣本比對判定（刻意修改 Zod 時測試會失敗）。
3. 語意驗證：task id 唯一；私有規則 levelId 一致、每個 task 恰有一條規則、無多餘規則；distribute 的 expectedCounts 長度＝targets、總和＝objects。
4. fixture loader 為測試專用（tests/support/content-fixtures.ts，只接受 `name.json`／`name.scoring.json`）；瀏覽器 app 不得引用 content/。
待決（未修改契約）：skill 是否限定 LDD 四種代碼、prompt/id 最小長度、levelId 格式、私有規則是否另建 JSON Schema。

## ADR-016｜T02 Phaser 場景與 typed event bus
狀態：採用（T02 實作，待人工審核）。日期：2026-12-17。（原編號 ADR-013）
背景：GAME-ENGINE 與 FRONTEND-ARCHITECTURE 的事件名稱不一致，後者註明由 T02 定稿。
決策：
1. 事件名稱採 GAME-ENGINE，依方向分組（@learnquest/contracts）：場景→React `level:ready`、`task:submit`、`scene:dispose`；React→場景 `task:feedback`、`level:complete`。`FeedbackCode` = `correct` 或 LDD 錯因標籤。
2. game-core：`createEventBus`、`createGameChannel`（兩方向各一條 bus，編譯期與執行期限制方向）、`createSceneScope`（SHUTDOWN/DESTROY 時 LIFO 釋放 listener、timer，再發 scene:dispose）。
3. apps/game：Phaser 4.3.0、1280×720、Scale.FIT；`mountGame` bridge 與 React `GameStage`，每次 mount 一個 game；Phaser instance 不進 React state 或 Zustand；Phaser 以 React.lazy 分割。
4. Phaser 色彩於執行期讀 tokens.css 的 CSS 變數，tokens.css 維持唯一色彩來源。
5. 洩漏驗證：`vite build --mode e2e` 產生獨立 dist-e2e，暴露唯讀 `window.__LEARNQUEST_DIAG__`（正式 build 不含）；E2E 在場景停止後、bus dispose 前記錄 React→場景 listener 數須為 0，刻意洩漏時測試失敗。Vite 8 同專案僅允許一個 preview，e2e preview 使用 `--bypass-lock`。
未完成：提示事件、實機 FPS 與觸控。

## ADR-017｜T03 分配、比較、排序互動模板
狀態：採用（T03 實作，待人工審核；選項經使用者確認）。日期：2026-12-17。（原編號 ADR-014）
背景：既有 schema 只有 objects/targets，無法呈現 compare/order；使用者選擇新增選填欄位、compare 為「選出較多/較少的一組」、order 為「依數量排列各組」。
決策：
1. 契約（新增欄位，非破壞性）：level.schema.json 與 Zod 新增 `groups`（2–20 組、每組 0–100）、compare 必填 `pick`（more/fewer）、order 必填 `direction`（ascending/descending），distribute 不得出現；compare/order 的 targets＝組數、objects＝總數。
2. 語意驗證：groups 長度＝targets、總和＝objects；答案須唯一（`ambiguous_answer`）。私有規則 compare `expectedIndex`、order `expectedOrder`，須與公開內容推導一致（`rule_answer_mismatch`），形狀不符為 `rule_type_mismatch`。Ajv 測試關閉 `strictRequired`（條件式 required 屬合法 2020-12）。
3. 事件新增：React→場景 `task:start`、`interaction:action`；場景→React `interaction:state`（唯讀快照）；`TaskResponse` 新增 compare `{selectedIndex}`、order `{sequence}`。
4. game-core `interactions`：三模板純函式 reducer，只記錄操作、不判分；送出後鎖定。
5. apps/game：每種操作皆支援拖曳與「先點來源、再點目標」；場景層級手勢守衛避免拖曳放開時誤觸點選；重繪延至下一個 frame；canvas 外 `TaskControls` DOM 按鈕支援鍵盤與螢幕報讀；試玩題目以 `demo-tasks.ts` 白名單提供（僅公開欄位）。
6. 視覺：T03 畫面為佔位圖形（圓點、方框、星星），正式素材、動畫、音效依 09-visual 於 V01 替換；互動邏輯與事件不需改動。
驗證：單元 133、E2E 32（Chromium 拖曳、點選、觸控點選、純鍵盤、375/768px、反覆進出無殘留 listener）；實機未測。
待決：order 初始排列若已是正確答案目前不擋；提示事件待 T04/T07。

## ADR-018｜T04 純判分與提示
狀態：採用（T04 實作，待人工審核）。日期：2026-12-17。
決策：
1. 作答格式：contracts 新增 Zod `taskResponseSchema`，openapi 作答 API 的 `response` 由籠統 object 細化為 `components.schemas.TaskResponse`（oneOf distribute/compare/order）；以 Ajv 對同組樣本比對 Zod 與 openapi，並以編譯期檢查確保 Zod 型別等同事件契約的 `TaskResponse`。
2. `grade(task, response, privateRule)`（@learnquest/learning，純函式，僅伺服器使用）：先以 Zod 驗證，再檢查 kind 與題型一致、長度／索引／排列符合題目。格式或範圍不合法 → `invalid_response`（不算一次作答，API 應回 400）；私有規則與題目不符 → `rule_mismatch`（教材錯誤，不歸咎孩子）。前端送來的 correct 等額外欄位一律拒絕。
3. 錯因標籤（LDD 觀察假設，非診斷）：distribute 總數不等於 objects → `quantity`，總數正確但分配錯 → `relation`；compare／order 答錯 → `relation`；`operation` 保留給未來算式題；`unknown` 目前不產生。
4. 提示：`nextHint(task, priorEvents, request)` 依序給出 task.hints（作者依「具體物件→關係→算式」撰寫）；同一 clientEventId 重送回傳原本那則且不前進；用完回 `no_more_hints`。`countHints` 以伺服器記錄的事件去重計數，不信任前端 hintCount。提示不扣獎勵。
5. 範圍：熟練度 `summarize` 與推薦 `recommend`（LEARNING-ENGINE）不在 T04，於 T08/T09 依需求實作；新增 learning/src/hints 目錄（LEARNING-ENGINE 已將提示列為學習引擎職責）。
驗證：判分與提示單元測試、fixture 整合測試（每個 fixture 的標準答案皆判為正確）、刻意改 Zod 時型別檢查失敗；瀏覽器 bundle 不含 learning。

## ADR-019｜T05 訪客完整試玩
狀態：採用（T05 實作，待人工審核）。日期：2026-12-17。
背景：F01 要求不登入完成一關且不保存個資；MODULE-DEPENDENCIES 規定 game 不得載入 learning（正式判分僅 Edge），但允許「獨立公開示例判分」。
決策：
1. 路由：game 採 React Router 8.5.5（FRONTEND-ARCHITECTURE 暫定方案）；`/` 轉址 `/demo`，未知路徑顯示「找不到這一頁」。T03 互動模板預覽移至 `/__templates`，僅 dev server 與 `--mode e2e` build 存在（lazy 載入，production bundle 不含）。
2. 關卡流程：game-core 新增純函式 `level-flow`（INTRO→INTERACT→CHECK→FEEDBACK→COMPLETE）；只接受目前題目的送出、只接受對應 clientEventId 的結果；答錯回 INTERACT 並保留回饋、答對停在 FEEDBACK 等「下一題」；提示每題重算。判分方式由 host 注入（試玩用公開示例、T07 改接 attempt API）。
3. 試玩教材與判分：`features/learning/demo/demo-level.ts` 為明確公開白名單（PROJECT-STRUCTURE），含公開答案；取代 ADR-017 的 `demo-tasks.ts`。`demo-grader.ts` 為獨立實作，不 import learning、不發獎勵；`tests/integration/demo-grader-parity.test.ts` 窮舉每題所有可產生的作答，確認與正式 `grade` 的正誤及錯因一致。該測試是 ESLint 唯一允許跨 app 相對路徑的檔案，且僅限 demo 資料夾。
4. 回饋：React DOM `role="status"` 文字＋符號（✓／↻），不只靠顏色；依錯因與題型給鼓勵句，不透露答案、不羞辱。提示按鈕逐則顯示 task.hints。
5. GameStage 改為宣告式：host 傳 task／feedback／completed，元件依 clientEventId 去重後送 `task:feedback`，完成時送 `level:complete`；場景收到後清除題目並顯示「完成！」。
6. 隱私：試玩不使用 localStorage、sessionStorage、cookie，不發 API 請求；結果頁說明不保存紀錄，家長註冊入口待 T06（目前只顯示文字，無假按鈕）。
7. 官網：「免費試玩」改為連到 `${NEXT_PUBLIC_GAME_URL}/demo`，以 Zod 驗證；packages/ui 新增 `buttonClasses()` 讓連結與 Button 外觀一致。`.env.development`（:5273）與 `.env.production`（本機 preview :4173）僅含公開 origin；正式部署須以環境變數覆蓋。
驗證：見 CHANGELOG T05。實機觸控、教師審核題目內容、兒童試玩觀察未做（V01／T11）。

## ADR-020｜V01 第一階段：送審包；任務沿用三模板
狀態：採用（使用者決定，待人工審核）。日期：2026-12-17。
背景：VERTICAL-SLICE 要求先審核概念稿再實作，正式驗收禁止佔位素材；repo 尚無任何美術。VERTICAL-SLICE 列出的任務為「比較、分組、分配」，T03 已定案模板為分配、比較、排序，沒有「分組」。ART-DIRECTION 的素材命名（底線）與 ASSET-SPECIFICATION（kebab-case）不一致。
決策：
1. V01 先交付送審包 `docs/09-visual/v01/`，內容為美術需求書、素材清單與授權紀錄、兒童試玩計畫與同意書範本、G1–G5 驗收清單。不寫程式、不放佔位素材。概念稿核准（G1）之前不開始 V01 實作。
2. V01 的三個任務沿用現有模板：比較、分配、排序。「分組」以「排序」替代，不修改教材契約。若之後需要「分組」題型（multiply_groups），另立項處理，並依程序修改契約。
3. 素材命名採 v0.6 的 kebab-case（`v01-player-walk-ne-v1.webp`）；ART-DIRECTION 的底線格式不再使用。
4. 試玩只記錄代號、年級與裝置，不錄影、不錄音；同意書範本使用前須經專業審查。
後果：V01 狀態為「送審包完成，等待概念稿」。G1–G5 是否通過由人工判定，工程不會代為宣稱通過。

## ADR-021｜T06 家長登入、家庭、同意與 RLS
狀態：採用（T06 實作，待人工審核）。日期：2026-12-17。
背景：T06 驗收為「跨家庭拒絕」。本機沒有可用的 Docker 與 Supabase CLI，使用者選擇線上專用 dev project `learnquest`（ref dfkeueegxlqrbjaymzrl，首爾）。CI-CD-PIPELINE 允許獨立 dev project；staging 與正式環境須另開 project。
決策：
1. 資料表：新增 `families`、`family_members`、`consents`、`children`（DEVELOPMENT-SPEC §5）。兒童只存暱稱、年級、avatar_id；暱稱 1–12 字，資料庫層也拒絕信箱與 6 位以上數字。`children` 加上 unique(family_id, id)，供 T07 sessions 建複合 FK。
2. RLS 與權限：四張表都啟用 RLS，預設拒絕；anon 沒有任何權限。家長只能讀自己家庭的資料，只能新增兒童，且只能修改 nickname、grade、avatar_id（欄位層級授權）。家長不能直接寫入 families、members、consents。輔助函式放在不對外的 `private` schema。
3. 同意：`accept_consent(p_policy_version)` 為 SECURITY DEFINER，在同一個交易裡建立家庭、成員與同意紀錄，可重複呼叫。版本必須等於 contracts 的 `CONSENT_POLICY_VERSION`（draft-2026-12-17，草稿待法律審查）。沒有目前版本的同意就不能建立兒童（F02）。Supabase advisor 對這個函式提出 WARN（signed-in 可執行 SECURITY DEFINER），經評估屬刻意設計。
4. 登入：家長以信箱登入連結登入（signInWithOtp＋PKCE，回到 `/parent/children`）。預設寄信服務不允許編輯範本，無法提供 6 位數驗證碼；正式上線前須設定自訂 SMTP，屆時可改回驗證碼。dev 預設寄信服務只寄給組織成員信箱，且每小時有寄信上限。
5. 前端：game 新增 `/login`、`/parent/children`，兩頁都 lazy 載入，訪客試玩不會載入 Supabase 用戶端。瀏覽器只使用 publishable key，會以 Zod 拒絕 `sb_secret_`；E2E 會檢查 bundle 不含 secret。
6. 契約：contracts 新增 `childInputSchema`、`CONSENT_POLICY_VERSION`；OpenAPI `/children` 的 requestBody 改為參照 `components.schemas.ChildInput`，並以 Ajv 驗證與 Zod 一致。
7. 範圍：兒童檔案先由家長端透過 RLS 直接讀寫；OpenAPI 的 `POST /children` 與兒童短效 token（`/child-sessions`）待 T07 建立 Edge API 時實作。撤回同意、匯出與刪除家庭資料屬 T14。
8. 型別與 migration：`supabase/types/database.ts` 由 `generate_typescript_types` 產生，是 game 與 tests/rls 的唯一型別來源。migration 透過 Supabase MCP 套用，本機檔名版本與遠端一致（20261217080725）；之後改用鎖定版本的 Supabase CLI。
驗證：`pnpm test:rls` 對 dev project 執行 21 項，含跨家庭讀寫刪拒絕、未同意不可建兒童、偽造同意或成員拒絕、private schema 不對外、暱稱 DB 約束。家長 E2E 涵蓋同意、建兒童、重新整理、另一家庭看不到。測試帳號用 admin API 建立（不寄信），結束後刪除，已以 SQL 確認無殘留。
未完成：CI 尚未執行 RLS 與家長 E2E（需要 secrets，或改用本機 Supabase；已由 ADR-027 解決）；真實信件登入只做了人工流程設計，未自動化測試；同意書文字須法律審查。

## ADR-022｜T07 Edge API：session、attempt、hint
狀態：採用（T07 實作，待人工審核）。日期：2026-12-17。
背景：T07 驗收為「重送去重、版本固定」。T06 已把 `POST /children` 與兒童短效 token 延到本任務。BACKEND-ARCHITECTURE 要求 Edge 使用 workspace 共用的純函式，不得複製判分。
決策：
1. 架構：`supabase/functions` 成為 workspace 套件 `@learnquest/edge`，只有 `.` 一個公開 export。`createApi(deps)` 是與平台無關的 `Request → Response`，依賴兩個 port：`ParentGateway`（用家長 JWT 呼叫 Supabase，受 RLS 約束）和 `PlayStore`（service role，只在伺服器端使用）。`api/index.ts` 是 Deno 入口，用 Zod 驗證環境變數；缺漏時回 500，log 只列出缺少的變數名稱，不印值。
2. 打包：esbuild 0.28.2 把入口與 workspace 套件（contracts、learning）打成單一 ESM（`dist/api/index.js`，約 24KB，不提交）。Deno 執行的自家程式與 Vitest 測的是同一份。zod 與 supabase-js 改由 Deno 以 `npm:套件@版本` 匯入，版本取自 package.json 的鎖定版本（非精確版本時打包失敗）；全部打包時有 690KB，其中 zod 佔 443KB，無法透過 MCP 部署。pnpm 10 預設不執行 esbuild 的 postinstall；它的二進位檔由 optional dependency 提供，所以在 `pnpm-workspace.yaml` 用 `ignoredBuiltDependencies` 明確記錄這件事。
3. 路由（/v1）：`POST /children`、`POST /child-sessions`、`GET /levels`、`POST /sessions`、`POST /sessions/:id/attempts`、`POST /sessions/:id/hints`。CORS 只允許 `ALLOWED_ORIGINS` 列出的來源。每個回應都帶 `X-Request-Id`，錯誤格式為 `ApiError {code,message,requestId}`。所有請求與回應都經 contracts 的 Zod schema 驗證，OpenAPI 對應的 components 由 Ajv 測試確認一致。
4. 兒童 token：家長呼叫 `/child-sessions` 時，伺服器先確認兒童屬於家長的家庭（不屬於或不存在都回 403，不透露存在與否），再簽發 HS256 JWT（WebCrypto）：iss learnquest、aud learnquest-child、scope play、sub 為兒童 id、fam 為家庭 id，15 分鐘到期。簽章金鑰至少 32 bytes，只存在 function secret。
5. 重送去重：attempts 以 unique(session_id, client_event_id) 去重。同一 clientEventId 且內容相同（以 canonical JSON 比較）時，回傳已存的結果；內容不同時回 409 `event_conflict`。去重檢查先於 `session_closed` 檢查，所以結束後重送仍拿得到原結果。`is_first` 由 partial unique index `attempts_first_per_task` 保證每題只有一筆，併發衝突時重試。hint_events 以 event_id 為主鍵去重，提示次數由伺服器記錄，以 learning 的 nextHint／countHints 計算。
6. 版本固定：session 建立時寫入 `version_id`，之後的判分一律讀這個版本的 private_scoring（以 version id 快取解析後的關卡）。已發布版本由 trigger `guard_published_version` 禁止原地修改（SQLSTATE 55000）；改內容必須發布新版本並移動 `levels.current_version_id`。
7. 資料庫：新增 levels、level_versions、sessions、attempts、hint_events。五張表都啟用 RLS，且對 anon、authenticated revoke all，只有 Edge 的 service role 能讀寫。advisor 對此提出 INFO「RLS enabled, no policy」，屬刻意設計：兒童沒有 Supabase 帳號，前端不得直接寫入判分資料（AGENTS.md）。家長報告的讀取路徑在 T09 決定。
8. 範圍：`/sessions/:id/complete` 與獎勵屬 T08。premium 關卡一律回 403 `entitlement_required`，權益判斷待 T12。rate limiting 尚未實作，T14 壓測前補上。
9. 型別與 migration：migration 透過 Supabase MCP 套用，本機檔名與遠端版本一致（20261217083144）；`supabase/types/database.ts` 已重新產生。
驗證：edge 單元測試 26 項（fake store 的唯一性語意與 DB 相同）；contracts Ajv 一致性測試；`pnpm test:api` 以真實 adapter 對 dev project 執行 10 項：經 RLS 建立兒童、未同意拒絕、跨家庭 token 拒絕、列出關卡、5 個併發重送只存 1 筆、不同內容 409、發布 v2 並封存 v1 後舊 session 仍用 v1 判分而新 session 用 v2、已發布內容不可修改、提示重送與次數、家長 JWT 讀不到五張表。測試結束後已以 SQL 確認無殘留。
未完成：`test:api` 需要 dev secrets，尚未接入 CI；advisor 的 INFO 提到 sessions(family_id, child_id) 等三個複合 FK 沒有涵蓋索引，資料量小時不影響，T14 壓測時一併處理；本機沒有 Supabase CLI，部署透過 Supabase MCP 上傳打包檔，之後改用鎖定版本的 CLI。
部署（dev）：2026-12-17 以 verify_jwt=false 部署 `api` 版本 1（API 自行驗證家長 JWT 與兒童 token）。冒煙測試：無 token、偽造兒童 token、無效家長 token 皆回 401 ApiError；未知路由 404；允許來源的 CORS 預檢有回 allow-origin，其他來源沒有。環境變數驗證通過（未回 500）。

### ADR-020 補記｜2026-12-17 V01 概念稿定稿

使用者確認五張 r1 概念稿並同意開始實作。村莊插圖以 WebP 限開發及 E2E 模式載入，授權審查前不進 production。試玩以 React 呈現探索按鈕與文字，Phaser 依互動狀態繪製程式生成的蘋果與藤籃，沿用 typed events。概念稿核准不涵蓋教材、素材使用權、效能或兒童試玩驗收。正式村莊仍依分層地圖與角色規格製作。

## ADR-023｜T08 地圖、進度與獎勵
狀態：採用（T08 實作，待人工審核）。日期：2026-12-17。
背景：T08 驗收為「重玩不重複發獎」。GDD：首次完成獲 10 星（暫定），重玩不重複發放；星星只解鎖裝飾，不可購買或兌現；離開可恢復已提交任務；錯誤提供提示，不扣獎勵；禁止連續登入懲罰。DEVELOPMENT-SPEC §6：完成、獎勵、熟練度更新以資料庫交易執行，重試返回既有結果。
決策：
1. 獎勵帳本：新增 `reward_ledger`（family_id、child_id、session_id、level_id、reason、amount），以 unique(child_id, level_id, reason) 保證每個孩子每關只有一筆 `first_completion`。RLS 開啟，對 anon／authenticated revoke all，只由 Edge service role 存取（F06：伺服器發獎，前端不得寫入）。星數常數 `FIRST_COMPLETION_STARS = 10` 放在 contracts。
2. 完成交易：`public.complete_session(session_id, reward)`（SECURITY INVOKER，只授權 service_role）在同一交易內鎖住 session、確認釘選版本的每一題都有答對紀錄、標記完成並以 `on conflict do nothing` 發獎。已完成的 session 重送回原結果（duplicate=true）；有題目未答對回 409 `level_incomplete`（新增錯誤碼）；放棄的 session 回 `session_closed`。
3. API：新增 `POST /sessions/{id}/complete` → {firstCompletion, starsAwarded, totalStars, duplicate}。`GET /levels` 每關加上 completed、stars，並回傳 totalStars；完成狀態以首次完成獎勵判斷，不另建進度表。
4. 恢復進度：sessions 新增部分唯一索引，同一孩子同一關最多一個 active session。`POST /sessions` 先找進行中的 session 接續（仍用原本釘選的版本），否則建立新的；併發建立時唯一索引衝突就改為接續。回應新增 resumed 與 progress {solvedTaskIds, hintsUsed}；game-core 新增純函式 `resumeLevelFlow`，從第一個未答對的題目開始，並顯示已看過的提示。
5. 兒童模式前端：家長中心每個兒童有「開始遊玩」，以家長 JWT 呼叫 `/child-sessions` 取得 15 分鐘兒童 token，只存在記憶體（重新整理或離開兒童模式即清除）。新增 `/play/map`、`/play/level/:levelId`、`/play/result`，全部 lazy 載入。沒有 token 或 token 到期回家長中心並說明已保存進度。作答與提示由伺服器記錄；網路錯誤時以同一個 clientEventId 重送。付費關卡顯示「尚未開放」，不對兒童顯示購買入口。重玩結果頁肯定練習，但明確說星星只在第一次完成時獲得。
6. 範圍：技能熟練度（最近 5 筆未提示首次作答）由 T09 家長報告從 attempts 計算，T08 不建 skill_progress。星星換裝飾（inventory）不在 T08。兒童模式回家長區的重新驗證（F03）、兒童 token 續期待後續任務決定；目前 token 到期即回家長中心，已提交的題目會恢復。
驗證：
- 單元：edge 37 項（含首次發獎、重送 duplicate、重玩不發獎、5 個併發完成只發一次、跨家庭 403、未答完 409、恢復進度、併發開始只有一個 active session）；game-core resumeLevelFlow 4 項；game 兒童模式 26 項（API client、家長頁開始遊玩、PlayLevel 重送同一 clientEventId、恢復、完成重試、token 到期、路由防護、地圖、結果頁）。
- `pnpm test:api` 對 dev project 17 項全數通過，含 T08 的 7 項：未答完 409、恢復進度、5 個併發完成帳本只有 1 筆、重玩 starsAwarded 0 且 totalStars 不變、併發開始只有一個 active session、跨家庭 403、前端角色不能直接呼叫 `complete_session`。
- E2E（真後端）：家長頁 → 開始遊玩 → 地圖 → 答錯與提示 → 答對一題後回地圖 → 再進入從第 2 題繼續 → 首次完成得 10 星 → 再玩一次只顯示練習鼓勵、星星仍為 10 → 地圖顯示已完成 · ⭐ 10 → 帳本只有 1 筆 → 離開兒童模式後 /play 回家長中心。
- migration 透過 MCP 套用（20261217090204），型別已重新產生；Edge Function `api` 版本 2 已部署 dev。advisor：reward_ledger 列入預期的 INFO「RLS 無 policy」；未新增其他 WARN。測試資料已以 SQL 確認清空。
未完成：test:api 與真後端 E2E 需要 dev secrets，尚未接入 CI；兒童 token 15 分鐘可能短於一關，續期方式待決定（已由 ADR-028 背景續期解決）；實機觸控與無障礙人工檢查未做。

### ADR-020 補記｜2026-12-17 森林市集預覽

第一題的橫直版構圖、兔子村長與題目文字由 React 呈現。開發與 E2E 透過延遲載入的 MarketStage 傳入素材網址，BootScene 以 HTMLImageElement 載入同來源透明圖檔。Phaser 透明畫布依公開題目資料逐顆繪製，保留原有 typed events、點選和拖曳區。正式建置不匯入待審素材，保留程式繪製的水果與籃子。素材核准後再評估正式整合。

### ADR-020 補記｜2026-12-17 果園與倉庫預覽

沿用市集的預覽隔離與 React／Phaser 分工。MarketStage 依公開題型選取橫直版背景與出題角色，三題共用同一個 GameStage。分配與排序以三欄對應三籃，保留鍵盤按鈕及拖曳的點選替代。版面限本次訪客試玩，未更動教材、事件或判分契約。

## ADR-024｜T09 家長報告
狀態：採用（T09 實作，待人工審核）。日期：2026-12-17。
背景：T09 驗收為「不足資料與提示排除」。LEARNING-ENGINE：最近 5 筆未提示首次作答、至少 4 筆正確且至少兩種情境才為初步掌握；不足 5 筆為 insufficient，其餘 practicing；只採伺服器確認的首次作答，提示以伺服器事件為準。PRD F05：報告區分練習、首次作答與提示，資料不足標示不足。LDD：錯因標籤僅為觀察假設，報告不宣稱臨床診斷。
決策：
1. 純函式：@learnquest/learning 新增 `summarizeSkill`（單一技能的熟練度）與 `summarizeSkills`（依技能彙整報告）。證據只取 `is_first` 且 `hints = 0` 的作答，依伺服器時間取最近 5 筆。「情境」採 T07 已記錄的 `context_key`（題型：分配、比較、排序）。門檻常數 `MASTERY_SAMPLE_SIZE`、`MASTERY_MIN_CORRECT`、`MASTERY_MIN_CONTEXTS` 放在 contracts，learning、Edge 與 UI 共用。
2. 期間：`GET /children/{id}/report?from&to`（ISO 8601，皆可省略），預設最近 30 天，最長 366 天。熟練度使用 `to` 以前的全部證據（期間只影響計數），避免短期間的報告把已累積的證據顯示成「資料不足」。計數只算期間內：首次作答（總數、答對、用了提示）、再試次數、錯因標籤次數；練習摘要另計開始關卡、完成關卡、作答與提示次數。
3. 權限：家長 JWT 先經 RLS 的 `findOwnChild` 確認是自己家庭的孩子，再以 service role 讀取該孩子的資料。別的家庭的孩子、不存在的 id 或格式錯誤的 id 一律回 403 `forbidden`，不能藉此探測。兒童 token 不能讀報告（401）。回應不含暱稱或作答內容。讀取以 `REPORT_ATTEMPT_LIMIT = 2000` 筆為上限：每個技能只需要最近 5 筆證據。
4. 不建 skill_progress 表、不新增 migration：報告於讀取時從 attempts、hint_events、sessions 計算。資料量變大時，再於 T14 評估彙總表或索引。
5. 前端：家長中心每位孩子新增「學習報告」連結，連到 `/parent/report/:childId`（lazy）。報告頁有載入、錯誤重試、無權限（單一中性訊息）、未登入轉 /login、無資料等狀態。技能卡以文字標示「資料不足／練習中／初步掌握」，不只靠顏色區分；「資料不足」會說明目前有幾筆、滿 5 筆才判斷。頁面註明「這是學習觀察，不是正式評量或診斷」。
6. 範圍：`recommend(skills, prerequisites)` 需要技能先備關係與年級起始關卡資料，目前教材尚無這些資料，延後到教材審核後台（T10）或之後的任務，不在 T09 自行定義。從兒童模式回到家長區時的重新驗證（F03），仍待後續任務。
驗證：
- 單元：learning 熟練度 7 項與報告彙整 4 項（4/5、3/5、單一情境、提示排除、再試排除、只取最近 5 筆、期間外排除）；刻意破壞提示排除與再試排除時，測試都會失敗。contracts 報告 schema 與 OpenAPI component 以 Ajv 驗證一致。edge 報告 9 項（資料不足、提示排除仍顯示、4/5 兩題型、3/5、期間計數、401、跨家庭與格式錯誤 id 403、期間錯誤 400）。game 報告頁 5 項，家長中心連結 1 項。
- `pnpm test:api` 對 dev 21 項全數通過，含 T09 的 4 項：報告與資料庫的首次作答、提示、再試數一致；無資料期間為空；跨家庭、不存在的 id、兒童 token 被拒；B 家庭只看到自己孩子的資料。
- E2E（真後端，`api` 版本 3 已部署 dev）：家長中心 → 學習報告 → 5 筆首次作答中 1 筆用了提示時顯示「資料不足」（4 題）與「用了提示 1 題」→ 以鍵盤回家長中心；另一家庭只看到中性訊息；自己沒有作答的孩子顯示資料不足；未登入轉 /login。全套 E2E 52 項中 51 項通過；失敗的 1 項是 T05 訪客試玩，與 T08 時相同，該處有另一個進行中的 V01 視覺修改，本任務沒有更動。
- advisor 沒有新項目（只有既有的 RLS 無 policy INFO 與 accept_consent WARN）。測試後已以 SQL 確認 dev 資料清空。
未完成：test:api 與真後端 E2E 尚未接入 CI；recommend 與家長區重新驗證待後續任務；實機觸控與螢幕報讀器人工檢查未做。

### ADR-020 補記｜2026-12-17 村莊探索預覽

訪客可直接開始，亦可點村民接題。探索模式在前兩題答對後回村，沿用 level-flow 的 taskIndex 決定下一位村民，無額外判分、獎勵或持久化。React 透過 contracts 的 VillageEvents 與 game-core 的事件匯流排傳送目的地和暫停狀態，Phaser 回報出發與抵達。離場釋放匯流排與遊戲實例。預覽使用等角物件路網限定可走範圍，點到路外時移至最近的路徑節點。靜態村莊底圖與透明 Phaser 角色、特效分開，完整地形圖塊、獨立前景遮擋與碰撞層仍待製作。

### ADR-020 補記｜V01 村莊前景

沿用已核准的村莊構圖，由 Tiled foreground 物件層提供等角多邊形及遊戲座標的排序深度。Phaser 在建立場景時從同一張底圖裁出局部紋理，以角色腳底位置排序。前景邊界碰到主角上半身時降至 35% 不透明度，減少動態效果模式直接切換。輪廓只用於顯示，行走仍依小徑路網。更換底圖時須同步校對輪廓。沿用開發與 E2E 預覽限制。

### ADR-020 補記｜V01 村莊地形碰撞

Tiled collision 物件層使用投影到畫面後呈順時針的凸多邊形，與前景裁切分開。每個物件的 destination 必須是已定義的村莊停靠點。建立路網時，用分離軸測試檢查完整線段，包含恰好碰到邊界的情形。若小徑穿越地形，拒絕載入該地圖，保留直接開始任務的入口。

玩家腳底中心沿小徑移動。點選優先順序為村民、地形、探索點、最近的小徑節點。點選地形沿用原有的到站事件與接任務流程，不改變任務順序。

## ADR-025｜T10 教材審核後台
狀態：採用（T10 實作，待人工審核）。日期：2026-12-17。
背景：T10 驗收為「未審核不可發布」。PRD F08：草稿、審核、發布、封存，發布版本不可變。USER-FLOW：教材編輯→草稿→另一位審核者→發布。CONTENT-SCHEMA：schema→語意驗證→授權→教師審核→實機→發布。DEVELOPMENT-SPEC：`POST /admin/levels/:id/publish`（審核者），管理員角色由伺服器驗證，audit_logs。
決策：
1. 資料庫保證：新增 migration（staff_roles、audit_logs，level_versions 加 author_id、submitted_at、reviewed_at、review_note）。由 trigger 限制狀態變化：新版本只能以 draft 建立；狀態只能 draft→in_review→draft／published，或 published→archived；發布時審核者必須持有 reviewer 角色，且不可是作者；審核中的內容不可修改。levels.current_version_id 只能指向 published 版本，每關最多一個 published。即使 service role 或腳本直接寫表，也無法跳過審核；不關閉 RLS。
2. 角色：staff_roles（editor、reviewer）只由營運者以 SQL 授予，不提供自助申請或前端授權；同一人可兼兩種角色，但仍不能發布自己寫的版本。staff_roles 與 audit_logs 開啟 RLS，並對 anon／authenticated revoke all。
3. 交易函式：`admin_create_level`、`admin_save_draft`、`admin_transition_version`（submit、reject、archive）、`admin_publish_version`，皆為 SECURITY INVOKER、只授權 service_role，函式內會再檢查角色，並在同一交易寫入 audit_logs。發布時先下架舊版、封存，再發布新版並設為 current；重送時回傳原結果。封存時先把關卡從地圖下架。
4. API：Edge `api` 新增 `/admin/me`、`/admin/levels`（GET、POST）、`/admin/levels/{id}`、`/admin/levels/{id}/drafts`、`/admin/levels/{id}/publish`、`/admin/versions/{id}/submit|reject|archive`。登入方式與家長相同（Supabase Auth），角色以伺服器上的 staff_roles 判定。儲存草稿與發布前都會跑完整的教材驗證（schema、語意、答案可達），內容的 levelId 與年級也必須與關卡相符。發布時須確認三項：課綱／年級、素材授權、實機試玩（皆為 true）。新增錯誤碼 `invalid_transition`、`already_exists`（409）。
5. 後台 app（apps/admin）：React Router，頁面為 /admin/login（工作人員登入連結；不建立新帳號，未開通的信箱也回同樣訊息）、/admin/levels（列表與新增關卡）、/admin/levels/:levelId（版本、JSON 編輯器、送審、退回附意見、勾選確認後發布、封存、以舊版建立新草稿，作為回退方式）。前端會先跑一次相同的驗證並列出問題；審核頁以文字呈現題目與提示。
6. 範圍：營運者授權角色的介面、AI 草稿、素材上傳與授權紀錄的實際檔案，不在 T10 範圍。admin 的 API client 與 Supabase client 是從 game 複製的小型模組；是否抽成共用 package，待第二個使用者出現時再評估。

### ADR-020 補記｜V01 音效預覽

由 GuestDemo 管理單一 Web Audio 音效通道，依村莊出發、抵達事件及已接受的答題回饋播放。Phaser 保持 noAudio。只在使用者開啟後建立 AudioContext，合成波形按需快取。暫停或換場景停止音源，靜音、背景化、離頁及卸載時釋放音訊資源。沿用文字回饋，音效不影響判分或任務狀態。設定不寫入瀏覽器儲存空間。僅供開發與 E2E 預覽。

### ADR-025 補記｜登入信限流

寄送登入連結收到 HTTP 429 或 `over_email_send_rate_limit` 時，後台提示稍後再試，不自動重寄。使用者可前往教材管理沿用既有工作階段，仍由 StaffGate 與伺服器檢查權限。提示不顯示帳號註冊狀態。

### ADR-025 補記｜T10 工作人員密碼登入

後台預設使用 Supabase Auth 信箱與密碼登入，保留登入連結供首次登入與忘記密碼時使用。通過職員檢查後，可在教材管理頁為目前帳號設定至少 12 個字元的密碼。密碼由本人直接送交 Supabase Auth，前端不保存密碼，不建立帳號或授予角色。信箱與密碼驗證失敗使用相同提示。教材操作仍由伺服器驗證職員角色。

## ADR-026｜T12 金流 sandbox 與權益
狀態：採用（T12 實作，待人工審核）。日期：2026-12-17。
背景：T12 驗收為「驗簽、取消、重送」。CROSS-PLATFORM-BILLING 規定 P0 只做 Web sandbox，且供應商待選；伺服器驗證交易與 webhook、去重，處理退款、取消、到期，統一家庭權益，不信任前端；家長重新驗證後才可購買。PRD F07：家長確認價格、可取消，取消後保留免費關卡與紀錄。AGENTS：不得啟用真實收費。
決策（使用者選擇：供應商中立；近期登入才可購買）：
1. 供應商中立：以 PaymentGateway 介面隔離供應商，P0 只實作內建模擬供應商（BILLING_PROVIDER=sandbox）。它代替供應商的付款頁與 webhook，用 PAYMENT_WEBHOOK_SECRET 簽章（`LearnQuest-Sandbox-Signature: t=<unix>,v1=<HMAC-SHA256("t.body")>`，時間誤差容許 300 秒），再走與 `POST /billing/webhook` 相同的驗簽、去重、套用流程。沒有卡號，也不連外部帳號，不會扣款。選定真實供應商後只需新增 adapter，正式環境不得設定 sandbox。
2. 資料：新增 migration（billing_checkouts、subscriptions、payment_events），皆開啟 RLS 並對 anon／authenticated revoke all，只有 Edge API（service role）能存取。`billing_apply_event` 在同一交易內處理：先寫入 payment_events，以 (provider, event_id) 主鍵去重；再依 last_event_at 判斷亂序，較舊的事件標為 stale；收到不認識的訂閱時不記錄，回 409，讓供應商之後重送。每個家庭同時最多一筆 active 訂閱。權益不另存欄位，依「status=active 且 current_period_end > 現在」計算。
3. 狀態：checkout.completed 建立訂閱；subscription.canceled 只設 cancel_at_period_end，到期前仍可玩付費關卡；expired、refunded 立即失去權益；renewed 延長期間。取消後免費關卡與學習紀錄全部保留。
4. 重新驗證：購買與取消要求這次登入在 10 分鐘內（RECENT_AUTH_MAX_AGE_SECONDS）。依據是 Supabase access token 的 `amr` 登入時間，先經 auth.getUser 驗證；token 刷新不會延長這個時間。超過時回 403 `reauth_required`，前端寄登入連結回 /parent/billing。同一機制之後可給隱私匯出、刪除（T14）使用。
5. API：`GET /billing/subscription`、`POST /billing/checkout`（planId → checkoutUrl）、`POST /billing/cancel`、`POST /billing/webhook`（無 bearer，驗簽）、`POST /billing/sandbox/checkouts/{id}/complete`（僅 sandbox）。他家或不存在的 checkout 一律回 403。未設定金流 secret 時只有 /billing/* 回錯誤，其餘 API 不受影響。webhook 仍放在 `api` function 內（BACKEND-ARCHITECTURE 允許獨立 URL，之後若需要再拆出）。
6. 兒童端：`GET /levels` 新增 `locked`，由伺服器依家庭權益判斷；`POST /sessions` 在未訂閱時對付費關卡回 entitlement_required。兒童模式不顯示價格，也不提供購買入口，只顯示「需要家長開通」。
7. 方案：P0 只有月費 NT$299，這是 PRODUCT-PROPOSAL 的試算價，不是定價；正式價格、條款與供應商待商業決定。
範圍外：真實供應商、發票、退款操作介面、App 內購（P2）、交易資料的保留與隔離（T14）。

## ADR-027｜CI 接入真後端測試（RLS、Edge API、E2E）
狀態：採用。日期：2026-12-17。
背景：T06–T12 的 `test:rls`、`test:api` 與真後端 E2E 只在本機以 .env.local 執行；CI 少了這些設定時，真後端 E2E 會被 skip，看起來卻是通過。CI-CD-PIPELINE 要求 PR 跑 E2E 與 RLS，而且 GitHub secrets 要按環境隔離。
決策：
1. CI 拆成兩個 job。`verify` 不用任何 secret，執行 lint、typecheck、unit、build。`backend` 在 verify 之後執行，連 learnquest dev project 跑 test:rls、test:api、test:e2e；不連 staging 或 production。
2. 設定放在 GitHub Environment `dev`：variables `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`（公開值，也用於 build 的 VITE_SUPABASE_URL／VITE_SUPABASE_ANON_KEY）；secret 只有 `SUPABASE_SECRET_KEY`，而且只注入跑測試的那一步，install 與 build 拿不到。
3. CI 設 `REQUIRE_SUPABASE=1`：缺少任一值時，真後端 E2E 直接失敗，不再 skip；test:rls／test:api 原本就以 Zod 驗證環境變數，缺值即失敗。
4. 共用 dev 資料庫：`concurrency: dev-supabase` 讓同一時間只有一個 backend job，且不中途取消，避免清理被跳過。測試資料一律用隨機 id，結束時清除。
5. Fork 來的 PR 拿不到 secrets，backend job 不執行；只有同 repo 的 push 與 PR 才跑。
驗證：在乾淨 worktree（無 .env.local，VITE_* 只來自環境變數）模擬 backend job：test:rls 21/21、test:api 30/30、E2E 50/50，無 skip；缺少 secret key 時 E2E 以 REQUIRE_SUPABASE 錯誤失敗。
GitHub 實跑：Environment `dev` 已建立並填值（值直接由 .env.local 寫入，未經對話）。run 50067697822（f5f0fab）verify 與 backend 通過，E2E 49 通過、1 flaky（play.spec「歡迎回來！」5 秒內未出現，重試通過）；afcdf9b 將 play.spec 斷言改用 BACKEND_EXPECT_TIMEOUT（15 秒）後，run 50070335236 為 RLS 21/21、API 30/30、E2E 50/50，無 flaky、無 skip。ADR-021～024 所列「test:api／真後端 E2E 尚未接入 CI」由此解決。
未完成：Edge Function 與 migration 仍由人工部署，不在 CI 自動化範圍；flaky 只觀察一次，若再發生需查明後端哪一步慢。

### ADR-020 補記｜V01 村莊配樂

可步行的村莊管理獨立 Web Audio 音樂通道。只有玩家開啟時才建立音訊環境並請求本機 OGG，載入或解碼失敗改試 MP3。配樂使用解碼後的循環音源，暫停探索時保留進度。關閉、背景化、離開村莊時取消下載並釋放播放資源，避免切回頁面自動出聲。音樂開關與音量不影響提示音。配樂不進入正式建置，行動裝置解碼記憶體與循環銜接待實測。

### ADR-020 補記｜V01 村莊任務與導航

沿用村莊底圖和村民圖集作為導航縮圖，不新增下載依賴。以既有任務索引表示進度，以 aria-current 標示當前任務，以 aria-pressed 表示目的地。沿用鍵盤按鈕和地圖兩種操作。React 使用 CSS Grid 安排橫直版區域，地圖維持 16:9。橋接層以 ResizeObserver 同步 Phaser 畫布與輸入比例，卸載時解除監聽。暫停鍵移出地圖，避免遮蔽任務標誌。

### ADR-020 補記｜V01 任務回饋與過關印章

預覽依照 level-flow 的任務索引與當題回饋顯示進度。答對時以對應村民的文字說明完成的操作，答錯時沿用既有分級提示。完成畫面重用村莊插畫和村民圖集，印章只代表當次試玩已完成的任務，不計星等、不寫入獎勵。DOM 動畫使用原生 CSS，僅在允許動態效果時播放。按鈕不等待動畫結束，離開畫面即移除動畫元素。

### ADR-020 補記｜V01 瀏覽器渲染驗收

村莊及帶插畫的試玩任務使用 Phaser Canvas 2D。一般關卡和正式版試玩沿用 Phaser AUTO。三組單一 worker 測試中，改用 Canvas 後，分配任務的平均回呼間隔由 54–60 ms 降至約 17 ms，村莊最長間隔也縮短。此選擇限目前使用精靈與平面插畫的 V01 預覽。無頭瀏覽器排程受測試環境影響，仍需在目標裝置實測後決定正式版設定。詳見[瀏覽器驗收報告](../09-visual/v01/BROWSER-AUDIT.md)。

## ADR-028｜兒童 token 背景續期
狀態：採用。日期：2026-12-18。
背景：兒童 token 有效 15 分鐘（ADR-022），一關 10–15 分鐘，連續玩時可能在關卡中途到期而被送回家長區（ADR-023 未完成項）。家長區目前沒有其他敏感操作需要比照 T12 的重新驗證（刪除與匯出屬 T14），故本次只處理 token 續期。
決策（使用者選擇：背景自動續期）：
1. 只改前端：兒童模式開啟期間，於 token 到期前 2 分鐘（RENEW_LEAD_MS）以本裝置上的家長登入再呼叫 `POST /child-sessions` 取得新的 15 分鐘 token；伺服器、契約與 token 有效期不變，外流風險不變。
2. 失敗處理：401／403（家長已登出或失去該兒童）即停止續期，舊 token 到期後依原流程回家長區；網路或 5xx 每 30 秒重試（RENEW_RETRY_MS），直到來不及在到期前完成。
3. 關卡不中斷：PlayLayout 每個兒童只建立一個 PlayApi，每次請求時讀取最新 token；續期只替換 store 中的 token，不會讓關卡重新載入。
4. 防止迴圈：若新 token 在本機時鐘看來已需立即續期（時鐘偏差），保留該 token 但不再續期。離開兒童模式或換兒童時停止續期，並忽略晚到的回應。
驗證：renewal 單元測試 8 項（假時鐘：40 分鐘連續續期、拒絕即停止、暫時失敗重試、時鐘偏差不迴圈、晚到回應忽略、停止後不續期）；路由測試 2 項（續期不重新開始關卡、離開即停止）；真後端 E2E 以 Playwright clock 快轉 13.5 分鐘，確認續期請求成功且下一個 `/sessions` 帶新 token。
未完成：裝置時鐘大幅偏差時續期時點不準，偏快時提早停止，偏慢時可能先收到 401 而回家長區；與 T14 隱私操作的重新驗證一併再評估。

## ADR-029｜V01 staging 試玩建置與部署
狀態：採用。日期：2026-12-18。
背景：V01 手機試玩原本放在 舊版 Cloudflare Pages 專案，其暫存建置腳本未納入版本控制，無法由 repo 重現。使用者改用 `learnquest-staging`，並要求由本工作接手部署。ADR-020 規定 V01 插圖在授權審查前不進 production。
決策：
1. 新增 Vite `staging` 模式（`pnpm --filter @learnquest/game build:staging`，輸出 dist-staging）：GuestDemo 與 V01 素材同 dev／E2E 模式載入；apps/game/.env.staging 以空值覆蓋 .env.local，家長區與兒童模式維持「未設定」，建置不含任何 Supabase 專案網址或金鑰。
2. 只部署到 Cloudflare Pages 預覽分支（預設 `learnquest-staging` 的 `mobile`），且必須在 Cloudflare Access 之後。Access 應用程式涵蓋 `mobile.learnquest-staging.pages.dev` 與 `*.learnquest-staging.pages.dev`（個別部署網址）。
3. `node scripts/deploy-staging.mjs` 部署前以未登入請求確認分支網址與萬用網域都導向 Access，否則拒絕；apps/game 或 packages 有未提交變更也拒絕，讓每次部署對應一個 commit。部署後再檢查分支與新部署網址，任一未受保護即刪除該部署。wrangler 以 `pnpm dlx wrangler@4.175.0` 固定版本執行，不加入依賴。
4. 範圍：這是授權審查前的內部試玩，不是 production；正式部署仍依 CI-CD-PIPELINE 另立任務並經人工核准。
驗證：staging 建置不含 dev project ref 或 publishable／secret key；Access 設定後，分支網址、個別部署網址與靜態檔皆 302 導向 Access 登入。
部署：`c4354696`（commit 06585e9）部署至 `learnquest-staging` 的 `mobile` 分支，分支、部署網址與 /demo 未登入皆導向 Access；舊佔位部署 `5366f0ff` 與舊專案 已依使用者指示刪除。2026-12-18 再部署 `49449f11`（commit 8a92b85，含 ADR-030），分支與部署網址未登入皆導向 Access，staging 建置不含 E2E 診斷與私有答案。
未完成：實機完成三題與小星仔孵化仍待人工驗收。

## ADR-030｜V01 G3 工程驗收：特效預算、村莊清理診斷與私有答案檢查
狀態：採用。日期：2026-12-18。
背景：V01 驗收清單 G3 仍有五項工程項目未勾：鍵盤與點選替代、HUD 規格、離場清理、背景音訊、粒子上限與低效能模式，以及 bundle 不含私有答案。BROWSER-AUDIT 記錄了三個缺口：村莊遊戲未納入 E2E 診斷、bundle 檢查不涵蓋私有答案、音訊只測 pagehide。
決策：
1. 特效預算放在 `apps/game/src/game/config/effects.ts`：
   - `MAX_SPARKLES = 6`，一次只允許一組星光，前一組淡出後才可能出現下一組。
   - 淡出 620 ms（`SPARKLE_FADE_MS`），遠低於每秒 3 次閃爍的光敏上限。
   - 抵達蘑菇圈只觸發一次，停留不重播。
2. 低效能模式（`EffectsLevel = 'low'`）由裝置自動判定，不新增設定 UI：
   - 觸發條件為 Save-Data、`deviceMemory ≤ 2` 或 `hardwareConcurrency ≤ 2`。
   - 瀏覽器沒提供的提示（例如 Safari 沒有 deviceMemory）不會單獨降級。
   - 低效能時關閉星光、蝴蝶與水波這類純裝飾，保留角色移動、風車與所有玩法提示。
   - prefers-reduced-motion 維持原行為：所有動畫停止。
   - 門檻是初版推估，需以 G4 實機結果校正。
3. 村莊遊戲納入 E2E 診斷，只在 `VITE_E2E_DIAGNOSTICS=true` 時記錄，正式與 staging 建置不含：
   - `village()` 回報掛載中的村莊數、特效等級與星光統計（當下、峰值、次數）。
   - 每次離場記錄殘留的 tween 與場景監聽器數。
   - 離場時先停止 scene 再銷毀 game，與 game-bridge 的順序一致。
4. 私有答案檢查擴充 bundle-secrets E2E：
   - 讀取 `content/fixtures/*scoring.json`，以「任務 id＋規則」與「levelId＋rules」為比對字串。
   - 去除引號與空白後比對，涵蓋壓縮後物件、JSON 字串與原始檔。
   - 掃描範圍為 game、e2e、admin 建置，存在時加上 staging 建置，以及兩個 app 的 public 目錄。
   - 試玩答案表依 ADR-019 本來就公開，且使用自己的任務 id，不在比對範圍。
驗證：
- 新增 tests/e2e/v01-g3.spec.ts，共 5 項：
  - 只用 Tab／Enter／Space 完成三任務與 HUD 暫停。
  - 兒童文字至少 20 px，HUD 觸控區至少 48 px。
  - 背景時音效與音樂皆停止，回到前景不自動恢復。
  - 兩次離開村莊後遊戲數歸零，tween 與監聽器殘留皆為 0。
  - 星光峰值 6、一次觸發且淡出；低效能裝置為 0。
- bundle 檢查先以植入的答案檔驗證會失敗，再移除。
- effects 單元測試 7 項。
未完成：
- 低效能門檻、GPU 與記憶體使用需在 G4 實機量測。
- 正式素材取代佔位與 ASSET-MANIFEST 授權核准屬美術與人工審核，不在本 ADR 範圍。

## ADR-031｜V01 G4 手機量測模式
狀態：採用。日期：2026-12-19。
背景：G4 裝置表要填載入量、平均與最差幀時間，但 2026-12-19 的實機測試沒有這些數字。手機上不方便接遠端除錯工具。
決策：
1. `/demo?measure=1` 顯示量測面板，只存在 dev、E2E 和受 Access 保護的 staging 建置。production 建置中這段程式是常數 null，不會包含在 bundle 裡；E2E 會檢查 production bundle 沒有「量測模式」字串。
2. 量測內容：
   - 載入量：Resource Timing 的 transferSize 總和，含 HTML。瀏覽器回報 0 時（快取命中，或瀏覽器不提供）改用 encodedBodySize，並標示「部分為估算」。
   - 幀時間：requestAnimationFrame 間隔，依場景分開統計（村莊、比較、分配、排序、成果），每 500 ms 檢查一次目前場景。統計值為平均、p95、最差，以及超過 50 ms 的長幀數。
   - 其他：reduced motion 狀態（會即時更新）、特效等級（ADR-030）、切到背景的次數、螢幕與 CPU／記憶體提示。
3. 跨越背景的間隔不計入，避免回到前景時出現一個假的超長幀。統計用 1 ms 直方圖，記憶體用量固定。
4. 隱私：只在本機計算，不傳送、不儲存、不寫 log。「複製結果」把報告放進剪貼簿，內容只有 UA 和裝置規格，沒有兒童資料；剪貼簿無法使用時改顯示文字框，讓使用者手動複製。
5. 面板可收合成一個 48 px 的按鈕，避免遮住遊戲。量測時建議收合，因為面板每 500 ms 更新一次，本身也會佔用少量資源。
驗證：frame-stats 單元測試 5 項；measure E2E 2 項：
- 沒帶參數時不顯示面板，production bundle 不含量測模式。
- 載入量、reduced motion 即時切換、村莊與比較兩個場景的幀時間、複製報告、重設，以及按鈕至少 48 px。
未完成：rAF 間隔是瀏覽器排程的節奏，不等於 GPU 實際呈現的幀數。iOS 低耗電模式會把畫面限制在 30 FPS，量測時要註明。

## ADR-032｜市集任務提示改為對話框；點擊只接受畫布上的按下
狀態：採用。日期：2026-12-19。
背景：使用者回報，市集任務的提示清單出現在一頁版面之外，容易被忽略。重現結果：
- 提示接在遊戲畫面下方，只能靠捲動帶進畫面。
- 捲動後，HUD 和題目被推出畫面（1280×720），手機上提示則貼在瀏覽器工具列的位置。
修正時另外發現 T03 手勢有一個舊錯誤：點擊疊在作答區上方的 HTML 按鈕，會同時選到底下的物件。Phaser 4 在 window 上監聽按下與放開，並依座標判斷碰到哪個物件。
- 1280×720 下，按提示卡的「再一個提示」會勾選左籃，滑鼠與觸控都會發生。
- 暫停對話框的「繼續冒險」也會。
決策：
1. 只限 V01 市集版面：提示改用模態對話框「村長的提示」，與暫停的對話框同一種形式，不再列在版面下方。
   - HUD「提示」第一次按時給第一個提示並打開對話框；對話框內有「再一個提示」，提示給完後就不再顯示這個按鈕。
   - 關閉後，HUD 按鈕的名稱變成「看提示」，只會重新打開對話框，不會增加提示次數。
   - 按「知道了」或 Escape 關閉，焦點回到 HUD 按鈕。
   - 正式版兒童關卡（PlayLevel）和非預覽版的試玩版面不變。
2. gestures.ts 的點擊與拖曳只接受在遊戲畫布上開始的按下（`pointer.downElement === canvas`）。
   - 點擊必須按下與放開都在同一個物件上。
   - 從畫布外開始的拖曳一律忽略：物件不移動，也不觸發放下。
   - Phaser 的 window 事件保留，所以拖曳到畫布外放開仍然正常。
驗證：
- v01-g3 新增 4 種視窗尺寸的提示測試：提示卡完整在畫面內、頁面不捲動、「再一個提示」會增加條目、「看提示」只重看不增加，按鈕至少 48 px，鍵盤與 Escape 可操作。
- 同一組測試也檢查：按提示卡和暫停對話框的按鈕後，題目選項都沒有被選取。修正前這個檢查在 1280×720 會失敗。
- GuestDemo 單元測試改為對話框流程。T03 templates 測試（拖曳、點選替代）照樣通過。

## ADR-033｜正式兒童關卡的提示移到頂部列並改為對話框
狀態：採用。日期：2026-12-19。
背景：ADR-032 只修了 V01 試玩。檢查正式兒童關卡（PlayLevel，T08）後發現問題更嚴重：「提示」按鈕排在遊戲畫面和所有作答按鈕下方。剛進入題目時，按鈕頂端的位置如下：
- 390×664：817 px
- 375×553：809 px
- 844×390：989 px
- 1280×720：1090 px
四種尺寸都要往下捲才看得到按鈕。按下後，提示文字在 390×664 也只露出上半部。
PlayLevel 還是 T03 的佔位版面，改成一頁式版面屬於 V01 通過後的量產工作（T11／T13），本次不做。
決策：
1. 「提示」移到關卡頂部列，和「回地圖」並排，頂部列設為 sticky：孩子往下捲去按作答按鈕時，按鈕仍在畫面上。
   - 原本的 E2E 也證實了這一點：只移到頂部、不設 sticky 時，作答後按鈕又捲出畫面。
2. 提示改用模態對話框，形式比照 ADR-032。
   - 第一次按會向伺服器要提示並打開對話框；之後按鈕名稱變成「看提示」，只重新打開，不會再呼叫 API。
   - 對話框內有「再一個提示」。
   - 拿提示時顯示「正在拿提示…」。連線失敗時，錯誤訊息和「再試一次」顯示在對話框內，因為底下的頁面在對話框打開時無法操作。重試沿用同一個 clientEventId。
3. 伺服器記錄提示、`no_more_hints` 與 401 的處理都不變。
驗證：
- PlayLevel 單元測試：提示對話框、「再一個提示」、重看不會再次呼叫 API、恢復進度後可以重看提示，以及連線失敗時在對話框內重試且 clientEventId 相同。
- play.spec（真後端）：作答後提示按鈕仍完整在畫面內，對話框也完整在畫面內。
- jsdom 的 dialog 替身移到 apps/game/src/vitest.setup.ts，GuestDemo 與 PlayLevel 共用。
未完成：
- 無頭 Chromium 使用軟體 WebGL 時，sticky 列蓋過畫布後，截圖中的畫布有一塊沒有重繪；拿掉 sticky 就不會出現。改用 GPU（ANGLE Metal）的 Chromium 重測則畫面完整，判斷是無頭環境的繪圖問題。
- 正式兒童關卡目前不在 staging 上，實機確認待兒童模式可以在測試環境使用時補做。

## ADR-034｜統一 LearnQuest 名稱

介面使用 LearnQuest，工作區與套件使用 `learnquest` 和 `@learnquest/*`，瀏覽器診斷使用 `__LEARNQUEST_DIAG__`。備份壓縮檔只改檔名，保留原始封存內容。

兒童憑證的簽發者與受眾改為 `learnquest` 和 `learnquest-child`。更新 API 時須同步更新簽發與驗證端，舊憑證需重新簽發。沙盒付款測試使用 `LearnQuest-Sandbox-Signature`。此變更不遷移資料庫或修改權限。

## ADR-035｜家長 PIN：兒童模式後鎖住家長區
狀態：採用。日期：2026-12-19。
背景：PRD F03 要求「家長區重新驗證」，USER-FLOW 寫明「家長入口 → 重新驗證 → 報告／訂閱／隱私」。原本孩子按「離開兒童模式」就直接回到家長區，可以看報告、管理兒童檔案。家長只用信箱連結登入，沒有密碼；付款已經在伺服器端要求 10 分鐘內登入過（ADR-026）。T11 讓真實家庭試用前必須補上（T11-PLAN D7）。使用者在三個做法中選了家長 PIN，另外兩個是：
- 大人題目閘門：小二、小三擋不住。
- 每次寄信箱連結：太麻煩。
決策：
1. **家庭 PIN：** 每個家庭一組 4–6 位數字的 PIN。
   - 第一次讓孩子開始遊玩前要先設定，輸入兩次。
   - 設定第一組 PIN 不需要重新登入；之後要更改（包括忘記 PIN），需要 10 分鐘內登入過，和付款共用 `RECENT_AUTH_MAX_AGE_SECONDS`。更改後清除錯誤次數和鎖定。
2. **伺服器端：** migration `20261219043211_parent_pin`。
   - `family_pins` 表只存 bcrypt 雜湊（pgcrypto，cost 8），開 RLS，並撤銷 anon／authenticated 的所有權限。
   - 三個函式 `family_pin_status`、`set_family_pin`、`verify_family_pin` 只授權 service_role。
   - `verify_family_pin` 鎖住該列後比對：連續錯 5 次（`PARENT_PIN_MAX_ATTEMPTS`）就鎖 15 分鐘（`PARENT_PIN_LOCK_SECONDS`）。鎖定期間連正確的 PIN 也不比對。
   - 端點：`GET /family/pin`、`POST /family/pin`、`POST /family/pin/verify`。家庭一律由家長 JWT 決定，因此無法讀取、驗證或設定別的家庭的 PIN。
   - 驗證結果以 200 回傳 `ok`／`incorrect`（附剩餘次數）／`locked`（附解鎖時間）／`not_set`，不新增錯誤碼。設定 PIN 用 POST，不用 PUT，因為 CORS 只允許 GET、POST。
3. **前端：**
   - 進兒童模式時，把這台裝置的家長區鎖給該家長，鎖定狀態存在 localStorage 的 `learnquest.parent-lock`。
   - `ParentGate` 包住 /parent/children、/parent/report、/parent/billing 和模擬付款頁。鎖住時只顯示 PIN 畫面，頁面內容不會載入。
   - 因此離開兒童模式、兒童 token 到期、重新整理、直接輸入網址，都會回到 PIN 畫面。
   - 「忘記 PIN」會寄登入連結到 `/parent/children?pin=reset`，點回來後設定新的 PIN。在 PIN 畫面上登出會清除鎖定，之後要用信箱連結重新登入。
4. **安全邊界：**
   - 伺服器負責 PIN 的保密和猜測次數限制。
   - 「家長區鎖住」是畫面上的關卡，用來擋孩子，不是安全邊界：清除瀏覽器資料就能繞過。
   - 付款仍由伺服器要求重新登入；T14 的匯出、刪除沿用同一套機制。
5. billing 服務原本的 `parentFamily`、`requireRecentSignIn` 移到 `modules/families/parent-auth.ts`，與 PIN 共用，行為不變。
驗證：
- contracts：Zod 與 OpenAPI 的 PIN schema 一致。
- Edge 單元測試：第一次設定、格式錯誤不計次、更改要剛登入過、鎖定與到期、正確 PIN 重設錯誤次數、跨家庭隔離。
- 遊戲單元測試：ParentGate 解鎖與倒數、鎖定、忘記 PIN 連結、重設需要重新登入、登出、沒有 PIN 時先設定；開始遊玩前設定 PIN、取消、PIN 已存但開始失敗；鎖住時報告頁不會載入資料。
- API 測試（dev 資料庫）：只存 bcrypt 雜湊、計次與鎖定、更改要剛登入過、跨家庭隔離；家長和匿名使用者都不能讀寫 `family_pins`，也不能呼叫三個函式。
- E2E（真後端）：
  - parent-pin.spec：第一次設定 → 離開 → 錯誤 PIN → 重新整理、輸入報告頁或訂閱頁網址都還是鎖住 → 正確 PIN；手機 390×844、觸控、減少動態效果下，連錯 5 次會鎖住，PIN 畫面不超出寬度，按鈕高度 ≥ 44 px。
  - billing.spec、play.spec 改為預先設定 PIN，回家長區時先解鎖。
未完成：
- 家長區內沒有「更改 PIN」入口，目前只能透過「忘記 PIN」重設。
- 「忘記 PIN」的寄信流程只有元件測試，因為 E2E 無法收信。
- 同意書與隱私說明需要補充 PIN 的說明（T11-RECRUITMENT 的專業審查一併處理）。

## ADR-036｜教材流程串接：後台修改年級與方案、端到端驗證、dev 種子教材
狀態：採用。日期：2026-12-19。
背景：使用者希望「後台看到的教材，就是小朋友實際遊玩的內容」，並能在後台管理年級、題目與發布狀態，不必改遊戲程式。盤點後發現主線已經接通（T10 後台 → 審核 → `levels`／`level_versions` → T08 `/levels`、`/sessions` → 兒童模式遊玩），缺口在於：年級與方案只能在建立時選；沒有測試從後台介面一路驗證到孩子遊玩；dev 資料庫平常沒有任何關卡，地圖是空的。難度、關卡名稱與地圖排序需要改教材契約，不在本次範圍（CURRICULUM-ROADMAP §29）。
決策：
1. **修改設定：** 新增 `POST /admin/levels/{id}/settings`（editor 角色），body 為 `{ grade, accessTier }`，回傳 `AdminLevelSummary`。用 POST 是因為 CORS 只允許 GET、POST。
   - 方案隨時可改，立即反映在遊戲地圖（改成訂閱後，沒有訂閱的家庭會看到上鎖）。
   - 年級是教師審核內容的一部分，只能在沒有審核中或已發布版本時修改；要給其他年級使用，請建立新關卡。修改年級時，草稿內容的 `grade` 一併改成新值，讓下次儲存仍能通過驗證。
   - 伺服器回 409 `invalid_transition` 表示年級已鎖定，不新增錯誤碼。
2. **資料庫：** migration `admin_level_settings`。
   - 函式 `admin_update_level` 只授權 service_role，再次檢查 editor 角色，鎖住該關後更新，並寫入 `audit_logs`（新增動作 `settings_changed`，記錄修改前後）。
   - trigger `levels_grade_guard`：有審核中或已發布版本時，任何路徑（包括 service role）都不能修改 `levels.grade`。
3. **後台：** 關卡頁新增「關卡設定」表單（只對 editor 顯示），年級鎖定時停用並說明原因。
4. **端到端驗證：** 新增 content-pipeline.spec：在後台介面建立、送審，由另一位審核人發布 → 孩子地圖出現該關 → 進入後題數、籃子數與帶唯一標記的提示文字都和發布版本一致 → 改成訂閱後地圖上鎖 → 封存後從地圖消失。
5. **dev 種子教材：** `pnpm seed:dev -- --project-ref <dev ref> [--grant-reviewer <email>]` 以專用的種子編輯帳號，經已部署的 Edge API 把 content/fixtures 的關卡建立、寫入草稿並送審。
   - 只送審、不發布：fixtures 未經教師審核，必須由真人審核人在後台按「核准並發布」，不假造審核紀錄。
   - 只接受與 `--project-ref` 相符的專案；已在審核中或已上線的關卡不重複處理，可重複執行。種子編輯帳號每次執行都換新的隨機密碼，不保存。
驗證：
- contracts：`UpdateLevelSettingsRequest` 的 Zod 與 OpenAPI 一致。
- Edge 單元測試：改方案後地圖立即上鎖並寫入稽核紀錄；只有草稿時可改年級且草稿跟著改；審核中、已發布都拒絕改年級，且整筆請求不生效；reviewer、家長、未登入、未知關卡、格式錯誤都被拒絕。
- 後台元件測試：年級鎖定與說明、儲存方案、只有草稿時可改年級、失敗訊息、reviewer 看不到設定。
- API 測試（dev 資料庫）：地圖上鎖、稽核紀錄內容、函式與 trigger 都拒絕改已審核內容的年級、草稿跟著改、只有 editor 能改、家長與匿名不能呼叫函式。
- E2E：content-pipeline.spec（真後端）。
未完成：
- 難度、關卡名稱、地圖排序（需改教材契約與 migration，另立項並經 ADR）。
- 後台題目仍以 JSON 編輯；表單式編輯器、遊戲同款預覽另立項。
- 正式關卡的題目文字只畫在 Phaser 畫布上，DOM 沒有對應文字，螢幕閱讀器讀不到（既有缺口，T11-C 套用 V01 視覺時一併處理）。

## ADR-037｜T10 審核中版本的遊戲試玩

審核者可在版本卡開啟「遊戲試玩」。後台以原生對話框嵌入遊戲的 `/review-play`，重用兒童遊玩的題目流程、提示、Phaser 場景與鍵盤控制。試玩完成不代替人工驗收，不自動勾選、發布或發放獎勵。

兩個 app 不互相匯入程式碼。訊息雙向核對來源網域、視窗與 Zod 格式。後台只送公開題目與判分回饋，保留職員憑證、關卡 ID 和版本 ID。伺服器按每次作答重新確認審核者角色、版本歸屬及審核中狀態，讀取該版規則並呼叫既有判分函式，不使用已發布版本快取。試玩不建立兒童工作階段，提示、作答與進度只在試玩期間有效。

本機開發使用 localhost 的後台 5274 和遊戲 5273，建置驗證使用 4174 和 4173。其他環境須分別在後台設定 `VITE_REVIEW_GAME_ORIGIN` 與遊戲設定 `VITE_REVIEW_ADMIN_ORIGIN`，填入可信任的完整 HTTPS 來源。遊戲需提供完整路由，單獨的訪客試玩站不適用。

## ADR-038｜後台表單式題目編輯器
狀態：採用。日期：2026-12-19。
背景：ADR-036 之後，後台出題仍要直接編輯兩段 JSON（教材內容與判分規則）。T11 要產出 10 關給教師審核，出題的人不一定懂 JSON，判分規則也容易和題目對不上。
決策：
1. 新增或編輯草稿時預設用表單，一題一個區塊：題型、技能（LDD 的四個技能代碼，舊代碼保留可選）、題目、數量、提示（一行一個），可新增、刪除、上下移動。
2. 判分規則由題目算出，出題的人不用填：比較、排序用既有的 `derivedCompareIndex`、`derivedOrder`；平均分配預設每籃平分。需要不平均的答案時，勾選「答案不是平均分」再填每籃答案。每題下方顯示標準答案，方便自我檢查。
3. 錯誤用中文寫出第幾題、哪裡要改（例如不能平分、答案不唯一）。存檔前仍跑和伺服器相同的發布驗證。
4. 保留「改用 JSON 編輯」作為進階模式。表單要先通過檢查才能轉成 JSON；JSON 能通過教材格式才能轉回表單；空白草稿可直接轉成關卡的 JSON 骨架。
5. 不改契約：表單產生的 JSON 與 `level.schema.json`、判分規則格式完全相同，伺服器、資料庫與遊戲不受影響。關卡代號與年級直接取自關卡。
驗證：
- 後台單元測試：三種題型轉成 JSON 並通過發布驗證；自訂每籃答案；中文錯誤訊息；表單與 JSON 來回轉換不失真；新題目的代號不重複；標準答案文字。
- 元件測試：用表單出兩題（含上移）存出正確 JSON；既有草稿以表單開啟；錯誤阻擋存檔；空白草稿與 JSON 骨架。
- E2E：content-pipeline.spec 改用表單出題，一路驗證到孩子遊玩；admin.spec 切到 JSON 模式測錯誤的判分規則。
- 手機（390 寬）與桌機（1280 寬）沒有橫向捲動，可用鍵盤依序操作。
未完成：遊戲同款的預覽；難度、關卡名稱、地圖排序（需改契約，另立項並經 ADR）。

## ADR-039｜T11 十關先送進 dev 審核佇列，只供內部測試
狀態：採用（例外）。日期：2026-12-19。
背景：T11-A 的十關大綱已完成，但目前沒有教師可以審核，V01 也還沒通過。依規定，教材須經教師審核、未審核不可公開（AGENTS.md、CURRICULUM-ROADMAP、LDD），V01 通過前也不量產教材（T11-PLAN）。使用者決定先把十關放進 dev，讓團隊內部試玩、檢查流程與畫面。
決策：
1. 十關的內容檔放在 `content/t11/`（每關一份教材檔、一份判分檔），逐字依 T11-LEVEL-PLAN v0.1。和 content/fixtures 一樣只供伺服器與測試使用，不得進入前端 bundle（dependency-cruiser 與 bundle-secrets 檢查）。
2. `pnpm seed:dev -- --project-ref <dev ref> --set t11` 用種子編輯帳號把十關送進 **dev** 的審核佇列，只送審、不發布，全部設為免費。
3. **只限內部測試：** 不給真實家庭、不部署到試用環境。dev 裡的發布是內部測試用，不算教師審核；後台發布時的「教師已確認」不代表教師已審核本內容。
4. **例外的範圍：** 只放寬「V01 前不建立到後台」這一點，而且只在 dev。教師審核與 V01 的要求不變：真正給家庭使用前（T11-D），十關必須經教師（或使用者另行以 ADR 指定的代理審核人）審核，並在試用環境重新建立。
驗證：整合測試確認 content/t11 正好是大綱的十關，且每關都通過發布驗證（年級、題數一致）；bundle-secrets 也檢查 content/t11 的答案不在前端 bundle。
執行紀錄：2026-12-19 依使用者指示，以一次性腳本用 `seed-reviewer@example.com`（專用種子審核人，非真人、非作者）在 dev 發布十關的第 1 版；發布後立即收回其審核人角色，腳本未進 repo。稽核紀錄中的三項確認是內部測試用，不代表教師審核。
內容更新：2026-12-19 大綱改為 v0.3，`content/t11/` 跟著更新：蘋果與混合題型、依 108 課綱改寫第 1–4 關（R-2-1）、第 10 關題 4 改為平分。第 1 點的「逐字依大綱」改指 v0.3；整合測試另檢查小二關卡不出現「÷」「除」。dev 上已發布的仍是第 1 版，要換成新內容須另建新版本送審。
未完成：教師或代理審核人的審核；V01；試用環境（T11-G）。

## ADR-040｜冒險地圖也顯示較低年級的關卡
狀態：採用。日期：2026-12-19。
背景：`GET /levels` 原本只回傳和孩子同年級的已發布關卡，所以小三的孩子只看得到小三的關卡（dev 上只有 3 關），小二的 7 關都看不到。使用者決定讓地圖也顯示較低年級的關卡，讓孩子可以複習。
決策：
1. `GET /levels` 回傳**年級小於或等於孩子年級**的已發布關卡，先依年級、再依關卡代號排序。小二只看到小二關卡，小三看到小二和小三的關卡；永遠不會看到較高年級的關卡。
2. 回應格式不變：每關原本就有 `grade` 欄位，前端不需改版。付費鎖定、完成與星星的判斷都不變。
3. `POST /sessions` 原本就只檢查關卡是否已發布與權益，沒有檢查年級，所以不需修改；較低年級關卡的作答、判分與獎勵和同年級關卡一樣，都由伺服器處理。
驗證：API 測試確認小三孩子拿到小二、小三的關卡且小二在前，小二孩子拿不到小三關卡。
未完成：地圖上沒有標示哪些是較低年級的關卡；是否要標示「複習」由 V01 試玩或教師意見決定。dev 須重新部署 edge function `api` 才會生效。

