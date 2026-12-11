import { describe, expect, it } from 'vitest';

import { createInitialBoard } from './board';
import { capturedBy } from './captured';
import { moveNotation } from './notation';
import { applyMove } from './rules';
import type { Board, Move, MoveRecord, Piece, PieceKind, Side } from './types';

function record(board: Board, move: Move): MoveRecord {
  const piece = board[move.from.y]?.[move.from.x] as Piece;
  const captured = board[move.to.y]?.[move.to.x] ?? null;
  return {
    move,
    piece,
    captured,
    notation: moveNotation(board, move),
    side: piece.side,
    source: 'human',
  };
}

function capture(side: Side, captured: Piece): MoveRecord {
  return {
    move: { from: { x: 0, y: 0 }, to: { x: 0, y: 1 } },
    piece: { side, kind: 'rook' },
    captured,
    notation: '',
    side,
    source: 'human',
  };
}

describe('战果', () => {
  it('没有吃子时为空', () => {
    const initial = createInitialBoard();
    const moves = [record(initial, { from: { x: 1, y: 7 }, to: { x: 4, y: 7 } })];
    expect(capturedBy(moves, 'red')).toEqual([]);
    expect(capturedBy(moves, 'black')).toEqual([]);
  });

  it('按吃子的一方归集，棋子是对方的', () => {
    const initial = createInitialBoard();
    // 红炮隔黑炮打掉底线的黑马
    const first: Move = { from: { x: 1, y: 7 }, to: { x: 1, y: 0 } };
    const afterFirst = applyMove(initial, first).board;
    // 黑炮隔红炮打掉底线的红马
    const second: Move = { from: { x: 7, y: 2 }, to: { x: 7, y: 9 } };

    const moves = [record(initial, first), record(afterFirst, second)];
    expect(capturedBy(moves, 'red')).toEqual([{ side: 'black', kind: 'horse' }]);
    expect(capturedBy(moves, 'black')).toEqual([{ side: 'red', kind: 'horse' }]);
  });

  it('同类棋子按子力从大到小排，同类保持被吃的先后', () => {
    const pawnA: Piece = { side: 'black', kind: 'pawn' };
    const pawnB: Piece = { side: 'black', kind: 'pawn' };
    const kinds: PieceKind[] = ['rook', 'horse', 'cannon', 'elephant', 'advisor', 'pawn', 'pawn'];
    const moves = [
      capture('red', pawnA),
      capture('red', { side: 'black', kind: 'advisor' }),
      capture('red', { side: 'black', kind: 'rook' }),
      capture('red', pawnB),
      capture('red', { side: 'black', kind: 'cannon' }),
      capture('red', { side: 'black', kind: 'horse' }),
      capture('red', { side: 'black', kind: 'elephant' }),
    ];

    const captured = capturedBy(moves, 'red');
    expect(captured.map((piece) => piece.kind)).toEqual(kinds);
    expect(captured[5]).toBe(pawnA);
    expect(captured[6]).toBe(pawnB);
  });

  it('悔棋后战果跟着减少', () => {
    const initial = createInitialBoard();
    const first: Move = { from: { x: 1, y: 7 }, to: { x: 1, y: 0 } };
    const afterFirst = applyMove(initial, first).board;
    const second: Move = { from: { x: 7, y: 2 }, to: { x: 7, y: 9 } };
    const moves = [record(initial, first), record(afterFirst, second)];

    expect(capturedBy(moves.slice(0, -1), 'black')).toEqual([]);
    expect(capturedBy(moves.slice(0, -1), 'red')).toHaveLength(1);
  });
});
