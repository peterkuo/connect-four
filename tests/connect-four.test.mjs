import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const Classics = require('../classics.js');
const P2P = require('../pvp.js');

test('initial state and gravity drops', () => {
  let s = E.createInitialState();
  assert.equal(s.ply, 0);
  assert.equal(s.turn, E.RED);
  assert.equal(s.finished, false);
  assert.deepEqual(E.getLegalColumns(s), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(E.getLandingRow(s, 3), 5);

  s = E.applyMove(s, 3);
  assert.equal(s.board[5 * 7 + 3], E.RED);
  assert.equal(s.heights[3], 1);
  assert.equal(s.turn, E.YELLOW);
  assert.equal(E.getLandingRow(s, 3), 4);

  s = E.applyMove(s, 3);
  assert.equal(s.board[4 * 7 + 3], E.YELLOW);
  assert.equal(s.heights[3], 2);
  assert.equal(s.ply, 2);
});

test('full column and invalid column rejection', () => {
  let s = E.createInitialState();
  for (let i = 0; i < 6; i++) {
    s = E.applyMove(s, 0);
    assert.ok(s);
  }
  assert.equal(s.heights[0], 6);
  assert.equal(E.getLandingRow(s, 0), -1);
  assert.equal(E.isLegalColumn(s, 0), false);
  assert.equal(E.applyMove(s, 0), null);
  assert.equal(E.applyMove(s, -1), null);
  assert.equal(E.applyMove(s, 7), null);
  assert.equal(E.applyMove(s, 2.5), null);
  assert.deepEqual(E.getLegalColumns(s), [1, 2, 3, 4, 5, 6]);
});

test('4-in-a-row detection: horizontal, vertical, diagonal down-right, diagonal down-left', () => {
  // Horizontal (Red wins on bottom row cols 0..3)
  let h = E.replayMoves([0, 0, 1, 1, 2, 2, 3]);
  assert.equal(h.winner, E.RED);
  assert.equal(h.finished, true);
  assert.equal(h.winCells.length, 4);
  assert.deepEqual(h.winCells, [[5, 0], [5, 1], [5, 2], [5, 3]]);
  assert.equal(E.applyMove(h, 4), null);

  // Vertical (Yellow wins in col 1 rows 5..2)
  let v = E.replayMoves([0, 1, 2, 1, 0, 1, 2, 1]);
  assert.equal(v.winner, E.YELLOW);
  assert.equal(v.finished, true);
  assert.deepEqual(v.winCells, [[2, 1], [3, 1], [4, 1], [5, 1]]);

  // Diagonal up-right / down-left: (5,0)-(4,1)-(3,2)-(2,3)
  let d1 = E.replayMoves([0, 1, 1, 2, 2, 3, 2, 3, 3, 5, 3]);
  assert.equal(d1.winner, E.RED);
  assert.equal(d1.finished, true);
  assert.equal(d1.winCells.length, 4);
  for (const [r, c] of d1.winCells) assert.equal(d1.board[r * 7 + c], E.RED);

  // Diagonal down-right: (2,0)-(3,1)-(4,2)-(5,3)
  let d2 = E.replayMoves([3, 2, 2, 1, 1, 0, 1, 0, 0, 6, 0]);
  assert.equal(d2.winner, E.RED);
  assert.equal(d2.finished, true);
  assert.equal(d2.winCells.length, 4);
  for (const [r, c] of d2.winCells) assert.equal(d2.board[r * 7 + c], E.RED);
});

test('42-move full-board draw', () => {
  // Alternating 2-column blocks (A, A, B, B, A, A, B): max 2 in any row, col, or diagonal; 21 Red, 21 Yellow.
  const target = [
    [2, 2, 1, 1, 2, 2, 1],
    [1, 1, 2, 2, 1, 1, 2],
    [2, 2, 1, 1, 2, 2, 1],
    [1, 1, 2, 2, 1, 1, 2],
    [2, 2, 1, 1, 2, 2, 1],
    [1, 1, 2, 2, 1, 1, 2]
  ];
  const heights = [0, 0, 0, 0, 0, 0, 0];
  let s = E.createInitialState();
  for (let ply = 0; ply < 42; ply++) {
    const need = s.turn;
    let col = -1;
    let minH = 99;
    for (let c = 0; c < 7; c++) {
      if (heights[c] < 6 && target[5 - heights[c]][c] === need && heights[c] < minH) {
        minH = heights[c];
        col = c;
      }
    }
    assert.ok(col >= 0, `Could not find col at ply ${ply}`);
    heights[col]++;
    s = E.applyMove(s, col);
    assert.ok(s, `Game ended early at ply ${ply}`);
  }
  assert.equal(s.ply, 42);
  assert.equal(s.winner, E.EMPTY);
  assert.equal(s.draw, true);
  assert.equal(s.finished, true);
  assert.deepEqual(E.getLegalColumns(s), []);
  assert.equal(E.applyMove(s, 0), null);
});

test('Undo and Redo full symmetry', () => {
  let s0 = E.createInitialState();
  const s1 = E.applyMove(s0, 3);
  const s2 = E.applyMove(s1, 2);
  const s3 = E.applyMove(s2, 3);

  const u2 = E.undoMove(s3);
  assert.equal(E.positionKey(u2), E.positionKey(s2));
  assert.deepEqual(u2.heights, s2.heights);
  assert.equal(u2.ply, s2.ply);
  assert.equal(u2.redoStack.length, 1);

  const r3 = E.redoMove(u2);
  assert.equal(E.positionKey(r3), E.positionKey(s3));
  assert.equal(r3.redoStack.length, 0);

  // Branching clears redoStack
  const u2b = E.undoMove(r3);
  const s3alt = E.applyMove(u2b, 4);
  assert.equal(s3alt.redoStack.length, 0);
  assert.equal(E.redoMove(s3alt), null);

  // Undo from initial returns null
  assert.equal(E.undoMove(s0), null);
});

test('AI all 6 levels return legal moves, never miss win-in-1 or block-in-1 on L2-L6, and evaluateMoves works', () => {
  // Opening position: all 6 levels return legal column
  const init = E.createInitialState();
  for (let lv = 1; lv <= 6; lv++) {
    const m = AI.chooseMove(init, lv);
    assert.ok(m && E.isLegalColumn(init, m.col), `Level ${lv} returned illegal opening move`);
  }

  // Win-in-1 for Red at col 3: Red has (5,0),(5,1),(5,2), Yellow has (5,6),(4,6),(3,6)
  const win1 = E.replayMoves([0, 6, 1, 6, 2, 5]);
  for (let lv = 2; lv <= 6; lv++) {
    const m = AI.chooseMove(win1, lv);
    assert.equal(m.col, 3, `Level ${lv} missed win-in-1`);
  }

  // Must-block-1 for Yellow at col 3: Red threatens (5,3)
  const block1 = E.replayMoves([0, 5, 1, 5, 2]);
  for (let lv = 2; lv <= 6; lv++) {
    const m = AI.chooseMove(block1, lv);
    assert.equal(m.col, 3, `Level ${lv} missed block-in-1`);
  }

  // evaluateMoves returns 7 entries and flags col 3 as best winning move
  const evals = AI.evaluateMoves(win1, 4);
  assert.equal(evals.length, 7);
  assert.equal(evals[3].legal, true);
  assert.equal(evals[3].best, true);
  assert.equal(evals[3].winProb, 100);
});

test('all classics.js studies are 100% gravity-legal, playable, and endgame puzzles are forced wins', () => {
  assert.ok(Classics.GAMES.length >= 12 && Classics.GAMES.length <= 15, `Expected 12-15 studies, got ${Classics.GAMES.length}`);
  const cats = new Set(Classics.GAMES.map(g => g.cat));
  assert.ok(cats.has('opening') && cats.has('tactic') && cats.has('endgame'));

  for (const game of Classics.GAMES) {
    assert.ok(game.id && game.title?.en && game.title?.['zh-TW'] && game.note?.en, `Missing metadata for ${game.id}`);
    assert.ok(Array.isArray(game.moves) && game.moves.length > 0, `Empty moves for ${game.id}`);

    let cur;
    if (game.startBoard) {
      const b = Classics.boardFromStr(game.startBoard);
      assert.ok(b, `Invalid startBoard string for ${game.id}`);
      assert.equal(E.isGravityValid(b), true, `Floating disc in startBoard for ${game.id}`);
      const loaded = E.loadCustomPosition(b, game.startTurn);
      assert.equal(loaded.ok, true, `loadCustomPosition failed for ${game.id}`);
      assert.equal(loaded.state.finished, false, `startBoard already finished for ${game.id}`);
      cur = loaded.state;
      assert.equal(Classics.boardToStr(cur.board), game.startBoard, `boardToStr round-trip failed for ${game.id}`);
    } else {
      cur = E.createInitialState();
    }

    const startTurn = cur.turn;
    for (let i = 0; i < game.moves.length; i++) {
      const col = game.moves[i];
      assert.equal(E.isLegalColumn(cur, col), true, `Illegal move #${i + 1} (col ${col}) in ${game.id}`);
      const next = E.applyMove(cur, col);
      assert.ok(next, `applyMove returned null at step ${i + 1} in ${game.id}`);
      assert.equal(E.isGravityValid(next.board), true, `Gravity violated at step ${i + 1} in ${game.id}`);
      cur = next;
    }

    if (game.cat === 'endgame') {
      assert.equal(cur.winner, startTurn, `Endgame puzzle ${game.id} should finish with startTurn winning`);
      // Verify first move of endgame puzzle is a forced win in the Bitboard engine
      const startLoaded = E.loadCustomPosition(Classics.boardFromStr(game.startBoard), game.startTurn);
      const evs = AI.evaluateMoves(startLoaded.state, 'deep');
      const firstCol = game.moves[0];
      assert.ok(evs[firstCol].legal && evs[firstCol].score >= AI.MATE_THRESHOLD,
        `Endgame puzzle ${game.id} first move col ${firstCol} not verified as forced win (score=${evs[firstCol].score})`);
    }
  }
});

test('gravity-safe custom position setup, validation, and undo/redo round-trip', () => {
  // Valid custom board with 3 discs at bottom
  const valid = new Array(E.CELLS).fill(E.EMPTY);
  valid[5 * 7 + 3] = E.RED;
  valid[4 * 7 + 3] = E.YELLOW;
  valid[5 * 7 + 2] = E.RED;
  assert.equal(E.isGravityValid(valid), true);

  const loaded = E.loadCustomPosition(valid, E.YELLOW);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.state.ply, 3);
  assert.equal(loaded.state.turn, E.YELLOW);
  assert.equal(loaded.state.heights[3], 2);
  assert.equal(loaded.state.heights[2], 1);
  assert.equal(loaded.state.finished, false);

  // Round-trip via Classics.boardToStr / boardFromStr
  const str = Classics.boardToStr(loaded.state.board);
  assert.equal(str.length, 42);
  assert.deepEqual(Classics.boardFromStr(str), valid);

  // Play a move, undo back to custom start, redo forward
  const s1 = E.applyMove(loaded.state, 4);
  assert.equal(s1.ply, 4);
  assert.equal(s1.history.length, 1);
  const u0 = E.undoMove(s1);
  assert.equal(u0.ply, 3);
  assert.equal(u0.history.length, 0);
  assert.equal(E.positionKey(u0), E.positionKey(loaded.state));
  assert.equal(E.undoMove(u0), null);
  const r1 = E.redoMove(u0);
  assert.equal(E.positionKey(r1), E.positionKey(s1));

  // Reject floating disc (disc at row 3 with row 4 empty)
  const floating = new Array(E.CELLS).fill(E.EMPTY);
  floating[3 * 7 + 3] = E.RED;
  assert.equal(E.isGravityValid(floating), false);
  assert.equal(E.loadCustomPosition(floating, E.RED).ok, false);

  // Detect already-winning custom board
  const alreadyWin = new Array(E.CELLS).fill(E.EMPTY);
  alreadyWin[5 * 7 + 0] = E.RED;
  alreadyWin[5 * 7 + 1] = E.RED;
  alreadyWin[5 * 7 + 2] = E.RED;
  alreadyWin[5 * 7 + 3] = E.RED;
  const winLoaded = E.loadCustomPosition(alreadyWin, E.YELLOW);
  assert.equal(winLoaded.ok, true);
  assert.equal(winLoaded.state.winner, E.RED);
  assert.equal(winLoaded.state.finished, true);
});

