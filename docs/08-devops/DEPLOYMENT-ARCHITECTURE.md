# 部署架構（建議選型，待 PoC）
GitHub + Actions；Next.js 官網 Vercel（商用合規方案）；Vite game/admin Cloudflare Pages（或 Workers 靜態資產，PoC 擇一）；Supabase Auth/PostgreSQL/Edge/Storage；公開遊戲素材 Cloudflare R2/CDN，私有檔案留 Supabase。Cloudflare DNS/TLS。Sentry 待隱私審核，禁止上傳兒童識別資料、token、答題內容。示意網域 learnopia.example、play/admin/assets 子網域；未購買。P0 不需要 VM/K8s。費用與供應商限制未驗證，正式採購前確認。
