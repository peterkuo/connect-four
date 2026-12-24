import { mkdtempSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const MUTATIONS = [
  {
    id: 'M01',
    severity: 'P0',
    desc: 'Gravity landing row off-by-one (ROWS - 1 - h -> ROWS - h)',
    target: 'return ROWS - 1 - h;',
    replace: 'return ROWS - h;'
  },
  {
    id: 'M02',
    severity: 'P0',
    desc: 'getLegalColumns includes full columns (heights[c] < ROWS -> <= ROWS)',
    target: 'if (state.heights[c] < ROWS) cols.push(c);',
    replace: 'if (state.heights[c] <= ROWS) cols.push(c);'
  },
  {
    id: 'M03',
    severity: 'P0',
    desc: 'Allow moves after game finished',
    target: 'if (!state || state.finished) return false;',
    replace: 'if (!state) return false;'
  },
  {
    id: 'M04',
    severity: 'P0',
    desc: 'Remove diagonal down-left direction [1, -1]',
    target: '    [1, -1]   // diagonal down-left',
    replace: '    [0, 1]    // mutated duplicate'
  },
  {
    id: 'M05',
    severity: 'P0',
    desc: 'Remove diagonal down-right direction [1, 1]',
    target: '    [1, 1],   // diagonal down-right',
    replace: '    [0, 1],   // mutated duplicate'
  },
  {
    id: 'M06',
    severity: 'P0',
    desc: 'Remove vertical direction [1, 0]',
    target: '    [1, 0],   // vertical',
    replace: '    [0, 1],   // mutated duplicate'
  },
  {
    id: 'M07',
    severity: 'P0',
    desc: 'Win threshold changed from 4 to 5',
    target: 'if (line.length >= 4) {',
    replace: 'if (line.length >= 5) {'
  },
  {
    id: 'M08',
    severity: 'P0',
    desc: 'Draw threshold off-by-one (ply === CELLS -> ply === CELLS - 1)',
    target: 'const draw = winner === EMPTY && ply === CELLS;',
    replace: 'const draw = winner === EMPTY && ply === CELLS - 1;'
  },
  {
    id: 'M09',
    severity: 'P0',
    desc: 'Turn does not switch after move',
    target: 'turn: otherPlayer(player),',
    replace: 'turn: player,'
  },
  {
    id: 'M10',
    severity: 'P1',
    desc: 'Undo forgets to clear disc on board',
    target: 'board[last.row * COLS + last.col] = EMPTY;',
    replace: '// mutated: board not cleared'
  },
  {
    id: 'M11',
    severity: 'P1',
    desc: 'Undo forgets to decrement column height',
    target: 'heights[last.col] = heights[last.col] - 1;',
    replace: 'heights[last.col] = heights[last.col];'
  },
  {
    id: 'M12',
    severity: 'P1',
    desc: 'New branch fails to clear redoStack',
    target: 'redoStack: preserveRedo ? state.redoStack.slice(0, -1) : []',
    replace: 'redoStack: state.redoStack.slice()'
  }
];

const workDir = mkdtempSync(join(tmpdir(), 'c4-mutation-'));
let killed = 0;
const survived = [];

try {
  cpSync('engine.js', join(workDir, 'engine.js'));
  cpSync('ai.js', join(workDir, 'ai.js'));
  cpSync('pvp.js', join(workDir, 'pvp.js'));
  cpSync('tests', join(workDir, 'tests'), { recursive: true });

  const original = readFileSync(join(workDir, 'engine.js'), 'utf8');

  for (const m of MUTATIONS) {
    if (!original.includes(m.target)) {
      throw new Error(`Mutation ${m.id} target not found in engine.js: ${m.target}`);
    }
    const mutated = original.replace(m.target, m.replace);
    writeFileSync(join(workDir, 'engine.js'), mutated, 'utf8');

    let didKill = false;
    try {
      execFileSync(process.execPath, ['--test', 'tests/connect-four.test.mjs'], {
        cwd: workDir,
        stdio: 'pipe',
        timeout: 15000
      });
    } catch {
      didKill = true;
    }

    if (didKill) {
      killed++;
      console.log(`KILLED   [${m.id} ${m.severity}] ${m.desc}`);
    } else {
      survived.push(m);
      console.log(`SURVIVED [${m.id} ${m.severity}] ${m.desc}`);
    }
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

console.log(`\nMutation score: ${killed}/${MUTATIONS.length} KILLED (${Math.round((killed / MUTATIONS.length) * 100)}%)`);
if (survived.length > 0) {
  process.exit(1);
}
