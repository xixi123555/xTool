import { describe, expect, it } from 'vitest';

import { boardToFen, createInitialBoard, findKing, pieceAt } from './board';
import { moveNotation } from './notation';
import {
  evaluatePosition,
  generateLegalMoves,
  isInsufficientMaterial,
  isInCheck,
  legalMovesFrom,
  isLegalMove,
  kingsFaceEachOther,
  moveId,
} from './rules';
import type { Board, PieceKind, Side } from './types';

function emptyBoard(): Board {
  return Array.from({ length: 10 }, () => Array(9).fill(null));
}

function place(board: Board, x: number, y: number, side: Side, kind: PieceKind): void {
  board[y]![x] = { side, kind };
}

/** 双方各有一个将/帅，且不同列，避免测试局面本身双王照面 */
function boardWithKings(): Board {
  const board = emptyBoard();
  place(board, 4, 9, 'red', 'king');
  place(board, 3, 0, 'black', 'king');
  return board;
}

function targetKeys(board: Board, x: number, y: number): string[] {
  return legalMovesFrom(board, { x, y })
    .map((move) => `${move.to.x},${move.to.y}`)
    .sort();
}

describe('中国象棋规则', () => {
  it('开局红黑双方各有 44 种合法走法', () => {
    const board = createInitialBoard();
    expect(generateLegalMoves(board, 'red')).toHaveLength(44);
    expect(generateLegalMoves(board, 'black')).toHaveLength(44);
  });

  it('炮需要炮架才能吃子，且不能直接吃炮架', () => {
    const board = boardWithKings();
    place(board, 4, 5, 'red', 'cannon');
    place(board, 4, 4, 'black', 'pawn');
    place(board, 4, 2, 'black', 'rook');

    const targets = targetKeys(board, 4, 5);
    expect(targets).toContain('4,2');
    expect(targets).not.toContain('4,4');
    expect(targets).not.toContain('4,3');
  });

  it('马腿被挡时不能走对应方向', () => {
    const board = boardWithKings();
    place(board, 4, 5, 'red', 'horse');
    place(board, 4, 4, 'red', 'pawn');

    const targets = targetKeys(board, 4, 5);
    expect(targets).not.toContain('3,3');
    expect(targets).not.toContain('5,3');
    expect(targets).toContain('2,4');
    expect(targets).toContain('6,4');
  });

  it('相/象不能过河，象眼被占也不能走', () => {
    const board = boardWithKings();
    place(board, 2, 5, 'red', 'elephant');

    let targets = targetKeys(board, 2, 5);
    expect(targets).toContain('4,7');
    expect(targets).toContain('0,7');
    expect(targets.some((key) => Number(key.split(',')[1]) < 5)).toBe(false);

    place(board, 3, 6, 'red', 'pawn');
    targets = targetKeys(board, 2, 5);
    expect(targets).not.toContain('4,7');
  });

  it('兵过河前只能向前，过河后可以横走', () => {
    const board = boardWithKings();
    place(board, 4, 6, 'red', 'pawn');
    expect(targetKeys(board, 4, 6)).toEqual(['4,5']);

    const crossed = boardWithKings();
    place(crossed, 4, 4, 'red', 'pawn');
    expect(targetKeys(crossed, 4, 4)).toEqual(['3,4', '4,3', '5,4']);
  });

  it('将/帅只能在九宫内移动', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    // 挡住双王同列，专门验证九宫走法
    place(board, 3, 5, 'red', 'pawn');
    const targets = targetKeys(board, 4, 0);
    expect(targets).toEqual(['3,0', '4,1', '5,0']);
  });

  it('双王照面视为被将军', () => {
    const board = emptyBoard();
    place(board, 4, 9, 'red', 'king');
    place(board, 4, 0, 'black', 'king');
    expect(kingsFaceEachOther(board)).toBe(true);
    expect(isInCheck(board, 'red')).toBe(true);
    expect(isInCheck(board, 'black')).toBe(true);

    place(board, 4, 5, 'red', 'rook');
    expect(kingsFaceEachOther(board)).toBe(false);
  });

  it('不能走出让己方被将军的着法（挡将不能离岗）', () => {
    const board = emptyBoard();
    place(board, 4, 9, 'red', 'king');
    place(board, 4, 0, 'black', 'king');
    place(board, 4, 5, 'red', 'rook');
    // 红车是唯一挡在双王之间的棋子，横移就会双王照面
    const targets = targetKeys(board, 4, 5);
    expect(targets).not.toContain('3,5');
    expect(targets).not.toContain('5,5');
    expect(targets).toContain('4,2');
  });

  it('将死时判负', () => {
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 4, 1, 'red', 'rook');
    place(board, 4, 2, 'red', 'rook');
    place(board, 3, 2, 'red', 'rook');
    place(board, 5, 2, 'red', 'rook');

    expect(isInCheck(board, 'black')).toBe(true);
    expect(generateLegalMoves(board, 'black')).toHaveLength(0);
    expect(evaluatePosition(board, 'black')).toEqual({
      status: 'red-win',
      checkSide: 'black',
      endReason: 'checkmate',
    });
  });

  it('困毙同样判负，但终局原因与将死区分开', () => {
    // 黑将没有受将；两辆车斜着一上一下封住九宫里的三个相邻点
    const board = emptyBoard();
    place(board, 4, 0, 'black', 'king');
    place(board, 3, 9, 'red', 'king');
    place(board, 3, 1, 'red', 'rook');
    place(board, 5, 1, 'red', 'rook');
    expect(isInCheck(board, 'black')).toBe(false);
    expect(generateLegalMoves(board, 'black')).toHaveLength(0);
    expect(evaluatePosition(board, 'black')).toEqual({
      status: 'red-win',
      checkSide: null,
      endReason: 'stalemate',
    });
  });

  it('双方都没有进攻子力时属于简单和棋局面', () => {
    const board = boardWithKings();
    expect(isInsufficientMaterial(board)).toBe(true);
    place(board, 2, 7, 'red', 'elephant');
    place(board, 3, 8, 'red', 'advisor');
    place(board, 5, 1, 'black', 'advisor');
    expect(isInsufficientMaterial(board)).toBe(true);
    place(board, 0, 5, 'black', 'pawn');
    expect(isInsufficientMaterial(board)).toBe(false);
  });

  it('FEN 与坐标编号符合标准', () => {
    const board = createInitialBoard();
    expect(boardToFen(board, 'red')).toBe(
      'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
    );
    expect(findKing(board, 'red')).toEqual({ x: 4, y: 9 });
    expect(pieceAt(board, 0, 0)).toEqual({ side: 'black', kind: 'rook' });
  });

  it('走法 id 可以序列化与还原', () => {
    const move = { from: { x: 7, y: 7 }, to: { x: 4, y: 7 } };
    expect(moveId(move)).toBe('7,7>4,7');
  });
});

