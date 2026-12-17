# 跨平台架構
P0 Web、P1 PWA、P2 Capacitor iOS/Android；科目發布獨立於平台。React/Vite/Phaser/Tailwind 共用 build；不採 React Native，因 Phaser 依賴瀏覽器，RN 仍需 WebView。未來 apps/mobile 包裝 game build；packages/platform 按實際需求建立，不在 T00 預裝原生 SDK。介面涵蓋 storage、network、lifecycle、notifications、auth redirect；web/native adapter 注入，game-core 不直接依賴。原生 token 用經審核的 Keychain/Keystore plugin；Preferences 僅非敏感設定。離線 IndexedDB/SQLite 待需求驗證，不存私有判分。
