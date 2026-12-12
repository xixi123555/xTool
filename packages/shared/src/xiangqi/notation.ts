/**
 * 中文棋谱记法：如「炮二平五」「馬八進七」。
 *
 * 同一列有多个同种棋子时用「前/後」等前缀区分；馬、相、仕的進退数字是目标纵线，
 * 車、炮、兵、帥的進退数字是移动的格数。
 */
import { fileNumber, pieceAt, PIECE_LABELS } from './board.js';
import type { Board, Move, Position } from './types.js';

const CHINESE_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

function chineseNumeral(value: number): string {
  return CHINESE_NUMERALS[value - 1] ?? String(value);
}

/** 红方用中文数字、黑方用阿拉伯数字，棋谱一眼能分清两边 */
function numeral(side: 'red' | 'black', value: number): string {
  return side === 'red' ? chineseNumeral(value) : String(value);
}

/** 同列同名棋子的相对位置前缀 */
function positionPrefix(index: number, total: number): string {
  if (total === 2) return index === 0 ? '前' : '後';
  if (total === 3) return (['前', '中', '後'] as const)[index] ?? chineseNumeral(index + 1);
  if (index === 0) return '前';
  if (index === total - 1) return '後';
  return chineseNumeral(index + 1);
}

export function moveNotation(board: Board, move: Move): string {
  const piece = pieceAt(board, move.from.x, move.from.y);
  if (!piece) return '';

  const { side, kind } = piece;
  const name = PIECE_LABELS[side][kind];

  // 收集同一纵线上的同方同种棋子，决定要不要加「前/后」
  const sameFile: Position[] = [];
  for (let y = 0; y < board.length; y += 1) {
    if (pieceAt(board, move.from.x, y)?.kind !== kind) continue;
    if (pieceAt(board, move.from.x, y)?.side !== side) continue;
    sameFile.push({ x: move.from.x, y });
  }
  // 靠前的棋子排在前面：红方向 y 小的一侧推进，黑方相反
  sameFile.sort((a, b) => (side === 'red' ? a.y - b.y : b.y - a.y));
  const index = sameFile.findIndex((item) => item.x === move.from.x && item.y === move.from.y);

  const origin =
    sameFile.length > 1 && index >= 0
      ? `${positionPrefix(index, sameFile.length)}${name}`
      : `${name}${numeral(side, fileNumber(side, move.from.x))}`;

  if (move.from.y === move.to.y) {
    return `${origin}平${numeral(side, fileNumber(side, move.to.x))}`;
  }

  const forward = side === 'red' ? move.to.y < move.from.y : move.to.y > move.from.y;
  const direction = forward ? '進' : '退';
  // 斜行棋子报目标纵线，直行棋子报步数
  if (kind === 'horse' || kind === 'elephant' || kind === 'advisor') {
    return `${origin}${direction}${numeral(side, fileNumber(side, move.to.x))}`;
  }
  return `${origin}${direction}${numeral(side, Math.abs(move.to.y - move.from.y))}`;
}
