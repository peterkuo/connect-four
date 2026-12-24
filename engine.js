'use strict';

// Pure, deterministic Connect Four rules engine (7 columns x 6 rows).
const ConnectFourEngine = (() => {
  const ROWS = 6;
  const COLS = 7;
  const CELLS = ROWS * COLS;
  const EMPTY = 0;
  const RED = 1;
  const YELLOW = 2;
  const DIRECTIONS = [
    [0, 1],   // horizontal
    [1, 0],   // vertical
    [1, 1],   // diagonal down-right
    [1, -1]   // diagonal down-left
  ];

  function createInitialState() {
    return {
      board: new Array(CELLS).fill(EMPTY),
      heights: new Array(COLS).fill(0),
      turn: RED,
      ply: 0,
      winner: EMPTY,
      winCells: [],
      draw: false,
      finished: false,
      lastMove: null,
      history: [],
      redoStack: []
    };
  }

  function cloneState(state) {
    return {
      board: state.board.slice(),
      heights: state.heights.slice(),
      turn: state.turn,
      ply: state.ply,
      winner: state.winner,
      winCells: state.winCells.map(c => [c[0], c[1]]),
      draw: state.draw,
      finished: state.finished,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      history: state.history.map(m => ({ ...m })),
      redoStack: state.redoStack.map(m => ({ ...m }))
    };
  }

  function otherPlayer(player) {
    return player === RED ? YELLOW : RED;
  }

  function getLandingRow(state, col) {
    if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
    const h = state.heights[col];
    if (h < 0 || h >= ROWS) return -1;
    return ROWS - 1 - h;
  }

  function isLegalColumn(state, col) {
    if (!state || state.finished) return false;
    return getLandingRow(state, col) >= 0;
  }

  function getLegalColumns(state) {
    if (!state || state.finished) return [];
    const cols = [];
    for (let c = 0; c < COLS; c++) {
      if (state.heights[c] < ROWS) cols.push(c);
    }
    return cols;
  }

  function findWinningCells(board, row, col, player) {
    if (player !== RED && player !== YELLOW) return [];
    for (let d = 0; d < DIRECTIONS.length; d++) {
      const dr = DIRECTIONS[d][0];
      const dc = DIRECTIONS[d][1];
      const line = [[row, col]];

      let r = row - dr;
      let c = col - dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === player) {
        line.unshift([r, c]);
        r -= dr;
        c -= dc;
      }

      r = row + dr;
      c = col + dc;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === player) {
        line.push([r, c]);
        r += dr;
        c += dc;
      }

      if (line.length >= 4) {
        // Return a 4-cell contiguous slice containing (row, col).
        let anchor = 0;
        for (let i = 0; i < line.length; i++) {
          if (line[i][0] === row && line[i][1] === col) {
            anchor = i;
            break;
          }
        }
        const start = Math.max(0, Math.min(anchor, line.length - 4));
        return line.slice(start, start + 4);
      }
    }
    return [];
  }

  function checkBoardWinner(board) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r * COLS + c];
        if (p === EMPTY) continue;
        for (let d = 0; d < DIRECTIONS.length; d++) {
          const dr = DIRECTIONS[d][0];
          const dc = DIRECTIONS[d][1];
          const r3 = r + dr * 3;
          const c3 = c + dc * 3;
          if (r3 < 0 || r3 >= ROWS || c3 < 0 || c3 >= COLS) continue;
          if (
            board[(r + dr) * COLS + (c + dc)] === p &&
            board[(r + dr * 2) * COLS + (c + dc * 2)] === p &&
            board[r3 * COLS + c3] === p
          ) {
            return {
              winner: p,
              winCells: [
                [r, c],
                [r + dr, c + dc],
                [r + dr * 2, c + dc * 2],
                [r3, c3]
              ]
            };
          }
        }
      }
    }
    return { winner: EMPTY, winCells: [] };
  }

  function applyMoveInternal(state, col, preserveRedo) {
    if (!isLegalColumn(state, col)) return null;
    const row = ROWS - 1 - state.heights[col];
    const player = state.turn;
    const board = state.board.slice();
    const heights = state.heights.slice();
    board[row * COLS + col] = player;
    heights[col] = heights[col] + 1;

    const ply = state.ply + 1;
    const winCells = findWinningCells(board, row, col, player);
    const winner = winCells.length === 4 ? player : EMPTY;
    const draw = winner === EMPTY && ply === CELLS;
    const finished = winner !== EMPTY || draw;
    const move = { row, col, player };
    const history = state.history.slice();
    history.push(move);

    return {
      board,
      heights,
      turn: otherPlayer(player),
      ply,
      winner,
      winCells,
      draw,
      finished,
      lastMove: move,
      history,
      redoStack: preserveRedo ? state.redoStack.slice(0, -1) : []
    };
  }

  function applyMove(state, col) {
    return applyMoveInternal(state, col, false);
  }

  function undoMove(state) {
    if (!state || state.history.length === 0) return null;
    const history = state.history.slice();
    const last = history.pop();
    const board = state.board.slice();
    const heights = state.heights.slice();
    board[last.row * COLS + last.col] = EMPTY;
    heights[last.col] = heights[last.col] - 1;
    const redoStack = state.redoStack.slice();
    redoStack.push(last);

    return {
      board,
      heights,
      turn: last.player,
      ply: state.ply - 1,
      winner: EMPTY,
      winCells: [],
      draw: false,
      finished: false,
      lastMove: history.length > 0 ? { ...history[history.length - 1] } : null,
      history,
      redoStack
    };
  }

  function redoMove(state) {
    if (!state || state.redoStack.length === 0) return null;
    const next = state.redoStack[state.redoStack.length - 1];
    return applyMoveInternal(state, next.col, true);
  }

  function positionKey(state) {
    return state.board.join('') + ':' + state.turn;
  }

  function mirrorState(state) {
    const board = new Array(CELLS).fill(EMPTY);
    const heights = new Array(COLS).fill(0);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        board[r * COLS + (COLS - 1 - c)] = state.board[r * COLS + c];
      }
    }
    for (let c = 0; c < COLS; c++) {
      heights[COLS - 1 - c] = state.heights[c];
    }
    const winCells = state.winCells.map(([r, c]) => [r, COLS - 1 - c]);
    const history = state.history.map(m => ({ row: m.row, col: COLS - 1 - m.col, player: m.player }));
    const redoStack = state.redoStack.map(m => ({ row: m.row, col: COLS - 1 - m.col, player: m.player }));
    const lastMove = state.lastMove
      ? { row: state.lastMove.row, col: COLS - 1 - state.lastMove.col, player: state.lastMove.player }
      : null;

    return {
      board,
      heights,
      turn: state.turn,
      ply: state.ply,
      winner: state.winner,
      winCells,
      draw: state.draw,
      finished: state.finished,
      lastMove,
      history,
      redoStack
    };
  }

  function isGravityValid(board) {
    if (!Array.isArray(board) || board.length !== CELLS) return false;
    for (let c = 0; c < COLS; c++) {
      let seenEmpty = false;
      for (let r = ROWS - 1; r >= 0; r--) {
        const v = board[r * COLS + c];
        if (v !== EMPTY && v !== RED && v !== YELLOW) return false;
        if (v === EMPTY) {
          seenEmpty = true;
        } else if (seenEmpty) {
          return false; // floating disc above empty cell
        }
      }
    }
    return true;
  }

  function loadCustomPosition(board, turn = RED) {
    if (!isGravityValid(board)) {
      return { ok: false, reason: 'gravity' };
    }
    if (turn !== RED && turn !== YELLOW) {
      return { ok: false, reason: 'turn' };
    }
    const copy = board.slice();
    const heights = new Array(COLS).fill(0);
    let ply = 0;
    for (let c = 0; c < COLS; c++) {
      let h = 0;
      for (let r = ROWS - 1; r >= 0; r--) {
        if (copy[r * COLS + c] !== EMPTY) {
          h++;
          ply++;
        } else {
          break;
        }
      }
      heights[c] = h;
    }
    const { winner, winCells } = checkBoardWinner(copy);
    const draw = winner === EMPTY && ply === CELLS;
    const finished = winner !== EMPTY || draw;
    return {
      ok: true,
      state: {
        board: copy,
        heights,
        turn,
        ply,
        winner,
        winCells,
        draw,
        finished,
        lastMove: null,
        history: [],
        redoStack: []
      }
    };
  }

  function replayMoves(cols) {
    if (!Array.isArray(cols)) return null;
    let state = createInitialState();
    for (let i = 0; i < cols.length; i++) {
      state = applyMove(state, cols[i]);
      if (!state) return null;
    }
    return state;
  }

  const ASSIST_MODES = ['off', 'both', 'red', 'yellow'];

  function normalizeAssistMode(value) {
    return ASSIST_MODES.includes(value) ? value : 'off';
  }

  function isAssistAllowed(assistMode, opts) {
    const o = opts || {};
    if (o.mode === 'ai' || o.mode === 'study') return true;
    if (o.mode === 'setup') return false;
    const m = normalizeAssistMode(assistMode);
    if (m === 'off') return false;
    if (o.mode === 'local') {
      if (m === 'both') return true;
      if (m === 'red') return o.turn === RED;
      if (m === 'yellow') return o.turn === YELLOW;
      return false;
    }
    if (o.mode === 'online') {
      if (o.isSpectator) return false;
      if (o.localColor !== RED && o.localColor !== YELLOW) return false;
      if (m === 'both') return true;
      if (m === 'red') return o.localColor === RED;
      if (m === 'yellow') return o.localColor === YELLOW;
      return false;
    }
    return false;
  }

  function parseBoardString(str) {
    if (typeof str !== 'string' || str.length !== CELLS) return null;
    const board = new Array(CELLS);
    let redCount = 0;
    let yellowCount = 0;
    for (let i = 0; i < CELLS; i++) {
      const ch = str[i];
      if (ch === '.' || ch === '0') {
        board[i] = EMPTY;
      } else if (ch === 'R' || ch === 'r' || ch === '1') {
        board[i] = RED;
        redCount++;
      } else if (ch === 'Y' || ch === 'y' || ch === '2') {
        board[i] = YELLOW;
        yellowCount++;
      } else {
        return null;
      }
    }
    return { board, redCount, yellowCount };
  }

  function parseNotationInput(raw) {
    if (typeof raw !== 'string') return { ok: false, reason: 'empty' };
    const trimmed = raw.trim();
    if (!trimmed) return { ok: false, reason: 'empty' };

    // 1. Share URL or query string (?pos=... / ?moves=...)
    if (/^https?:\/\//i.test(trimmed) || /(?:^|[?&])(?:pos|moves)=/i.test(trimmed)) {
      let params = null;
      try {
        const u = /^https?:\/\//i.test(trimmed)
          ? new URL(trimmed)
          : new URL(trimmed.startsWith('?') ? 'https://x.invalid/' + trimmed : 'https://x.invalid/?' + trimmed);
        params = u.searchParams;
      } catch {
        return { ok: false, reason: 'invalidUrl' };
      }
      const posParam = params.get('pos');
      const movesParam = params.get('moves');
      if (posParam !== null) {
        const parsed = parseBoardString(posParam.trim());
        if (!parsed) return { ok: false, reason: 'invalidPosition' };
        const turnParam = (params.get('turn') || '').trim().toLowerCase();
        const turn = turnParam === 'y' || turnParam === '2'
          ? YELLOW
          : (turnParam === 'r' || turnParam === '1'
            ? RED
            : (parsed.redCount > parsed.yellowCount ? YELLOW : RED));
        const loaded = loadCustomPosition(parsed.board, turn);
        if (!loaded.ok) return { ok: false, reason: loaded.reason };
        return { ok: true, kind: 'position', state: loaded.state };
      }
      if (movesParam !== null) {
        const seq = movesParam.trim();
        if (!/^[1-7]{1,42}$/.test(seq)) return { ok: false, reason: 'invalidMoves' };
        const cols = seq.split('').map(ch => Number(ch) - 1);
        const replayed = replayMoves(cols);
        if (!replayed) return { ok: false, reason: 'illegalMove' };
        return { ok: true, kind: 'moves', state: replayed, cols };
      }
      return { ok: false, reason: 'invalidUrl' };
    }

    // 2. 42-char gravity-valid position string (optionally preceded by a title line or followed by turn r/y)
    const lines = trimmed.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    for (const line of lines) {
      const m = line.match(/^([.RY012]{42})(?:[\s:]+([ryRY12]))?$/);
      if (m && /[.RY0]/i.test(m[1])) {
        const parsed = parseBoardString(m[1]);
        if (!parsed) return { ok: false, reason: 'invalidPosition' };
        const tChar = (m[2] || '').toLowerCase();
        const turn = tChar === 'y' || tChar === '2'
          ? YELLOW
          : (tChar === 'r' || tChar === '1'
            ? RED
            : (parsed.redCount > parsed.yellowCount ? YELLOW : RED));
        const loaded = loadCustomPosition(parsed.board, turn);
        if (!loaded.ok) return { ok: false, reason: loaded.reason };
        return { ok: true, kind: 'position', state: loaded.state };
      }
    }
    const compactBoard = trimmed.replace(/\s+/g, '');
    if (compactBoard.length === CELLS && /^[.RY012]{42}$/i.test(compactBoard) && /[.RY0]/i.test(compactBoard)) {
      const parsed = parseBoardString(compactBoard);
      if (!parsed) return { ok: false, reason: 'invalidPosition' };
      const turn = parsed.redCount > parsed.yellowCount ? YELLOW : RED;
      const loaded = loadCustomPosition(parsed.board, turn);
      if (!loaded.ok) return { ok: false, reason: loaded.reason };
      return { ok: true, kind: 'position', state: loaded.state };
    }

    // 3. Algebraic move list (e.g. "1. D1 D2  2. C1 E1" or "1. D1 2. D2" or buildNotationText() output)
    let moveLines = lines.slice();
    // Drop optional header line from buildNotationText() like "Connect Four (4)" if subsequent lines have moves
    if (moveLines.length > 1 && /\(\d+\)\s*$/.test(moveLines[0]) && !/\b[A-Ga-g][1-6]\b/.test(moveLines[0])) {
      moveLines.shift();
    }
    // Drop optional trailing bracketed column summary like "[4435]" when algebraic moves are present
    if (moveLines.length > 1 && /^\[\s*[1-7\s,]+\s*\]$/.test(moveLines[moveLines.length - 1])) {
      moveLines.pop();
    }
    const joined = moveLines.join(' ');
    if (/[A-Ga-g][1-6]/.test(joined)) {
      const cleaned = joined
        .replace(/(?:^|\s)\d+\.(?=\s|$)/g, ' ')
        .replace(/,/g, ' ')
        .trim();
      const tokens = cleaned ? cleaned.split(/\s+/) : [];
      if (tokens.length === 0 || tokens.length > CELLS) return { ok: false, reason: 'invalidMoves' };
      let cur = createInitialState();
      const cols = [];
      for (const tok of tokens) {
        const m = tok.match(/^([A-Ga-g])([1-6])$/);
        if (!m) return { ok: false, reason: 'invalidToken' };
        const col = m[1].toUpperCase().charCodeAt(0) - 65;
        const rowNum = Number(m[2]);
        const expectedRow = ROWS - rowNum;
        if (getLandingRow(cur, col) !== expectedRow) {
          return { ok: false, reason: 'invalidCoord' };
        }
        cur = applyMove(cur, col);
        if (!cur) return { ok: false, reason: 'illegalMove' };
        cols.push(col);
      }
      return { ok: true, kind: 'moves', state: cur, cols };
    }

    // 4. Column-digit sequence (e.g. "4435", "4 4 3 5", "[4435]")
    const digitsOnly = trimmed.replace(/^\[|\]$/g, '').replace(/[\s,]+/g, '');
    if (/^[1-7]{1,42}$/.test(digitsOnly)) {
      const cols = digitsOnly.split('').map(ch => Number(ch) - 1);
      const replayed = replayMoves(cols);
      if (!replayed) return { ok: false, reason: 'illegalMove' };
      return { ok: true, kind: 'moves', state: replayed, cols };
    }

    return { ok: false, reason: 'invalidFormat' };
  }

  return {
    ROWS,
    COLS,
    CELLS,
    EMPTY,
    RED,
    YELLOW,
    DIRECTIONS,
    ASSIST_MODES,
    createInitialState,
    cloneState,
    otherPlayer,
    getLandingRow,
    isLegalColumn,
    getLegalColumns,
    findWinningCells,
    checkBoardWinner,
    applyMove,
    undoMove,
    redoMove,
    positionKey,
    mirrorState,
    isGravityValid,
    loadCustomPosition,
    replayMoves,
    normalizeAssistMode,
    isAssistAllowed,
    parseNotationInput
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ConnectFourEngine;
}
