# 專案交接｜connect-four（四子棋）

> 家族共通規則與踩坑請見 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md) 與 [TWO-PLAYER-GAME-SPEC.md](../../webapp-kit/docs/TWO-PLAYER-GAME-SPEC.md)。

## 目前狀態（v001）
- **授權**：MIT（純 JS 49-bit 雙 32-bit Bitboard 引擎，單一輕量版即達人類天花板／精確殘局解，免另出大師版）。
- **正式站**：`https://peterkuo.github.io/connect-four/`（Repo：`peterkuo/connect-four`）。
- **核心功能**：7×6 標準重力四子棋、L1–L6 校準 AI（PVS + 262K 置換表 + 非必敗剪枝，開局深度 15、中局深度 22、殘局 17 步精確秒解）、三檔漸進評估（依 `opponentLevel` 換算勝率）、名局打譜（`classics.js`）、擺殘局、棋譜匯出入、獨立分享／QR、線上 P2P＋觀戰、單檔離線 `offline.html`（`Ctrl+S`）。

## 檔案分工
- `engine.js`：7×6 重力盤面、4 方向勝敗與 42 步和局判定、殘局驗證、棋譜編解碼。
- `ai.js`：雙 32-bit Bitboard 搜尋引擎（~4.4M nodes/sec）、L1–L6 難度階梯、`evaluateMoves`（含 `opponentLevel`）。
- `app.js` / `style.css`：木質棋框、1:1 實體尺寸（`r=40`）懸停預覽與對齊落子動畫、Web Audio 音效、P2P 與觀戰介面。
- `classics.js` / `pvp.js` / `qr.js` / `locales.js`：名局題庫、WebRTC/PeerJS 線上對戰、離線 SVG QR、18 語系（每語系 105 鍵）。

## 驗證與建置指令
```powershell
node tools/offline.mjs
node --test tools/verify.mjs tests/connect-four.test.mjs
node tools/audit-connect-four.mjs
node tools/audit-mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs
```

## 已驗收項目
- `tools/verify.mjs`：16/16 PASS；`tests/connect-four.test.mjs`：6/6 PASS。
- 6 層審計報告見 [AUDIT_REPORT.md](../AUDIT_REPORT.md)（含 100% 定向突變擊殺、L1–L6 分級校準與懸停落子 1:1 視覺驗證）。
- 已同步更新 `tools/directory-names.json`（18 語系）與 `tools/preview.mjs`。
