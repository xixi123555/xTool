/**
 * 棋盘毛笔提示的识别回归：每种杀法/得子形态都要能命中，普通兑子不能误报。
 */
import { describe, expect, it } from 'vitest';

import { createInitialBoard, moveNotation } from './board';
import { detectLastTactic, detectTactic } from './tactics';
import type { Board, Move, MoveRecord, Piece, Side } from './types';

function emptyBoard(): Board {
  return Array.from({ length: 10 }, () => Array(9).fill(null));
}

function place(board: Board, x: number, y: number, side: Side, kind: Piece['kind']): void {
  board[y]![x] = { side, kind };
}

function move(fromX: number, fromY: number, toX: number, toY: number): Move {
  return { from: { x: fromX, y: fromY }, to: { x: toX, y: toY } };
}

const redCannon: Piece = { side: 'red', kind: 'cannon' };
const redHorse: Piece = { side: 'red', kind: 'horse' };
const redRook: Piece = { side: 'red', kind: 'rook' };
const blackRook: Piece = { side: 'black', kind: 'rook' };

describe('棋盘杀法提示', () => {
  it('重炮：双炮与将同线，后炮隔前炮将军', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 4, 4, 'red', 'cannon');
    place(board, 4, 6, 'red', 'cannon');

    expect(detectTactic(board, move(1, 6, 4, 6), redCannon, null)).toEqual({
      kind: 'double-cannon',
      label: '重炮',
      detail: '將軍',
    });
  });

  it('臥槽馬：马到对方三路底二线将军', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 2, 1, 'red', 'horse');

    expect(detectTactic(board, move(4, 2, 2, 1), redHorse, null)).toEqual({
      kind: 'sleeping-horse',
      label: '臥槽馬',
      detail: '將軍',
    });
  });

  it('掛角馬：马跳对方九宫角将军', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 3, 2, 'red', 'horse');

    expect(detectTactic(board, move(1, 1, 3, 2), redHorse, null)).toEqual({
      kind: 'corner-horse',
      label: '掛角馬',
      detail: '將軍',
    });
  });

  it('雙車錯：两车错开，最后一手车将死', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 8, 0, 'red', 'rook');
    place(board, 0, 1, 'red', 'rook');

    expect(detectTactic(board, move(8, 3, 8, 0), redRook, null)).toEqual({
      kind: 'double-rook',
      label: '雙車錯',
      detail: '將死',
    });
  });

  it('打死車：马吃掉无根车', () => {
    const board = emptyBoard();
    place(board, 3, 0, 'black', 'king');
    place(board, 4, 9, 'red', 'king');
    place(board, 4, 4, 'red', 'horse');

    expect(detectTactic(board, move(2, 3, 4, 4), redHorse, blackRook)).toEqual({
      kind: 'hunt-rook',
      label: '打死車',
      detail: '得車',
    });
  });

  it('打死車：对方无论怎么应将，下一手都必丢一车', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 4, 9, 'red', 'king');
    place(board, 4, 5, 'red', 'rook');
    place(board, 3, 5, 'red', 'rook');
    place(board, 5, 5, 'red', 'rook');
    place(board, 0, 4, 'black', 'rook');

    expect(detectTactic(board, move(4, 7, 4, 5), redRook, null)).toEqual({
      kind: 'hunt-rook',
      label: '打死車',
      detail: '必得車',
    });
  });

  it('车换车且立刻被马吃回，不算打死車', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 4, 4, 'red', 'rook');
    place(board, 2, 3, 'black', 'horse');

    expect(detectTactic(board, move(4, 3, 4, 4), redRook, blackRook)).toBeNull();
  });

  it('车被捉但能横向逃开，不报「必得車」', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 4, 2, 'red', 'rook');
    place(board, 8, 2, 'black', 'rook');

    // 黑车可以平到 4 路吃车解将，也可以退守，不属于必丢车
    expect(detectTactic(board, move(4, 4, 4, 2), redRook, null)).toBeNull();
  });

  it('普通开局着法不出提示', () => {
    const board = createInitialBoard();
    const move: Move = { from: { x: 0, y: 6 }, to: { x: 0, y: 5 } };
    const record: MoveRecord = {
      move,
      piece: board[6]![0]!,
      captured: null,
      notation: moveNotation(board, move),
      side: 'red',
      source: 'human',
    };
    expect(detectLastTactic([record])).toBeNull();
    expect(detectLastTactic([])).toBeNull();
  });
});
