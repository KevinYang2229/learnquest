# 頁面與路由

版本 0.2｜2026-12-17｜待實作與審核

| 路由 | 角色 | 功能 |
|---|---|---|
| / | 公開 | SEO、試玩入口 |
| /demo | 公開 | 單關試玩 |
| /login | 家長 | 信箱驗證 |
| /parent/children | 家長 | 同意與兒童檔案 |
| /play/map | 兒童 | 地圖 |
| /play/level/:id | 兒童 | 互動關卡 |
| /play/result | 兒童 | 回饋 |
| /parent/report/:id | 家長 | 報告 |
| /parent/billing | 家長 | 訂閱 |
| /parent/privacy | 家長 | 匯出刪除 |
| /admin/levels | 編輯/審核 | 教材管理 |
所有私有路由有 loading/error/empty/forbidden 狀態。
