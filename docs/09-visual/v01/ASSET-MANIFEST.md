# V01 素材清單與授權紀錄

版本 0.2｜2026-12-19｜已人工審核（見第 4 節審核紀錄）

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

## G1 概念稿來源

2026-12-17 依 ART-BRIEF、DESIGN-SYSTEM 和公開 demo-level.ts 文字生成，未提供外部圖像或字型。工具未回傳模型版號，適用條款與授權待查。以下 PNG 僅供內部審稿，不進遊戲 bundle，不列入 4 MB 初載預算。

| ID | 檔名 | 來源 | 作者 | 授權 | 版本 | 工具與設定 | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G1-1 | [v01-style-board-r1.png](../references/v01/v01-style-board-r1.png) | AI 生成 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | r1 | OpenAI imagegen，水粉材質與色票，修正黑板 | 專案負責人 | 2026-12-19 | 核准 |
| G1-2 | [v01-scene-village-r1.png](../references/v01/v01-scene-village-r1.png) | AI 生成 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | r1 | OpenAI imagegen，等角森林村莊，左上光源 | 專案負責人 | 2026-12-19 | 核准 |
| G1-3 | [v01-characters-r1.png](../references/v01/v01-characters-r1.png) | AI 生成 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | r1 | OpenAI imagegen，四向與表情，移除比例尺 | 專案負責人 | 2026-12-19 | 核准 |
| G1-4 | [v01-hud-wide-r1.png](../references/v01/v01-hud-wide-r1.png) | AI 生成 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | r1 | OpenAI imagegen，橫版比較題與回饋 | 專案負責人 | 2026-12-19 | 核准 |
| G1-5 | [v01-hud-tablet-r1.png](../references/v01/v01-hud-tablet-r1.png) | AI 生成 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | r1 | OpenAI imagegen，直版比較題重試 | 專案負責人 | 2026-12-19 | 核准 |

## V01 試玩預覽

| ID | 檔名 | 來源 | 作者 | 授權 | 版本 | 工具與設定 | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| v01-village | v01-village-v1.webp | G1-2 衍生 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | sharp 0.35.6，1600×900，品質 88，385782 bytes | 專案負責人 | 2026-12-19 | 核准 |
| v01-apple | orchard.ts | 自製繪圖程式 | Codex 協作 | 專案程式，無外部圖檔 | v1 | Canvas 128×128 | 專案負責人 | 2026-12-19 | 核准 |
| v01-tray | orchard.ts | 自製繪圖程式 | Codex 協作 | 專案程式，無外部圖檔 | v1 | Canvas 512×448 | 專案負責人 | 2026-12-19 | 核准 |

## 森林市集比較題（開發與 E2E 預覽）

原稿為已核准的 v01-hud-wide-r1.png。OpenAI imagegen 依圖生成，未提供模型版號。以 sharp 0.35.6 轉 WebP，品質 90。素材位於 apps/game/src/features/learning/demo/art/。無題目文字、蘋果數量或正確答案寫入圖檔。授權與人工審核未完成前不得放入正式版。

| ID | 檔名 | 來源 | 作者 | 授權 | 版本 | 工具與設定 | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| market | v01-market-v1.webp | AI 生成，橫版 HUD | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，1600×900，447336 bytes | 專案負責人 | 2026-12-19 | 核准 |
| portrait | v01-portrait-v1.webp | AI 生成，market 直版構圖 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，900×1599，423322 bytes | 專案負責人 | 2026-12-19 | 核准 |
| mayor | v01-mayor-v1.webp | AI 生成，橫版 HUD | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，透明 288×288，24176 bytes | 專案負責人 | 2026-12-19 | 核准 |
| market-apple | v01-apple-v1.webp | AI 生成，橫版 HUD | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，透明 192×192，13858 bytes | 專案負責人 | 2026-12-19 | 核准 |
| market-tray | v01-tray-v1.webp | AI 生成，橫版 HUD | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，透明 640×640，143448 bytes | 專案負責人 | 2026-12-19 | 核准 |

## 松鼠果園與貓頭鷹倉庫（開發與 E2E 預覽）

沿用森林市集原始橫直版場景作為構圖參考，以 OpenAI imagegen 生成，工具未提供模型版號。使用 sharp 0.35.6 輸出品質 87 的 WebP 至 apps/game/src/features/learning/demo/art/。未提供兒童資料。背景不含作答用蘋果，Phaser 依公開題目與操作狀態繪製。素材授權及美術待審，禁止放入正式版。

| ID | 檔名 | 來源 | 作者 | 授權 | 版本 | 工具與設定 | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| orchard | v01-orchard-v1.webp | AI 生成，market | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，1600×900，414612 bytes | 專案負責人 | 2026-12-19 | 核准 |
| orchard-tall | v01-orchard-tall-v1.webp | AI 生成，portrait | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，900×1599，391688 bytes | 專案負責人 | 2026-12-19 | 核准 |
| squirrel | v01-squirrel-v1.webp | AI 生成，market | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，透明 288×288，30102 bytes | 專案負責人 | 2026-12-19 | 核准 |
| store | v01-store-v1.webp | AI 生成，market | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，1600×900，315044 bytes | 專案負責人 | 2026-12-19 | 核准 |
| store-tall | v01-store-tall-v1.webp | AI 生成，portrait | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，900×1599，295830 bytes | 專案負責人 | 2026-12-19 | 核准 |
| owl | v01-owl-v1.webp | AI 生成，market | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，透明 288×288，31864 bytes | 專案負責人 | 2026-12-19 | 核准 |

