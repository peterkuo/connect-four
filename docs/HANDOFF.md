# 專案交接｜connect-four（四子棋）

> 家族共通規則與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md) 與 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。專案專屬知識庫見 [KNOWLEDGE.md](KNOWLEDGE.md)（四層結構）。

## 目前狀態（v004）
- **授權**：MIT（純 JS 49-bit 雙 32-bit Bitboard 引擎，單一輕量版即達人類天花板／精確殘局解，免另分 `connect-four-master`）。
- **正式站**：`https://peterkuo.github.io/connect-four/`（Repo：`peterkuo/connect-four`，分支 `main`）。
- **歷史版本**：已封存 `v001`（`history/v001.html` 與 `history/index.json`，自 commit `1c8acbd687d2a897946d9a69206f4cd38bfcaa5b`）。
- **核心功能**：7×6 標準重力四子棋、L1–L6 校準 AI（PVS + 262K 置換表 + 非必敗剪枝，開局深度 15、中局深度 22、殘局 17 步精確秒解）、三檔漸進評估（依 `opponentLevel` 換算勝率；手機與打譜改採零跳動狀態列循環膠囊 `#evalProfilePill`）、`#evalBar` 勝率條（桌機左緣垂直／手機上緣水平 0px 擠移）、名局打譜（`classics.js`，含猜棋防洩題與下一題）、擺殘局（清空 3 秒確認）、統一分享與棋譜匯出入、線上 P2P 雙向悔棋與電腦協助同意制＋8 人觀戰、R163 護眼背景與功能區同步配色、單檔離線 `offline.html`（`Ctrl+S` / `⌘S`）。

## Wave 2 對齊紀錄（v003 → v004，2026-12-27）
- **stability-lint 全綠（0 error / 0 warn）**：`.pvp-section`/`.pvp-pane` 補 `grid-template-columns: minmax(0, 1fr)`（R157/R170）；`#helpDialog` footer 補精確 `https://peterkuo.github.io/webApps/` 回主頁連結並加 `verify.mjs`/`history.mjs` 精確白名單（R110）；`site.js` 改以 `getElementById('helpDialog')` 判讀說明彈窗（R168）。
- **手機直向 390×844 改採 5 層 Flex 直列**：修復 `board-status-gap: 171px > 24px`（`.topbar` 單行 `≤52px`、`.board-stage { flex: 0 0 auto; }`、`#moveLog` `order: 4; flex: 1 1 auto;`、`#playBar` 貼底鎖 `44px–56px`）。
- **R163 護眼背景與功能區配色**：6 組校準預設色票＋自訂 `<input type="color">`（WCAG 亮度推導並持久化至 `connect-four.prefs`，深色同步轉暗彈窗／徽章／棋譜與微降棋盤亮度），補齊 18 語系（每語系 **188 鍵**）。
- **v2 體驗檢查**：新增 `#evalBar` 勝率條（0px 位移）與 `?` 勝率依據說明；猜棋模式同步隱藏／停用 AI 評估防洩題；擺殘局清空新增 3 秒二次確認（R099）。
- **驗收結果（v004）**：重建 `offline.html`、`node --test tools/verify.mjs tests/connect-four.test.mjs` **27/27 PASS**、`stability-lint` **0 error / 0 warn**、`stability-smoke` **8/8 gates PASS**。

## REVIEW.md 產品打磨升級（v002 → v003，2026-12-26）
- **修復三大高頻互動破綻**：
  - **猜棋防劇透＋下一題**：`renderStudyBar()` 於 `studyGuess === true` 且未走到終局時自動隱藏 `#studyNote` 防劇透（通關或關閉猜棋後揭曉），並在 `.study-pills` 新增 `#studyNextGameBtn`（下一題）。
  - **評估零跳動（0px 位移）**：移除手機端 `.action-bar.eval-open` 額外展開第 2 列的規則，改於 `.status-right` 放置緊湊循環膠囊 `#evalProfilePill`（`Fast / Deep / Max`），同步支援打譜模式且切換評估時棋盤位置零抖動；另於評估膠囊加入 `<title>` 說明 `W/L` 為半步數。
  - **新一局防呆（R099）＋終局聚焦**：對局未結束且 `ply >= 2` 時點擊 `#newGameBtn` 須 3 秒內二次點擊確認並彈出 Top Layer Toast 提示；對局結束時為 `#newGameBtn` 套用 `.primary-btn` 引導開新局。
- **頂欄減法與彈窗整併**：
  - 預設 `mode === 'ai'` 時隱藏冗餘 `#modeBadge`；將低頻語系選單 `#language` 移入 `#helpDialog` 頂部 `.help-lang-row`，釋放手機 390px 頂欄寬度。
  - 移除重複的 `#ioDialog` 與 `#modeDialog` 內的重複入口（`#modeDialog` 精簡為 4 個核心模式），將「下載 `.txt`」與「匯入棋譜／局面」收斂至 `#shareDialog` 下方 `<details id="ioDetails">`。
