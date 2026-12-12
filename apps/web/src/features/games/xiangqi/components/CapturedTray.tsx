/**
 * 战果：某一方已经吃掉的棋子，摆在吃子一方的名牌旁；横向全屏时竖着排在棋盘两侧。
 * 棋子文字朝向吃子的一方：黑方一侧的转 180°，棋盘整体旋转时跟着转。
 */
import type { CSSProperties } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { PIECE_LABELS } from '../board';
import { SIDE_LABELS, type Piece, type Side } from '../types';

interface CapturedTrayProps {
  /** 吃子的一方 */
  owner: Side;
  pieces: Piece[];
  /** 棋子直径（px） */
  pieceSize: number;
  /** 棋盘整体顺时针转了 90°（横向全屏） */
  rotated?: boolean;
  /** 竖排时的高度（px），决定排成几列；不传则横向排 */
  columnHeight?: number;
}

export function CapturedTray({
  owner,
  pieces,
  pieceSize,
  rotated = false,
  columnHeight,
}: CapturedTrayProps) {
  const angle = (owner === 'black' ? 180 : 0) + (rotated ? 90 : 0);
  const trayStyle: CSSProperties | undefined =
    columnHeight === undefined ? undefined : { height: columnHeight };
  const pieceStyle: CSSProperties = {
    width: pieceSize,
    height: pieceSize,
    fontSize: Math.round(pieceSize * 0.52),
  };

  return (
    <div
      className={cn('xq-tray', columnHeight !== undefined && 'xq-tray--column')}
      style={trayStyle}
      role="group"
      aria-label={`${SIDE_LABELS[owner]}已吃 ${pieces.length} 子`}
      // 吃子飞行按这个找到落点
      data-captured-tray={owner}
    >
      {pieces.map((piece, index) => (
        <span
          key={index}
          className={cn('xq-captured', piece.side === 'black' && 'xq-captured--black')}
          style={pieceStyle}
        >
          <span style={{ transform: `rotate(${angle}deg)` }}>
            {PIECE_LABELS[piece.side][piece.kind]}
          </span>
        </span>
      ))}
    </div>
  );
}
