# Othello Master（黑白棋大師）專案交接現況

> 最後更新：2026-12-25｜現行版本：`v001`｜授權：`GPL-3.0-or-later`
> 正式站：https://peterkuo.github.io/othello-master/
> 閱讀順序：`AGENTS.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md` → `../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md`

## 目前狀態

- **已完成**：整合單執行緒 **Egaroucid for Web WASM** 引擎於背景 Web Worker（免 COOP/COEP，相容 GitHub Pages 與 `file://` 單檔離線版），搭配 `lite-ai.js` 承繼輕量版已校準 L1–L5 並作為 WASM 熱身期間即時備援；L6 與 `◎ 評估` 全火力跑 Egaroucid（含 `_calc_value` 精確殘局子差與 `opponentLevel` 勝率換算）。
- **驗收狀態**：`verify.mjs`＋`othello-master.test.mjs` 全綠燈，單檔 `offline.html` 打包完成。

## 常用指令

```powershell
# 從 ../othello 單向同步共用 UI 與 lite-ai.js（絕不反向寫回）
node tools/sync-ui.mjs

# 建置單檔離線版與完整測試
node tools/offline.mjs
node --test tools/verify.mjs tests/othello-master.test.mjs

# 本機／區網預覽（預設 http://127.0.0.1:4173/）
node tools/preview.mjs
node tools/preview.mjs --lan <LAN_IP>
```

## 已知限制

- 首次載入需初始化約 1.45 MB 的 Egaroucid WASM 模組，熱身瞬間會暫由同步 `lite-ai.js` 承接，不卡頓 UI。
- 因內建 Egaroucid（GPL-3.0），全站採 **GPL-3.0-or-later** 授權；需 MIT 授權者請改用 `../othello`。

## 下一步

1. GitHub Pages 上線後實測手機／桌機瀏覽器載入 Egaroucid Worker、離線快取與 `offline.html` 單檔執行。
2. 確認 GoatCounter `/othello-master/` 正式站收件，並於 `webApps` 公開目錄同步登錄。
3. 日後上游 `../othello` 更新共用介面或 `ai.js` 時，依 `sync-ui.mjs → offline.mjs → verify.mjs` 順序重發。
