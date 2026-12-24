# Othello Master（黑白棋大師）專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔僅記錄 **Othello Master（GPL-3.0-or-later）專屬**的憲法、決策與踩坑；跨棋種共通規範請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md)。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🏛️ 第一層：憲法原則（不可動底線）

1. **嚴格遵守 GPL-3.0-or-later 授權邊界**：內建 Egaroucid for Web WASM，必須保留完整 `LICENSE`、`docs/RIGHTS.md` 與原始碼出處標示，絕不可回流任何 GPL 資產至 MIT 的 `../othello`。
2. **單向同步不可逆**：共用 UI、`locales.js`、`classics.js` 與 `lite-ai.js` 一律由 `node tools/sync-ui.mjs` 從 `../othello` 單向拉取；客製差異集中於 `config.js`、`ai.js` 與 `vendor/`。
3. **零 COOP/COEP 相依**：必須維持單執行緒 WASM Web Worker 架構，確保免 `SharedArrayBuffer` 即可在 GitHub Pages 與本機 `file://` `offline.html` 正常運作。

## ⭐ 第二層：核心重點與現行決策

- **雙引擎分工（`lite-ai.js` + Egaroucid WASM）**：L1–L5 直接沿用輕量版已校準 Bitboard 引擎（零冷啟動、體感一致），L6「特級大師」與 `◎ 評估` 全火力呼叫 Egaroucid WASM Worker，並以 `_calc_value` 計算全合法步子差與依 `opponentLevel` 換算之預期勝率。
- **版本組態隔離（`config.js`）**：以 `OTHELLO_CONFIG` 獨立定義 `slug: 'othello-master'`、`storagePrefix: 'othello-master'` 與公開網址，避免與輕量版共站時汙染 `localStorage` 與 Service Worker 快取。
- **單檔離線打包（`tools/offline.mjs`）**：將 `vendor/` 內 Egaroucid WASM 與 Worker 腳本轉為內嵌資源打包進 `offline.html`，確保斷網開啟 `file://` 仍可執行世界冠軍級引擎。
- **同步後必重跑驗證**：每次執行 `sync-ui.mjs` 後必須重新執行 `tools/offline.mjs` 並確認 `tools/preview.mjs` allowlist 與 `sw.js` 完整涵蓋 `vendor/`、`config.js`、`lite-ai.js`。

## 📥 第三層：近期討論收件區（待壓縮）

（目前清空）
