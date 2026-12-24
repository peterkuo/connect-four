import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');
const P2P = require('../pvp.js');

const SEED = 20261224;
function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================
// Layer 1: Independent Reference Model (ZERO shared code)
// ============================================================
function refCreate() {
  return {
    grid: Array.from({ length: 6 }, () => new Array(7).fill(0)),
    turn: 1,
    moves: 0,
    winner: 0,
    draw: false
  };
}

function refLegalCols(ref) {
  if (ref.winner || ref.draw) return [];
  const out = [];
  for (let c = 0; c < 7; c++) {
    if (ref.grid[0][c] === 0) out.push(c);
  }
  return out;
}

function refLandingRow(ref, col) {
  for (let r = 5; r >= 0; r--) {
    if (ref.grid[r][col] === 0) return r;
  }
  return -1;
}

function refCheckWinner(grid) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      const p = grid[r][c];
      if (!p) continue;
      for (const [dr, dc] of dirs) {
        let ok = true;
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= 6 || nc < 0 || nc >= 7 || grid[nr][nc] !== p) {
            ok = false;
            break;
          }
        }
        if (ok) return p;
      }
    }
  }
  return 0;
}

function refStep(ref, col) {
  const row = refLandingRow(ref, col);
  assert.ok(row >= 0, 'Reference model received full column');
  ref.grid[row][col] = ref.turn;
  ref.moves++;
  ref.winner = refCheckWinner(ref.grid);
  ref.draw = ref.winner === 0 && ref.moves === 42;
  ref.turn = ref.turn === 1 ? 2 : 1;
  return row;
}

// ============================================================
// Layer 1 + 2: 3,200 Random Games Cross-Check & Property Invariants
// ============================================================
const rng = createRng(SEED);
const TOTAL_GAMES = 3500;
let totalMoves = 0;
let redWins = 0;
let yellowWins = 0;
let draws = 0;
let invariantChecks = 0;

for (let g = 0; g < TOTAL_GAMES; g++) {
  let state = E.createInitialState();
  const ref = refCreate();

  while (!state.finished) {
    const legal = E.getLegalColumns(state);
    const refLegal = refLegalCols(ref);
    assert.deepEqual(legal, refLegal, `Game ${g} ply ${state.ply}: legal columns mismatch`);

    const col = legal[Math.floor(rng() * legal.length)];
    const engineRow = E.getLandingRow(state, col);
    const refRow = refStep(ref, col);
    assert.equal(engineRow, refRow, `Game ${g} ply ${state.ply}: landing row mismatch`);

    const prevKey = E.positionKey(state);
    const prevPly = state.ply;
    const prevHeights = state.heights.slice();

    const next = E.applyMove(state, col);
    assert.ok(next, `Game ${g} ply ${state.ply}: applyMove returned null on legal col`);
    totalMoves++;

    // Cross-check board, winner, draw, finished
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 7; c++) {
        assert.equal(next.board[r * 7 + c], ref.grid[r][c], `Board cell mismatch at (${r},${c})`);
      }
    }
    assert.equal(next.winner, ref.winner, `Winner mismatch`);
    assert.equal(next.draw, ref.draw, `Draw mismatch`);
    assert.equal(next.finished, Boolean(ref.winner || ref.draw), `Finished mismatch`);

    // Property 1: Gravity invariant (no floating disc above empty cell)
    for (let c = 0; c < 7; c++) {
      let seenEmpty = false;
      for (let r = 5; r >= 0; r--) {
        const v = next.board[r * 7 + c];
        if (v === 0) seenEmpty = true;
        else assert.equal(seenEmpty, false, `Gravity violated in col ${c} row ${r}`);
      }
    }
    invariantChecks++;

    // Property 2: Disc count === ply & Red/Yellow parity
    let redCnt = 0;
    let yelCnt = 0;
    for (let i = 0; i < 42; i++) {
      if (next.board[i] === 1) redCnt++;
      else if (next.board[i] === 2) yelCnt++;
    }
    assert.equal(redCnt + yelCnt, next.ply);
    assert.equal(redCnt, Math.ceil(next.ply / 2));
    assert.equal(yelCnt, Math.floor(next.ply / 2));
    assert.equal(next.heights.reduce((a, b) => a + b, 0), next.ply);
    invariantChecks++;

    // Property 3: Undo restores exact previous state
    if (g < 300 || next.finished) {
      const undone = E.undoMove(next);
      assert.ok(undone);
      assert.equal(E.positionKey(undone), prevKey);
      assert.equal(undone.ply, prevPly);
      assert.deepEqual(undone.heights, prevHeights);
      assert.equal(undone.finished, false);
      const redone = E.redoMove(undone);
      assert.equal(E.positionKey(redone), E.positionKey(next));
      assert.equal(redone.winner, next.winner);
      assert.equal(redone.draw, next.draw);
      invariantChecks++;
    }

    // Property 4: Horizontal mirror symmetry
    if (g < 300) {
      const mirroredPrev = E.mirrorState(state);
      const mirroredNext = E.applyMove(mirroredPrev, 6 - col);
      assert.ok(mirroredNext);
      assert.equal(E.positionKey(mirroredNext), E.positionKey(E.mirrorState(next)));
      assert.equal(mirroredNext.winner, next.winner);
      assert.equal(mirroredNext.draw, next.draw);
      invariantChecks++;
    }

    state = next;
  }

  // Property 5: Finished game rejects all columns
  for (let c = 0; c < 7; c++) {
    assert.equal(E.applyMove(state, c), null, `Finished game accepted col ${c}`);
  }
  invariantChecks++;

  if (state.winner === 1) redWins++;
  else if (state.winner === 2) yellowWins++;
  else draws++;
}

