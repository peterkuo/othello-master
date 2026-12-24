# Othello Master 專案規則

本專案沿用上層共用規範 `../webapp-kit/AGENTS.md` 與 `../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md`（備援快照見 `docs/WEBAPP-RULES.md`）。

## 專案定位與例外

- **產品名稱**：`othello-master`（繁中「黑白棋大師」、英文「Othello Master」）。
- **授權例外**：因內建 Egaroucid for Web（GPL-3.0-or-later），本專案整體採用 **GNU GPL-3.0-or-later** 授權，與輕量版 `../othello`（MIT）分庫維護。
- **單向 UI 同步**：共用介面檔（`engine.js`、`classics.js`、`app.js`、`style.css`、`qr.js`、`pvp.js`、`index.html`、`locales.js`）一律透過 `node tools/sync-ui.mjs` 自 `../othello` 單向同步，絕不反向寫回 `../othello`。
- **引擎架構**：`ai.js` 透過背景 Web Worker 執行 `vendor/egaroucid/ai.js` + `ai.wasm`（支援 HTTP 載入與 `offline.html` 內嵌 gzipped Base64 載入），並保留同步 Bitboard 備援確保冷啟動零阻塞。

## 常用指令

```powershell
node tools/sync-ui.mjs
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/othello-master.test.mjs
node tools/preview.mjs
```
