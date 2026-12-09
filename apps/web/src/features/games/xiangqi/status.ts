/**
 * 中国象棋终局的展示文案与徽标色调。
 *
 * 页面内的结算浮层和右侧对局面板都要显示同一段结果文字，
 * 统一放在这里，避免两处各写一份、改了一处漏另一处。
 */
import type { GameMode, GameStatus, Side } from './types';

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