// ============================================================
// Layer 3: AI Tactical Suite (Win-in-1, Block-in-1, Double-Threat Fork)
// ============================================================
const tacticalCases = [
  {
    name: 'Win-in-1 horizontal',
    moves: [0, 6, 1, 6, 2, 5],
    expectedCols: [3],
    minLevel: 2
  },
  {
    name: 'Win-in-1 vertical',
    moves: [3, 0, 3, 1, 3, 2],
    expectedCols: [3],
    minLevel: 2
  },
  {
    name: 'Win-in-1 diagonal up-right',
    moves: [0, 1, 1, 2, 2, 3, 2, 3, 3, 5],
    expectedCols: [3],
    minLevel: 2
  },
  {
    name: 'Win-in-1 diagonal down-right',
    moves: [3, 2, 2, 1, 1, 0, 1, 0, 0, 6],
    expectedCols: [0],
    minLevel: 2
  },
  {
    name: 'Block-in-1 horizontal',
    moves: [1, 6, 2, 6, 3],
    expectedCols: [0, 4],
    minLevel: 2
  },
  {
    name: 'Block-in-1 vertical',
    moves: [4, 0, 4, 1, 4],
    expectedCols: [4],
    minLevel: 2
  },
  {
    name: 'Block-in-1 diagonal',
    moves: [0, 1, 1, 2, 3, 2, 2, 3, 3],
    expectedCols: [3],
    minLevel: 2
  },
  {
    name: 'Create double-threat fork (open 3-in-a-row on bottom)',
    // Red has (5,2) and (5,4); Yellow at (5,0) and (4,0). Red playing col 3 creates open 3: threats at col 1 and col 5!
    moves: [2, 0, 4, 0],
    expectedCols: [3],
    minLevel: 4
  },
  {
    name: 'Defend double-threat fork (must block center of open-2)',
    // Red has (5,2) and (5,3) with both (5,1) and (5,4) open; Yellow at (5,6) and must play col 1 or col 4!
    moves: [2, 6, 3],
    expectedCols: [1, 4],
    minLevel: 4
  }
];

let tacticalPassed = 0;
let tacticalTotal = 0;
for (const tc of tacticalCases) {
  const st = E.replayMoves(tc.moves);
  assert.ok(st && !st.finished, `Invalid tactical setup: ${tc.name}`);
  for (let lv = tc.minLevel; lv <= 6; lv++) {
    tacticalTotal++;
    const res = AI.chooseMove(st, lv);
    assert.ok(
      res && tc.expectedCols.includes(res.col),
      `AI L${lv} failed "${tc.name}": got col ${res?.col}, expected one of [${tc.expectedCols.join(', ')}]`
    );
    tacticalPassed++;
  }
}

