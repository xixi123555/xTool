/**
 * 中国象棋的对局文案：终局结果、双方称呼、行棋提示与状态徽标色调。
 *
 * 结算浮层、棋盘旁的提示和右侧抽屉都要显示同一段文字，
 * 统一放在这里，避免几处各写一份、改了一处漏另一处。
 */
import type { ChessAiStatus } from './api';
import { SIDE_LABELS, type GameMode, type GameStatus, type Side } from './types';

/** 终局标题：人机模式用「你 / AI」，双人模式用「红方 / 黑方」 */
export function resultTitle(status: GameStatus, mode: GameMode, humanSide: Side): string {
  if (status === 'draw') return '和棋';
  const winner: Side = status === 'red-win' ? 'red' : 'black';
  if (mode === 'ai') return winner === humanSide ? '你赢了' : 'AI 取胜';
  return winner === 'red' ? '红方胜' : '黑方胜';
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
