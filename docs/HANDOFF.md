# Othello Master（黑白棋大師）專案交接現況

> 最後更新：2026-12-25｜現行版本：`v002`｜授權：`GPL-3.0-or-later`
> 正式站：https://peterkuo.github.io/othello-master/
> 閱讀順序：`AGENTS.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md` → `../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`

## 目前狀態

- **已完成 `v002`（R2 規範升級、UI 打磨與 CI 發布）**：
  - 保留單執行緒 **Egaroucid for Web WASM** 引擎於背景 Web Worker（免 COOP/COEP），搭配 `lite-ai.js` L1–L5 校準輕量備援；L6 與 `◎ 評估` 全火力跑 Egaroucid（含 `_calc_value` 精確殘局子差與 `opponentLevel` 勝率換算）。
  - 升級最新 `webapp-kit` 規範（`d6540e5`）：四層 `docs/KNOWLEDGE.md`（≤ 150 行）、Open Graph metadata、共用 CSS Design Tokens（`--bg`/`--surface`/`--ink`/`--accent`/`--line`/`--radius`/`--tap-min: 44px`）、`@media (prefers-reduced-motion: reduce)`、`:focus-visible`、WCAG AA 對比度強化（`--muted: #5a544a`、`wood` 座標 `#281b0b`）。
  - 實作 **R053 分享按鈕 `#shareAppBtn`**（置於主頁右上角分享彈窗頂端，優先 `navigator.share`，不支援時降級複製乾淨正式網址並顯示 1.8s 不擠動版面 Toast，18 語系翻譯補齊）。
  - 防禦性前端：`localStorage` 統一 `schemaVersion: 1`（`othello-master.prefs`、`try/catch`、損毀 JSON 安全降級、相容遷移舊鍵並保留 `history.mjs` 隔離相容性）、全域 `error`/`unhandledrejection` 逃生出口（低調底部浮條含重設設定與重新載入，不使用 `location.reload`）。
  - UI/UX 打磨與修 Bug：桌機右欄調寬至 `19.5rem` 修復「自動偵測」截字、評估強度選單置中、按鈕 hover/press 與 Toast 平滑淡入淡出、鍵盤 `?` 開說明 / `Esc` 關彈窗 / 棋盤格 `Enter`/`Space` 落子、修復關閉未建房 `pvpDialog` 卡在空線上模式的 Bug。
  - 封存 `v001` 離線快照至 `history/v001.html`（`history/index.json` 已更新）、重建 `v002` `offline.html`。
  - 補齊 `.github/workflows/verify.yml` 與 `tools/smoke.mjs`（CI 執行靜態／WASM 測試、Playwright 雙視窗無頭煙霧測試及 Pages 上線巡檢）。
- **驗收狀態**：
  - `node --test tools/verify.mjs tests/othello-master.test.mjs`：全綠燈。
  - 無頭 Edge CDP 煙霧與互動實測（桌面 `1280×800`、手機 `390×844`、`file://offline.html`）：**65/65 PASS**（0 console/pageerror、0 HTTP≥400、0px 溢位、全部主要觸控目標 ≥44×44px、QR `<svg>` 實際渲染可見、R053 分享與降級複製、損毀 JSON 安全降級、錯誤逃生出口）。

## 常用指令

```powershell
# 從 ../othello 單向同步共用 UI 與 lite-ai.js（注意先確認上游是否已納入 R2 升級）
node tools/sync-ui.mjs

# 建置單檔離線版與完整測試
node tools/offline.mjs
node --test tools/verify.mjs tests/othello-master.test.mjs

# 煙霧測試（CI 使用 Playwright；或本機安裝後執行）
node tools/smoke.mjs

# 本機／區網預覽（預設 http://127.0.0.1:4177/）
node tools/preview.mjs
node tools/preview.mjs --lan <LAN_IP>
```

## 已知限制

- 首次載入需初始化約 1.45 MB 的 Egaroucid WASM 模組，熱身瞬間會暫由同步 `lite-ai.js` 承接，不卡頓 UI。
- 因內建 Egaroucid（GPL-3.0），全站採 **GPL-3.0-or-later** 授權；需 MIT 授權者請改用 `../othello`。

## 下一步

1. GitHub Actions 首次執行後確認 `Verify Web App` workflow 與 Pages smoke check 綠燈。
2. 日後若從上游 `../othello` 執行 `sync-ui.mjs`，先比對確認上游已含 R2 升級（OG、R053、44px Tokens、`schemaVersion`、錯誤逃生出口、`pvpDialog` 修復），再執行 `offline.mjs → verify.mjs`。
3. 持續觀察真實手機／桌機瀏覽器載入 Egaroucid Worker 與 GoatCounter `/othello-master/` 收件狀態。
