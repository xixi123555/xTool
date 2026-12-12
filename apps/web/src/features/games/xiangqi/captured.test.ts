import { describe, expect, it } from 'vitest';

import { createInitialBoard } from './board';
import { capturedBy, capturedTrays } from './captured';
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

describe('托盘战果与飞行中的棋子', () => {
  /** 红车吃黑马：把黑马放到红车的路上 */
  function captureMove() {
    const board = createInitialBoard();
    board[6]![4] = null;
    board[4]![4] = { side: 'black', kind: 'horse' };
    return [record(board, { from: { x: 4, y: 9 }, to: { x: 4, y: 4 } })];
  }

  it('被吃的棋子已经占好托盘位置，飞行中就藏起来，落地后再显示', () => {
    const moves = captureMove();
    const flying = capturedTrays(moves, 'red');
    expect(flying.red.pieces).toHaveLength(1);
    expect(flying.red.pendingIndex).toBe(0);
    expect(flying.black.pendingIndex).toBe(-1);

    const landed = capturedTrays(moves, null);
    expect(landed.red.pieces).toHaveLength(1);
    expect(landed.red.pendingIndex).toBe(-1);
  });

  it('pending 落到对方托盘时，被吃一方的托盘不动', () => {
    const trays = capturedTrays(captureMove(), 'red');
    expect(trays.black.pieces).toHaveLength(0);
    expect(trays.black.pendingIndex).toBe(-1);
  });

  it('同类多颗时，飞行的是最后吃到的那一颗', () => {
    const move = (side: Side, captured: Piece | null): MoveRecord => ({
      move: { from: { x: 0, y: 0 }, to: { x: 0, y: 1 } },
      piece: { side, kind: 'rook' },
      captured,
      notation: '',
      side,
      source: 'human',
    });
    const moves = [
      move('red', { side: 'black', kind: 'pawn' }),
      move('black', null),
      move('red', { side: 'black', kind: 'pawn' }),
    ];
    const trays = capturedTrays(moves, 'red');
    expect(trays.red.pieces).toHaveLength(2);
    // 同类里最后被吃的那一颗在列表末尾
    expect(trays.red.pendingIndex).toBe(1);
  });

  it('不是吃子的最后一手不受 pending 影响', () => {
    const board = createInitialBoard();
    const moves = [record(board, { from: { x: 0, y: 6 }, to: { x: 0, y: 5 } })];
    expect(capturedTrays(moves, 'red').red.pendingIndex).toBe(-1);
    expect(capturedTrays(moves, 'red').red.pieces).toHaveLength(0);
  });
});
