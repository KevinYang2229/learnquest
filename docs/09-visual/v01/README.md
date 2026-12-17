# V01 送審包

版本 0.1｜2026-12-17｜待人工審核（決策見 ADR-020）

V01 依 VERTICAL-SLICE 須「先審核概念稿，再實作與實機驗收」。[第一版概念稿](../references/README.md) 已由使用者核准，試玩畫面實作中；其他審核見驗收清單。

| 文件 | 用途 | 使用者 |
| --- | --- | --- |
| [ART-BRIEF.md](ART-BRIEF.md) | 風格板與場景／角色／HUD 三張概念稿的需求、切片故事板 | 美術、產品 |
| [ASSET-MANIFEST.md](ASSET-MANIFEST.md) | V01 素材清單、規格、預算與授權紀錄欄位 | 美術、音效、工程 |
| [PLAYTEST-PLAN.md](PLAYTEST-PLAN.md) | 兒童試玩流程、家長同意書範本、觀察紀錄表 | 試玩主持人、產品 |
| [BROWSER-AUDIT.md](BROWSER-AUDIT.md) | 初載、動畫回呼、觸控與離場量測及限制 | 工程、QA |
| [ACCEPTANCE-CHECKLIST.md](ACCEPTANCE-CHECKLIST.md) | G1–G5 各關卡的通過條件與簽核欄 | 審核者 |

## 流程與關卡（Gate）
1. **G1 概念稿核准**：風格板＋三張概念稿，依 ART-BRIEF 審核。未核准不進下一步。
2. **G2 教材審核**：三個任務的題目、提示、回饋文案由教師審核（LDD：未審核不可公開）。可與 G1 平行。
3. **G3 實作**：依核准稿製作正式素材並實作切片；工程 DoD 通過。正式驗收禁止佔位素材。
4. **G4 實機驗收**：依 VISUAL-ACCEPTANCE 測試裝置、幀時間、reduced motion、靜音、背景恢復、場景清理。
5. **G5 兒童試玩**：依 PLAYTEST-PLAN，在家長同意下觀察。

G1–G5 全部通過才算 V01 通過；未通過先修正，不進行 40 關量產。V01 不取代 T11 的 50 家庭市場驗證。

## 已定範圍
- 一村莊（新手村）、一名玩家角色、三名 NPC、三個數學任務、三處探索點，體驗 10–15 分鐘。
- 三個任務沿用 T03 模板：**比較、分配、排序**。VERTICAL-SLICE 原文的「分組」以「排序」替代（ADR-020）。
- 寵物、三套服裝、圖鑑為選配，不在本次範圍。

## 2026-12-17 試玩預覽

在 game 開發服務開啟 /demo。點小橋、蘑菇圈及風車可讀探索文字，開始冒險後用點選、拖曳或鍵盤完成比較、分配、排序。暫停對話框阻擋作答，Escape 可回到原題。核准的村莊插圖只在開發與 E2E 出現。

已執行 lint、typecheck、329 項 Vitest。Chromium 執行 guest-demo、game-bridge、templates、ui-smoke、village 共 40 項通過（2 workers，75 秒上限）。統一蘋果大小後再跑 guest-demo 與 village 8 項通過。game、admin 建置成功，marketing 預設 Turbopack 開埠受限，改用 next build --webpack 成功。未驗證真機效能、教材或素材授權。分層村莊、角色行走、探索動畫、音訊及獨立音量控制仍待製作。

## 森林市集第一題

本機進入 /demo，按「開始冒險」。第一題可拖星星、點籃子，或用 Tab 配合 Enter／空白鍵。答錯後按「提示」，再選另一籃送出。按「下一題」進入松鼠果園。

Chromium 開發版畫面（WebP 截圖，僅供審稿）包含 [桌面](../references/v01/v01-market-wide-r1.webp)、[平板](../references/v01/v01-market-tablet-r1.webp)、[直向手機](../references/v01/v01-market-phone-r1.webp)、[橫向手機](../references/v01/v01-market-compact-r1.webp)、[答錯與提示](../references/v01/v01-market-retry-r1.webp) 及 [答對](../references/v01/v01-market-correct-r1.webp)。桌面與手機尺寸由瀏覽器模擬，尚待實機驗收。

