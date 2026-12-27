/**
 * 中国象棋走子规则。
 *
 * 所有函数都是纯函数：输入棋盘与走法，返回新棋盘或判断结果。
 * 合法性判断的原则是「走完后自己的帅/将不能被攻击」，双王照面也算被将军。
 */
import {
  BLACK,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  RED,
  type Board,
  type Move,
  type Position,
  type Side,
  type Square,
} from './types.js';
import { cloneBoard, findKing, inBoard, opponent, pieceAt } from './board.js';

export { findKing } from './board.js';

/** 在九宫内：x 3-5，黑方 y 0-2，红方 y 7-9 */
export function inPalace(side: Side, x: number, y: number): boolean {
  if (x < 3 || x > 5) return false;
  return side === RED ? y >= 7 && y <= 9 : y >= 0 && y <= 2;
}

/** 是否已过河：红方向 y 减小方向前进，黑方相反 */
export function crossedRiver(side: Side, y: number): boolean {
  return side === RED ? y <= 4 : y >= 5;
}

const ORTHOGONAL = [
  { dx: 0, dy: -1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: 1, dy: 0 },
];

const DIAGONAL = [
  { dx: -1, dy: -1 },
  { dx: -1, dy: 1 },
  { dx: 1, dy: -1 },
  { dx: 1, dy: 1 },
];

/** 马走日：先直后斜，直方向上的点就是马腿 */
const HORSE_STEPS = [
  { dx: 1, dy: 2, legX: 0, legY: 1 },
  { dx: -1, dy: 2, legX: 0, legY: 1 },
  { dx: 1, dy: -2, legX: 0, legY: -1 },
  { dx: -1, dy: -2, legX: 0, legY: -1 },
  { dx: 2, dy: 1, legX: 1, legY: 0 },
  { dx: 2, dy: -1, legX: 1, legY: 0 },
  { dx: -2, dy: 1, legX: -1, legY: 0 },
  { dx: -2, dy: -1, legX: -1, legY: 0 },
];

/** 相/象走田：田字中心是象眼 */
const ELEPHANT_STEPS = [
  { dx: 2, dy: 2, eyeX: 1, eyeY: 1 },
  { dx: 2, dy: -2, eyeX: 1, eyeY: -1 },
  { dx: -2, dy: 2, eyeX: -1, eyeY: 1 },
  { dx: -2, dy: -2, eyeX: -1, eyeY: -1 },
];

function canLand(board: Board, x: number, y: number, side: Side): boolean {
  if (!inBoard(x, y)) return false;
  const target = pieceAt(board, x, y);
  return !target || target.side !== side;
}

/** 单个棋子的伪合法走法：只按棋子走法，不考虑走后是否自将 */
export function generatePieceMoves(board: Board, from: Position): Move[] {
  const piece = pieceAt(board, from.x, from.y);
  if (!piece) return [];
  const { side, kind } = piece;
  const moves: Move[] = [];
  const add = (x: number, y: number) => {
    if (canLand(board, x, y, side)) moves.push({ from, to: { x, y } });
  };

  if (kind === 'king') {
    for (const { dx, dy } of ORTHOGONAL) {
      const x = from.x + dx;
      const y = from.y + dy;
      if (inPalace(side, x, y)) add(x, y);
    }
    return moves;
  }

  if (kind === 'advisor') {
    for (const { dx, dy } of DIAGONAL) {
      const x = from.x + dx;
      const y = from.y + dy;
      if (inPalace(side, x, y)) add(x, y);
    }
    return moves;
  }

  if (kind === 'elephant') {
    for (const { dx, dy, eyeX, eyeY } of ELEPHANT_STEPS) {
      const x = from.x + dx;
      const y = from.y + dy;
      // 象眼被占走不动，且不能过河
      if (!inBoard(x, y) || crossedRiver(side, y)) continue;
      if (pieceAt(board, from.x + eyeX, from.y + eyeY)) continue;
      add(x, y);
    }
    return moves;
  }

  if (kind === 'horse') {
    for (const { dx, dy, legX, legY } of HORSE_STEPS) {
      if (pieceAt(board, from.x + legX, from.y + legY)) continue;
      add(from.x + dx, from.y + dy);
    }
    return moves;
  }

  if (kind === 'rook') {
    for (const { dx, dy } of ORTHOGONAL) {
      let x = from.x + dx;
      let y = from.y + dy;
      while (inBoard(x, y)) {
        const target = pieceAt(board, x, y);
        if (!target) {
          moves.push({ from, to: { x, y } });
        } else {
          if (target.side !== side) moves.push({ from, to: { x, y } });
          break;
        }
        x += dx;
        y += dy;
      }
    }
    return moves;
  }

  if (kind === 'cannon') {
    for (const { dx, dy } of ORTHOGONAL) {
      let x = from.x + dx;
      let y = from.y + dy;
      let screen = false;
      while (inBoard(x, y)) {
        const target = pieceAt(board, x, y);
        if (!screen) {
          if (!target) {
            moves.push({ from, to: { x, y } });
          } else {
            // 第一枚棋子只能当炮架，炮不能直接吃它
            screen = true;
          }
        } else if (target) {
          if (target.side !== side) moves.push({ from, to: { x, y } });
          break;
        }
        x += dx;
        y += dy;
      }
    }
    return moves;
  }

  // 兵/卒：向前一步，过河后可以横走，永远不能后退
  const forward = side === RED ? -1 : 1;
  add(from.x, from.y + forward);
  if (crossedRiver(side, from.y)) {
    add(from.x - 1, from.y);
    add(from.x + 1, from.y);
  }
  return moves;
}

