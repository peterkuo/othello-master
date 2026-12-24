'use strict';

// Pure 8x8 Othello / Reversi rules engine.
// Standard setup: d4=White, e4=Black, d5=Black, e5=White; Black moves first.
const OthelloEngine = (() => {
  const EMPTY = 0;
  const BLACK = 1;
  const WHITE = 2;
  const SIZE = 8;
  const BOARD_CELLS = 64;
  const COLS = 'abcdefgh';
  const DIRS = [
    [-1, -1], [-1, 0], [-1, 1],
    [0, -1],           [0, 1],
    [1, -1],  [1, 0],  [1, 1]
  ];

  const opponent = player => (player === BLACK ? WHITE : BLACK);
  const inBounds = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  const indexOf = (r, c) => r * SIZE + c;
  const coordsOf = idx => ({ r: idx >> 3, c: idx & 7 });

  function coordToAlg(r, c) {
    if (!inBounds(r, c)) return '';
    return COLS[c] + String(r + 1);
  }

  function algToCoord(alg) {
    if (typeof alg !== 'string' || alg.length !== 2) return null;
    const c = COLS.indexOf(alg[0].toLowerCase());
    const r = Number(alg[1]) - 1;
    if (c < 0 || !Number.isInteger(r) || r < 0 || r >= SIZE) return null;
    return { r, c, idx: indexOf(r, c) };
  }

  function countDiscs(board) {
    let black = 0;
    let white = 0;
    for (let i = 0; i < BOARD_CELLS; i++) {
      const v = board[i];
      if (v === BLACK) black++;
      else if (v === WHITE) white++;
    }
    return { black, white, empty: BOARD_CELLS - black - white };
  }

  function getFlips(board, r, c, player) {
    if (!inBounds(r, c) || (player !== BLACK && player !== WHITE)) return [];
    const start = indexOf(r, c);
    if (board[start] !== EMPTY) return [];
    const opp = opponent(player);
    const flipped = [];

    for (let d = 0; d < 8; d++) {
      const dr = DIRS[d][0];
      const dc = DIRS[d][1];
      let nr = r + dr;
      let nc = c + dc;
      if (!inBounds(nr, nc) || board[indexOf(nr, nc)] !== opp) continue;

      const line = [];
      while (inBounds(nr, nc)) {
        const idx = indexOf(nr, nc);
        const cell = board[idx];
        if (cell === opp) {
          line.push(idx);
          nr += dr;
          nc += dc;
        } else if (cell === player) {
          for (let k = 0; k < line.length; k++) flipped.push(line[k]);
          break;
        } else {
          break;
        }
      }
    }
    return flipped;
  }

  function getLegalMovesForBoard(board, player) {
    const moves = [];
    if (player !== BLACK && player !== WHITE) return moves;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const idx = indexOf(r, c);
        if (board[idx] !== EMPTY) continue;
        const flips = getFlips(board, r, c, player);
        if (flips.length > 0) {
          moves.push({ r, c, idx, flips });
        }
      }
    }
    return moves;
  }

  function hasAnyLegalMove(board, player) {
    if (player !== BLACK && player !== WHITE) return false;
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[indexOf(r, c)] !== EMPTY) continue;
        if (getFlips(board, r, c, player).length > 0) return true;
      }
    }
    return false;
  }

  function createInitialBoard() {
    const board = new Array(BOARD_CELLS).fill(EMPTY);
    board[indexOf(3, 3)] = WHITE; // d4
    board[indexOf(3, 4)] = BLACK; // e4
    board[indexOf(4, 3)] = BLACK; // d5
    board[indexOf(4, 4)] = WHITE; // e5
    return board;
  }

  function createInitialState() {
    const board = createInitialBoard();
    return {
      board,
      turn: BLACK,
      over: false,
      winner: EMPTY,
      counts: countDiscs(board),
      lastMove: null,
      moveNumber: 0,
      history: [],
      redoStack: []
    };
  }

  function cloneMove(m) {
    if (!m) return null;
    return {
      r: m.r,
      c: m.c,
      idx: m.idx,
      player: m.player,
      flips: m.flips.slice(),
      passedOpponent: Boolean(m.passedOpponent)
    };
  }

  function cloneSnapshot(s) {
    return {
      board: s.board.slice(),
      turn: s.turn,
      over: s.over,
      winner: s.winner,
      counts: { ...s.counts },
      lastMove: cloneMove(s.lastMove),
      moveNumber: s.moveNumber
    };
  }

  function cloneState(state) {
    return {
      board: state.board.slice(),
      turn: state.turn,
      over: state.over,
      winner: state.winner,
      counts: { ...state.counts },
      lastMove: cloneMove(state.lastMove),
      moveNumber: state.moveNumber,
      history: state.history.map(cloneSnapshot),
      redoStack: state.redoStack.map(cloneSnapshot)
    };
  }

  function isLegalMove(state, r, c) {
    if (!state || state.over) return false;
    return getFlips(state.board, r, c, state.turn).length > 0;
  }

  function getLegalMoves(state, player) {
    if (!state) return [];
    const p = player === undefined ? state.turn : player;
    if (state.over && player === undefined) return [];
    return getLegalMovesForBoard(state.board, p);
  }

  function determineWinner(counts) {
    if (counts.black > counts.white) return BLACK;
    if (counts.white > counts.black) return WHITE;
    return EMPTY;
  }

  function applyMove(state, r, c) {
    if (!state || state.over) {
      return { ok: false, state, reason: 'gameOver' };
    }
    if (!Number.isInteger(r) || !Number.isInteger(c) || !inBounds(r, c)) {
      return { ok: false, state, reason: 'outOfBounds' };
    }
    const player = state.turn;
    const flips = getFlips(state.board, r, c, player);
    if (flips.length === 0) {
      return { ok: false, state, reason: 'illegalMove' };
    }

    const nextBoard = state.board.slice();
    const idx = indexOf(r, c);
    nextBoard[idx] = player;
    for (let i = 0; i < flips.length; i++) {
      nextBoard[flips[i]] = player;
    }

    const counts = countDiscs(nextBoard);
    const opp = opponent(player);
    let nextTurn = opp;
    let passed = false;
    let over = false;
    let winner = EMPTY;

    if (counts.empty === 0) {
      over = true;
      winner = determineWinner(counts);
    } else if (hasAnyLegalMove(nextBoard, opp)) {
      nextTurn = opp;
    } else if (hasAnyLegalMove(nextBoard, player)) {
      nextTurn = player;
      passed = true;
    } else {
      over = true;
      winner = determineWinner(counts);
    }

    const move = {
      r,
      c,
      idx,
      player,
      flips,
      passedOpponent: passed
    };

    const prevSnap = cloneSnapshot(state);
    const nextState = {
      board: nextBoard,
      turn: nextTurn,
      over,
      winner,
      counts,
      lastMove: move,
      moveNumber: state.moveNumber + 1,
      history: [...state.history.map(cloneSnapshot), prevSnap],
      redoStack: []
    };

    return { ok: true, state: nextState, move, passed, over };
  }

  function undo(state) {
    if (!state || !state.history || state.history.length === 0) {
      return { ok: false, state };
    }
    const history = state.history.map(cloneSnapshot);
    const prev = history.pop();
    const currentSnap = cloneSnapshot(state);
    const redoStack = [...state.redoStack.map(cloneSnapshot), currentSnap];
    return {
      ok: true,
      state: {
        ...prev,
        history,
        redoStack
      }
    };
  }

  function redo(state) {
    if (!state || !state.redoStack || state.redoStack.length === 0) {
      return { ok: false, state };
    }
    const redoStack = state.redoStack.map(cloneSnapshot);
    const next = redoStack.pop();
    const currentSnap = cloneSnapshot(state);
    const history = [...state.history.map(cloneSnapshot), currentSnap];
    return {
      ok: true,
      state: {
        ...next,
        history,
        redoStack
      }
    };
  }

  function positionKey(board, turn) {
    let s = '';
    for (let i = 0; i < BOARD_CELLS; i++) s += String(board[i]);
    return s + ':' + String(turn);
  }

  function serializeState(state) {
    return {
      board: state.board.slice(),
      turn: state.turn,
      over: state.over,
      winner: state.winner,
      counts: { ...state.counts },
      lastMove: cloneMove(state.lastMove),
      moveNumber: state.moveNumber
    };
  }

  function deserializeState(data) {
    if (!data || !Array.isArray(data.board) || data.board.length !== BOARD_CELLS) return null;
    const board = new Array(BOARD_CELLS);
    for (let i = 0; i < BOARD_CELLS; i++) {
      const v = data.board[i];
      if (v !== EMPTY && v !== BLACK && v !== WHITE) return null;
      board[i] = v;
    }
    const turn = data.turn === WHITE ? WHITE : BLACK;
    const counts = countDiscs(board);
    const over = Boolean(data.over);
    const winner = over ? determineWinner(counts) : EMPTY;
    const lastMove = data.lastMove && Number.isInteger(data.lastMove.r) && Number.isInteger(data.lastMove.c)
      ? {
          r: data.lastMove.r,
          c: data.lastMove.c,
          idx: indexOf(data.lastMove.r, data.lastMove.c),
          player: data.lastMove.player === WHITE ? WHITE : BLACK,
          flips: Array.isArray(data.lastMove.flips)
            ? data.lastMove.flips.filter(x => Number.isInteger(x) && x >= 0 && x < BOARD_CELLS)
            : [],
          passedOpponent: Boolean(data.lastMove.passedOpponent)
        }
      : null;
    const moveNumber = Number.isInteger(data.moveNumber) && data.moveNumber >= 0 ? data.moveNumber : 0;
    return {
      board,
      turn,
      over,
      winner,
      counts,
      lastMove,
      moveNumber,
      history: [],
      redoStack: []
    };
  }

  function boardFromStr(str) {
    if (typeof str !== 'string' || str.length !== BOARD_CELLS) return null;
    const b = new Array(BOARD_CELLS);
    for (let i = 0; i < BOARD_CELLS; i++) {
      const ch = str[i];
      if (ch === 'B' || ch === 'b' || ch === '1' || ch === 'X' || ch === 'x') b[i] = BLACK;
      else if (ch === 'W' || ch === 'w' || ch === '2' || ch === 'O' || ch === 'o') b[i] = WHITE;
      else if (ch === '.' || ch === '0' || ch === '-' || ch === '_') b[i] = EMPTY;
      else return null;
    }
    return b;
  }

  function boardToStr(board) {
    let s = '';
    for (let i = 0; i < BOARD_CELLS; i++) {
      s += board[i] === BLACK ? 'B' : board[i] === WHITE ? 'W' : '.';
    }
    return s;
  }

  function stateFromBoard(board, preferredTurn) {
    const counts = countDiscs(board);
    if (counts.black + counts.white === 0) return null;
    let turn = preferredTurn === WHITE ? WHITE : BLACK;
    const hasCur = hasAnyLegalMove(board, turn);
    const opp = opponent(turn);
    const hasOpp = hasAnyLegalMove(board, opp);
    let over = false;
    let winner = EMPTY;
    if (!hasCur && hasOpp) {
      turn = opp;
    } else if (!hasCur && !hasOpp) {
      over = true;
      winner = determineWinner(counts);
    }
    return {
      board: board.slice(),
      turn,
      over,
      winner,
      counts,
      lastMove: null,
      moveNumber: 0,
      history: [],
      redoStack: []
    };
  }

  function replayMovesFrom(startState, algList) {
    if (!Array.isArray(algList) || algList.length === 0) {
      return { ok: false, reason: 'emptyMoves' };
    }
    let st = cloneState(startState);
    const played = [];
    for (let i = 0; i < algList.length; i++) {
      const token = algList[i].toLowerCase();
      if (token === 'pass' || token === '--') continue;
      const coord = algToCoord(token);
      if (!coord) return { ok: false, reason: 'invalidCoord', move: algList[i], moveIndex: i };
      const res = applyMove(st, coord.r, coord.c);
      if (!res.ok) return { ok: false, reason: res.reason || 'illegalMove', move: algList[i], moveIndex: i };
      st = res.state;
      played.push(token);
    }
    if (played.length === 0) return { ok: false, reason: 'emptyMoves' };
    return { ok: true, kind: 'moves', state: st, moves: played };
  }

  function extractMoveTokens(text) {
    // Strip move numbers like "1." or "12." and optional disc markers (●, ○, B:, W:)
    const cleaned = text
      .replace(/\b\d+\s*\.\s*/g, ' ')
      .replace(/[●○⚫⚪]/g, ' ')
      .replace(/[,;|/\r\n\t]+/g, ' ')
      .trim();
    if (!cleaned) return null;
    const parts = cleaned.split(/\s+/);
    // Compact single-token transcript e.g. "f5d6c3d3" (even length >= 2, all [a-h][1-8])
    if (parts.length === 1 && parts[0].length >= 2 && parts[0].length % 2 === 0 && /^([a-hA-H][1-8])+$/.test(parts[0])) {
      const list = [];
      for (let i = 0; i < parts[0].length; i += 2) {
        list.push(parts[0].slice(i, i + 2).toLowerCase());
      }
      return list;
    }
    const list = [];
    for (const p of parts) {
      if (/^(?:pass|--)$/i.test(p)) {
        list.push('pass');
      } else if (/^[a-hA-H][1-8]$/.test(p)) {
        list.push(p.toLowerCase());
      } else {
        return null;
      }
    }
    return list.length > 0 ? list : null;
  }

  // Parse pasted move transcript, compact transcript, 64-char board (+ optional turn), or share URL (?pos= / ?moves=).
  function parseImportText(rawText) {
    if (typeof rawText !== 'string') return { ok: false, reason: 'empty' };
    const trimmed = rawText.trim();
    if (!trimmed) return { ok: false, reason: 'empty' };

    // 1. URL or query string containing ?pos= or ?moves=
    if (/^(?:https?:\/\/|\?)/i.test(trimmed) || /(?:^|[?&])(?:pos|moves)=/i.test(trimmed)) {
      let params = null;
      try {
        const u = /^https?:\/\//i.test(trimmed)
          ? new URL(trimmed)
          : new URL('https://example.invalid/' + (trimmed.startsWith('?') ? trimmed : '?' + trimmed));
        params = u.searchParams;
      } catch {
        return { ok: false, reason: 'invalidUrl' };
      }
      const posParam = params.get('pos');
      const movesParam = params.get('moves');
      const turnParam = (params.get('turn') || '').toLowerCase();
      const preferredTurn = (turnParam === 'w' || turnParam === 'white' || turnParam === '2') ? WHITE : BLACK;

      let baseState = createInitialState();
      if (posParam !== null) {
        const b = boardFromStr(posParam.trim());
        if (!b) return { ok: false, reason: 'invalidBoard' };
        baseState = stateFromBoard(b, preferredTurn);
        if (!baseState) return { ok: false, reason: 'emptyBoard' };
        if (!movesParam) {
          return { ok: true, kind: 'position', state: baseState, moves: [] };
        }
      }
      if (movesParam !== null) {
        const tokens = extractMoveTokens(movesParam);
        if (!tokens) return { ok: false, reason: 'invalidMoves' };
        return replayMovesFrom(baseState, tokens);
      }
      return { ok: false, reason: 'invalidUrl' };
    }

    // 2. Compact or spaced move transcript (checked before 64-char board so 32-move compact strings aren't misread)
    const moveTokens = extractMoveTokens(trimmed);
    if (moveTokens) {
      return replayMovesFrom(createInitialState(), moveTokens);
    }

    // 3. Raw 64-char board string (with optional whitespace/newlines and optional trailing turn b/w/1/2)
    let boardCandidate = trimmed;
    let preferredTurn = BLACK;
    const turnSuffix = trimmed.match(/^([\s\S]+?)(?:[\s:]+)(b|w|black|white|1|2)$/i);
    if (turnSuffix) {
      const compactHead = turnSuffix[1].replace(/\s+/g, '');
      if (compactHead.length === BOARD_CELLS) {
        boardCandidate = compactHead;
        const tVal = turnSuffix[2].toLowerCase();
        preferredTurn = (tVal === 'w' || tVal === 'white' || tVal === '2') ? WHITE : BLACK;
      }
    }
    const compactBoard = boardCandidate.replace(/\s+/g, '');
    if (compactBoard.length === BOARD_CELLS) {
      const b = boardFromStr(compactBoard);
      if (b) {
        const st = stateFromBoard(b, preferredTurn);
        if (!st) return { ok: false, reason: 'emptyBoard' };
        return { ok: true, kind: 'position', state: st, moves: [] };
      }
    }

    return { ok: false, reason: 'invalidFormat' };
  }

  return {
    EMPTY,
    BLACK,
    WHITE,
    SIZE,
    BOARD_CELLS,
    DIRS,
    opponent,
    inBounds,
    indexOf,
    coordsOf,
    coordToAlg,
    algToCoord,
    countDiscs,
    getFlips,
    getLegalMovesForBoard,
    hasAnyLegalMove,
    createInitialBoard,
    createInitialState,
    cloneState,
    isLegalMove,
    getLegalMoves,
    applyMove,
    undo,
    redo,
    positionKey,
    serializeState,
    deserializeState,
    boardFromStr,
    boardToStr,
    parseImportText
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = OthelloEngine;
}