本輪驗證通過 pnpm lint、pnpm typecheck、pnpm test（329 項）、game production build，以及 Chromium 的 village、guest-demo、templates、game-bridge、ui-smoke（44 項，2 workers，75 秒上限）。確認正式版未輸出待審 WebP。Vite 仍提示延遲載入的 Phaser chunk 超過 500 kB。未完成角色動畫、音訊、實機與兒童試玩驗收。

## 松鼠果園與貓頭鷹倉庫

在開發版 /demo 完成第一題，接著到松鼠果園分配蘋果。可以拖動蘋果、點選來源再點籃子，或用每籃的「放入」「拿出」。倉庫可拖曳兩籃交換、依序點兩籃，或按「左移」「右移」調整。鍵盤操作使用 Tab、Enter 或空白鍵。短螢幕橫放時縮短操作列，提示與作答回饋會捲入視野。

以下為 Chromium 開發版截圖，供內部審稿，未經實機驗收。

| 任務 | 桌面 | 平板 | 手機直向 | 手機橫向 |
| --- | --- | --- | --- | --- |
| 松鼠果園 | [1440×900](../references/v01/v01-orchard-wide-r1.webp) | [768×1024](../references/v01/v01-orchard-tablet-r1.webp) | [375×812](../references/v01/v01-orchard-phone-r1.webp) | [844×390](../references/v01/v01-orchard-compact-r1.webp) |
| 貓頭鷹倉庫 | [1440×900](../references/v01/v01-store-wide-r1.webp) | [768×1024](../references/v01/v01-store-tablet-r1.webp) | [375×812](../references/v01/v01-store-phone-r1.webp) | [844×390](../references/v01/v01-store-compact-r1.webp) |

本輪 pnpm lint、pnpm typecheck、pnpm test（365 項）、game production build 及 Chromium 的 village、guest-demo、templates、game-bridge、ui-smoke（44 項）通過。四種尺寸均完成三題，驗證觸控與鍵盤、48px 作答按鈕、提示和完成頁。待審插圖未進 production，Phaser 延遲載入檔仍超過 Vite 的 500 kB 提醒值。

## 村莊探索

在開發版 /demo 點選小徑、村民或下方地點按鈕。星號標示目前可接任務的村民。依序找兔子村長、松鼠、貓頭鷹，等主角抵達後選「接受任務」。答對按「回到村莊」會保留本次試玩的進度。回村後可以走去下一站，或直接開始下一題。「開始冒險」保留連續答題流程。鍵盤用 Tab 選地點、Enter 或空白鍵前往，暫停時可按 Escape 繼續。啟用減少動態效果時直接抵達。

[村口全景](../references/v01/v01-walk-village-r1.webp) · [手機接任務](../references/v01/v01-walk-rabbit-r1.webp) · [第一題後回村](../references/v01/v01-walk-squirrel-r1.webp)

小橋可看蝴蝶、蘑菇圈有星光、風車可加速。走路以小徑為限。完整地形分層、前景淡化、正式音訊、實機效能測試與學生試玩仍待完成。

本輪通過 pnpm lint、pnpm typecheck、pnpm test（367 項）、game production build 及 Chromium 相關 E2E（46 項）。調整地圖比例與環境動畫後再次通過場景 ESLint、game 型別檢查與建置、路徑測試 2 項、探索往返及暫停 E2E 2 項。場景離開驗證涵蓋畫布移除，尚未做長時間記憶體量測。

### 村莊前景預覽

[小橋畫面](../references/v01/v01-bridge-r1.webp)

從村口選「小橋」，觀察主角腳邊的橋欄。點小橋左下方的出口，沿下坡走到橋尾時橋欄會淡化。再選「蘑菇圈」，檢查花叢與菇帽的前後關係。開啟減少動態效果時，移動與透明度直接切換。

目前有橋欄、菇帽、兩處花叢和燈籠五塊前景。建築與地面仍共用底圖，獨立碰撞層、正式音訊、實機與學生試玩尚待驗收。

### 村莊地形碰撞預覽

