// One-way UI sync: copies shared MIT UI files from sibling ../othello into othello-master (GPL-3.0-or-later).
// Never copies back to ../othello and never overwrites ai.js, config.js, LICENSE, vendor/, or sw.js.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceApp = resolve(root, '../othello');

const SHARED_FILES = ['engine.js', 'classics.js', 'style.css', 'qr.js', 'pvp.js'];

const MASTER_LOCALE_OVERRIDES = {
  en: {
    title: 'Othello Master',
    soloAiDesc: 'Calibrated instant Bitboard AI for Lv.1–5, plus Lv.6 Grandmaster & Evaluate powered by Egaroucid WASM',
    rulesText: 'Place a disc to outflank opponent discs in any of 8 directions. If you have no legal move, your turn passes automatically. When neither player can move, the side with more discs wins. Lv.1–5 use calibrated instant Bitboard tiers; Lv.6 Grandmaster and ◎ Evaluate run Egaroucid for Web (WebAssembly, GNU GPL-3.0-or-later). For an MIT-licensed edition, use lightweight Othello.'
  },
  'zh-TW': {
    title: '黑白棋大師',
    lv6: 'Lv.6 特級大師',
    soloAiDesc: 'Lv.1–5 採用校準即時 Bitboard 階梯引擎，Lv.6 特級大師與 ◎ 評估採用 Egaroucid WASM 世界冠軍引擎',
    rulesText: '落子夾住任一方向（橫、直、斜共八向）的對手棋子即可翻轉。若無合法步則自動換手；雙方皆無步可走時，子數多者獲勝。Lv.1–5 採用校準即時 Bitboard 階梯引擎；Lv.6 特級大師與 ◎ 評估內建 Egaroucid for Web（WebAssembly），整體依 GNU GPL-3.0-or-later 授權；若需 MIT 授權版本，請改用輕量版「黑白棋」。'
  },
  'zh-CN': {
    title: '黑白棋大师',
    lv6: 'Lv.6 特级大师',
    soloAiDesc: 'Lv.1–5 采用校准即时 Bitboard 阶梯引擎，Lv.6 特级大师与 ◎ 评估采用 Egaroucid WASM 世界冠军引擎',
    rulesText: '落子夹住任一方向（横、直、斜共八向）的对手棋子即可翻转。若无合法步则自动换手；双方皆无步可走时，子数多者获胜。Lv.1–5 采用校准即时 Bitboard 阶梯引擎；Lv.6 特级大师与 ◎ 评估内置 Egaroucid for Web（WebAssembly），整体依 GNU GPL-3.0-or-later 授权；如需 MIT 授权版本，请改用轻量版“黑白棋”。'
  },
  ja: { title: 'オセロマスター' },
  ko: { title: '오델로 마스터' },
  es: { title: 'Maestro de Otelo' },
  pt: { title: 'Mestre de Otelo' },
  fr: { title: 'Maître d’Othello' },
  de: { title: 'Othello-Meister' },
  it: { title: 'Maestro di Othello' },
  ru: { title: 'Мастер Отелло' },
  tr: { title: 'Othello Ustası' },
  ar: { title: 'أستاذ أوتيلو' },
  hi: { title: 'ओथेलो मास्टर' },
  bn: { title: 'ওথেলো মাস্টার' },
  id: { title: 'Master Othello' },
  vi: { title: 'Đại kiện tướng cờ lật' },
  th: { title: 'เซียนโอเทลโล่' }
};

function mustReplace(str, target, replacement, label) {
  if (!str.includes(target)) {
    throw Error(`sync-ui patch failed (${label}): target not found`);
  }
  return str.replace(target, replacement);
}

