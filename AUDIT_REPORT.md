# Connect Four — QA & Audit Report (`v001`, Bitboard + Xiangqi-Spec Upgrade)

## One-Liner Full Verification Command

Run from `C:\projects\webApp\connect-four`:

```powershell
node tools/offline.mjs; node --test tools/verify.mjs tests/connect-four.test.mjs; node tools/audit-connect-four.mjs; node tools/audit-mutation.mjs
```

## Bitboard AI Benchmark (Dual-32-bit 49-bit Engine, L6 / 850 ms budget)

| Position | L6 Completed Depth | Nodes Searched | Time | Notes |
| --- | --- | --- | --- | --- |
| Opening (ply 0) | **15** | 3,674,112 – 4,005,888 | 851 ms | Plays center col `D` (`col 3`), ~4.4M nodes/sec |
| Early-Mid (ply 6) | **17 – 18** | 3,215,360 – 3,465,216 | 850 ms | Full PVS + 262K exact-key TT + non-losing move pruning |
| Midgame (ply 12) | **22** | 3,007,567 | 766 ms | Exact forced-outcome solve |
| Late-Mid (ply 18) | **17 (exact)** | 68,766 | 17 ms | Instant exact endgame solve |

## 6-Layer Audit Summary

| Layer | Suite | Result | Exact Metrics |
| --- | --- | --- | --- |
| 1 | `webapp-kit` Compliance & Offline Build (`tools/offline.mjs`, `tools/verify.mjs`) | **PASS** | 16/16 checks passed (`offline.html` synced, 18 languages / 105 keys each, zero `href=`/`src=` leaks, 18 directory names, CSP/archive/SW/GoatCounter/top-gap verified) |
| 2 | Core Engine & AI Unit Tests (`tests/connect-four.test.mjs`) | **PASS** | 6/6 suites passed (gravity, full/invalid column rejection, 4-direction wins, 42-move draw, Undo/Redo symmetry, Bitboard AI L1–L6 + `evaluateMoves`) |
| 3 | Independent Reference Model Cross-Check (`tools/audit-connect-four.mjs`, seed `20261224`) | **PASS** | 3,500 random games, **73,902 moves** (1,924 Red wins, 1,571 Yellow wins, 5 draws), 0 discrepancies |
| 4 | Property-Based Invariants (`tools/audit-connect-four.mjs`) | **PASS** | **167,022** invariant assertions (gravity, disc-count/ply parity, Undo/Redo exact restoration, horizontal mirror symmetry, post-finish move rejection) |
| 5 | AI Tactical Suite & P2P Fault-Injection (`tools/audit-connect-four.mjs`) | **PASS** | **41/41** AI tactical checks (win-in-1 & block-in-1 L2–L6; double-threat fork L4–L6) + **9/9** P2P fault-injection checks |
| 6 | Targeted Mutation Testing (`tools/audit-mutation.mjs`, isolated temp dir) | **PASS** | **12/12 KILLED (100%)** across P0/P1 mutations on `engine.js` |

## UI & Spec Alignment Checklist (`TWO-PLAYER-GAME-SPEC.md` / `xiangqi`)

- **Palette & Responsive Layout**: `#f4f1e8` background, `#2c2a26` ink, `#38574a` accent; desktop landscape 2-column grid (7×6 SVG board left, controls right); mobile portrait single-column `minmax(0, 1fr)` with 0px horizontal overflow.
- **Top Bar**: Title + Mode Badge + version + `[Level Select | Language (19 opts) | FB curved-arrow Share (#quickShareBtn) | ? Help]`.
- **Status Bar & Move Log**: Turn swatch/status + move count + `▶ 讓電腦走` (`#resumeAiBtn`) when paused on AI’s turn; scrollable interactive `#moveLog` with click-to-jump and branch-on-drop.
- **Joined Action Bar**: `[↶ 悔棋 │ ↷ 前進 │ ⇅ 換手]` (`zh-TW`: `前進`, `zh-CN`: `前进`, never `重做`), `[◎ 評估 │ 評估強度]`, `[↺ 新一局]` & `[☰ 模式]`.
- **Share & QR**: `#quickShareBtn` opens `#shareDialog` (Board PNG + URL, QR popup via `QrEncode(url, 'raw')`, `?moves=` link, game notation copy, Online Room / Spectate link + QR); anchored `#appToast` (`popover="manual"`).

## Mutation Testing Matrix (`tools/audit-mutation.mjs`)

| ID | Severity | Mutation | Outcome |
| --- | --- | --- | --- |
| M01 | P0 | Gravity landing row off-by-one (`ROWS - 1 - h` -> `ROWS - h`) | KILLED |
| M02 | P0 | `getLegalColumns` includes full columns (`< ROWS` -> `<= ROWS`) | KILLED |
| M03 | P0 | Allow moves after game finished | KILLED |
| M04 | P0 | Remove diagonal down-left direction `[1, -1]` | KILLED |
| M05 | P0 | Remove diagonal down-right direction `[1, 1]` | KILLED |
| M06 | P0 | Remove vertical direction `[1, 0]` | KILLED |
| M07 | P0 | Win threshold changed from 4 to 5 | KILLED |
| M08 | P0 | Draw threshold off-by-one (`ply === CELLS` -> `ply === CELLS - 1`) | KILLED |
| M09 | P0 | Turn does not switch after move | KILLED |
| M10 | P1 | Undo forgets to clear disc on board | KILLED |
| M11 | P1 | Undo forgets to decrement column height | KILLED |
| M12 | P1 | New branch fails to clear `redoStack` | KILLED |