- **觸控區、PNG 座標與 P2P 悔棋同意制**：
  - 提升 `#pvpRoomBadge`、`.consent-actions .mini-pill`、`.error-actions .mini-pill` 至 `44px`，`.study-pills .pill-btn` 提升至 `40px`，`#moveLog .move-chip` 提升至 `34px`。
  - `renderBoardPngBlob()` 畫布由 `700×660` 擴為 `700×696`，補畫與實機 SVG 一致的 `A`–`G` 欄座標。
  - `pvp.js` / `app.js` 線上悔棋升級為雙向同意制（`undo_req` / `undo_res`，沿用 `#pvpConsentBanner`），同時保留 `undo` 封包向後相容 `v001`。
  - 18 語系同步補齊 8 鍵（現行每語系 **178 鍵**）。

## R2 規範升級（`d6540e5`）與 UI 打磨重點（v001 → v002）
- **四層知識庫與 AGENTS**：`docs/KNOWLEDGE.md` 升級為四層結構（保留憲法原則、補上給人看的技術真相與踩坑解法）；`AGENTS.md` 對齊四層閱讀與 `收尾` SOP。
- **防禦性前端**：
  - `connect-four.prefs` 改採 `{ schemaVersion: 1, aiLevel, evalProfile }` JSON，所有 `localStorage.getItem/setItem/removeItem(...)` 皆包 `try/catch`、損毀 JSON 安全降級且自動遷移舊鍵（維持 `history.mjs` 隔離正則相容）。
  - 新增全域 `error` / `unhandledrejection` 逃生出口 `#errorBanner`（含「重設設定」「重新載入」「關閉提示」，採 `history.go(0)` 以符合 `verify.mjs` 禁用 `location.reload` 之離線規定）。
  - 確認零外部執行期 CDN 依賴（Zero CDN Drift）。
- **系列一致性、無障礙與 UI 打磨**：
  - 補齊 Open Graph（`og:type`、`og:title`、`og:description`）與對齊 `manifest.webmanifest` 主題色（`#f4f1e8`）。
  - 共用 CSS Tokens 補齊 `--radius: 12px`、`--tap-min: 44px`；頂欄控制項、彈窗關閉鍵、打譜／擺殘局／分享配對／分頁鍵提升至 `≥ 44px`。
  - 修正 WCAG AA 對比：`--muted` 由 `#6c655a` 調深為 `#5d564c`（`--btn` 上 `5.60:1`、`--bg` 上 `6.41:1`），`.danger-btn` 改 `--red-btn: #b82f29`（`> 5.9:1`），`.move-chip.is-yellow` 改 `#7b5604`（`6.28:1`）。
  - 補齊 `@media (prefers-reduced-motion: reduce)` 並在 JS `dropDurationMs` 同步停用等待延遲；`@media (hover: hover)` 避免觸控黏著 hover。
  - Toast 改為 1.8 秒自動淡出（零版面擠動）；補齊 `?` 快捷鍵開說明、`Esc` 關閉錯誤提示、點擊彈窗背景關閉；棋盤下緣新增低調 `A`–`G` 欄座標（維持 `r=40` 1:1 懸停落子對齊）。
  - 修復 `handleShareBoardPng` 在使用者取消原生分享（`AbortError`）後誤存 PNG 與覆蓋剪貼簿之問題。
  - 18 語系補齊錯誤提示 4 鍵（現行每語系 **170 鍵**，先前文件誤記為 105）。
- **GitHub Actions CI**：新增 `.github/workflows/verify.yml` 與 `tools/smoke.mjs`（靜態／離線／單元測試＋Playwright 桌面/手機煙霧測試＋Pages 部署後檢查）。

## 檔案分工
- `engine.js` / `ai.js`：7×6 重力規則、4 方向勝敗、棋譜匯出入、雙 32-bit Bitboard 搜尋引擎。
- `app.js` / `style.css` / `index.html`：棋盤與 `A`–`G` 標記、懸停預覽與動畫、偏好版控、錯誤逃生列、P2P／打譜／殘局／分享 UI。
- `classics.js` / `pvp.js` / `qr.js` / `locales.js`：名局題庫、WebRTC/PeerJS 線上對戰、離線 SVG QR、18 語系（每語系 170 鍵）。
- `tools/smoke.mjs` / `.github/workflows/verify.yml`：CI 自動化靜態與無頭瀏覽器煙霧測試。

## 驗證與建置指令
```powershell
node tools/prepare-preview.mjs
node --test tools/verify.mjs tests/connect-four.test.mjs
node tools/audit-connect-four.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs
```

## 已驗收項目（v003，2026-12-26）
- `node --test tools/verify.mjs tests/connect-four.test.mjs`：**27/27 PASS**（含 18 語系 178 鍵完整度、離線單檔同步、P2P `undo_req`/`undo_res` 驗證）。
- `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs connect-four`：**PASS（0 error, 0 warn）**。
- `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs connect-four`：**PASS（5/5 gates）**。
- 歷史基準（v002）：`tools/audit-connect-four.mjs`（3,500 局 / 73,902 步 / 167,022 項不變量 / 41/41 戰術 / 9/9 P2P 故障注入）與 `tools/audit-mutation.mjs`（12/12 KILLED）詳見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)。

## 公開清單與待決事項
- **公開清單（`webApps`）**：本輪依規範不直接修改 `webApps`，改入排程佇列待總控統一同步版號至 `v003`。
- **待實機**：iOS Safari / Android Chrome 主畫面安裝、實體觸控手感與原生分享選單（`navigator.share`）取消行為。
