'use strict';

const OthelloApp = (() => {
  const el = id => document.getElementById(id);
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PREFS_KEY = 'othello-master.prefs';
  const PREFS_SCHEMA_VERSION = 1;
  const LANG_KEY = 'othello-master.language';
  const SOUND_KEY = 'othello-master.sound';
  const THEME_KEY = 'othello-master.theme';
  const CLEAN_PUBLIC_URL = 'https://peterkuo.github.io/othello-master/';

  // R163: Eye-care background + functional chrome palettes
  const BG_PRESETS = {
    warm: { bg: '#f4f1e8', surface: '#fbf9f3', btn: '#e7e2d5', active: '#dcd5c4', ink: '#2c2a26', muted: '#5a544a', line: '#d6cfc0', accent: '#38574a', accentInk: '#ffffff', danger: '#9e3a32', dark: false },
    parchment: { bg: '#dfd9cb', surface: '#e8e2d5', btn: '#d5cebe', active: '#c8c0ae', ink: '#27231e', muted: '#524b41', line: '#c4bba8', accent: '#355245', accentInk: '#ffffff', danger: '#962820', dark: false },
    sage: { bg: '#d3dfd4', surface: '#dfe9e0', btn: '#c8d6c9', active: '#bacab9', ink: '#1e2820', muted: '#465448', line: '#b4c6b6', accent: '#2c5540', accentInk: '#ffffff', danger: '#962820', dark: false },
    slate: { bg: '#d4dce3', surface: '#e0e7ed', btn: '#c8d2dc', active: '#b9c5d1', ink: '#1d252d', muted: '#47535f', line: '#b2beca', accent: '#2b4f6e', accentInk: '#ffffff', danger: '#962820', dark: false },
    walnut: { bg: '#231f1b', surface: '#2e2923', btn: '#3a332b', active: '#473e34', ink: '#f3ece0', muted: '#c2b6a3', line: '#4d443a', accent: '#7da68d', accentInk: '#141c17', danger: '#d46058', dark: true },
    charcoal: { bg: '#161918', surface: '#202523', btn: '#2a312e', active: '#353e3a', ink: '#eef1ed', muted: '#b1bbb5', line: '#3b4440', accent: '#7bb396', accentInk: '#111814', danger: '#d46058', dark: true }
  };
  const BG_SWATCH_KEYS = { warm: 'bgWarm', parchment: 'bgParchment', sage: 'bgSage', slate: 'bgSlate', walnut: 'bgWalnut', charcoal: 'bgCharcoal' };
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
  function shiftRgb(rgb, d) { return [rgb[0] + d, rgb[1] + d, rgb[2] + d]; }
  function deriveCustomPalette(hex) {
    const rgb = hexToRgb(hex) || [244, 241, 232];
    const dark = relLum(rgb) < 0.32;
    return {
      bg: rgbToHex(...rgb),
      surface: rgbToHex(...shiftRgb(rgb, dark ? 14 : 11)),
      btn: rgbToHex(...shiftRgb(rgb, dark ? 26 : -14)),
      active: rgbToHex(...shiftRgb(rgb, dark ? 38 : -26)),
      line: rgbToHex(...shiftRgb(rgb, dark ? 44 : -32)),
      ink: dark ? '#f2f0eb' : '#1f1d1a',
      muted: dark ? '#c2beb5' : '#4a4640',
      accent: dark ? '#7cb396' : '#2f5242',
      accentInk: dark ? '#101814' : '#ffffff',
      danger: dark ? '#d46058' : '#9e3a32',
      dark
    };
  }
  function applyBgTheme(themeKey, customHex) {
    const p = themeKey === 'custom' ? deriveCustomPalette(customHex) : (BG_PRESETS[themeKey] || BG_PRESETS.warm);
    const root = document.documentElement.style;
    root.setProperty('--bg', p.bg);
    root.setProperty('--surface', p.surface);
    root.setProperty('--btn', p.btn);
    root.setProperty('--btn-active', p.active);
    root.setProperty('--ink', p.ink);
    root.setProperty('--muted', p.muted);
    root.setProperty('--line', p.line);
    root.setProperty('--accent', p.accent);
    root.setProperty('--accent-ink', p.accentInk);
    root.setProperty('--danger', p.danger);
    document.body.dataset.bgDark = p.dark ? '1' : '0';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', p.bg);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.setAttribute('aria-checked', sw.dataset.bgTheme === themeKey ? 'true' : 'false');
    }
    if (el('bgColorPicker')) {
      el('bgColorPicker').value = themeKey === 'custom' && /^#[0-9a-f]{6}$/i.test(customHex || '') ? customHex : p.bg;
    }
  }
  function updateEvalBar() {
    const bar = el('evalBar');
    const fill = el('evalBarThinFill');
    if (!bar || !fill) return;
    const cur = activeBoardState();
    if (!showEval || cur.over || aiThinking || mode === 'setup' || !canUseEval() || !evalCache.length) {
      bar.hidden = true;
      return;
    }
    const best = evalCache.reduce((a, b) => (b.winPct > a.winPct ? b : a), evalCache[0]);
    const blackPct = cur.turn === OthelloEngine.BLACK ? best.winPct : (100 - best.winPct);
    const pct = Math.max(2, Math.min(98, Math.round(blackPct)));
    const isDesk = window.matchMedia && window.matchMedia('(min-width: 720px) and (orientation: landscape)').matches;
    bar.hidden = false;
    fill.style.width = isDesk ? '100%' : (pct + '%');
    fill.style.height = isDesk ? (pct + '%') : '100%';
  }

  const BOARD_THEMES = {
    classic: { felt: '#225e42', cell: '#246245', last: '#2e7553', grid: '#16422d', border: '#133a27', coord: '#b8d7c5', star: '#133a27' },
    wood:    { felt: '#d4b47c', cell: '#dcc08d', last: '#e7cf9e', grid: '#9a7846', border: '#7b5d32', coord: '#281b0b', star: '#7b5d32' },
    slate:   { felt: '#667278', cell: '#707d84', last: '#7f8d94', grid: '#495358', border: '#3a4348', coord: '#e5ecef', star: '#3a4348' },
    dark:    { felt: '#1f282d', cell: '#242f35', last: '#2e3d45', grid: '#13191c', border: '#0f1417', coord: '#9db0b8', star: '#0f1417' }
  };

  const EVAL_BUDGET = { fast: 300, deep: 800, ultra: 1800 };

  const language = el('language');
  const helpDialog = el('helpDialog');
  const modesDialog = el('modesDialog');
  const ioDialog = el('ioDialog');
  const shareDialog = el('shareDialog');
  const qrDialog = el('qrDialog');
  const studyDialog = el('studyDialog');
  const pvpDialog = el('pvpDialog');
  const boardSvg = el('boardSvg');
  const appToast = el('appToast');

  function safeReadPrefs() {
    const defaults = { schemaVersion: PREFS_SCHEMA_VERSION, lang: null, sound: true, theme: 'classic', aiLevel: 4, evalSpeed: 'deep', bgTheme: 'warm', bgCustom: '#f4f1e8' };
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && parsed.schemaVersion === PREFS_SCHEMA_VERSION) {
          const lvl = Number(parsed.aiLevel);
          return {
            schemaVersion: PREFS_SCHEMA_VERSION,
            lang: typeof parsed.lang === 'string' ? matchLanguage(parsed.lang) || null : null,
            sound: typeof parsed.sound === 'boolean' ? parsed.sound : true,
            theme: typeof parsed.theme === 'string' && BOARD_THEMES[parsed.theme] ? parsed.theme : 'classic',
            aiLevel: Number.isInteger(lvl) && lvl >= 1 && lvl <= 6 ? lvl : 4,
            evalSpeed: Object.hasOwn(EVAL_BUDGET, parsed.evalSpeed) ? parsed.evalSpeed : 'deep',
            bgTheme: parsed.bgTheme === 'custom' || (typeof parsed.bgTheme === 'string' && Object.hasOwn(BG_PRESETS, parsed.bgTheme)) ? parsed.bgTheme : 'warm',
            bgCustom: typeof parsed.bgCustom === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.bgCustom) ? parsed.bgCustom : '#f4f1e8'
          };
        }
      }
    } catch {}
    // Safe fallback + legacy single-key migration
    try {
      const legacyLang = matchLanguage(localStorage.getItem(LANG_KEY)) || null;
      const legacySound = localStorage.getItem(SOUND_KEY) !== '0';
      const legacyThemeRaw = localStorage.getItem(THEME_KEY);
      const legacyTheme = legacyThemeRaw && BOARD_THEMES[legacyThemeRaw] ? legacyThemeRaw : 'classic';
      return { ...defaults, lang: legacyLang, sound: legacySound, theme: legacyTheme };
    } catch {
      return defaults;
    }
  }

  function safeSavePrefs() {
    try {
      const payload = {
        schemaVersion: PREFS_SCHEMA_VERSION,
        lang: langChoice || null,
        sound: Boolean(soundEnabled),
        theme: BOARD_THEMES[boardTheme] ? boardTheme : 'classic',
        aiLevel: Math.max(1, Math.min(6, Math.round(Number(aiLevel) || 4))),
        evalSpeed: Object.hasOwn(EVAL_BUDGET, evalSpeed) ? evalSpeed : 'deep',
        bgTheme,
        bgCustom
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
    } catch {}
  }

  function safeResetAllPrefs() {
    try { localStorage.removeItem(PREFS_KEY); } catch {}
    try { localStorage.removeItem(LANG_KEY); } catch {}
    try { localStorage.removeItem(SOUND_KEY); } catch {}
    try { localStorage.removeItem(THEME_KEY); } catch {}
  }

  const savedPrefs = safeReadPrefs();
  let langChoice = matchLanguage(new URLSearchParams(location.search).get('lang')) || savedPrefs.lang;
  let soundEnabled = savedPrefs.sound;
  let boardTheme = savedPrefs.theme;
  let bgTheme = savedPrefs.bgTheme || 'warm';
  let bgCustom = savedPrefs.bgCustom || '#f4f1e8';

  let mode = 'ai'; // 'ai' | 'local' | 'online' | 'study' | 'setup'
  let aiLevel = savedPrefs.aiLevel;
  let evalSpeed = savedPrefs.evalSpeed;
  let humanSide = OthelloEngine.BLACK;
  let showEval = false;
  let aiThinking = false;
  let aiTimer = null;
  let aiSignal = null;
  let evalSignal = null;
  let evalSeq = 0;
  let evalPending = false;
  let reviewPaused = false;
  let evalCache = [];
  let state = OthelloEngine.createInitialState();
  let lastFlipSet = new Set();
  let newGameConfirming = false;
  let newGameConfirmTimer = null;
  let lastClearedGame = null;

  // Study mode state
  let studyGame = null;
  let studyStates = [];
  let studyPly = 0;
  let studyGuess = false;
  let studyAutoTimer = null;
  let studyCat = 'all';
  let studyReturnBackup = null;

  // Setup mode state
  let setupBoard = OthelloEngine.createInitialBoard();
  let setupTurn = OthelloEngine.BLACK;
  let setupBrush = OthelloEngine.BLACK; // 1=black, 2=white, 0=empty
  let setupPrevMode = 'ai';

  // Online P2P & 2P Computer Assist state
  let assistMode = 'off'; // 'off' | 'both' | 'black' | 'white'
  let pvpSession = null;
  let pvpProto = null;
  let pvpRole = null;
  let pvpStatusKey = '';
  let pvpSpecCount = 0;
  let pvpIncomingAssistReq = null;
  let pvpPendingAssistReqId = null;
  let pvpReqSeq = 0;

  let toastTimer = null;
  let toastHideTimer = null;
  function hideToastNow() {
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
    if (!appToast) return;
    appToast.classList.remove('is-hiding');
    try {
      if (appToast.matches(':popover-open')) appToast.hidePopover();
    } catch {
      appToast.style.display = 'none';
    }
  }

  function showToast(text, anchorEl, options) {
    if (!appToast) return;
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
    if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
    const opts = options || {};
    const duration = Number(opts.duration) > 0 ? Number(opts.duration) : (opts.action ? 5000 : 1800);
    appToast.classList.remove('is-hiding');
    while (appToast.firstChild) appToast.removeChild(appToast.firstChild);
    const msgSpan = document.createElement('span');
    msgSpan.textContent = text;
    appToast.appendChild(msgSpan);
    if (opts.action && typeof opts.action.onClick === 'function') {
      const actBtn = document.createElement('button');
      actBtn.type = 'button';
      actBtn.className = 'toast-action-btn';
      actBtn.textContent = opts.action.label || t('undo');
      actBtn.onclick = () => {
        hideToastNow();
        opts.action.onClick();
      };
      appToast.appendChild(actBtn);
    }
    try {
      if (appToast.matches(':popover-open')) appToast.hidePopover();
      appToast.showPopover();
    } catch {
      appToast.style.display = 'inline-flex';
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const tw = appToast.offsetWidth || 160;
    const th = appToast.offsetHeight || 36;
    let left = Math.round((vw - tw) / 2);
    let top = Math.round(vh - th - 24);
    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const r = anchorEl.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        left = Math.round(r.left + r.width / 2 - tw / 2);
        top = Math.round(r.top - th - 10);
        if (top < 10) top = Math.round(r.bottom + 10);
      }
    }
    left = Math.max(8, Math.min(vw - tw - 8, left));
    top = Math.max(8, Math.min(vh - th - 8, top));
    appToast.style.left = left + 'px';
    appToast.style.top = top + 'px';

    toastTimer = setTimeout(() => {
      appToast.classList.add('is-hiding');
      toastHideTimer = setTimeout(() => {
        appToast.classList.remove('is-hiding');
        try { appToast.hidePopover(); } catch { appToast.style.display = 'none'; }
      }, 180);
    }, Math.max(400, duration - 180));
  }

  let errorShown = false;
  function showErrorFallback() {
    const banner = el('errorFallback');
    if (!banner || errorShown) return;
    errorShown = true;
    banner.hidden = false;
  }

  function installGlobalErrorHandlers() {
    window.addEventListener('error', ev => {
      if (ev && typeof ev.message === 'string' && /ResizeObserver loop/i.test(ev.message)) return;
      showErrorFallback();
    });
    window.addEventListener('unhandledrejection', ev => {
      const reason = ev && ev.reason;
      if (reason && reason.name === 'AbortError') return;
      showErrorFallback();
    });
  }

  let audioCtx = null;
  function playDiscSound(flipCount) {
    if (!soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'triangle';
      const baseFreq = 260 + Math.min(8, flipCount || 1) * 18;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } catch {}
  }

  function currentLang() {
    return langChoice || detectLanguage(navigator.languages, navigator.language);
  }

  function t(key) {
    const dict = messages[currentLang()] || messages.en;
    return dict[key] || (messages.en && messages.en[key]) || '';
  }

  function applyTheme(themeKey) {
    boardTheme = BOARD_THEMES[themeKey] ? themeKey : 'classic';
    try { localStorage.setItem(THEME_KEY, boardTheme); } catch {}
    safeSavePrefs();
    el('boardWrap').dataset.theme = boardTheme;
    el('helpThemeSelect').value = boardTheme;
    el('modesThemeSelect').value = boardTheme;
    renderBoard();
  }

  function initLanguages() {
    el('version').textContent = RELEASE;
    language.add(new Option('', 'auto'));
    for (const [code, text] of Object.entries(messages)) {
      language.add(new Option(text.name, code));
    }
  }

  function translate() {
    const code = currentLang();
    const dict = messages[code] || messages.en;
    document.documentElement.lang = code;
    document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
    document.title = dict.title || 'Othello';
    language.options[0].textContent = dict.auto;
    language.value = langChoice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      const node = el(id);
      if (node) node.setAttribute('aria-label', dict[id]);
    }
    el('closePvp').setAttribute('aria-label', dict.close);
    el('closeIo').setAttribute('aria-label', dict.close);
    if (el('errorDismissBtn')) el('errorDismissBtn').setAttribute('aria-label', dict.close);
    el('levelSelect').setAttribute('aria-label', dict.level);
    el('quickShareBtn').setAttribute('aria-label', t('share'));
    el('quickShareBtn').setAttribute('title', t('share'));
    el('roomInput').setAttribute('aria-label', dict.roomCode);
    el('studySearch').placeholder = t('studySearchPh');
    el('ioImportInput').placeholder = t('importPh');
    el('modesAssistSelect').setAttribute('aria-label', t('assistLabel'));
    el('pvpLobbyAssistSelect').setAttribute('aria-label', t('assistLabel'));
    el('pvpAssistSelect').setAttribute('aria-label', t('assistLabel'));
    for (const node of document.querySelectorAll('[data-text]')) {
      const k = node.dataset.text;
      if (dict[k]) node.textContent = dict[k];
    }
    if (newGameConfirming) {
      const lbl = el('newGameBtn')?.querySelector('.btn-label');
      if (lbl) lbl.textContent = t('confirmNewGame');
    }
    updateModeUI();
    updateStatusUI();
    updatePvpUI();
    renderMoveLog();
    if (mode === 'study') renderStudyBar();
    if (mode === 'setup') updateSetupUI();
    if (studyDialog.open) renderStudyLibrary();
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    }
    return node;
  }

  function activeBoardState() {
    if (mode === 'setup') {
      return {
        board: setupBoard,
        turn: setupTurn,
        over: false,
        winner: 0,
        counts: OthelloEngine.countDiscs(setupBoard),
        lastMove: null,
        moveNumber: 0,
        history: [],
        redoStack: []
      };
    }
    if (mode === 'study' && studyStates.length > 0) {
      return studyStates[studyPly];
    }
    return state;
  }

  function canHumanPlayNow() {
    if (mode === 'setup') return true;
    if (mode === 'study') return studyGuess && studyPly < studyStates.length - 1;
    if (state.over || aiThinking) return false;
    if (mode === 'local') return true;
    if (mode === 'ai') return state.turn === humanSide || reviewPaused;
    if (mode === 'online') {
      if (!pvpProto || !pvpSession || !pvpSession.isOpen()) return false;
      if (pvpProto.isSpectator()) return false;
      return state.turn === pvpProto.getMyColor();
    }
    return false;
  }

  function assistLabelFor(am) {
    if (am === 'both') return t('assistBoth');
    if (am === 'black') return t('assistBlack');
    if (am === 'white') return t('assistWhite');
    return t('assistOff');
  }

  function syncAssistSelects() {
    if (el('modesAssistSelect')) el('modesAssistSelect').value = assistMode;
    if (el('pvpLobbyAssistSelect')) el('pvpLobbyAssistSelect').value = assistMode;
    if (el('pvpAssistSelect')) el('pvpAssistSelect').value = assistMode;
  }

  function canUseEval() {
    const cur = activeBoardState();
    const myColor = pvpProto ? pvpProto.getMyColor() : 0;
    const isSpec = Boolean(pvpProto && pvpProto.isSpectator());
    return OthelloP2P.isAssistAllowed({
      mode,
      assistMode,
      turn: cur.turn,
      myColor,
      isSpectator: isSpec
    });
  }

  function cancelEvalJob() {
    if (evalSignal) {
      evalSignal.aborted = true;
      evalSignal = null;
    }
    evalPending = false;
    evalSeq++;
  }

  function computeEvalIfNeeded() {
    cancelEvalJob();
    const cur = activeBoardState();
    if (!showEval || cur.over || aiThinking || mode === 'setup' || !canUseEval()) {
      evalCache = [];
      return;
    }
    const oppLevel = mode === 'ai' ? aiLevel : 6;
    // Immediate lightweight preview so legal moves display smoothly while Egaroucid WASM computes
    evalCache = OthelloAI.evaluateMoves(cur, 2, { maxMs: 20, opponentLevel: oppLevel });
    if (typeof OthelloAI.evaluateMovesAsync !== 'function') return;
    const sig = { aborted: false };
    evalSignal = sig;
    evalPending = true;
    const seq = ++evalSeq;
    const snapshot = OthelloEngine.cloneState(cur);
    const prof = evalSpeed || 'deep';
    OthelloAI.evaluateMovesAsync(snapshot, 6, { profile: prof, signal: sig, opponentLevel: oppLevel }).then(list => {
      if (sig.aborted || seq !== evalSeq || !showEval || !canUseEval() || !list) return;
      evalPending = false;
      evalCache = list;
      renderBoard();
      updateStatusUI();
    }).catch(() => {
      if (seq === evalSeq) {
        evalPending = false;
        updateStatusUI();
      }
    });
  }

  function renderBoard() {
    const cur = activeBoardState();
    const th = BOARD_THEMES[boardTheme] || BOARD_THEMES.classic;
    const MARGIN = 24;
    const CELL = 49;
    const BOARD_PX = CELL * 8;
    const legalMoves = mode === 'setup'
      ? []
      : (canHumanPlayNow() || (showEval && canUseEval())) && !cur.over
        ? OthelloEngine.getLegalMoves(cur)
        : [];
    const legalMap = new Map(legalMoves.map(m => [m.idx, m]));
    const evalMap = new Map(evalCache.map(e => [e.idx, e]));
    updateEvalBar();

    while (boardSvg.firstChild) boardSvg.removeChild(boardSvg.firstChild);

    const defs = svgEl('defs');
    const gBlack = svgEl('radialGradient', { id: 'gBlack', cx: '35%', cy: '30%', r: '70%' });
    gBlack.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#525c56' }));
    gBlack.appendChild(svgEl('stop', { offset: '65%', 'stop-color': '#1d221f' }));
    gBlack.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0d100e' }));
    const gWhite = svgEl('radialGradient', { id: 'gWhite', cx: '35%', cy: '28%', r: '72%' });
    gWhite.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#ffffff' }));
    gWhite.appendChild(svgEl('stop', { offset: '70%', 'stop-color': '#ebe7da' }));
    gWhite.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#c8c2b0' }));
    defs.appendChild(gBlack);
    defs.appendChild(gWhite);
    boardSvg.appendChild(defs);

    boardSvg.appendChild(svgEl('rect', {
      x: MARGIN, y: MARGIN, width: BOARD_PX, height: BOARD_PX,
      rx: 6, fill: th.felt, stroke: th.border, 'stroke-width': 2
    }));

    const cols = 'abcdefgh';
    for (let i = 0; i < 8; i++) {
      const cx = MARGIN + i * CELL + CELL / 2;
      const cy = MARGIN + i * CELL + CELL / 2;
      const topLbl = svgEl('text', {
        x: cx, y: 15, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: th.coord
      });
      topLbl.textContent = cols[i];
      boardSvg.appendChild(topLbl);

      const leftLbl = svgEl('text', {
        x: 11, y: cy + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: th.coord
      });
      leftLbl.textContent = String(i + 1);
      boardSvg.appendChild(leftLbl);
    }

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const idx = OthelloEngine.indexOf(r, c);
        const x = MARGIN + c * CELL;
        const y = MARGIN + r * CELL;
        const cellVal = cur.board[idx];
        const isLegal = legalMap.has(idx);
        const isLast = cur.lastMove && cur.lastMove.idx === idx;
        const evalItem = evalMap.get(idx);
        const clickable = mode === 'setup' || (isLegal && canHumanPlayNow());

        const g = svgEl('g', {
          class: clickable ? 'cell-hit' : '',
          role: 'gridcell',
          'aria-label': OthelloEngine.coordToAlg(r, c),
          ...(clickable ? { tabindex: '0' } : {})
        });

        g.appendChild(svgEl('rect', {
          class: 'cell-bg',
          x, y, width: CELL, height: CELL,
          fill: isLast ? th.last : th.cell,
          stroke: th.grid,
          'stroke-width': 1
        }));

        if (isLast) {
          g.appendChild(svgEl('rect', {
            x: x + 2, y: y + 2, width: CELL - 4, height: CELL - 4,
            rx: 4, fill: 'none', stroke: '#e5b94c', 'stroke-width': 2
          }));
        }

        if (cellVal !== OthelloEngine.EMPTY) {
          const discG = svgEl('g', {
            class: lastFlipSet.has(idx) ? 'disc-group disc-flip' : 'disc-group'
          });
          discG.appendChild(svgEl('circle', {
            cx: x + CELL / 2, cy: y + CELL / 2 + 1.5, r: 19,
            fill: 'rgba(0,0,0,0.28)'
          }));
          discG.appendChild(svgEl('circle', {
            cx: x + CELL / 2, cy: y + CELL / 2, r: 18.5,
            fill: cellVal === OthelloEngine.BLACK ? 'url(#gBlack)' : 'url(#gWhite)',
            stroke: cellVal === OthelloEngine.BLACK ? '#38413b' : '#b7b19e',
            'stroke-width': 1
          }));
          if (isLast) {
            discG.appendChild(svgEl('circle', {
              cx: x + CELL / 2, cy: y + CELL / 2, r: 3.5,
              fill: '#e5b94c'
            }));
          }
          g.appendChild(discG);
        } else if (isLegal) {
          if (showEval && evalItem) {
            const isBest = evalItem.rank === 1;
            const badgeFill = isBest ? '#e5b94c' : 'rgba(20, 32, 26, 0.84)';
            const badgeText = isBest ? '#1c180c' : '#f1f7f3';
            g.appendChild(svgEl('rect', {
              x: x + 4, y: y + 12, width: CELL - 8, height: 24,
              rx: 6, fill: badgeFill,
              stroke: isBest ? '#fff2c2' : 'rgba(255,255,255,0.25)',
              'stroke-width': 1
            }));
            const labelText = evalItem.exact
              ? (evalItem.discDiff > 0
                ? t('evalExactWin') + '+' + evalItem.discDiff
                : evalItem.discDiff < 0
                  ? t('evalExactLoss') + Math.abs(evalItem.discDiff)
                  : t('evalExactDraw') + '0')
              : evalItem.winPct + '%';
            const label = svgEl('text', {
              x: x + CELL / 2, y: y + 28,
              'text-anchor': 'middle', 'font-size': labelText.length >= 4 ? 10 : 11, 'font-weight': 700,
              fill: badgeText
            });
            label.textContent = labelText;
            g.appendChild(label);
          } else if (canHumanPlayNow()) {
            g.appendChild(svgEl('circle', {
              cx: x + CELL / 2, cy: y + CELL / 2, r: 6,
              fill: cur.turn === OthelloEngine.BLACK ? 'rgba(18,22,20,0.48)' : 'rgba(255,255,248,0.68)'
            }));
          }
        }

        if (clickable) {
          g.addEventListener('click', () => onCellClick(r, c));
          g.addEventListener('keydown', ev => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              onCellClick(r, c);
            }
          });
        }
        boardSvg.appendChild(g);
      }
    }

    for (const [sr, sc] of [[2, 2], [2, 6], [6, 2], [6, 6]]) {
      boardSvg.appendChild(svgEl('circle', {
        cx: MARGIN + sc * CELL, cy: MARGIN + sr * CELL, r: 3.2,
        fill: th.star
      }));
    }
  }

  function updateModeUI() {
    const badge = el('modeBadge');
    badge.className = 'mode-badge';
    if (mode === 'ai') {
      badge.textContent = t('badgeAi');
    } else if (mode === 'local') {
      badge.textContent = t('badgeLocal');
      badge.classList.add('is-pvp');
    } else if (mode === 'online') {
      badge.textContent = (pvpProto && pvpProto.isSpectator()) ? t('badgeSpectating') : t('badgeOnline');
      badge.classList.add('is-pvp');
    } else if (mode === 'study') {
      badge.textContent = t('badgeStudy');
      badge.classList.add('is-study');
    } else if (mode === 'setup') {
      badge.textContent = t('badgeSetup');
      badge.classList.add('is-endgame');
    }

    el('levelSelect').hidden = mode !== 'ai';
    el('playBar').hidden = mode === 'study' || mode === 'setup';
    el('setupBar').hidden = mode !== 'setup';
    el('studyBar').hidden = mode !== 'study';
    el('moveLog').hidden = mode === 'study' || mode === 'setup';
  }

  function updateStatusUI() {
    const cur = activeBoardState();
    el('scoreBlack').textContent = String(cur.counts.black);
    el('scoreWhite').textContent = String(cur.counts.white);

    let text = '';
    if (mode === 'setup') {
      text = setupTurn === OthelloEngine.BLACK ? t('setupTurnBlack') : t('setupTurnWhite');
    } else if (cur.over) {
      if (cur.winner === OthelloEngine.BLACK) text = t('winBlack');
      else if (cur.winner === OthelloEngine.WHITE) text = t('winWhite');
      else text = t('draw');
    } else if (aiThinking) {
      text = t('thinking');
    } else if (cur.lastMove && cur.lastMove.passedOpponent) {
      text = cur.turn === OthelloEngine.WHITE ? t('passedBlack') : t('passedWhite');
    } else {
      text = cur.turn === OthelloEngine.BLACK ? t('turnBlack') : t('turnWhite');
    }
    if (showEval && !cur.over && !aiThinking && mode !== 'setup') {
      if (evalPending) {
        text += ' · ' + t('evalCalculating');
      } else if (evalCache.length > 0 && evalCache.some(e => e.exact)) {
        text += ' · ' + t('evalExactNote');
      }
    }
    el('statusText').textContent = text;

    const showResume = mode === 'ai' && !state.over && !aiThinking && reviewPaused && state.turn !== humanSide;
    el('resumeAiBtn').hidden = !showResume;
    el('backToStudyBtn').hidden = !(mode === 'ai' && studyReturnBackup);

    const allowUndo = (mode === 'ai' || mode === 'local') && !aiThinking && state.history.length > 0;
    const allowRedo = (mode === 'ai' || mode === 'local') && !aiThinking && state.redoStack.length > 0;
    const allowEval = canUseEval();
    el('undoBtn').disabled = !allowUndo;
    el('redoBtn').disabled = !allowRedo;
    el('swapBtn').disabled = mode !== 'ai' || aiThinking;
    el('evalBtn').disabled = !allowEval;
    el('evalBtn').setAttribute('aria-pressed', String(showEval && allowEval));
    el('evalSpeedSelect').disabled = !allowEval;
    el('soundToggle').checked = soundEnabled;

    const assistBadge = el('assistBadge');
    if ((mode === 'local' || mode === 'online') && assistMode !== 'off') {
      assistBadge.hidden = false;
      assistBadge.textContent = `◎ ${assistLabelFor(assistMode)}`;
    } else {
      assistBadge.hidden = true;
    }
    syncAssistSelects();
  }

  // Interactive scrollable move log
  function renderMoveLog() {
    const box = el('moveLog');
    if (mode === 'study' || mode === 'setup') return;
    while (box.firstChild) box.removeChild(box.firstChild);

    // Build timeline of snapshots: history[0..h-1], current state, redoStack[r-1..0]
    const timeline = [];
    for (let i = 0; i < state.history.length; i++) timeline.push(state.history[i]);
    const currentIdx = timeline.length;
    timeline.push(state);
    for (let i = state.redoStack.length - 1; i >= 0; i--) timeline.push(state.redoStack[i]);

    if (timeline.length <= 1) {
      box.classList.add('is-empty');
      const span = document.createElement('span');
      span.className = 'move-log-empty';
      span.textContent = t('moveLogEmpty');
      box.appendChild(span);
      return;
    }
    box.classList.remove('is-empty');

    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (currentIdx === 0 ? ' active' : '');
    startChip.textContent = t('studyStartChip');
    if (mode !== 'online') startChip.onclick = () => jumpToPly(0);
    else startChip.disabled = true;
    box.appendChild(startChip);

    for (let i = 1; i < timeline.length; i++) {
      const snap = timeline[i];
      const m = snap.lastMove;
      if (!m) continue;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (i === currentIdx ? ' active' : '') + (i > currentIdx ? ' future' : '');
      const dot = m.player === OthelloEngine.BLACK ? '●' : '○';
      const alg = OthelloEngine.coordToAlg(m.r, m.c);
      chip.textContent = `${i}. ${dot}${alg}`;
      if (mode !== 'online') chip.onclick = () => jumpToPly(i);
      else chip.disabled = true;
      box.appendChild(chip);
    }

    const activeChip = box.querySelector('.move-chip.active');
    if (activeChip && typeof activeChip.scrollIntoView === 'function') {
      try { activeChip.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    }
  }

  function jumpToPly(targetIdx) {
    if (mode === 'online' || aiThinking) return;
    resetNewGameConfirm();
    clearAiTimer();
    let curIdx = state.history.length;
    while (curIdx > targetIdx) {
      const r = OthelloEngine.undo(state);
      if (!r.ok) break;
      state = r.state;
      curIdx--;
    }
    while (curIdx < targetIdx) {
      const r = OthelloEngine.redo(state);
      if (!r.ok) break;
      state = r.state;
      curIdx++;
    }
    reviewPaused = true;
    lastFlipSet = new Set();
    renderAll();
  }

  function renderAll() {
    updateModeUI();
    computeEvalIfNeeded();
    renderBoard();
    updateStatusUI();
    renderMoveLog();
    if (mode === 'study') renderStudyBar();
    if (mode === 'setup') updateSetupUI();
  }

  function clearAiTimer() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    if (aiSignal) {
      aiSignal.aborted = true;
      aiSignal = null;
      if (typeof OthelloAI.cancel === 'function') OthelloAI.cancel();
    }
    aiThinking = false;
  }

  function maybeScheduleAI() {
    clearAiTimer();
    if (mode !== 'ai' || state.over || reviewPaused || state.turn === humanSide) return;
    aiThinking = true;
    cancelEvalJob();
    updateStatusUI();
    const sig = { aborted: false };
    aiSignal = sig;
    aiTimer = setTimeout(async () => {
      aiTimer = null;
      if (sig.aborted || mode !== 'ai' || state.over || reviewPaused || state.turn === humanSide) {
        if (aiSignal === sig) aiSignal = null;
        aiThinking = false;
        renderAll();
        return;
      }
      const snapshot = OthelloEngine.cloneState(state);
      let chosen = null;
      try {
        chosen = typeof OthelloAI.chooseMoveAsync === 'function'
          ? await OthelloAI.chooseMoveAsync(snapshot, aiLevel, { signal: sig })
          : OthelloAI.chooseMove(snapshot, aiLevel);
      } catch {
        if (!sig.aborted) chosen = OthelloAI.chooseMove(snapshot, aiLevel);
      }
      if (sig.aborted || mode !== 'ai' || state.over || reviewPaused || state.turn === humanSide) {
        if (aiSignal === sig) aiSignal = null;
        aiThinking = false;
        renderAll();
        return;
      }
      if (aiSignal === sig) aiSignal = null;
      aiThinking = false;
      if (chosen) {
        const res = OthelloEngine.applyMove(state, chosen.r, chosen.c);
        if (res.ok) {
          state = res.state;
          lastFlipSet = new Set(res.move.flips);
          playDiscSound(res.move.flips.length);
        }
      }
      renderAll();
      if (mode === 'ai' && !state.over && !reviewPaused && state.turn !== humanSide) {
        maybeScheduleAI();
      }
    }, 120);
  }

  function onCellClick(r, c) {
    if (mode === 'setup') {
      const idx = OthelloEngine.indexOf(r, c);
      if (setupBoard[idx] === setupBrush) {
        setupBoard[idx] = OthelloEngine.EMPTY;
      } else {
        setupBoard[idx] = setupBrush;
      }
      playDiscSound(1);
      renderAll();
      return;
    }

    if (mode === 'study') {
      if (!studyGuess || studyPly >= studyStates.length - 1) return;
      const expectedAlg = studyGame.moves[studyPly];
      const clickedAlg = OthelloEngine.coordToAlg(r, c);
      if (clickedAlg === expectedAlg) {
        studyPly++;
        const nextSt = studyStates[studyPly];
        lastFlipSet = new Set(nextSt.lastMove ? nextSt.lastMove.flips : []);
        playDiscSound(lastFlipSet.size);
        el('studyStatus').textContent = t('studyGuessRight');
        renderAll();
      } else {
        let wrongMsg = t('studyGuessWrong');
        const curSt = studyStates[studyPly];
        const expectedCoord = OthelloEngine.algToCoord(expectedAlg);
        if (curSt && expectedCoord) {
          const evals = evalCache.length > 0
            ? evalCache
            : OthelloAI.evaluateMoves(curSt, 2, { maxMs: 25, opponentLevel: 6 });
          const expIdx = OthelloEngine.indexOf(expectedCoord.r, expectedCoord.c);
          const clkIdx = OthelloEngine.indexOf(r, c);
          const expEv = evals.find(e => e.idx === expIdx);
          const clkEv = evals.find(e => e.idx === clkIdx);
          if (expEv && clkEv) {
            if (expEv.exact && clkEv.exact && Number.isFinite(expEv.discDiff) && Number.isFinite(clkEv.discDiff)) {
              const diffLoss = Math.max(0, Math.round(expEv.discDiff - clkEv.discDiff));
              if (diffLoss > 0) wrongMsg = t('studyGuessWrongDiff').replace('{n}', String(diffLoss));
            } else if (Number.isFinite(expEv.winPct) && Number.isFinite(clkEv.winPct)) {
              const pctLoss = Math.max(0, Math.round(expEv.winPct - clkEv.winPct));
              if (pctLoss >= 2) wrongMsg = t('studyGuessWrongPct').replace('{n}', String(pctLoss));
            }
          }
        }
        el('studyStatus').textContent = wrongMsg;
      }
      return;
    }

    if (!canHumanPlayNow()) return;

    if (mode === 'online') {
      if (!pvpProto || !pvpSession) return;
      const res = pvpProto.localMove(r, c);
      if (!res.ok) return;
      if (pvpRole === 'host') {
        state = res.state;
        lastFlipSet = new Set(state.lastMove ? state.lastMove.flips : []);
        playDiscSound(lastFlipSet.size);
        pvpSession.send(res.broadcast);
        pvpSession.sendToSpectators({ ...res.broadcast, spectator: true });
        renderAll();
      } else if (res.outgoing) {
        pvpSession.send(res.outgoing);
      }
      return;
    }

    // Playing a move from a reviewed past ply branches cleanly & resumes normal play
    const res = OthelloEngine.applyMove(state, r, c);
    if (!res.ok) return;
    resetNewGameConfirm();
    reviewPaused = false;
    state = res.state;
    lastFlipSet = new Set(res.move.flips);
    playDiscSound(res.move.flips.length);
    renderAll();
    maybeScheduleAI();
  }

  function resetNewGameConfirm() {
    if (newGameConfirmTimer) {
      clearTimeout(newGameConfirmTimer);
      newGameConfirmTimer = null;
    }
    if (!newGameConfirming) return;
    newGameConfirming = false;
    const btn = el('newGameBtn');
    if (btn) {
      btn.classList.remove('is-confirming');
      btn.removeAttribute('data-confirming');
      const lbl = btn.querySelector('.btn-label');
      if (lbl) lbl.textContent = t('newGameShort');
    }
  }

  function restoreLastClearedGame() {
    if (!lastClearedGame) return;
    const saved = lastClearedGame;
    lastClearedGame = null;
    clearAiTimer();
    stopStudyAuto();
    resetNewGameConfirm();
    mode = saved.mode;
    humanSide = saved.humanSide;
    reviewPaused = saved.reviewPaused;
    studyReturnBackup = saved.studyReturnBackup;
    state = saved.state;
    lastFlipSet = new Set();
    renderAll();
    showToast(t('gameRestored'), el('newGameBtn'));
    maybeScheduleAI();
  }

  function startNewGame(anchorEl) {
    const needsConfirm = (mode === 'ai' || mode === 'local') && state.moveNumber > 0 && !state.over;
    if (needsConfirm && !newGameConfirming) {
      newGameConfirming = true;
      const btn = el('newGameBtn');
      if (btn) {
        btn.classList.add('is-confirming');
        btn.setAttribute('data-confirming', '1');
        const lbl = btn.querySelector('.btn-label');
        if (lbl) lbl.textContent = t('confirmNewGame');
      }
      if (newGameConfirmTimer) clearTimeout(newGameConfirmTimer);
      newGameConfirmTimer = setTimeout(() => resetNewGameConfirm(), 4000);
      showToast(t('newGameConfirmHint'), anchorEl || btn, { duration: 3800 });
      return;
    }

    const clearedSnapshot = needsConfirm
      ? {
          state: OthelloEngine.cloneState(state),
          mode,
          humanSide,
          reviewPaused,
          studyReturnBackup
        }
      : null;
    resetNewGameConfirm();
    clearAiTimer();
    stopStudyAuto();
    reviewPaused = false;
    studyReturnBackup = null;
    lastFlipSet = new Set();
    if (mode === 'online' && pvpProto && pvpSession) {
      if (pvpRole === 'host') {
        const res = pvpProto.resetGame(true);
        if (res.ok) {
          state = res.state;
          pvpSession.send(res.broadcast);
          pvpSession.sendToSpectators({ ...res.broadcast, spectator: true });
          updatePvpUI();
        }
      } else if (!pvpProto.isSpectator()) {
        pvpSession.send({ type: 'newGame', swap: true });
      }
      renderAll();
      return;
    }
    if (mode === 'study' || mode === 'setup') mode = 'ai';
    state = OthelloEngine.createInitialState();
    renderAll();
    if (clearedSnapshot) {
      lastClearedGame = clearedSnapshot;
      showToast(t('newGameStarted'), anchorEl || el('newGameBtn'), {
        duration: 5000,
        action: { label: t('undoClear'), onClick: () => restoreLastClearedGame() }
      });
    }
    maybeScheduleAI();
  }

  function switchMode(nextMode) {
    resetNewGameConfirm();
    clearAiTimer();
    stopStudyAuto();
    reviewPaused = false;
    if (mode === 'online' && nextMode !== 'online') {
      leaveOnlineRoom();
    }
    mode = nextMode;
    if (nextMode !== 'ai') studyReturnBackup = null;
    if (nextMode === 'online') {
      if (!canUseEval()) showEval = false;
      pvpDialog.showModal();
    } else if (nextMode === 'ai' || nextMode === 'local') {
      state = OthelloEngine.createInitialState();
      lastFlipSet = new Set();
    }
    renderAll();
    maybeScheduleAI();
  }

  // =========================================================================
  // Study Mode (名局打譜)
  // =========================================================================
  function stopStudyAuto() {
    if (studyAutoTimer) { clearInterval(studyAutoTimer); studyAutoTimer = null; }
    const btn = el('studyPlayBtn');
    if (btn) btn.setAttribute('aria-pressed', 'false');
    const lbl = el('studyPlayLabel');
    if (lbl) lbl.textContent = t('studyPlay');
  }

  function loadStudyGame(game) {
    stopStudyAuto();
    clearAiTimer();
    if (mode === 'online') leaveOnlineRoom();
    studyGame = game;
    studyGuess = false;
    studyReturnBackup = null;
    el('studyStatus').textContent = '';

    let cur;
    if (game.startBoard) {
      const b = OthelloClassics.boardFromStr(game.startBoard);
      cur = {
        board: b,
        turn: game.startTurn || OthelloEngine.BLACK,
        over: false,
        winner: 0,
        counts: OthelloEngine.countDiscs(b),
        lastMove: null,
        moveNumber: 0,
        history: [],
        redoStack: []
      };
    } else {
      cur = OthelloEngine.createInitialState();
    }
    studyStates = [cur];
    for (let i = 0; i < game.moves.length; i++) {
      const c = OthelloEngine.algToCoord(game.moves[i]);
      if (!c) break;
      const r = OthelloEngine.applyMove(cur, c.r, c.c);
      if (!r.ok) break;
      cur = r.state;
      studyStates.push(cur);
    }
    studyPly = 0;
    mode = 'study';
    lastFlipSet = new Set();
    if (studyDialog.open) studyDialog.close();
    renderAll();
  }

  function renderStudyBar() {
    if (!studyGame) return;
    const lang = currentLang();
    el('studyTitle').textContent = OthelloClassics.getTitle(studyGame, lang);
    const note = OthelloClassics.getNote(studyGame, lang);
    const noteEl = el('studyNote');
    noteEl.textContent = note;
    noteEl.hidden = !note;

    const movesBox = el('studyMoves');
    while (movesBox.firstChild) movesBox.removeChild(movesBox.firstChild);

    const startChip = document.createElement('button');
    startChip.type = 'button';
    startChip.className = 'move-chip' + (studyPly === 0 ? ' active' : '');
    startChip.textContent = t('studyStartChip');
    startChip.onclick = () => { stopStudyAuto(); studyPly = 0; lastFlipSet = new Set(); renderAll(); };
    movesBox.appendChild(startChip);

    for (let i = 1; i < studyStates.length; i++) {
      const st = studyStates[i];
      const m = st.lastMove;
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'move-chip' + (i === studyPly ? ' active' : '');
      const dot = m.player === OthelloEngine.BLACK ? '●' : '○';
      chip.textContent = `${i}. ${dot}${OthelloEngine.coordToAlg(m.r, m.c)}`;
      chip.onclick = () => {
        stopStudyAuto();
        studyPly = i;
        lastFlipSet = new Set(m.flips);
        renderAll();
      };
      movesBox.appendChild(chip);
    }

    el('studyFirstBtn').disabled = studyPly === 0;
    el('studyPrevBtn').disabled = studyPly === 0;
    el('studyNextBtn').disabled = studyPly >= studyStates.length - 1;
    el('studyEvalBtn').setAttribute('aria-pressed', String(showEval));
    el('studyGuessBtn').setAttribute('aria-pressed', String(studyGuess));

    const activeChip = movesBox.querySelector('.move-chip.active');
    if (activeChip && typeof activeChip.scrollIntoView === 'function') {
      try { activeChip.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch {}
    }
  }

  function renderStudyLibrary() {
    const lang = currentLang();
    const catsEl = el('studyCats');
    while (catsEl.firstChild) catsEl.removeChild(catsEl.firstChild);
    const cats = [
      ['all', t('studyCatAll')],
      ['opening', t('studyCatOpening')],
      ['classic', t('studyCatClassic')],
      ['endgame', t('studyCatEndgame')]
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
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    for (const g of OthelloClassics.GAMES) {
      if (studyCat !== 'all' && g.cat !== studyCat) continue;
      const title = OthelloClassics.getTitle(g, lang);
      const note = OthelloClassics.getNote(g, lang);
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
  // Endgame Setup Mode (擺殘局)
  // =========================================================================
  function enterSetupMode() {
    clearAiTimer();
    stopStudyAuto();
    setupPrevMode = mode === 'setup' ? 'ai' : mode;
    const cur = activeBoardState();
    setupBoard = cur.board.slice();
    setupTurn = cur.turn;
    setupBrush = OthelloEngine.BLACK;
    mode = 'setup';
    showEval = false;
    lastFlipSet = new Set();
    renderAll();
  }

  function updateSetupUI() {
    el('setupBrushBlack').setAttribute('aria-pressed', String(setupBrush === OthelloEngine.BLACK));
    el('setupBrushWhite').setAttribute('aria-pressed', String(setupBrush === OthelloEngine.WHITE));
    el('setupBrushEmpty').setAttribute('aria-pressed', String(setupBrush === OthelloEngine.EMPTY));
    el('setupTurnBtn').textContent = setupTurn === OthelloEngine.BLACK ? t('setupTurnBlack') : t('setupTurnWhite');
  }

  function startFromSetup() {
    let turn = setupTurn;
    const hasCur = OthelloEngine.hasAnyLegalMove(setupBoard, turn);
    const opp = OthelloEngine.opponent(turn);
    const hasOpp = OthelloEngine.hasAnyLegalMove(setupBoard, opp);
    if (!hasCur && !hasOpp) {
      showToast(t('setupInvalid'), el('setupStartBtn'));
      return;
    }
    if (!hasCur && hasOpp) turn = opp;

    state = {
      board: setupBoard.slice(),
      turn,
      over: false,
      winner: 0,
      counts: OthelloEngine.countDiscs(setupBoard),
      lastMove: null,
      moveNumber: 0,
      history: [],
      redoStack: []
    };
    mode = 'ai';
    humanSide = turn;
    reviewPaused = false;
    studyReturnBackup = null;
    lastFlipSet = new Set();
    renderAll();
    maybeScheduleAI();
  }

  // =========================================================================
  // Share, URL Encoding, QR Popup, Board PNG Export
  // =========================================================================
  function buildCleanAppUrl() {
    if (location.protocol === 'file:') return CLEAN_PUBLIC_URL;
    try {
      const u = new URL(location.href);
      if (/^https?:$/.test(u.protocol) && !/^(localhost|127\.0\.0\.1)$/i.test(u.hostname)) {
        return u.origin + u.pathname;
      }
    } catch {}
    return CLEAN_PUBLIC_URL;
  }

  async function shareCleanApp(anchorBtn) {
    const cleanUrl = buildCleanAppUrl();
    if (navigator.share) {
      try {
        await navigator.share({
          title: t('title'),
          text: t('soloAiDesc'),
          url: cleanUrl
        });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyTextWithToast(cleanUrl, anchorBtn);
  }

  function buildPositionUrl() {
    const cur = activeBoardState();
    const pos = OthelloClassics.boardToStr(cur.board);
    const turn = cur.turn === OthelloEngine.WHITE ? 'w' : 'b';
    const base = location.protocol === 'file:' ? CLEAN_PUBLIC_URL : location.href;
    const u = new URL(base);
    u.searchParams.delete('room');
    u.searchParams.set('pos', pos);
    u.searchParams.set('turn', turn);
    return u.toString();
  }

  function buildPositionString() {
    const cur = activeBoardState();
    const pos = OthelloEngine.boardToStr(cur.board);
    const turn = cur.turn === OthelloEngine.WHITE ? 'w' : 'b';
    return `${pos} ${turn}`;
  }

  function buildGameNotation() {
    if (mode === 'study' && studyGame) {
      return studyGame.moves.map((m, i) => `${i + 1}. ${m}`).join(' ');
    }
    const moves = [];
    for (let i = 1; i < state.history.length; i++) {
      const m = state.history[i].lastMove;
      if (m) moves.push(OthelloEngine.coordToAlg(m.r, m.c));
    }
    if (state.lastMove) moves.push(OthelloEngine.coordToAlg(state.lastMove.r, state.lastMove.c));
    return moves.length > 0
      ? moves.map((m, i) => `${i + 1}. ${m}`).join(' ')
      : buildPositionString();
  }

  function downloadNotationTxt(anchorBtn) {
    const cur = activeBoardState();
    const lines = [
      `${t('title')} (${RELEASE})`,
      `Score: Black ${cur.counts.black} : White ${cur.counts.white}`,
      `Position: ${buildPositionString()}`,
      `Moves: ${buildGameNotation()}`
    ];
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' });
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', dlUrl);
    a.setAttribute('download', 'othello-notation.txt');
    a.click();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
    showToast(t('txtSaved'), anchorBtn);
  }

  function loadFromImportText(rawText, anchorBtn) {
    const parsed = OthelloEngine.parseImportText(rawText);
    if (!parsed.ok) {
      const msg = t('importInvalid');
      if (el('ioStatus')) el('ioStatus').textContent = msg;
      showToast(msg, anchorBtn);
      return false;
    }
    clearAiTimer();
    stopStudyAuto();
    if (mode === 'online') leaveOnlineRoom();
    studyReturnBackup = null;
    state = parsed.state;
    if (mode !== 'local') {
      mode = 'ai';
      humanSide = state.turn;
    }
    reviewPaused = false;
    lastFlipSet = new Set(state.lastMove ? state.lastMove.flips : []);
    if (el('ioStatus')) el('ioStatus').textContent = '';
    if (ioDialog.open) ioDialog.close();
    renderAll();
    showToast(t('importSuccess'));
    return true;
  }

  function renderQrInto(container, text) {
    while (container.firstChild) container.removeChild(container.firstChild);
    if (typeof QrEncode !== 'function') return;
    try {
      const svgStr = QrEncode(text, 'svg', { border: 2, scale: 1 });
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgStr, 'image/svg+xml');
      const svg = doc.documentElement;
      if (svg && svg.tagName.toLowerCase() === 'svg') {
        container.appendChild(document.importNode(svg, true));
      }
    } catch {}
  }

  function openQrPopup(url) {
    renderQrInto(el('qrPopupBox'), url);
    qrDialog.showModal();
  }

  async function copyTextWithToast(text, anchorBtn) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(t('copied'), anchorBtn);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); showToast(t('copied'), anchorBtn); } catch {}
      document.body.removeChild(ta);
    }
  }

  async function exportBoardPng(anchorBtn) {
    const cur = activeBoardState();
    const url = buildPositionUrl();
    const xml = new XMLSerializer().serializeToString(boardSvg);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 700;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f4f1e8';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 20, 20, 600, 600);
        ctx.fillStyle = '#2c2a26';
        ctx.font = 'bold 24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${t('title')}  ● ${cur.counts.black} : ○ ${cur.counts.white}`, 320, 668);

        canvas.toBlob(async pngBlob => {
          URL.revokeObjectURL(blobUrl);
          if (!pngBlob) return;
          const file = new File([pngBlob], 'othello-board.png', { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            try {
              await navigator.share({ title: t('title'), url, files: [file] });
              return;
            } catch {}
          }
          const dlUrl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.setAttribute('href', dlUrl);
          a.setAttribute('download', 'othello-board.png');
          a.click();
          setTimeout(() => URL.revokeObjectURL(dlUrl), 1500);
          await copyTextWithToast(url, anchorBtn);
          showToast(t('pngSaved'), anchorBtn);
        }, 'image/png');
      } catch {
        URL.revokeObjectURL(blobUrl);
      }
    };
    img.onerror = () => URL.revokeObjectURL(blobUrl);
    img.setAttribute('src', blobUrl);
  }

  // =========================================================================
  // Online P2P helpers
  // =========================================================================
  function buildRoomUrl(code) {
    if (location.protocol === 'file:') return code;
    const u = new URL(location.href);
    u.searchParams.delete('pos');
    u.searchParams.delete('turn');
    u.searchParams.set('room', code);
    return u.toString();
  }

  function clearConsentBanner() {
    pvpIncomingAssistReq = null;
    if (el('pvpConsentBanner')) el('pvpConsentBanner').hidden = true;
  }

  function showAssistConsentBanner(req) {
    pvpIncomingAssistReq = req;
    el('pvpConsentText').textContent = `${t('assistReqPrompt')} ${assistLabelFor(req.assistMode)}`;
    el('pvpConsentBanner').hidden = false;
  }

  function closePendingModals() {
    if (pvpDialog.open) pvpDialog.close();
    if (modesDialog.open) modesDialog.close();
  }

  function proposeOnlineAssist(nextMode, anchorBtn) {
    const normalized = OthelloP2P.normalizeAssistMode(nextMode);
    if (mode !== 'online' || !pvpSession || !pvpProto || pvpProto.isSpectator()) return;
    if (!pvpSession.isOpen()) {
      // Before guest connects, host can freely set initial room assist mode
      if (pvpRole === 'host') {
        assistMode = pvpProto.setAssistMode(normalized);
        syncAssistSelects();
        renderAll();
      }
      return;
    }
    if (normalized === assistMode) {
      closePendingModals();
      return;
    }
    const reqId = ++pvpReqSeq;
    pvpPendingAssistReqId = reqId;
    pvpSession.send({ type: 'assist_req', reqId, assistMode: normalized });
    showToast(t('assistReqSent'), anchorBtn);
  }

  function updatePvpUI() {
    const active = Boolean(pvpSession);
    el('pvpLobby').hidden = active;
    el('pvpActive').hidden = !active;
    if (!active) {
      el('onlineBadge').hidden = true;
      return;
    }
    el('roomCodeDisplay').textContent = pvpSession.roomCode;
    el('pvpStatus').textContent = pvpStatusKey ? t(pvpStatusKey) : '';

    let roleText = '';
    if (pvpProto) {
      if (pvpProto.isSpectator()) roleText = t('spectating');
      else roleText = pvpProto.getMyColor() === OthelloEngine.BLACK ? t('youAreBlack') : t('youAreWhite');
    }
    el('pvpRoleBadge').textContent = roleText;

    const specBadge = el('pvpSpecBadge');
    if (pvpSpecCount > 0) {
      specBadge.hidden = false;
      specBadge.textContent = `${t('spectators')}: ${pvpSpecCount}`;
    } else {
      specBadge.hidden = true;
    }

    const isSpec = Boolean(pvpProto && pvpProto.isSpectator());
    if (el('pvpAssistBox')) el('pvpAssistBox').hidden = isSpec;
    syncAssistSelects();

    const topBadge = el('onlineBadge');
    topBadge.hidden = false;
    topBadge.textContent = `#${pvpSession.roomCode} · ${roleText}`;
  }

  function leaveOnlineRoom() {
    clearConsentBanner();
    pvpPendingAssistReqId = null;
    if (pvpSession) {
      pvpSession.close();
      pvpSession = null;
    }
    pvpProto = null;
    pvpRole = null;
    pvpStatusKey = '';
    pvpSpecCount = 0;
    if (location.protocol !== 'file:') {
      const u = new URL(location.href);
      if (u.searchParams.has('room')) {
        u.searchParams.delete('room');
        history.replaceState(null, '', u);
      }
    }
    updatePvpUI();
  }

  function startOnlineSession(role, code) {
    leaveOnlineRoom();
    const clean = OthelloP2P.sanitizeRoomCode(code) || OthelloP2P.generateRoomCode();
    pvpRole = role;
    const initialAssist = role === 'host' ? assistMode : 'off';
    pvpProto = OthelloP2P.createProtocol(OthelloEngine, role, OthelloEngine.BLACK, initialAssist);
    assistMode = pvpProto.getAssistMode();
    state = pvpProto.getState();
    lastFlipSet = new Set();
    pvpStatusKey = 'connecting';

    const callbacks = {
      onStatus(status, detail) {
        if (status === 'waiting') pvpStatusKey = 'waitingGuest';
        else if (status === 'connecting' || status === 'signaling') pvpStatusKey = 'connecting';
        else if (status === 'connected') {
          pvpStatusKey = 'connected';
          if (role === 'host') pvpSession.send(pvpProto.makeSyncPacket());
          if (pvpDialog.open) pvpDialog.close();
        } else if (status === 'disconnected') {
          pvpStatusKey = 'disconnected';
          clearConsentBanner();
        } else if (status === 'error') {
          if (detail === 'roomNotFound') pvpStatusKey = 'roomNotFound';
          else if (detail === 'roomTaken') pvpStatusKey = 'roomTaken';
          else pvpStatusKey = 'connError';
        }
        updatePvpUI();
        renderAll();
      },
      onSpectator(ev, count, sendOne) {
        pvpSpecCount = count;
        if (ev === 'joined' && sendOne && pvpProto) {
          sendOne(pvpProto.makeSyncPacket({ spectator: true }));
        }
        updatePvpUI();
      },
      onMessage(pkt) {
        if (!pvpProto) return;
        const res = pvpProto.handlePacket(pkt);
        if (res.event === 'assist_req') {
          showAssistConsentBanner({ reqId: res.reqId, assistMode: res.assistMode });
          return;
        }
        if (res.event === 'assist_res') {
          if (pvpPendingAssistReqId !== null && res.reqId !== pvpPendingAssistReqId) return;
          pvpPendingAssistReqId = null;
          if (res.ok) {
            assistMode = pvpProto.getAssistMode();
            if (!canUseEval()) showEval = false;
            closePendingModals();
            showToast(`${t('assistApproved')} ${assistLabelFor(assistMode)}`);
          } else {
            syncAssistSelects();
            showToast(t('assistDeclined'));
          }
          updatePvpUI();
          renderAll();
          return;
        }
        if (res.accepted) {
          state = res.state;
          if (res.assistMode) assistMode = res.assistMode;
          if (!canUseEval()) showEval = false;
          lastFlipSet = new Set(state.lastMove ? state.lastMove.flips : []);
          if (lastFlipSet.size > 0) playDiscSound(lastFlipSet.size);
          if (role === 'host' && res.broadcast) {
            pvpSession.send(res.broadcast);
            pvpSession.sendToSpectators({ ...res.broadcast, spectator: true });
          }
          updatePvpUI();
          renderAll();
        } else if (role === 'host' && res.resync) {
          pvpSession.send(res.resync);
        }
      }
    };

    pvpSession = role === 'host'
      ? OthelloP2P.createRoom('othello', clean, callbacks)
      : OthelloP2P.joinRoom('othello', clean, callbacks);

    renderQrInto(el('qrBox'), buildRoomUrl(clean));
    updatePvpUI();
    renderAll();
  }

  function bindEvents() {
    language.onchange = () => {
      langChoice = matchLanguage(language.value);
      try {
        if (langChoice) localStorage.setItem(LANG_KEY, langChoice);
        else localStorage.removeItem(LANG_KEY);
      } catch {}
      safeSavePrefs();
      if (location.protocol !== 'file:') {
        const url = new URL(location.href);
        url.searchParams.delete('lang');
        history.replaceState(null, '', url);
      }
      translate();
    };
    window.addEventListener('languagechange', () => { if (!langChoice) translate(); });

    el('help').onclick = () => helpDialog.showModal();
    el('soundToggle').onchange = e => {
      soundEnabled = Boolean(e.target.checked);
      try { localStorage.setItem(SOUND_KEY, soundEnabled ? '1' : '0'); } catch {}
      safeSavePrefs();
      if (soundEnabled) playDiscSound(2);
    };

    el('helpThemeSelect').onchange = e => applyTheme(e.target.value);
    el('modesThemeSelect').onchange = e => applyTheme(e.target.value);

    el('levelSelect').onchange = e => {
      aiLevel = Math.max(1, Math.min(6, Number(e.target.value) || 4));
      safeSavePrefs();
      if (showEval && mode === 'ai') renderAll();
    };

    el('evalSpeedSelect').onchange = e => {
      evalSpeed = Object.hasOwn(EVAL_BUDGET, e.target.value) ? e.target.value : 'deep';
      safeSavePrefs();
      if (showEval) renderAll();
    };

    if (el('errorReloadBtn')) {
      el('errorReloadBtn').onclick = () => {
        try { location.replace(location.href); } catch { location.assign(location.href); }
      };
    }
    if (el('errorResetBtn')) {
      el('errorResetBtn').onclick = () => {
        safeResetAllPrefs();
        try { location.replace(location.href); } catch { location.assign(location.href); }
      };
    }
    if (el('errorDismissBtn')) {
      el('errorDismissBtn').onclick = () => {
        const banner = el('errorFallback');
        if (banner) banner.hidden = true;
      };
    }

    pvpDialog.addEventListener('close', () => {
      if (mode === 'online' && !pvpSession) {
        mode = 'ai';
        renderAll();
      }
    });

    document.addEventListener('keydown', ev => {
      if (ev.defaultPrevented || ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const openDialog = document.querySelector('dialog[open]');
      if (ev.key === 'Escape' && openDialog) {
        ev.preventDefault();
        openDialog.close();
        return;
      }
      const target = ev.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (target && target.isContentEditable)) return;
      if (ev.key === '?' && !openDialog) {
        ev.preventDefault();
        helpDialog.showModal();
      } else if (!openDialog && ev.key === 'ArrowLeft') {
        if (mode === 'study' && !el('studyPrevBtn').disabled) {
          ev.preventDefault();
          el('studyPrevBtn').click();
        } else if ((mode === 'ai' || mode === 'local') && !el('undoBtn').disabled) {
          ev.preventDefault();
          el('undoBtn').click();
        }
      } else if (!openDialog && ev.key === 'ArrowRight') {
        if (mode === 'study' && !el('studyNextBtn').disabled) {
          ev.preventDefault();
          el('studyNextBtn').click();
        } else if ((mode === 'ai' || mode === 'local') && !el('redoBtn').disabled) {
          ev.preventDefault();
          el('redoBtn').click();
        }
      }
    });

    el('quickShareBtn').onclick = () => {
      el('shareOnlineSection').hidden = !(mode === 'online' && pvpSession);
      shareDialog.showModal();
    };

    el('menuBtn').onclick = () => { syncAssistSelects(); modesDialog.showModal(); };
    el('soloAiBtn').onclick = () => { modesDialog.close(); switchMode('ai'); };
    el('local2pBtn').onclick = () => { modesDialog.close(); switchMode('local'); };
    el('onlineP2pBtn').onclick = () => { modesDialog.close(); switchMode('online'); };
    el('studyLibraryBtn').onclick = () => { modesDialog.close(); renderStudyLibrary(); studyDialog.showModal(); };
    el('endgameBtn').onclick = () => { modesDialog.close(); enterSetupMode(); };
    el('ioMenuBtn').onclick = () => {
      modesDialog.close();
      el('ioStatus').textContent = '';
      ioDialog.showModal();
    };

    // 2P Computer Assist selectors & Online consent banner
    el('modesAssistSelect').onchange = e => {
      const next = OthelloP2P.normalizeAssistMode(e.target.value);
      if (mode === 'online' && pvpSession && pvpSession.isOpen()) {
        proposeOnlineAssist(next, e.target);
        syncAssistSelects();
      } else {
        assistMode = next;
        if (pvpProto && pvpRole === 'host') pvpProto.setAssistMode(assistMode);
        if (!canUseEval()) showEval = false;
        renderAll();
      }
    };
    el('pvpLobbyAssistSelect').onchange = e => {
      assistMode = OthelloP2P.normalizeAssistMode(e.target.value);
      syncAssistSelects();
    };
    el('pvpProposeAssistBtn').onclick = e => {
      const next = el('pvpAssistSelect').value;
      proposeOnlineAssist(next, e.currentTarget);
    };
    el('pvpAcceptBtn').onclick = () => {
      const req = pvpIncomingAssistReq;
      clearConsentBanner();
      if (!req || !pvpSession || !pvpProto) return;
      assistMode = pvpProto.setAssistMode(req.assistMode);
      pvpSession.send({ type: 'assist_res', reqId: req.reqId, ok: true, assistMode });
      if (pvpRole === 'host') {
        pvpSession.sendToSpectators(pvpProto.makeSyncPacket({ spectator: true }));
      }
      if (!canUseEval()) showEval = false;
      closePendingModals();
      showToast(`${t('assistApproved')} ${assistLabelFor(assistMode)}`);
      updatePvpUI();
      renderAll();
    };
    el('pvpDeclineBtn').onclick = () => {
      const req = pvpIncomingAssistReq;
      clearConsentBanner();
      if (!req || !pvpSession) return;
      pvpSession.send({ type: 'assist_res', reqId: req.reqId, ok: false, assistMode });
    };

    // Save / Load Notation Dialog controls
    el('ioCopyPosBtn').onclick = e => copyTextWithToast(buildPositionString(), e.currentTarget);
    el('ioCopyMovesBtn').onclick = e => copyTextWithToast(buildGameNotation(), e.currentTarget);
    el('ioDownloadTxtBtn').onclick = e => downloadNotationTxt(e.currentTarget);
    el('ioLoadBtn').onclick = e => loadFromImportText(el('ioImportInput').value, e.currentTarget);

    // Joined Action Bar
    el('undoBtn').onclick = () => {
      if ((mode !== 'ai' && mode !== 'local') || aiThinking) return;
      resetNewGameConfirm();
      const res = OthelloEngine.undo(state);
      if (!res.ok) return;
      state = res.state;
      reviewPaused = true;
      lastFlipSet = new Set();
      renderAll();
    };

    el('redoBtn').onclick = () => {
      if ((mode !== 'ai' && mode !== 'local') || aiThinking) return;
      resetNewGameConfirm();
      const res = OthelloEngine.redo(state);
      if (!res.ok) return;
      state = res.state;
      reviewPaused = true;
      lastFlipSet = new Set(state.lastMove ? state.lastMove.flips : []);
      renderAll();
    };

    el('swapBtn').onclick = () => {
      if (mode !== 'ai' || aiThinking) return;
      resetNewGameConfirm();
      humanSide = OthelloEngine.opponent(humanSide);
      reviewPaused = false;
      renderAll();
      maybeScheduleAI();
    };

    el('evalBtn').onclick = () => {
      if (!canUseEval()) return;
      showEval = !showEval;
      renderAll();
    };

    el('newGameBtn').onclick = e => startNewGame(e.currentTarget);

    el('resumeAiBtn').onclick = () => {
      reviewPaused = false;
      renderAll();
      maybeScheduleAI();
    };

    el('backToStudyBtn').onclick = () => {
      if (!studyReturnBackup) return;
      clearAiTimer();
      studyGame = studyReturnBackup.game;
      studyStates = studyReturnBackup.states;
      studyPly = studyReturnBackup.ply;
      studyReturnBackup = null;
      mode = 'study';
      lastFlipSet = new Set();
      renderAll();
    };

    // Study Mode controls
    el('studySearch').oninput = () => renderStudyLibrary();
    el('studyFirstBtn').onclick = () => { stopStudyAuto(); studyPly = 0; lastFlipSet = new Set(); renderAll(); };
    el('studyPrevBtn').onclick = () => {
      stopStudyAuto();
      if (studyPly > 0) { studyPly--; lastFlipSet = new Set(); renderAll(); }
    };
    el('studyNextBtn').onclick = () => {
      stopStudyAuto();
      if (studyPly < studyStates.length - 1) {
        studyPly++;
        const st = studyStates[studyPly];
        lastFlipSet = new Set(st.lastMove ? st.lastMove.flips : []);
        playDiscSound(lastFlipSet.size);
        renderAll();
      }
    };
    el('studyPlayBtn').onclick = () => {
      if (studyAutoTimer) {
        stopStudyAuto();
        return;
      }
      if (studyPly >= studyStates.length - 1) studyPly = 0;
      el('studyPlayBtn').setAttribute('aria-pressed', 'true');
      el('studyPlayLabel').textContent = t('studyPause');
      studyAutoTimer = setInterval(() => {
        if (studyPly >= studyStates.length - 1) {
          stopStudyAuto();
          return;
        }
        studyPly++;
        const st = studyStates[studyPly];
        lastFlipSet = new Set(st.lastMove ? st.lastMove.flips : []);
        playDiscSound(lastFlipSet.size);
        renderAll();
      }, 850);
    };
    el('studyEvalBtn').onclick = () => {
      showEval = !showEval;
      renderAll();
    };
    el('studyGuessBtn').onclick = () => {
      stopStudyAuto();
      studyGuess = !studyGuess;
      el('studyStatus').textContent = studyGuess ? t('studyGuessPrompt') : '';
      renderAll();
    };
    el('studyTakeoverBtn').onclick = () => {
      stopStudyAuto();
      const cur = studyStates[studyPly];
      studyReturnBackup = { game: studyGame, states: studyStates, ply: studyPly };
      state = OthelloEngine.cloneState(cur);
      state.history = [];
      state.redoStack = [];
      aiLevel = 6;
      el('levelSelect').value = '6';
      humanSide = state.turn;
      reviewPaused = false;
      mode = 'ai';
      renderAll();
    };
    el('studyShareBtn').onclick = () => {
      el('shareOnlineSection').hidden = true;
      shareDialog.showModal();
    };
    el('studyListBtn').onclick = () => { stopStudyAuto(); renderStudyLibrary(); studyDialog.showModal(); };
    el('studyExitBtn').onclick = () => { stopStudyAuto(); switchMode('ai'); };

    // Setup Mode controls
    el('setupBrushBlack').onclick = () => { setupBrush = OthelloEngine.BLACK; updateSetupUI(); };
    el('setupBrushWhite').onclick = () => { setupBrush = OthelloEngine.WHITE; updateSetupUI(); };
    el('setupBrushEmpty').onclick = () => { setupBrush = OthelloEngine.EMPTY; updateSetupUI(); };
    el('setupTurnBtn').onclick = () => { setupTurn = OthelloEngine.opponent(setupTurn); renderAll(); };
    el('setupClearBtn').onclick = () => { setupBoard = new Array(64).fill(OthelloEngine.EMPTY); renderAll(); };
    el('setupResetBtn').onclick = () => { setupBoard = OthelloEngine.createInitialBoard(); setupTurn = OthelloEngine.BLACK; renderAll(); };
    el('setupCancelBtn').onclick = () => { mode = setupPrevMode === 'online' ? 'ai' : setupPrevMode; renderAll(); };
    el('setupStartBtn').onclick = () => startFromSetup();
    el('setupShareBtn').onclick = () => {
      el('shareOnlineSection').hidden = true;
      shareDialog.showModal();
    };

    // Share Dialog controls
    el('shareAppBtn').onclick = e => shareCleanApp(e.currentTarget);
    el('shareBoardImgBtn').onclick = e => exportBoardPng(e.currentTarget);
    el('shareShowQrBtn').onclick = () => { shareDialog.close(); openQrPopup(buildPositionUrl()); };
    el('shareCopyLinkBtn').onclick = e => copyTextWithToast(buildPositionUrl(), e.currentTarget);
    el('shareCopyNotationBtn').onclick = e => copyTextWithToast(buildGameNotation(), e.currentTarget);
    el('shareRoomLinkBtn').onclick = e => {
      if (pvpSession) copyTextWithToast(buildRoomUrl(pvpSession.roomCode), e.currentTarget);
    };
    el('shareRoomQrBtn').onclick = () => {
      if (pvpSession) { shareDialog.close(); openQrPopup(buildRoomUrl(pvpSession.roomCode)); }
    };

    // Online P2P Dialog controls
    el('onlineBadge').onclick = () => { if (mode === 'online') pvpDialog.showModal(); };
    el('createRoomBtn').onclick = () => startOnlineSession('host', OthelloP2P.generateRoomCode());
    el('joinRoomBtn').onclick = () => {
      const code = OthelloP2P.sanitizeRoomCode(el('roomInput').value);
      if (code.length >= 4) startOnlineSession('guest', code);
    };
    el('leaveRoomBtn').onclick = () => {
      leaveOnlineRoom();
      if (pvpDialog.open) pvpDialog.close();
      switchMode('ai');
    };
    el('copyLinkBtn').onclick = e => {
      if (pvpSession) copyTextWithToast(buildRoomUrl(pvpSession.roomCode), e.currentTarget);
    };
  }

  function init() {
    installGlobalErrorHandlers();
    initLanguages();
    bindEvents();
    el('levelSelect').value = String(aiLevel);
    el('evalSpeedSelect').value = evalSpeed;
    applyTheme(boardTheme);
    applyBgTheme(bgTheme, bgCustom);
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      sw.addEventListener('click', () => {
        bgTheme = sw.dataset.bgTheme || 'warm';
        safeSavePrefs();
        applyBgTheme(bgTheme, bgCustom);
      });
    }
    if (el('bgColorPicker')) {
      el('bgColorPicker').addEventListener('input', () => {
        bgTheme = 'custom';
        bgCustom = el('bgColorPicker').value;
        safeSavePrefs();
        applyBgTheme('custom', bgCustom);
      });
    }
    translate();
    for (const sw of document.querySelectorAll('.bg-swatch')) {
      const lbl = t(BG_SWATCH_KEYS[sw.dataset.bgTheme] || 'bgWarm');
      if (lbl) { sw.setAttribute('aria-label', lbl); sw.title = lbl; }
    }
    if (el('bgThemeSwatches')) el('bgThemeSwatches').setAttribute('aria-label', t('bgThemeLabel'));
    if (el('bgColorPicker')) { el('bgColorPicker').setAttribute('aria-label', t('bgCustom')); el('bgColorPicker').title = t('bgCustom'); }

    const params = new URLSearchParams(location.search);
    const roomParam = OthelloP2P.sanitizeRoomCode(params.get('room'));
    const posParam = params.get('pos');
    const movesParam = params.get('moves');
    if (roomParam.length >= 4) {
      mode = 'online';
      pvpDialog.showModal();
      startOnlineSession('guest', roomParam);
    } else if (posParam || movesParam) {
      const parsed = OthelloEngine.parseImportText(location.search);
      if (parsed.ok) {
        state = parsed.state;
        humanSide = state.turn;
      }
    }
    renderAll();
    if (typeof OthelloAI.warmup === 'function') OthelloAI.warmup();
  }

  init();

  return {
    isGameActive: () => state.moveNumber > 0 && !state.over
  };
})();
