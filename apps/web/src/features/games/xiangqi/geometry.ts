/**
 * 棋盘上的定位与位移换算：棋盘坐标 → 百分比位置，以及走子动画的起点偏移。
 */
import type { CSSProperties } from 'react';

import { BOARD_PX, CHECK_MARGIN, CHECK_WIDTH } from './layout';
import type { Position } from './types';

/** 棋子直径占棋盘宽度的比例，与 CSS 里 .xq-piece 的 9.6% 一致 */
const PIECE_RATIO = 0.096;

/** 一步棋的位移换算成棋子自身宽度的百分比，供走子动画使用 */
const FLY_UNIT = (CHECK_WIDTH / (BOARD_PX.width * PIECE_RATIO)) * 100;

/** 棋子与标记用百分比定位，棋盘缩放时自动跟随 */
export function spotStyle(x: number, y: number): CSSProperties {
  return {
    left: `${((CHECK_MARGIN + x * CHECK_WIDTH) / BOARD_PX.width) * 100}%`,
    top: `${((CHECK_MARGIN + y * CHECK_WIDTH) / BOARD_PX.height) * 100}%`,
  };
}

/** 走子动画的起点偏移：从落点倒推回起点 */
export function flyStyle(from: Position, to: Position): CSSProperties {
  return {
    '--xq-fly-x': `${(from.x - to.x) * FLY_UNIT}%`,
    '--xq-fly-y': `${(from.y - to.y) * FLY_UNIT}%`,
  } as CSSProperties;
}