export function generatePseudoMoves(board: Board, side: Side): Move[] {
  const moves: Move[] = [];
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const piece = pieceAt(board, x, y);
      if (piece?.side !== side) continue;
      moves.push(...generatePieceMoves(board, { x, y }));
    }
  }
  return moves;
}

export function applyMove(board: Board, move: Move): { board: Board; captured: Square } {
  const next = cloneBoard(board);
  const piece = pieceAt(board, move.from.x, move.from.y);
  const captured = pieceAt(board, move.to.x, move.to.y);
  next[move.from.y]![move.from.x] = null;
  next[move.to.y]![move.to.x] = piece;
  return { board: next, captured };
}

/** 双王照面（中间无子）属于非法局面，等同被将军 */
export function kingsFaceEachOther(board: Board): boolean {
  const redKing = findKing(board, RED);
  const blackKing = findKing(board, BLACK);
  if (!redKing || !blackKing || redKing.x !== blackKing.x) return false;
  const x = redKing.x;
  const minY = Math.min(redKing.y, blackKing.y) + 1;
  const maxY = Math.max(redKing.y, blackKing.y);
  for (let y = minY; y < maxY; y += 1) {
    if (pieceAt(board, x, y)) return false;
  }
  return true;
}

export function isInCheck(board: Board, side: Side): boolean {
  const king = findKing(board, side);
  if (!king) return true;
  if (kingsFaceEachOther(board)) return true;
  return generatePseudoMoves(board, opponent(side)).some(
    (move) => move.to.x === king.x && move.to.y === king.y,
  );
}

/** 该棋子当前能走的合法走法，界面上用它来标注可落子位置 */
export function legalMovesFrom(board: Board, from: Position): Move[] {
  const piece = pieceAt(board, from.x, from.y);
  if (!piece) return [];
  return generatePieceMoves(board, from).filter((move) => {
    const next = applyMove(board, move).board;
    return !isInCheck(next, piece.side);
  });
}

export function generateLegalMoves(board: Board, side: Side): Move[] {
  return generatePseudoMoves(board, side).filter((move) => {
    const next = applyMove(board, move).board;
    return !isInCheck(next, side);
  });
}

export function isLegalMove(board: Board, move: Move): boolean {
  const piece = pieceAt(board, move.from.x, move.from.y);
  if (!piece) return false;
  if (pieceAt(board, move.to.x, move.to.y)?.side === piece.side) return false;
  // 几何走法也要对：只查「走完不被将军」会放过斜走的车、拐弯的炮这类非法着法
  const followsShape = generatePieceMoves(board, move.from).some(
    (candidate) => candidate.to.x === move.to.x && candidate.to.y === move.to.y,
  );
  if (!followsShape) return false;
  const next = applyMove(board, move).board;
  return !isInCheck(next, piece.side);
}

export interface PositionStatus {
  status: 'playing' | 'red-win' | 'black-win';
  checkSide: Side | null;
  /** 无子可走时区分将死与困毙；局面未结束时为 null */
  endReason: 'checkmate' | 'stalemate' | null;
}

/**
 * 当前行棋方的局面状态。
 * 中国象棋里无子可走（困毙）同样判负，所以只要没有合法走法就结束。
 */
export function evaluatePosition(board: Board, turn: Side): PositionStatus {
  const redKing = findKing(board, RED);
  const blackKing = findKing(board, BLACK);
  if (!redKing && !blackKing) return { status: 'playing', checkSide: null, endReason: null };
  if (!redKing) return { status: 'black-win', checkSide: null, endReason: 'checkmate' };
  if (!blackKing) return { status: 'red-win', checkSide: null, endReason: 'checkmate' };

  const moves = generateLegalMoves(board, turn);
  if (moves.length === 0) {
    const inCheck = isInCheck(board, turn);
    return {
      status: turn === RED ? 'black-win' : 'red-win',
      checkSide: inCheck ? turn : null,
      endReason: inCheck ? 'checkmate' : 'stalemate',
    };
  }
  return {
    status: 'playing',
    checkSide: isInCheck(board, turn) ? turn : null,
    endReason: null,
  };
}

/**
 * 双方都没有车、马、炮、兵卒，属于无法取胜的简单局面。
 * 这里只判最明确的「无进攻子力」，不去猜单车对士象这类尚有胜机的残局。
 */
export function isInsufficientMaterial(board: Board): boolean {
  let redAttack = false;
  let blackAttack = false;
  for (let y = 0; y < BOARD_HEIGHT; y += 1) {
    for (let x = 0; x < BOARD_WIDTH; x += 1) {
      const piece = pieceAt(board, x, y);
      if (!piece) continue;
      const attacking =
        piece.kind === 'rook' ||
        piece.kind === 'horse' ||
        piece.kind === 'cannon' ||
        piece.kind === 'pawn';
      if (!attacking) continue;
      if (piece.side === RED) redAttack = true;
      else blackAttack = true;
    }
  }
  return !redAttack && !blackAttack;
}

export function moveId(move: Move): string {
  return `${move.from.x},${move.from.y}>${move.to.x},${move.to.y}`;
}

export function parseMoveId(id: string): Move | null {
  const matched = /^(\d),(\d)>(\d),(\d)$/.exec(id);
  if (!matched) return null;
  const [, fx, fy, tx, ty] = matched;
  const move: Move = {
    from: { x: Number(fx), y: Number(fy) },
    to: { x: Number(tx), y: Number(ty) },
  };
  if (!inBoard(move.from.x, move.from.y) || !inBoard(move.to.x, move.to.y)) return null;
  return move;
}
