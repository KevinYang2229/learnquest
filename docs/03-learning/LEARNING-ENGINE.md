# 學習引擎

版本 0.2｜2026-12-17｜待實作與審核

純函式 grade(task, response, privateRule) → correct/errorCode；summarize(attempts) → mastery/sampleCount；recommend(skills, prerequisites) → skillCode。最近5筆未提示首次作答、至少4筆正確且至少兩種情境才為初步掌握；不足5筆 insufficient，其他 practicing。只採伺服器確認的首次作答；提示由伺服器事件記錄，不信任前端 hintCount。推薦優先先備技能，無資料使用年級起始關。測試：4/5、3/5、單情境、提示排除、重送排除。

實作（T04，ADR-018）：@learnquest/learning 的 grade、nextHint、countHints；錯因 distribute 總數錯為 quantity、分配錯為 relation，compare/order 錯為 relation。summarize/recommend 待 T08/T09。

實作（T09，ADR-024）：`summarizeSkill`（summarize）與 `summarizeSkills`（家長報告彙整）；證據為 is_first 且 hints = 0 的作答，情境採 context_key（題型）；門檻常數在 contracts。測試涵蓋 4/5、3/5、單一情境、提示排除、再試排除、只取最近 5 筆。recommend 待教材提供先備關係資料。
伺服器判分（T07，ADR-022）：Edge 以 session 固定的教材版本呼叫同一份 grade／nextHint／countHints（esbuild 打包，不複製實作）；作答紀錄的 hints 取自伺服器記錄的提示事件，不信任前端傳入。