新增六塊碰撞區。點瀑布或下游的水面會走到小橋，點市集、果園、倉庫會分別走向兔子村長、松鼠、貓頭鷹。點風車塔身會到風車旁。沿用原有按鈕，鍵盤也能到達相同地點。

試玩時可從村口點下游，再點倉庫屋頂，最後點市集攤位。確認主角沿小徑走、先提示任務順序，抵達兔子村長才可接受第一個任務。碰撞以角色腳底中心判定，水面與建築採近似輪廓，行走範圍仍限小徑。

### 村莊音效試玩

[聽 11 種音效](../references/v01/v01-sfx-preview.mp3)。依序為開啟、走路、小橋流水、兔子、松鼠、貓頭鷹、蘑菇圈、風車、提示、再試一次、答對。

選「開啟音效」，再選「小橋」。走路時有腳步聲，抵達後聽見三秒流水。使用減少動態效果時直接抵達，省略腳步。村莊與任務的「暫停」選單都能調整音效或靜音。預設關閉，初始音量 35%。切到背景再返回需手動開啟。音量只保留在當次試玩頁面。尚無背景音樂及語音。

### 村莊配樂試玩

[試聽〈兔子村的早晨〉](../../../apps/game/src/features/learning/demo/art/v01-bgm-village.mp3)。點村莊標題旁的「開啟音樂」，等木琴和撥弦進入後，走到小橋，再開啟音效比較流水聲與旋律。約 36 秒時笛聲接過主旋律，第 72 秒回到開頭。

村莊配樂預設關閉，初始音量 25%。在「暫停」內獨立調整音樂和音效，按「繼續探索」接續播放。切到背景或離開村莊時音樂停止，返回後需手動開啟。重新進村會重設音樂音量。若音樂無法載入，可按「重試音樂」或照常探索。

### 村莊任務與導航

[直版手機](../references/v01/v01-village-hud-portrait.webp) · [橫版手機](../references/v01/v01-village-hud-landscape.webp) · [桌機](../references/v01/v01-village-hud-desktop.webp)

上方顯示第幾個任務和要找的村民。星星標示目前任務，打勾表示已完成。可點地圖，也可選村民頭像或地點縮圖。拜訪當前村民後，主按鈕會變成「接受任務」。走去別處仍可選擇直接開始。

手機直版將導航放在地圖下方，寬度至少 640px 且高度不超過 540px 時移到右側。試玩時可在同一場景旋轉螢幕，再點市集與小橋確認角色、點選位置與底圖一致。截圖為 Chromium 模擬，尚待實機及兒童試玩。

### 答題回饋與過關畫面

[答對回饋](../references/v01/v01-finale-feedback.webp) · [手機直版](../references/v01/v01-finale-portrait.webp) · [手機橫版](../references/v01/v01-finale-landscape.webp) · [桌機](../references/v01/v01-finale-desktop.webp)

在森林市集先試答一次，再按提示。答對後，村民旁會出現星星，回饋會說明完成了什麼。寬螢幕的任務列會把已完成的題號改成勾號，窄螢幕保留文字題號。第三題後按「看看成果」，三位村民的印章分別代表比較多少、平均分配、由少到多。

過關時鍵盤焦點移到完成標題。動畫期間可直接選「再玩一次」，開啟減少動態效果時印章直接顯示。截圖為 Chromium 模擬，仍需實機與兒童試玩。

### V01-PET 星星蛋與小星仔

[集星進度](../references/v01/v01-starling-progress.webp) · [直版孵化](../references/v01/v01-starling-portrait.webp) · [橫版孵化](../references/v01/v01-starling-landscape.webp) · [帶小星仔到小橋](../references/v01/v01-starling-bridge.webp)

完成三個任務後選「看看成果」，再按「再玩一次」。小星仔會跟著主角，依序去小橋、蘑菇圈和風車，可看到不同反應。重新整理或離開試玩後清除。[設計決策](ADR-V01-PET.md)

待符合試玩計畫前置條件後，在原本的自由探索時段觀察孩子是否注意到星星蛋、能否說出下一步、孵化後是否自行回村及拜訪探索點。分開記錄重玩數學題與只想陪夥伴探索的情形，避免把回村點擊直接解讀為學習動機提升。
