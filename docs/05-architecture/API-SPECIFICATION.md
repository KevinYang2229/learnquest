# API 規格

版本 0.2｜2026-12-17｜待實作與審核

以 contracts/openapi.json 為初始機器契約，沿用 DEVELOPMENT-SPEC 第6節其餘端點。所有 API JSON，/v1，Bearer token；錯誤 {code,message,requestId}；400/401/403/409/429。POST attempts 使用 clientEventId 去重，同 ID 不同 payload 回409；完成重送返回既有結果。新增 POST /sessions/{id}/hints 由服務端記錄提示。付款 webhook 驗簽、核對商品金額、去重及亂序處理。正式金流供應商未選定。

T04：POST /sessions/{id}/attempts 的 response 定義為 components.schemas.TaskResponse（distribute counts、compare selectedIndex、order sequence），與 Zod taskResponseSchema 一致（ADR-018）。格式不合法回 400，不記錄作答。

註（T06，ADR-021）：`POST /children` 的 requestBody 改為參照 `components.schemas.ChildInput`（暱稱 1–12 字、不得含信箱或長串數字；grade 2 或 3）。T06 期間家長透過 RLS 直接寫入 children，Edge 端點於 T07 實作。

註（T07，ADR-022）：已實作 `POST /children`、`POST /child-sessions`、`GET /levels`、`POST /sessions`、`POST /sessions/{id}/attempts`、`POST /sessions/{id}/hints`；request／response 改參照 components（ApiError、ChildSessionRequest/Response、LevelListResponse、CreateSessionRequest/Response、AttemptRequest/Response、HintRequest/Response、CreateChildResponse），與 contracts Zod 以 Ajv 驗證一致。錯誤碼：invalid_request、unauthenticated、forbidden、not_found、event_conflict（同 clientEventId 不同內容）、session_closed、no_more_hints、entitlement_required（premium，T12 前一律拒絕）、content_error、internal。`/complete` 於 T08 實作。

註（T08，ADR-023）：新增 `POST /sessions/{id}/complete` → CompleteSessionResponse {firstCompletion, starsAwarded, totalStars, duplicate}；每一題都答對後才可完成，否則 409 `level_incomplete`；重送回原結果。`GET /levels` 的 LevelSummary 加上 completed、stars，回應加上 totalStars。`POST /sessions` 會接續同一關進行中的 session，回應加上 resumed 與 progress {solvedTaskIds, hintsUsed}。

註（T09，ADR-024）：新增 `GET /children/{id}/report?from&to`（家長 JWT）→ ChildReportResponse {childId, from, to, practice {sessionsStarted, levelsCompleted, attempts, hintsUsed}, skills[] {skill, status, sample, firstAttempts {total, correct, withHints}, retries, errorTags}}。預設最近 30 天，最長 366 天，期間錯誤回 400；別的家庭的孩子、不存在或格式錯誤的 id 一律回 403；兒童 token 回 401。

註（T10，ADR-025）：新增 `/admin/*`（工作人員登入 JWT＋伺服器上的 staff_roles）：GET /admin/me、GET/POST /admin/levels、GET /admin/levels/{id}、POST /admin/levels/{id}/drafts、POST /admin/levels/{id}/publish（審核者、非作者、三項確認）、POST /admin/versions/{id}/submit|reject|archive。新增錯誤碼 invalid_transition、already_exists（409）。
註（ADR-036）：新增 POST /admin/levels/{id}/settings（editor）修改年級與方案，回傳 AdminLevelSummary；有審核中或已發布版本時改年級回 409 invalid_transition。

註（T12，ADR-026）：新增 GET /billing/subscription、POST /billing/checkout、POST /billing/cancel、POST /billing/webhook（無 bearer，驗證 `LearnQuest-Sandbox-Signature`）、POST /billing/sandbox/checkouts/{id}/complete（僅 sandbox）。新增錯誤碼 reauth_required（403）。GET /levels 每關新增 `locked`。

註（ADR-035）：新增 GET /family/pin → {isSet, lockedUntil}；POST /family/pin {pin}（4–6 位數字；已有 PIN 時須 10 分鐘內登入，否則 403 reauth_required）；POST /family/pin/verify {pin} → {outcome: ok | incorrect(remainingAttempts) | locked(lockedUntil) | not_set}。皆用家長 JWT，家庭由 JWT 決定；無新增錯誤碼。

T10（ADR-037）新增 `POST /admin/levels/{id}/preview`。只接受審核者身分，請求為 `ReviewAttempt`（versionId、taskId、clientEventId、response），結果為 `ReviewResult`（correct、feedbackCode）。版本不屬於指定關卡回 404，已離開審核中狀態回 409。每次皆即時計算，不儲存作答、計入進度或發放獎勵。

註（ADR-040）：`GET /levels` 改為回傳年級小於或等於孩子年級的已發布關卡，先依年級、再依關卡代號排序；回應格式不變。
