'use strict';

// Superhuman Pure-JS 6-Level Othello AI
// Dual 32-bit Bitboard (Uint32 lo/hi) + Kogge-Stone 8-direction move gen & flipping
// + Fixed-size Zobrist Transposition Table (zero GC) + PVS + Killer/Corner Ordering
// + Dynamic Corner-Anchored Stability/Mobility/Frontier/Parity Eval
// + Exact Endgame Solver (empty <= 14 for Level 6) with Fastest-First Ordering & TT.
const OthelloLiteAI = (() => {
  const getEngine = () => (typeof OthelloEngine !== 'undefined' ? OthelloEngine : require('./engine.js'));

  const NOT_A = 0xfefefefe;
  const NOT_H = 0x7f7f7f7f;
  const FULL32 = 0xffffffff;

  // Base static positional weights (dynamically adjusted when corners are occupied).
  const WEIGHTS = new Int16Array([
    160, -24,  16,   6,   6,  16, -24, 160,
    -24, -48,  -4,  -2,  -2,  -4, -48, -24,
     16,  -4,   4,   2,   2,   4,  -4,  16,
      6,  -2,   2,   1,   1,   2,  -2,   6,
      6,  -2,   2,   1,   1,   2,  -2,   6,
     16,  -4,   4,   2,   2,   4,  -4,  16,
    -24, -48,  -4,  -2,  -2,  -4, -48, -24,
    160, -24,  16,   6,   6,  16, -24, 160
  ]);

  // Move ordering priority (higher = searched first).
  const ORDER_PRIORITY = new Uint8Array([
    100, 10, 62, 52, 52, 62, 10, 100,
     10,  1, 30, 36, 36, 30,  1,  10,
     62, 30, 46, 40, 40, 46, 30,  62,
     52, 36, 40, 40, 40, 40, 36,  52,
     52, 36, 40, 40, 40, 40, 36,  52,
     62, 30, 46, 40, 40, 46, 30,  62,
     10,  1, 30, 36, 36, 30,  1,  10,
    100, 10, 62, 52, 52, 62, 10, 100
  ]);

  const CORNERS = [
    { corner: 0, adj: [1, 8, 9] },
    { corner: 7, adj: [6, 15, 14] },
    { corner: 56, adj: [48, 57, 49] },
    { corner: 63, adj: [55, 62, 54] }
  ];

  // 8 corner-anchored edge rays for stability evaluation
  const EDGE_RAYS = [
    [0, 1, 2, 3, 4, 5, 6, 7],
    [7, 6, 5, 4, 3, 2, 1, 0],
    [0, 8, 16, 24, 32, 40, 48, 56],
    [56, 48, 40, 32, 24, 16, 8, 0],
    [56, 57, 58, 59, 60, 61, 62, 63],
    [63, 62, 61, 60, 59, 58, 57, 56],
    [7, 15, 23, 31, 39, 47, 55, 63],
    [63, 55, 47, 39, 31, 23, 15, 7]
  ];

  const LEVEL_CONFIG = {
    1: { maxDepth: 2, exactEmpty: 0,  maxMs: 25,  noise: 34, randomPick: 0.17 },
    2: { maxDepth: 2, exactEmpty: 0,  maxMs: 45,  noise: 12, randomPick: 0.05 },
    3: { maxDepth: 3, exactEmpty: 6,  maxMs: 80,  noise: 0,  randomPick: 0 },
    4: { maxDepth: 4, exactEmpty: 8,  maxMs: 140, noise: 0,  randomPick: 0 },
    5: { maxDepth: 6, exactEmpty: 10, maxMs: 250, noise: 0,  randomPick: 0 },
    6: { maxDepth: 8, exactEmpty: 14, maxMs: 800, noise: 0,  randomPick: 0 }
  };

  // =========================================================================
  // Zobrist Hashing & Fixed-Size Transposition Tables (zero GC)
  // =========================================================================
  const ZOB_P_LO = new Uint32Array(64);
  const ZOB_P_HI = new Uint32Array(64);
  const ZOB_O_LO = new Uint32Array(64);
  const ZOB_O_HI = new Uint32Array(64);
  const ZOB_SIDE_LO = 0x9e3779b9;
  const ZOB_SIDE_HI = 0x85ebca6b;

  (() => {
    let s = 0x243f6a88;
    const next32 = () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return (t ^ (t >>> 14)) >>> 0;
    };
    for (let i = 0; i < 64; i++) {
      ZOB_P_LO[i] = next32();
      ZOB_P_HI[i] = next32();
      ZOB_O_LO[i] = next32();
      ZOB_O_HI[i] = next32();
    }
  })();

  const TT_SIZE = 1 << 17; // 131,072 entries
  const TT_MASK = TT_SIZE - 1;
  const ttKeyLo = new Uint32Array(TT_SIZE);
  const ttKeyHi = new Uint32Array(TT_SIZE);
  const ttScore = new Int32Array(TT_SIZE);
  const ttDepth = new Int8Array(TT_SIZE);
  const ttFlag  = new Uint8Array(TT_SIZE); // 0=empty, 1=exact, 2=lower, 3=upper
  const ttBest  = new Int8Array(TT_SIZE);
  const ttGen   = new Uint16Array(TT_SIZE);
  let searchGen = 1;

  // Separate endgame TT (65,536 entries)
  const ETT_SIZE = 1 << 16;
  const ETT_MASK = ETT_SIZE - 1;
  const ettKeyLo = new Uint32Array(ETT_SIZE);
  const ettKeyHi = new Uint32Array(ETT_SIZE);
  const ettScore = new Int8Array(ETT_SIZE);
  const ettFlag  = new Uint8Array(ETT_SIZE); // 0=empty, 1=exact, 2=lower, 3=upper
  const ettBest  = new Int8Array(ETT_SIZE);
  const ettGen   = new Uint16Array(ETT_SIZE);
  let endGen = 1;

  const killer1 = new Int8Array(64);
  const killer2 = new Int8Array(64);

  function bumpGen() {
    searchGen = (searchGen + 1) & 0xffff;
    if (searchGen === 0) {
      ttGen.fill(0);
      searchGen = 1;
    }
    killer1.fill(-1);
    killer2.fill(-1);
  }

  function bumpEndGen() {
    endGen = (endGen + 1) & 0xffff;
    if (endGen === 0) {
      ettGen.fill(0);
      endGen = 1;
    }
  }

  // =========================================================================
  // Dual 32-bit Bitboard Primitives
  // =========================================================================
  function popcnt32(x) {
    x = x - ((x >>> 1) & 0x55555555);
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  function popcnt64(lo, hi) {
    return popcnt32(lo) + popcnt32(hi);
  }

  function ctz32(x) {
    return 31 - Math.clz32(x & -x);
  }

  function boardToBitboards(board, player) {
    let pLo = 0, pHi = 0, oLo = 0, oHi = 0;
    const opp = player === 1 ? 2 : 1;
    for (let i = 0; i < 32; i++) {
      const v = board[i];
      if (v === player) pLo |= (1 << i);
      else if (v === opp) oLo |= (1 << i);
    }
    for (let i = 0; i < 32; i++) {
      const v = board[32 + i];
      if (v === player) pHi |= (1 << i);
      else if (v === opp) oHi |= (1 << i);
    }
    return [pLo >>> 0, pHi >>> 0, oLo >>> 0, oHi >>> 0];
  }

  function computeHash(pLo, pHi, oLo, oHi) {
    let hLo = 0, hHi = 0;
    let x = pLo;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      hLo ^= ZOB_P_LO[b];
      hHi ^= ZOB_P_HI[b];
      x &= x - 1;
    }
    x = pHi;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      hLo ^= ZOB_P_LO[32 + b];
      hHi ^= ZOB_P_HI[32 + b];
      x &= x - 1;
    }
    x = oLo;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      hLo ^= ZOB_O_LO[b];
      hHi ^= ZOB_O_HI[b];
      x &= x - 1;
    }
    x = oHi;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      hLo ^= ZOB_O_LO[32 + b];
      hHi ^= ZOB_O_HI[32 + b];
      x &= x - 1;
    }
    return [hLo >>> 0, hHi >>> 0];
  }

  // Reusable return scratch for genMoves & computeFlips to keep GC at zero
  let gMovLo = 0, gMovHi = 0;
  let gFlpLo = 0, gFlpHi = 0;

  // Generate all legal move bits into (gMovLo, gMovHi)
  function genMovesBB(pLo, pHi, oLo, oHi) {
    const eLo = (~(pLo | oLo)) >>> 0;
    const eHi = (~(pHi | oHi)) >>> 0;
    let mLo = 0, mHi = 0;
    let tLo, tHi, oMaskLo, oMaskHi;

    // 1. East (+1)
    oMaskLo = oLo & NOT_A;
    oMaskHi = oHi & NOT_A;
    tLo = ((pLo << 1) & oMaskLo) >>> 0;
    tHi = ((pHi << 1) & oMaskHi) >>> 0;
    tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
    tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
    tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
    tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
    tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
    mLo |= (tLo << 1) & NOT_A & eLo;
    mHi |= (tHi << 1) & NOT_A & eHi;

    // 2. West (-1)
    oMaskLo = oLo & NOT_H;
    oMaskHi = oHi & NOT_H;
    tLo = ((pLo >>> 1) & oMaskLo) >>> 0;
    tHi = ((pHi >>> 1) & oMaskHi) >>> 0;
    tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
    tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
    tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
    tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
    tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
    mLo |= (tLo >>> 1) & NOT_H & eLo;
    mHi |= (tHi >>> 1) & NOT_H & eHi;

    // 3. South (+8)
    tHi = (((pHi << 8) | (pLo >>> 24)) & oHi) >>> 0;
    tLo = ((pLo << 8) & oLo) >>> 0;
    for (let k = 0; k < 5; k++) {
      tHi |= ((tHi << 8) | (tLo >>> 24)) & oHi;
      tLo |= (tLo << 8) & oLo;
    }
    mHi |= ((tHi << 8) | (tLo >>> 24)) & eHi;
    mLo |= (tLo << 8) & eLo;

    // 4. North (-8)
    tLo = (((pLo >>> 8) | (pHi << 24)) & oLo) >>> 0;
    tHi = ((pHi >>> 8) & oHi) >>> 0;
    for (let k = 0; k < 5; k++) {
      tLo |= ((tLo >>> 8) | (tHi << 24)) & oLo;
      tHi |= (tHi >>> 8) & oHi;
    }
    mLo |= ((tLo >>> 8) | (tHi << 24)) & eLo;
    mHi |= (tHi >>> 8) & eHi;

    // 5. South-East (+9): mask source with NOT_H
    let sLo = pLo & NOT_H, sHi = pHi & NOT_H;
    tHi = (((sHi << 9) | (sLo >>> 23)) & oHi) >>> 0;
    tLo = ((sLo << 9) & oLo) >>> 0;
    for (let k = 0; k < 5; k++) {
      sLo = tLo & NOT_H; sHi = tHi & NOT_H;
      tHi |= ((sHi << 9) | (sLo >>> 23)) & oHi;
      tLo |= (sLo << 9) & oLo;
    }
    sLo = tLo & NOT_H; sHi = tHi & NOT_H;
    mHi |= ((sHi << 9) | (sLo >>> 23)) & eHi;
    mLo |= (sLo << 9) & eLo;

    // 6. North-West (-9): mask source with NOT_A
    sLo = pLo & NOT_A; sHi = pHi & NOT_A;
    tLo = (((sLo >>> 9) | (sHi << 23)) & oLo) >>> 0;
    tHi = ((sHi >>> 9) & oHi) >>> 0;
    for (let k = 0; k < 5; k++) {
      sLo = tLo & NOT_A; sHi = tHi & NOT_A;
      tLo |= ((sLo >>> 9) | (sHi << 23)) & oLo;
      tHi |= (sHi >>> 9) & oHi;
    }
    sLo = tLo & NOT_A; sHi = tHi & NOT_A;
    mLo |= ((sLo >>> 9) | (sHi << 23)) & eLo;
    mHi |= (sHi >>> 9) & eHi;

    // 7. South-West (+7): mask source with NOT_A
    sLo = pLo & NOT_A; sHi = pHi & NOT_A;
    tHi = (((sHi << 7) | (sLo >>> 25)) & oHi) >>> 0;
    tLo = ((sLo << 7) & oLo) >>> 0;
    for (let k = 0; k < 5; k++) {
      sLo = tLo & NOT_A; sHi = tHi & NOT_A;
      tHi |= ((sHi << 7) | (sLo >>> 25)) & oHi;
      tLo |= (sLo << 7) & oLo;
    }
    sLo = tLo & NOT_A; sHi = tHi & NOT_A;
    mHi |= ((sHi << 7) | (sLo >>> 25)) & eHi;
    mLo |= (sLo << 7) & eLo;

    // 8. North-East (-7): mask source with NOT_H
    sLo = pLo & NOT_H; sHi = pHi & NOT_H;
    tLo = (((sLo >>> 7) | (sHi << 25)) & oLo) >>> 0;
    tHi = ((sHi >>> 7) & oHi) >>> 0;
    for (let k = 0; k < 5; k++) {
      sLo = tLo & NOT_H; sHi = tHi & NOT_H;
      tLo |= ((sLo >>> 7) | (sHi << 25)) & oLo;
      tHi |= (sHi >>> 7) & oHi;
    }
    sLo = tLo & NOT_H; sHi = tHi & NOT_H;
    mLo |= ((sLo >>> 7) | (sHi << 25)) & eLo;
    mHi |= (sHi >>> 7) & eHi;

    gMovLo = mLo >>> 0;
    gMovHi = mHi >>> 0;
  }

  // Compute flipped opponent discs for placing at sq (0..63) into (gFlpLo, gFlpHi)
  function computeFlipsBB(pLo, pHi, oLo, oHi, sq) {
    const mLo = sq < 32 ? (1 << sq) >>> 0 : 0;
    const mHi = sq >= 32 ? (1 << (sq - 32)) >>> 0 : 0;
    let fLo = 0, fHi = 0;
    let tLo, tHi, oMaskLo, oMaskHi, nLo, nHi, sLo, sHi;

    // 1. East (+1)
    oMaskLo = oLo & NOT_A; oMaskHi = oHi & NOT_A;
    tLo = ((mLo << 1) & oMaskLo) >>> 0;
    tHi = ((mHi << 1) & oMaskHi) >>> 0;
    if (tLo | tHi) {
      tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
      tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
      tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
      tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
      tLo |= (tLo << 1) & oMaskLo; tHi |= (tHi << 1) & oMaskHi;
      if (((tLo << 1) & NOT_A & pLo) | ((tHi << 1) & NOT_A & pHi)) {
        fLo |= tLo; fHi |= tHi;
      }
    }

    // 2. West (-1)
    oMaskLo = oLo & NOT_H; oMaskHi = oHi & NOT_H;
    tLo = ((mLo >>> 1) & oMaskLo) >>> 0;
    tHi = ((mHi >>> 1) & oMaskHi) >>> 0;
    if (tLo | tHi) {
      tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
      tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
      tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
      tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
      tLo |= (tLo >>> 1) & oMaskLo; tHi |= (tHi >>> 1) & oMaskHi;
      if (((tLo >>> 1) & NOT_H & pLo) | ((tHi >>> 1) & NOT_H & pHi)) {
        fLo |= tLo; fHi |= tHi;
      }
    }

    // 3. South (+8)
    tHi = (((mHi << 8) | (mLo >>> 24)) & oHi) >>> 0;
    tLo = ((mLo << 8) & oLo) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        tHi |= ((tHi << 8) | (tLo >>> 24)) & oHi;
        tLo |= (tLo << 8) & oLo;
      }
      if ((((tHi << 8) | (tLo >>> 24)) & pHi) | ((tLo << 8) & pLo)) {
        fLo |= tLo; fHi |= tHi;
      }
    }

    // 4. North (-8)
    tLo = (((mLo >>> 8) | (mHi << 24)) & oLo) >>> 0;
    tHi = ((mHi >>> 8) & oHi) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        tLo |= ((tLo >>> 8) | (tHi << 24)) & oLo;
        tHi |= (tHi >>> 8) & oHi;
      }
      if ((((tLo >>> 8) | (tHi << 24)) & pLo) | ((tHi >>> 8) & pHi)) {
        fLo |= tLo; fHi |= tHi;
      }
    }

    // 5. South-East (+9)
    sLo = mLo & NOT_H; sHi = mHi & NOT_H;
    tHi = (((sHi << 9) | (sLo >>> 23)) & oHi) >>> 0;
    tLo = ((sLo << 9) & oLo) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        sLo = tLo & NOT_H; sHi = tHi & NOT_H;
        tHi |= ((sHi << 9) | (sLo >>> 23)) & oHi;
        tLo |= (sLo << 9) & oLo;
      }
      sLo = tLo & NOT_H; sHi = tHi & NOT_H;
      nHi = ((sHi << 9) | (sLo >>> 23)) & pHi;
      nLo = (sLo << 9) & pLo;
      if (nLo | nHi) { fLo |= tLo; fHi |= tHi; }
    }

    // 6. North-West (-9)
    sLo = mLo & NOT_A; sHi = mHi & NOT_A;
    tLo = (((sLo >>> 9) | (sHi << 23)) & oLo) >>> 0;
    tHi = ((sHi >>> 9) & oHi) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        sLo = tLo & NOT_A; sHi = tHi & NOT_A;
        tLo |= ((sLo >>> 9) | (sHi << 23)) & oLo;
        tHi |= (sHi >>> 9) & oHi;
      }
      sLo = tLo & NOT_A; sHi = tHi & NOT_A;
      nLo = ((sLo >>> 9) | (sHi << 23)) & pLo;
      nHi = (sHi >>> 9) & pHi;
      if (nLo | nHi) { fLo |= tLo; fHi |= tHi; }
    }

    // 7. South-West (+7)
    sLo = mLo & NOT_A; sHi = mHi & NOT_A;
    tHi = (((sHi << 7) | (sLo >>> 25)) & oHi) >>> 0;
    tLo = ((sLo << 7) & oLo) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        sLo = tLo & NOT_A; sHi = tHi & NOT_A;
        tHi |= ((sHi << 7) | (sLo >>> 25)) & oHi;
        tLo |= (sLo << 7) & oLo;
      }
      sLo = tLo & NOT_A; sHi = tHi & NOT_A;
      nHi = ((sHi << 7) | (sLo >>> 25)) & pHi;
      nLo = (sLo << 7) & pLo;
      if (nLo | nHi) { fLo |= tLo; fHi |= tHi; }
    }

    // 8. North-East (-7)
    sLo = mLo & NOT_H; sHi = mHi & NOT_H;
    tLo = (((sLo >>> 7) | (sHi << 25)) & oLo) >>> 0;
    tHi = ((sHi >>> 7) & oHi) >>> 0;
    if (tLo | tHi) {
      for (let k = 0; k < 5; k++) {
        sLo = tLo & NOT_H; sHi = tHi & NOT_H;
        tLo |= ((sLo >>> 7) | (sHi << 25)) & oLo;
        tHi |= (sHi >>> 7) & oHi;
      }
      sLo = tLo & NOT_H; sHi = tHi & NOT_H;
      nLo = ((sLo >>> 7) | (sHi << 25)) & pLo;
      nHi = (sHi >>> 7) & pHi;
      if (nLo | nHi) { fLo |= tLo; fHi |= tHi; }
    }

    gFlpLo = fLo >>> 0;
    gFlpHi = fHi >>> 0;
  }

  // Fast bitwise frontier mask: all squares adjacent (8-dir) to any empty square
  function evaluateBB(pLo, pHi, oLo, oHi) {
    const myDiscs = popcnt64(pLo, pHi);
    const oppDiscs = popcnt64(oLo, oHi);
    const empty = 64 - myDiscs - oppDiscs;

    genMovesBB(pLo, pHi, oLo, oHi);
    const myMoves = popcnt64(gMovLo, gMovHi);
    genMovesBB(oLo, oHi, pLo, pHi);
    const oppMoves = popcnt64(gMovLo, gMovHi);

    if (empty === 0 || (myMoves === 0 && oppMoves === 0)) {
      const diff = myDiscs - oppDiscs;
      if (diff > 0) return 100000 + diff * 100;
      if (diff < 0) return -100000 + diff * 100;
      return 0;
    }

    // Positional score via bit scans
    let posScore = 0;
    let x = pLo;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      posScore += WEIGHTS[b];
      x &= x - 1;
    }
    x = pHi;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      posScore += WEIGHTS[32 + b];
      x &= x - 1;
    }
    x = oLo;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      posScore -= WEIGHTS[b];
      x &= x - 1;
    }
    x = oHi;
    while (x) {
      const b = 31 - Math.clz32(x & -x);
      posScore -= WEIGHTS[32 + b];
      x &= x - 1;
    }

    // Helper: bit test
    const isP = sq => (sq < 32 ? ((pLo >>> sq) & 1) : ((pHi >>> (sq - 32)) & 1));
    const isO = sq => (sq < 32 ? ((oLo >>> sq) & 1) : ((oHi >>> (sq - 32)) & 1));

    // Dynamic corner adjustment: remove X/C-square penalty when corner is occupied
    for (let i = 0; i < 4; i++) {
      const c = CORNERS[i];
      const pOwn = isP(c.corner);
      const oOwn = isO(c.corner);
      if (!pOwn && !oOwn) continue;
      const adj = c.adj;
      for (let j = 0; j < 3; j++) {
        const sq = adj[j];
        if (isP(sq)) {
          posScore += -WEIGHTS[sq] + (pOwn ? 18 : 4);
        } else if (isO(sq)) {
          posScore -= -WEIGHTS[sq] + (oOwn ? 18 : 4);
        }
      }
    }

    // Corner-anchored edge stability
    let stab = 0;
    for (let i = 0; i < 8; i++) {
      const ray = EDGE_RAYS[i];
      const c0 = ray[0];
      if (isP(c0)) {
        let run = 0;
        for (let k = 0; k < 8 && isP(ray[k]); k++) run++;
        stab += run;
      } else if (isO(c0)) {
        let run = 0;
        for (let k = 0; k < 8 && isO(ray[k]); k++) run++;
        stab -= run;
      }
    }

    // Bitwise frontier discs (dilate empty 8 directions)
    const eLo = (~(pLo | oLo)) >>> 0;
    const eHi = (~(pHi | oHi)) >>> 0;
    const eNotA_Lo = eLo & NOT_A, eNotA_Hi = eHi & NOT_A;
    const eNotH_Lo = eLo & NOT_H, eNotH_Hi = eHi & NOT_H;
    const adjLo = (
      ((eLo << 1) & NOT_A) | ((eLo >>> 1) & NOT_H) |
      (eLo << 8) | ((eLo >>> 8) | (eHi << 24)) |
      (eNotH_Lo << 9) | ((eNotA_Lo >>> 9) | (eNotA_Hi << 23)) |
      (eNotA_Lo << 7) | ((eNotH_Lo >>> 7) | (eNotH_Hi << 25))
    ) >>> 0;
    const adjHi = (
      ((eHi << 1) & NOT_A) | ((eHi >>> 1) & NOT_H) |
      ((eHi << 8) | (eLo >>> 24)) | (eHi >>> 8) |
      ((eNotH_Hi << 9) | (eNotH_Lo >>> 23)) | (eNotA_Hi >>> 9) |
      ((eNotA_Hi << 7) | (eNotA_Lo >>> 25)) | (eNotH_Hi >>> 7)
    ) >>> 0;
    const myF = popcnt64(pLo & adjLo, pHi & adjHi);
    const oppF = popcnt64(oLo & adjLo, oHi & adjHi);

    const mobility = (myMoves + oppMoves) > 0
      ? ((100 * (myMoves - oppMoves)) / (myMoves + oppMoves + 2))
      : 0;
    const frontier = (myF + oppF) > 0
      ? ((100 * (oppF - myF)) / (myF + oppF + 2))
      : 0;
    const discRatio = (myDiscs + oppDiscs) > 0
      ? ((100 * (myDiscs - oppDiscs)) / (myDiscs + oppDiscs))
      : 0;

    // Parity bonus (moving last is valuable in endgame)
    const parity = (empty & 1) ? 14 : -14;

    const discWeight = empty < 16 ? 2.6 : empty < 32 ? 0.5 : -0.35;
    const mobWeight = empty < 16 ? 1.4 : 2.9;
    const frontWeight = empty < 16 ? 0.6 : 1.5;

    return Math.round(
      posScore +
      mobility * mobWeight +
      frontier * frontWeight +
      stab * 15 +
      discRatio * discWeight +
      (empty < 24 ? parity : 0)
    );
  }

  function evaluateBoard(board, player) {
    const [pLo, pHi, oLo, oHi] = boardToBitboards(board, player);
    return evaluateBB(pLo, pHi, oLo, oHi);
  }

  // Extract bitboard moves into preallocated or small array sorted by priority
  function extractOrderedMoves(mLo, mHi, ttBestSq, ply) {
    const moves = [];
    let x = mLo;
    while (x) {
      const sq = 31 - Math.clz32(x & -x);
      moves.push(sq);
      x &= x - 1;
    }
    x = mHi;
    while (x) {
      const sq = 32 + (31 - Math.clz32(x & -x));
      moves.push(sq);
      x &= x - 1;
    }
    if (moves.length <= 1) return moves;
    const k1 = ply < 64 ? killer1[ply] : -1;
    const k2 = ply < 64 ? killer2[ply] : -1;
    moves.sort((a, b) => {
      if (a === ttBestSq) return -1;
      if (b === ttBestSq) return 1;
      const sa = ORDER_PRIORITY[a] + (a === k1 ? 25 : a === k2 ? 15 : 0);
      const sb = ORDER_PRIORITY[b] + (b === k1 ? 25 : b === k2 ? 15 : 0);
      return sb - sa;
    });
    return moves;
  }

  // =========================================================================
  // Exact Endgame Solver (Bitboard + Fastest-First Ordering + TT + PVS)
  // Returns exact disc differential (myDiscs - oppDiscs).
  // =========================================================================
  function solveEndgameBB(pLo, pHi, oLo, oHi, empty, alpha, beta, ctx, prevPassed) {
    ctx.nodes++;
    if ((ctx.nodes & 4095) === 0 && ctx.deadline && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }

    if (empty === 0) {
      return popcnt64(pLo, pHi) - popcnt64(oLo, oHi);
    }

    // Leaf optimization for 1 empty square
    if (empty === 1) {
      const eLo = (~(pLo | oLo)) >>> 0;
      const eHi = (~(pHi | oHi)) >>> 0;
      const sq = eLo ? ctz32(eLo) : 32 + ctz32(eHi);
      computeFlipsBB(pLo, pHi, oLo, oHi, sq);
      if (gFlpLo | gFlpHi) {
        const fl = popcnt64(gFlpLo, gFlpHi);
        return popcnt64(pLo, pHi) - popcnt64(oLo, oHi) + 1 + 2 * fl;
      }
      computeFlipsBB(oLo, oHi, pLo, pHi, sq);
      if (gFlpLo | gFlpHi) {
        const fl = popcnt64(gFlpLo, gFlpHi);
        return popcnt64(pLo, pHi) - popcnt64(oLo, oHi) - 1 - 2 * fl;
      }
      return popcnt64(pLo, pHi) - popcnt64(oLo, oHi);
    }

    // TT lookup for empty >= 5
    let ttIdx = -1, hLo = 0, hHi = 0, ttBestSq = -1;
    if (empty >= 5) {
      [hLo, hHi] = computeHash(pLo, pHi, oLo, oHi);
      ttIdx = (hLo ^ hHi) & ETT_MASK;
      if (ettGen[ttIdx] === endGen && ettKeyLo[ttIdx] === hLo && ettKeyHi[ttIdx] === hHi) {
        const flag = ettFlag[ttIdx];
        const sc = ettScore[ttIdx];
        ttBestSq = ettBest[ttIdx];
        if (flag === 1) return sc;
        if (flag === 2 && sc > alpha) alpha = sc;
        else if (flag === 3 && sc < beta) beta = sc;
        if (alpha >= beta) return sc;
      }
    }

    genMovesBB(pLo, pHi, oLo, oHi);
    const mLo = gMovLo, mHi = gMovHi;

    if ((mLo | mHi) === 0) {
      if (prevPassed) {
        return popcnt64(pLo, pHi) - popcnt64(oLo, oHi);
      }
      return -solveEndgameBB(oLo, oHi, pLo, pHi, empty, -beta, -alpha, ctx, true);
    }

    const origAlpha = alpha;
    let best = -65;
    let bestSq = -1;

    // For empty >= 7, use Fastest-First (fewest opponent replies) ordering
    if (empty >= 7) {
      const cands = [];
      let x = mLo;
      while (x) {
        const sq = 31 - Math.clz32(x & -x);
        computeFlipsBB(pLo, pHi, oLo, oHi, sq);
        const npLo = (pLo | (1 << sq) | gFlpLo) >>> 0;
        const npHi = (pHi | gFlpHi) >>> 0;
        const noLo = (oLo & ~gFlpLo) >>> 0;
        const noHi = (oHi & ~gFlpHi) >>> 0;
        genMovesBB(noLo, noHi, npLo, npHi);
        const mob = popcnt64(gMovLo, gMovHi);
        const prio = (sq === ttBestSq ? -1000 : 0) + mob * 16 - (ORDER_PRIORITY[sq] >> 3);
        cands.push({ sq, npLo, npHi, noLo, noHi, prio });
        x &= x - 1;
      }
      x = mHi;
      while (x) {
        const sq = 32 + (31 - Math.clz32(x & -x));
        computeFlipsBB(pLo, pHi, oLo, oHi, sq);
        const npLo = (pLo | gFlpLo) >>> 0;
        const npHi = (pHi | (1 << (sq - 32)) | gFlpHi) >>> 0;
        const noLo = (oLo & ~gFlpLo) >>> 0;
        const noHi = (oHi & ~gFlpHi) >>> 0;
        genMovesBB(noLo, noHi, npLo, npHi);
        const mob = popcnt64(gMovLo, gMovHi);
        const prio = (sq === ttBestSq ? -1000 : 0) + mob * 16 - (ORDER_PRIORITY[sq] >> 3);
        cands.push({ sq, npLo, npHi, noLo, noHi, prio });
        x &= x - 1;
      }
      cands.sort((a, b) => a.prio - b.prio);

      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        let val;
        if (i === 0) {
          val = -solveEndgameBB(c.noLo, c.noHi, c.npLo, c.npHi, empty - 1, -beta, -alpha, ctx, false);
        } else {
          val = -solveEndgameBB(c.noLo, c.noHi, c.npLo, c.npHi, empty - 1, -alpha - 1, -alpha, ctx, false);
          if (!ctx.aborted && val > alpha && val < beta) {
            val = -solveEndgameBB(c.noLo, c.noHi, c.npLo, c.npHi, empty - 1, -beta, -val, ctx, false);
          }
        }
        if (ctx.aborted) return 0;
        if (val > best) { best = val; bestSq = c.sq; }
        if (val > alpha) alpha = val;
        if (alpha >= beta) break;
      }
    } else {
      // Fast bit-scan loop for shallow endgame (empty 2..6)
      const tryMove = sq => {
        computeFlipsBB(pLo, pHi, oLo, oHi, sq);
        const npLo = (sq < 32 ? (pLo | (1 << sq) | gFlpLo) : (pLo | gFlpLo)) >>> 0;
        const npHi = (sq >= 32 ? (pHi | (1 << (sq - 32)) | gFlpHi) : (pHi | gFlpHi)) >>> 0;
        const noLo = (oLo & ~gFlpLo) >>> 0;
        const noHi = (oHi & ~gFlpHi) >>> 0;
        const val = -solveEndgameBB(noLo, noHi, npLo, npHi, empty - 1, -beta, -alpha, ctx, false);
        if (ctx.aborted) return true;
        if (val > best) { best = val; bestSq = sq; }
        if (val > alpha) alpha = val;
        return alpha >= beta;
      };

      if (ttBestSq >= 0) {
        const hit = ttBestSq < 32 ? (mLo & (1 << ttBestSq)) : (mHi & (1 << (ttBestSq - 32)));
        if (hit && tryMove(ttBestSq)) {
          if (!ctx.aborted && ttIdx >= 0) {
            ettGen[ttIdx] = endGen;
            ettKeyLo[ttIdx] = hLo;
            ettKeyHi[ttIdx] = hHi;
            ettScore[ttIdx] = best;
            ettBest[ttIdx] = bestSq;
            ettFlag[ttIdx] = 2;
          }
          return best;
        }
      }

      let x = mLo;
      while (x) {
        const sq = 31 - Math.clz32(x & -x);
        x &= x - 1;
        if (sq === ttBestSq) continue;
        if (tryMove(sq)) break;
      }
      if (!ctx.aborted && alpha < beta) {
        x = mHi;
        while (x) {
          const sq = 32 + (31 - Math.clz32(x & -x));
          x &= x - 1;
          if (sq === ttBestSq) continue;
          if (tryMove(sq)) break;
        }
      }
    }

    if (!ctx.aborted && ttIdx >= 0) {
      ettGen[ttIdx] = endGen;
      ettKeyLo[ttIdx] = hLo;
      ettKeyHi[ttIdx] = hHi;
      ettScore[ttIdx] = best;
      ettBest[ttIdx] = bestSq;
      ettFlag[ttIdx] = best <= origAlpha ? 3 : best >= beta ? 2 : 1;
    }
    return best;
  }

  // Legacy wrapper for solveEndgame(board, player, alpha, beta, ctx, prevPassed)
  function solveEndgame(board, player, alpha, beta, ctx, prevPassed) {
    const [pLo, pHi, oLo, oHi] = boardToBitboards(board, player);
    const empty = 64 - popcnt64(pLo, pHi) - popcnt64(oLo, oHi);
    bumpEndGen();
    return solveEndgameBB(pLo, pHi, oLo, oHi, empty, alpha, beta, ctx || { nodes: 0, deadline: 0, aborted: false }, Boolean(prevPassed));
  }

  // =========================================================================
  // Principal Variation Search (PVS) with Fixed-Size Zobrist TT
  // =========================================================================
  function pvs(pLo, pHi, oLo, oHi, depth, alpha, beta, ply, ctx, prevPassed) {
    ctx.nodes++;
    if ((ctx.nodes & 2047) === 0 && ctx.deadline && Date.now() >= ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }

    if (depth <= 0) {
      return evaluateBB(pLo, pHi, oLo, oHi);
    }

    const [hLo, hHi] = computeHash(pLo, pHi, oLo, oHi);
    const ttIdx = (hLo ^ hHi) & TT_MASK;
    let ttBestSq = -1;
    if (ttGen[ttIdx] === searchGen && ttKeyLo[ttIdx] === hLo && ttKeyHi[ttIdx] === hHi) {
      ttBestSq = ttBest[ttIdx];
      if (ttDepth[ttIdx] >= depth) {
        const flag = ttFlag[ttIdx];
        const sc = ttScore[ttIdx];
        if (flag === 1) return sc;
        if (flag === 2 && sc > alpha) alpha = sc;
        else if (flag === 3 && sc < beta) beta = sc;
        if (alpha >= beta) return sc;
      }
    }

    genMovesBB(pLo, pHi, oLo, oHi);
    const mLo = gMovLo, mHi = gMovHi;
    if ((mLo | mHi) === 0) {
      if (prevPassed) {
        return evaluateBB(pLo, pHi, oLo, oHi);
      }
      return -pvs(oLo, oHi, pLo, pHi, depth, -beta, -alpha, ply + 1, ctx, true);
    }

    const moves = extractOrderedMoves(mLo, mHi, ttBestSq, ply);
    const origAlpha = alpha;
    let bestScore = -10000000;
    let bestSq = moves[0];

    for (let i = 0; i < moves.length; i++) {
      const sq = moves[i];
      computeFlipsBB(pLo, pHi, oLo, oHi, sq);
      const npLo = (sq < 32 ? (pLo | (1 << sq) | gFlpLo) : (pLo | gFlpLo)) >>> 0;
      const npHi = (sq >= 32 ? (pHi | (1 << (sq - 32)) | gFlpHi) : (pHi | gFlpHi)) >>> 0;
      const noLo = (oLo & ~gFlpLo) >>> 0;
      const noHi = (oHi & ~gFlpHi) >>> 0;

      let val;
      if (i === 0) {
        val = -pvs(noLo, noHi, npLo, npHi, depth - 1, -beta, -alpha, ply + 1, ctx, false);
      } else {
        val = -pvs(noLo, noHi, npLo, npHi, depth - 1, -alpha - 1, -alpha, ply + 1, ctx, false);
        if (!ctx.aborted && val > alpha && val < beta) {
          val = -pvs(noLo, noHi, npLo, npHi, depth - 1, -beta, -val, ply + 1, ctx, false);
        }
      }
      if (ctx.aborted) return 0;

      if (val > bestScore) {
        bestScore = val;
        bestSq = sq;
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) {
        if (ply < 64 && killer1[ply] !== sq) {
          killer2[ply] = killer1[ply];
          killer1[ply] = sq;
        }
        break;
      }
    }

    if (!ctx.aborted) {
      ttGen[ttIdx] = searchGen;
      ttKeyLo[ttIdx] = hLo;
      ttKeyHi[ttIdx] = hHi;
      ttScore[ttIdx] = bestScore;
      ttDepth[ttIdx] = depth;
      ttBest[ttIdx] = bestSq;
      ttFlag[ttIdx] = bestScore <= origAlpha ? 3 : bestScore >= beta ? 2 : 1;
    }
    return bestScore;
  }

  function makeRng(seed) {
    if (seed === undefined || seed === null) return Math.random;
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const OPPONENT_ELO_OFFSET = { 1: 500, 2: 340, 3: 210, 4: 115, 5: 45, 6: 0 };

  function normalizeOpponentLevel(level) {
    const n = Number(level);
    if (!Number.isFinite(n)) return 6;
    return Math.max(1, Math.min(6, Math.round(n)));
  }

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
    if (score >= 90000) return 99;
    if (score <= -90000) return 1;
    const baseLogit = score / 180;
    const oppLogit = (eloOffset * Math.LN10) / 400;
    const damp = score < 0 ? 1 / (1 + Math.abs(score) / 360) : 1;
    const pct = 100 / (1 + Math.exp(-(baseLogit + oppLogit * damp)));
    return Math.max(1, Math.min(99, Math.round(pct)));
  }

  function evaluateMoves(state, level = 6, options = {}) {
    const E = getEngine();
    if (!state || state.over) return [];
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return [];

    const lvl = Math.max(1, Math.min(6, Number(level) || 6));
    const oppLevel = normalizeOpponentLevel(options.opponentLevel);
    const cfg = LEVEL_CONFIG[lvl];
    const maxMs = options.maxMs !== undefined ? options.maxMs : cfg.maxMs;
    const startMs = Date.now();
    const deadline = maxMs > 0 ? startMs + maxMs : 0;
    const [pLo, pHi, oLo, oHi] = boardToBitboards(state.board, state.turn);
    const empty = 64 - popcnt64(pLo, pHi) - popcnt64(oLo, oHi);

    // Precompute bitboard successor for each root move
    const rootMoves = moves.map(m => {
      computeFlipsBB(pLo, pHi, oLo, oHi, m.idx);
      const npLo = (m.idx < 32 ? (pLo | (1 << m.idx) | gFlpLo) : (pLo | gFlpLo)) >>> 0;
      const npHi = (m.idx >= 32 ? (pHi | (1 << (m.idx - 32)) | gFlpHi) : (pHi | gFlpHi)) >>> 0;
      const noLo = (oLo & ~gFlpLo) >>> 0;
      const noHi = (oHi & ~gFlpHi) >>> 0;
      return { r: m.r, c: m.c, idx: m.idx, npLo, npHi, noLo, noHi, prio: ORDER_PRIORITY[m.idx] };
    });
    rootMoves.sort((a, b) => b.prio - a.prio || a.idx - b.idx);

    // Exact endgame solver when empty <= cfg.exactEmpty
    if (empty <= cfg.exactEmpty && cfg.exactEmpty > 0) {
      bumpEndGen();
      const ctx = { nodes: 0, deadline, aborted: false };
      const exactResults = [];
      for (let i = 0; i < rootMoves.length; i++) {
        const rm = rootMoves[i];
        const diff = -solveEndgameBB(rm.noLo, rm.noHi, rm.npLo, rm.npHi, empty - 1, -65, 65, ctx, false);
        if (ctx.aborted) break;
        exactResults.push({
          r: rm.r,
          c: rm.c,
          idx: rm.idx,
          score: diff,
          discDiff: diff,
          exact: true,
          winPct: scoreToWinPct(diff, true, oppLevel),
          depth: empty,
          nodes: ctx.nodes
        });
      }
      if (!ctx.aborted && exactResults.length === rootMoves.length) {
        exactResults.sort((a, b) => b.score - a.score || a.idx - b.idx);
        return exactResults.map((item, rank) => ({ ...item, rank: rank + 1 }));
      }
    }

    // Iterative deepening PVS across all root moves (consistent full evaluation per move)
    bumpGen();
    const ctx = { nodes: 0, deadline, aborted: false };
    let ordered = rootMoves;
    let bestResults = ordered.map(rm => ({
      r: rm.r,
      c: rm.c,
      idx: rm.idx,
      score: -evaluateBB(rm.noLo, rm.noHi, rm.npLo, rm.npHi),
      discDiff: null,
      exact: false,
      depth: 1
    }));
    bestResults.sort((a, b) => b.score - a.score || a.idx - b.idx);

    for (let depth = 1; depth <= cfg.maxDepth; depth++) {
      const current = [];
      let completed = true;
      for (let i = 0; i < ordered.length; i++) {
        const rm = ordered[i];
        const val = depth === 1
          ? -evaluateBB(rm.noLo, rm.noHi, rm.npLo, rm.npHi)
          : -pvs(rm.noLo, rm.noHi, rm.npLo, rm.npHi, depth - 1, -10000000, 10000000, 1, ctx, false);
        if (ctx.aborted) {
          completed = false;
          break;
        }
        current.push({
          r: rm.r,
          c: rm.c,
          idx: rm.idx,
          score: val,
          discDiff: null,
          exact: false,
          depth
        });
      }
      if (completed) {
        current.sort((a, b) => b.score - a.score || a.idx - b.idx);
        bestResults = current;
        ordered = current.map(item => rootMoves.find(rm => rm.idx === item.idx));
      } else {
        break;
      }
      if (deadline && Date.now() >= deadline) break;
    }

    return bestResults.map((item, rank) => ({
      ...item,
      winPct: scoreToWinPct(item.score, false, oppLevel),
      rank: rank + 1,
      nodes: ctx.nodes
    }));
  }

  function chooseMove(state, level = 4, options = {}) {
    const E = getEngine();
    if (!state || state.over) return null;
    const moves = E.getLegalMoves(state);
    if (moves.length === 0) return null;

    const startMs = Date.now();
    const lvl = Math.max(1, Math.min(6, Number(level) || 4));
    const cfg = LEVEL_CONFIG[lvl];
    const rng = makeRng(options.seed);

    if (moves.length === 1) {
      return {
        r: moves[0].r,
        c: moves[0].c,
        idx: moves[0].idx,
        score: 0,
        exact: false,
        depth: 0,
        nodes: 1,
        elapsedMs: Date.now() - startMs
      };
    }

    const evaluated = evaluateMoves(state, lvl, options);
    if (evaluated.length === 0) return null;

    let chosen = evaluated[0];
    if (cfg.randomPick > 0 && rng() < cfg.randomPick) {
      const poolSize = Math.min(evaluated.length, lvl === 1 ? evaluated.length : 3);
      chosen = evaluated[Math.floor(rng() * poolSize)];
    } else if (cfg.noise > 0) {
      let bestNoisy = -Infinity;
      for (let i = 0; i < evaluated.length; i++) {
        const noisy = evaluated[i].score + (rng() * 2 - 1) * cfg.noise;
        if (noisy > bestNoisy) {
          bestNoisy = noisy;
          chosen = evaluated[i];
        }
      }
    }

    return {
      r: chosen.r,
      c: chosen.c,
      idx: chosen.idx,
      score: chosen.score,
      discDiff: chosen.discDiff,
      exact: chosen.exact,
      winPct: chosen.winPct,
      depth: chosen.depth,
      nodes: chosen.nodes,
      elapsedMs: Date.now() - startMs
    };
  }

  return {
    LEVEL_CONFIG,
    OPPONENT_ELO_OFFSET,
    scoreToWinPct,
    evaluateBoard,
    evaluateMoves,
    chooseMove,
    solveEndgame
  };
})();

if (typeof globalThis !== 'undefined') {
  globalThis.OthelloLiteAI = OthelloLiteAI;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = OthelloLiteAI;
}
