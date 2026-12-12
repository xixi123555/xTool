/**
 * 战果：从棋谱里算出每一方已经吃掉了哪些棋子。
 */
import type { MoveRecord, Piece, PieceKind, Side } from './types';

/** 按子力从大到小排：车马炮相仕兵，将只会出现在终局 */
const KIND_ORDER: PieceKind[] = ['rook', 'horse', 'cannon', 'elephant', 'advisor', 'pawn', 'king'];

/** 托盘里的战果，以及其中还在飞向托盘、暂时不显示的那一颗 */
export interface TrayCaptures {
  pieces: Piece[];
  /** 还在飞的那颗在 pieces 里的下标，-1 表示没有 */
  pendingIndex: number;
}

/** 找到 pending 那颗棋子排好序后的位置：同类里最后被吃掉的那一颗 */
function pendingIndexIn(pieces: Piece[], pendingPiece: Piece | null): number {
  if (!pendingPiece) return -1;
  for (let index = pieces.length - 1; index >= 0; index -= 1) {
    const piece = pieces[index];
    if (piece && piece.side === pendingPiece.side && piece.kind === pendingPiece.kind) return index;
  }
  return -1;
}

/**
 * 托盘的战果与飞行中的那一颗：pending 那一方刚吃掉的棋子已经在托盘里占好位置，
 * 只是先不显示；等它飞到那个位置再显示出来，落点和显示的位置就完全一致。
 */
export function capturedTrays(
  moves: MoveRecord[],
  pending: Side | null,
): Record<Side, TrayCaptures> {
  const last = moves.at(-1);
  const pendingPiece = pending && last?.captured && last.side === pending ? last.captured : null;
  const red = capturedBy(moves, 'red');
  const black = capturedBy(moves, 'black');
  return {
    red: { pieces: red, pendingIndex: pending ? pendingIndexIn(red, pendingPiece) : -1 },
    black: { pieces: black, pendingIndex: pending ? pendingIndexIn(black, pendingPiece) : -1 },
  };
}

/** 某一方吃掉的棋子，同类按吃掉的先后排列 */
export function capturedBy(moves: MoveRecord[], side: Side): Piece[] {
  const captured: Piece[] = [];
  for (const record of moves) {
    if (record.side === side && record.captured) captured.push(record.captured);
  }
  // 排序是稳定的，同类棋子保持被吃的先后
  return captured.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}
