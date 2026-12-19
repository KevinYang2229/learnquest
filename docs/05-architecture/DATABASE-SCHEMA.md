# 資料庫規格

版本 0.2｜2026-12-17｜待實作與審核

沿用 DEVELOPMENT-SPEC 第5節全部資料表與欄位。補充 sessions 綁定 family/child/version；attempts 增加 created_at、is_first、context_key；hint_events(session_id,task_id,event_id,created_at) 唯一 event_id/session。reward_ledger 增加 level_id，首次完成獎勵 unique(child_id,level_id,reason)。children 與 sessions 使用複合 FK 保證 family 一致。公開教材以 API 白名單回傳；private_scoring 不授予 anon/authenticated。RLS 預設拒絕，家長只讀自己家庭；兒童 scoped token 經 API；服務端交易鎖 session 並驗證完成、發獎、更新熟練度。Migration 先本機測試；禁止 production reset。

註（T06，ADR-021）：已實作 families、family_members、consents、children；children 加 unique(family_id,id) 供複合 FK；輔助函式在 private schema；同意版本由 private.current_policy_version() 決定。

註（T07，ADR-022）：已實作 levels、level_versions、sessions、attempts、hint_events。sessions.version_id 固定教材版本（複合 FK 至 level_versions），已發布版本由 trigger 禁止修改；attempts unique(session_id, client_event_id) 去重，partial unique index 保證每題只有一筆 is_first；hint_events 以 event_id 為主鍵。五張表 RLS 開啟且對 anon／authenticated revoke all，只由 Edge service role 存取。

註（T08，ADR-023）：已實作 reward_ledger（unique(child_id, level_id, reason)，reason 目前只有 first_completion；複合 FK 至 children 與 sessions）與 `complete_session` 交易函式（只授權 service_role）。sessions 新增部分唯一索引 sessions_one_active_per_level（child_id, level_id where status = 'active'）。skill_progress 未建，熟練度由 T09 從 attempts 計算。

註（T09，ADR-024）：無 schema 變更。家長報告於讀取時從 attempts（is_first、hints、context_key、created_at）、hint_events 與 sessions 計算熟練度與練習次數；skill_progress 仍未建，資料量變大時於 T14 評估彙總表或索引。

註（T10，ADR-025）：新增 staff_roles（user_id, role：editor／reviewer）與 audit_logs（actor_id, action, target_id, detail）；level_versions 加 author_id、submitted_at、reviewed_at、review_note，並有部分唯一索引（每關一個 published）。trigger 限制版本狀態變化：只能以 draft 建立、發布須由非作者的 reviewer、審核中內容鎖定；levels.current_version_id 只能指向 published。admin_* 函式只授權 service_role。
註（ADR-036）：audit_logs.action 新增 settings_changed；函式 admin_update_level（service_role）修改 levels.grade／access_tier，改年級時草稿的 public_payload.grade 一併更新；trigger levels_grade_guard 禁止在有 in_review／published 版本時修改 levels.grade。

註（T12，ADR-026）：新增 billing_checkouts（family_id, plan_id, status, expires_at）、subscriptions（family_id, provider, external_id unique, status, current_period_end, cancel_at_period_end, last_event_at；每家庭最多一筆 active）、payment_events（PK provider+event_id，只存結果，不存 payload）。三表僅 service role 可存取；billing_apply_event 在單一交易中完成去重、亂序判斷與套用。

註（ADR-035）：新增 family_pins（family_id PK／FK 至 families，pin_hash 為 bcrypt，failed_attempts、locked_until、updated_at），開 RLS 並撤銷 anon／authenticated 所有權限；family_pin_status、set_family_pin、verify_family_pin 只授權 service_role，verify 以列鎖計次，連錯 5 次鎖 15 分鐘。
