# API 規格

版本 0.2｜2026-12-17｜待實作與審核

以 contracts/openapi.json 為初始機器契約，沿用 DEVELOPMENT-SPEC 第6節其餘端點。所有 API JSON，/v1，Bearer token；錯誤 {code,message,requestId}；400/401/403/409/429。POST attempts 使用 clientEventId 去重，同 ID 不同 payload 回409；完成重送返回既有結果。新增 POST /sessions/{id}/hints 由服務端記錄提示。付款 webhook 驗簽、核對商品金額、去重及亂序處理。正式金流供應商未選定。

T04：POST /sessions/{id}/attempts 的 response 定義為 components.schemas.TaskResponse（distribute counts、compare selectedIndex、order sequence），與 Zod taskResponseSchema 一致（ADR-018）。格式不合法回 400，不記錄作答。
