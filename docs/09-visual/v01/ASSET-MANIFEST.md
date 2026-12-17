# V01 素材清單與授權紀錄

版本 0.1｜2026-12-17｜待人工審核

依據：ASSET-SPECIFICATION、ART-DIRECTION、AUDIO-DESIGN、ANIMATION-SPEC。數量與大小為**估計值**，G3 實作後以實測取代；未實測不得標為符合預算。

## 1. 技術規格
- 地圖：Tiled JSON（等角）＋ tileset；分層：地面、建築、物件、前景、碰撞、導航、互動點。
- Sprite：透明 PNG 原檔，輸出 WebP（PNG 備援）atlas；單張貼圖 ≤ 2048×2048；atlas metadata 記錄 frame、方向、尺寸。角色腳底 pivot 一致。
- 音訊：輸出 OGG＋MP3；音樂、音效、語音分開音量；響度統一，避免突然大音量。
- 命名：kebab-case，`<章節>-<素材>-<動作>-v<版本>`，例如 `v01-player-walk-ne-v1.webp`（ADR-020：v0.6 的 kebab-case 優先於 ART-DIRECTION 的底線格式）。
- 原始素材（PSD、Aseprite、DAW 專案）與輸出檔分開存放；原始檔不進遊戲 bundle。
- 公開素材中不得含私有教材答案（例如把正確答案畫進圖片）。

## 2. 素材清單（估計）
| ID | 類別 | 內容 | 規格 | 估計大小 |
| --- | --- | --- | --- | --- |
| v01-village-map | 地圖 | 新手村 Tiled JSON | 約 40×40 等角格 | 50 KB |
| v01-village-tiles | Tileset | 地面、草、路、水、橋 | 1 張 atlas ≤2048 | 600 KB |
| v01-village-props | Atlas | 房屋、攤位、果園、倉庫、樹、花、蘑菇、風車 | 1–2 張 atlas | 900 KB |
| v01-player | Atlas | idle／walk 四方向、interact、celebrate | 8–12 fps，每動作 4–8 frame | 500 KB |
| v01-npc-1~3 | Atlas | 三 NPC：idle、talk、think、cheer | 每名約 150 KB | 450 KB |
| v01-math-objects | Atlas | 蘋果、水果、籃子、排序卡片、星星 | 可數、高對比 | 250 KB |
| v01-vfx | Atlas | 星星粒子、採集閃光、完成彩帶 | 無快速閃爍 | 150 KB |
| v01-ui-icons | SVG／WebP | 暫停、音量、返回、提示、任務圖示 | 搭配文字 | 60 KB |
| v01-bgm-village | 音樂 | 村莊循環 BGM | 60–90 秒 loop | 900 KB |
| v01-sfx-* | 音效 | 點擊、放入、拿出、選擇、答對、再試試、完成、探索點 | 每個 ≤ 50 KB | 400 KB |
| **合計** | | | | **約 4.3 MB** |

估計超過 4 MB 初始預算：建議 BGM 與探索點音效延後載入（首次互動後），讓初始下載低於 4 MB。G3 須以實測驗證。

## 3. 授權紀錄（每項素材一列）
| ID | 檔名 | 來源（自製／委託／素材庫／AI 生成） | 作者 | 授權（條款與連結） | 版本 | 生成工具與設定（如有） | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| （範例）v01-player | v01-player-walk-ne-v1.webp | 委託 | （填寫） | 委託合約第 N 條，可商用 | v1 | 無 | （填寫） | （填寫） | 待審 |

規則：
- 未填完整授權者不得放入正式 build；狀態只有「待審／核准／退回」。
- AI 生成素材須記錄工具、版本及授權條款，並經人工審核；不得使用以既有 IP 為提示的生成結果。
- 字型同樣須記錄授權（網頁嵌入、商用）。
