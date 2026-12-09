import { describe, expect, it } from 'vitest';

import { createInitialBoard } from './board';
import { ENGINE_CONFIG, evaluateBoard, searchBestMove } from './engine';
import { isLegalMove } from './rules';
import type { Board, PieceKind, Side } from './types';

function emptyBoard(): Board {
  return Array.from({ length: 10 }, () => Array(9).fill(null));
}

function place(board: Board, x: number, y: number, side: Side, kind: PieceKind): void {
  board[y]![x] = { side, kind };
}

describe('本地引擎', () => {
  it('开局能给出合法着法与按分数排序的候选', () => {
    const board = createInitialBoard();
    const result = searchBestMove(board, 'red', { ...ENGINE_CONFIG.low, randomness: 0 });

    expect(result.move).not.toBeNull();
    expect(result.candidates.length).toBeGreaterThan(0);
    for (const candidate of result.candidates) {
      expect(isLegalMove(board, candidate.move)).toBe(true);
    }
    const scores = result.candidates.map((item) => item.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('能抓住白送的车', () => {
    const board = emptyBoard();
    place(board, 3, 9, 'red', 'king');
    place(board, 4, 0, 'black', 'king');
    place(board, 0, 5, 'red', 'rook');
    place(board, 0, 2, 'black', 'rook');

    const result = searchBestMove(board, 'red', { ...ENGINE_CONFIG.medium, randomness: 0 });
    expect(result.move).toEqual({ from: { x: 0, y: 5 }, to: { x: 0, y: 2 } });
  });

  it('评估对红方与黑方互为相反数', () => {
    const board = createInitialBoard();
    expect(evaluateBoard(board, 'red')).toBe(-evaluateBoard(board, 'black'));
  });
});
