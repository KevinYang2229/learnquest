# 模組依賴與邊界
v0.4｜待 T00 驗證

箭頭 A → B 表示 A 可 import B；未列出的跨 package 依賴預設禁止。

| 模組 | 可依賴 | 禁止 |
|---|---|---|
| contracts | Zod 等契約基礎依賴 | React、Phaser、DB、其他內部套件 |
| learning | contracts | DOM、Phaser、HTTP、DB、Auth |
| game-core | contracts、Phaser | React、learning 私有判分、DB、Auth、金流 |
| ui | React、CSS、必要公開契約 | game-core、後端、app |
| marketing | ui、contracts | game/admin 內部來源、Phaser |
| game | ui、contracts、game-core | admin/marketing 來源、私有判分 |
| admin | ui、contracts | game 內部來源、私有 scoring fixture |
| Edge functions | contracts、learning、服務端 SDK | ui、game-core、app |

Content Engine 是邏輯模組，不新增獨立服務：contracts 管 schema、game-core 管互動模板、app loader 管公開教材載入、後端 content 管版本及發布。Learning Engine 為純函式；正式判分僅 Edge 呼叫。訪客試玩可用獨立公開示例判分，不得發正式獎勵或載入私有規則。

```mermaid
flowchart TD
 M[marketing] --> U[ui]
 A[admin] --> U
 G[game] --> U
 G --> C[contracts]
 G --> P[game-core]
 P --> C
 E[Edge functions] --> C
 E --> L[learning]
 L --> C
 E --> D[(Postgres)]
```

## 依賴治理
跨套件透過 package exports，禁止 deep import、循環依賴、跨 app 相對路徑。app feature 透過公開入口或共用 services 溝通，不直接引用其他 feature 私有檔案；routes 為組裝層。T00 使用 ESLint no-restricted-imports 或等效規則檢查上述邊界，CI 檢查循環依賴（工具由 T00 選定並記錄）。新增套件或跨層依賴須 ADR；不得為消除 lint 關閉規則。測試驗證 browser bundle 不含 service role、私有 fixture、正式判分規則。契約變更同步 OpenAPI、Zod、JSON Schema 與測試，破壞性變更先確認。
