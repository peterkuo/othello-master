'use strict';

// Othello Master AI adapter:
// - Lv.1–5 delegate directly to the calibrated lightweight Bitboard engine (OthelloLiteAI) for zero cold-start latency.
// - Lv.6 ("Grandmaster") and ◎ Evaluate run full-strength Egaroucid for Web (single-threaded WASM, GPL-3.0-or-later)
//   in a background Web Worker in browsers (works on HTTP/HTTPS AND file:// offline single-file HTML),
//   or directly in a Node.js VM sandbox for tests.

const OthelloAI = (() => {
  const getEngine = () => (typeof OthelloEngine !== 'undefined' ? OthelloEngine : require('./engine.js'));
  const getLiteAI = () => {
    if (typeof OthelloLiteAI !== 'undefined') return OthelloLiteAI;
    if (typeof globalThis !== 'undefined' && globalThis.OthelloLiteAI) return globalThis.OthelloLiteAI;
    if (typeof require === 'function') {
      try { return require('./lite-ai.js'); } catch {}
    }
    return null;
  };

  // L1-L6 mapped to Egaroucid for Web strength levels (0..15).
  // L4-L6 are strictly deterministic; L6 unlocks full world-champion strength + deep exact endgame solve.
  const LEVEL_CONFIG = {
    1: { egLevel: 1,  exactEmpty: 4,  noise: 6 },
    2: { egLevel: 3,  exactEmpty: 6,  noise: 3 },
    3: { egLevel: 6,  exactEmpty: 10, noise: 0 },
    4: { egLevel: 9,  exactEmpty: 14, noise: 0 },
    5: { egLevel: 12, exactEmpty: 18, noise: 0 },
    6: { egLevel: 15, exactEmpty: 20, noise: 0 }
  };

  // Evaluation profiles for the ◎ Evaluate overlay (_calc_value).
  const EVAL_PROFILES = {
    fast:  { egLevel: 5,  endBoost: 10, endEmpty: 14 },
    deep:  { egLevel: 7,  endBoost: 13, endEmpty: 16 },
    ultra: { egLevel: 10, endBoost: 15, endEmpty: 18 }
  };

  // Static positional weights for lightweight synchronous fallback.
  const FALLBACK_WEIGHTS = new Int16Array([
    160, -24,  16,   6,   6,  16, -24, 160,
    -24, -48,  -4,  -2,  -2,  -4, -48, -24,
     16,  -4,   4,   2,   2,   4,  -4,  16,
      6,  -2,   2,   1,   1,   2,  -2,   6,
      6,  -2,   2,   1,   1,   2,  -2,   6,
     16,  -4,   4,   2,   2,   4,  -4,  16,
    -24, -48,  -4,  -2,  -2,  -4, -48, -24,
    160, -24,  16,   6,   6,  16, -24, 160
  ]);

  function toEgaroucidBoard(board) {
    const out = new Array(64);
    for (let i = 0; i < 64; i++) {
      const v = board[i];
      out[i] = v === 1 ? 0 : v === 2 ? 1 : -1;
    }
    return out;
  }

  function toEgaroucidPlayer(turn) {
    return turn === 1 ? 0 : 1;
  }

  function exactThresholdForLevel(egLevel) {
    if (egLevel >= 15) return 20;
    if (egLevel >= 12) return 18;
    if (egLevel >= 9) return 14;
    if (egLevel >= 7) return 12;
    if (egLevel >= 5) return 10;
    return 6;
  }

  const OPPONENT_ELO_OFFSET = { 1: 500, 2: 340, 3: 210, 4: 115, 5: 45, 6: 0 };

  function normalizeOpponentLevel(level) {
    const n = Number(level);
    if (!Number.isFinite(n)) return 6;
    return Math.max(1, Math.min(6, Math.round(n)));
  }

  // Calibrated win probability from Egaroucid disc-differential score (-64..+64),
  // optionally adjusted for opponent strength (opponentLevel 1..6; 6 = objective best-play).
  function scoreToWinPct(score, exact, opponentLevel = 6) {
    const oppLvl = normalizeOpponentLevel(opponentLevel);
    const eloOffset = OPPONENT_ELO_OFFSET[oppLvl] || 0;
    if (exact) {
      let basePct;
      if (score > 0) basePct = Math.min(99, 50 + Math.min(49, score * 3.5));
      else if (score < 0) basePct = Math.max(1, 50 + Math.max(-49, score * 3.5));
      else basePct = 50;
      if (eloOffset <= 0) return Math.round(basePct);
      const p = Math.max(0.01, Math.min(0.99, basePct / 100));
      const baseLogit = Math.log(p / (1 - p));
      const oppLogit = ((eloOffset * Math.LN10) / 400) * 0.45;
      const damp = score < 0 ? 1 / (1 + Math.abs(score) / 10) : 1;
      const adj = 100 / (1 + Math.exp(-(baseLogit + oppLogit * damp)));
      return Math.max(1, Math.min(99, Math.round(adj)));
    }
    if (score >= 60) return 99;
    if (score <= -60) return 1;
    const baseLogit = score / 7;
    const oppLogit = (eloOffset * Math.LN10) / 400;
    const damp = score < 0 ? 1 / (1 + Math.abs(score) / 14) : 1;
    const pct = 100 / (1 + Math.exp(-(baseLogit + oppLogit * damp)));
    return Math.max(1, Math.min(99, Math.round(pct)));
  }

  function base64ToUint8(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function gunzipBytes(gzBytes) {
    if (typeof DecompressionStream !== 'undefined' && typeof Blob !== 'undefined') {
      const stream = new Blob([gzBytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    }
    throw Error('DecompressionStream unavailable');
  }

  // =========================================================================
  // Synchronous Heuristic Fallback (zero-latency safety net)
  // =========================================================================
  function evaluateBoardFallback(board, player) {
    const E = getEngine();
    const opp = E.opponent(player);
    let score = 0;
    let myDiscs = 0;
    let oppDiscs = 0;
    for (let i = 0; i < 64; i++) {
      const v = board[i];
      if (v === player) {
        myDiscs++;
        score += FALLBACK_WEIGHTS[i];
      } else if (v === opp) {
        oppDiscs++;
        score -= FALLBACK_WEIGHTS[i];
      }
    }
    const myMob = E.getLegalMovesForBoard(board, player).length;
    const oppMob = E.getLegalMovesForBoard(board, opp).length;
    const empty = 64 - myDiscs - oppDiscs;
    if (empty === 0 || (myMob === 0 && oppMob === 0)) {
      return (myDiscs - oppDiscs) * 1000;
    }
    score += (myMob - oppMob) * 18;
    if (empty < 16) score += (myDiscs - oppDiscs) * 12;
    return score;
  }

  function evaluateMoves(state, level = 6, options = {}) {
    const lite = getLiteAI();
    if (lite && typeof lite.evaluateMoves === 'function') {
      const res = lite.evaluateMoves(state, level, options);
      return res.map(item => ({ ...item, engine: 'lite' }));
    }
    const E = getEngine();
    if (!state || state.over) return [];
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return [];

    const oppLevel = normalizeOpponentLevel(options.opponentLevel);
    const results = moves.map(m => {
      const res = E.applyMove(state, m.r, m.c);
      const next = res.state;
      let sc;
      if (next.over) {
        const diff = state.turn === E.BLACK
          ? next.counts.black - next.counts.white
          : next.counts.white - next.counts.black;
        sc = diff;
        return {
          r: m.r, c: m.c, idx: m.idx,
          score: sc, discDiff: sc, exact: true,
          winPct: scoreToWinPct(sc, true, oppLevel), depth: 1, fallback: true
        };
      }
      const raw = evaluateBoardFallback(next.board, state.turn);
      const estDiff = Math.max(-64, Math.min(64, Math.round(raw / 28)));
      return {
        r: m.r, c: m.c, idx: m.idx,
        score: estDiff, discDiff: estDiff, exact: false,
        winPct: scoreToWinPct(estDiff, false, oppLevel), depth: 1, fallback: true
      };
    });

    results.sort((a, b) => b.score - a.score || a.idx - b.idx);
    return results.map((item, rank) => ({ ...item, rank: rank + 1 }));
  }

  function chooseMove(state, level = 4, options = {}) {
    const lite = getLiteAI();
    if (lite && typeof lite.chooseMove === 'function') {
      const chosen = lite.chooseMove(state, level, options);
      if (!chosen) return null;
      return {
        ...chosen,
        winPct: Number.isFinite(chosen.winPct) ? chosen.winPct : 50,
        engine: 'lite'
      };
    }
    const E = getEngine();
    if (!state || state.over) return null;
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return null;
    const startMs = Date.now();
    if (moves.length === 1) {
      return {
        r: moves[0].r, c: moves[0].c, idx: moves[0].idx,
        score: 0, discDiff: 0, exact: false, winPct: 50,
        depth: 0, elapsedMs: Date.now() - startMs, fallback: true
      };
    }
    const evaluated = evaluateMoves(state, level, options);
    const chosen = evaluated[0];
    return {
      r: chosen.r, c: chosen.c, idx: chosen.idx,
      score: chosen.score, discDiff: chosen.discDiff, exact: chosen.exact,
      winPct: chosen.winPct, depth: chosen.depth,
      elapsedMs: Date.now() - startMs, fallback: true
    };
  }

  // =========================================================================
  // Egaroucid WASM Backend (Browser Blob Web Worker + Node.js VM Sandbox)
  // =========================================================================
  let cachedAssetsPromise = null;
  let backendPromise = null;
  let backendInstance = null;
  let nextReqId = 0;

  function loadBrowserAssets() {
    if (!cachedAssetsPromise) {
      cachedAssetsPromise = (async () => {
        const embed = typeof window !== 'undefined' ? window.__OTHELLO_MASTER_EMBED__ : null;
        if (embed && embed.js && embed.wasmGzB64 && embed.workerJs) {
          const wasmBytes = await gunzipBytes(base64ToUint8(embed.wasmGzB64));
          return { jsText: embed.js, workerJs: embed.workerJs, wasmBytes };
        }
        const [jsRes, wasmRes, workerRes] = await Promise.all([
          fetch('./vendor/egaroucid/ai.js'),
          fetch('./vendor/egaroucid/ai.wasm'),
          fetch('./vendor/egaroucid/egaroucid-worker.js')
        ]);
        if (!jsRes.ok || !wasmRes.ok || !workerRes.ok) {
          throw Error('Egaroucid WASM assets unavailable');
        }
        const [jsText, wasmBuf, workerJs] = await Promise.all([
          jsRes.text(),
          wasmRes.arrayBuffer(),
          workerRes.text()
        ]);
        return { jsText, workerJs, wasmBytes: new Uint8Array(wasmBuf) };
      })().catch(err => {
        cachedAssetsPromise = null;
        throw err;
      });
    }
    return cachedAssetsPromise;
  }

  function createBrowserBackend() {
    return (async () => {
      const assets = await loadBrowserAssets();
      const blob = new Blob([assets.workerJs], { type: 'text/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const worker = new Worker(blobUrl);
      URL.revokeObjectURL(blobUrl);

      const pending = new Map();
      let readyResolve, readyReject;
      const readyPromise = new Promise((res, rej) => {
        readyResolve = res;
        readyReject = rej;
      });

      const failAll = err => {
        readyReject(err);
        for (const p of pending.values()) p.reject(err);
        pending.clear();
      };

      worker.onmessage = ev => {
        const data = ev.data;
        if (!data) return;
        if (data.type === 'ready') {
          readyResolve();
        } else if (data.type === 'fatal') {
          failAll(Error(data.error || 'Egaroucid worker fatal error'));
        } else if (data.id !== undefined) {
          const entry = pending.get(data.id);
          if (!entry) return;
          pending.delete(data.id);
          if (data.error) entry.reject(Error(data.error));
          else entry.resolve(data);
        }
      };
      worker.onerror = ev => failAll(Error(ev.message || 'Egaroucid worker error'));

      // Copy WASM bytes so cachedAssetsPromise remains reusable after worker restart
      const wasmCopy = assets.wasmBytes.slice();
      worker.postMessage(
        { type: 'init', jsText: assets.jsText, wasmBuf: wasmCopy.buffer },
        [wasmCopy.buffer]
      );
      await readyPromise;

      const api = {
        busy: false,
        request(type, board, level, player) {
          const id = ++nextReqId;
          api.busy = true;
          return new Promise((resolve, reject) => {
            pending.set(id, {
              resolve: res => { api.busy = pending.size > 0; resolve(res); },
              reject: err => { api.busy = pending.size > 0; reject(err); }
            });
            worker.postMessage({ id, type, board, level, player });
          });
        },
        close() {
          for (const p of pending.values()) p.reject(Error('Search cancelled'));
          pending.clear();
          api.busy = false;
          try { worker.terminate(); } catch {}
        }
      };
      backendInstance = api;
      return api;
    })();
  }

  function createNodeBackend() {
    return new Promise((resolve, reject) => {
      try {
        const fs = require('node:fs');
        const path = require('node:path');
        const vm = require('node:vm');
        const dir = path.join(__dirname, 'vendor', 'egaroucid');
        const jsCode = fs.readFileSync(path.join(dir, 'ai.js'), 'utf8');
        const wasmBytes = fs.readFileSync(path.join(dir, 'ai.wasm'));

        const sandbox = {
          console, setTimeout, clearTimeout, setInterval, clearInterval,
          WebAssembly, Uint8Array, Int8Array, Int16Array, Int32Array,
          Uint16Array, Uint32Array, Float32Array, Float64Array,
          ArrayBuffer, DataView, TextDecoder, Math, Date, performance, crypto,
          process, Buffer, require,
          __dirname: dir,
          __filename: path.join(dir, 'ai.js'),
          Module: {
            noInitialRun: true,
            wasmBinary: wasmBytes,
            print: () => {},
            printErr: () => {},
            onAbort: err => reject(Error(String(err))),
            onRuntimeInitialized: () => {
              let ptr = 0;
              try {
                ptr = sandbox._malloc(4);
                const rc = sandbox._init_ai(ptr);
                if (rc !== 0) throw Error('Egaroucid init_ai returned ' + rc);
                const api = {
                  busy: false,
                  async request(type, board, level, player) {
                    let bp = 0, vp = 0;
                    try {
                      bp = sandbox._malloc(64 * 4);
                      sandbox.HEAP32.set(board, bp / 4);
                      if (type === 'move') {
                        const packed = sandbox._ai_js(bp, level, player);
                        const move = Math.floor(packed / 1000);
                        const value = packed - move * 1000 - 100;
                        return { move, value };
                      }
                      vp = sandbox._malloc(74 * 4);
                      sandbox._calc_value(bp, vp, level, 1 - player);
                      const values = Array.from(sandbox.HEAP32.subarray(vp / 4 + 10, vp / 4 + 74));
                      return { values };
                    } finally {
                      if (vp) sandbox._free(vp);
                      if (bp) sandbox._free(bp);
                    }
                  },
                  close() {}
                };
                backendInstance = api;
                resolve(api);
              } catch (err) {
                reject(err);
              } finally {
                if (ptr) sandbox._free(ptr);
              }
            }
          }
        };
        vm.createContext(sandbox);
        vm.runInContext(jsCode, sandbox);
      } catch (err) {
        reject(err);
      }
    });
  }

  function isNodeEnv() {
    return typeof process !== 'undefined' && process.versions && process.versions.node && typeof Worker === 'undefined';
  }

  function getBackend() {
    if (!backendPromise) {
      backendPromise = (isNodeEnv() ? createNodeBackend() : createBrowserBackend()).catch(err => {
        backendPromise = null;
        backendInstance = null;
        throw err;
      });
    }
    return backendPromise;
  }

  function warmup() {
    return getBackend().catch(() => null);
  }

  function cancel() {
    // Synchronous WASM search in a Worker can only be interrupted by terminating & restarting the Worker.
    if (!isNodeEnv() && backendInstance && backendInstance.busy) {
      const old = backendInstance;
      backendInstance = null;
      backendPromise = null;
      old.close();
      // Pre-warm replacement worker in the background
      warmup();
    }
  }

  async function shutdown() {
    const p = backendPromise;
    backendPromise = null;
    backendInstance = null;
    if (!p) return;
    try {
      const b = await p;
      if (b && b.close) b.close();
    } catch {}
  }

  // =========================================================================
  // Async Hybrid API:
  // - L1–L5: instant calibrated OthelloLiteAI (zero WASM cold-start wait)
  // - L6 & evaluateMovesAsync: full-strength Egaroucid WASM
  // =========================================================================
  async function chooseMoveAsync(state, level = 4, options = {}) {
    const E = getEngine();
    if (!state || state.over) return null;
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return null;

    const startMs = Date.now();
    const lvl = Math.max(1, Math.min(6, Number(level) || 4));
    const signal = options.signal || null;

    if (signal && signal.aborted) return null;

    // L1–L5: delegate immediately to calibrated OthelloLiteAI
    if (lvl <= 5) {
      const lite = getLiteAI();
      if (lite && typeof lite.chooseMove === 'function') {
        const res = lite.chooseMove(state, lvl, options);
        if (!res) return null;
        return {
          ...res,
          winPct: Number.isFinite(res.winPct) ? res.winPct : 50,
          engine: 'lite'
        };
      }
    }

    const cfg = LEVEL_CONFIG[6];

    if (moves.length === 1) {
      return {
        r: moves[0].r, c: moves[0].c, idx: moves[0].idx,
        score: 0, discDiff: 0, exact: false, winPct: 50,
        depth: 0, elapsedMs: Date.now() - startMs, engine: 'egaroucid'
      };
    }

    try {
      const backend = await getBackend();
      if (signal && signal.aborted) return null;

      const egBoard = toEgaroucidBoard(state.board);
      const egPlayer = toEgaroucidPlayer(state.turn);
      const res = await backend.request('move', egBoard, cfg.egLevel, egPlayer);
      if (signal && signal.aborted) return null;

      const idx = res.move;
      const matched = moves.find(m => m.idx === idx);
      if (!matched) throw Error('Illegal move returned by Egaroucid: ' + idx);

      const discDiff = Number.isFinite(res.value) ? res.value : 0;
      const empty = state.counts ? state.counts.empty : E.countDiscs(state.board).empty;
      const exact = empty <= exactThresholdForLevel(cfg.egLevel);
      return {
        r: matched.r,
        c: matched.c,
        idx: matched.idx,
        score: discDiff,
        discDiff,
        exact,
        winPct: scoreToWinPct(discDiff, exact),
        depth: exact ? empty : cfg.egLevel,
        elapsedMs: Date.now() - startMs,
        engine: 'egaroucid'
      };
    } catch (err) {
      if (signal && signal.aborted) return null;
      if (options.strictWasm) throw err;
      return chooseMove(state, 6, options);
    }
  }

  async function evaluateMovesAsync(state, level = 6, options = {}) {
    const E = getEngine();
    if (!state || state.over) return [];
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return [];

    const signal = options.signal || null;
    if (signal && signal.aborted) return null;

    const empty = state.counts ? state.counts.empty : E.countDiscs(state.board).empty;
    const profileKey = options.profile || 'deep';
    const prof = EVAL_PROFILES[profileKey] || EVAL_PROFILES.deep;
    let egLevel = Number.isInteger(options.egLevel)
      ? Math.max(0, Math.min(15, options.egLevel))
      : (empty <= prof.endEmpty ? prof.endBoost : prof.egLevel);

    // Respect explicit level cap if caller passes a lower level
    if (Number.isInteger(level) && level >= 1 && level <= 5 && !options.profile && !Number.isInteger(options.egLevel)) {
      egLevel = Math.min(egLevel, (LEVEL_CONFIG[level] || LEVEL_CONFIG[6]).egLevel);
    }

    try {
      const backend = await getBackend();
      if (signal && signal.aborted) return null;

      const egBoard = toEgaroucidBoard(state.board);
      const egPlayer = toEgaroucidPlayer(state.turn);
      const res = await backend.request('eval', egBoard, egLevel, egPlayer);
      if (signal && signal.aborted) return null;

      const values = res.values;
      const exact = empty <= exactThresholdForLevel(egLevel);
      const oppLevel = normalizeOpponentLevel(options.opponentLevel);
      const out = moves.map(m => {
        const val = Number.isFinite(values[m.idx]) ? values[m.idx] : 0;
        return {
          r: m.r,
          c: m.c,
          idx: m.idx,
          score: val,
          discDiff: val,
          exact,
          winPct: scoreToWinPct(val, exact, oppLevel),
          depth: exact ? empty : egLevel,
          engine: 'egaroucid'
        };
      });

      out.sort((a, b) => b.score - a.score || a.idx - b.idx);
      return out.map((item, rank) => ({ ...item, rank: rank + 1 }));
    } catch (err) {
      if (signal && signal.aborted) return null;
      if (options.strictWasm) throw err;
      return evaluateMoves(state, level, options);
    }
  }

  return {
    LEVEL_CONFIG,
    OPPONENT_ELO_OFFSET,
    EVAL_PROFILES,
    scoreToWinPct,
    evaluateMoves,
    chooseMove,
    evaluateMovesAsync,
    chooseMoveAsync,
    warmup,
    cancel,
    shutdown
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = OthelloAI;
}
