#!/usr/bin/env node
import { createRequire } from 'node:module';
import { performance } from 'node:perf_hooks';

const require = createRequire(import.meta.url);
const E = require('../engine.js');
const AI = require('../ai.js');

// Parse CLI args: --games N (default 80, even number), --seed N (default 20260417)
const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(name);
  if (idx >= 0 && idx + 1 < args.length) return Number(args[idx + 1]);
  return fallback;
}
const GAMES_PER_PAIR = Math.max(2, Math.floor(getArg('--games', 80) / 2) * 2);
const BASE_SEED = getArg('--seed', 20260417);

// Deterministic Mulberry32 PRNG
function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const origRandom = Math.random;
function withSeed(seed, fn) {
  Math.random = makeRng(seed);
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

// Generate N diverse, non-mirror-duplicate, balanced 3-4 ply opening move sequences
function buildOpenings(count, seed) {
  const rng = makeRng(seed);
  const seen = new Set();
  const openings = [];

  // Curated balanced 3-4 ply seeds covering center, near-center, stacked, and flank openings
  const curated = [
    [3, 3, 2, 4],
    [3, 2, 4, 3],
    [3, 4, 2, 2],
    [2, 3, 3, 4],
    [4, 3, 3, 2],
    [3, 3, 3, 2],
    [3, 2, 2, 3],
    [2, 4, 3, 3],
    [1, 3, 4, 2],
    [3, 1, 4, 3],
    [3, 3, 1, 5],
    [2, 2, 4, 3],
    [3, 5, 2, 3],
    [0, 3, 4, 3],
    [3, 0, 3, 4],
    [1, 2, 3, 4],
    [2, 3, 4, 1],
    [3, 2, 5, 3],
    [3, 3, 2],
    [2, 3, 4],
  ];

  function tryAdd(seq) {
    const s = E.replayMoves(seq);
    if (!s || s.finished) return false;
    const key = E.positionKey(s);
    const mirKey = E.positionKey(E.mirrorState(s));
    if (seen.has(key) || seen.has(mirKey)) return false;

    // Ensure balanced: no immediate win-in-1 and shallow score is reasonable
    const ev = AI.evaluateBoard(s.board, s.heights, s.turn);
    if (Math.abs(ev) > 90) return false;

    seen.add(key);
    openings.push(seq.slice());
    return true;
  }

  for (const seq of curated) {
    if (openings.length >= count) break;
    tryAdd(seq);
  }

  // Fill remaining openings deterministically with diverse 3-4 ply sequences
  let attempts = 0;
  while (openings.length < count && attempts < 5000) {
    attempts++;
    const len = rng() < 0.7 ? 4 : 3;
    const seq = [];
    // Bias slightly toward playable inner columns (1..5) with occasional edges (0, 6)
    const weights = [0, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6];
    for (let i = 0; i < len; i++) {
      seq.push(weights[Math.floor(rng() * weights.length)]);
    }
    tryAdd(seq);
  }

  return openings;
}

function percentile(arr, p) {
  if (arr.length === 0) return 0;
  const sorted = arr.slice().sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function formatElo(scoreRate) {
  if (scoreRate >= 0.999) return '+Inf';
  if (scoreRate <= 0.001) return '-Inf';
  const elo = -400 * Math.log10(1 / scoreRate - 1);
  return (elo >= 0 ? '+' : '') + Math.round(elo);
}

// 1. Adjacent Ladder + Latency collection
const latencyByLevel = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };

function playGame(opening, redLevel, yellowLevel, gameSeed) {
  return withSeed(gameSeed, () => {
    let state = E.replayMoves(opening);
    while (!state.finished) {
      const lv = state.turn === E.RED ? redLevel : yellowLevel;
      const t0 = performance.now();
      const move = AI.chooseMove(state, lv);
      const dt = performance.now() - t0;
      latencyByLevel[lv].push(dt);
      if (!move || !E.isLegalColumn(state, move.col)) {
        throw new Error(`Illegal move from L${lv}: ${JSON.stringify(move)}`);
      }
      state = E.applyMove(state, move.col);
    }
    return state.winner; // 0 = draw, 1 = RED, 2 = YELLOW
  });
}

function runLadder(openings) {
  const pairs = [
    [2, 1],
    [3, 2],
    [4, 3],
    [5, 4],
    [6, 5],
  ];
  console.log('\n1. ADJACENT LADDER (Target: 65.0% - 92.0% score rate)');
  console.log('Pair       | W   | D   | L   | Score% | Elo  | Time   | Status');
  console.log('-----------|-----|-----|-----|--------|------|--------|-------');
  const results = [];
  for (const [hi, lo] of pairs) {
    const pt0 = performance.now();
    let wins = 0;
    let draws = 0;
    let losses = 0;
    for (let i = 0; i < openings.length; i++) {
      const op = openings[i];
      // Game A: hi as RED, lo as YELLOW
      const wA = playGame(op, hi, lo, BASE_SEED + hi * 10000 + lo * 1000 + i * 2);
      if (wA === E.RED) wins++;
      else if (wA === E.YELLOW) losses++;
      else draws++;

      // Game B: lo as RED, hi as YELLOW (color swap)
      const wB = playGame(op, lo, hi, BASE_SEED + hi * 10000 + lo * 1000 + i * 2 + 1);
      if (wB === E.YELLOW) wins++;
      else if (wB === E.RED) losses++;
      else draws++;
    }
    const total = wins + draws + losses;
    const scoreRate = (wins + 0.5 * draws) / total;
    const pass = scoreRate >= 0.65 && scoreRate <= 0.92;
    const sec = ((performance.now() - pt0) / 1000).toFixed(1).padStart(5) + 's';
    const pct = (scoreRate * 100).toFixed(1).padStart(5) + '%';
    const elo = formatElo(scoreRate);
    console.log(
      `${`L${hi} vs L${lo}`.padEnd(10)} | ${String(wins).padStart(3)} | ${String(draws).padStart(3)} | ${String(losses).padStart(3)} | ${pct} | ${elo.padStart(4)} | ${sec} | ${pass ? 'PASS' : 'FAIL'}`
    );
    results.push({ pair: `L${hi} vs L${lo}`, hi, lo, wins, draws, losses, total, scoreRate, elo, pass });
  }
  return results;
}

// 2. Blunder Floor Suite (Win-in-1 & Must-Block-1)
function buildTacticalSuite() {
  const cases = [
    // Immediate Win-in-1 cases
    { name: 'win-horiz-bottom-right', seq: [0, 6, 1, 6, 2, 5], expected: [3] },
    { name: 'win-horiz-bottom-left', seq: [6, 0, 5, 0, 4, 1], expected: [3] },
    { name: 'win-horiz-gap', seq: [1, 6, 2, 6, 4, 5], expected: [3] },
    { name: 'win-vert-col3', seq: [3, 0, 3, 1, 3, 2], expected: [3] },
    { name: 'win-vert-col0', seq: [0, 3, 0, 4, 0, 5], expected: [0] },
    { name: 'win-diag-up-right', seq: [0, 1, 1, 2, 2, 3, 2, 3, 3, 5], expected: [3] },
    { name: 'win-diag-down-right', seq: [3, 2, 2, 1, 1, 0, 1, 0, 0, 6], expected: [0] },
    { name: 'win-yellow-horiz', seq: [0, 2, 6, 3, 0, 4, 6], expected: [1, 5] },
    { name: 'win-yellow-vert', seq: [0, 4, 1, 4, 2, 4, 5], expected: [4] },
    { name: 'win-mid-row-horiz', seq: [0, 0, 1, 1, 2, 2, 4, 5, 0, 6, 1, 6, 2, 5], expected: [3] },

    // Immediate Must-Block-1 cases (opponent has 3-in-a-row threat, current player has no win-in-1)
    { name: 'block-horiz-right', seq: [0, 5, 1, 5, 2], expected: [3] },
    { name: 'block-horiz-left', seq: [6, 1, 5, 1, 4], expected: [3] },
    { name: 'block-horiz-gap', seq: [1, 6, 2, 5, 4], expected: [3] },
    { name: 'block-vert-col3', seq: [3, 0, 3, 1, 3], expected: [3] },
    { name: 'block-vert-col6', seq: [6, 0, 6, 1, 6], expected: [6] },
    { name: 'block-diag-up-right', seq: [0, 1, 1, 2, 3, 3, 2, 3, 2], expected: [3] },
    { name: 'block-diag-down-right', seq: [3, 2, 2, 1, 1, 0, 1, 0, 0], expected: [0] },
    { name: 'block-red-vs-yellow-vert', seq: [0, 4, 1, 4, 5, 4], expected: [4] },
    { name: 'block-red-vs-yellow-horiz', seq: [6, 2, 0, 3, 6, 4], expected: [1, 5] },
    { name: 'block-center-gap', seq: [2, 0, 4, 6, 5], expected: [3] },
  ];

  // Validate all tactical cases are legal, unfinished, and mathematically verified
  for (const c of cases) {
    const s = E.replayMoves(c.seq);
    if (!s || s.finished) throw new Error(`Invalid tactical case ${c.name}: finished or null`);
    const isWinCase = c.name.startsWith('win-');
    for (const col of c.expected) {
      if (!E.isLegalColumn(s, col)) throw new Error(`Invalid expected col ${col} in ${c.name}`);
      if (isWinCase) {
        const next = E.applyMove(s, col);
        if (!next || next.winner !== s.turn) throw new Error(`Win case ${c.name} col ${col} does not win immediately`);
      }
    }
    if (!isWinCase) {
      // Current player must NOT have an immediate win-in-1
      for (const col of E.getLegalColumns(s)) {
        const next = E.applyMove(s, col);
        if (next && next.winner === s.turn) {
          throw new Error(`Block case ${c.name} has immediate win-in-1 at col ${col}`);
        }
      }
      // Opponent MUST have an immediate win-in-1 at every expected col
      const oppState = { ...E.cloneState(s), turn: E.otherPlayer(s.turn) };
      for (const col of c.expected) {
        const oppNext = E.applyMove(oppState, col);
        if (!oppNext || oppNext.winner !== oppState.turn) {
          throw new Error(`Block case ${c.name} col ${col} is not an opponent win-in-1`);
        }
      }
    }
    c.state = s;
  }
  return cases;
}

function runBlunderFloor() {
  const cases = buildTacticalSuite();
  const report = [];
  for (let lv = 1; lv <= 6; lv++) {
    const trialsPerCase = lv <= 3 ? 5 : 1;
    let total = 0;
    let blunders = 0;
    const missedNames = [];
    for (let ci = 0; ci < cases.length; ci++) {
      const tc = cases[ci];
      for (let t = 0; t < trialsPerCase; t++) {
        total++;
        const move = withSeed(BASE_SEED + 900000 + lv * 1000 + ci * 10 + t, () => AI.chooseMove(tc.state, lv));
        if (!tc.expected.includes(move.col)) {
          blunders++;
          if (missedNames.length < 5) missedNames.push(`${tc.name}(got ${move.col})`);
        }
      }
    }
    const rate = blunders / total;
    const pass = lv >= 3 ? blunders === 0 : true;
    report.push({ level: lv, blunders, total, rate, pass, missedNames });
  }
  return report;
}

// 3. Determinism & L6 vs evaluateMoves consistency
function runDeterminism() {
  const midgames = [
    { name: 'mid-1', seq: [3, 3, 2, 4, 3, 3, 4, 4, 4, 1] },
    { name: 'mid-2', seq: [3, 2, 4, 3, 3, 3, 2, 2, 2, 5] },
    { name: 'mid-3', seq: [1, 3, 4, 2, 4, 3, 4, 4, 3, 3] },
  ];

  const levelDet = {};
  for (let lv = 4; lv <= 6; lv++) {
    let identicalCount = 0;
    let totalChecks = 0;
    for (const mg of midgames) {
      const s = E.replayMoves(mg.seq);
      if (!s || s.finished) throw new Error(`Invalid midgame ${mg.name}`);
      const moves = [];
      for (let run = 0; run < 5; run++) {
        const m = AI.chooseMove(s, lv);
        moves.push(m.col);
      }
      totalChecks++;
      if (moves.every(c => c === moves[0])) identicalCount++;
    }
    levelDet[lv] = { identicalCount, totalChecks, pass: identicalCount === totalChecks };
  }

  // L6 top move vs evaluateMoves(state, 6) top move
  let evalAgree = 0;
  const evalDetails = [];
  for (const mg of midgames) {
    const s = E.replayMoves(mg.seq);
    const l6 = AI.chooseMove(s, 6);
    const evals = AI.evaluateMoves(s, 6);
    const bestEval = evals.find(e => e.best);
    const ok = bestEval && l6.col === bestEval.col;
    if (ok) evalAgree++;
    evalDetails.push({ name: mg.name, l6Col: l6.col, evalCol: bestEval ? bestEval.col : -1, l6Score: l6.score, evalScore: bestEval ? bestEval.score : null, ok });
  }

  return { levelDet, evalAgree, evalTotal: midgames.length, evalPass: evalAgree === midgames.length, evalDetails };
}

// Main execution
const tStart = performance.now();
buildTacticalSuite(); // Validate tactical suite upfront before running ladder
const openings = buildOpenings(GAMES_PER_PAIR / 2, BASE_SEED);
console.log(`Connect Four L1-L6 Calibration (seed=${BASE_SEED}, openings=${openings.length}, games/pair=${GAMES_PER_PAIR})`);
console.log('='.repeat(78));

const ladder = runLadder(openings);

const blunders = runBlunderFloor();
console.log('\n2. BLUNDER FLOOR (Target: L3-L6 = 0.0%)');
console.log('Level | Blunders | Total | Rate   | Status');
console.log('------|----------|-------|--------|-------');
for (const b of blunders) {
  const pct = (b.rate * 100).toFixed(1).padStart(5) + '%';
  const extra = b.missedNames.length > 0 ? `  [${b.missedNames.join(', ')}]` : '';
  console.log(
    `L${b.level}    | ${String(b.blunders).padStart(8)} | ${String(b.total).padStart(5)} | ${pct} | ${b.pass ? 'PASS' : 'FAIL'}${extra}`
  );
}

const det = runDeterminism();
console.log('\n3. DETERMINISM & L6 vs evaluateMoves');
for (let lv = 4; lv <= 6; lv++) {
  const d = det.levelDet[lv];
  console.log(`L${lv} (5 runs x ${d.totalChecks} midgames): ${d.identicalCount}/${d.totalChecks} 100% identical -> ${d.pass ? 'PASS' : 'FAIL'}`);
}
console.log(`L6 vs evaluateMoves(6): ${det.evalAgree}/${det.evalTotal} agree -> ${det.evalPass ? 'PASS' : 'FAIL'}`);
for (const d of det.evalDetails) {
  console.log(`  ${d.name}: L6=col ${d.l6Col} (score ${d.l6Score}), eval=col ${d.evalCol} (score ${d.evalScore}) -> ${d.ok ? 'OK' : 'MISMATCH'}`);
}

console.log('\n4. LATENCY (Target: L1-L5 P95 <= 400ms, L6 P95 <= 1000ms)');
console.log('Level | Moves | Avg ms | P95 ms | Max ms | Status');
console.log('------|-------|--------|--------|--------|-------');
let latencyAllPass = true;
for (let lv = 1; lv <= 6; lv++) {
  const arr = latencyByLevel[lv];
  const avg = arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
  const p95 = percentile(arr, 95);
  const max = arr.length ? Math.max(...arr) : 0;
  const limit = lv <= 5 ? 400 : 1000;
  const pass = p95 <= limit;
  if (!pass) latencyAllPass = false;
  console.log(
    `L${lv}    | ${String(arr.length).padStart(5)} | ${avg.toFixed(1).padStart(6)} | ${p95.toFixed(1).padStart(6)} | ${max.toFixed(1).padStart(6)} | ${pass ? 'PASS' : 'FAIL'} (<= ${limit}ms)`
  );
}

const allPass =
  ladder.every(r => r.pass) &&
  blunders.every(b => b.pass) &&
  det.levelDet[4].pass &&
  det.levelDet[5].pass &&
  det.levelDet[6].pass &&
  det.evalPass &&
  latencyAllPass;

console.log('\n' + '='.repeat(78));
console.log(`OVERALL: ${allPass ? 'ALL PASS' : 'NEEDS TUNING'} (elapsed ${((performance.now() - tStart) / 1000).toFixed(1)}s)`);
process.exit(allPass ? 0 : 1);