// ============================================================
// Layer 4: P2P Fault-Injection Suite
// ============================================================
let p2pChecks = 0;
{
  let s = E.createInitialState();

  // Valid move from Red (seq 0)
  const ok1 = P2P.validatePacket(s, { type: 'move', col: 3, seq: 0, player: E.RED }, { expectedRemotePlayer: E.RED }, E);
  assert.equal(ok1.ok, true);
  s = ok1.state;
  p2pChecks++;

  // Duplicate seq (seq 0 again) -> rejected
  const dup = P2P.validatePacket(s, { type: 'move', col: 2, seq: 0, player: E.YELLOW }, { expectedRemotePlayer: E.YELLOW }, E);
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'duplicateSeq');
  p2pChecks++;

  // Out-of-order seq (seq 5) -> rejected
  const ooo = P2P.validatePacket(s, { type: 'move', col: 2, seq: 5, player: E.YELLOW }, { expectedRemotePlayer: E.YELLOW }, E);
  assert.equal(ooo.ok, false);
  assert.equal(ooo.reason, 'outOfOrderSeq');
  p2pChecks++;

  // Wrong turn player -> rejected
  const wt = P2P.validatePacket(s, { type: 'move', col: 2, seq: 1, player: E.RED }, { expectedRemotePlayer: E.YELLOW }, E);
  assert.equal(wt.ok, false);
  assert.equal(wt.reason, 'wrongTurn');
  p2pChecks++;

  // Spectator sending a move -> rejected
  const specMove = P2P.validatePacket(s, { type: 'move', col: 2, seq: 1, player: E.YELLOW }, { fromSpectator: true }, E);
  assert.equal(specMove.ok, false);
  assert.equal(specMove.reason, 'spectatorReadOnly');
  p2pChecks++;

  // Full column illegal packet -> rejected
  const fullColState = E.replayMoves([0, 0, 0, 0, 0, 0]);
  const fullPkt = P2P.validatePacket(fullColState, { type: 'move', col: 0, seq: 6, player: E.RED }, { expectedRemotePlayer: E.RED }, E);
  assert.equal(fullPkt.ok, false);
  assert.equal(fullPkt.reason, 'columnFull');
  p2pChecks++;

  // Move after game finished -> rejected
  const wonState = E.replayMoves([0, 6, 1, 6, 2, 6, 3]);
  const afterWin = P2P.validatePacket(wonState, { type: 'move', col: 4, seq: 7, player: E.YELLOW }, { expectedRemotePlayer: E.YELLOW }, E);
  assert.equal(afterWin.ok, false);
  assert.equal(afterWin.reason, 'gameFinished');
  p2pChecks++;

  // Spectator sync valid reconstruction
  const syncOk = P2P.validatePacket(
    E.createInitialState(),
    { type: 'sync', moves: [3, 2, 3, 4], hostColor: E.RED, spectator: true },
    {},
    E
  );
  assert.equal(syncOk.ok, true);
  assert.equal(syncOk.spectator, true);
  assert.equal(syncOk.state.ply, 4);
  assert.equal(E.positionKey(syncOk.state), E.positionKey(E.replayMoves([3, 2, 3, 4])));
  p2pChecks++;

  // Corrupted spectator sync (7 discs in col 0) -> rejected
  const syncBad = P2P.validatePacket(
    E.createInitialState(),
    { type: 'sync', moves: [0, 0, 0, 0, 0, 0, 0], hostColor: E.RED, spectator: true },
    {},
    E
  );
  assert.equal(syncBad.ok, false);
  assert.equal(syncBad.reason, 'corruptSyncReplay');
  p2pChecks++;
}

console.log(JSON.stringify({
  seed: SEED,
  referenceGames: TOTAL_GAMES,
  totalMoves,
  outcomes: { redWins, yellowWins, draws },
  invariantChecks,
  tacticalSuite: { passed: tacticalPassed, total: tacticalTotal },
  p2pFaultChecks: p2pChecks,
  status: 'PASS'
}, null, 2));
