/**
 * 棋盘基础工具：初始布局、棋子文案、FEN 序列化。
 */
import {
  BLACK,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  RED,
  type Board,
  type Piece,
  type PieceKind,
  type Position,
  type Side,
  type Square,
} from './types.js';

/** 底线从左到右的棋子顺序 */
const BACK_RANK: PieceKind[] = [
  'rook',
  'horse',
  'elephant',
  'advisor',
  'king',
  'advisor',
  'elephant',
  'horse',
  'rook',
];

/** 炮位与兵/卒位的横坐标，两个阵营共用 */
const CANNON_FILES = [1, 7];
const PAWN_FILES = [0, 2, 4, 6, 8];

/** 棋子中文名：统一用繁体字，红方用「帥仕相」，黑方用「將士象」 */
export const PIECE_LABELS: Record<Side, Record<PieceKind, string>> = {
  red: {
    king: '帥',
    advisor: '仕',
    elephant: '相',
    horse: '馬',
    rook: '車',
    cannon: '炮',
    pawn: '兵',
  },
  black: {
    king: '將',
    advisor: '士',
    elephant: '象',
    horse: '馬',
    rook: '車',
    cannon: '炮',
    pawn: '卒',
  },
};

/** FEN 用的棋子字母：红大写、黑小写 */
const FEN_LETTERS: Record<Side, Record<PieceKind, string>> = {
  red: { king: 'K', advisor: 'A', elephant: 'B', horse: 'N', rook: 'R', cannon: 'C', pawn: 'P' },
  black: { king: 'k', advisor: 'a', elephant: 'b', horse: 'n', rook: 'r', cannon: 'c', pawn: 'p' },
};

export function createInitialBoard(): Board {
  const board: Board = Array.from({ length: BOARD_HEIGHT }, () =>
    Array<Square>(BOARD_WIDTH).fill(null),
  );

  const blackBack = board[0]!;
  const redBack = board[BOARD_HEIGHT - 1]!;
  BACK_RANK.forEach((kind, x) => {
    blackBack[x] = { side: BLACK, kind };
    redBack[x] = { side: RED, kind };
  });

  for (const x of CANNON_FILES) {
    board[2]![x] = { side: BLACK, kind: 'cannon' };
    board[7]![x] = { side: RED, kind: 'cannon' };
  }
  for (const x of PAWN_FILES) {
    board[3]![x] = { side: BLACK, kind: 'pawn' };
    board[6]![x] = { side: RED, kind: 'pawn' };
  }

  return board;
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

export function inBoard(x: number, y: number): boolean {
  return x >= 0 && x < BOARD_WIDTH && y >= 0 && y < BOARD_HEIGHT;
}

/** 越界一律当空位，规则代码可以不写边界判断 */
export function pieceAt(board: Board, x: number, y: number): Square {
  if (!inBoard(x, y)) return null;
  return board[y]?.[x] ?? null;
}

export function opponent(side: Side): Side {
  return side === RED ? BLACK : RED;
}

/** 找到某方的帅/将；被吃掉时返回 null，局面判定据此收尾 */
export function findKing(board: Board, side: Side): Position | null {
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const piece = pieceAt(board, x, y);
      if (piece?.side === side && piece.kind === 'king') return { x, y };
    }
  }
  return null;
}

export function samePiece(a: Piece, b: Piece): boolean {
  return a.side === b.side && a.kind === b.kind;
}

/** 把局面压成一行字符串，用于重复局面与缓存 key */
export function boardKey(board: Board, turn: Side): string {
  const rows: string[] = [];
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    let empty = 0;
    let row = '';
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const piece = pieceAt(board, x, y);
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty > 0) {
        row += String(empty);
        empty = 0;
      }
      row += FEN_LETTERS[piece.side][piece.kind];
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return `${rows.join('/')} ${turn}`;
}

/**
 * 标准中国象棋 FEN：黑方在上、红方在下，红方行棋记 w。
 * 大模型只用来理解局面，走子合法性仍由前端规则引擎校验。
 */
export function boardToFen(board: Board, turn: Side, ply = 1): string {
  const rows: string[] = [];
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    let empty = 0;
    let row = '';
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const piece = pieceAt(board, x, y);
      if (!piece) {
        empty += 1;
        continue;
      }
      if (empty > 0) {
        row += String(empty);
        empty = 0;
      }
      row += FEN_LETTERS[piece.side][piece.kind];
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  return `${rows.join('/')} ${turn === RED ? 'w' : 'b'} - - 0 ${Math.max(1, Math.floor(ply / 2) + 1)}`;
}

/** 棋谱坐标：红方从右往左 1-9，黑方从左往右 1-9 */
export function fileNumber(side: Side, x: number): number {
  return side === RED ? BOARD_WIDTH - x : x + 1;
}
