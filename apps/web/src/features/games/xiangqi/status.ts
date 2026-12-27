/**
 * 中国象棋的对局文案：终局结果、双方称呼、行棋提示与状态徽标色调。
 *
 * 棋盘内题字、棋盘旁的状态行和右侧抽屉都要显示同一段文字，
 * 统一放在这里，避免几处各写一份、改了一处漏另一处。
 */
import type { ChessAiStatus } from './api';
import {
  SIDE_LABELS,
  type GameEndReason,
  type GameMode,
  type GameStatus,
  type Side,
} from './types';

/** 终局标题：人机模式用「你 / AI」，双人模式用「红方 / 黑方」 */
export function resultTitle(status: GameStatus, mode: GameMode, humanSide: Side): string {
  if (status === 'draw') return '和棋';
  const winner: Side = status === 'red-win' ? 'red' : 'black';
  if (mode === 'ai') return winner === humanSide ? '你赢了' : 'AI 取胜';
  return winner === 'red' ? '红方胜' : '黑方胜';
}

/**
 * 棋盘毛笔字的胜负标题。棋子名与书法文案统一用繁体，和棋盘上的棋子一致；
 * 人机对局仍保留「你 / AI」的视角，方便一眼知道是谁赢了。
 */
export function brushResultTitle(status: GameStatus, mode: GameMode, humanSide: Side): string {
  if (status === 'draw') return '和棋';
  const winner: Side = status === 'red-win' ? 'red' : 'black';
  if (mode === 'ai') return winner === humanSide ? '得勝' : 'AI取勝';
  return winner === 'red' ? '紅方勝' : '黑方勝';
}

/** 棋盘内终局题字下方的一行；书法内容从终局原因生成，避免再写死「三次重复」 */
export function endReasonCaption(reason: GameEndReason | null): string {
  switch (reason) {
    case 'checkmate':
      return '將死';
    case 'stalemate':
      return '困斃 · 無子可走';
    case 'long-check':
      return '長將違例 · 不變作負';
    case 'repetition':
      return '循環不變 · 本局作和';
    case 'no-capture':
      return '六十回合無吃子 · 自然限著';
    case 'insufficient':
      return '雙方無進攻子力 · 本局作和';
    case 'resign':
      return '認輸';
    case 'draw-agreed':
      return '雙方同意和棋';
    case 'abandoned':
      return '掉線判負';
    default:
      return '對局結束';
  }
}

/** 非书法位置展示的终局原因：沿用页面简体文案 */
export function endReasonText(reason: GameEndReason | null): string | null {
  switch (reason) {
    case 'checkmate':
      return '将死';
    case 'stalemate':
      return '困毙，无子可走';
    case 'long-check':
      return '长将违例，判负';
    case 'repetition':
      return '循环不变，作和';
    case 'no-capture':
      return '六十回合无吃子，自然限着';
    case 'insufficient':
      return '双方无进攻子力，作和';
    case 'resign':
      return '认输';
    case 'draw-agreed':
      return '双方同意和棋';
    case 'abandoned':
      return '掉线判负';
    default:
      return null;
  }
}

/** 状态徽标色调：进行中与和棋用强调色，分出胜负用成功色 */
export function statusTone(status: GameStatus): 'accent' | 'success' {
  return status === 'playing' || status === 'draw' ? 'accent' : 'success';
}

/** 双方称呼：人机模式区分「你」与 AI，双人模式直接叫红方、黑方 */
export function playerNames(
  mode: GameMode,
  humanSide: Side,
  aiStatus: ChessAiStatus | null,
): { red: string; black: string } {
  if (mode === 'pvp') return { red: SIDE_LABELS.red, black: SIDE_LABELS.black };
  const aiName = aiStatus?.configured ? (aiStatus.provider ?? 'AI') : '本地引擎';
  return humanSide === 'red' ? { red: '你', black: aiName } : { red: aiName, black: '你' };
}

/** 棋盘旁的行棋提示 */
export function turnText(
  snapshot: { status: GameStatus; turn: Side; checkSide: Side | null },
  mode: GameMode,
  humanSide: Side,
  thinking: boolean,
): string {
  if (snapshot.status !== 'playing') return resultTitle(snapshot.status, mode, humanSide);
  if (thinking) return '对手思考中';
  if (snapshot.checkSide === snapshot.turn) return `${SIDE_LABELS[snapshot.turn]}被将军`;
  return `${SIDE_LABELS[snapshot.turn]}行棋`;
}
