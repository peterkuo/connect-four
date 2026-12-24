'use strict';

// 14 curated, 100% gravity-legal Connect Four studies across 3 categories:
//   - opening: Classic Openings (經典開局)
//   - tactic:  Tactical Traps & Forks (經典陷阱與雙殺)
//   - endgame: Forced-win Endgame Puzzles verified by ConnectFourAI (必勝殘局題)
// Every study & puzzle is verified in tests/connect-four.test.mjs.
const ConnectFourClassics = (() => {
  const GAMES = [
    // =========================================================================
    // Classic Openings (經典開局)
    // =========================================================================
    {
      id: 'center_control',
      cat: 'opening',
      title: {
        en: 'Center Control (D-Column Dominance)',
        'zh-TW': '中央 D 欄主控（經典主線）',
        'zh-CN': '中央 D 列主控（经典主线）',
        ja: '中央 D 列支配（定跡メインライン）'
      },
      note: {
        en: 'Starting in column D maximizes horizontal and diagonal connections. Red builds central height and odd-row threats.',
        'zh-TW': '先手搶佔 D 欄能最大化橫向與斜向連線潛力，紅方透過中央高度建立奇數列威脅。',
        'zh-CN': '先手抢占 D 列能最大化横向与斜向连线潜力，红方通过中央高度建立奇数行威胁。'
      },
      moves: [3, 3, 3, 3, 3, 2, 4, 2, 2, 4, 4, 1, 5, 3]
    },
    {
      id: 'wing_counterplay',
      cat: 'opening',
      title: {
        en: 'Wing Counterplay (C / E Flanks)',
        'zh-TW': '側翼反擊開局（C / E 翼爭奪）',
        'zh-CN': '侧翼反击开局（C / E 翼争夺）',
        ja: '両翼カウンター（C / E 列攻防）'
      },
      note: {
        en: 'Yellow contests columns C and E early to challenge Red’s diagonals while keeping symmetry in the center.',
        'zh-TW': '黃方果斷以 C、E 兩翼牽制紅方斜線，在中央與側翼之間維持節奏平衡。',
        'zh-CN': '黄方果断以 C、E 两翼牵制红方斜线，在中央与侧翼之间维持节奏平衡。'
      },
      moves: [3, 2, 3, 4, 2, 3, 4, 3, 2, 2, 4, 4, 3, 3]
    },
    {
      id: 'symmetric_trap',
      cat: 'opening',
      title: {
        en: 'Symmetric Opening Trap',
        'zh-TW': '對稱開局陷阱',
        'zh-CN': '对称开局陷阱',
        ja: '対称形の落とし穴'
      },
      note: {
        en: 'Overextending on the wings without securing the center allows Yellow to punish with a decisive counter-strike.',
        'zh-TW': '若忽略中央支撐而過早展開側翼，黃方能趁勢反客為主，一舉完成四連必殺。',
        'zh-CN': '若忽略中央支撑而过早展开侧翼，黄方能趁势反客为主，一举完成四连必杀。'
      },
      moves: [3, 2, 4, 4, 2, 5, 1, 0, 3, 3, 2, 2]
    },
    {
      id: 'knight_offset',
      cat: 'opening',
      title: {
        en: 'Off-Center Wing Opening',
        'zh-TW': '偏翼斜攻開局（C 欄先手）',
        'zh-CN': '偏翼斜攻开局（C 列先手）',
        ja: 'C 列先手と中央反撃'
      },
      note: {
        en: 'Opening on C instead of D invites an immediate D-column reply; the battle shifts to diagonal timing.',
        'zh-TW': '首步落子 C 欄讓出中線，黃方隨即搶佔 D 欄反制，雙方展開激烈的斜線節奏戰。',
        'zh-CN': '首步落子 C 列让出中线，黄方随即抢占 D 列反制，双方展开激烈的斜线节奏战。'
      },
      moves: [2, 3, 4, 3, 3, 3, 2, 4, 4, 2, 5, 1, 3, 3]
    },

    // =========================================================================
    // Tactical Traps (經典陷阱與雙殺)
    // =========================================================================
    {
      id: 'seven_trap',
      cat: 'tactic',
      title: {
        en: 'The Seven-Trap (7-Shape Double Threat)',
        'zh-TW': '7 字雙活三必勝（Seven-Trap）',
        'zh-CN': '7 字双活三必胜（Seven-Trap）',
        ja: '7 の字トラップ（両睨み必勝形）'
      },
      note: {
        en: 'Connect Four’s most iconic formation: shaping a “7” with a horizontal and diagonal line creates two simultaneous threats.',
        'zh-TW': '四子棋最經典的殺招：用橫線與斜線組出「7」字骨架，製造兩處同時成立的必勝威脅。',
        'zh-CN': '四子棋最经典的杀招：用横线与斜线组出“7”字骨架，制造两处同时成立的必胜威胁。'
      },
      moves: [3, 2, 3, 2, 2, 3, 4, 4, 4, 1, 4, 5, 1, 5, 1]
    },
    {
      id: 'double_threat_fork',
      cat: 'tactic',
      title: {
        en: 'Bottom-Row Open-Three Fork',
        'zh-TW': '底線雙活三陷阱',
        'zh-CN': '底线双活三陷阱',
        ja: '最下段の両端オープン三連'
      },
      note: {
        en: 'Leaving the center bottom row uncontested lets Red connect C1–D1–E1, threatening both B1 and F1 at once!',
        'zh-TW': '若放任紅方在底線連成 C1–D1–E1，紅方將同時威脅 B1 與 F1 兩端，防不勝防！',
        'zh-CN': '若放任红方在底线连成 C1–D1–E1，红方将同时威胁 B1 与 F1 两端，防不胜防！'
      },
      moves: [3, 0, 2, 6, 4, 1, 5]
    },
    {
      id: 'odd_even_parity',
      cat: 'tactic',
      title: {
        en: 'Odd / Even Row Parity Fork',
        'zh-TW': '奇偶列搶先手（Parity Fork）',
        'zh-CN': '奇偶行抢先手（Parity Fork）',
        ja: '奇偶パリティと先手奪取'
      },
      note: {
        en: 'Red (first player) targets odd rows from the bottom (rows 1, 3, 5) to win the Zugzwang race and force a clean finish.',
        'zh-TW': '先手紅方鎖定由下數來的奇數列（第 1、3、5 列）建立威脅，掌握奇偶節奏強行奪勝。',
        'zh-CN': '先手红方锁定由下数来的奇数行（第 1、3、5 行）建立威胁，掌握奇偶节奏强行夺胜。'
      },
      moves: [3, 3, 2, 2, 4, 4, 3, 2, 4, 3, 1]
    },
    {
      id: 'baseinverse_claim',
      cat: 'tactic',
      title: {
        en: 'Baseinverse & Claimeven',
        'zh-TW': '奇偶配對與基底反制（Baseinverse）',
        'zh-CN': '奇偶配对与基底反制（Baseinverse）',
        ja: 'ベースインバースと偶数列支配'
      },
      note: {
        en: 'Victor Allis’s classic theorem in action: breaking even-row pairing with dual playable base threats.',
        'zh-TW': '四子棋大師 Victor Allis 經典理論：利用兩處可立即落子的基底威脅打破對手的偶數列配對防守。',
        'zh-CN': '四子棋大师 Victor Allis 经典理论：利用两处可立即落子的基底威胁打破对手的偶数行配对防守。'
      },
      moves: [3, 3, 2, 4, 3, 2, 4, 3, 2, 4, 5, 1, 3, 3, 2]
    },
    {
      id: 'stacked_vertical_trap',
      cat: 'tactic',
      title: {
        en: 'Stacked Vertical Double-Threat',
        'zh-TW': '上下雙威脅疊殺',
        'zh-CN': '上下双威胁叠杀',
        ja: '縦二段の重ね脅威トラップ'
      },
      note: {
        en: 'Stacking two winning squares directly on top of each other forces the opponent to hand over the upper square.',
        'zh-TW': '在同一欄上下相鄰兩格同時製造威脅：對手被迫擋住下格後，立刻把上格必勝點雙手奉上。',
        'zh-CN': '在同一列上下相邻两格同时制造威胁：对手被迫挡住下格后，立刻把上格必胜点双手奉上。'
      },
      moves: [3, 0, 3, 6, 2, 1, 4, 5, 2, 2, 4, 4, 3, 3, 5]
    },

    // =========================================================================
    // Endgame Puzzles (必勝殘局題 — verified by Bitboard ConnectFourAI)
    // =========================================================================
    {
      id: 'end_win3_fork',
      cat: 'endgame',
      title: {
        en: 'Endgame #1: Open-Three Fork (Win in 3)',
        'zh-TW': '殘局 #1：底線雙殺（3 步必勝）',
        'zh-CN': '残局 #1：底线双杀（3 步必胜）',
        ja: '終盤 #1：底辺フォーク（3手必勝）'
      },
      note: {
        en: 'Red to move: drop in E to form an unstoppable open three and win in 3 plies!',
        'zh-TW': '紅先：落子 E 欄形成底線雙活三，3 步必勝！',
        'zh-CN': '红先：落子 E 列形成底线双活三，3 步必胜！'
      },
      startBoard: '...................................Y.RR..Y',
      startTurn: 1,
      moves: [4, 1, 5]
    },
    {
      id: 'end_win3_wing',
      cat: 'endgame',
      title: {
        en: 'Endgame #2: Wing Fork Finish (Win in 3)',
        'zh-TW': '殘局 #2：側翼雙線迫殺（3 步必勝）',
        'zh-CN': '残局 #2：侧翼双线迫杀（3 步必胜）',
        ja: '終盤 #2：両翼フォーク（3手必勝）'
      },
      note: {
        en: 'Red to move: play E to threaten both C and G simultaneously for a forced win in 3 plies.',
        'zh-TW': '紅先：精準落子 E 欄同時製造 C、G 兩側威脅，3 步強行取勝。',
        'zh-CN': '红先：精准落子 E 列同时制造 C、G 两侧威胁，3 步强行取胜。'
      },
      startBoard: '.............................Y.R.R.YRYYYRR',
      startTurn: 1,
      moves: [4, 2, 6]
    },
    {
      id: 'end_win5_center',
      cat: 'endgame',
      title: {
        en: 'Endgame #3: Center Squeeze (Win in 5)',
        'zh-TW': '殘局 #3：中央迫殺（5 步必勝）',
        'zh-CN': '残局 #3：中央迫杀（5 步必胜）',
        ja: '終盤 #3：中央スクイーズ（5手必勝）'
      },
      note: {
        en: 'Red to move: column D is the fastest forcing line, squeezing Yellow into a 5-ply mate.',
        'zh-TW': '紅先：搶下 D 欄展開強制連攻，迫使黃方陷入無法兼顧的 5 步必勝局。',
        'zh-CN': '红先：抢下 D 列展开强制连攻，迫使黄方陷入无法兼顾的 5 步必胜局。'
      },
      startBoard: '.......................R.R....YRY...YYRRY.',
      startTurn: 1,
      moves: [3, 3, 1, 1, 1]
    },
    {
      id: 'end_win5_yellow',
      cat: 'endgame',
      title: {
        en: 'Endgame #4: Only-Move Counter (Win in 5)',
        'zh-TW': '殘局 #4：唯一解反殺（5 步必勝）',
        'zh-CN': '残局 #4：唯一解反杀（5 步必胜）',
        ja: '終盤 #4：唯一手の逆転（5手必勝）'
      },
      note: {
        en: 'Yellow to move: every other column loses immediately! Only C saves the game and forces a win in 5 plies.',
        'zh-TW': '黃先：其他各欄都會立刻落敗！唯有落子 C 欄能化險為夷並反殺 5 步必勝。',
        'zh-CN': '黄先：其他各列都会立刻落败！唯有落子 C 列能化险为夷并反杀 5 步必胜。'
      },
      startBoard: '............R.RY..RR.YR..YY.YY..RR.RYYRRY.',
      startTurn: 2,
      moves: [2, 3, 2, 3, 2]
    },
    {
      id: 'end_win7_master',
      cat: 'endgame',
      title: {
        en: 'Endgame #5: Grandmaster Sequence (Win in 7)',
        'zh-TW': '殘局 #5：大師七步連殺（7 步必勝）',
        'zh-CN': '残局 #5：大师七步连杀（7 步必胜）',
        ja: '終盤 #5：グランドマスターの7手詰め'
      },
      note: {
        en: 'Yellow to move: only column G blocks Red’s threat while launching a forcing 7-ply winning combination!',
        'zh-TW': '黃先：唯一解 G 欄！先擋住紅方殺招，隨即接管全盤節奏，7 步強制必勝。',
        'zh-CN': '黄先：唯一解 G 列！先挡住红方杀招，随即接管全盘节奏，7 步强制必胜。'
      },
      startBoard: '...........R..Y...Y..R...Y.RRY.YRRRRYRYYYR',
      startTurn: 2,
      moves: [6, 2, 3, 3, 2, 1, 1]
    }
  ];

  function boardFromStr(str) {
    if (typeof str !== 'string' || str.length !== 42) return null;
    const b = new Array(42);
    for (let i = 0; i < 42; i++) {
      const ch = str[i];
      if (ch === 'R' || ch === '1') b[i] = 1;
      else if (ch === 'Y' || ch === '2') b[i] = 2;
      else if (ch === '.' || ch === '0') b[i] = 0;
      else return null;
    }
    return b;
  }

  function boardToStr(board) {
    let s = '';
    for (let i = 0; i < 42; i++) {
      s += board[i] === 1 ? 'R' : board[i] === 2 ? 'Y' : '.';
    }
    return s;
  }

  function getTitle(game, lang) {
    return (game.title && (game.title[lang] || game.title.en)) || game.id;
  }

  function getNote(game, lang) {
    return (game.note && (game.note[lang] || game.note.en)) || '';
  }

  return {
    GAMES,
    boardFromStr,
    boardToStr,
    getTitle,
    getNote
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ConnectFourClassics;
}
