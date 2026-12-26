# connect-four 專案知識庫

> 最後壓縮日期：2026-12-25
> 跨棋種共通憲法、UI/RWD、L1–L6 校準 SOP 與共用踩坑集中於 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md)，本檔僅保留 **connect-four 專案獨有** 知識（四層結構、建議 ≤ 150 行）。完整規則見 `../webapp-kit/docs/KNOWLEDGE.md`。

## ⚠️ 待裁決衝突／待確認是否過時

- （無）

## 🎯 第一層：願景、憲法與真人原話（神聖不可動區）

> 僅在使用者明確拍板後才可增修或廢止；壓縮時不得自動刪除或改寫。任何 AI 接手前必先完整閱讀此區。

### 專案願景與「為什麼要做」
- 提供一款秒開、離線可用、無廣告干擾且具人類天花板棋力（純 JS Bitboard 精確殘局解）的 7×6 四子棋網頁版，完整對齊 TaiOne 二人對戰棋類體驗。

### 🏛️ 不可動憲法原則
1. **純 JS Bitboard 單一輕量版（MIT）**：7×6 四子棋以 49-bit 雙 32-bit Bitboard（`ai.js`）即可在瀏覽器達到 ~4.4M nodes/sec 與精確殘局解，**不另分 `connect-four-master`**。
2. **實體落子視覺 1:1 對齊**：上方懸停預覽棋子半徑（`r=40`）必須與盤面實體孔洞／棋子 1:1 完全一致，且落下動畫起點須對齊懸停預覽中心點。
3. **Zero CDN Drift**：執行期不得依賴外部字體、CSS 或 JS CDN；離線單檔 `offline.html` 與封存歷史版皆須獨立運作。

### 🗣️ 真人關鍵原話摘錄（原汁原味保留，公開專案不含個資）
- （尚無新增專案專屬原話；跨棋種原則見 `TWO-PLAYER-GAME-SPEC.md`）

## 💡 第二層：給人看的技術真相與決策依據（消滅 AI 黑盒）

> 用白話記錄「AI 知道、但真人未必清楚」的平台限制、隱藏假設與技術取捨，供隨時據以下決定。

- `2026-12-25`｜**歷史封存隔離檢查很嚴格**｜`tools/history.mjs` 會用正規表達式改寫 `localStorage.getItem/setItem/removeItem(...)` 加上版本前綴，若程式裡寫到裸的 `localStorage` 或 `localStorage.clear()`，封存會直接報錯阻擋。代價是程式寫法必須保持直接呼叫三方法；好處是舊版與新版設定絕對不會互蓋。
- `2026-12-25`｜**離線單檔禁止 `location.reload`**｜`tools/verify.mjs` 明文禁止 `offline.html` 出現 `location.reload`，因此全域錯誤自救按鈕採 `history.go(0)`（必要時退回 `location.assign(location.href)`），確保離線檔也可一鍵重載。
- `2026-12-25`｜**線上 P2P 需連網但離線可玩全部單機功能**｜`pvp.js` 使用 PeerJS Cloud（`wss://0.peerjs.com`）做 WebRTC 信令；`offline.html` 與歷史封存仍保留完整人機對戰、同機雙人、打譜、擺殘局與棋譜匯出入，無網時不影響核心遊玩。
- `2026-12-25`｜**統計只限正式站且不含參數**｜GoatCounter 僅在 `https://peterkuo.github.io/connect-four/` 載入，排除 URL 參數、房號、棋譜與離線開啟。
- `2026-12-25`｜**不自動動到 `webApps` 公開清單**｜依本輪批次升級安排，本專案發布時直接 `git push origin main`，公開清單統一由協調者批次同步，避免多對話寫衝突。

## ⭐ 第三層：核心決策與踩坑解法（按重要度排序）

### 關鍵決策（為何這樣做）
- **Bitboard 搜尋與 L6 天花板**：雙 32-bit（`lo`/`hi`）位元板、PVS + 262K 精確鍵置換表 + 非必敗著法剪枝；L6（850ms）開局深度 15、中局 22、殘局 17 步內精確求解。
- **R2 偏好儲存版控**：`connect-four.prefs` 採 `{ schemaVersion: 1, aiLevel, evalProfile }` JSON，安全降級損毀資料並自動相容遷移舊鍵（`connect-four.aiLevel`、`connect-four.evalProfile`）；語言鍵維持 `connect-four.language` 不動。
- **R053 分享鍵配置**：主畫面右上角固定彎箭頭 `#quickShareBtn`（`main`），開啟 `#shareDialog` 集中提供盤面 PNG＋網址、QR 彈窗、局面連結、棋譜複製與線上房號／觀戰連結；Toast 統一 1.8s 淡出、零版面擠動。
- **棋盤座標標記**：於 `viewBox="0 -30 700 714"` 下緣增設 `A`–`G` 欄號（`y=679`），完全不更動既有孔洞／懸停 `r=40` 座標。
- **品質審計基準**：6 層審計報告維護於 `AUDIT_REPORT.md`，定向突變測試 `tools/audit-mutation.mjs` 維持 100% KILLED；另補上 `.github/workflows/verify.yml` + `tools/smoke.mjs`。

### 踩坑與解法（防重踩）
- **落子動畫與同步 AI 時序**：`animatedPly` 播放完畢後立即清零防止重複落下；同步 AI 思考與「◎ 評估」須延後至落子動畫落地後觸發；若啟用 `prefers-reduced-motion: reduce`，`dropDurationMs` 回傳 `0` 免空等。
- **WCAG AA 對比缺口**：原 `--muted: #6c655a` 在 `--btn: #e7e2d5` 上對比為 `4.45:1`（微幅未達 AA 4.5:1），調深為 `#5d564c` 後達 `5.60:1`（在 `--bg` 為 `6.41:1`），`.danger-btn` 亦調深為 `#b82f29`（>5.9:1）。
- **原生分享取消誤存檔**：`handleShareBoardPng` 原 `catch {}` 會在取消 `navigator.share` 後誤觸下載 PNG 並覆蓋剪貼簿；改為偵測 `err?.name === 'AbortError'` 即靜默返回。
- **觸控區補齊**：補齊 `--tap-min: 44px`、`--radius: 12px`，並將頂欄控制項、彈窗關閉鍵、打譜／擺殘局按鈕、分享配對鍵與分頁鍵提升至 ≥ 44px 高度。

## 📥 第四層：近期討論收件區（待壓縮）

- `2026-12-25`｜R2 規範升級（`d6540e5`）與 UI 打磨完成並封存 `v001`、推進至 `v002`；新增 `.github/workflows/verify.yml` 與 `tools/smoke.mjs`。
- `2026-12-26`｜依 `docs/REVIEW.md` 完成 `v003` 修繕：猜棋防劇透＋下一題、評估零跳動循環膠囊 `#evalProfilePill`、新一局二次確認防呆與終局聚焦、頂欄減法（隱藏預設 `#modeBadge`、語系收進 `#helpDialog`）、整併 `#ioDialog` 進 `#shareDialog`、放大次要觸控熱區、PNG 補 `A`–`G` 座標、線上 P2P 悔棋升級 `undo_req`/`undo_res` 雙向同意制（保留 `undo` 相容 `v001`）。
