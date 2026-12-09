import { describe, expect, it } from 'vitest';

import { createInitialBoard } from './board';
import { buildSnapshot, turnAt } from './gameState';
import { moveNotation } from './notation';
import { applyMove } from './rules';
import type { Board, Move, MoveRecord, Piece } from './types';

function record(board: Board, move: Move, source: MoveRecord['source'] = 'human'): MoveRecord {
  const piece = board[move.from.y]?.[move.from.x] as Piece;
  const captured = board[move.to.y]?.[move.to.x] ?? null;
  return {
    move,
    piece,
    captured,
    notation: moveNotation(board, move),
    side: piece.side,
    source,
  };
}

describe('棋谱还原局面', () => {
  it('空棋谱是红方行棋', () => {
    const snapshot = buildSnapshot([]);
    expect(snapshot.turn).toBe('red');
    expect(snapshot.status).toBe('playing');
    expect(snapshot.ply).toBe(0);
    expect(turnAt(1)).toBe('black');
  });

  it('按棋谱顺序还原轮次与最后一步', () => {
    const initial = createInitialBoard();
    const first: Move = { from: { x: 1, y: 7 }, to: { x: 4, y: 7 } };
    const afterFirst = applyMove(initial, first).board;
    const second: Move = { from: { x: 7, y: 2 }, to: { x: 2, y: 2 } };

    const snapshot = buildSnapshot([record(initial, first), record(afterFirst, second)]);
    expect(snapshot.ply).toBe(2);
    expect(snapshot.turn).toBe('red');
    expect(snapshot.lastMove).toEqual(second);
  });
});
