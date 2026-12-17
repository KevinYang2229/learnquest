# 部署架構（建議選型，待 PoC）
GitHub + Actions；Next.js 官網 Vercel（商用合規方案）；Vite game/admin Cloudflare Pages（或 Workers 靜態資產，PoC 擇一）；Supabase Auth/PostgreSQL/Edge/Storage；公開遊戲素材 Cloudflare R2/CDN，私有檔案留 Supabase。Cloudflare DNS/TLS。Sentry 待隱私審核，禁止上傳兒童識別資料、token、答題內容。示意網域 learnopia.example、play/admin/assets 子網域；未購買。P0 不需要 VM/K8s。費用與供應商限制未驗證，正式採購前確認。

## V01 手機試玩環境

Cloudflare Pages 專案 `learnopia-staging` 的 `mobile` 預覽分支提供[手機試玩入口](https://mobile.learnopia-staging.pages.dev/)。專案主網域未部署遊戲，預覽分支的 Access 設定不涵蓋主網域。

首次部署 `c70faad2` 使用以 `7350611` 為基礎的暫存訪客版，只載入 GuestDemo 和 V01 素材，未連接正式資料庫。暫存建置包含本機 HTTP 測試用的 randomUUID 相容處理。建置腳本未納入版本控制，一般遊戲建置不會重現此試玩版。

更新時先確認預覽分支與個別部署網址均受 Cloudflare Access 保護。部署後以未登入狀態檢查兩個網址的首頁、JavaScript 和圖片，應導向 Access 登入頁。首次部署已通過這些檢查。登入後仍需用實機完成三題並確認小星仔孵化。

註（ADR-029）：V01 試玩改用 Cloudflare Pages `learnquest-staging` 的 `mobile` 預覽分支（[手機試玩入口](https://mobile.learnquest-staging.pages.dev/)），Access 涵蓋該分支與 `*.learnquest-staging.pages.dev`。建置與部署已納入版本控制：`pnpm --filter @learnopia/game build:staging` 與 `node scripts/deploy-staging.mjs`，腳本在部署前後檢查 Access 保護，未受保護即拒絕或刪除部署。