function patchAppJs(src) {
  let code = src.replaceAll('\r\n', '\n');

  // 1. Isolate storage keys for Othello Master
  code = mustReplace(
    code,
    "  const LANG_KEY = 'othello.language';\n  const SOUND_KEY = 'othello.sound';\n  const THEME_KEY = 'othello.theme';",
    "  const LANG_KEY = 'othello-master.language';\n  const SOUND_KEY = 'othello-master.sound';\n  const THEME_KEY = 'othello-master.theme';",
    'storage keys'
  );

  // 2. Add async job tokens alongside aiTimer / evalCache
  code = mustReplace(
    code,
    '  let aiThinking = false;\n  let aiTimer = null;\n  let reviewPaused = false;\n  let evalCache = [];',
    '  let aiThinking = false;\n  let aiTimer = null;\n  let aiSignal = null;\n  let evalSignal = null;\n  let evalSeq = 0;\n  let reviewPaused = false;\n  let evalCache = [];',
    'async state vars'
  );

  // 3. Replace synchronous computeEvalIfNeeded with async Egaroucid WASM evaluation + live fallback
  code = mustReplace(
    code,
    `  function computeEvalIfNeeded() {
    const cur = activeBoardState();
    if (!showEval || cur.over || aiThinking || mode === 'setup' || !canUseEval()) {
      evalCache = [];
      return;
    }
    // Always run strongest Level 6 Bitboard engine for consistent evaluation
    const budget = EVAL_BUDGET[evalSpeed] || 800;
    const oppLevel = mode === 'ai' ? aiLevel : 6;
    evalCache = OthelloAI.evaluateMoves(cur, 6, { maxMs: budget, opponentLevel: oppLevel });
  }`,
    `  function cancelEvalJob() {
    if (evalSignal) {
      evalSignal.aborted = true;
      evalSignal = null;
    }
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
    const seq = ++evalSeq;
    const snapshot = OthelloEngine.cloneState(cur);
    const prof = evalSpeed || 'deep';
    OthelloAI.evaluateMovesAsync(snapshot, 6, { profile: prof, signal: sig, opponentLevel: oppLevel }).then(list => {
      if (sig.aborted || seq !== evalSeq || !showEval || !canUseEval() || !list) return;
      evalCache = list;
      renderBoard();
    }).catch(() => {});
  }`,
    'async computeEvalIfNeeded'
  );

  // 4. Replace clearAiTimer and maybeScheduleAI to use async Egaroucid WASM Worker with cancellation
  code = mustReplace(
    code,
    `  function clearAiTimer() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    aiThinking = false;
  }

  function maybeScheduleAI() {
    clearAiTimer();
    if (mode !== 'ai' || state.over || reviewPaused || state.turn === humanSide) return;
    aiThinking = true;
    updateStatusUI();
    aiTimer = setTimeout(() => {
      aiTimer = null;
      if (mode !== 'ai' || state.over || reviewPaused || state.turn === humanSide) {
        aiThinking = false;
        renderAll();
        return;
      }
      const chosen = OthelloAI.chooseMove(state, aiLevel);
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
    }, 160);
  }`,
    `  function clearAiTimer() {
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
  }`,
    'async maybeScheduleAI'
  );

  // 5. Update offline share base URL
  code = mustReplace(
    code,
    "const base = location.protocol === 'file:' ? 'https://peterkuo.github.io/othello/' : location.href;",
    "const base = location.protocol === 'file:' ? 'https://peterkuo.github.io/othello-master/' : location.href;",
    'share base url'
  );

  // 6. Warm up Egaroucid WASM in background on init
  code = mustReplace(
    code,
    '    renderAll();\n  }\n\n  init();',
    "    renderAll();\n    if (typeof OthelloAI.warmup === 'function') OthelloAI.warmup();\n  }\n\n  init();",
    'warmup on init'
  );

  return code;
}

