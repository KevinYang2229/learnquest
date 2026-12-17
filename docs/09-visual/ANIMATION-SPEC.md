# 動畫規格
Phaser sprite animation 管理角色狀態；Tween 管理物件位移、縮放與透明度。初始建議 idle 4–8 fps、walk 8–12 fps，UI 回饋 120–250ms、轉場 200–400ms，依試玩調整。任務完成動畫可跳過；離開 scene 停止 tween、timer、listener、audio。React DOM 使用 CSS animation，Motion 選用；Spine 暫不採用，待授權評估。reduced motion 停止非必要動態。
