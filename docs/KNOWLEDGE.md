# Othello Master（黑白棋大師）專案知識庫

> 最後壓縮日期：2026-12-25
> 本檔為 `othello-master` 專案專屬知識（純標準 Markdown、隨專案 Git 保存，換任何 AI 皆可無痛接手；壓縮後建議 ≤ 150 行，不抄錄全域共通規範）。跨棋種共通規範請見 `../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md`。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供免安裝、離線可用、兼具世界冠軍級 **Egaroucid for Web WASM** 棋力與一致棋類體驗的黑白棋大師版，讓玩家在手機、平板、桌機與單檔 `offline.html` 上都能隨時對弈、打譜、擺殘局與分析勝率。

### 🏛️ 不可動憲法原則
1. **嚴格遵守 GPL-3.0-or-later 授權邊界**：內建 Egaroucid for Web WASM，必須保留完整 `LICENSE`、`docs/RIGHTS.md` 與原始碼出處標示，絕不可回流任何 GPL 資產至 MIT 的 `../othello`。
2. **單向同步不可逆**：共用 UI、`locales.js`、`classics.js` 與 `lite-ai.js` 一律由 `node tools/sync-ui.mjs` 從 `../othello` 單向拉取；客製差異集中於 `config.js`、`ai.js` 與 `vendor/`。
3. **零 COOP/COEP 相依**：必須維持單執行緒 WASM Web Worker 架構，確保免 `SharedArrayBuffer` 即可在 GitHub Pages 與本機 `file://` `offline.html` 正常運作。
4. **象棋母版一致體驗**：保留名局打譜、擺殘局、完整存／讀棋譜、2P 電腦輔助、依 `opponentLevel` 換算勝率、可捲動互動棋譜、統一用語（`悔棋／前進／換手`）、右上角獨立分享彈窗與 QR Code。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- `TWO-PLAYER-GAME-SPEC.md` 棋類實作憲法原則：「我們提供，使用者可以不用；我們有了不提供，想要的使用者就覺得不貼心。一致的棋類體驗是重要的。」

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

- `2026-12-25`｜首次 WASM 冷啟動體積｜Egaroucid WASM 約 1.45 MB（打包進 `offline.html` 以 gzipped Base64 內嵌），首次開啟需短暫初始化；期間由同步 `lite-ai.js` 承接，不卡頓首屏操作，但若日後替換更大神經網路權重檔需評估行動端載入時間。
- `2026-12-25`｜授權分庫代價｜因 Egaroucid 為 GPL-3.0-or-later，本 repo 不能改回 MIT；未來若想合併進 MIT 工具包或商用閉源嵌入，必須改回輕量版 `../othello`。
- `2026-12-25`｜歷史封存腳本的靜態隔離限制｜`tools/history.mjs` 會把 `localStorage.getItem/setItem/removeItem(` 改寫為版本隔離鍵，且 `tools/verify.mjs` 禁止 `offline.html` 出現 `location.reload` 或 `fetch(`。因此**不可改用 `localStorage.clear()`、變數別名或 `location.reload()`**，重整自救一律使用 `location.replace(location.href)`。
- `2026-12-25`｜R2 本地打磨與上游單向同步關係｜本輪 R2 升級直接改動 `othello-master` 本 repo（含 `index.html`、`style.css`、`app.js`、`locales.js`）；日後若再從 `../othello` 執行 `sync-ui.mjs`，須先確認上游是否已納入同等變更（OG、R053 `#shareAppBtn`、44px Tokens、`schemaVersion`、全域錯誤逃生出口、`pvpDialog` 空關修復），避免被覆蓋。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- `2026-12-25`｜雙引擎分工（`lite-ai.js` + Egaroucid WASM）｜L1–L5 沿用輕量版已校準 Bitboard 引擎（零冷啟動、體感一致），L6「特級大師」與 `◎ 評估` 全火力呼叫 Egaroucid WASM Worker，並以 `_calc_value` 計算全合法步子差與 `opponentLevel` 預期勝率。
- `2026-12-25`｜版本組態隔離（`config.js`）｜以 `OTHELLO_CONFIG` 獨立定義 `slug: 'othello-master'`、`storagePrefix: 'othello-master'` 與公開網址，避免共站汙染 `localStorage` 與 Service Worker 快取。
- `2026-12-25`｜單檔離線打包（`tools/offline.mjs`）｜內嵌 Egaroucid WASM（gzipped Base64）與 Worker 腳本進 `offline.html`，確保 `file://` 斷網可跑世界冠軍級引擎。
- `2026-12-25`｜R053 分享與棋類憲法共存｜保留右上角彎箭頭開 `#shareDialog`（盤面圖、QR、盤面連結、棋譜、線上房號），並於彈窗頂端新增 `#shareAppBtn`：優先呼叫 `navigator.share`，不支援時降級複製乾淨正式網址（不含 `room` 等參數）並顯示 1.8s 不擠動版面 `#appToast`。
- `2026-12-25`｜CI 與無頭煙霧測試｜新增 `.github/workflows/verify.yml`（執行 `tools/verify.mjs` + `tests/othello-master.test.mjs` + `tools/smoke.mjs` + Pages 巡檢）與獨立 `tools/smoke.mjs`（內建白名單不耦合 `preview.mjs`）。

### 踩坑與解法（防重踩）
- `2026-12-25`｜關閉未建房 `pvpDialog` 卡在空線上模式｜原程式點「線上 P2P 對戰」切換 `mode = 'online'` 後，若按 `Esc`/`×` 取消關閉，`mode` 仍卡在 `'online'` 導致棋盤無法落子｜解法：監聽 `pvpDialog` `close` 事件，若 `mode === 'online' && !pvpSession` 自動切回 `'ai'` 並重繪。
- `2026-12-25`｜桌面右欄 `#language` 截字（「自動偵」）｜17.5rem 欄寬搭配兩個 44px 按鈕後，`#language` 實得寬度不足｜解法：桌機右欄調至 `19.5rem` 並調整 `flex` 比例與水平 padding，完整顯示「Lv.4 高手」與「自動偵測」。
- `2026-12-25`｜WCAG AA 對比度細節｜舊 `--muted`（`#6c655a`）在 `--btn`（`#e7e2d5`）僅 `4.45:1`，`wood` 座標 `#3d2c15` 在 `#a8834f` 僅 `3.84:1`｜解法：分別調深為 `#5a544a`（`5.80:1`）與 `#281b0b`（`4.81:1`）。
- `2026-12-25`｜`localStorage` 須維持字面直呼與禁用 `location.reload`｜`history.mjs` 靜態掃描與 `verify.mjs` 會攔截非標準呼叫與 `location.reload`｜解法：集中於 `safeReadPrefs/safeSavePrefs/safeResetAllPrefs`（`schemaVersion: 1`、包 `try/catch`、相容遷移舊鍵），錯誤逃生出口重載改用 `location.replace(location.href)`。

## 📥 第四層：近期討論收件區（待壓縮）

- `2026-12-25`｜`v002` R2 規範升級、UI 打磨與 CI 補齊：完成四層 `KNOWLEDGE.md`、Open Graph、`--radius`/`--tap-min: 44px` tokens、WCAG AA 微調、`prefers-reduced-motion`、hover/press 微互動與平滑 Toast、鍵盤 `?`/`Esc` 與棋盤 `Enter`/`Space` 落子、R053 `#shareAppBtn`（18 語系）、`localStorage` `schemaVersion: 1` 防呆、全域錯誤逃生出口、`pvpDialog` 空關修復、封存 `v001` 至 `history/`、新增 `.github/workflows/verify.yml` 與 `tools/smoke.mjs`。