test('paste-import parser: move lists, column digits, 42-char board, ?pos=/?moves= URLs, and invalid rejection', () => {
  // 1. Algebraic move list (standard paired format)
  const r1 = E.parseNotationInput('1. D1 D2  2. C1 E1');
  assert.equal(r1.ok, true);
  assert.equal(r1.kind, 'moves');
  assert.deepEqual(r1.cols, [3, 3, 2, 4]);
  assert.equal(r1.state.ply, 4);

  // 2. Algebraic move list (numbered per-ply + exported text with header and [seq])
  const r2 = E.parseNotationInput('Connect Four (4)\n1. D1 D2  2. C1 E1\n[4435]');
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.cols, [3, 3, 2, 4]);

  const r2b = E.parseNotationInput('1. D1 2. D2 3. C1');
  assert.equal(r2b.ok, true);
  assert.deepEqual(r2b.cols, [3, 3, 2]);

  // 3. Column digits (raw, spaced, bracketed)
  const r3 = E.parseNotationInput('4435');
  assert.equal(r3.ok, true);
  assert.deepEqual(r3.cols, [3, 3, 2, 4]);
  assert.equal(E.positionKey(r3.state), E.positionKey(r1.state));

  const r3b = E.parseNotationInput('[4 4, 3 5]');
  assert.equal(r3b.ok, true);
  assert.deepEqual(r3b.cols, [3, 3, 2, 4]);

  // 4. Share URL with ?moves=
  const r4 = E.parseNotationInput('https://peterkuo.github.io/connect-four/?moves=4435');
  assert.equal(r4.ok, true);
  assert.equal(r4.kind, 'moves');
  assert.deepEqual(r4.cols, [3, 3, 2, 4]);

  // 5. Share URL with ?pos= and ?turn=
  const boardStr = Classics.boardToStr(r1.state.board);
  const r5 = E.parseNotationInput(`https://peterkuo.github.io/connect-four/?pos=${boardStr}&turn=y`);
  assert.equal(r5.ok, true);
  assert.equal(r5.kind, 'position');
  assert.equal(r5.state.ply, 4);
  assert.equal(r5.state.turn, E.YELLOW);
  assert.deepEqual(r5.state.board, r1.state.board);

  // 6. 42-char gravity-valid position string directly
  const r6 = E.parseNotationInput(boardStr);
  assert.equal(r6.ok, true);
  assert.equal(r6.kind, 'position');
  assert.equal(r6.state.turn, E.RED);
  assert.deepEqual(r6.state.board, r1.state.board);

  // 7. Strict invalid rejections
  assert.equal(E.parseNotationInput('').ok, false);
  assert.equal(E.parseNotationInput('   ').ok, false);
  assert.equal(E.parseNotationInput('not a valid notation').ok, false);
  assert.equal(E.parseNotationInput('1. D1 Z9').ok, false);
  assert.equal(E.parseNotationInput('1. D5').ok, false); // wrong landing row on empty board
  assert.equal(E.parseNotationInput('4444444').ok, false); // column overflow (>6 discs)
  assert.equal(E.parseNotationInput('11223344').ok, false); // move after Red already won on ply 7
  assert.equal(E.parseNotationInput('089').ok, false); // out-of-range column digits
  assert.equal(E.parseNotationInput('https://peterkuo.github.io/connect-four/?moves=889').ok, false);
  // Floating disc in 42-char board
  const floatingStr = 'R' + '.'.repeat(41);
  assert.equal(E.parseNotationInput(floatingStr).ok, false);
  assert.equal(E.parseNotationInput(`https://peterkuo.github.io/connect-four/?pos=${floatingStr}`).ok, false);
});

