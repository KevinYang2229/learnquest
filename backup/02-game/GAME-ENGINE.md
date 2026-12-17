# 遊戲引擎

版本 0.2｜2026-12-17｜待實作與審核

Phaser scenes：Boot（載入）、Map（選關）、Level（通用模板）、Result（結果）。React 管理導航與無障礙替代 UI；Scene 只渲染與收集操作。事件：level:ready、task:submit {taskId,response,clientEventId}、task:feedback {correct,feedbackCode}、level:complete、scene:dispose。API adapter 位於 apps/game，禁止 core 呼叫網路。狀態 INTRO→INTERACT→CHECK→FEEDBACK→COMPLETE；錯誤回 INTERACT；等待回應鎖定提交，重試沿用 event ID。退出清除 listener、timer、texture 引用。使用固定邏輯座標 1280×720、FIT 縮放，直向提供可操作版面。
