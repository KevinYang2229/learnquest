# 測試策略

版本 0.2｜2026-12-17｜待實作與審核

Vitest：判分、熟練度、schema、狀態轉換；integration：RLS 跨家庭、token 過期、重送、獎勵交易、webhook 驗簽；Playwright：訪客試玩、家長建立檔案、兒童關卡、報告、取消訂閱、鍵盤操作。實機 iPad Safari 與中階 Android 平板測 FPS、冷啟動；50並發測 API p95。CI lint/typecheck/unit/build/E2E；禁止以 mock 測試宣稱真實金流或 RLS 通過。
