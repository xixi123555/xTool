/**
 * 由棋谱记录还原当前局面。
 *
 * 棋盘、轮次、将军、终局与循环裁决都从这里推导，悔棋只需要裁掉末尾记录，
 * 不必在多个 state 之间同步，避免出现「棋盘改了但轮次没变」的错位。
 *
 * 裁决口径对齐 JJ 象棋的公开规则：
 * - 将死、困毙均判负；
 * - 单方长将（循环中每次走子都将军）判负，双方长将作和；
 * - 同一局面三次不变且不属于长将，作和；
 * - 连续 60 回合（双方共 120 手）没有吃子，作和；
 * - 双方都没有车、马、炮、兵卒等进攻子力，作和。
 */
import { boardKey, createInitialBoard } from './board.js';
import { applyMove, evaluatePosition, isInCheck, isInsufficientMaterial } from './rules.js';
import type { Board, GameEndReason, GameStatus, Move, MoveRecord, Side } from './types.js';

export interface GameSnapshot {
  board: Board;
  turn: Side;
  status: GameStatus;
  checkSide: Side | null;
  lastMove: Move | null;
  ply: number;
  /** 终局原因；未结束时为 null */
  endReason: GameEndReason | null;
  /**
   * 循环中只有一方每次都在将军时，提示该方必须变着。
   * 当前尚未终局；再重复一次相同局面就会按长将判负。
   */
  longCheckSide: Side | null;
}

/** 连续这么多手没有人吃子即达到自然限着（60 回合） */
export const NO_CAPTURE_PLIES = 120;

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

interface HistoryPoint {
  key: string;
  ply: number;
}

interface ReplayHistory {
  board: Board;
  /** 初始局面 + 每一手后的局面 */
  positions: HistoryPoint[];
  /** checks[i] 表示第 i 手走完后，行棋方的对手是否被将军 */
  checks: boolean[];
  /** 最近一次吃子发生在第几手之后；开局为 0 */
  lastCapturePly: number;
}

function replayHistory(moves: MoveRecord[]): ReplayHistory {
  let board = createInitialBoard();
  const positions: HistoryPoint[] = [{ key: boardKey(board, 'red'), ply: 0 }];
  const checks: boolean[] = [];
  let lastCapturePly = 0;

  for (let index = 0; index < moves.length; index += 1) {
    const record = moves[index];
    if (!record) continue;
    const captured = Boolean(board[record.move.to.y]?.[record.move.to.x]);
    board = applyMove(board, record.move).board;
    if (captured) lastCapturePly = index + 1;
    const nextTurn = turnAt(index + 1);
    checks.push(isInCheck(board, nextTurn));
    positions.push({ key: boardKey(board, nextTurn), ply: index + 1 });
  }

  return { board, positions, checks, lastCapturePly };
}

/**
 * 取最近一次循环里，红黑双方的走子是否全部为将军。
 * 同一局面包含行棋方，因此循环长度必为偶数，双方都至少走过一手。
 */
function checksInCycle(checks: boolean[], fromPly: number, toPly: number): Record<Side, boolean> {
  let red = true;
  let black = true;
  for (let index = fromPly; index < toPly; index += 1) {
    const deliveredCheck = checks[index] ?? false;
    if (index % 2 === 0) red = red && deliveredCheck;
    else black = black && deliveredCheck;
  }
  return { red, black };
}

function winnerOf(loser: Side): Exclude<GameStatus, 'playing' | 'draw'> {
  return loser === 'red' ? 'black-win' : 'red-win';
}

export function buildSnapshot(moves: MoveRecord[]): GameSnapshot {
  const history = replayHistory(moves);
  const { board, checks, positions, lastCapturePly } = history;
  const turn = turnAt(moves.length);
  const evaluation = evaluatePosition(board, turn);
  const { status, checkSide } = evaluation;

  let finalStatus: GameStatus = status;
  let endReason: GameEndReason | null = evaluation.endReason;
  let longCheckSide: Side | null = null;

  if (status === 'playing') {
    const currentKey = boardKey(board, turn);
    const occurrences = positions.filter((point) => point.key === currentKey);
    const previous = occurrences.at(-2);
    if (previous) {
      const cycle = checksInCycle(checks, previous.ply, moves.length);
      const redLongCheck = cycle.red && !cycle.black;
      const blackLongCheck = cycle.black && !cycle.red;

      if (occurrences.length >= 3) {
        if (redLongCheck || blackLongCheck) {
          const offender: Side = redLongCheck ? 'red' : 'black';
          finalStatus = winnerOf(offender);
          endReason = 'long-check';
        } else {
          finalStatus = 'draw';
          endReason = 'repetition';
        }
      } else if (redLongCheck) {
        longCheckSide = 'red';
      } else if (blackLongCheck) {
        longCheckSide = 'black';
      }
    }
  }

  if (finalStatus === 'playing' && moves.length - lastCapturePly >= NO_CAPTURE_PLIES) {
    finalStatus = 'draw';
    endReason = 'no-capture';
  }

  if (finalStatus === 'playing' && isInsufficientMaterial(board)) {
    finalStatus = 'draw';
    endReason = 'insufficient';
  }

  return {
    board,
    turn,
    status: finalStatus,
    checkSide,
    lastMove: moves.at(-1)?.move ?? null,
    ply: moves.length,
    endReason,
    longCheckSide: finalStatus === 'playing' ? longCheckSide : null,
  };
}
