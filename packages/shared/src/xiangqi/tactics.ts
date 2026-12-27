/**
 * 棋盘杀法与得子提示。
 *
 * 只识别可以明确定位的形态，不把每一手将军都包装成杀法：
 * - 打死車：刚吃掉一车，或对方无论怎么应都逃不掉下一手丢车；
 * - 重炮：双炮与对方将帅同线，后炮隔着前炮将军；
 * - 雙車錯：双车错开配合，最后一手车将死；
 * - 臥槽馬：马跳到对方底象前一线的三、七路将军；
 * - 掛角馬：马跳到对方九宫角上将军（也有棋友写作「挂脚马」）。
 */
import { findKing, opponent, pieceAt } from './board.js';
import { replayBoard } from './gameState.js';
import { applyMove, generateLegalMoves, generatePieceMoves, inPalace, isInCheck } from './rules.js';
import type { Board, Move, MoveRecord, Piece, PieceKind, Position, Side } from './types.js';

export type TacticKind =
  'hunt-rook' | 'double-cannon' | 'double-rook' | 'sleeping-horse' | 'corner-horse';

/** 可直接显示在棋盘上的毛笔字文案（棋子名统一用繁体） */
export const TACTIC_LABELS: Record<TacticKind, string> = {
  'hunt-rook': '打死車',
  'double-cannon': '重炮',
  'double-rook': '雙車錯',
  'sleeping-horse': '臥槽馬',
  'corner-horse': '掛角馬',
};

export interface TacticDetection {
  kind: TacticKind;
  label: string;
  /** 短提示，如 將軍 / 將死 / 得車 / 必得車 */
  detail: string;
}

export interface TacticalCue extends TacticDetection {
  /** 这一手是谁走出来的 */
  side: Side;
  /** 第几手（从 1 开始） */
  ply: number;
}

const ROOK_VALUE = 18;

/** 只用于比较「吃到车后就算被回吃是否还赚」，不参与局面评估 */
const PIECE_VALUE: Record<PieceKind, number> = {
  king: 1000,
  rook: ROOK_VALUE,
  cannon: 9,
  horse: 8,
  advisor: 4,
  elephant: 4,
  pawn: 2,
};

function positionsOf(board: Board, side: Side, kind: PieceKind): Position[] {
  const positions: Position[] = [];
  for (let y = 0; y < board.length; y += 1) {
    for (let x = 0; x < (board[y]?.length ?? 0); x += 1) {
      const piece = pieceAt(board, x, y);
      if (piece?.side === side && piece.kind === kind) positions.push({ x, y });
    }
  }
  return positions;
}

function attacksSquare(board: Board, from: Position, target: Position): boolean {
  return generatePieceMoves(board, from).some(
    (candidate) => candidate.to.x === target.x && candidate.to.y === target.y,
  );
}

/** 两个交叉点之间严格夹着的棋子；不在同一横线或纵线上时返回 null */
function piecesBetween(board: Board, from: Position, to: Position): Piece[] | null {
  const pieces: Piece[] = [];
  if (from.x === to.x) {
    const step = Math.sign(to.y - from.y);
    for (let y = from.y + step; y !== to.y; y += step) {
      const piece = pieceAt(board, from.x, y);
      if (piece) pieces.push(piece);
    }
    return pieces;
  }
  if (from.y === to.y) {
    const step = Math.sign(to.x - from.x);
    for (let x = from.x + step; x !== to.x; x += step) {
      const piece = pieceAt(board, x, from.y);
      if (piece) pieces.push(piece);
    }
    return pieces;
  }
  return null;
}

/**
 * 刚吃掉一车后，对方能不能立刻吃回吃子的那颗子。
 * 兑车（车换车且会被吃回）不算打死車；以炮、马、兵等换掉一车仍赚子。
 */
function isWinningRookCapture(boardAfterCapture: Board, to: Position, capturer: Piece): boolean {
  const defender = opponent(capturer.side);
  const recaptures = generateLegalMoves(boardAfterCapture, defender).some(
    (move) => move.to.x === to.x && move.to.y === to.y,
  );
  return !recaptures || ROOK_VALUE - PIECE_VALUE[capturer.kind] > 0;
}

/**
 * 对手无论怎么应，下一手都能赢到一车。
 * 必须逐个检查对手的合法应手，避免把单纯的「车正在被捉」误报成必得车。
 */
function rookIsLostAfterEveryReply(
  board: Board,
  opponentSide: Side,
  opponentMoves: Move[],
): boolean {
  if (opponentMoves.length === 0) return false;
  const attacker = opponent(opponentSide);
  if (positionsOf(board, opponentSide, 'rook').length === 0) return false;

  for (const reply of opponentMoves) {
    const afterReply = applyMove(board, reply).board;
    const winningCaptures = generateLegalMoves(afterReply, attacker).filter((capture) => {
      const target = pieceAt(afterReply, capture.to.x, capture.to.y);
      return target?.side === opponentSide && target.kind === 'rook';
    });

    let winsRook = false;
    for (const capture of winningCaptures) {
      const capturer = pieceAt(afterReply, capture.from.x, capture.from.y);
      if (!capturer) continue;
      const afterCapture = applyMove(afterReply, capture).board;
      if (isWinningRookCapture(afterCapture, capture.to, capturer)) {
        winsRook = true;
        break;
      }
    }
    if (!winsRook) return false;
  }
  return true;
}