test('2P Computer Assist permissions (Local 2P + Online P2P) and P2P assist_req/assist_res validation', () => {
  // AI and Study always allow assist
  assert.equal(E.isAssistAllowed('off', { mode: 'ai', turn: E.RED }), true);
  assert.equal(E.isAssistAllowed('off', { mode: 'study', turn: E.YELLOW }), true);
  assert.equal(E.isAssistAllowed('both', { mode: 'setup', turn: E.RED }), false);

  // Local 2P: permitted iff assistMode permits side to move
  assert.equal(E.isAssistAllowed('off', { mode: 'local', turn: E.RED }), false);
  assert.equal(E.isAssistAllowed('off', { mode: 'local', turn: E.YELLOW }), false);
  assert.equal(E.isAssistAllowed('both', { mode: 'local', turn: E.RED }), true);
  assert.equal(E.isAssistAllowed('both', { mode: 'local', turn: E.YELLOW }), true);
  assert.equal(E.isAssistAllowed('red', { mode: 'local', turn: E.RED }), true);
  assert.equal(E.isAssistAllowed('red', { mode: 'local', turn: E.YELLOW }), false);
  assert.equal(E.isAssistAllowed('yellow', { mode: 'local', turn: E.RED }), false);
  assert.equal(E.isAssistAllowed('yellow', { mode: 'local', turn: E.YELLOW }), true);

  // Online P2P: permitted ONLY when agreed assistMode permits local player's color (and never for spectators)
  assert.equal(E.isAssistAllowed('off', { mode: 'online', localColor: E.RED, isSpectator: false }), false);
  assert.equal(E.isAssistAllowed('both', { mode: 'online', localColor: E.RED, isSpectator: false }), true);
  assert.equal(E.isAssistAllowed('both', { mode: 'online', localColor: E.YELLOW, isSpectator: false }), true);
  assert.equal(E.isAssistAllowed('both', { mode: 'online', localColor: E.EMPTY, isSpectator: true }), false);
  assert.equal(E.isAssistAllowed('red', { mode: 'online', localColor: E.RED, isSpectator: false }), true);
  assert.equal(E.isAssistAllowed('red', { mode: 'online', localColor: E.YELLOW, isSpectator: false }), false);
  assert.equal(E.isAssistAllowed('yellow', { mode: 'online', localColor: E.RED, isSpectator: false }), false);
  assert.equal(E.isAssistAllowed('yellow', { mode: 'online', localColor: E.YELLOW, isSpectator: false }), true);

  // P2P packet validation for assist_req / assist_res / sync with assistMode
  const s0 = E.createInitialState();
  const reqOk = P2P.validatePacket(s0, { type: 'assist_req', assistMode: 'red', reqId: 'r1' }, {}, E);
  assert.equal(reqOk.ok, true);
  assert.equal(reqOk.kind, 'assist_req');
  assert.equal(reqOk.assistMode, 'red');

  assert.equal(P2P.validatePacket(s0, { type: 'assist_req', assistMode: 'invalid' }, {}, E).ok, false);
  assert.equal(P2P.validatePacket(s0, { type: 'assist_req', assistMode: 'both' }, { fromSpectator: true }, E).ok, false);

  const resOk = P2P.validatePacket(s0, { type: 'assist_res', accept: true, assistMode: 'yellow', reqId: 'r1' }, {}, E);
  assert.equal(resOk.ok, true);
  assert.equal(resOk.kind, 'assist_res');
  assert.equal(resOk.accept, true);
  assert.equal(resOk.assistMode, 'yellow');

  assert.equal(P2P.validatePacket(s0, { type: 'assist_res', accept: 'yes', assistMode: 'both' }, {}, E).ok, false);
  assert.equal(P2P.validatePacket(s0, { type: 'assist_res', accept: true, assistMode: 'bogus' }, {}, E).ok, false);

  const syncOk = P2P.validatePacket(s0, { type: 'sync', moves: [3], hostColor: E.RED, assistMode: 'both' }, {}, E);
  assert.equal(syncOk.ok, true);
  assert.equal(syncOk.assistMode, 'both');

  // P2P bidirectional undo_req / undo_res validation
  const s1 = E.applyMove(s0, 3);
  assert.equal(P2P.validatePacket(s0, { type: 'undo_req', seq: 0, reqId: 'u0' }, {}, E).ok, false);
  const uReq = P2P.validatePacket(s1, { type: 'undo_req', seq: 1, reqId: 'u1' }, {}, E);
  assert.equal(uReq.ok, true);
  assert.equal(uReq.kind, 'undo_req');
  assert.equal(uReq.seq, 1);
  assert.equal(P2P.validatePacket(s1, { type: 'undo_req', seq: 2, reqId: 'u1' }, {}, E).ok, false);
  assert.equal(P2P.validatePacket(s1, { type: 'undo_req', seq: 1, reqId: 'u1' }, { fromSpectator: true }, E).ok, false);

  const uResAccept = P2P.validatePacket(s1, { type: 'undo_res', accept: true, seq: 1, reqId: 'u1' }, {}, E);
  assert.equal(uResAccept.ok, true);
  assert.equal(uResAccept.kind, 'undo_res');
  assert.equal(uResAccept.accept, true);
  assert.equal(uResAccept.state.ply, 0);

  const uResDecline = P2P.validatePacket(s1, { type: 'undo_res', accept: false, seq: 1, reqId: 'u1' }, {}, E);
  assert.equal(uResDecline.ok, true);
  assert.equal(uResDecline.accept, false);
  assert.equal(uResDecline.state, null);

  assert.equal(P2P.validatePacket(s1, { type: 'undo_res', accept: 'yes', seq: 1 }, {}, E).ok, false);
  assert.equal(P2P.validatePacket(s1, { type: 'undo_res', accept: true, seq: 2 }, {}, E).ok, false);
});

