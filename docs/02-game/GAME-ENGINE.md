# 遊戲引擎

版本 0.3｜2026-12-17｜待實作與審核

Phaser scenes：Boot（載入）、Map（選關）、Level（通用模板）、Result（結果）。React 管理導航與無障礙替代 UI；Scene 只渲染與收集操作。事件：level:ready、task:submit {taskId,response,clientEventId}、task:feedback {correct,feedbackCode}、level:complete、scene:dispose。API adapter 位於 apps/game，禁止 core 呼叫網路。狀態 INTRO→INTERACT→CHECK→FEEDBACK→COMPLETE；錯誤回 INTERACT；等待回應鎖定提交，重試沿用 event ID。退出清除 listener、timer、texture 引用。使用固定邏輯座標 1280×720、FIT 縮放，直向提供可操作版面。

React HUD、對話框及無障礙替代操作使用共用 Tailwind CSS v4 元件；場景 sprite、粒子、文字及碰撞由 Phaser 控制。不得依賴 DOM CSS 決定遊戲座標或判分。

事件契約定稿（T02 ADR-016、T03 ADR-017）：場景→React level:ready、interaction:state、task:submit、scene:dispose；React→場景 task:start、interaction:action、task:feedback、level:complete。型別在 @learnquest/contracts，bus、scene 清理與互動模型在 @learnquest/game-core。
