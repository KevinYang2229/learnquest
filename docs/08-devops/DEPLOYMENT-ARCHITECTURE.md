# 部署架構（建議選型，待 PoC）
GitHub + Actions；Next.js 官網 Vercel（商用合規方案）；Vite game/admin Cloudflare Pages（或 Workers 靜態資產，PoC 擇一）；Supabase Auth/PostgreSQL/Edge/Storage；公開遊戲素材 Cloudflare R2/CDN，私有檔案留 Supabase。Cloudflare DNS/TLS。Sentry 待隱私審核，禁止上傳兒童識別資料、token、答題內容。示意網域 learnopia.example、play/admin/assets 子網域；未購買。P0 不需要 VM/K8s。費用與供應商限制未驗證，正式採購前確認。

## V01 手機試玩環境

Cloudflare Pages 專案 `learnquest-staging` 的 `mobile` 預覽分支提供[手機試玩入口](https://mobile.learnquest-staging.pages.dev/)（ADR-029）。專案主網域未部署遊戲。Cloudflare Access 涵蓋 `mobile.learnquest-staging.pages.dev` 與 `*.learnquest-staging.pages.dev`（個別部署網址）。

試玩版以 `pnpm --filter @learnopia/game build:staging` 建置：只有訪客試玩與 V01 素材，不連任何 Supabase 專案。部署一律使用 `node scripts/deploy-staging.mjs`：部署前確認分支與萬用網域受 Access 保護且 apps/game、packages 無未提交變更，部署後再檢查分支與新部署網址，未受保護即刪除該部署。2026-12-18 首次部署 `c4354696`（commit 06585e9）已通過未登入導向 Access 的檢查。登入後仍需用實機完成三題並確認小星仔孵化。

舊專案 `learnopia-staging`（未納入版本控制的暫存建置，部署 `c70faad2`）已由使用者指示於 2026-12-18 刪除。