describe('中文棋谱', () => {
  it('炮二平五、馬八進七', () => {
    const board = createInitialBoard();
    expect(moveNotation(board, { from: { x: 7, y: 7 }, to: { x: 4, y: 7 } })).toBe('炮二平五');
    expect(moveNotation(board, { from: { x: 1, y: 9 }, to: { x: 2, y: 7 } })).toBe('馬八進七');
  });

  it('黑方用阿拉伯数字编号', () => {
    const board = createInitialBoard();
    expect(moveNotation(board, { from: { x: 7, y: 2 }, to: { x: 2, y: 2 } })).toBe('炮8平3');
    expect(moveNotation(board, { from: { x: 1, y: 0 }, to: { x: 2, y: 2 } })).toBe('馬2進3');
  });

  it('同一列两枚同种棋子用前后区分', () => {
    const board = boardWithKings();
    place(board, 4, 6, 'red', 'pawn');
    place(board, 4, 4, 'red', 'pawn');

    expect(moveNotation(board, { from: { x: 4, y: 4 }, to: { x: 4, y: 3 } })).toBe('前兵進一');
    expect(moveNotation(board, { from: { x: 4, y: 6 }, to: { x: 4, y: 5 } })).toBe('後兵進一');
  });
});

describe('走子合法性（服务端也依赖）', () => {
  it('斜着走的车不是合法着法', () => {
    const board = createInitialBoard();
    expect(isLegalMove(board, { from: { x: 0, y: 9 }, to: { x: 1, y: 8 } })).toBe(false);
    expect(isLegalMove(board, { from: { x: 0, y: 9 }, to: { x: 1, y: 9 } })).toBe(false);
  });

  it('正着走的车是合法着法', () => {
    const board = createInitialBoard();
    expect(isLegalMove(board, { from: { x: 0, y: 9 }, to: { x: 0, y: 8 } })).toBe(true);
  });

  it('棋子形状对但走完被将军，也不算合法', () => {
    // 红帅在中路被黑车照着，红士不能走到不保帅的位置
    const board = emptyBoard();
    board[9]![4] = { side: 'red', kind: 'king' };
    board[0]![4] = { side: 'black', kind: 'king' };
    board[9]![3] = { side: 'red', kind: 'advisor' };
    board[0]![0] = { side: 'black', kind: 'rook' };
    // 车在中路盯着红帅：士只能在中路挡着，走到 3 路就露帅
    expect(isLegalMove(board, { from: { x: 3, y: 9 }, to: { x: 2, y: 8 } })).toBe(false);
  });
});
