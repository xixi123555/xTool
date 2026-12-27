/**
 * 对齐 JJ 象棋裁决口径的回归测试：长将、循环不变、自然限着与子力不足。
 */
import { describe, expect, it } from 'vitest';

import { createMatch, joinMatch, playMove } from '@xtool/shared';

import { boardKey, createInitialBoard, moveNotation } from './board';
import { buildSnapshot, turnAt } from './gameState';
import { applyMove, evaluatePosition, generateLegalMoves } from './rules';
import type { Board, Move, MoveRecord, Piece, Position, Side } from './types';

function emptyBoard(): Board {
  return Array.from({ length: 10 }, () => Array(9).fill(null));
}

function place(board: Board, x: number, y: number, side: Side, kind: Piece['kind']): void {
  board[y]![x] = { side, kind };
}

function pieceKey(piece: Piece | null): string {
  return piece ? `${piece.side}:${piece.kind}` : '';
}

function recordOf(board: Board, move: Move): MoveRecord {
  const piece = board[move.from.y]?.[move.from.x];
  if (!piece) throw new Error('测试走法没有起点棋子');
  const sameSpot = move.from.x === move.to.x && move.from.y === move.to.y;
  return {
    move,
    piece,
    captured: sameSpot ? null : (board[move.to.y]?.[move.to.x] ?? null),
    notation: moveNotation(board, move),
    side: piece.side,
    source: 'human',
  };
}

/**
 * 单测需要一个任意摆好的中盘：从标准开局出发，用「不合法的搬运」把子挪到目标格。
 * buildSnapshot 只负责按棋谱还原，不校验历史走法，所以这里不用凑真实开局。
 */
function historyToBoard(target: Board, turn: Side): { board: Board; moves: MoveRecord[] } {
  let board = createInitialBoard();
  const moves: MoveRecord[] = [];

  const positions = (): Position[] => {
    const result: Position[] = [];
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 9; x += 1) {
        if (board[y]?.[x]) result.push({ x, y });
      }
    }
    return result;
  };
  const count = (key: string): number =>
    board.flat().filter((piece) => pieceKey(piece) === key).length;
  const move = (from: Position, to: Position): void => {
    const record = recordOf(board, { from, to });
    board = applyMove(board, { from, to }).board;
    moves.push(record);
  };

  const targetCounts = new Map<string, number>();
  let targetTotal = 0;
  for (const piece of target.flat()) {
    if (!piece) continue;
    targetCounts.set(pieceKey(piece), (targetCounts.get(pieceKey(piece)) ?? 0) + 1);
    targetTotal += 1;
  }

  // 先把多出来的棋子互相吃掉，直到双方子力种类与数量一致
  let total = positions().length;
  while (total > targetTotal) {
    const surplus = positions().find(
      (point) =>
        count(pieceKey(board[point.y]?.[point.x] ?? null)) >
        (targetCounts.get(pieceKey(board[point.y]?.[point.x] ?? null)) ?? 0),
    );
    if (!surplus) throw new Error('没有可移除的多余棋子');
    const capturer = positions().find((point) => point.x !== surplus.x || point.y !== surplus.y);
    if (!capturer) throw new Error('没有可搬运的棋子');
    move(capturer, surplus);
    total -= 1;
  }

  // 再逐格把棋子类型摆到目标位置；同兵种不区分具体是哪一颗
  for (let step = 0; step < 200; step += 1) {
    let mismatch: { x: number; y: number; want: Piece | null } | null = null;
    for (let y = 0; y < 10 && !mismatch; y += 1) {
      for (let x = 0; x < 9; x += 1) {
        if (pieceKey(target[y]?.[x] ?? null) !== pieceKey(board[y]?.[x] ?? null)) {
          mismatch = { x, y, want: target[y]?.[x] ?? null };
          break;
        }
      }
    }
    if (!mismatch) break;
    if (!mismatch.want) throw new Error('目标格应为空');
    const want = mismatch.want;
    const candidates = positions().filter((point) => {
      if (point.x === mismatch.x && point.y === mismatch.y) return false;
      const piece = board[point.y]?.[point.x];
      return piece?.side === want.side && piece.kind === want.kind;
    });
    // 优先挪还没到位的同兵种棋子，避免在两辆车的目标格之间来回倒腾
    const from =
      candidates.find(
        (point) =>
          pieceKey(board[point.y]?.[point.x] ?? null) !==
          pieceKey(target[point.y]?.[point.x] ?? null),
      ) ?? candidates[0];
    if (!from) throw new Error('找不到目标棋子');
    move(from, { x: mismatch.x, y: mismatch.y });
  }

  // 复原出的棋盘必须与目标一致
  expect(board.map((row) => row.map(pieceKey))).toEqual(target.map((row) => row.map(pieceKey)));

  // buildSnapshot 的轮次完全由手数决定；测试用原地不动的虚拟手补奇偶
  if (turnAt(moves.length) !== turn) {
    const spot = positions()[0];
    if (!spot) throw new Error('空棋盘无法补轮次');
    moves.push(recordOf(board, { from: spot, to: spot }));
  }
  return { board, moves };
}

function play(board: Board, moves: MoveRecord[], move: Move): Board {
  const next = applyMove(board, move).board;
  moves.push(recordOf(board, move));
  return next;
}

