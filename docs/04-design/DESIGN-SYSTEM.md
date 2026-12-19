# UI 規範

版本 0.3｜2026-12-17｜待實作與審核

暫定品牌紫 #6254B5、深文字 #20243B、背景 #F7F7FC、成功 #18794E；文字對比實測 AA。兒童觸控目標至少48px、正文20px、家長正文16px；8px spacing grid。共用 Button、Dialog、Progress、Feedback、Card；focus visible、鍵盤操作、非顏色唯一提示、減少動態模式。不得用恐嚇文案誘導付費。

## 1. 技術與目錄
Tailwind CSS v4 為唯一 utility CSS 框架，Native CSS 處理特殊造型、keyframes、第三方覆寫。三個 app 共用 packages/ui；各 app 只保留入口 CSS 與頁面特有樣式。Phaser 場景使用引擎 API，與 DOM 共用語意色但不共用 CSS class。
```text
packages/ui/
  components/
  styles/
    index.css
    tokens.css
    theme.css
    typography.css
    animations.css
    utilities.css
apps/marketing/src/styles/index.css   # 依 v0.4 FRONTEND-ARCHITECTURE（ADR-014）
apps/game/src/styles/index.css
apps/admin/src/styles/index.css
```
## 2. Token 與 Tailwind v4 整合
以下為實作範例（尚未執行）。tokens.css 是唯一色彩來源：
```css
:root {
  --lp-brand: #6254b5;
  --lp-text: #20243b;
  --lp-surface: #f7f7fc;
  --lp-success: #18794e;
}
```
共用 theme.css：
```css
@theme inline {
  --color-brand: var(--lp-brand);
  --color-ink: var(--lp-text);
  --color-surface: var(--lp-surface);
  --color-success: var(--lp-success);
  --spacing-touch: 48px;
}
```
共用 index.css 依序匯入 tokens、theme、typography、animations、utilities（不重複匯入 Tailwind）。各 app 的上述入口 CSS：
```css
@import "tailwindcss";
@import "@learnquest/ui/styles.css";            /* packages/ui 公開 export */
@source "../../../../packages/ui/components";  /* 相對於 apps/*/src/styles/ */
```
路徑以本節目錄為準，移動入口時須調整。Vite game/admin 使用 @tailwindcss/vite；Next.js marketing 使用 @tailwindcss/postcss 與 postcss.config.mjs。三者安裝 tailwindcss v4 相容版本，T00 鎖定實際版本並提交 lockfile。每個 app 僅匯入一次入口 CSS。不得沿用 v3 的 @tailwind base/components/utilities 或預設要求 tailwind.config.js。
## 3. 元件與響應式
Button、Dialog、Card、Progress、Feedback 提供 typed props 與完整靜態 class 對照表；例 `bg-brand text-white min-h-touch focus-visible:outline-2`。禁止 `bg-${color}` 類型的動態拼接。兒童介面正文至少20px、觸控48px；家長正文16px。以 768–1024px 平板優先，另驗證 375px 手機與 1440px 桌面；直向不強制旋轉，Canvas 外提供替代操作。對話框管理焦點、Escape 與關閉後焦點回復；回饋不只靠顏色。動畫遵守 prefers-reduced-motion，Motion 僅在 CSS 不足時評估。字型優先系統繁中字型，新增字型須審核授權與載入成本。
## 4. 驗收
三個 app production build 後共用 Button 的品牌色、尺寸、focus 狀態均生效；無水平溢出、無重複 Tailwind reset；以實際渲染驗證 WCAG AA 對比及鍵盤操作。遊戲 overlay 不遮蔽關卡操作，場景切換無殘留 DOM。
