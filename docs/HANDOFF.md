# Othello Master（黑白棋大師）專案交接現況

> 最後更新：2026-12-26｜現行版本：`v003`｜授權：`GPL-3.0-or-later`
> 正式站：https://peterkuo.github.io/othello-master/
> 閱讀順序：`AGENTS.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md` → `../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`

## 目前狀態

- **已完成 `v004`（2026-12-27 Wave 2 棋類修繕對齊，保留全部 Egaroucid WASM AI 強度與 `v003` 獨有 UX）**：
  - **手機 `390×844` 5 層 Flex 重構（修復 `101px` 巨柱按鈕與 `74px` 頂列）**：`main` 由 Grid `minmax(0,1fr)` 改為 `display: flex; flex-direction: column;`（`.topbar` `44px` → `.status-stack` → `.board-stage` `flex: 0 0 auto` → `.move-log` `flex: 1 1 auto` → `#playBar` `flex: 0 0 auto; margin-top: auto` 鎖定 `44px`），解決開局空棋譜隱藏後按鈕被拉成 `101px` 巨柱的破版；狀態列→棋盤間距 `5px`、零重疊、0px 溢位（含 `de`/`ar` RTL）。
  - **R163 護眼背景與功能區配色＋`#evalBar`**：偏好區新增 6 組校準色票＋自訂 `<input type="color" id="bgColorPicker">`（WCAG 亮度推導＋持久化至 `othello-master.prefs`，深色同步覆寫彈窗／徽章／錯誤列並微降棋盤亮度 `0.93`，保留既有 4 套棋盤主題 `#helpThemeSelect`）；新增零版面擠移細長勝率條 `#evalBar`（`evalShift: 0px`）。
  - **合規清理**：`#helpDialog` 移為第一個 `<dialog>`（R111/R168）；`<footer>`（`<!-- web:install -->` 外）補靜態 `#otherApps` 連結至 `https://peterkuo.github.io/webApps/`（`offline.html` 保留）；`t()` 安全 fallback；18 語系補 9 個 key。**未動 `ai.js` / `lite-ai.js` / `vendor/egaroucid/*`；未盲跑 `sync-ui.mjs` 以防覆蓋 `v003` 獨有 UX。**
  - **驗收（`v004`）**：`offline.html` 重建 PASS、`verify.mjs`+`othello-master.test.mjs` **24/24 PASS**（`L6 Egaroucid vs L5 Lite: Black 56-8 (+48), White 53-11 (+42)`）、`stability-lint` 0 error / 0 warn、`stability-smoke` 8/8 gates PASS、無頭 Edge CDP（`390×844` / `de` / `ar` / `1280×800` / `file://` `offline.html`）0 錯誤、0px 溢位。

- **已完成 `v003`（依 `docs/REVIEW.md` 完成 Top 3 與關鍵防誤觸／首屏優化）**：
  - **Top 1 防誤觸雙保險（`#newGameBtn` / R098 / R099）**：對局進行中（`moveNumber > 0 && !over`）點擊「↺ 新一局」改為 4 秒兩段式確認（紅底 `確定新局？` + Top Layer Toast 提示），確認重開後仍暫存 `lastClearedGame` 並顯示 5 秒帶「復原上局」按鈕的 Top Layer Toast，100% 防止拇指誤觸洗白棋譜。
  - **Top 2 首屏 80/20 減法與回饋**：將低頻 `#language` 收進 `#helpDialog` 偏好設定頂部（釋放手機頂列與桌機右欄寬度）；`#quickShareBtn` 右彎箭頭改為標準三點連線分享圖示；手機直式未落子前隱藏空 `#moveLog` 占位條；`computeEvalIfNeeded()` 等待 Egaroucid WASM 精算期間於 `#statusText` 顯示 `· 精算中…`；補上鍵盤 `←` / `→` 支援打譜步進與對局悔棋／前進。
  - **Top 3 放大 Egaroucid 大師賣點與文件對齊**：18 語系 `lv6` 明確標示 `(Egaroucid)`、補齊 8 組新增 i18n 鍵值；修正 `README.md` 準確說明 L1–L5（Bitboard）與 L6／`◎ 評估`（Egaroucid WASM）分工；名局打譜「猜下一手」猜錯時依評估計算並顯示「比正解少賺 N 子／勝率低約 N%」回饋。
  - 重建 `v003` 單檔離線版 `offline.html`。
- **驗收狀態（`v003`）**：
  - `node --test tools/verify.mjs tests/othello-master.test.mjs`：**24/24 PASS**（含 Egaroucid WASM L6 vs L5、18 語系完整性與 `offline.html` 一致性）。
  - `stability-lint othello-master`：**0 error(s), 0 warn(s)**；`stability-smoke othello-master`：**5/5 gates PASS**。
- **既有基礎（`v002`）**：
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
