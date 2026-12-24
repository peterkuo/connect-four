# 專案知識庫｜connect-four（四子棋）

> 最後更新：2026-12-24
> 跨棋種共通憲法、UI/RWD、L1–L6 校準 SOP 與共用踩坑已集中於 [KNOWLEDGE-TWO-PLAYER.md](../../webapp-kit/docs/KNOWLEDGE-TWO-PLAYER.md)，本檔僅保留 **connect-four 專案獨有** 決策與坑點。

## ⚠️ 待裁決衝突／待確認是否過時

（目前無）

## 🏛️ 第一層：專案憲法原則（不可動底線）

1. **純 JS Bitboard 單一輕量版（MIT）**：7×6 四子棋以 49-bit 雙 32-bit Bitboard（`ai.js`）即可在瀏覽器達到 ~4.4M nodes/sec 與精確殘局解，**不另分 `connect-four-master`**。
2. **實體落子視覺 1:1 對齊**：上方懸停預覽棋子半徑（`r=40`）必須與盤面實體孔洞／棋子 1:1 完全一致，且落下動畫起點須對齊懸停預覽中心點。

## ⭐ 第二層：核心重點與現行決策

- **Bitboard 搜尋與 L6 天花板**：採雙 32-bit（`lo`/`hi`）位元板、PVS + 262K 精確鍵置換表 + 非必敗著法剪枝；L6（850ms 預算）開局可算至深度 15、中局深度 22、殘局 17 步內精確求解。
- **落子動畫與同步 AI 時序**：`animatedPly` 播放完畢後立即清零防止重複落下；同步 AI 思考與「◎ 評估」須延後至落子動畫落地後觸發，避免棋子停滯半空。
- **品質審計基準**：6 層審計報告固定維護於 `AUDIT_REPORT.md`，定向突變測試 `tools/audit-mutation.mjs` 維持 100% KILLED。

## 📥 第三層：近期討論收件區（待壓縮）

（目前清空）
