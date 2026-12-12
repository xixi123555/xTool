/**
 * 由棋谱记录还原当前局面。
 *
 * 棋盘、轮次、将军与胜负都从这里推导，悔棋只需要裁掉末尾记录，
 * 不必在多个 state 之间同步，避免出现「棋盘改了但轮次没变」的错位。
 */
import { boardKey, createInitialBoard } from './board.js';
import { applyMove, evaluatePosition } from './rules.js';
import type { Board, GameStatus, Move, MoveRecord, Side } from './types.js';

export interface GameSnapshot {
  board: Board;
  turn: Side;
  status: GameStatus;
  checkSide: Side | null;
  lastMove: Move | null;
  ply: number;
}

export function replayBoard(moves: MoveRecord[]): Board {
  let board = createInitialBoard();
  for (const record of moves) {
    board = applyMove(board, record.move).board;
  }
  return board;
}

export function turnAt(ply: number): Side {
  return ply % 2 === 0 ? 'red' : 'black';
}

export function buildSnapshot(moves: MoveRecord[]): GameSnapshot {
  let board = createInitialBoard();
  const positionCounts = new Map<string, number>();
  positionCounts.set(boardKey(board, 'red'), 1);

  for (let index = 0; index < moves.length; index += 1) {
    const record = moves[index];
    if (!record) continue;
    board = applyMove(board, record.move).board;
    const key = boardKey(board, turnAt(index + 1));
    positionCounts.set(key, (positionCounts.get(key) ?? 0) + 1);
  }

  const turn = turnAt(moves.length);
  const { status, checkSide } = evaluatePosition(board, turn);
  // 同一局面（含行棋方）出现三次判和，避免双方无意义循环
  const repeated = (positionCounts.get(boardKey(board, turn)) ?? 0) >= 3;
  const finalStatus: GameStatus = status === 'playing' && repeated ? 'draw' : status;

  return {
    board,
    turn,
    status: finalStatus,
    checkSide,
    lastMove: moves.at(-1)?.move ?? null,
    ply: moves.length,
  };
}
