/**
 * 本地象棋引擎：Alpha-Beta 搜索 + 棋子价值/位置评估。
 *
 * 作用有两个：在没有配置大模型时直接应战；配置了大模型时给模型提供
 * 一组合法且经过排序的候选着法，模型只需要做选择，避免它输出不存在的走法。
 */
import { findKing, opponent, pieceAt } from './board';
import { moveNotation } from './notation';
import { applyMove, generateLegalMoves, generatePseudoMoves, isInCheck, moveId } from './rules';
import type { Board, Difficulty, Move, PieceKind, Side } from './types';

const MATE = 100_000;

const PIECE_VALUES: Record<PieceKind, number> = {
  king: 20_000,
  rook: 900,
  cannon: 450,
  horse: 420,
  advisor: 200,
  elephant: 200,
  pawn: 100,
};

export interface EngineConfig {
  /** 搜索层数 */
  depth: number;
  /** 节点上限，避免高难度思考卡住界面 */
  nodeLimit: number;
  /** 根节点评分扰动，低难度偶尔会选次优着法 */
  randomness: number;
  /** 提供给大模型/界面的候选着法数量 */
  candidateLimit: number;
}

export const ENGINE_CONFIG: Record<Difficulty, EngineConfig> = {
  low: { depth: 2, nodeLimit: 40_000, randomness: 180, candidateLimit: 14 },
  // 中/高难度用 4/5 层，实测开局搜索约 0.3s / 0.9s，放在 Web Worker 里不卡界面
  medium: { depth: 4, nodeLimit: 260_000, randomness: 40, candidateLimit: 10 },
  high: { depth: 5, nodeLimit: 700_000, randomness: 0, candidateLimit: 6 },
};

export interface CandidateMove {
  move: Move;
  id: string;
  notation: string;
  score: number;
}

export interface EngineResult {
  move: Move | null;
  candidates: CandidateMove[];
  nodes: number;
  aborted: boolean;
}

interface SearchContext {
  nodes: number;
  limit: number;
  aborted: boolean;
}

/** 局面评估，返回以 side 视角的分数（正数表示 side 占优） */
export function evaluateBoard(board: Board, side: Side): number {
  let redScore = 0;
  let blackScore = 0;

  for (let y = 0; y < board.length; y += 1) {
    for (let x = 0; x < (board[y]?.length ?? 0); x += 1) {
      const piece = pieceAt(board, x, y);
      if (!piece) continue;
      let value = PIECE_VALUES[piece.kind];

      // 位置分：简化但有效的启发——兵越靠前越值钱，马炮占中路更灵活
      if (piece.kind === 'pawn') {
        const advance = piece.side === 'red' ? 9 - y : y;
        value += advance * 8;
        if (piece.side === 'red' ? y <= 4 : y >= 5) value += 24;
      } else if (piece.kind === 'horse' || piece.kind === 'cannon') {
        value += (4 - Math.abs(x - 4)) * 3;
        value += Math.round((4.5 - Math.abs(y - 4.5)) * 3);
      } else if (piece.kind === 'rook') {
        if (piece.side === 'red' ? y <= 4 : y >= 5) value += 18;
      }

      if (piece.side === 'red') redScore += value;
      else blackScore += value;
    }
  }

  const diff = redScore - blackScore;
  return side === 'red' ? diff : -diff;
}

function moveOrderScore(board: Board, move: Move): number {
  const target = pieceAt(board, move.to.x, move.to.y);
  if (!target) return 0;
  const attacker = pieceAt(board, move.from.x, move.from.y);
  return PIECE_VALUES[target.kind] * 10 - (attacker ? PIECE_VALUES[attacker.kind] : 0);
}

function orderMoves(board: Board, moves: Move[]): Move[] {
  return moves
    .map((move) => ({ move, score: moveOrderScore(board, move) }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.move);
}

function negamax(
  board: Board,
  side: Side,
  depth: number,
  alpha: number,
  beta: number,
  context: SearchContext,
  ply: number,
): number {
  context.nodes += 1;
  if (context.nodes > context.limit) {
    context.aborted = true;
    return evaluateBoard(board, side);
  }
  if (context.aborted) return evaluateBoard(board, side);

  if (!findKing(board, side)) return -MATE + ply;
  if (!findKing(board, opponent(side))) return MATE - ply;
  if (depth <= 0) return evaluateBoard(board, side);

  const moves = orderMoves(board, generatePseudoMoves(board, side));
  let best = -Infinity;
  let hasMove = false;

  for (const move of moves) {
    const next = applyMove(board, move).board;
    if (isInCheck(next, side)) continue;
    hasMove = true;
    const score = -negamax(next, opponent(side), depth - 1, -beta, -alpha, context, ply + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
    if (context.aborted) break;
  }

  // 无子可走（将死或困毙）都判负，越晚输越好
  if (!hasMove) return -MATE + ply;
  return best;
}

/**
 * 搜索当前一方的候选着法。
 * 返回的 candidates 按分数从高到低排列，第一个就是引擎推荐着法。
 */
export function searchBestMove(
  board: Board,
  side: Side,
  config: EngineConfig = ENGINE_CONFIG.medium,
): EngineResult {
  const legalMoves = generateLegalMoves(board, side);
  if (legalMoves.length === 0) {
    return { move: null, candidates: [], nodes: 0, aborted: false };
  }

  const context: SearchContext = { nodes: 0, limit: config.nodeLimit, aborted: false };
  let alpha = -Infinity;
  const scored: CandidateMove[] = [];

  for (const move of orderMoves(board, legalMoves)) {
    const next = applyMove(board, move).board;
    const score = -negamax(
      next,
      opponent(side),
      Math.max(0, config.depth - 1),
      -Infinity,
      -alpha,
      context,
      1,
    );
    if (score > alpha) alpha = score;
    scored.push({
      move,
      id: moveId(move),
      notation: moveNotation(board, move),
      // 低/中难度加一点扰动，避免每局都走同一条线
      score: score + (Math.random() - 0.5) * config.randomness,
    });
    if (context.aborted) break;
  }

  // 节点预算耗尽的极端情况：按已经算出的分数排序，确保仍有合法着法可走
  scored.sort((a, b) => b.score - a.score);
  const candidates = scored.slice(0, config.candidateLimit);
  return {
    move: candidates[0]?.move ?? legalMoves[0] ?? null,
    candidates,
    nodes: context.nodes,
    aborted: context.aborted,
  };
}
