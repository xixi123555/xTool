/**
 * 中国象棋领域类型。
 *
 * 坐标约定：x 为纵线（0-8，从左到右），y 为横线（0-9，0 是黑方底线，9 是红方底线）。
 * 棋盘数据统一用 board[y][x]，渲染与规则都按这个顺序读取，避免两处坐标翻转。
 */

export type Side = 'red' | 'black';

export type PieceKind = 'king' | 'advisor' | 'elephant' | 'horse' | 'rook' | 'cannon' | 'pawn';

export interface Piece {
  side: Side;
  kind: PieceKind;
}

/** 棋盘一个交叉点，空位为 null */
export type Square = Piece | null;

/** 棋盘：10 行 × 9 列 */
export type Board = Square[][];

export interface Position {
  x: number;
  y: number;
}

export interface Move {
  from: Position;
  to: Position;
}

/** 对局记录：同时保存吃子信息，悔棋与棋谱都从这里还原 */
export interface MoveRecord {
  move: Move;
  piece: Piece;
  captured: Piece | null;
  notation: string;
  side: Side;
  /** 这一手是谁走出来的，用于棋谱标记 */
  source: 'human' | 'engine' | 'model';
  /** 大模型给出的思路，仅 model 来源有 */
  reason?: string;
}

export type GameMode = 'pvp' | 'ai';

export type Difficulty = 'low' | 'medium' | 'high';

export type GameStatus = 'playing' | 'red-win' | 'black-win' | 'draw';

/**
 * 终局原因。前六种由棋局本身触发，后三种是平台层的结果。
 * 文案与持久化都依赖这些稳定的英文代号，避免把展示文案写进规则层。
 */
export type GameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'long-check'
  | 'repetition'
  | 'no-capture'
  | 'insufficient'
  | 'resign'
  | 'draw-agreed'
  | 'abandoned';

export const BOARD_WIDTH = 9;
export const BOARD_HEIGHT = 10;
export const RED = 'red' as const;
export const BLACK = 'black' as const;

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  low: '低',
  medium: '中',
  high: '高',
};

export const MODE_LABELS: Record<GameMode, string> = {
  pvp: '双人对弈',
  ai: '人机对弈',
};

export const SIDE_LABELS: Record<Side, string> = {
  red: '红方',
  black: '黑方',
};
