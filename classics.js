'use strict';

// 14 verified classic Othello openings, midgame tactical studies, and exact endgame puzzles.
// Every move is verified legal by OthelloEngine (and tested in tests/othello.test.mjs).
const OthelloClassics = (() => {
  const GAMES = [
    {
      id: 'tiger',
      cat: 'opening',
      title: {
        en: 'Tiger Opening (Mainline)',
        'zh-TW': '虎定石（經典主線）',
        'zh-CN': '虎定式（经典主线）',
        ja: '虎定石（メインライン）'
      },
      note: {
        en: 'The most famous diagonal opening in tournament Othello, balancing center control and quiet tempo.',
        'zh-TW': '黑白棋賽事中最經典的斜線定石，重視中心凝聚與安靜手（Quiet Move）節奏。',
        'zh-CN': '黑白棋赛事中最经典的斜线定式，重视中心凝聚与安静手节奏。'
      },
      moves: ['f5','d6','c3','d3','c4','f4','f6','f3','e6','e7','f7','c5','b6','g6','g5','c6']
    },
    {
      id: 'rose_v_tigh',
      cat: 'opening',
      title: {
        en: 'Rose-v-Tigh (Diagonal)',
        'zh-TW': '玫瑰定石（Rose-v-Tigh）',
        'zh-CN': '玫瑰定式（Rose-v-Tigh）',
        ja: 'ローズ定石'
      },
      note: {
        en: 'Named after World Champion Brian Rose, focusing on minimizing frontier discs while building central access.',
        'zh-TW': '以世界冠軍 Brian Rose 命名，強調減少外圍子（Frontier）並爭取中央行動力。',
        'zh-CN': '以世界冠军 Brian Rose 命名，强调减少外围子并争取中央行动力。'
      },
      moves: ['f5','d6','c3','d3','c4','f4','f6','g5','e6','d7','e3','g6','g3','c5','b6','b5']
    },
    {
      id: 'buffalo',
      cat: 'opening',
      title: {
        en: 'Buffalo Opening',
        'zh-TW': '水牛定石（Buffalo）',
        'zh-CN': '水牛定式（Buffalo）',
        ja: 'バッファロー定石'
      },
      note: {
        en: 'A sharp perpendicular opening where Black attacks the diagonal early with c3.',
        'zh-TW': '銳利的垂直系開局，黑方第 5 手 c3 迅速展開對角線反擊。',
        'zh-CN': '锐利的垂直系开局，黑方第 5 手 c3 迅速展开对角线反击。'
      },
      moves: ['f5','f6','e6','f4','c3','d6','f3','e3','g4','g5','h5','g3','d2','h3','g6','h4']
    },
    {
      id: 'heath',
      cat: 'opening',
      title: {
        en: 'Heath Opening',
        'zh-TW': '希斯定石（Heath）',
        'zh-CN': '希斯定式（Heath）',
        ja: 'ヒース定石'
      },
      note: {
        en: 'Aggressive parallel-family opening that tests both sides on edge timing and tempo.',
        'zh-TW': '積極的平行系開局，考驗雙方對邊線時機與節奏的掌控。',
        'zh-CN': '积极的平行系开局，考验双方对边线时机与节奏的掌控。'
      },
      moves: ['f5','f4','e3','f6','g5','d6','c6','g4','e6','h6','h5','h4','f3','c5','g6','g3']
    },
    {
      id: 'cat',
      cat: 'opening',
      title: {
        en: 'Cat Opening (Diagonal)',
        'zh-TW': '貓定石（Cat Opening）',
        'zh-CN': '猫定式（Cat Opening）',
        ja: '猫定石'
      },
      note: {
        en: 'Transposes smoothly into classic central battles while keeping Black compact in the sweet 16.',
        'zh-TW': '容易還原成經典中央對攻，黑方保持在中心 16 格內以利行動力。',
        'zh-CN': '容易还原成经典中央对攻，黑方保持在中心 16 格内以利行动力。'
      },
      moves: ['f5','d6','c4','d3','c3','f4','f6','g5','e6','d7','e3','g6','g3','c5','b6','b5']
    },
    {
      id: 'parallel',
      cat: 'opening',
      title: {
        en: 'Parallel Opening',
        'zh-TW': '平行開局（Parallel）',
        'zh-CN': '平行开局（Parallel）',
        ja: '平行取り'
      },
      note: {
        en: 'Classic symmetric structure where early disc minimization is critical to avoid running out of moves.',
        'zh-TW': '經典對稱開局，初期必須嚴格控制少吃子，避免中局失去行動力。',
        'zh-CN': '经典对称开局，初期必须严格控制少吃子，避免中局失去行动力。'
      },
      moves: ['f5','f6','e6','d6','c5','e3','f3','f4','d7','c8','g3','g4','e7','e2','d8','e8']
    },
    {
      id: 'diag_trap',
      cat: 'classic',
      title: {
        en: 'Diagonal Squeeze Study',
        'zh-TW': '對角線壓迫名局',
        'zh-CN': '对角线压迫名局',
        ja: '対角線スクイーズ'
      },
      note: {
        en: 'Demonstrates how controlling interior diagonals forces the opponent onto weak outer edges.',
        'zh-TW': '示範如何掌握內部對角線，迫使對手提早觸碰危險外圍與邊線。',
        'zh-CN': '示范如何掌握内部对角线，迫使对手提早触碰危险外围与边线。'
      },
      moves: ['f5','d6','c5','f4','e3','c6','d3','f3','e6','f7','e7','c4','c3','g6','b3','f6','g4','h3','b4','b5','g5','g3']
    },
    {
      id: 'wing_squeeze',
      cat: 'classic',
      title: {
        en: 'Wing Attack & Edge Control',
        'zh-TW': '翼形攻防與邊線控制',
        'zh-CN': '翼形攻防与边线控制',
        ja: 'ウイング攻防'
      },
      note: {
        en: 'Punishes an unbalanced edge formation by building a wedge and forcing C-square concessions.',
        'zh-TW': '針對不平衡的翼形邊線打入楔子，迫使對手讓出 C 位與角點。',
        'zh-CN': '针对不平衡的翼形边线打入楔子，迫使对手让出 C 位与角点。'
      },
      moves: ['f5','d6','c3','d3','c4','f4','c5','b3','c2','e6','c6','d2','e3','f3','b4','a4','c7','f6','f2','d1','c1','e1']
    },
    {
      id: 'mobility_master',
      cat: 'classic',
      title: {
        en: 'Mobility Mastery',
        'zh-TW': '行動力壓制典範',
        'zh-CN': '行动力压制典范',
        ja: '開放度・着手可能数理論'
      },
      note: {
        en: 'Stay small in the midgame: fewer discs now means far more safe options later.',
        'zh-TW': '中局「少子多步」的經典範例：保持少數內部棋子換取壓倒性的合法步數。',
        'zh-CN': '中局「少子多步」的经典范例：保持少数内部棋子换取压倒性的合法步数。'
      },
      moves: ['f5','f6','e6','d6','c5','c4','c6','e3','e7','d7','c7','f4','d3','b5','c3','b4','f3','b6','b3','a2','a6','c2']
    },
    {
      id: 'corner_gambit',
      cat: 'classic',
      title: {
        en: 'Tempo & Quiet Move Battle',
        'zh-TW': '節奏與安靜手對決',
        'zh-CN': '节奏与安静手对决',
        ja: '手損と静かな手'
      },
      note: {
        en: 'Shows how a single quiet interior move flips the initiative across the whole board.',
        'zh-TW': '展示一步看似不起眼的內部安靜手，如何瞬間扭轉全盤主導權。',
        'zh-CN': '展示一步看似不起眼的内部安静手，如何瞬间扭转全盘主导权。'
      },
      moves: ['f5','f4','e3','d6','c5','c4','d3','e6','c6','f6','c3','b5','b6','f3','a6','b4','g3','c7','a5','f2','g4','g5']
    },
    {
      id: 'end_corner_wedge',
      cat: 'endgame',
      title: {
        en: 'Endgame #1: Top-Left Wedge (+24)',
        'zh-TW': '殘局 #1：左上角楔入精算（+24）',
        'zh-CN': '残局 #1：左上角楔入精算（+24）',
        ja: '終盤 #1：左上隅のくさび（+24）'
      },
      note: {
        en: '8 empties left. Black to move: find the exact b1 wedge that secures the a1 corner for +24.',
        'zh-TW': '剩 8 空位，黑先：精準走 b1 搶佔先機並鎖定 a1 角，精確勝 +24 子。',
        'zh-CN': '剩 8 空位，黑先：精准走 b1 抢占先机并锁定 a1 角，精确胜 +24 子。'
      },
      startBoard: '..BBBBBB..WWWW..B.WWWB.WBWWWWBWWBWWBWWBWBWBBBBBWBBWWWBBWBBBBBBBW',
      startTurn: 1,
      moves: ['b1','b2','a1','g3','h2','g2','b3','a2']
    },
    {
      id: 'end_edge_parity',
      cat: 'endgame',
      title: {
        en: 'Endgame #2: Edge Parity Sweep (+42)',
        'zh-TW': '殘局 #2：邊線奇偶性清盤（+42）',
        'zh-CN': '残局 #2：边线奇偶性清盘（+42）',
        ja: '終盤 #2：辺のパリティ完全勝利（+42）'
      },
      note: {
        en: '8 empties left. Black to move: e1 seizes the top edge and preserves last-move parity.',
        'zh-TW': '剩 8 空位，黑先：先手搶佔 e1 邊線並維持奇偶性優勢，精確勝 +42 子。',
        'zh-CN': '剩 8 空位，黑先：先手抢占 e1 边线并维持奇偶性优势，精确胜 +42 子。'
      },
      startBoard: 'BBBW.B.WBBBBWWW.BBWWWWW.BWBWBBW.BBBWWWBBBBWWBBBBBWWWWBBBW..W.BBB',
      startTurn: 1,
      moves: ['e1','h4','e8','c8','b8','h3','g1','h2']
    },
    {
      id: 'end_corner_race',
      cat: 'endgame',
      title: {
        en: 'Endgame #3: Corner Timing (+26)',
        'zh-TW': '殘局 #3：奪角時機抉擇（+26）',
        'zh-CN': '残局 #3：夺角时机抉择（+26）',
        ja: '終盤 #3：隅取りのタイミング（+26）'
      },
      note: {
        en: '8 empties left. Black to move: resist grabbing a corner immediately — a5 wins by +26 (12 discs ahead of 2nd best)!',
        'zh-TW': '剩 8 空位，黑先：忍住先走 a5 控制左邊，比次佳步多贏 12 子，精確勝 +26！',
        'zh-CN': '剩 8 空位，黑先：忍住先走 a5 控制左边，比次佳步多赢 12 子，精确胜 +26！'
      },
      startBoard: 'BBBWWWW.WBWWWWWWWWBWWWWWWWBBWBBW.BBWBWBWBBBBWBWWB.BWWW.W..WWWW..',
      startTurn: 1,
      moves: ['a5','b8','h1','b7','h8','g7','a8','g8']
    },
    {
      id: 'end_quiet_finish',
      cat: 'endgame',
      title: {
        en: 'Endgame #4: Quiet c8 Finish (+28)',
        'zh-TW': '殘局 #4：底線 c8 精準收官（+28）',
        'zh-CN': '残局 #4：底线 c8 精准收官（+28）',
        ja: '終盤 #4：c8 の決め手（+28）'
      },
      note: {
        en: '8 empties left. Black to move: c8 locks in the bottom-right region for a decisive +28 victory.',
        'zh-TW': '剩 8 空位，黑先：c8 穩住底線結構並主導右下角收官，精確勝 +28 子。',
        'zh-CN': '剩 8 空位，黑先：c8 稳住底线结构并主导右下角收官，精确胜 +28 子。'
      },
      startBoard: 'WWW.WBBBWWWBWW.BBWBWWWBBBBBBWBBBBBBWWWBBBBBB.WWBBBBB.B.WBW.BBB..',
      startTurn: 1,
      moves: ['c8','d1','g2','e6','h8','g8','g7','e7']
    }
  ];

  function boardFromStr(str) {
    if (typeof str !== 'string' || str.length !== 64) return null;
    const b = new Array(64);
    for (let i = 0; i < 64; i++) {
      const ch = str[i];
      if (ch === 'B' || ch === '1') b[i] = 1;
      else if (ch === 'W' || ch === '2') b[i] = 2;
      else b[i] = 0;
    }
    return b;
  }

  function boardToStr(board) {
    let s = '';
    for (let i = 0; i < 64; i++) {
      s += board[i] === 1 ? 'B' : board[i] === 2 ? 'W' : '.';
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
  module.exports = OthelloClassics;
}