function isDoubleCannonFormation(board: Board, attacker: Side, king: Position): boolean {
  return positionsOf(board, attacker, 'cannon').some((cannon) => {
    const between = piecesBetween(board, cannon, king);
    if (!between || between.length !== 1) return false;
    const screen = between[0];
    return screen?.side === attacker && screen.kind === 'cannon';
  });
}

function palaceEscapeSquares(side: Side, king: Position): Position[] {
  return [
    { x: king.x - 1, y: king.y },
    { x: king.x + 1, y: king.y },
    { x: king.x, y: king.y - 1 },
    { x: king.x, y: king.y + 1 },
  ].filter((point) => inPalace(side, point.x, point.y));
}

/**
 * 双车错：最后一步是车将死，双车都还在且错开在两条不同的线上，
 * 另一辆车还控制着将帅或它旁边的九宫逃点，而不是一把孤立的中车。
 */
function isDoubleRookMate(
  board: Board,
  lastMove: Move,
  movedPiece: Piece,
  defender: Side,
  king: Position,
): boolean {
  if (movedPiece.kind !== 'rook') return false;
  const rooks = positionsOf(board, movedPiece.side, 'rook');
  if (rooks.length < 2) return false;
  const escapeSquares = palaceEscapeSquares(defender, king);

  return rooks.some((rook) => {
    if (rook.x === lastMove.to.x && rook.y === lastMove.to.y) return false;
    if (rook.x === lastMove.to.x || rook.y === lastMove.to.y) return false;
    return (
      attacksSquare(board, rook, king) ||
      escapeSquares.some((escape) => attacksSquare(board, rook, escape))
    );
  });
}

/** 卧槽马：马到对方底象前一线（红方 y=1、黑方 y=8）的三、七路将军 */
function isSleepingHorse(
  board: Board,
  move: Move,
  movedPiece: Piece,
  defender: Side,
  king: Position,
): boolean {
  if (movedPiece.kind !== 'horse') return false;
  const row = defender === 'black' ? 1 : 8;
  if (move.to.y !== row || (move.to.x !== 2 && move.to.x !== 6)) return false;
  return attacksSquare(board, move.to, king);
}

/** 掛角馬（挂脚马）：马跳到对方九宫角上将军 */
function isCornerHorse(
  board: Board,
  move: Move,
  movedPiece: Piece,
  defender: Side,
  king: Position,
): boolean {
  if (movedPiece.kind !== 'horse') return false;
  if (move.to.x !== 3 && move.to.x !== 5) return false;
  const corners = defender === 'black' ? [0, 2] : [7, 9];
  if (!corners.includes(move.to.y)) return false;
  return attacksSquare(board, move.to, king);
}

/**
 * 判断最后一手是否形成了杀法或得子。
 *
 * @param board 走完这一手后的棋盘
 * @param move  刚走出的着法
 * @param movedPiece 走子前的棋子（种类与阵营和现在棋盘上的落点一致）
 * @param captured 这一手吃掉的棋子
 */
export function detectTactic(
  board: Board,
  move: Move,
  movedPiece: Piece,
  captured: Piece | null,
): TacticDetection | null {
  const defender = opponent(movedPiece.side);
  const king = findKing(board, defender);
  if (!king) return null;

  const checking = isInCheck(board, defender);
  const opponentMoves = generateLegalMoves(board, defender);
  const checkmate = checking && opponentMoves.length === 0;
  const checkDetail = checkmate ? '將死' : '將軍';

  if (checkmate && isDoubleRookMate(board, move, movedPiece, defender, king)) {
    return { kind: 'double-rook', label: TACTIC_LABELS['double-rook'], detail: checkDetail };
  }
  if (checking && isDoubleCannonFormation(board, movedPiece.side, king)) {
    return {
      kind: 'double-cannon',
      label: TACTIC_LABELS['double-cannon'],
      detail: checkDetail,
    };
  }
  if (isSleepingHorse(board, move, movedPiece, defender, king)) {
    return {
      kind: 'sleeping-horse',
      label: TACTIC_LABELS['sleeping-horse'],
      detail: checkDetail,
    };
  }
  if (isCornerHorse(board, move, movedPiece, defender, king)) {
    return {
      kind: 'corner-horse',
      label: TACTIC_LABELS['corner-horse'],
      detail: checkDetail,
    };
  }

  if (captured?.kind === 'rook' && captured.side === defender) {
    if (isWinningRookCapture(board, move.to, movedPiece)) {
      return { kind: 'hunt-rook', label: TACTIC_LABELS['hunt-rook'], detail: '得車' };
    }
  }
  if (!checkmate && rookIsLostAfterEveryReply(board, defender, opponentMoves)) {
    return { kind: 'hunt-rook', label: TACTIC_LABELS['hunt-rook'], detail: '必得車' };
  }
  return null;
}

/** 从棋谱找最后一手形成的提示；没有匹配杀法时返回 null */
export function detectLastTactic(moves: MoveRecord[]): TacticalCue | null {
  const last = moves.at(-1);
  if (!last) return null;
  const board = replayBoard(moves);
  const tactic = detectTactic(board, last.move, last.piece, last.captured);
  if (!tactic) return null;
  return { ...tactic, side: last.side, ply: moves.length };
}
