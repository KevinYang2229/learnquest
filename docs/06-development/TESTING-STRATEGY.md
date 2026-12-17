# 測試策略

版本 0.4｜2026-12-17｜待實作與審核

Vitest：判分、熟練度、schema、狀態轉換；integration：RLS 跨家庭、token 過期、重送、獎勵交易、webhook 驗簽；Playwright：訪客試玩、家長建立檔案、兒童關卡、報告、取消訂閱、鍵盤操作。實機 iPad Safari 與中階 Android 平板測 FPS、冷啟動；50並發測 API p95。CI lint/typecheck/unit/build/E2E；禁止以 mock 測試宣稱真實金流或 RLS 通過。

## 樣式驗收
T00：三個 app dev/build 成功，production 模式共用 Button 樣式未被漏掃；Playwright 驗證 computed style、focus、375/768/1024/1440px 無水平溢出、reduced motion。實機確認 Tailwind v4 目標瀏覽器相容性；未測不得宣稱支援。

## v0.4 詳細架構（必讀）
- docs/05-architecture/PROJECT-STRUCTURE.md
- docs/05-architecture/FRONTEND-ARCHITECTURE.md
- docs/05-architecture/BACKEND-ARCHITECTURE.md
- docs/05-architecture/MODULE-DEPENDENCIES.md

## 視覺與跨平台
依 ../09-visual/VISUAL-ACCEPTANCE.md 進行實機、動畫、素材及試玩驗收；App 階段另依 MOBILE-APP-SPECIFICATION 測試。
