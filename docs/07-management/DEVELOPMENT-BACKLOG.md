# 開發任務

版本 0.4｜2026-12-17｜待實作與審核

每個任務先提交實作計畫，依賴通過才開始；所有任務初始 TODO。
| ID | 工作 | 依賴 | 驗收 |
|---|---|---|---|
| T00 | 初始化 workspace、CI、scripts、Tailwind v4 與共用 UI | 無 | lint/typecheck/test/build 可執行；三 app 樣式 smoke test |
| T01 | 教材 schema 與 fixture loader | T00 | 合法通過、非法拒絕 |
| T02 | Phaser 場景與 typed bus | T00 | 場景退出無殘留 listener |
| T03 | 分配、比較、排序模板 | T01,T02 | 點選與拖曳皆可操作 |
| T04 | 純判分與提示 | T01,T03 | 正誤及提示測試 |
| T05 | 訪客完整試玩 | T04 | 無登入完成一關 |
| T06 | Auth、家庭、同意、RLS | T00 | 跨家庭拒絕 |
| T07 | session/attempt/hint API | T04,T06 | 重送去重、版本固定 |
| T08 | 地圖、進度、獎勵 | T07 | 重玩不重複發獎 |
| T09 | 家長報告 | T07 | 不足資料與提示排除 |
| T10 | 教材審核後台 | T01,T06 | 未審核不可發布 |
| T11 | 10關試用與市場驗證 | T05,T08,T09,T10 | 教師審核、50家庭招募 |
| T12 | 金流 sandbox 與權益 | T06,T08 | 驗簽、取消、重送 |
| T13 | 40關及正式驗收 | T11,T12 | 通過市場門檻才擴建 |
| T14 | 隱私匯出刪除、壓測 | T06,T13 | 權限、實機及效能報告 |

T00 補充驗收：配置 Tailwind v4（Next PostCSS、Vite plugin）、packages/ui tokens 與 Button，三個 app production build 與樣式 smoke test 通過，提交 lockfile。T03/T05/T09/T10 UI 任務依 DESIGN-SYSTEM 驗收。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md
T00 新增驗收：建立 workspace exports、alias、環境範例與依賴檢查；三 app build。T02 驗證 bridge 清理；T07 驗證 Edge 共用套件 bundling、交易與授權。

## V01 視覺垂直切片（新增，TODO）
依賴 T05；依 09-visual 完成原型及人工驗收。T11/T13 新增 V01 通過依賴。T06–T10 可平行，但不得跳過 V01 量產教材。

## V01-PET 訪客試玩夥伴（選配）
依賴 T05。沿用 V01 預覽村莊，依任務進度展示星星蛋，完成後在重玩時由一隻小星仔陪同探索。驗收涵蓋提示與重試、重玩不重複孵化、減少動態效果、重新整理後清除。無持久化、正式獎勵或新增關卡，不阻塞 V01。

## 實作狀態（2026-12-17）
- T00：已實作，待人工審核（ADR-014）；CI 已在 GitHub 執行（ADR-027）。
- T01：已實作，待人工審核（ADR-015）。
- T02：已實作，待人工審核（ADR-016）。
- T03：已實作，待人工審核（ADR-017）；畫面為佔位圖形，正式素材於 V01 替換；實機觸控未測。
- T04：已實作，待人工審核（ADR-018）；熟練度與推薦待 T08/T09。
- T05：已實作，待人工審核（ADR-019）；試玩題目待教師審核，家長註冊入口待 T06；下一步為 V01。
- T06：已實作，待人工審核（ADR-021）；RLS 測試已對 dev project 執行並接入 CI（ADR-027）；兒童短效 token 與 POST /children 移至 T07。
- T07：已實作，待人工審核（ADR-022）；migration 已套用 dev project，Edge Function `api` 已部署 dev 並通過冒煙測試，`test:api` 對 dev 執行通過並接入 CI（ADR-027）；/complete 移至 T08，premium 權益待 T12，rate limiting 待 T14。
- T08：已實作，待人工審核（ADR-023）；migration 已套用 dev、`api` 版本 2 已部署 dev，test:api 與真後端 E2E 通過並接入 CI；技能熟練度移至 T09，裝飾兌換與家長區重新驗證待後續任務；token 中途到期已由背景續期解決（ADR-028）。
- T09：已實作，待人工審核（ADR-024）；不需 migration，`api` 版本 3 已部署 dev，test:api 與真後端 E2E 通過並接入 CI；recommend 待教材先備關係資料，家長區重新驗證待後續任務。
- T10：已實作，待人工審核（ADR-025）；dev 已套用 migration `20261217124053_t10_content_review` 並部署 `api` 第 5 版，API 測試 25/25、相關 E2E 通過；角色授權以 SQL 進行，AI 草稿與素材上傳不在範圍。
- T12：已實作，待人工審核（ADR-026）；供應商中立，只有內建 sandbox，不會真實收費；dev 已套用 migration `20261217131344_t12_billing` 並部署 `api` 第 9 版（Dashboard 設定 PAYMENT_WEBHOOK_SECRET、BILLING_PROVIDER=sandbox），API 測試 30/30、billing E2E 2/2 通過，test:api 與真後端 E2E 已接入 CI；真實金流供應商另立項。T11 仍等待 V01 通過與實際招募／教師審核，未開始。
- T11：實作計畫草案見 T11-PLAN.md（2026-12-19），待使用者決定 D1～D7；V01 通過前只做文件項目（T11-A、T11-H）。T11-H 招募與同意材料草稿見 T11-RECRUITMENT.md，同意書須專業審查後才能使用。T11-A 十關教材大綱見 docs/03-learning/T11-LEVEL-PLAN.md（D1 已決定前三章 4／3／3），待教師審核。依 ADR-039 例外，十關已放在 content/t11，可用 `pnpm seed:dev -- --project-ref <dev ref> --set t11` 送進 dev 審核佇列，只供內部測試，不給真實家庭。
- V01：送審包已完成（docs/09-visual/v01，ADR-020），使用者已核准五張 r1 概念稿；試玩視覺實作中；G3 工程項目已完成（ADR-030），正式素材與授權核准待人工；受 Access 保護的 staging 試玩見 ADR-029；G1 其餘項目、G2、G4、G5 待驗收。
- 家長區重新驗證（PRD F03，T08／T09 遺留，T11-PLAN D7）：家長 PIN 已實作（ADR-035），待人工審核。
- 教材流程串接（ADR-036）：後台可改年級與方案、content-pipeline E2E、dev 種子教材腳本（只送審不發布），待人工審核；難度、關卡名稱與排序另立項。
- 表單式題目編輯器（ADR-038）：後台預設以表單出題，判分規則由題目算出，保留 JSON 進階模式；不改契約。
- 非 backlog 工作（無對應 ID）：CI 真後端測試（ADR-027）、兒童 token 背景續期（ADR-028）、V01 staging 建置與部署（ADR-029）。
- 其餘任務：TODO。
