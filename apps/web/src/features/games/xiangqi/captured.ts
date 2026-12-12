/**
 * 战果：从棋谱里算出每一方已经吃掉了哪些棋子。
 */
import type { MoveRecord, Piece, PieceKind, Side } from './types';

/** 按子力从大到小排：车马炮相仕兵，将只会出现在终局 */
const KIND_ORDER: PieceKind[] = ['rook', 'horse', 'cannon', 'elephant', 'advisor', 'pawn', 'king'];

/**
 * 当前托盘里的战果：pending 那一方刚吃掉的棋子还在飞向托盘，先不显示，
 * 等落下来再出现，飞行元素和托盘棋子就接上了。
 */
export function capturedFrom(moves: MoveRecord[], pending: Side | null): Record<Side, Piece[]> {
  const last = moves.at(-1);
  const settled = pending && last?.captured && last.side === pending ? moves.slice(0, -1) : moves;
  return { red: capturedBy(settled, 'red'), black: capturedBy(settled, 'black') };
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
