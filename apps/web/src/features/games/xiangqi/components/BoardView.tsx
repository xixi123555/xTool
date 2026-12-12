/**
 * 棋盘外框：棋盘本体加上终局结算浮层。
 *
 * 旋转的是棋盘本体，结算浮层留在外框上，全屏横放时文字依然正向。
 */
import { Crown } from 'lucide-react';
import type { CSSProperties } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { flyStyle, spotStyle } from '../geometry';
import { resultTitle } from '../status';
import type { XiangqiGame } from '../useXiangqiGame';
import { DogCarrier } from './DogCarrier';
import { XiangqiBoard } from './XiangqiBoard';

interface BoardViewProps {
  game: XiangqiGame;
  onRestart: () => void;
  /** 外框尺寸：普通页面给宽度上限，全屏给算好的宽高 */
  frameStyle: CSSProperties;
  /** 棋盘本体的宽度（未旋转时）；不传则撑满外框宽度 */
  boardWidth?: number;
  /** 外框的附加类名；普通页面靠 mx-auto 居中，全屏由外层弹性布局负责 */
  className?: string;
  /** 棋盘整体顺时针转 90°，楚河汉界变成竖向 */
  rotated?: boolean;
}

export function BoardView({
  game,
  onRestart,
  frameStyle,
  boardWidth,
  rotated = false,
  className = 'mx-auto',
}: BoardViewProps) {
  const { snapshot, selected, targets, mode, humanSide } = game;

  return (
    <div className={cn('relative', className)} style={frameStyle}>
      {/* 棋盘本体居中摆放：旋转时按未旋转的宽度定尺寸，转 90° 后正好铺满外框 */}
      <div
        className="absolute left-1/2 top-1/2"
        style={{
          width: boardWidth ?? '100%',
          aspectRatio: '9 / 10',
          transform: cn('translate(-50%, -50%)', rotated && 'rotate(90deg)'),
        }}
      >
        <XiangqiBoard
          board={snapshot.board}
          selected={selected}
          targets={targets}
          lastMove={snapshot.lastMove}
          checkSide={snapshot.checkSide}
          interactive={game.interactive}
          onSquareClick={game.selectSquare}
          rotated={rotated}
        />
        {snapshot.lastMove && (
          <DogCarrier
            key={`dog-${snapshot.lastMove.from.x},${snapshot.lastMove.from.y}-${snapshot.lastMove.to.x},${snapshot.lastMove.to.y}`}
            move={snapshot.lastMove}
            rotated={rotated}
            style={{
              ...spotStyle(snapshot.lastMove.to.x, snapshot.lastMove.to.y),
              ...flyStyle(snapshot.lastMove.from, snapshot.lastMove.to),
            }}
          />
        )}
      </div>

      {snapshot.status !== 'playing' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[20px] bg-canvas/70 p-5 backdrop-blur-sm">
          <div className="w-full max-w-[280px] rounded-2xl border border-line bg-surface p-5 text-center shadow-pop">
            <span
              className={cn(
                'mx-auto flex h-12 w-12 items-center justify-center rounded-full',
                snapshot.status === 'draw' ? 'bg-muted text-subtle' : 'bg-accent-soft text-accent',
              )}
            >
              <Crown className="h-6 w-6" />
            </span>
            <p className="mt-3 text-lg font-semibold text-fg">
              {resultTitle(snapshot.status, mode, humanSide)}
            </p>
            <p className="mt-1 text-xs text-subtle">
              {snapshot.status === 'draw'
                ? '同一局面出现三次，本局作和。'
                : '对局结束，可以再来一局。'}
            </p>
            <div className="mt-4 flex gap-2">
              <button type="button" className="btn-secondary flex-1" onClick={game.undo}>
                悔棋
              </button>
              <button type="button" className="btn-primary flex-1" onClick={onRestart}>
                再来一局
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
