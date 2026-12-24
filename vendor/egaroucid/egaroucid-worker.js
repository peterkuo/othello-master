/* Egaroucid for Web Worker (GPL-3.0-or-later) */
'use strict';

let engineReady = false;
let mod = null;

function fatal(error) {
  engineReady = false;
  self.postMessage({ type: 'fatal', error: String(error && error.message || error) });
}

function legalMoves(board, player) {
  const moves = [];
  for (let cell = 0; cell < 64; ++cell) {
    if (board[cell] !== -1) continue;
    for (const [dy, dx] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
      let y = (cell >> 3) + dy;
      let x = (cell & 7) + dx;
      let count = 0;
      while (y >= 0 && y < 8 && x >= 0 && x < 8 && board[y * 8 + x] === 1 - player) {
        ++count;
        y += dy;
        x += dx;
      }
      if (count && y >= 0 && y < 8 && x >= 0 && x < 8 && board[y * 8 + x] === player) {
        moves.push(cell);
        break;
      }
    }
  }
  return moves;
}

self.onmessage = function (event) {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    try {
      const wasmBytes = new Uint8Array(msg.wasmBuf);
      self.Module = {
        noInitialRun: true,
        wasmBinary: wasmBytes,
        print: function () {},
        printErr: function () {},
        onAbort: fatal,
        onRuntimeInitialized: function () {
          let pointer = 0;
          try {
            mod = self.Module;
            pointer = mod._malloc(4);
            if (!pointer || mod._init_ai(pointer) !== 0) {
              throw new Error('Egaroucid init_ai failed');
            }
            engineReady = true;
            self.postMessage({ type: 'ready' });
          } catch (error) {
            fatal(error);
          } finally {
            if (pointer && mod && mod._free) mod._free(pointer);
          }
        }
      };
      (0, eval)(msg.jsText);
    } catch (error) {
      fatal(error);
    }
    return;
  }

  const { id, type, board, level, player } = msg;
  let boardPointer = 0;
  let valuesPointer = 0;
  try {
    if (!engineReady || !mod) throw new Error('Egaroucid is not ready');
    if (
      !Array.isArray(board) ||
      board.length !== 64 ||
      board.some(v => v !== -1 && v !== 0 && v !== 1) ||
      (player !== 0 && player !== 1) ||
      !Number.isInteger(level) || level < 0 || level > 15 ||
      (type !== 'move' && type !== 'eval')
    ) {
      throw new Error('Invalid Egaroucid request');
    }

    const legal = legalMoves(board, player);
    if (!legal.length) {
      self.postMessage({ id, move: -1, value: null, values: new Array(64).fill(-1) });
      return;
    }

    boardPointer = mod._malloc(64 * 4);
    if (!boardPointer) throw new Error('Board allocation failed');
    mod.HEAP32.set(board, boardPointer / 4);

    if (type === 'move') {
      const packed = mod._ai_js(boardPointer, level, player);
      const move = Math.floor(packed / 1000);
      if (!legal.includes(move)) throw new Error('Egaroucid returned an illegal move: ' + move);
      const value = packed - move * 1000 - 100;
      self.postMessage({ id, move, value });
    } else {
      valuesPointer = mod._malloc(74 * 4);
      if (!valuesPointer) throw new Error('Eval allocation failed');
      // C++ calc_value flips ai_player internally: input_board(&b, arr_board, 1 - ai_player)
      mod._calc_value(boardPointer, valuesPointer, level, 1 - player);
      const values = Array.from(mod.HEAP32.subarray(valuesPointer / 4 + 10, valuesPointer / 4 + 74));
      self.postMessage({ id, values });
    }
  } catch (error) {
    self.postMessage({ id, error: String(error && error.message || error) });
  } finally {
    if (valuesPointer && mod && mod._free) mod._free(valuesPointer);
    if (boardPointer && mod && mod._free) mod._free(boardPointer);
  }
};
