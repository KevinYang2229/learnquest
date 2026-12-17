# 教材契約

版本 0.2｜2026-12-17｜待實作與審核

以 contracts/level.schema.json 驗證公開教材，private scoring 另存且不傳前端。每個 task ID 唯一；grade 2/3；type distribute、compare、order；語意驗證數量與答案可達性。示例 content/fixtures/equal-groups.json 及 scoring.json 僅測試。發布流程：schema→語意驗證→授權→教師審核→實機→發布；版本不可變，session 綁定版本。

實作：T01（ADR-015）parseLevel、parseScoringRules、loadLevelWithScoring；T03（ADR-017）compare 新增 groups＋pick（more/fewer）、order 新增 groups＋direction（ascending/descending），targets＝組數、objects＝總數、答案須唯一；私有規則 compare expectedIndex、order expectedOrder。
