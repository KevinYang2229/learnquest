# CI/CD 與環境
 dev/staging/main 分支對應隔離環境；本機 Supabase 或獨立 dev project，staging 與 prod 不共用資料庫。PR lint/typecheck/unit/build/E2E/RLS；鎖 pnpm lockfile。dev/staging 自動部署，production 受保護環境人工核准。GitHub secrets 按環境隔離，service role 不進瀏覽器。先備份並驗證向後相容 migration，再部署 Edge、前端與版本化素材；smoke test 登入、關卡、權益及跨家庭拒絕。失敗回退前端/Edge 至前一 artifact；DB 優先 forward fix，破壞性還原須核准。定期演練還原，RPO/RTO 與告警門檻待確認。App 後續 TestFlight/Internal Testing、簽署密鑰保護、人工商店發布。未提供可執行 workflow，T00 建立 CI，正式部署另立任務。

註（ADR-027）：`.github/workflows/ci.yml` 的 `verify` job 不用 secret；`backend` job 使用 GitHub Environment `dev`（variables `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`，secret `SUPABASE_SECRET_KEY`）對 dev project 跑 test:rls、test:api、E2E，並以 `REQUIRE_SUPABASE=1` 禁止 skip。部署仍為人工。

註（2026-12-19）：CI 的 Playwright 改用 1 個 worker。CI 機器沒有 GPU，WebGL 由 SwiftShader 軟體模擬，Phaser 每格重畫整張畫布；兩個 worker 同時開遊戲頁面會搶 4 核 CPU，曾使單次點擊約 2 秒、畫布測試逾時（77cd501、091ddfe、8a92b85）。本機仍依預設平行執行。