describe('JJ 象棋裁决口径', () => {
  it('单方长将：重复两次提醒变着，第三次判长将负', () => {
    const target = emptyBoard();
    place(target, 4, 0, 'black', 'king');
    place(target, 5, 9, 'red', 'king');
    place(target, 3, 5, 'red', 'rook');
    const setup = historyToBoard(target, 'red');
    let board = setup.board;
    const moves = setup.moves;
    expect(buildSnapshot(moves).status).toBe('playing');

    const cycle: Move[] = [
      { from: { x: 3, y: 5 }, to: { x: 4, y: 5 } },
      { from: { x: 4, y: 0 }, to: { x: 3, y: 0 } },
      { from: { x: 4, y: 5 }, to: { x: 3, y: 5 } },
      { from: { x: 3, y: 0 }, to: { x: 4, y: 0 } },
    ];

    for (let index = 0; index < 4; index += 1) {
      board = play(board, moves, cycle[index]!);
    }
    const warned = buildSnapshot(moves);
    expect(warned.status).toBe('playing');
    expect(warned.longCheckSide).toBe('red');
    expect(warned.endReason).toBeNull();

    for (let index = 0; index < 4; index += 1) {
      board = play(board, moves, cycle[index]!);
    }
    const ended = buildSnapshot(moves);
    expect(ended.status).toBe('black-win');
    expect(ended.endReason).toBe('long-check');
    expect(ended.longCheckSide).toBeNull();
  });

  it('双方都没有将军的循环不变，三次重复作和', () => {
    const target = emptyBoard();
    place(target, 4, 0, 'black', 'king');
    place(target, 3, 9, 'red', 'king');
    place(target, 0, 5, 'red', 'rook');
    place(target, 8, 4, 'black', 'rook');
    const setup = historyToBoard(target, 'red');
    let board = setup.board;
    const moves = setup.moves;

    const cycle: Move[] = [
      { from: { x: 0, y: 5 }, to: { x: 1, y: 5 } },
      { from: { x: 8, y: 4 }, to: { x: 7, y: 4 } },
      { from: { x: 1, y: 5 }, to: { x: 0, y: 5 } },
      { from: { x: 7, y: 4 }, to: { x: 8, y: 4 } },
    ];
    for (let index = 0; index < 4; index += 1) {
      board = play(board, moves, cycle[index]!);
    }
    const repeatedOnce = buildSnapshot(moves);
    expect(repeatedOnce.status).toBe('playing');
    expect(repeatedOnce.longCheckSide).toBeNull();

    for (let index = 0; index < 4; index += 1) {
      board = play(board, moves, cycle[index]!);
    }
    const ended = buildSnapshot(moves);
    expect(ended.status).toBe('draw');
    expect(ended.endReason).toBe('repetition');
  });

  it('连续 60 回合没有吃子：第 119 手仍可继续，第 120 手作和', () => {
    let rng = 1;
    const random = () => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return rng / 4294967296;
    };
    let board = createInitialBoard();
    const moves: MoveRecord[] = [];
    const seen = new Set<string>([boardKey(board, 'red')]);

    for (let ply = 0; ply < 120; ply += 1) {
      const side = turnAt(ply);
      const candidates = generateLegalMoves(board, side).filter(
        (move) => !board[move.to.y]?.[move.to.x],
      );
      for (let index = candidates.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(random() * (index + 1));
        [candidates[index], candidates[swap]] = [candidates[swap]!, candidates[index]!];
      }

      let chosen: { move: Move; piece: Piece; next: Board; key: string } | null = null;
      for (const move of candidates) {
        const piece = board[move.from.y]?.[move.from.x];
        if (!piece) continue;
        const next = applyMove(board, move).board;
        const nextTurn = turnAt(ply + 1);
        const key = boardKey(next, nextTurn);
        if (seen.has(key)) continue;
        if (evaluatePosition(next, nextTurn).status !== 'playing') continue;
        chosen = { move, piece, next, key };
        break;
      }
      if (!chosen) throw new Error(`自然限着测试棋谱在第 ${ply + 1} 手走不下去`);

      moves.push({
        move: chosen.move,
        piece: chosen.piece,
        captured: null,
        notation: moveNotation(board, chosen.move),
        side,
        source: 'human',
      });
      board = chosen.next;
      seen.add(chosen.key);
    }

    expect(buildSnapshot(moves.slice(0, 119)).status).toBe('playing');
    const ended = buildSnapshot(moves);
    expect(ended.status).toBe('draw');
    expect(ended.endReason).toBe('no-capture');
  });

  it('双方只剩将帅和士相时，自动按子力不足作和', () => {
    const target = emptyBoard();
    place(target, 4, 0, 'black', 'king');
    place(target, 4, 1, 'black', 'advisor');
    place(target, 3, 9, 'red', 'king');
    place(target, 4, 8, 'red', 'advisor');
    const { moves } = historyToBoard(target, 'red');
    const snapshot = buildSnapshot(moves);
    expect(snapshot.status).toBe('draw');
    expect(snapshot.endReason).toBe('insufficient');
  });

  it('在线对局把规则层终局原因写回 MatchState', () => {
    const target = emptyBoard();
    place(target, 4, 0, 'black', 'king');
    place(target, 3, 9, 'red', 'king');
    place(target, 7, 0, 'red', 'rook');
    place(target, 0, 1, 'red', 'rook');
    const { moves } = historyToBoard(target, 'red');

    const created = createMatch({
      id: 'm-end',
      roomCode: 'END123',
      creator: { id: 'alice', name: 'alice' },
    });
    const joined = joinMatch(created, { id: 'bob', name: 'bob' });
    if (!joined.ok) throw new Error('加入失败');
    const state = { ...joined.state, moves };
    const next = playMove(state, 'alice', {
      from: { x: 7, y: 0 },
      to: { x: 8, y: 0 },
    });
    if (!next.ok) throw new Error(next.error);
    expect(next.state.status).toBe('red-win');
    expect(next.state.endReason).toBe('checkmate');
    expect(next.state.moves).toHaveLength(moves.length + 1);
  });
});