function buildLiteAi(src) {
  let code = src.replaceAll('\r\n', '\n');
  code = mustReplace(code, 'const OthelloAI = (() => {', 'const OthelloLiteAI = (() => {', 'lite-ai declaration');
  code = mustReplace(
    code,
    "if (typeof module !== 'undefined' && module.exports) {\n  module.exports = OthelloAI;\n}",
    "if (typeof globalThis !== 'undefined') {\n  globalThis.OthelloLiteAI = OthelloLiteAI;\n}\nif (typeof module !== 'undefined' && module.exports) {\n  module.exports = OthelloLiteAI;\n}",
    'lite-ai export'
  );
  return code;
}

export function syncUi() {
  for (const rel of SHARED_FILES) {
    copyFileSync(resolve(sourceApp, rel), resolve(root, rel));
  }

  // Sync calibrated lightweight Bitboard AI for L1-L5 as OthelloLiteAI (no global collision with OthelloAI)
  const srcAiJs = readFileSync(resolve(sourceApp, 'ai.js'), 'utf8');
  writeFileSync(resolve(root, 'lite-ai.js'), buildLiteAi(srcAiJs));

  // Sync and patch app.js
  const srcAppJs = readFileSync(resolve(sourceApp, 'app.js'), 'utf8');
  writeFileSync(resolve(root, 'app.js'), patchAppJs(srcAppJs));

  // Sync index.html with Othello Master metadata, config.js, lite-ai.js, URLs, and GPL-3.0 license link
  let html = readFileSync(resolve(sourceApp, 'index.html'), 'utf8').replaceAll('\r\n', '\n');
  html = mustReplace(html, '<title>Othello</title>', '<title>Othello Master</title>', 'html title');
  html = mustReplace(
    html,
    'content="Othello / Reversi — offline-ready board game with 6-level Bitboard AI, exact 14-empty endgame solver, classic study library, endgame setup, and WebRTC P2P multiplayer."',
    'content="Othello Master — offline Othello with calibrated instant Bitboard AI (Lv.1–5) plus Lv.6 Grandmaster and Evaluate powered by Egaroucid for Web (WebAssembly), classic study library, endgame setup, and WebRTC P2P multiplayer."',
    'html description'
  );
  html = mustReplace(
    html,
    '  <script defer src="./engine.js"></script>',
    '  <script defer src="./config.js"></script>\n  <script defer src="./engine.js"></script>\n  <script defer src="./lite-ai.js"></script>',
    'html config.js + lite-ai.js'
  );
  html = mustReplace(html, 'download="othello.html"', 'download="othello-master.html"', 'html download');
  html = mustReplace(html, 'data-text="title">Othello</strong>', 'data-text="title">Othello Master</strong>', 'html heading');
  html = mustReplace(html, '© 2026 TaiOne · MIT License', '© 2026 TaiOne · GNU GPL-3.0-or-later (Egaroucid WASM)', 'html license');
  writeFileSync(resolve(root, 'index.html'), html);

  // Sync locales.js from ../othello and apply Othello Master overrides across all 18 languages
  const req = createRequire(import.meta.url);
  const srcLocalesPath = resolve(sourceApp, 'locales.js');
  delete req.cache[srcLocalesPath];
  const { messages } = req(srcLocalesPath);
  const merged = {};
  for (const [code, base] of Object.entries(messages)) {
    const ov = MASTER_LOCALE_OVERRIDES[code] || {};
    merged[code] = { ...base, ...ov };
    if (!ov.rulesText && merged[code].rulesText) {
      merged[code].rulesText += ' (Egaroucid for Web WASM · GNU GPL-3.0-or-later)';
    }
  }
  const tail = readFileSync(srcLocalesPath, 'utf8')
    .replaceAll('\r\n', '\n')
    .split('\nfunction matchLanguage')[1];
  writeFileSync(
    resolve(root, 'locales.js'),
    `'use strict';\n\nconst messages = ${JSON.stringify(merged, null, 2)};\n\nfunction matchLanguage${tail}`
  );

  console.log('Synced UI from ../othello -> othello-master (engine.js, lite-ai.js, classics.js, app.js, style.css, qr.js, pvp.js, index.html, locales.js).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) syncUi();
