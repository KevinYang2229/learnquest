# 前端架構
v0.4｜待實作

## 目錄與責任
```text
apps/marketing/src/
  app/{page.tsx,layout.tsx,privacy/,terms/}
  components/
  styles/index.css
apps/game/
  public/assets/{characters,maps,tilesets,objects,effects,audio,fonts}/
  src/
    components/         # app 專用通用元件
    features/{auth,adventure,character,inventory,learning,quests,rewards,parent,subscription}/
    game/{config,scenes,bridge}/
    layouts/
    routes/
    hooks/
    stores/
    services/{api,auth}/
    styles/index.css
    App.tsx
    main.tsx
apps/admin/src/
  features/{auth,levels,review,publishing}/
  components/
  layouts/
  routes/
  services/{api,auth}/
  styles/index.css
  App.tsx
  main.tsx
```
每個 feature 按需建立 components/hooks/model/api，不預建空層。routes 負責組裝、guard 與 lazy loading；services 封裝 HTTP、token 與錯誤，不含 UI。React Router 為 Vite app 暫定路由方案；marketing 用 Next App Router。依 PAGE-INVENTORY 分配路由：官網 /，game /demo、/login、/play/*、/parent/*，admin /admin/*；跨站連結使用環境設定的公開 origin。部署時 Vite history fallback，不能攔截 API 或資產。

## React / Phaser 邊界
React 擁有 DOM、對話框、導航、無障礙替代操作；Phaser 擁有 scene、相機、碰撞、動畫與物件操作。game-core 不依賴 React。app 的 game/scenes 組裝教材與共用互動；bridge 轉接 typed event bus，例 task:submitted、feedback:received、scene:disposed（名稱為初始契約，T02 定稿）。React mount 時建立 game，unmount destroy 並清除 listener、timer、audio；不得每次 render 重建。禁止將 Phaser instance 放入 Zustand。Zustand 僅保存 UI/暫態流程，伺服器資料以 API 為準；離開兒童模式清理 scoped token 與快取。

## 樣式與資產
Tailwind CSS v4 + Native CSS，packages/ui 提供 token、@theme 與共用元件；Next 用 PostCSS、Vite 用官方 plugin；依 DESIGN-SYSTEM 驗證 @source。禁止 SCSS、CSS-in-JS、Bootstrap、MUI。Phaser 色彩由明確 token mapping 提供，不在 canvas 使用 utility class。素材以章節 manifest 載入，記錄授權、版本、尺寸；地圖 Tiled JSON、sprite atlas、WebP/PNG、音訊 OGG/MP3。私有教材不得放 public。支援平板觸控、鍵盤、點選替代拖曳、reduced motion；loading/error/empty/forbidden 狀態齊全。

## 驗收
三 app build、跨 app 共用 Button 樣式一致、路由刷新、登入隔離、場景重進無 listener 洩漏、試玩不接觸正式判分資料；以實機確認效能與觸控。不得宣稱未執行的測試已通過。

註：bridge 事件名稱已於 T02 依 GAME-ENGINE 定稿（task:submit、task:feedback、scene:dispose 等），見 ADR-016。

註（T05，ADR-019）：game 已採 React Router 8.5.5，路由集中於 apps/game/src/routes；`/` 轉址 `/demo`；`/__templates` 僅 dev 與 E2E build。GameStage 為宣告式（task／feedback／completed）。
註（T06，ADR-021）：game 新增 /login（信箱登入連結）與 /parent/children（同意、兒童檔案），lazy 載入；Supabase 用戶端在 apps/game/src/services/supabase.ts，僅 publishable key。
註（T08，ADR-023）：game 新增兒童模式 /play/map、/play/level/:levelId、/play/result（lazy）。兒童 token 只存在記憶體（features/adventure/model/child-session.ts），離開兒童模式或到期即清除；HTTP 封裝在 services/api/client.ts，回應一律以 contracts Zod 驗證。

註（T09，ADR-024）：新增 /parent/report/:childId（lazy），資料由 ParentServices.loadReport 取得；呈現元件為 features/parent/components/ChildReport.tsx，狀態色以靜態 class map 對應並一律附文字。

註（T10，ADR-025）：apps/admin 採 React Router，路由為 /admin/login、/admin/levels、/admin/levels/:levelId（lazy）；功能在 features/auth、features/levels，HTTP 在 services/api/client.ts。角色只由 GET /admin/me 取得，前端依角色隱藏按鈕，但權限仍由伺服器判定。

註（T12，ADR-026）：game 新增 /parent/billing（訂閱方案、取消兩步驟確認、重新驗證提示）與 /parent/billing/sandbox/:checkoutId（模擬付款頁），功能放在 features/billing。前端只讀取權益，不寫入。

註（ADR-028）：兒童模式開啟期間，PlayLayout 以 features/adventure/model/child-session-renewal.ts 在 token 到期前 2 分鐘用家長登入換新 token；PlayApi 每次請求讀取最新 token，續期不重新載入關卡。家長已登出（401／403）即停止續期，到期後依原流程回家長區。

註（ADR-031）：game 的 /demo 支援 `?measure=1` 量測模式。程式在 features/learning/measure（frame-stats.ts 是純函式的統計模組，MeasurePanel.tsx 是面板），由 DemoRoute 依建置模式 lazy 載入：只在 dev、E2E、staging 建置中存在，production 建置中是常數 null。

註（ADR-032、ADR-033）：提示一律用模態對話框，不接在版面下方。V01 市集與正式關卡（PlayLevel）的「提示」都在頂部列；第一次按會取得提示，之後只重新打開對話框。PlayLevel 的頂部列是 sticky。jsdom 的 dialog 替身在 apps/game/src/vitest.setup.ts。

註（ADR-035）：家長 PIN。進兒童模式時以 features/parent/model/parent-lock.ts 把家長區鎖給該家長（localStorage `learnquest.parent-lock`）；routes/parent/ParentGate.tsx 包住 /parent/children、/parent/report、/parent/billing 與模擬付款頁，鎖住時只顯示 PIN 畫面。PIN API 在 features/parent/api/parent-pin.ts，經 ParentServices.pins 注入。