## 村莊探索預覽

OpenAI imagegen 依核准概念稿生成，工具未回傳模型版號。以 sharp 0.35.6 輸出品質 90 的 WebP，放在 apps/game/src/features/learning/demo/art/。正式授權與人工審查未完成，僅限開發與 E2E。飛動蝴蝶、河面反光、風車葉片及蘑菇圈星光由 VillageScene 以 Phaser 繪製。

| ID | 檔名 | 來源 | 作者 | 授權 | 版本 | 工具與設定 | 審核者 | 審核日期 | 狀態 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| meadow | v01-meadow-v1.webp | AI 生成，村莊場景 r1 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，1600×900，501134 bytes | 專案負責人 | 2026-12-19 | 核准 |
| walker | v01-walker-v1.webp | AI 生成，角色 r1 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，896×896，4×4 格，328090 bytes | 專案負責人 | 2026-12-19 | 核准 |
| villagers | v01-villagers-v1.webp | AI 生成，角色 r1 | Codex 協作 | OpenAI 使用條款（輸出權利歸使用者，可商用；2026-12-19 確認） | v1 | imagegen，768×512，3×2 格，117050 bytes | 專案負責人 | 2026-12-19 | 核准 |
| map | v01-map-v1.json | 自製路線與停靠點 | Codex 協作 | 專案自製 | v1 | Tiled 等角 40×40，邏輯畫布 1280×720 | 專案負責人 | 2026-12-19 | 核准 |

### V01 音效試聽 r1

專案自製合成音，來源為 apps/game/src/features/learning/demo/village-audio.ts 的波形與濾波雜訊。無外部取樣、錄音或授權音庫。遊戲按需產生 24 kHz 單聲道 PCM。11 種音效包含開啟確認、腳步、流水、三位村民、蘑菇圈、風車、提示、再試一次及答對。

[試聽合輯](../references/v01/v01-sfx-preview.mp3) 由同一份合成程式輸出，FFmpeg 編碼 MP3，11.74 秒，94,701 bytes，僅供審聽。流水的雜訊每次生成略有差異。正式音訊交付格式與實機響度待驗收。

### V01 村莊音樂 r1

〈兔子村的早晨〉為本專案原創曲，由 Codex 協作編曲及合成。未使用外部錄音、音庫或取樣。保留[樂譜與合成程式](../references/v01/village-waltz.mjs)，由 Node 輸出 48 kHz 雙聲道浮點 PCM，使用 FFmpeg 編碼。32 小節，3/4 拍，每分鐘 80 拍，循環長度 72 秒。

| 格式 | 檔案 | 大小 | 用途 |
| --- | --- | ---: | --- |
| OGG Opus | [v01-bgm-village.ogg](../../../apps/game/src/features/learning/demo/art/v01-bgm-village.ogg) | 657,574 bytes | 優先播放 |
| MP3 | [v01-bgm-village.mp3](../../../apps/game/src/features/learning/demo/art/v01-bgm-village.mp3) | 720,525 bytes | 相容性備援與試聽 |

每種版本均低於 900 KB，兩個版本合計 1,378,099 bytes。載入或解碼失敗再請求備援。僅供開發及 E2E 預覽，實機聽感與正式素材審核待完成。

### V01-PET 小星仔 r1

[星星蛋與小星仔](../../../apps/game/src/features/learning/demo/art/v01-starling-v1.webp) 由 Codex 協作使用 imagegen 依原創角色描述生成，Sharp 縮放並轉為透明 WebP，512×256，兩格各 256×256，46,154 bytes。左格為星星蛋，右格為小星仔。授權及人工審核待確認，僅使用於開發與 E2E 預覽。

## 4. 審核紀錄（2026-12-19）

專案負責人逐項確認後核准，由 Claude 依其口述記錄。

- 上列表格的素材全部改為「核准」。AI 生成素材的授權依據為 OpenAI 使用條款：輸出權利歸使用者，可以商用。生成工具沒有回傳模型版號，所以未記錄版號。
- 以下素材沒有表格列，一併核准：
  - V01 音效：專案自製合成音，沒有外部取樣。
  - 村莊音樂〈兔子村的早晨〉：專案原創，沒有外部錄音或音庫。
  - 小星仔 v01-starling-v1.webp：AI 生成，授權依據同上。
- 前面各節「授權待查」「僅供開發與 E2E」「不得放入正式版」的說明，是核准前的紀錄。正式上線仍須依 CI-CD-PIPELINE 另立任務，並經人工核准部署（ADR-020、ADR-029）。

