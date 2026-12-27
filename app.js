'use strict';

// Shared work-in-progress counter read by site.js canApplyUpdate().
let count = 0;

(() => {
  const E = ConnectFourEngine;
  const AI = ConnectFourAI;
  const Classics = ConnectFourClassics;
  const P2P = ConnectFourP2P;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const COL_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const el = id => document.getElementById(id);
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    }
    return node;
  };

  // Language & webapp-kit setup
  const storageKey = 'connect-four.language';
  const prefsKey = 'connect-four.prefs';
  const PREFS_SCHEMA = 1;
  const levelKey = 'connect-four.aiLevel';
  const evalProfileKey = 'connect-four.evalProfile';
  const language = el('language');
  const levelSelect = el('levelSelect');
  const evalStrengthSelect = el('evalStrengthSelect');
  const helpDialog = el('helpDialog');
  const modeDialog = el('modeDialog');
  const studyDialog = el('studyDialog');
  const shareDialog = el('shareDialog');
  const qrDialog = el('qrDialog');
  const pvpDialog = el('pvpDialog');
  const errorBanner = el('errorBanner');
  const appToast = el('appToast');

  function safeReload() {
    try { history.go(0); } catch {
      try { location.assign(location.href); } catch {}
    }
  }

  function showErrorBanner() {
    if (errorBanner) errorBanner.hidden = false;
  }

  function isBenignGlobalError(msg) {
    const text = String(msg || '');
    return /ResizeObserver loop|Script error\.?$/i.test(text);
  }

  window.addEventListener('error', ev => {
    if (isBenignGlobalError(ev?.message)) return;
    showErrorBanner();
  });
  window.addEventListener('unhandledrejection', ev => {
    const reason = ev?.reason;
    const text = reason && typeof reason === 'object' ? reason.message : String(reason || '');
    if (isBenignGlobalError(text)) return;
    showErrorBanner();
  });

  if (el('errorResetBtn')) {
    el('errorResetBtn').onclick = () => {
      try { localStorage.removeItem(prefsKey); } catch {}
      try { localStorage.removeItem(storageKey); } catch {}
      try { localStorage.removeItem(levelKey); } catch {}
      try { localStorage.removeItem(evalProfileKey); } catch {}
      safeReload();
    };
  }
  if (el('errorReloadBtn')) el('errorReloadBtn').onclick = safeReload;
  if (el('errorDismissBtn')) el('errorDismissBtn').onclick = () => { if (errorBanner) errorBanner.hidden = true; };

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(storageKey)); } catch {}
  el('version').textContent = RELEASE;
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }
  function T(key) {
    return messages[currentLang()]?.[key] || messages.en[key] || key;
  }

  function loadPrefs() {
    const defaults = { schemaVersion: PREFS_SCHEMA, aiLevel: 4, evalProfile: 'deep', bgTheme: 'warm', bgCustom: '#f4f1e8' };
    try {
      const raw = localStorage.getItem(prefsKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.schemaVersion === PREFS_SCHEMA) {
          const lv = Number(parsed.aiLevel);
          const prof = parsed.evalProfile;
          const bt = typeof parsed.bgTheme === 'string' ? parsed.bgTheme : 'warm';
          const bc = /^#[0-9a-f]{6}$/i.test(String(parsed.bgCustom || '')) ? parsed.bgCustom : '#f4f1e8';
          return {
            schemaVersion: PREFS_SCHEMA,
            aiLevel: Number.isInteger(lv) && lv >= 1 && lv <= 6 ? lv : defaults.aiLevel,
            evalProfile: (prof === 'fast' || prof === 'deep' || prof === 'ultra') ? prof : defaults.evalProfile,
            bgTheme: ['warm','parchment','sage','slate','walnut','charcoal','custom'].includes(bt) ? bt : 'warm',
            bgCustom: bc
          };
        }
      }
    } catch { /* Corrupt JSON or restricted storage falls back cleanly. */ }
    // Migrate legacy individual keys if present.
    try {
      const legacyLv = Number(localStorage.getItem(levelKey));
      if (Number.isInteger(legacyLv) && legacyLv >= 1 && legacyLv <= 6) defaults.aiLevel = legacyLv;
    } catch {}
    try {
      const legacyProf = localStorage.getItem(evalProfileKey);
      if (legacyProf === 'fast' || legacyProf === 'deep' || legacyProf === 'ultra') defaults.evalProfile = legacyProf;
    } catch {}
    return defaults;
  }

  function savePrefs() {
    try {
      localStorage.setItem(prefsKey, JSON.stringify({
        schemaVersion: PREFS_SCHEMA,
        aiLevel,
        evalProfile,
        bgTheme,
        bgCustom
      }));
    } catch {}
  }

  // App state
  let mode = 'ai'; // 'ai' | 'local' | 'online' | 'study' | 'setup'
  const prefs = loadPrefs();
  let aiLevel = prefs.aiLevel;
  let evalProfile = prefs.evalProfile; // 'fast' | 'deep' | 'ultra'
  let bgTheme = prefs.bgTheme;
  let bgCustom = prefs.bgCustom;
  levelSelect.value = String(aiLevel);
  evalStrengthSelect.value = evalProfile;

  // R163 eye-care background presets & WCAG luminance derivation
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', btn: '#e7e2d5', btnActive: '#dcd5c4', ink: '#2c2a26', muted: '#5d564c', line: '#d6cfc0', accent: '#38574a', accentInk: '#ffffff', red: '#c93832', redBtn: '#b82f29', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', btn: '#d5cebe', btnActive: '#cac1af', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', red: '#b22e28', redBtn: '#9f2822', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', btn: '#c8d6c9', btnActive: '#bacbbb', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', red: '#b02e28', redBtn: '#9c2721', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', btn: '#c8d2dc', btnActive: '#bac6d2', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', red: '#b02e28', redBtn: '#9c2721', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', btn: '#3a332b', btnActive: '#463e34', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', red: '#f28b82', redBtn: '#c94a42', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', btn: '#2a312e', btnActive: '#343d39', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', red: '#f28b82', redBtn: '#c94a42', dark: true }
  };
  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgbToHex(r, g, b) {
    const c = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
    return '#' + c(r) + c(g) + c(b);
  }
  function relLum([r, g, b]) {
    const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    const sh = d => rgbToHex(rgb[0] + d, rgb[1] + d, rgb[2] + d);
    return {
      bg: rgbToHex(...rgb),
      surface: sh(dark ? 14 : 11),
      btn: sh(dark ? 26 : -14),
      btnActive: sh(dark ? 36 : -26),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      line: sh(dark ? 44 : -32),
      accent: dark ? '#7cb396' : '#2f5242',
      accentInk: dark ? '#101814' : '#ffffff',
      red: dark ? '#f28b82' : '#b82f29',
      redBtn: dark ? '#c94a42' : '#b82f29',
      dark
    };
  }
  function applyBgTheme(key, customHex) {
    const p = key === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[key] || BG_PRESETS.warm);
    const rs = document.documentElement.style;
    rs.setProperty('--bg', p.bg);
    rs.setProperty('--surface', p.surface);
    rs.setProperty('--btn', p.btn);
    rs.setProperty('--btn-active', p.btnActive);
    rs.setProperty('--ink', p.ink);
    rs.setProperty('--muted', p.muted);
    rs.setProperty('--line', p.line);
    rs.setProperty('--accent', p.accent);
    rs.setProperty('--accent-ink', p.accentInk);
    rs.setProperty('--red', p.red);
    rs.setProperty('--red-btn', p.redBtn);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    const picker = el('bgColorPicker');
    if (picker) picker.value = key === 'custom' ? p.bg : (BG_PRESETS[key]?.bg || '#f4f1e8');
    document.querySelectorAll('.bg-swatch').forEach(btn => {
      btn.setAttribute('aria-checked', String(btn.dataset.bgTheme === key));
    });
  }
  applyBgTheme(bgTheme, bgCustom);
  document.querySelectorAll('.bg-swatch').forEach(btn => {
    btn.onclick = () => {
      bgTheme = btn.dataset.bgTheme || 'warm';
      applyBgTheme(bgTheme, bgCustom);
      savePrefs();
    };
  });
  if (el('bgColorPicker')) {
    el('bgColorPicker').oninput = e => {
      bgCustom = e.target.value;
      bgTheme = 'custom';
      applyBgTheme(bgTheme, bgCustom);
      savePrefs();
    };
  }

  let state = E.createInitialState();
  let humanColor = E.RED; // in AI mode
  let showEval = false;
  let evalResults = null;
  let hoverCol = -1;
  let aiThinking = false;
  let aiTimer = null;
  let evalTimer = null;
  let animatedPly = 0;
  let lastDropDurMs = 0;
  let newGameConfirmUntil = 0;
  let newGameConfirmTimer = null;

  function clearNewGameConfirm() {
    newGameConfirmUntil = 0;
    if (newGameConfirmTimer) {
      clearTimeout(newGameConfirmTimer);
      newGameConfirmTimer = null;
    }
    const btn = el('newGameBtn');
    if (btn) btn.classList.remove('confirm-pending');
  }

  function dropDurationMs(row) {
    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    } catch {}
    return Math.round(150 + Math.max(0, row) * 32);
  }
  let pausedForReview = false; // true when user clicked a past ply or undid onto AI's turn

  // Study Mode state
  let studyGame = null;
  let studyStates = [];
  let studyPly = 0;
  let studyGuess = false;
  let studyAutoTimer = null;
  let studyCat = 'all';
  let studyReturnBackup = null;

  // Endgame Setup state (gravity-safe)
  let setupBoard = new Array(E.CELLS).fill(E.EMPTY);
  let setupTurn = E.RED;
  let setupBrush = E.RED; // E.RED | E.YELLOW | E.EMPTY
  let setupPrevMode = 'ai';

  function activeBoardState() {
    if (mode === 'study' && studyStates.length > 0) return studyStates[studyPly];
    if (mode === 'setup') {
      const res = E.loadCustomPosition(setupBoard, setupTurn);
      if (res.ok) return res.state;
    }
    return state;
  }

  // Online P2P & 2P Computer Assist state
  let pvpSession = null;
  let pvpRole = null; // 'host' | 'guest'
  let pvpStatus = 'idle';
  let pvpDetail = '';
  let pvpRoomCode = '';
  let pvpHostColor = E.RED;
  let pvpIsSpectator = false;
  let pvpSpectatorCount = 0;
  let pvpStale = false;
  let assistMode = 'off'; // 'off' | 'both' | 'red' | 'yellow'
  let pendingAssistReq = null; // { assistMode, reqId }
  let pendingUndoReq = null; // { seq, reqId }

  function closeAllDialogs() {
    for (const d of [modeDialog, studyDialog, shareDialog, qrDialog, pvpDialog, helpDialog]) {
      if (d && d.open) d.close();
    }
  }

  function assistModeLabel(m) {
    const key = m === 'both' ? 'assistBoth' : (m === 'red' ? 'assistRed' : (m === 'yellow' ? 'assistYellow' : 'assistOff'));
    return T(key);
  }

  function isEvalAllowedNow() {
    const cur = activeBoardState();
    return E.isAssistAllowed(assistMode, {
      mode,
      turn: cur.turn,
      localColor: myOnlineColor(),
      isSpectator: pvpIsSpectator
    });
  }

  function syncAssistSelects() {
    if (el('localAssistTopSelect')) el('localAssistTopSelect').value = assistMode;
    if (el('localAssistSelect')) el('localAssistSelect').value = assistMode;
    if (el('pvpActiveAssistSelect')) el('pvpActiveAssistSelect').value = assistMode;
  }

  // Anchored top-layer toast (1.8s total with smooth fade-out, zero layout shift)
  let toastTimer = null;
  let toastFadeTimer = null;
  function showToast(msg, anchorEl) {
    if (!appToast || !msg) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (toastFadeTimer) { clearTimeout(toastFadeTimer); toastFadeTimer = null; }
    appToast.classList.remove('is-hiding');
    appToast.textContent = msg;
    appToast.classList.remove('anchored');
    appToast.style.left = '';
    appToast.style.top = '';
    appToast.style.bottom = '';
    try {
      if (appToast.showPopover) {
        if (appToast.matches(':popover-open')) appToast.hidePopover();
        appToast.showPopover();
      } else {
        appToast.classList.add('is-open');
      }
    } catch {
      appToast.classList.add('is-open');
    }

    if (anchorEl && anchorEl.getBoundingClientRect) {
      const rect = anchorEl.getBoundingClientRect();
      const tRect = appToast.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && tRect.width > 0) {
        const vw = window.innerWidth;
        const left = Math.max(8, Math.min(vw - tRect.width - 8, rect.left + rect.width / 2 - tRect.width / 2));
        const top = rect.top - tRect.height - 8 >= 8 ? rect.top - tRect.height - 8 : rect.bottom + 8;
        appToast.classList.add('anchored');
        appToast.style.left = `${Math.round(left)}px`;
        appToast.style.top = `${Math.round(top)}px`;
        appToast.style.bottom = 'auto';
      }
    }

    toastFadeTimer = setTimeout(() => {
      toastFadeTimer = null;
      appToast.classList.add('is-hiding');
    }, 1620);
    toastTimer = setTimeout(() => {
      toastTimer = null;
      try {
        if (appToast.hidePopover && appToast.matches(':popover-open')) appToast.hidePopover();
      } catch {}
      appToast.classList.remove('is-open', 'is-hiding');
    }, 1800);
  }

  // Build static SVG mask holes, rim circles, and subtle A-G column labels once
  const maskHoles = el('maskHoles');
  const ringLayer = el('ringLayer');
  const colLabelLayer = el('colLabelLayer');
  const hitLayer = el('hitLayer');
  const discLayer = el('discLayer');
  const overlayLayer = el('overlayLayer');
  const hoverLayer = el('hoverLayer');
  const ghostLayer = el('ghostLayer');
  const evalLayer = el('evalLayer');

  for (let c = 0; c < E.COLS; c++) {
    if (!colLabelLayer) break;
    const lbl = svgEl('text', {
      x: c * 100 + 50,
      y: 679,
      'text-anchor': 'middle',
      fill: '#5d564c',
      'font-size': 18,
      'font-weight': 700,
      'font-family': 'system-ui, -apple-system, sans-serif'
    });
    lbl.textContent = COL_LETTERS[c];
    colLabelLayer.appendChild(lbl);
  }

  for (let r = 0; r < E.ROWS; r++) {
    for (let c = 0; c < E.COLS; c++) {
      const cx = c * 100 + 50;
      const cy = 60 + r * 100 + 50;
      maskHoles.appendChild(svgEl('circle', { cx, cy, r: 38.5, fill: '#000000' }));
      ringLayer.appendChild(svgEl('circle', {
        cx, cy, r: 39,
        fill: 'none',
        stroke: '#112536',
        'stroke-width': 2.5,
        opacity: 0.7,
        'pointer-events': 'none'
      }));
    }
  }

  const hitCols = [];
  for (let c = 0; c < E.COLS; c++) {
    const rect = svgEl('rect', {
      x: c * 100,
      y: 0,
      width: 100,
      height: 660,
      class: 'hit-col',
      'data-col': c
    });
    rect.addEventListener('pointerenter', () => {
      if (canHumanMoveNow()) {
        hoverCol = c;
        renderHoverAndGhost();
      }
    });
    rect.addEventListener('pointerleave', () => {
      if (hoverCol === c) {
        hoverCol = -1;
        renderHoverAndGhost();
      }
    });
    rect.addEventListener('click', () => handleColumnClick(c));
    hitLayer.appendChild(rect);
    hitCols.push(rect);
  }

  function myOnlineColor() {
    if (pvpIsSpectator) return E.EMPTY;
    return pvpRole === 'host' ? pvpHostColor : E.otherPlayer(pvpHostColor);
  }

  function canHumanMoveNow() {
    if (mode === 'setup') return true;
    if (mode === 'study') return studyGuess && studyPly < studyStates.length - 1;
    if (state.finished || aiThinking) return false;
    if (mode === 'local') return true;
    if (mode === 'ai') {
      // Allow human to branch from any reviewed ply (even on AI's turn if pausedForReview)
      return state.turn === humanColor || pausedForReview;
    }
    if (mode === 'online') {
      if (!pvpSession || !pvpSession.isOpen() || pvpIsSpectator) return false;
      return state.turn === myOnlineColor();
    }
    return false;
  }

  function cancelAI() {
    if (aiTimer) {
      clearTimeout(aiTimer);
      aiTimer = null;
    }
    if (evalTimer) {
      clearTimeout(evalTimer);
      evalTimer = null;
    }
    aiThinking = false;
  }

  function computeEvalIfNeeded() {
    const cur = activeBoardState();
    const guessHide = mode === 'study' && studyGuess && studyPly < studyStates.length - 1;
    if (!showEval || mode === 'setup' || cur.finished || aiThinking || !isEvalAllowedNow() || guessHide) {
      evalResults = null;
      return;
    }
    // Always evaluate with the strongest Bitboard engine (configured by evalProfile),
    // adapting expected win% to the selected AI opponent level in AI mode.
    evalResults = AI.evaluateMoves(cur, evalProfile, {
      opponentLevel: mode === 'ai' ? aiLevel : 6
    });
  }

  function broadcastSpectatorSync() {
    if (pvpSession && pvpRole === 'host') {
      pvpSession.sendToSpectators({
        type: 'sync',
        moves: state.history.map(m => m.col),
        hostColor: pvpHostColor,
        spectator: true,
        assistMode
      });
    }
  }

  function applyLocalMove(col, animate = true) {
    const next = E.applyMove(state, col);
    if (!next) return false;
    clearNewGameConfirm();
    state = next;
    count = state.ply;
    animatedPly = animate ? state.ply : 0;
    pausedForReview = false;
    evalResults = null;
    render();
    return true;
  }

  function handleColumnClick(col) {
    if (mode === 'setup') {
      handleSetupColumnClick(col);
      return;
    }
    if (mode === 'study') {
      if (!studyGuess || studyPly >= studyStates.length - 1) return;
      const expectedCol = studyGame.moves[studyPly];
      if (col === expectedCol) {
        studyPly++;
        animatedPly = studyStates[studyPly].ply;
        el('studyStatus').textContent = T('studyGuessRight');
        render();
      } else {
        el('studyStatus').textContent = T('studyGuessWrong');
      }
      return;
    }

    if (!canHumanMoveNow()) return;
    if (!E.isLegalColumn(state, col)) return;

    const seqBefore = state.ply;
    const playerBefore = state.turn;
    if (!applyLocalMove(col, true)) return;

    if (mode === 'online' && pvpSession) {
      pvpSession.send({ type: 'move', col, seq: seqBefore, player: playerBefore });
      broadcastSpectatorSync();
    } else if (mode === 'ai' && !state.finished && state.turn !== humanColor) {
      scheduleAIMove();
    }
  }

  function scheduleAIMove() {
    if (mode !== 'ai' || state.finished || state.turn === humanColor) return;
    cancelAI();
    pausedForReview = false;
    aiThinking = true;
    renderStatus();
    renderControls();
    const delayMs = lastDropDurMs > 0 ? lastDropDurMs + 35 : 60;
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (mode !== 'ai' || state.finished || state.turn === humanColor) {
        aiThinking = false;
        render();
        return;
      }
      const res = AI.chooseMove(state, aiLevel);
      aiThinking = false;
      if (res && E.isLegalColumn(state, res.col)) {
        applyLocalMove(res.col, true);
      } else {
        render();
      }
    }, delayMs);
  }

  // Jump to any ply along the current line (preserving future moves in redoStack)
  function jumpToPly(targetPly) {
    if (mode === 'online') return;
    cancelAI();
    let cur = state;
    while (cur.ply > targetPly) {
      const prev = E.undoMove(cur);
      if (!prev) break;
      cur = prev;
    }
    while (cur.ply < targetPly) {
      const next = E.redoMove(cur);
      if (!next) break;
      cur = next;
    }
    state = cur;
    count = state.ply;
    animatedPly = 0;
    pausedForReview = (mode === 'ai' && !state.finished && state.turn !== humanColor);
    evalResults = null;
    render();
  }

  function handleUndo() {
    if (state.history.length === 0) return;
    clearNewGameConfirm();
    if (mode === 'online') {
      if (!pvpSession || !pvpSession.isOpen() || pvpIsSpectator) return;
      const reqId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      pvpSession.send({ type: 'undo_req', seq: state.ply, reqId });
      showToast(T('undoReqSent'), el('undoBtn'));
      return;
    }

    cancelAI();
    const prev = E.undoMove(state);
    if (prev) {
      state = prev;
      count = state.ply;
      animatedPly = 0;
      pausedForReview = (mode === 'ai' && !state.finished && state.turn !== humanColor);
      render();
    }
  }

  function handleRedo() {
    if (mode === 'online' || state.redoStack.length === 0) return;
    clearNewGameConfirm();
    cancelAI();
    const next = E.redoMove(state);
    if (next) {
      state = next;
      count = state.ply;
      animatedPly = state.ply;
      pausedForReview = (mode === 'ai' && !state.finished && state.turn !== humanColor);
      render();
    }
  }

  function handleNewGame() {
    const needsConfirm = mode !== 'study' && mode !== 'setup' && !state.finished && state.ply >= 2;
    if (needsConfirm && Date.now() > newGameConfirmUntil) {
      newGameConfirmUntil = Date.now() + 3000;
      if (newGameConfirmTimer) clearTimeout(newGameConfirmTimer);
      const btn = el('newGameBtn');
      if (btn) btn.classList.add('confirm-pending');
      showToast(T('newGameConfirm'), btn);
      newGameConfirmTimer = setTimeout(() => {
        clearNewGameConfirm();
      }, 3000);
      return;
    }
    clearNewGameConfirm();
    cancelAI();
    stopStudyAuto();
    pausedForReview = false;
    studyReturnBackup = null;
    if (mode === 'online') {
      if (!pvpSession || !pvpSession.isOpen() || pvpIsSpectator) return;
      pendingUndoReq = null;
      state = E.createInitialState();
      count = 0;
      animatedPly = 0;
      pvpSession.send({ type: 'newGame', hostColor: pvpHostColor, assistMode });
      broadcastSpectatorSync();
      render();
      return;
    }
    if (mode === 'study' || mode === 'setup') mode = 'ai';
    state = E.createInitialState();
    count = 0;
    animatedPly = 0;
    render();
    if (mode === 'ai' && state.turn !== humanColor) {
      scheduleAIMove();
    }
  }

  function handleSwap() {
    cancelAI();
    pausedForReview = false;
    if (mode === 'online') {
      if (!pvpSession || !pvpSession.isOpen() || pvpRole !== 'host') return;
      pvpHostColor = E.otherPlayer(pvpHostColor);
      state = E.createInitialState();
      count = 0;
      animatedPly = 0;
      pvpSession.send({ type: 'newGame', hostColor: pvpHostColor, assistMode });
      broadcastSpectatorSync();
      render();
      return;
    }
    humanColor = E.otherPlayer(humanColor);
    if (mode === 'ai') {
      if (!state.finished && state.turn !== humanColor) {
        render();
        scheduleAIMove();
      } else {
        render();
      }
    }
  }

  function setMode(nextMode) {
    clearNewGameConfirm();
    if (nextMode !== 'online' && pvpSession) {
      leaveOnlineRoom(false);
    }
    cancelAI();
    stopStudyAuto();
    pausedForReview = false;
    if (nextMode !== 'ai') studyReturnBackup = null;
    mode = nextMode;
    if (mode === 'online') {
      if (!pvpSession) pvpDialog.showModal();
    } else if (mode === 'ai' || mode === 'local') {
      state = E.createInitialState();
      count = 0;
      animatedPly = 0;
      if (mode === 'local' && !isEvalAllowedNow()) showEval = false;
      if (mode === 'ai' && state.turn !== humanColor) {
        scheduleAIMove();
      }
    }
    render();
  }

  // =========================================================================
  // Study Mode (名局打譜)
  // =========================================================================
  function stopStudyAuto() {
    if (studyAutoTimer) {
      clearInterval(studyAutoTimer);
      studyAutoTimer = null;
    }
    const btn = el('studyPlayBtn');
    if (btn) btn.setAttribute('aria-pressed', 'false');
    const lbl = el('studyPlayLabel');
    if (lbl) lbl.textContent = T('studyPlay');
  }

  function loadStudyGame(game) {
    stopStudyAuto();
    cancelAI();
    if (mode === 'online' && pvpSession) leaveOnlineRoom(false);
    studyGame = game;
    studyGuess = false;
    studyReturnBackup = null;
    el('studyStatus').textContent = '';

    let cur;
    if (game.startBoard) {
      const b = Classics.boardFromStr(game.startBoard);
      const loaded = E.loadCustomPosition(b, game.startTurn || E.RED);
      cur = loaded.ok ? loaded.state : E.createInitialState();
    } else {
      cur = E.createInitialState();
    }
    studyStates = [cur];
    for (let i = 0; i < game.moves.length; i++) {
      const next = E.applyMove(cur, game.moves[i]);
      if (!next) break;
      cur = next;
      studyStates.push(cur);
    }
    studyPly = 0;
    mode = 'study';
    animatedPly = 0;
    if (studyDialog.open) studyDialog.close();
    render();
  }

  function renderStudyBar() {
    if (!studyGame) return;
    const lang = currentLang();
    el('studyTitle').textContent = Classics.getTitle(studyGame, lang);
    const note = Classics.getNote(studyGame, lang);
    const noteEl = el('studyNote');
    const hideSpoiler = studyGuess && studyPly < studyStates.length - 1;
    noteEl.textContent = note;
    noteEl.hidden = !note || hideSpoiler;

    const movesBox = el('studyMoves');
    movesBox.textContent = '';

    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (studyPly === 0 ? ' active' : '');
    startChip.textContent = T('studyStartChip');
    startChip.onclick = () => { stopStudyAuto(); studyPly = 0; animatedPly = 0; render(); };
    movesBox.appendChild(startChip);

    for (let i = 1; i < studyStates.length; i++) {
      const st = studyStates[i];
      const m = st.lastMove;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' +
        (m.player === E.RED ? ' is-red' : ' is-yellow') +
        (i === studyPly ? ' active' : '');
      chip.textContent = `${i}. ${formatMoveLabel(m)}`;
      chip.onclick = () => {
        stopStudyAuto();
        studyPly = i;
        animatedPly = st.ply;
        render();
      };
      movesBox.appendChild(chip);
    }

    el('studyFirstBtn').disabled = studyPly === 0;
    el('studyPrevBtn').disabled = studyPly === 0;
    el('studyNextBtn').disabled = studyPly >= studyStates.length - 1;
    el('studyEvalBtn').setAttribute('aria-pressed', String(showEval));
    el('studyGuessBtn').setAttribute('aria-pressed', String(studyGuess));

    const activeChip = movesBox.querySelector('.move-chip.active');
    if (activeChip && activeChip.scrollIntoView) {
      try { activeChip.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    }
  }

  function renderStudyLibrary() {
    const lang = currentLang();
    const catsEl = el('studyCats');
    catsEl.textContent = '';
    const cats = [
      ['all', T('studyCatAll')],
      ['opening', T('studyCatOpening')],
      ['tactic', T('studyCatTactic')],
      ['endgame', T('studyCatEndgame')]
    ];
    for (const [key, label] of cats) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill-btn';
      btn.setAttribute('aria-pressed', String(studyCat === key));
      btn.textContent = label;
      btn.onclick = () => { studyCat = key; renderStudyLibrary(); };
      catsEl.appendChild(btn);
    }

    const q = (el('studySearch').value || '').trim().toLowerCase();
    const listEl = el('studyList');
    listEl.textContent = '';

    for (const g of Classics.GAMES) {
      if (studyCat !== 'all' && g.cat !== studyCat) continue;
      const title = Classics.getTitle(g, lang);
      const note = Classics.getNote(g, lang);
      if (q && !title.toLowerCase().includes(q) && !note.toLowerCase().includes(q) && !g.id.includes(q)) continue;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'study-item';
      const strong = document.createElement('strong');
      strong.textContent = title;
      const span = document.createElement('span');
      span.textContent = note;
      btn.appendChild(strong);
      btn.appendChild(span);
      btn.onclick = () => loadStudyGame(g);
      listEl.appendChild(btn);
    }
  }

  // =========================================================================
  // Endgame Setup Mode (擺殘局 — 100% Gravity-Safe 7×6 Editor)
  // =========================================================================
  function enterSetupMode() {
    cancelAI();
    stopStudyAuto();
    if (mode === 'online' && pvpSession) leaveOnlineRoom(false);
    setupPrevMode = (mode === 'setup' || mode === 'online') ? 'ai' : mode;
    const cur = activeBoardState();
    setupBoard = cur.board.slice();
    setupTurn = cur.turn;
    setupBrush = E.RED;
    mode = 'setup';
    showEval = false;
    animatedPly = 0;
    render();
  }

  function handleSetupColumnClick(col) {
    if (col < 0 || col >= E.COLS) return;
    if (setupBrush === E.EMPTY) {
      // Remove top-most disc in column col
      for (let r = 0; r < E.ROWS; r++) {
        if (setupBoard[r * E.COLS + col] !== E.EMPTY) {
          setupBoard[r * E.COLS + col] = E.EMPTY;
          render();
          return;
        }
      }
      return;
    }
    // Drop Red or Yellow disc to lowest empty cell in column col
    for (let r = E.ROWS - 1; r >= 0; r--) {
      if (setupBoard[r * E.COLS + col] === E.EMPTY) {
        setupBoard[r * E.COLS + col] = setupBrush;
        render();
        return;
      }
    }
  }

  function updateSetupUI() {
    el('setupBrushRed').setAttribute('aria-pressed', String(setupBrush === E.RED));
    el('setupBrushYellow').setAttribute('aria-pressed', String(setupBrush === E.YELLOW));
    el('setupBrushClear').setAttribute('aria-pressed', String(setupBrush === E.EMPTY));
    el('setupTurnBtn').textContent = setupTurn === E.RED ? T('setupTurnRed') : T('setupTurnYellow');

    const check = E.loadCustomPosition(setupBoard, setupTurn);
    const invalidWin = check.ok && check.state.winner !== E.EMPTY;
    const invalidFull = check.ok && check.state.draw;
    const canStart = check.ok && !check.state.finished;
    el('setupStartBtn').disabled = !canStart;
    if (invalidWin) {
      el('setupHint').textContent = T('setupAlreadyWin');
    } else if (invalidFull) {
      el('setupHint').textContent = T('setupBoardFull');
    } else {
      el('setupHint').textContent = T('setupHint');
    }
  }

  function startFromSetup() {
    const check = E.loadCustomPosition(setupBoard, setupTurn);
    if (!check.ok || check.state.finished) {
      showToast(check.ok && check.state.winner ? T('setupAlreadyWin') : T('setupBoardFull'), el('setupStartBtn'));
      return;
    }
    state = check.state;
    count = state.ply;
    mode = 'ai';
    humanColor = state.turn;
    pausedForReview = false;
    studyReturnBackup = null;
    animatedPly = 0;
    render();
  }

  // Notation & Share helpers
  function formatMoveLabel(move) {
    const colChar = COL_LETTERS[move.col] || String(move.col + 1);
    const rowNum = E.ROWS - move.row; // 1 = bottom, 6 = top
    return `${colChar}${rowNum}`;
  }

  function buildNotationText() {
    const cur = activeBoardState();
    const parts = [];
    for (let i = 0; i < cur.history.length; i += 2) {
      const n = Math.floor(i / 2) + 1;
      const rMove = formatMoveLabel(cur.history[i]);
      const yMove = cur.history[i + 1] ? ' ' + formatMoveLabel(cur.history[i + 1]) : '';
      parts.push(`${n}. ${rMove}${yMove}`);
    }
    const seq = cur.history.map(m => m.col + 1).join('');
    if (cur.history.length === 0 && cur.ply > 0) {
      return `${T('title')} (${cur.ply})\n${Classics.boardToStr(cur.board)}`;
    }
    return `${T('title')} (${cur.ply})\n${parts.join('  ')}${seq ? '\n[' + seq + ']' : ''}`;
  }

  function buildPositionUrl() {
    const cur = activeBoardState();
    const base = location.protocol === 'file:' ? 'https://peterkuo.github.io/connect-four/' : location.href;
    const url = new URL(base);
    url.searchParams.delete('room');
    if (mode === 'setup' || cur.ply !== cur.history.length) {
      url.searchParams.delete('moves');
      url.searchParams.set('pos', Classics.boardToStr(cur.board));
      url.searchParams.set('turn', cur.turn === E.YELLOW ? 'y' : 'r');
    } else if (cur.history.length > 0) {
      url.searchParams.delete('pos');
      url.searchParams.delete('turn');
      url.searchParams.set('moves', cur.history.map(m => m.col + 1).join(''));
    } else {
      url.searchParams.delete('moves');
      url.searchParams.delete('pos');
      url.searchParams.delete('turn');
    }
    return url.toString();
  }

  function buildInviteUrl(code) {
    const base = location.protocol === 'file:' ? 'https://peterkuo.github.io/connect-four/' : location.href;
    const url = new URL(base);
    url.searchParams.delete('moves');
    url.searchParams.set('room', code);
    return url.toString();
  }

  function renderQrSvgInto(container, text) {
    container.textContent = '';
    if (!text || typeof QrEncode !== 'function') return false;
    try {
      const matrix = QrEncode(text, 'raw');
      const size = matrix.length;
      const border = 2;
      const total = size + border * 2;
      const svg = svgEl('svg', { viewBox: `0 0 ${total} ${total}`, role: 'img', 'aria-label': 'QR Code' });
      svg.appendChild(svgEl('rect', { x: 0, y: 0, width: total, height: total, fill: '#ffffff' }));
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (matrix[y][x]) {
            svg.appendChild(svgEl('rect', {
              x: x + border,
              y: y + border,
              width: 1,
              height: 1,
              fill: '#173247'
            }));
          }
        }
      }
      container.appendChild(svg);
      return true;
    } catch {
      return false;
    }
  }

  function openQrPopup(url) {
    const ok = renderQrSvgInto(el('qrBox'), url);
    if (ok) qrDialog.showModal();
  }

  async function copyText(text, toastMsg, anchorEl) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(toastMsg, anchorEl);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast(toastMsg, anchorEl);
        return true;
      } catch {
        showToast(T('copyFailed'), anchorEl);
        return false;
      }
    }
  }

  // Render crisp 700x696 PNG of the current Connect Four board with A-G coordinates using pure 2D Canvas
  function renderBoardPngBlob() {
    const cur = activeBoardState();
    return new Promise(resolve => {
      const canvas = document.createElement('canvas');
      canvas.width = 700;
      canvas.height = 696;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(null); return; }

      // Background
      ctx.fillStyle = '#f4f1e8';
      ctx.fillRect(0, 0, 700, 696);

      // Frame
      const grad = ctx.createLinearGradient(0, 60, 0, 660);
      grad.addColorStop(0, '#274c68');
      grad.addColorStop(1, '#173247');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(0, 60, 700, 600, 26);
      ctx.fill();

      // Holes & discs
      for (let r = 0; r < E.ROWS; r++) {
        for (let c = 0; c < E.COLS; c++) {
          const cx = c * 100 + 50;
          const cy = 60 + r * 100 + 50;
          const v = cur.board[r * E.COLS + c];
          ctx.beginPath();
          ctx.arc(cx, cy, 39, 0, Math.PI * 2);
          if (v === E.RED) {
            const dg = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, 42);
            dg.addColorStop(0, '#f5756c');
            dg.addColorStop(0.65, '#d6403a');
            dg.addColorStop(1, '#a32823');
            ctx.fillStyle = dg;
          } else if (v === E.YELLOW) {
            const dg = ctx.createRadialGradient(cx - 12, cy - 14, 6, cx, cy, 42);
            dg.addColorStop(0, '#ffe17d');
            dg.addColorStop(0.65, '#eab32e');
            dg.addColorStop(1, '#ba8412');
            ctx.fillStyle = dg;
          } else {
            ctx.fillStyle = '#e6e2d7';
          }
          ctx.fill();
          ctx.strokeStyle = 'rgba(17, 37, 54, 0.7)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
      }

      // Winning rings or last move dot
      if (cur.winCells.length === 4) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        for (const [r, c] of cur.winCells) {
          ctx.beginPath();
          ctx.arc(c * 100 + 50, 60 + r * 100 + 50, 34, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (cur.lastMove) {
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
        ctx.beginPath();
        ctx.arc(cur.lastMove.col * 100 + 50, 60 + cur.lastMove.row * 100 + 50, 7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Column A-G coordinates below board frame
      ctx.fillStyle = '#5d564c';
      ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let c = 0; c < E.COLS; c++) {
        ctx.fillText(COL_LETTERS[c], c * 100 + 50, 679);
      }

      // Header text above board
      ctx.fillStyle = '#2c2a26';
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${T('title')} · ${el('statusText').textContent}`, 16, 30);

      canvas.toBlob(blob => resolve(blob), 'image/png');
    });
  }

  async function handleShareBoardPng(anchorEl) {
    const url = mode === 'online' && pvpRoomCode ? buildInviteUrl(pvpRoomCode) : buildPositionUrl();
    const blob = await renderBoardPngBlob();
    if (blob && navigator.share && navigator.canShare) {
      const file = new File([blob], 'connect-four.png', { type: 'image/png' });
      const data = { title: T('title'), text: `${T('title')} — ${el('statusText').textContent}`, url, files: [file] };
      if (navigator.canShare(data)) {
        try {
          await navigator.share(data);
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
    }
    if (blob) {
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', dlUrl);
      a.setAttribute('download', 'connect-four.png');
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(dlUrl), 2000);
    }
    await copyText(url, T('boardSaved'), anchorEl);
  }

  async function handleDownloadTxtNotation(anchorEl) {
    const text = buildNotationText();
    const blob = new Blob([text + '\n'], { type: 'text/plain;charset=utf-8' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', dlUrl);
    a.setAttribute('download', 'connect-four-notation.txt');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(dlUrl), 2000);
    showToast(T('ioTxtDownloaded'), anchorEl);
  }

  function handleImportNotation(anchorEl) {
    const raw = el('ioImportInput').value;
    const res = E.parseNotationInput(raw);
    if (!res.ok) {
      showToast(T('ioImportInvalid'), anchorEl);
      return;
    }
    cancelAI();
    stopStudyAuto();
    if (mode === 'online' && pvpSession) leaveOnlineRoom(false);
    studyReturnBackup = null;
    state = res.state;
    count = state.ply;
    animatedPly = 0;
    if (mode === 'study' || mode === 'setup' || mode === 'online') mode = 'ai';
    if (res.kind === 'position') humanColor = state.turn;
    pausedForReview = (mode === 'ai' && !state.finished && state.turn !== humanColor);
    evalResults = null;
    el('ioImportInput').value = '';
    if (shareDialog.open) shareDialog.close();
    render();
    showToast(T('ioImportOk'));
  }

  // Online P2P helpers
  function pvpStatusLabel() {
    if (pvpStale && pvpStatus === 'connected') return T('pvpStale');
    if (pvpStatus === 'signaling') return T('pvpSignaling');
    if (pvpStatus === 'waiting') return T('pvpWaiting');
    if (pvpStatus === 'connecting') return T('pvpConnecting');
    if (pvpStatus === 'connected') return pvpIsSpectator ? T('spectating') : T('pvpConnected');
    if (pvpStatus === 'disconnected') return T('pvpDisconnected');
    if (pvpStatus === 'error') {
      if (pvpDetail === 'roomNotFound') return T('pvpRoomNotFound');
      if (pvpDetail === 'roomTaken') return T('pvpRoomTaken');
      return T('pvpError');
    }
    return '';
  }

  function handleIncomingP2P(packet) {
    const expectedRemotePlayer = pvpIsSpectator ? null : E.otherPlayer(myOnlineColor());
    const res = P2P.validatePacket(state, packet, { expectedRemotePlayer }, E);
    if (!res.ok) return;

    if (res.kind === 'move') {
      state = res.state;
      count = state.ply;
      animatedPly = state.ply;
      if (pvpRole === 'host') broadcastSpectatorSync();
      render();
    } else if (res.kind === 'sync') {
      state = res.state;
      count = state.ply;
      animatedPly = 0;
      pvpHostColor = res.hostColor;
      if (res.spectator) pvpIsSpectator = true;
      assistMode = E.normalizeAssistMode(res.assistMode);
      if (!isEvalAllowedNow()) showEval = false;
      syncAssistSelects();
      render();
    } else if (res.kind === 'newGame') {
      state = res.state;
      count = 0;
      animatedPly = 0;
      pvpHostColor = res.hostColor;
      if (res.assistMode) assistMode = E.normalizeAssistMode(res.assistMode);
      if (!isEvalAllowedNow()) showEval = false;
      syncAssistSelects();
      if (pvpRole === 'host') broadcastSpectatorSync();
      render();
    } else if (res.kind === 'undo') {
      state = res.state;
      count = state.ply;
      animatedPly = 0;
      pendingUndoReq = null;
      if (pvpRole === 'host') broadcastSpectatorSync();
      render();
    } else if (res.kind === 'undo_req') {
      if (pvpIsSpectator) return;
      pendingUndoReq = { seq: res.seq, reqId: res.reqId };
      render();
    } else if (res.kind === 'undo_res') {
      if (pvpIsSpectator) return;
      if (res.accept && res.state) {
        state = res.state;
        count = state.ply;
        animatedPly = 0;
        if (pvpRole === 'host') broadcastSpectatorSync();
        showToast(T('undoApproved'));
      } else {
        showToast(T('undoDeclined'));
      }
      render();
    } else if (res.kind === 'hello') {
      pvpHostColor = res.hostColor;
      pvpIsSpectator = res.spectator;
      render();
    } else if (res.kind === 'assist_req') {
      if (pvpIsSpectator) return;
      pendingAssistReq = { assistMode: res.assistMode, reqId: res.reqId };
      render();
    } else if (res.kind === 'assist_res') {
      if (pvpIsSpectator) return;
      if (res.accept) {
        assistMode = E.normalizeAssistMode(res.assistMode);
        if (!isEvalAllowedNow()) showEval = false;
        syncAssistSelects();
        closeAllDialogs();
        showToast(T('assistApproved').replace('{mode}', assistModeLabel(assistMode)));
      } else {
        syncAssistSelects();
        showToast(T('assistDeclined'));
      }
      render();
    }
  }

  function startOnlineSession(role, code, initialAssist) {
    leaveOnlineRoom(false);
    mode = 'online';
    pvpRole = role;
    pvpRoomCode = code;
    pvpHostColor = E.RED;
    pvpIsSpectator = false;
    pvpSpectatorCount = 0;
    pvpStale = false;
    pendingAssistReq = null;
    pendingUndoReq = null;
    assistMode = role === 'host' ? E.normalizeAssistMode(initialAssist || 'off') : 'off';
    if (!isEvalAllowedNow()) showEval = false;
    syncAssistSelects();
    state = E.createInitialState();
    count = 0;
    animatedPly = 0;

    const callbacks = {
      onStatus(status, detail) {
        pvpStatus = status;
        pvpDetail = detail || '';
        if (status === 'connected') {
          pvpStale = false;
          if (pvpRole === 'host') {
            pvpSession.send({
              type: 'sync',
              moves: state.history.map(m => m.col),
              hostColor: pvpHostColor,
              spectator: false,
              assistMode
            });
          }
          if (pvpDialog.open && !pvpIsSpectator) pvpDialog.close();
        }
        render();
      },
      onMessage(msg) {
        pvpStale = false;
        handleIncomingP2P(msg);
      },
      onHeartbeatStale() {
        pvpStale = true;
        renderOnlineUI();
      },
      onHeartbeatOk() {
        if (pvpStale) {
          pvpStale = false;
          renderOnlineUI();
        }
      },
      onSpectator(ev, total, sendOne) {
        pvpSpectatorCount = total;
        if (ev === 'joined' && sendOne) {
          sendOne({
            type: 'sync',
            moves: state.history.map(m => m.col),
            hostColor: pvpHostColor,
            spectator: true,
            assistMode
          });
        }
        renderOnlineUI();
      }
    };

    pvpSession = role === 'host'
      ? P2P.createRoom('connect-four', code, callbacks)
      : P2P.joinRoom('connect-four', code, callbacks);

    const qrWrap = el('pvpQrWrap');
    if (role === 'host') {
      qrWrap.hidden = !renderQrSvgInto(qrWrap, buildInviteUrl(code));
    } else {
      qrWrap.hidden = true;
    }
    render();
  }

  function leaveOnlineRoom(switchToAi = true) {
    if (pvpSession) {
      pvpSession.close();
      pvpSession = null;
    }
    pvpRole = null;
    pvpStatus = 'idle';
    pvpDetail = '';
    pvpRoomCode = '';
    pvpIsSpectator = false;
    pvpSpectatorCount = 0;
    pvpStale = false;
    pendingAssistReq = null;
    pendingUndoReq = null;
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      if (url.searchParams.has('room')) {
        url.searchParams.delete('room');
        history.replaceState(null, '', url);
      }
    }
    if (switchToAi && mode === 'online') {
      mode = 'ai';
      state = E.createInitialState();
      count = 0;
      animatedPly = 0;
    }
    render();
  }

  // Rendering
  function renderDiscs() {
    const cur = activeBoardState();
    discLayer.textContent = '';
    overlayLayer.textContent = '';
    let droppedDur = 0;
    for (let r = 0; r < E.ROWS; r++) {
      for (let c = 0; c < E.COLS; c++) {
        const v = cur.board[r * E.COLS + c];
        if (v === E.EMPTY) continue;
        const cx = c * 100 + 50;
        const cy = 60 + r * 100 + 50;
        const circle = svgEl('circle', {
          cx,
          cy,
          r: 40,
          fill: v === E.RED ? 'url(#discRedGrad)' : 'url(#discYellowGrad)'
        });
        if (cur.lastMove && cur.ply === animatedPly && cur.lastMove.row === r && cur.lastMove.col === c) {
          circle.classList.add('disc-drop');
          const dropDist = 98 + r * 100;
          const dur = dropDurationMs(r);
          droppedDur = dur;
          circle.style.setProperty('--drop-from', `-${dropDist}px`);
          circle.style.setProperty('--drop-dur', `${dur}ms`);
          animatedPly = 0;
        }
        discLayer.appendChild(circle);
      }
    }
    lastDropDurMs = droppedDur;

    if (cur.lastMove && !cur.winner) {
      const cx = cur.lastMove.col * 100 + 50;
      const cy = 60 + cur.lastMove.row * 100 + 50;
      overlayLayer.appendChild(svgEl('circle', {
        cx, cy, r: 7,
        fill: '#ffffff',
        opacity: 0.72,
        'pointer-events': 'none'
      }));
    }

    if (cur.winCells.length === 4) {
      for (const [r, c] of cur.winCells) {
        const cx = c * 100 + 50;
        const cy = 60 + r * 100 + 50;
        overlayLayer.appendChild(svgEl('circle', {
          cx, cy, r: 35,
          fill: 'none',
          stroke: '#ffffff',
          'stroke-width': 6,
          class: 'win-ring',
          'pointer-events': 'none'
        }));
      }
    }
  }

  function renderHoverAndGhost() {
    const cur = activeBoardState();
    hoverLayer.textContent = '';
    ghostLayer.textContent = '';
    const interactive = canHumanMoveNow();

    function colActionable(c) {
      if (!interactive) return false;
      if (mode === 'setup') {
        if (setupBrush === E.EMPTY) return cur.heights[c] > 0;
        return cur.heights[c] < E.ROWS;
      }
      return E.isLegalColumn(cur, c);
    }

    for (let c = 0; c < E.COLS; c++) {
      hitCols[c].classList.toggle('disabled', !colActionable(c));
    }

    if (hoverCol < 0 || !colActionable(hoverCol)) return;
    hoverLayer.appendChild(svgEl('rect', {
      x: hoverCol * 100 + 4,
      y: 64,
      width: 92,
      height: 592,
      rx: 14,
      fill: '#ffffff',
      opacity: 0.24,
      'pointer-events': 'none'
    }));

    if (mode === 'setup') {
      if (setupBrush === E.EMPTY) {
        const txt = svgEl('text', {
          x: hoverCol * 100 + 50,
          y: 38,
          'text-anchor': 'middle',
          fill: '#a32823',
          'font-size': 28,
          'font-weight': 700,
          'pointer-events': 'none'
        });
        txt.textContent = '✕';
        ghostLayer.appendChild(txt);
      } else {
        ghostLayer.appendChild(svgEl('circle', {
          cx: hoverCol * 100 + 50,
          cy: 12,
          r: 40,
          fill: setupBrush === E.RED ? 'url(#discRedGrad)' : 'url(#discYellowGrad)',
          opacity: 0.92,
          'pointer-events': 'none'
        }));
      }
    } else if (!showEval) {
      ghostLayer.appendChild(svgEl('circle', {
        cx: hoverCol * 100 + 50,
        cy: 12,
        r: 40,
        fill: cur.turn === E.RED ? 'url(#discRedGrad)' : 'url(#discYellowGrad)',
        opacity: 0.92,
        'pointer-events': 'none'
      }));
    }
  }

  function updateEvalBar() {
    const bar = el('evalBar');
    const fill = el('evalBarFill');
    if (!bar || !fill) return;
    const cur = activeBoardState();
    const guessHide = mode === 'study' && studyGuess && studyPly < studyStates.length - 1;
    if (!showEval || !evalResults || mode === 'setup' || cur.finished || !isEvalAllowedNow() || guessHide) {
      bar.hidden = true;
      return;
    }
    const best = evalResults.find(x => x.legal && x.best) || evalResults.find(x => x.legal);
    if (!best) {
      bar.hidden = true;
      return;
    }
    const pct = Math.max(2, Math.min(98, cur.turn === E.RED ? best.winProb : 100 - best.winProb));
    const isDesktop = window.matchMedia && window.matchMedia('(min-width: 720px) and (orientation: landscape)').matches;
    fill.style.width = isDesktop ? '100%' : pct + '%';
    fill.style.height = isDesktop ? pct + '%' : '100%';
    bar.title = `${T('evalBarLabel')}: ${T('red')} ${Math.round(pct)}%`;
    bar.hidden = false;
  }

  function renderEvalPills() {
    const cur = activeBoardState();
    evalLayer.textContent = '';
    updateEvalBar();
    const guessHide = mode === 'study' && studyGuess && studyPly < studyStates.length - 1;
    if (!showEval || !evalResults || mode === 'setup' || cur.finished || !isEvalAllowedNow() || guessHide) return;
    for (const item of evalResults) {
      if (!item.legal) continue;
      const cx = item.col * 100 + 50;
      let bg = '#d6d4c9';
      let fg = '#24302b';
      if (item.best) {
        bg = '#38574a';
        fg = '#ffffff';
      } else if (item.winProb >= 60) {
        bg = '#cfe5dc';
        fg = '#154b39';
      } else if (item.winProb <= 35) {
        bg = '#f2d3d0';
        fg = '#7a1f1c';
      }
      const g = svgEl('g');
      const title = svgEl('title');
      if (/^W(\d+)$/.test(item.label)) {
        title.textContent = T('evalWinIn').replace('{n}', item.label.slice(1));
      } else if (/^L(\d+)$/.test(item.label)) {
        title.textContent = T('evalLossIn').replace('{n}', item.label.slice(1));
      } else {
        title.textContent = `${COL_LETTERS[item.col]}: ${item.label}`;
      }
      g.appendChild(title);
      g.appendChild(svgEl('rect', {
        x: cx - 35,
        y: 11,
        width: 70,
        height: 34,
        rx: 17,
        fill: bg
      }));
      const txt = svgEl('text', {
        x: cx,
        y: 33,
        'text-anchor': 'middle',
        fill: fg,
        'font-size': 18,
        'font-weight': 700,
        'font-family': 'system-ui, sans-serif'
      });
      txt.textContent = item.label;
      g.appendChild(txt);
      evalLayer.appendChild(g);
    }
  }

  function renderMoveLog() {
    const box = el('moveLog');
    if (mode === 'study' || mode === 'setup') return;
    box.textContent = '';
    const futureMoves = state.redoStack.slice().reverse();
    const totalLine = state.history.length + futureMoves.length;
    const basePly = state.ply - state.history.length;

    if (totalLine === 0) {
      const empty = document.createElement('span');
      empty.className = 'move-log-empty';
      empty.textContent = T('moveLogEmpty');
      box.appendChild(empty);
      return;
    }

    const interactive = mode !== 'online';

    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (state.ply === basePly ? ' active' : '');
    startChip.textContent = T('moveLogStart');
    startChip.disabled = !interactive;
    if (interactive) startChip.onclick = () => jumpToPly(basePly);
    box.appendChild(startChip);

    const allMoves = state.history.concat(futureMoves);
    let activeChip = state.ply === basePly ? startChip : null;

    for (let i = 0; i < allMoves.length; i++) {
      const m = allMoves[i];
      const ply = basePly + i + 1;
      const chip = document.createElement('button');
      chip.type = 'button';
      const isFuture = ply > state.ply;
      const isActive = ply === state.ply;
      chip.className = 'move-chip' +
        (m.player === E.RED ? ' is-red' : ' is-yellow') +
        (isFuture ? ' is-future' : '') +
        (isActive ? ' active' : '');
      chip.textContent = `${i + 1}. ${formatMoveLabel(m)}`;
      chip.disabled = !interactive;
      if (interactive) chip.onclick = () => jumpToPly(ply);
      box.appendChild(chip);
      if (isActive) activeChip = chip;
    }

    if (activeChip && activeChip.scrollIntoView) {
      try { activeChip.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    }
  }

  function renderStatus() {
    const cur = activeBoardState();
    const swatch = el('turnSwatch');
    const txt = el('statusText');
    const meta = el('statusMeta');
    const resumeBtn = el('resumeAiBtn');
    const backBtn = el('backToStudyBtn');

    swatch.className = 'disc-swatch';
    if (mode === 'setup') {
      swatch.classList.add(setupTurn === E.RED ? 'red' : 'yellow');
      txt.textContent = setupTurn === E.RED ? T('setupTurnRed') : T('setupTurnYellow');
    } else if (cur.winner === E.RED) {
      swatch.classList.add('red');
      txt.textContent = T('redWins');
    } else if (cur.winner === E.YELLOW) {
      swatch.classList.add('yellow');
      txt.textContent = T('yellowWins');
    } else if (cur.draw) {
      swatch.classList.add('draw');
      txt.textContent = T('draw');
    } else if (aiThinking) {
      swatch.classList.add(cur.turn === E.RED ? 'red' : 'yellow');
      txt.textContent = T('aiThinking');
    } else {
      swatch.classList.add(cur.turn === E.RED ? 'red' : 'yellow');
      txt.textContent = cur.turn === E.RED ? T('redTurn') : T('yellowTurn');
    }

    const showResume = mode === 'ai' && !state.finished && !aiThinking && state.turn !== humanColor;
    resumeBtn.hidden = !showResume;
    backBtn.hidden = !(mode === 'ai' && studyReturnBackup);

    if (mode === 'ai') {
      meta.textContent = `${humanColor === E.RED ? T('youAreRed') : T('youAreYellow')} · ${cur.ply}/${E.CELLS}`;
    } else if (mode === 'online' && pvpSession) {
      const side = pvpIsSpectator ? T('spectating') : (myOnlineColor() === E.RED ? T('youAreRed') : T('youAreYellow'));
      meta.textContent = `${side} · ${cur.ply}/${E.CELLS}`;
    } else {
      meta.textContent = `${cur.ply} / ${E.CELLS}`;
    }
  }

  function renderOnlineUI() {
    const badge = el('pvpRoomBadge');
    const modeBadge = el('modeBadge');
    const hasSession = Boolean(pvpSession);

    el('pvpSetup').hidden = hasSession;
    el('pvpActive').hidden = !hasSession;
    el('pvpCodeDisplay').textContent = pvpRoomCode || '----';
    el('pvpStatusText').textContent = pvpStatusLabel();
    el('shareRoomBox').hidden = !(mode === 'online' && hasSession && pvpRoomCode);

    const activeAssistRow = el('pvpActiveAssistRow');
    if (activeAssistRow) {
      activeAssistRow.hidden = !hasSession || pvpIsSpectator || !pvpSession?.isOpen();
    }

    const consentBanner = el('pvpConsentBanner');
    if (consentBanner) {
      if (mode === 'online' && pendingUndoReq && !pvpIsSpectator) {
        el('pvpConsentText').textContent = T('undoReqIncoming');
        consentBanner.hidden = false;
      } else if (mode === 'online' && pendingAssistReq && !pvpIsSpectator) {
        el('pvpConsentText').textContent = T('assistReqIncoming').replace('{mode}', assistModeLabel(pendingAssistReq.assistMode));
        consentBanner.hidden = false;
      } else {
        consentBanner.hidden = true;
      }
    }

    const specText = el('pvpSpectatorText');
    if (hasSession && pvpSpectatorCount > 0) {
      specText.textContent = `${T('spectators')}: ${pvpSpectatorCount}`;
      specText.hidden = false;
    } else {
      specText.hidden = true;
    }

    modeBadge.className = 'mode-badge';
    if (mode === 'ai') {
      modeBadge.textContent = T('modeAi');
      modeBadge.hidden = true;
    } else if (mode === 'local') {
      modeBadge.textContent = T('modeLocal');
      modeBadge.classList.add('is-local');
      modeBadge.hidden = false;
    } else if (mode === 'study') {
      modeBadge.textContent = T('badgeStudy');
      modeBadge.classList.add('is-study');
      modeBadge.hidden = false;
    } else if (mode === 'setup') {
      modeBadge.textContent = T('badgeSetup');
      modeBadge.classList.add('is-endgame');
      modeBadge.hidden = false;
    } else {
      modeBadge.textContent = pvpIsSpectator ? T('spectating') : T('modeOnline');
      modeBadge.classList.add('is-pvp');
      modeBadge.hidden = false;
    }

    if (mode === 'online') {
      badge.hidden = false;
      const specPart = pvpSpectatorCount > 0 ? ` · ${pvpSpectatorCount}` : '';
      badge.textContent = hasSession
        ? `${T('roomCode')} ${pvpRoomCode}${specPart}`
        : T('onlineTitle');
    } else {
      badge.hidden = true;
    }
  }

  function renderControls() {
    const evalAllowed = isEvalAllowedNow();
    levelSelect.hidden = mode !== 'ai';
    if (el('localAssistTopSelect')) {
      el('localAssistTopSelect').hidden = mode !== 'local';
      el('localAssistTopSelect').value = assistMode;
    }
    el('playBar').hidden = mode === 'study' || mode === 'setup';
    el('setupBar').hidden = mode !== 'setup';
    el('studyBar').hidden = mode !== 'study';
    el('moveLog').hidden = mode === 'study' || mode === 'setup';
    el('playBar').classList.toggle('eval-open', showEval && evalAllowed);

    el('undoBtn').disabled = state.history.length === 0 || (mode === 'online' && (!pvpSession?.isOpen() || pvpIsSpectator));
    el('redoBtn').disabled = mode === 'online' || state.redoStack.length === 0;
    el('evalBtn').disabled = !evalAllowed;
    el('evalBtn').setAttribute('aria-pressed', String(showEval && evalAllowed));
    evalStrengthSelect.hidden = !evalAllowed;
    const evalPill = el('evalProfilePill');
    if (evalPill) {
      const showPill = showEval && evalAllowed && mode !== 'setup';
      evalPill.hidden = !showPill;
      evalPill.classList.toggle('is-play-mode', mode !== 'study');
      const profKey = evalProfile === 'fast' ? 'evalFast' : (evalProfile === 'ultra' ? 'evalUltra' : 'evalDeep');
      evalPill.textContent = `◎ ${T(profKey)}`;
      evalPill.setAttribute('aria-label', `${T('evalStrengthLabel')}: ${T(profKey)}`);
    }
    el('swapBtn').disabled = mode === 'local' || (mode === 'online' && (!pvpSession?.isOpen() || pvpRole !== 'host'));
    const newGameBtn = el('newGameBtn');
    newGameBtn.disabled = mode === 'online' && (!pvpSession?.isOpen() || pvpIsSpectator);
    newGameBtn.classList.toggle('primary-btn', state.finished && mode !== 'study' && mode !== 'setup');
  }

  function render() {
    if (evalTimer) {
      clearTimeout(evalTimer);
      evalTimer = null;
    }
    renderDiscs();
    renderHoverAndGhost();
    renderMoveLog();
    renderStatus();
    renderOnlineUI();
    renderControls();
    if (mode === 'study') renderStudyBar();
    if (mode === 'setup') updateSetupUI();

    // Defer synchronous Bitboard eval until after any disc-drop animation lands so drops stay 60fps
    const cur = activeBoardState();
    const shouldEval = showEval && mode !== 'setup' && !cur.finished && !aiThinking && isEvalAllowedNow();
    if (!shouldEval) {
      evalResults = null;
      renderEvalPills();
    } else if (lastDropDurMs > 0) {
      evalResults = null;
      renderEvalPills();
      const waitMs = lastDropDurMs + 25;
      evalTimer = setTimeout(() => {
        evalTimer = null;
        computeEvalIfNeeded();
        renderEvalPills();
      }, waitMs);
    } else {
      computeEvalIfNeeded();
      renderEvalPills();
    }
  }

  function translate() {
    const code = currentLang();
    const t = messages[code];
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = t.title;
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
    el('pvpClose').setAttribute('aria-label', t.close);
    if (el('errorDismissBtn')) el('errorDismissBtn').setAttribute('aria-label', t.errorDismiss || t.close);
    el('quickShareBtn').setAttribute('aria-label', t.share);
    el('quickShareBtn').setAttribute('title', t.share);
    levelSelect.setAttribute('aria-label', t.level);
    evalStrengthSelect.setAttribute('aria-label', t.evalStrengthLabel);
    for (const sid of ['localAssistTopSelect', 'localAssistSelect', 'createAssistSelect', 'pvpActiveAssistSelect']) {
      if (el(sid)) el(sid).setAttribute('aria-label', t.assistLabel);
    }
    el('roomCodeInput').placeholder = t.enterCode;
    el('studySearch').placeholder = t.studySearchPlaceholder;
    if (el('ioImportInput')) el('ioImportInput').placeholder = t.ioImportPlaceholder;
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (t[key]) node.textContent = t[key];
    }
    const swatchNames = { warm: 'bgWarm', parchment: 'bgParchment', sage: 'bgSage', slate: 'bgSlate', walnut: 'bgWalnut', charcoal: 'bgCharcoal' };
    document.querySelectorAll('.bg-swatch').forEach(btn => {
      const lbl = t[swatchNames[btn.dataset.bgTheme]] || btn.dataset.bgTheme;
      btn.title = lbl;
      btn.setAttribute('aria-label', lbl);
    });
    if (el('bgColorPicker')) el('bgColorPicker').setAttribute('aria-label', t.bgCustom || t.bgThemeLabel);
    if (el('evalBar')) el('evalBar').setAttribute('aria-label', t.evalBarLabel || t.evaluate);
    if (studyDialog.open) renderStudyLibrary();
    render();
  }

  // PvP Dialog tab switching
  function selectPvpTab(tab) {
    el('pvpTabCreate').setAttribute('aria-pressed', String(tab === 'create'));
    el('pvpTabJoin').setAttribute('aria-pressed', String(tab === 'join'));
    el('pvpTabLocal').setAttribute('aria-pressed', String(tab === 'local'));
    el('pvpPaneCreate').hidden = tab !== 'create';
    el('pvpPaneJoin').hidden = tab !== 'join';
    el('pvpPaneLocal').hidden = tab !== 'local';
  }
  el('pvpTabCreate').onclick = () => selectPvpTab('create');
  el('pvpTabJoin').onclick = () => selectPvpTab('join');
  el('pvpTabLocal').onclick = () => selectPvpTab('local');

  // Event wiring
  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(storageKey, choice);
      else localStorage.removeItem(storageKey);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };
  window.addEventListener('languagechange', () => { if (!choice) translate(); });

  el('help').onclick = () => helpDialog.showModal();
  el('quickShareBtn').onclick = () => shareDialog.showModal();
  el('pvpRoomBadge').onclick = () => pvpDialog.showModal();
  el('menuBtn').onclick = () => modeDialog.showModal();
  el('resumeAiBtn').onclick = () => scheduleAIMove();

  el('soloAiBtn').onclick = () => {
    modeDialog.close();
    setMode('ai');
  };
  el('pvpModeBtn').onclick = () => {
    modeDialog.close();
    pvpDialog.showModal();
  };
  el('studyLibraryBtn').onclick = () => {
    modeDialog.close();
    renderStudyLibrary();
    studyDialog.showModal();
  };
  el('endgameBtn').onclick = () => {
    modeDialog.close();
    enterSetupMode();
  };

  el('backToStudyBtn').onclick = () => {
    if (!studyReturnBackup) return;
    cancelAI();
    studyGame = studyReturnBackup.game;
    studyStates = studyReturnBackup.states;
    studyPly = studyReturnBackup.ply;
    studyReturnBackup = null;
    mode = 'study';
    animatedPly = 0;
    render();
  };

  // Study Mode controls
  el('studySearch').oninput = () => renderStudyLibrary();
  el('studyFirstBtn').onclick = () => { stopStudyAuto(); studyPly = 0; animatedPly = 0; render(); };
  el('studyPrevBtn').onclick = () => {
    stopStudyAuto();
    if (studyPly > 0) { studyPly--; animatedPly = 0; render(); }
  };
  el('studyNextBtn').onclick = () => {
    stopStudyAuto();
    if (studyPly < studyStates.length - 1) {
      studyPly++;
      animatedPly = studyStates[studyPly].ply;
      render();
    }
  };
  el('studyPlayBtn').onclick = () => {
    if (studyAutoTimer) {
      stopStudyAuto();
      return;
    }
    if (studyPly >= studyStates.length - 1) studyPly = 0;
    el('studyPlayBtn').setAttribute('aria-pressed', 'true');
    el('studyPlayLabel').textContent = T('studyPause');
    studyAutoTimer = setInterval(() => {
      if (studyPly >= studyStates.length - 1) {
        stopStudyAuto();
        return;
      }
      studyPly++;
      animatedPly = studyStates[studyPly].ply;
      render();
    }, 850);
  };
  el('studyEvalBtn').onclick = () => {
    showEval = !showEval;
    render();
  };
  el('studyGuessBtn').onclick = () => {
    stopStudyAuto();
    studyGuess = !studyGuess;
    el('studyStatus').textContent = studyGuess ? T('studyGuessPrompt') : '';
    render();
  };
  if (el('studyNextGameBtn')) {
    el('studyNextGameBtn').onclick = () => {
      if (!Classics.GAMES.length) return;
      const idx = studyGame ? Classics.GAMES.findIndex(g => g.id === studyGame.id) : -1;
      const next = Classics.GAMES[(idx + 1) % Classics.GAMES.length];
      loadStudyGame(next);
    };
  }
  el('studyTakeoverBtn').onclick = () => {
    stopStudyAuto();
    const cur = studyStates[studyPly];
    studyReturnBackup = { game: studyGame, states: studyStates, ply: studyPly };
    state = E.cloneState(cur);
    count = state.ply;
    aiLevel = 6;
    levelSelect.value = '6';
    humanColor = state.turn;
    pausedForReview = false;
    mode = 'ai';
    animatedPly = 0;
    render();
  };
  el('studyShareBtn').onclick = () => shareDialog.showModal();
  el('studyListBtn').onclick = () => { stopStudyAuto(); renderStudyLibrary(); studyDialog.showModal(); };
  el('studyExitBtn').onclick = () => { stopStudyAuto(); setMode('ai'); };

  // Endgame Setup controls
  el('setupBrushRed').onclick = () => { setupBrush = E.RED; updateSetupUI(); renderHoverAndGhost(); };
  el('setupBrushYellow').onclick = () => { setupBrush = E.YELLOW; updateSetupUI(); renderHoverAndGhost(); };
  el('setupBrushClear').onclick = () => { setupBrush = E.EMPTY; updateSetupUI(); renderHoverAndGhost(); };
  el('setupTurnBtn').onclick = () => { setupTurn = E.otherPlayer(setupTurn); render(); };
  let setupClearConfirmUntil = 0;
  let setupClearConfirmTimer = null;
  el('setupClearBtn').onclick = ev => {
    const hasDiscs = setupBoard.some(v => v !== E.EMPTY);
    const btn = ev.currentTarget;
    if (hasDiscs && Date.now() > setupClearConfirmUntil) {
      setupClearConfirmUntil = Date.now() + 3000;
      btn.classList.add('confirm-pending');
      showToast(T('setupClear'), btn);
      if (setupClearConfirmTimer) clearTimeout(setupClearConfirmTimer);
      setupClearConfirmTimer = setTimeout(() => { setupClearConfirmUntil = 0; btn.classList.remove('confirm-pending'); }, 3000);
      return;
    }
    setupClearConfirmUntil = 0;
    btn.classList.remove('confirm-pending');
    if (setupClearConfirmTimer) { clearTimeout(setupClearConfirmTimer); setupClearConfirmTimer = null; }
    setupBoard = new Array(E.CELLS).fill(E.EMPTY);
    render();
  };
  el('setupCancelBtn').onclick = () => { mode = setupPrevMode === 'online' ? 'ai' : setupPrevMode; render(); };
  el('setupStartBtn').onclick = () => startFromSetup();
  el('setupShareBtn').onclick = () => shareDialog.showModal();

  levelSelect.onchange = () => {
    aiLevel = Number(levelSelect.value) || 4;
    savePrefs();
    evalResults = null;
    render();
  };

  evalStrengthSelect.onchange = () => {
    evalProfile = evalStrengthSelect.value || 'deep';
    savePrefs();
    if (showEval) render();
  };

  if (el('evalProfilePill')) {
    el('evalProfilePill').onclick = () => {
      const order = ['fast', 'deep', 'ultra'];
      evalProfile = order[(order.indexOf(evalProfile) + 1) % order.length];
      evalStrengthSelect.value = evalProfile;
      savePrefs();
      render();
    };
  }

  el('undoBtn').onclick = handleUndo;
  el('redoBtn').onclick = handleRedo;
  el('evalBtn').onclick = ev => {
    if (!isEvalAllowedNow()) {
      showToast(T('assistLocked'), ev.currentTarget);
      return;
    }
    showEval = !showEval;
    render();
  };
  el('swapBtn').onclick = handleSwap;
  el('newGameBtn').onclick = handleNewGame;

  // Save / Load Notation (merged into #shareDialog) actions
  el('ioDownloadTxtBtn').onclick = ev => handleDownloadTxtNotation(ev.currentTarget);
  el('ioImportBtn').onclick = ev => handleImportNotation(ev.currentTarget);

  // Local 2P Assist controls
  el('localAssistTopSelect').onchange = () => {
    assistMode = E.normalizeAssistMode(el('localAssistTopSelect').value);
    syncAssistSelects();
    if (!isEvalAllowedNow()) showEval = false;
    render();
  };
  el('localAssistSelect').onchange = () => {
    assistMode = E.normalizeAssistMode(el('localAssistSelect').value);
    syncAssistSelects();
    if (mode === 'local' && !isEvalAllowedNow()) showEval = false;
    render();
  };

  // Online P2P Assist consent controls
  el('pvpProposeAssistBtn').onclick = ev => {
    if (!pvpSession || !pvpSession.isOpen() || pvpIsSpectator) return;
    const proposed = E.normalizeAssistMode(el('pvpActiveAssistSelect').value);
    if (proposed === assistMode) return;
    const reqId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    pvpSession.send({ type: 'assist_req', assistMode: proposed, reqId });
    showToast(T('assistReqSent'), ev.currentTarget);
  };
  el('pvpConsentAcceptBtn').onclick = () => {
    if (!pvpSession || !pvpSession.isOpen()) return;
    if (pendingUndoReq) {
      const req = pendingUndoReq;
      pendingUndoReq = null;
      if (state.ply === req.seq && state.history.length > 0) {
        const prev = E.undoMove(state);
        if (prev) {
          state = prev;
          count = state.ply;
          animatedPly = 0;
          pvpSession.send({ type: 'undo_res', accept: true, seq: req.seq, reqId: req.reqId });
          if (pvpRole === 'host') broadcastSpectatorSync();
          showToast(T('undoApproved'));
        }
      }
      render();
      return;
    }
    if (!pendingAssistReq) return;
    const req = pendingAssistReq;
    pendingAssistReq = null;
    assistMode = E.normalizeAssistMode(req.assistMode);
    if (!isEvalAllowedNow()) showEval = false;
    syncAssistSelects();
    pvpSession.send({ type: 'assist_res', accept: true, assistMode, reqId: req.reqId });
    if (pvpRole === 'host') broadcastSpectatorSync();
    closeAllDialogs();
    showToast(T('assistApproved').replace('{mode}', assistModeLabel(assistMode)));
    render();
  };
  el('pvpConsentDeclineBtn').onclick = () => {
    if (!pvpSession || !pvpSession.isOpen()) return;
    if (pendingUndoReq) {
      const req = pendingUndoReq;
      pendingUndoReq = null;
      pvpSession.send({ type: 'undo_res', accept: false, seq: req.seq, reqId: req.reqId });
      showToast(T('undoDeclined'));
      render();
      return;
    }
    if (!pendingAssistReq) return;
    const req = pendingAssistReq;
    pendingAssistReq = null;
    pvpSession.send({ type: 'assist_res', accept: false, assistMode: req.assistMode, reqId: req.reqId });
    showToast(T('assistDeclined'));
    render();
  };

  // Share dialog actions
  el('shareBoardBtn').onclick = ev => handleShareBoardPng(ev.currentTarget);
  el('shareQrBtn').onclick = () => {
    const url = mode === 'online' && pvpRoomCode ? buildInviteUrl(pvpRoomCode) : buildPositionUrl();
    openQrPopup(url);
  };
  el('copyShareUrlBtn').onclick = ev => copyText(buildPositionUrl(), T('linkCopied'), ev.currentTarget);
  el('copyNotationBtn').onclick = ev => copyText(buildNotationText(), T('notationCopied'), ev.currentTarget);
  el('shareRoomLinkBtn').onclick = ev => {
    if (!pvpRoomCode) return;
    copyText(buildInviteUrl(pvpRoomCode), T('linkCopied'), ev.currentTarget);
  };
  el('shareRoomQrBtn').onclick = () => {
    if (!pvpRoomCode) return;
    openQrPopup(buildInviteUrl(pvpRoomCode));
  };

  // PvP dialog actions
  el('createRoomBtn').onclick = () => {
    const code = P2P.generateRoomCode();
    const initialAssist = E.normalizeAssistMode(el('createAssistSelect')?.value);
    startOnlineSession('host', code, initialAssist);
  };

  el('joinRoomBtn').onclick = () => {
    const code = P2P.sanitizeRoomCode(el('roomCodeInput').value);
    if (code.length < 4) return;
    startOnlineSession('guest', code);
  };

  el('startLocalBtn').onclick = () => {
    assistMode = E.normalizeAssistMode(el('localAssistSelect')?.value);
    syncAssistSelects();
    pvpDialog.close();
    setMode('local');
  };

  el('roomCodeInput').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      el('joinRoomBtn').click();
    }
  });

  el('copyLinkBtn').onclick = ev => {
    if (!pvpRoomCode) return;
    copyText(buildInviteUrl(pvpRoomCode), T('linkCopied'), ev.currentTarget);
  };

  el('leaveRoomBtn').onclick = () => {
    leaveOnlineRoom(true);
    pvpDialog.close();
  };

  // Allow clicking backdrop outside dialogs to dismiss cleanly
  for (const d of [modeDialog, studyDialog, shareDialog, qrDialog, pvpDialog, helpDialog]) {
    if (!d) continue;
    d.addEventListener('click', ev => { if (ev.target === d) d.close(); });
  }

  // Keyboard shortcuts: Esc dismisses banner, ? opens Help, 1-7 drop, arrows + Enter/Space, Ctrl/Cmd+Z undo
  window.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && errorBanner && !errorBanner.hidden) {
      errorBanner.hidden = true;
      return;
    }
    if (helpDialog.open || pvpDialog.open || modeDialog.open || shareDialog.open || qrDialog.open || studyDialog.open) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (ev.key === '?' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      ev.preventDefault();
      helpDialog.showModal();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (mode === 'study' || mode === 'setup') return;
      ev.preventDefault();
      handleUndo();
      return;
    }
    if (ev.key >= '1' && ev.key <= '7') {
      handleColumnClick(Number(ev.key) - 1);
    } else if (ev.key === 'ArrowLeft') {
      hoverCol = hoverCol <= 0 ? E.COLS - 1 : hoverCol - 1;
      renderHoverAndGhost();
    } else if (ev.key === 'ArrowRight') {
      hoverCol = hoverCol < 0 || hoverCol >= E.COLS - 1 ? 0 : hoverCol + 1;
      renderHoverAndGhost();
    } else if ((ev.key === 'Enter' || ev.key === ' ') && hoverCol >= 0) {
      ev.preventDefault();
      handleColumnClick(hoverCol);
    }
  });

  // Load ?pos=&turn=, ?moves=, or ?room= from URL on startup
  const params = new URLSearchParams(location.search);
  const initialPos = params.get('pos');
  const initialMoves = params.get('moves');
  if (initialPos && initialPos.length === E.CELLS) {
    const b = Classics.boardFromStr(initialPos);
    const turn = params.get('turn') === 'y' ? E.YELLOW : E.RED;
    if (b) {
      const loaded = E.loadCustomPosition(b, turn);
      if (loaded.ok) {
        state = loaded.state;
        count = state.ply;
        humanColor = state.turn;
        pausedForReview = false;
      }
    }
  } else if (initialMoves && /^[1-7]{1,42}$/.test(initialMoves)) {
    const cols = initialMoves.split('').map(ch => Number(ch) - 1);
    const loaded = E.replayMoves(cols);
    if (loaded) {
      state = loaded;
      count = state.ply;
      pausedForReview = (mode === 'ai' && !state.finished && state.turn !== humanColor);
    }
  }

  translate();

  const initialRoom = P2P.sanitizeRoomCode(params.get('room'));
  if (initialRoom.length >= 4) {
    selectPvpTab('join');
    el('roomCodeInput').value = initialRoom;
    pvpDialog.showModal();
    startOnlineSession('guest', initialRoom);
  }
})();