test('evaluateMoves opponentLevel adapts expected win% monotonically while preserving tactical blunders', () => {
  // 1. Opening position (ply 0): Lv.1 (~85-95%) > Lv.2 > Lv.3 > Lv.4 > Lv.5 > Lv.6 (~50-55%)
  const init = E.createInitialState();
  const bestWinByLv = [];
  for (let lv = 1; lv <= 6; lv++) {
    const evs = AI.evaluateMoves(init, 6, { opponentLevel: lv });
    const best = evs.find(x => x.best);
    assert.ok(best && best.legal, `Missing best move for opponentLevel=${lv}`);
    bestWinByLv.push(best.winProb);
  }
  assert.ok(bestWinByLv[0] >= 85 && bestWinByLv[0] <= 95,
    `Expected Lv.1 opening winProb in 85-95%, got ${bestWinByLv[0]}%`);
  assert.ok(bestWinByLv[5] >= 50 && bestWinByLv[5] <= 55,
    `Expected Lv.6 opening winProb in 50-55%, got ${bestWinByLv[5]}%`);
  assert.ok(bestWinByLv[0] > bestWinByLv[2] && bestWinByLv[2] > bestWinByLv[5],
    `Expected Lv.1 > Lv.3 > Lv.6, got ${bestWinByLv.join(' / ')}`);
  for (let i = 0; i < 5; i++) {
    assert.ok(bestWinByLv[i] > bestWinByLv[i + 1],
      `Expected strictly decreasing winProb across L1-L6, got ${bestWinByLv.join(' > ')}`);
  }

  // 2. Immediate opponent win-in-1 blunder STILL drops sharply (<= 15%, L1) even at opponentLevel: 1
  // Red has (5,0),(5,1),(5,2) threatening (5,3); Yellow to move MUST block col 3.
  const block1 = E.replayMoves([0, 5, 1, 5, 2]);
  const evLv1 = AI.evaluateMoves(block1, 6, { opponentLevel: 1 });
  assert.equal(evLv1[3].best, true, 'Must-block col 3 should remain best at opponentLevel: 1');
  assert.ok(evLv1[3].winProb >= 70, `Blocking col 3 vs Lv.1 should remain high, got ${evLv1[3].winProb}%`);
  for (const blunderCol of [0, 1, 2, 4, 5, 6]) {
    assert.ok(evLv1[blunderCol].winProb <= 15,
      `Blunder col ${blunderCol} hanging win-in-1 must stay <= 15% even vs Lv.1, got ${evLv1[blunderCol].winProb}%`);
    assert.equal(evLv1[blunderCol].label, 'L1',
      `Blunder col ${blunderCol} should still be labeled L1, got ${evLv1[blunderCol].label}`);
  }
});
