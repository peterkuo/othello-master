# Othello Master（黑白棋大師）

> **授權特別聲明（License Notice）**：與 TaiOne 其他 MIT 授權的靜態 Web App 不同，本專案因內建 **Egaroucid for Web（WebAssembly）** 世界冠軍級黑白棋引擎，整體依 **GNU General Public License v3.0 or later（GPL-3.0-or-later）** 授權散布（詳見 [LICENSE](./LICENSE) 與 [docs/RIGHTS.md](./docs/RIGHTS.md)）。若您需要 **MIT 授權** 的純 JS 輕量版本，請改用同系列的 [Othello（黑白棋輕量版）](../othello)。

## 特色
- **世界冠軍級 Egaroucid WASM 引擎**：內建單執行緒 Egaroucid for Web WebAssembly 引擎（含開局庫、神經網路評估與超深殘局精確解），不需 `SharedArrayBuffer` 或 COOP/COEP 標頭，在手機、平板、桌機與 GitHub Pages 上皆可於背景 Web Worker 順暢運算。
- **雙引擎六級階梯（Bitboard + Egaroucid）**：Lv.1～Lv.5 採用校準即時 Bitboard 引擎（零冷啟動、體感一致）；**Lv.6 特級大師**與**`◎ 評估`**全火力呼叫 Egaroucid for Web（WASM）世界冠軍級引擎＋殘局精確算透，WASM 熱身期間零卡頓。
- **全合法手盤面評估**：`◎ 評估` 透過 Egaroucid `_calc_value` 計算每一步合法落的預測子差與校準勝率，殘局自動精確算透並標示確切子差（如 `+4`、`-2`）。
- **完整沿用輕量版體驗**：14 局經典開局與殘局打譜、自由擺殘局、四種護眼盤面主題、WebRTC 線上雙人 P2P 與觀戰、獨立分享視窗與離線 QR Code、18 語系，以及 `Ctrl+S` 單檔離線版 `offline.html`。

## 開發與單向同步
```bash
# 從輕量版 ../othello 單向同步共用 UI（絕不反向寫回 ../othello）
node tools/sync-ui.mjs
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/othello-master.test.mjs
```
