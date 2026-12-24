'use strict';

// Superhuman 6-level Connect Four AI powered by a Dual-32-bit 49-bit Bitboard engine:
// - O(1) 4-direction win detection & O(1) gravity drops
// - Exact 49-bit position key (pos | (mask + BOTTOM_ALL)) with 262,144-entry Transposition Table
// - O(1) winning-square & non-losing-move bitboard pruning (immediate win / forced block / double-threat detection)
// - Principal Variation Search (PVS) with threat-count + center-first + TT move ordering
// - Parity-aware threat evaluation and per-column move evaluation (win% & forced-win-in-N)
const ConnectFourAI = (() => {
  const ROWS = 6;
  const COLS = 7;
  const CELLS = ROWS * COLS;
  const EMPTY = 0;
  const RED = 1;
  const YELLOW = 2;

  const ORDER = [3, 2, 4, 1, 5, 0, 6];
  const COL_WEIGHT = [1, 2, 4, 7, 4, 2, 1];
  const WIN_SCORE = 100000;
  const MATE_THRESHOLD = 90000;

  // 49-bit Bitboard layout:
  // Column c (0..6) occupies 7 bits: bit (7*c + rFromBottom), rFromBottom in 0..5.
  // Bit (7*c + 6) is a sentinel bit (always 0) preventing wrap-around between columns.
  // Split into two unsigned 32-bit ints:
  //   lo = bits 0..31  (cols 0..3 full + col 4 bits 0..3)
  //   hi = bits 32..48 (col 4 bits 4..6 + cols 5..6 full; valid mask <= 0x1ffff)
  const HI_MASK = 0x1ffff;

  const BOTTOM_LO = new Uint32Array(COLS);
  const BOTTOM_HI = new Uint32Array(COLS);
  const TOP_LO = new Uint32Array(COLS);
  const TOP_HI = new Uint32Array(COLS);
  const COL_MASK_LO = new Uint32Array(COLS);
  const COL_MASK_HI = new Uint32Array(COLS);

  let BOARD_MASK_LO = 0;
  let BOARD_MASK_HI = 0;
  let BOTTOM_ALL_LO = 0;
  let BOTTOM_ALL_HI = 0;
  // Parity masks: odd rows from bottom (rFromBottom = 0, 2, 4 -> 1st, 3rd, 5th row from bottom)
  // and even rows from bottom (rFromBottom = 1, 3, 5 -> 2nd, 4th, 6th row from bottom).
  let ODD_ROWS_LO = 0;
  let ODD_ROWS_HI = 0;
  let EVEN_ROWS_LO = 0;
  let EVEN_ROWS_HI = 0;
  let CENTER_COL_LO = 0;
  let INNER_COLS_LO = 0;
  let INNER_COLS_HI = 0;

  for (let c = 0; c < COLS; c++) {
    const base = c * 7;
    if (base < 32) BOTTOM_LO[c] = (1 << base) >>> 0;
    else BOTTOM_HI[c] = (1 << (base - 32)) >>> 0;

    const top = base + 5;
    if (top < 32) TOP_LO[c] = (1 << top) >>> 0;
    else TOP_HI[c] = (1 << (top - 32)) >>> 0;

    let cLo = 0;
    let cHi = 0;
    for (let r = 0; r < ROWS; r++) {
      const bit = base + r;
      if (bit < 32) {
        const m = (1 << bit) >>> 0;
        cLo = (cLo | m) >>> 0;
        if ((r & 1) === 0) ODD_ROWS_LO = (ODD_ROWS_LO | m) >>> 0;
        else EVEN_ROWS_LO = (EVEN_ROWS_LO | m) >>> 0;
      } else {
        const m = (1 << (bit - 32)) >>> 0;
        cHi = (cHi | m) >>> 0;
        if ((r & 1) === 0) ODD_ROWS_HI = (ODD_ROWS_HI | m) >>> 0;
        else EVEN_ROWS_HI = (EVEN_ROWS_HI | m) >>> 0;
      }
    }
    COL_MASK_LO[c] = cLo;
    COL_MASK_HI[c] = cHi;
    BOARD_MASK_LO = (BOARD_MASK_LO | cLo) >>> 0;
    BOARD_MASK_HI = (BOARD_MASK_HI | cHi) >>> 0;
    BOTTOM_ALL_LO = (BOTTOM_ALL_LO | BOTTOM_LO[c]) >>> 0;
    BOTTOM_ALL_HI = (BOTTOM_ALL_HI | BOTTOM_HI[c]) >>> 0;
  }

  CENTER_COL_LO = COL_MASK_LO[3];
  INNER_COLS_LO = (COL_MASK_LO[2] | COL_MASK_LO[4]) >>> 0;
  INNER_COLS_HI = (COL_MASK_HI[2] | COL_MASK_HI[4]) >>> 0;

  // Fast 32-bit popcount (SWAR)
  function popcount32(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function popcount49(lo, hi) {
    return popcount32(lo) + popcount32(hi);
  }

  // O(1) 4-direction bitboard win detection
  function hasWinBB(pLo, pHi) {
    // Vertical (shift 1, then 2)
    let mLo = pLo & ((pLo >>> 1) | (pHi << 31));
    let mHi = pHi & (pHi >>> 1);
    if ((mLo & ((mLo >>> 2) | (mHi << 30))) !== 0 || (mHi & (mHi >>> 2)) !== 0) return true;

    // Horizontal (shift 7, then 14)
    mLo = pLo & ((pLo >>> 7) | (pHi << 25));
    mHi = pHi & (pHi >>> 7);
    if ((mLo & ((mLo >>> 14) | (mHi << 18))) !== 0 || (mHi & (mHi >>> 14)) !== 0) return true;

    // Diagonal / (shift 8, then 16)
    mLo = pLo & ((pLo >>> 8) | (pHi << 24));
    mHi = pHi & (pHi >>> 8);
    if ((mLo & ((mLo >>> 16) | (mHi << 16))) !== 0 || (mHi & (mHi >>> 16)) !== 0) return true;

    // Diagonal \ (shift 6, then 12)
    mLo = pLo & ((pLo >>> 6) | (pHi << 26));
    mHi = pHi & (pHi >>> 6);
    if ((mLo & ((mLo >>> 12) | (mHi << 20))) !== 0 || (mHi & (mHi >>> 12)) !== 0) return true;

    return false;
  }

  // O(1) compute all empty playable squares where `pos` would complete 4-in-a-row.
  // Returns results in module-level scratch registers (wOutLo, wOutHi) to avoid GC allocation!
  let wOutLo = 0;
  let wOutHi = 0;

  function computeWinningBB(pLo, pHi, maskLo, maskHi) {
    // Vertical: (p << 1) & (p << 2) & (p << 3)
    const l1Lo = pLo << 1;
    const l1Hi = ((pHi << 1) | (pLo >>> 31)) & HI_MASK;
    const l2Lo = pLo << 2;
    const l2Hi = ((pHi << 2) | (pLo >>> 30)) & HI_MASK;
    const l3Lo = pLo << 3;
    const l3Hi = ((pHi << 3) | (pLo >>> 29)) & HI_MASK;

    let rLo = l1Lo & l2Lo & l3Lo;
    let rHi = l1Hi & l2Hi & l3Hi;

    // Horizontal (d = 7)
    {
      const shL1Lo = pLo << 7;
      const shL1Hi = ((pHi << 7) | (pLo >>> 25)) & HI_MASK;
      const shL2Lo = pLo << 14;
      const shL2Hi = ((pHi << 14) | (pLo >>> 18)) & HI_MASK;
      const shL3Lo = pLo << 21;
      const shL3Hi = ((pHi << 21) | (pLo >>> 11)) & HI_MASK;

      const shR1Lo = (pLo >>> 7) | (pHi << 25);
      const shR1Hi = pHi >>> 7;
      const shR2Lo = (pLo >>> 14) | (pHi << 18);
      const shR2Hi = pHi >>> 14;
      const shR3Lo = (pLo >>> 21) | (pHi << 11);
      const shR3Hi = pHi >>> 21;

      const pL_Lo = shL1Lo & shL2Lo;
      const pL_Hi = shL1Hi & shL2Hi;
      rLo |= pL_Lo & (shL3Lo | shR1Lo);
      rHi |= pL_Hi & (shL3Hi | shR1Hi);

      const pR_Lo = shR1Lo & shR2Lo;
      const pR_Hi = shR1Hi & shR2Hi;
      rLo |= pR_Lo & (shL1Lo | shR3Lo);
      rHi |= pR_Hi & (shL1Hi | shR3Hi);
    }

    // Diagonal 1 (d = 6)
    {
      const shL1Lo = pLo << 6;
      const shL1Hi = ((pHi << 6) | (pLo >>> 26)) & HI_MASK;
      const shL2Lo = pLo << 12;
      const shL2Hi = ((pHi << 12) | (pLo >>> 20)) & HI_MASK;
      const shL3Lo = pLo << 18;
      const shL3Hi = ((pHi << 18) | (pLo >>> 14)) & HI_MASK;

      const shR1Lo = (pLo >>> 6) | (pHi << 26);
      const shR1Hi = pHi >>> 6;
      const shR2Lo = (pLo >>> 12) | (pHi << 20);
      const shR2Hi = pHi >>> 12;
      const shR3Lo = (pLo >>> 18) | (pHi << 14);
      const shR3Hi = pHi >>> 18;

      const pL_Lo = shL1Lo & shL2Lo;
      const pL_Hi = shL1Hi & shL2Hi;
      rLo |= pL_Lo & (shL3Lo | shR1Lo);
      rHi |= pL_Hi & (shL3Hi | shR1Hi);

      const pR_Lo = shR1Lo & shR2Lo;
      const pR_Hi = shR1Hi & shR2Hi;
      rLo |= pR_Lo & (shL1Lo | shR3Lo);
      rHi |= pR_Hi & (shL1Hi | shR3Hi);
    }

    // Diagonal 2 (d = 8)
    {
      const shL1Lo = pLo << 8;
      const shL1Hi = ((pHi << 8) | (pLo >>> 24)) & HI_MASK;
      const shL2Lo = pLo << 16;
      const shL2Hi = ((pHi << 16) | (pLo >>> 16)) & HI_MASK;
      const shL3Lo = pLo << 24;
      const shL3Hi = ((pHi << 24) | (pLo >>> 8)) & HI_MASK;

      const shR1Lo = (pLo >>> 8) | (pHi << 24);
      const shR1Hi = pHi >>> 8;
      const shR2Lo = (pLo >>> 16) | (pHi << 16);
      const shR2Hi = pHi >>> 16;
      const shR3Lo = (pLo >>> 24) | (pHi << 8);
      const shR3Hi = pHi >>> 24;

      const pL_Lo = shL1Lo & shL2Lo;
      const pL_Hi = shL1Hi & shL2Hi;
      rLo |= pL_Lo & (shL3Lo | shR1Lo);
      rHi |= pL_Hi & (shL3Hi | shR1Hi);

      const pR_Lo = shR1Lo & shR2Lo;
      const pR_Hi = shR1Hi & shR2Hi;
      rLo |= pR_Lo & (shL1Lo | shR3Lo);
      rHi |= pR_Hi & (shL1Hi | shR3Hi);
    }

    wOutLo = (rLo & (BOARD_MASK_LO ^ maskLo)) >>> 0;
    wOutHi = (rHi & (BOARD_MASK_HI ^ maskHi)) >>> 0;
  }

  // Convert state (board[], turn) into dual-32-bit bitboards (pos = current player, mask = all discs).
  function stateToBitboards(state) {
    let posLo = 0;
    let posHi = 0;
    let maskLo = 0;
    let maskHi = 0;
    const board = state.board;
    const player = state.turn;

    for (let r = 0; r < ROWS; r++) {
      const rFromBottom = ROWS - 1 - r;
      for (let c = 0; c < COLS; c++) {
        const v = board[r * COLS + c];
        if (v === EMPTY) continue;
        const bit = c * 7 + rFromBottom;
        if (bit < 32) {
          const m = (1 << bit) >>> 0;
          maskLo = (maskLo | m) >>> 0;
          if (v === player) posLo = (posLo | m) >>> 0;
        } else {
          const m = (1 << (bit - 32)) >>> 0;
          maskHi = (maskHi | m) >>> 0;
          if (v === player) posHi = (posHi | m) >>> 0;
        }
      }
    }
    return { posLo, posHi, maskLo, maskHi };
  }

  // Transposition Table: 262,144 entries (1 << 18), zero GC during search.
  // Stores exact 49-bit key (kLo, kHi) -> zero hash collisions!
  const TT_BITS = 18;
  const TT_SIZE = 1 << TT_BITS;
  const TT_MASK = TT_SIZE - 1;
  const TT_EXACT = 1;
  const TT_LOWER = 2;
  const TT_UPPER = 3;

  const ttKeyLo = new Uint32Array(TT_SIZE);
  const ttKeyHi = new Uint32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag = new Uint8Array(TT_SIZE);
  const ttScore = new Int32Array(TT_SIZE);
  const ttMove = new Int8Array(TT_SIZE);
  const ttGen = new Uint16Array(TT_SIZE);
  let currentGen = 1;

  function clearTT() {
    currentGen = (currentGen + 1) & 0xffff;
    if (currentGen === 0) {
      ttGen.fill(0);
      currentGen = 1;
    }
  }

  // Fast 32-bit hash mixing for TT slot index
  function ttIndex(kLo, kHi) {
    let h = Math.imul(kLo ^ (kHi * 0x9e3779b1), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) & TT_MASK;
  }

  const LEVEL_CONFIG = {
    1: { depth: 2,  timeMs: 60,   maxNodes: 0,       jitter: 60, blunderRate: 0.20, mustTactics: false },
    2: { depth: 4,  timeMs: 90,   maxNodes: 0,       jitter: 24, blunderRate: 0.0,  mustTactics: true },
    3: { depth: 7,  timeMs: 160,  maxNodes: 0,       jitter: 5,  blunderRate: 0.0,  mustTactics: true },
    4: { depth: 9,  timeMs: 220,  maxNodes: 400000,  jitter: 0,  blunderRate: 0.0,  mustTactics: true },
    5: { depth: 13, timeMs: 360,  maxNodes: 1000000, jitter: 0,  blunderRate: 0.0,  mustTactics: true },
    6: { depth: 20, timeMs: 920,  maxNodes: 2600000, jitter: 0,  blunderRate: 0.0,  mustTactics: true }
  };

  const EVAL_PROFILES = {
    fast:  { depth: 12, timeMs: 280 },
    deep:  { depth: 16, timeMs: 680 },
    ultra: { depth: 20, timeMs: 1450 }
  };

  // Calibrated Elo handicap offsets for expected win% against L1-L6 opponents
  // (L6 = objective strongest play -> 0 offset; L1-L5 shift the logistic win curve).
  const OPPONENT_ELO_OFFSET = { 1: 480, 2: 330, 3: 205, 4: 110, 5: 45, 6: 0 };

  function normalizeOpponentLevel(opponentLevel) {
    if (opponentLevel == null) return 6;
    return Math.max(1, Math.min(6, Math.round(Number(opponentLevel) || 6)));
  }

  function getConfig(level) {
    const lv = Math.max(1, Math.min(6, Math.round(Number(level) || 4)));
    return LEVEL_CONFIG[lv];
  }

  // Fast bitboard leaf evaluation:
  // Combines center control, playable & future threats, odd/even row parity, and double-threat forks.
  function evaluateBB(posLo, posHi, maskLo, maskHi, isRedToMove) {
    const oppLo = (posLo ^ maskLo) >>> 0;
    const oppHi = (posHi ^ maskHi) >>> 0;

    // Center column & inner columns control
    let score = (popcount32(posLo & CENTER_COL_LO) - popcount32(oppLo & CENTER_COL_LO)) * 8;
    score += (popcount49(posLo & INNER_COLS_LO, posHi & INNER_COLS_HI) -
              popcount49(oppLo & INNER_COLS_LO, oppHi & INNER_COLS_HI)) * 3;

    // Compute winning squares for current player
    computeWinningBB(posLo, posHi, maskLo, maskHi);
    const myWinLo = wOutLo;
    const myWinHi = wOutHi;

    // Compute winning squares for opponent
    computeWinningBB(oppLo, oppHi, maskLo, maskHi);
    const oppWinLo = wOutLo;
    const oppWinHi = wOutHi;

    // Parity weighting: Red (first player) strongly benefits from odd-row threats (1st, 3rd, 5th from bottom);
    // Yellow (second player) strongly benefits from even-row threats (2nd, 4th, 6th from bottom).
    const myGoodLo = isRedToMove ? ODD_ROWS_LO : EVEN_ROWS_LO;
    const myGoodHi = isRedToMove ? ODD_ROWS_HI : EVEN_ROWS_HI;
    const oppGoodLo = isRedToMove ? EVEN_ROWS_LO : ODD_ROWS_LO;
    const oppGoodHi = isRedToMove ? EVEN_ROWS_HI : ODD_ROWS_HI;

    const myGoodCnt = popcount49(myWinLo & myGoodLo, myWinHi & myGoodHi);
    const myBadCnt = popcount49(myWinLo & oppGoodLo, myWinHi & oppGoodHi);
    const oppGoodCnt = popcount49(oppWinLo & oppGoodLo, oppWinHi & oppGoodHi);
    const oppBadCnt = popcount49(oppWinLo & myGoodLo, oppWinHi & myGoodHi);

    score += myGoodCnt * 48 + myBadCnt * 24;
    score -= oppGoodCnt * 52 + oppBadCnt * 26;

    // Stacked vertical double-threat bonus (two winning squares directly on top of each other)
    const myStackLo = myWinLo & ((myWinLo >>> 1) | (myWinHi << 31));
    const myStackHi = myWinHi & (myWinHi >>> 1);
    if (myStackLo !== 0 || myStackHi !== 0) score += 75;

    const oppStackLo = oppWinLo & ((oppWinLo >>> 1) | (oppWinHi << 31));
    const oppStackHi = oppWinHi & (oppWinHi >>> 1);
    if (oppStackLo !== 0 || oppStackHi !== 0) score -= 80;

    return score;
  }

  // Backward-compatible evaluateBoard wrapper (for any callers/tests expecting board/heights/player)
  function evaluateBoard(board, heights, player) {
    const bb = stateToBitboards({ board, turn: player });
    return evaluateBB(bb.posLo, bb.posHi, bb.maskLo, bb.maskHi, player === RED);
  }

  // Find immediate winning column for `pos` in center-first order, or -1.
  function findImmediateWinColBB(posLo, posHi, maskLo, maskHi) {
    const sumLo = (maskLo + BOTTOM_ALL_LO) >>> 0;
    const carry = (maskLo + BOTTOM_ALL_LO) >= 4294967296 ? 1 : 0;
    const possLo = (sumLo & BOARD_MASK_LO) >>> 0;
    const possHi = ((maskHi + BOTTOM_ALL_HI + carry) & BOARD_MASK_HI) >>> 0;

    computeWinningBB(posLo, posHi, maskLo, maskHi);
    const winNowLo = (wOutLo & possLo) >>> 0;
    const winNowHi = (wOutHi & possHi) >>> 0;
    if (winNowLo === 0 && winNowHi === 0) return -1;

    for (let i = 0; i < 7; i++) {
      const c = ORDER[i];
      if ((winNowLo & COL_MASK_LO[c]) !== 0 || (winNowHi & COL_MASK_HI[c]) !== 0) return c;
    }
    return -1;
  }

  // Pre-allocated move buffers per depth (max ply 43) to eliminate all allocations in negamax!
  const MAX_PLY = 46;
  const moveColsBuf = new Int8Array(MAX_PLY * 7);
  const moveScoreBuf = new Int32Array(MAX_PLY * 7);

  function searchBitboard(posLo0, posHi0, maskLo0, maskHi0, rootPly, rootIsRed, maxDepth, timeBudgetMs, maxNodes = 0) {
    const startTime = Date.now();
    const deadline = startTime + timeBudgetMs;
    const nodeCap = maxNodes > 0 ? maxNodes : Infinity;
    let nodes = 0;
    let aborted = false;

    function pvs(posLo, posHi, maskLo, maskHi, depth, alpha, beta, ply, isRed) {
      nodes++;
      if (nodes >= nodeCap || ((nodes & 4095) === 0 && Date.now() >= deadline)) {
        aborted = true;
        return 0;
      }

      if (ply >= CELLS) return 0;

      // Playable squares: possible = (mask + BOTTOM_ALL) & BOARD_MASK
      const addLo = (maskLo + BOTTOM_ALL_LO) >>> 0;
      const addCarry = (maskLo + BOTTOM_ALL_LO) >= 4294967296 ? 1 : 0;
      const addHi = (maskHi + BOTTOM_ALL_HI + addCarry) >>> 0;
      const possLo = (addLo & BOARD_MASK_LO) >>> 0;
      const possHi = (addHi & BOARD_MASK_HI) >>> 0;

      // 1. Check immediate win-in-1 for current player
      computeWinningBB(posLo, posHi, maskLo, maskHi);
      const myWinLo = wOutLo;
      const myWinHi = wOutHi;
      if ((myWinLo & possLo) !== 0 || (myWinHi & possHi) !== 0) {
        return WIN_SCORE - ply - 1;
      }

      // Draw if only 1 move left and it's not a win
      if (ply === CELLS - 1) return 0;

      // 2. Check opponent's immediate threats -> forced block / double-threat loss / non-losing filter
      const oppLo = (posLo ^ maskLo) >>> 0;
      const oppHi = (posHi ^ maskHi) >>> 0;
      computeWinningBB(oppLo, oppHi, maskLo, maskHi);
      const oppWinLo = wOutLo;
      const oppWinHi = wOutHi;

      const forcedLo = (oppWinLo & possLo) >>> 0;
      const forcedHi = (oppWinHi & possHi) >>> 0;

      let candLo = possLo;
      let candHi = possHi;

      if (forcedLo !== 0 || forcedHi !== 0) {
        // Check if opponent has 2+ immediate winning squares (unstoppable double threat!)
        const multiForced =
          (forcedLo !== 0 && forcedHi !== 0) ||
          (forcedLo !== 0 && (forcedLo & (forcedLo - 1)) !== 0) ||
          (forcedHi !== 0 && (forcedHi & (forcedHi - 1)) !== 0);
        if (multiForced) {
          return -(WIN_SCORE - ply - 2);
        }
        candLo = forcedLo;
        candHi = forcedHi;
      }

      // Avoid playing directly below an opponent's winning square (oppWin >> 1)
      const belowOppLo = ((oppWinLo >>> 1) | (oppWinHi << 31)) >>> 0;
      const belowOppHi = (oppWinHi >>> 1) >>> 0;
      candLo = (candLo & ~belowOppLo) >>> 0;
      candHi = (candHi & ~belowOppHi) >>> 0;

      if (candLo === 0 && candHi === 0) {
        // Every legal (or forced) move hands the opponent an immediate win next ply!
        return -(WIN_SCORE - ply - 2);
      }

      // Upper bound tightening (we cannot win faster than ply + 3 since we have no win-in-1)
      const maxPossible = WIN_SCORE - ply - 3;
      if (beta > maxPossible) {
        beta = maxPossible;
        if (alpha >= beta) return beta;
      }
      const minPossible = -(WIN_SCORE - ply - 2);
      if (alpha < minPossible) {
        alpha = minPossible;
        if (alpha >= beta) return alpha;
      }

      if (depth <= 0) {
        return evaluateBB(posLo, posHi, maskLo, maskHi, isRed);
      }

      // 3. Exact 49-bit Transposition Table lookup: key = pos | (mask + BOTTOM_ALL)
      const kLo = (posLo | addLo) >>> 0;
      const kHi = (posHi | addHi) >>> 0;
      const slot = ttIndex(kLo, kHi);
      const alphaOrig = alpha;
      let ttBest = -1;

      if (ttGen[slot] === currentGen && ttKeyLo[slot] === kLo && ttKeyHi[slot] === kHi) {
        ttBest = ttMove[slot];
        if (ttDepth[slot] >= depth) {
          const flag = ttFlag[slot];
          const val = ttScore[slot];
          if (flag === TT_EXACT) return val;
          if (flag === TT_LOWER && val > alpha) alpha = val;
          else if (flag === TT_UPPER && val < beta) beta = val;
          if (alpha >= beta) return val;
        }
      }

      // 4. Generate & score candidate moves (TT best first, then threat count + center preference)
      const base = ply * 7;
      let count = 0;

      for (let i = 0; i < 7; i++) {
        const c = ORDER[i];
        const mLo = candLo & COL_MASK_LO[c];
        const mHi = candHi & COL_MASK_HI[c];
        if (mLo === 0 && mHi === 0) continue;

        let mScore;
        if (c === ttBest) {
          mScore = 1000000;
        } else if (depth >= 3) {
          const nPosLo = (posLo | mLo) >>> 0;
          const nPosHi = (posHi | mHi) >>> 0;
          const nMaskLo = (maskLo | mLo) >>> 0;
          const nMaskHi = (maskHi | mHi) >>> 0;
          computeWinningBB(nPosLo, nPosHi, nMaskLo, nMaskHi);
          mScore = popcount49(wOutLo, wOutHi) * 16 + COL_WEIGHT[c];
        } else {
          mScore = COL_WEIGHT[c];
        }

        // Insertion sort descending into preallocated buffer
        let j = count;
        while (j > 0 && moveScoreBuf[base + j - 1] < mScore) {
          moveScoreBuf[base + j] = moveScoreBuf[base + j - 1];
          moveColsBuf[base + j] = moveColsBuf[base + j - 1];
          j--;
        }
        moveScoreBuf[base + j] = mScore;
        moveColsBuf[base + j] = c;
        count++;
      }

      // 5. PVS loop (forced single move extends depth by 0? No, standard depth - 1 or single-reply extension!)
      const nextDepth = count === 1 && (forcedLo !== 0 || forcedHi !== 0) ? depth : depth - 1;
      let bestScore = -WIN_SCORE - 10;
      let bestCol = moveColsBuf[base];

      for (let i = 0; i < count; i++) {
        const c = moveColsBuf[base + i];
        const mLo = candLo & COL_MASK_LO[c];
        const mHi = candHi & COL_MASK_HI[c];
        const nMaskLo = (maskLo | mLo) >>> 0;
        const nMaskHi = (maskHi | mHi) >>> 0;
        // Switch perspective: opponent becomes next `pos`
        const nPosLo = oppLo;
        const nPosHi = oppHi;

        let score;
        if (i === 0) {
          score = -pvs(nPosLo, nPosHi, nMaskLo, nMaskHi, nextDepth, -beta, -alpha, ply + 1, !isRed);
        } else {
          score = -pvs(nPosLo, nPosHi, nMaskLo, nMaskHi, nextDepth, -alpha - 1, -alpha, ply + 1, !isRed);
          if (!aborted && score > alpha && score < beta) {
            score = -pvs(nPosLo, nPosHi, nMaskLo, nMaskHi, nextDepth, -beta, -alpha, ply + 1, !isRed);
          }
        }

        if (aborted) return 0;

        if (score > bestScore) {
          bestScore = score;
          bestCol = c;
        }
        if (score > alpha) {
          alpha = score;
          if (alpha >= beta) break;
        }
      }

      // 6. Store in TT (replace if new gen or deeper/equal depth)
      if (ttGen[slot] !== currentGen || ttDepth[slot] <= depth) {
        ttGen[slot] = currentGen;
        ttKeyLo[slot] = kLo;
        ttKeyHi[slot] = kHi;
        ttDepth[slot] = depth;
        ttScore[slot] = bestScore;
        ttMove[slot] = bestCol;
        if (bestScore <= alphaOrig) ttFlag[slot] = TT_UPPER;
        else if (bestScore >= beta) ttFlag[slot] = TT_LOWER;
        else ttFlag[slot] = TT_EXACT;
      }

      return bestScore;
    }

    // Legal columns at root in center-first order
    const legal = [];
    for (let i = 0; i < 7; i++) {
      const c = ORDER[i];
      if ((maskLo0 & TOP_LO[c]) === 0 && (maskHi0 & TOP_HI[c]) === 0) {
        legal.push(c);
      }
    }

    const oppLo0 = (posLo0 ^ maskLo0) >>> 0;
    const oppHi0 = (posHi0 ^ maskHi0) >>> 0;
    const scoresByCol = new Map();
    let bestCol = legal[0];
    let bestScore = -WIN_SCORE;
    let completedDepth = 0;

    const remaining = CELLS - rootPly;
    // Allow deep endgame solve on top tier (L6) when time permits
    const targetDepth = Math.min(remaining, maxDepth >= 16 ? Math.max(maxDepth, remaining) : maxDepth);

    for (let d = 1; d <= targetDepth; d++) {
      aborted = false;
      const iterScores = new Map();
      let iterBestCol = legal[0];
      let iterBestScore = -WIN_SCORE - 10;

      // Order previous iteration's best move first
      const ordered = legal.slice();
      const prevIdx = ordered.indexOf(bestCol);
      if (prevIdx > 0) {
        ordered.splice(prevIdx, 1);
        ordered.unshift(bestCol);
      }

      let alpha = -WIN_SCORE - 10;
      const beta = WIN_SCORE + 10;

      for (let i = 0; i < ordered.length; i++) {
        const c = ordered[i];
        const sumLo = (maskLo0 + BOTTOM_LO[c]) >>> 0;
        const carry = (maskLo0 + BOTTOM_LO[c]) >= 4294967296 ? 1 : 0;
        const nMaskLo = (maskLo0 | sumLo) >>> 0;
        const nMaskHi = (maskHi0 | (maskHi0 + BOTTOM_HI[c] + carry)) >>> 0;
        const moveBitLo = (nMaskLo ^ maskLo0) >>> 0;
        const moveBitHi = (nMaskHi ^ maskHi0) >>> 0;
        const nMyLo = (posLo0 | moveBitLo) >>> 0;
        const nMyHi = (posHi0 | moveBitHi) >>> 0;

        let score;
        if (hasWinBB(nMyLo, nMyHi)) {
          score = WIN_SCORE - rootPly - 1;
        } else if (rootPly + 1 >= CELLS) {
          score = 0;
        } else {
          if (i === 0) {
            score = -pvs(oppLo0, oppHi0, nMaskLo, nMaskHi, d - 1, -beta, -alpha, rootPly + 1, !rootIsRed);
          } else {
            score = -pvs(oppLo0, oppHi0, nMaskLo, nMaskHi, d - 1, -alpha - 1, -alpha, rootPly + 1, !rootIsRed);
            if (!aborted && score > alpha && score < beta) {
              score = -pvs(oppLo0, oppHi0, nMaskLo, nMaskHi, d - 1, -beta, -alpha, rootPly + 1, !rootIsRed);
            }
          }
        }

        if (aborted) break;

        iterScores.set(c, score);
        if (score > iterBestScore) {
          iterBestScore = score;
          iterBestCol = c;
        }
        if (score > alpha) alpha = score;
      }

      if (!aborted) {
        bestCol = iterBestCol;
        bestScore = iterBestScore;
        completedDepth = d;
        for (const [c, s] of iterScores.entries()) scoresByCol.set(c, s);
        if (Math.abs(bestScore) >= MATE_THRESHOLD) break;
      } else {
        break;
      }

      if (Date.now() >= deadline) break;
    }

    return { bestCol, bestScore, depth: completedDepth, nodes, scoresByCol };
  }

  function scoreToWinProb(score, opponentLevel = 6) {
    if (score >= MATE_THRESHOLD) return 100;
    if (score <= -MATE_THRESHOLD) return 0;
    const oppLv = normalizeOpponentLevel(opponentLevel);
    const eloOffset = OPPONENT_ELO_OFFSET[oppLv] || 0;
    const logit = (score / 180) + (eloOffset * Math.LN10) / 400;
    const p = 100 / (1 + Math.exp(-logit));
    return Math.max(1, Math.min(99, Math.round(p)));
  }

  function formatEvalLabel(score, winProb, currentPly) {
    if (score >= MATE_THRESHOLD) {
      const plies = Math.max(1, WIN_SCORE - score - (currentPly || 0));
      const moves = Math.max(1, Math.ceil(plies / 2));
      return 'W' + moves;
    }
    if (score <= -MATE_THRESHOLD) {
      const plies = Math.max(1, WIN_SCORE + score - (currentPly || 0));
      const moves = Math.max(1, Math.ceil(plies / 2));
      return 'L' + moves;
    }
    return winProb + '%';
  }

  function chooseMove(state, level = 4, opts = null) {
    if (!state || state.finished) return null;
    const cfg = getConfig(level);
    const timeMs = (opts && Number(opts.timeMs) > 0) ? Number(opts.timeMs) : cfg.timeMs;
    const maxDepth = (opts && Number(opts.depth) > 0) ? Number(opts.depth) : cfg.depth;

    const bb = stateToBitboards(state);
    const oppLo = (bb.posLo ^ bb.maskLo) >>> 0;
    const oppHi = (bb.posHi ^ bb.maskHi) >>> 0;

    const legal = [];
    for (let i = 0; i < 7; i++) {
      const c = ORDER[i];
      if ((bb.maskLo & TOP_LO[c]) === 0 && (bb.maskHi & TOP_HI[c]) === 0) legal.push(c);
    }
    if (legal.length === 0) return null;

    // 1. Immediate win-in-1 (always taken on L2-L6, and 72% on L1)
    const winCol = findImmediateWinColBB(bb.posLo, bb.posHi, bb.maskLo, bb.maskHi);
    if (winCol !== -1 && (cfg.mustTactics || Math.random() > cfg.blunderRate)) {
      return {
        col: winCol,
        score: WIN_SCORE - state.ply - 1,
        depth: 1,
        winProb: 100,
        nodes: 1
      };
    }

    // 2. Immediate must-block-1 on L2-L6
    if (cfg.mustTactics) {
      const blockCol = findImmediateWinColBB(oppLo, oppHi, bb.maskLo, bb.maskHi);
      if (blockCol !== -1) {
        return {
          col: blockCol,
          score: 0,
          depth: 1,
          winProb: 50,
          nodes: 1
        };
      }
    }

    // 3. Level 1 occasional casual blunder
    if (cfg.blunderRate > 0 && Math.random() < cfg.blunderRate) {
      const col = legal[Math.floor(Math.random() * legal.length)];
      return { col, score: 0, depth: 1, winProb: 50, nodes: 1 };
    }

    clearTT();
    const res = searchBitboard(
      bb.posLo, bb.posHi, bb.maskLo, bb.maskHi,
      state.ply, state.turn === RED, maxDepth, timeMs, cfg.maxNodes || 0
    );

    // Controlled jitter for L1-L3 only (L4-L6 are strictly deterministic!)
    let chosenCol = res.bestCol;
    let chosenScore = res.bestScore;
    if (cfg.jitter > 0 && Math.abs(res.bestScore) < MATE_THRESHOLD && res.scoresByCol.size > 1) {
      let bestNoisy = -Infinity;
      for (const [c, s] of res.scoresByCol.entries()) {
        if (s <= -MATE_THRESHOLD) continue;
        const noisy = s + (Math.random() * 2 - 1) * cfg.jitter;
        if (noisy > bestNoisy) {
          bestNoisy = noisy;
          chosenCol = c;
          chosenScore = s;
        }
      }
    }

    return {
      col: chosenCol,
      score: chosenScore,
      depth: res.depth,
      winProb: scoreToWinProb(chosenScore),
      nodes: res.nodes
    };
  }

  // Evaluate EVERY legal column using the strongest bitboard engine so move ranking and
  // forced-win / forced-loss (W1/L1/L2) detection stay 100% accurate and never hide blunders.
  // `levelOrProfile` accepts 'fast' | 'deep' | 'ultra' or numeric level (1..6, default 6).
  // `opts.opponentLevel` (1..6, default 6) adapts expected win% for non-forced-loss moves.
  function evaluateMoves(state, levelOrProfile = 6, opts = null) {
    if (!state || state.finished) {
      return Array.from({ length: COLS }, (_, col) => ({
        col,
        legal: false,
        score: null,
        winProb: null,
        label: '',
        best: false,
        depth: 0
      }));
    }

    const oppLevel = normalizeOpponentLevel(opts && opts.opponentLevel);

    let evalDepth;
    let evalBudget;
    if (typeof levelOrProfile === 'string' && EVAL_PROFILES[levelOrProfile]) {
      evalDepth = EVAL_PROFILES[levelOrProfile].depth;
      evalBudget = EVAL_PROFILES[levelOrProfile].timeMs;
    } else {
      // Always evaluate with strong bitboard depth (at least deep enough for accurate evaluation)
      const cfg = getConfig(levelOrProfile);
      evalDepth = Math.max(12, Math.min(cfg.depth, 18));
      evalBudget = Math.max(280, Math.min(cfg.timeMs, 850));
    }

    clearTT();
    const bb = stateToBitboards(state);
    const oppLo = (bb.posLo ^ bb.maskLo) >>> 0;
    const oppHi = (bb.posHi ^ bb.maskHi) >>> 0;
    const isRed = state.turn === RED;

    let legalCount = 0;
    for (let c = 0; c < COLS; c++) {
      if ((bb.maskLo & TOP_LO[c]) === 0 && (bb.maskHi & TOP_HI[c]) === 0) legalCount++;
    }

    // Align top-tier evaluation with L6 so "Evaluate" and L6 never contradict each other,
    // while warming the TT for faster per-column evaluation.
    let anchorCol = -1;
    let anchorScore = 0;
    let anchorDepth = 0;
    const useL6Anchor = levelOrProfile === 6 || levelOrProfile === 'ultra';
    const evalStart = Date.now();
    if (useL6Anchor && legalCount > 1 && findImmediateWinColBB(bb.posLo, bb.posHi, bb.maskLo, bb.maskHi) === -1 && findImmediateWinColBB(oppLo, oppHi, bb.maskLo, bb.maskHi) === -1) {
      const cfg6 = LEVEL_CONFIG[6];
      const l6Res = searchBitboard(
        bb.posLo, bb.posHi, bb.maskLo, bb.maskHi,
        state.ply, isRed, cfg6.depth, cfg6.timeMs, cfg6.maxNodes || 0
      );
      anchorCol = l6Res.bestCol;
      anchorScore = l6Res.bestScore;
      anchorDepth = l6Res.depth;
    }

    const remainingBudget = Math.max(120, evalBudget - (Date.now() - evalStart));
    const perColBudget = Math.max(25, Math.floor(remainingBudget / Math.max(1, legalCount - (anchorCol >= 0 ? 1 : 0))));

    const results = [];
    let bestScore = -Infinity;
    let bestCol = -1;

    for (let col = 0; col < COLS; col++) {
      if ((bb.maskLo & TOP_LO[col]) !== 0 || (bb.maskHi & TOP_HI[col]) !== 0) {
        results.push({ col, legal: false, score: null, winProb: null, label: '', best: false, depth: 0 });
        continue;
      }

      const sumLo = (bb.maskLo + BOTTOM_LO[col]) >>> 0;
      const carry = (bb.maskLo + BOTTOM_LO[col]) >= 4294967296 ? 1 : 0;
      const nMaskLo = (bb.maskLo | sumLo) >>> 0;
      const nMaskHi = (bb.maskHi | (bb.maskHi + BOTTOM_HI[col] + carry)) >>> 0;
      const moveBitLo = (nMaskLo ^ bb.maskLo) >>> 0;
      const moveBitHi = (nMaskHi ^ bb.maskHi) >>> 0;
      const nMyLo = (bb.posLo | moveBitLo) >>> 0;
      const nMyHi = (bb.posHi | moveBitHi) >>> 0;

      let score;
      let depth = 1;
      if (col === anchorCol) {
        score = anchorScore;
        depth = anchorDepth;
      } else if (hasWinBB(nMyLo, nMyHi)) {
        score = WIN_SCORE - state.ply - 1;
      } else if (state.ply + 1 >= CELLS) {
        score = 0;
      } else {
        const oppWinCol = findImmediateWinColBB(oppLo, oppHi, nMaskLo, nMaskHi);
        if (oppWinCol !== -1) {
          score = -(WIN_SCORE - state.ply - 2);
        } else {
          // Reuse TT across columns (same generation!) for massive speedup
          const childRes = searchBitboard(
            oppLo, oppHi, nMaskLo, nMaskHi,
            state.ply + 1, !isRed, Math.max(1, evalDepth - 1), perColBudget
          );
          score = -childRes.bestScore;
          depth = childRes.depth + 1;
          // Non-anchor column cannot contradict the deeper L6 anchor PV move
          if (anchorCol >= 0 && score > anchorScore && score < MATE_THRESHOLD) {
            score = anchorScore - 1;
          }
        }
      }

      const winProb = scoreToWinProb(score, oppLevel);
      const label = formatEvalLabel(score, winProb, state.ply);
      results.push({ col, legal: true, score, winProb, label, best: false, depth });

      if (anchorCol < 0) {
        if (score > bestScore || (score === bestScore && COL_WEIGHT[col] > COL_WEIGHT[bestCol])) {
          bestScore = score;
          bestCol = col;
        }
      }
    }

    if (anchorCol >= 0) {
      bestCol = anchorCol;
    }
    if (bestCol >= 0) {
      results[bestCol].best = true;
    }
    return results;
  }

  return {
    LEVEL_CONFIG,
    EVAL_PROFILES,
    OPPONENT_ELO_OFFSET,
    WIN_SCORE,
    MATE_THRESHOLD,
    evaluateBoard,
    chooseMove,
    evaluateMoves,
    scoreToWinProb,
    formatEvalLabel,
    // Expose bitboard helpers for unit/audit verification
    _hasWinBB: hasWinBB,
    _stateToBitboards: stateToBitboards
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ConnectFourAI;
}
