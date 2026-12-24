import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OthelloEngine = require('../engine.js');
const OthelloLiteAI = require('../lite-ai.js');
const OthelloAI = require('../ai.js');

// Independent exact minimax reference solver for small endgame verification (10-12 empties)
function exactReferenceDiff(board, player, alpha = -64, beta = 64, prevPassed = false) {
  const moves = OthelloEngine.getLegalMovesForBoard(board, player);
  const opp = OthelloEngine.opponent(player);
  if (moves.length === 0) {
    if (prevPassed) {
      const c = OthelloEngine.countDiscs(board);
      return player === OthelloEngine.BLACK ? c.black - c.white : c.white - c.black;
    }
    return -exactReferenceDiff(board, opp, -beta, -alpha, true);
  }
  let best = -65;
  for (const m of moves) {
    const next = board.slice();
    next[m.idx] = player;
    for (const f of m.flips) next[f] = player;
    const val = -exactReferenceDiff(next, opp, -beta, -alpha, false);
    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return best;
}

after(async () => {
  await OthelloAI.shutdown();
});

test('Egaroucid WASM initializes cleanly and returns a legal opening move', async () => {
  const t0 = Date.now();
  const state = OthelloEngine.createInitialState();
  const res = await OthelloAI.chooseMoveAsync(state, 6, { strictWasm: true });
  const elapsed = Date.now() - t0;

  assert.ok(res, 'Expected a move result');
  assert.equal(res.engine, 'egaroucid');
  assert.ok(OthelloEngine.isLegalMove(state, res.r, res.c), `Move (${res.r},${res.c}) must be legal`);
  assert.equal(res.idx, OthelloEngine.indexOf(res.r, res.c));
  assert.ok(res.winPct >= 1 && res.winPct <= 99);
  assert.ok(elapsed < 15000, `Startup + opening took too long: ${elapsed}ms`);
});

test('L1-L5 delegate immediately to calibrated OthelloLiteAI while L6 runs Egaroucid WASM', async () => {
  let state = OthelloEngine.createInitialState();
  for (let ply = 0; ply < 24; ply++) {
    const moves = OthelloEngine.getLegalMoves(state);
    if (!moves.length) break;
    const pick = moves[(ply * 7 + 3) % moves.length];
    state = OthelloEngine.applyMove(state, pick.r, pick.c).state;
  }
  const legal = OthelloEngine.getLegalMoves(state);
  assert.ok(legal.length >= 2, 'Midgame should have multiple legal moves');

  for (const lv of [1, 2, 3, 4, 5]) {
    const res = await OthelloAI.chooseMoveAsync(state, lv, { seed: 42 });
    const direct = OthelloLiteAI.chooseMove(state, lv, { seed: 42 });
    assert.ok(res, `Level ${lv} returned null`);
    assert.equal(res.engine, 'lite', `Level ${lv} should delegate to OthelloLiteAI`);
    assert.equal(res.idx, direct.idx, `Level ${lv} should match OthelloLiteAI identically`);
    assert.ok(OthelloEngine.isLegalMove(state, res.r, res.c), `Level ${lv} returned illegal move`);
    assert.ok(res.winPct >= 1 && res.winPct <= 99);
  }

  const l6 = await OthelloAI.chooseMoveAsync(state, 6, { strictWasm: true });
  assert.ok(l6, 'Level 6 returned null');
  assert.equal(l6.engine, 'egaroucid');
  assert.ok(OthelloEngine.isLegalMove(state, l6.r, l6.c), 'Level 6 returned illegal move');
  assert.ok(Number.isFinite(l6.discDiff) && l6.discDiff >= -64 && l6.discDiff <= 64);
  assert.ok(l6.winPct >= 1 && l6.winPct <= 99);
});

test('Egaroucid WASM handles forced-pass and no-legal-move positions safely', async () => {
  // Construct a board where White has NO legal moves, while Black has a legal move
  const board = new Array(64).fill(OthelloEngine.EMPTY);
  board[0] = OthelloEngine.BLACK; // a1
  board[1] = OthelloEngine.WHITE; // b1
  // Black can play c1 (idx 2) to flip b1; White has no legal move at all.
  const whiteStuckState = {
    board,
    turn: OthelloEngine.WHITE,
    over: false,
    winner: OthelloEngine.EMPTY,
    counts: OthelloEngine.countDiscs(board),
    lastMove: null,
    moveNumber: 10,
    history: [],
    redoStack: []
  };
  assert.equal(OthelloEngine.getLegalMoves(whiteStuckState).length, 0);
  const noMove = await OthelloAI.chooseMoveAsync(whiteStuckState, 6, { strictWasm: true });
  assert.equal(noMove, null);

  // Now Black to move (after forced pass)
  const blackState = { ...whiteStuckState, turn: OthelloEngine.BLACK };
  const blackMove = await OthelloAI.chooseMoveAsync(blackState, 6, { strictWasm: true });
  assert.ok(blackMove);
  assert.equal(blackMove.r, 0);
  assert.equal(blackMove.c, 2);
});

test('Egaroucid WASM solves a 10-empty endgame position with exact disc differential', async () => {
  // Play deterministically until 10 empty squares remain
  let state = OthelloEngine.createInitialState();
  while (!state.over && state.counts.empty > 10) {
    const moves = OthelloEngine.getLegalMoves(state);
    const pick = moves[(state.moveNumber * 5 + 1) % moves.length];
    state = OthelloEngine.applyMove(state, pick.r, pick.c).state;
  }
  assert.equal(state.over, false);
  assert.equal(state.counts.empty, 10);

  const expectedExact = exactReferenceDiff(state.board, state.turn);
  const res = await OthelloAI.chooseMoveAsync(state, 6, { strictWasm: true });
  assert.ok(res);
  assert.equal(res.engine, 'egaroucid');
  assert.equal(res.exact, true);
  assert.equal(res.discDiff, expectedExact, `Expected exact discDiff ${expectedExact}, got ${res.discDiff}`);

  // Verify chosen move actually achieves the exact optimal value
  const after = OthelloEngine.applyMove(state, res.r, res.c).state;
  const oppVal = after.over
    ? (state.turn === OthelloEngine.BLACK ? after.counts.black - after.counts.white : after.counts.white - after.counts.black)
    : (after.turn === state.turn
      ? exactReferenceDiff(after.board, after.turn)
      : -exactReferenceDiff(after.board, after.turn));
  assert.equal(oppVal, expectedExact, 'Chosen endgame move must achieve optimal exact score');
});

test('evaluateMovesAsync returns calibrated scores and win% for all legal moves', async () => {
  // 10-empty endgame: verify every legal move is evaluated accurately
  let state = OthelloEngine.createInitialState();
  while (!state.over && state.counts.empty > 10) {
    const moves = OthelloEngine.getLegalMoves(state);
    const pick = moves[(state.moveNumber * 5 + 1) % moves.length];
    state = OthelloEngine.applyMove(state, pick.r, pick.c).state;
  }
  const legal = OthelloEngine.getLegalMoves(state);
  const evals = await OthelloAI.evaluateMovesAsync(state, 6, { profile: 'ultra', strictWasm: true });

  assert.equal(evals.length, legal.length);
  for (let i = 0; i < evals.length; i++) {
    const item = evals[i];
    assert.equal(item.engine, 'egaroucid');
    assert.equal(item.rank, i + 1);
    assert.equal(item.exact, true);
    assert.ok(Number.isFinite(item.discDiff) && item.discDiff >= -64 && item.discDiff <= 64);
    assert.ok(item.winPct >= 1 && item.winPct <= 99);
    if (i > 0) assert.ok(evals[i - 1].score >= item.score, 'Results must be sorted descending');
  }
  const expectedBest = exactReferenceDiff(state.board, state.turn);
  assert.equal(evals[0].discDiff, expectedBest);
});

test('aborted signal cancels cleanly and sync methods delegate to OthelloLiteAI', async () => {
  const state = OthelloEngine.createInitialState();
  const cancelled = await OthelloAI.chooseMoveAsync(state, 6, { signal: { aborted: true }, strictWasm: true });
  assert.equal(cancelled, null);

  const cancelledLite = await OthelloAI.chooseMoveAsync(state, 4, { signal: { aborted: true } });
  assert.equal(cancelledLite, null);

  const syncMove = OthelloAI.chooseMove(state, 4);
  assert.ok(syncMove && syncMove.engine === 'lite');
  assert.ok(OthelloEngine.isLegalMove(state, syncMove.r, syncMove.c));

  const syncEvals = OthelloAI.evaluateMoves(state, 4);
  assert.equal(syncEvals.length, 4);
  assert.ok(syncEvals.every(e => e.engine === 'lite' && e.winPct >= 1 && e.winPct <= 99));
});

test('evaluateMovesAsync adjusts expected win% by opponentLevel while preserving objective move ranking', async () => {
  const state = OthelloEngine.createInitialState();
  const ev1 = await OthelloAI.evaluateMovesAsync(state, 6, { profile: 'fast', opponentLevel: 1, strictWasm: true });
  const ev3 = await OthelloAI.evaluateMovesAsync(state, 6, { profile: 'fast', opponentLevel: 3, strictWasm: true });
  const ev6 = await OthelloAI.evaluateMovesAsync(state, 6, { profile: 'fast', opponentLevel: 6, strictWasm: true });

  assert.equal(ev1.length, 4);
  assert.deepEqual(ev1.map(m => m.idx), ev6.map(m => m.idx));
  assert.deepEqual(ev3.map(m => m.idx), ev6.map(m => m.idx));
  assert.ok(ev1[0].winPct > ev3[0].winPct, `Expected Lv.1 (${ev1[0].winPct}%) > Lv.3 (${ev3[0].winPct}%)`);
  assert.ok(ev3[0].winPct > ev6[0].winPct, `Expected Lv.3 (${ev3[0].winPct}%) > Lv.6 (${ev6[0].winPct}%)`);
});

test('L6 (Egaroucid WASM) defeats L5 (OthelloLiteAI) cleanly across both colors', async () => {
  async function playMatch(egSide) {
    let state = OthelloEngine.createInitialState();
    let egMoves = 0;
    let liteMoves = 0;
    while (!state.over) {
      const isEg = state.turn === egSide;
      const move = isEg
        ? await OthelloAI.chooseMoveAsync(state, 6, { strictWasm: true })
        : await OthelloAI.chooseMoveAsync(state, 5);
      assert.ok(move, 'Expected a legal move');
      assert.equal(move.engine, isEg ? 'egaroucid' : 'lite');
      if (isEg) egMoves++;
      else liteMoves++;
      const applied = OthelloEngine.applyMove(state, move.r, move.c);
      assert.ok(applied.ok);
      state = applied.state;
    }
    assert.ok(egMoves > 0 && liteMoves > 0);
    const egDiscs = egSide === OthelloEngine.BLACK ? state.counts.black : state.counts.white;
    const liteDiscs = egSide === OthelloEngine.BLACK ? state.counts.white : state.counts.black;
    return { egDiscs, liteDiscs, diff: egDiscs - liteDiscs };
  }

  const asBlack = await playMatch(OthelloEngine.BLACK);
  const asWhite = await playMatch(OthelloEngine.WHITE);
  console.log(`L6 (Egaroucid) vs L5 (Lite): Black ${asBlack.egDiscs}-${asBlack.liteDiscs} (${asBlack.diff >= 0 ? '+' : ''}${asBlack.diff}), White ${asWhite.egDiscs}-${asWhite.liteDiscs} (${asWhite.diff >= 0 ? '+' : ''}${asWhite.diff})`);
  assert.ok(asBlack.egDiscs > asBlack.liteDiscs, `L6 as Black should beat L5: ${asBlack.egDiscs}-${asBlack.liteDiscs}`);
  assert.ok(asWhite.egDiscs > asWhite.liteDiscs, `L6 as White should beat L5: ${asWhite.egDiscs}-${asWhite.liteDiscs}`);
});
