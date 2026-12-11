/**
 * 战果：从棋谱里算出每一方已经吃掉了哪些棋子。
 */
import type { MoveRecord, Piece, PieceKind, Side } from './types';

/** 按子力从大到小排：车马炮相仕兵，将只会出现在终局 */
const KIND_ORDER: PieceKind[] = ['rook', 'horse', 'cannon', 'elephant', 'advisor', 'pawn', 'king'];

/** 某一方吃掉的棋子，同类按吃掉的先后排列 */
export function capturedBy(moves: MoveRecord[], side: Side): Piece[] {
  const captured: Piece[] = [];
  for (const record of moves) {
    if (record.side === side && record.captured) captured.push(record.captured);
  }
  // 排序是稳定的，同类棋子保持被吃的先后
  return captured.sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
}
