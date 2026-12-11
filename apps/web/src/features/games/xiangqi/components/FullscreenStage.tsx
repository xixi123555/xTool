/**
 * 全屏对局：铺满视口（盖住左侧菜单），棋盘长边顺着页面较长的一边。
 *
 * 页面宽大于高时棋盘整体旋转 90°，楚河汉界变成竖向；否则保持常规朝向。
 * 纵向时上下放双方名牌，横向时名牌收进顶部操作条，把高度全留给棋盘。
 */
import { Minimize2, Settings2 } from 'lucide-react';
import { useEffect, useState, type CSSProperties } from 'react';

import { useElementSize } from '../../../../shared/hooks/useElementSize';
import { cn } from '../../../../shared/lib/cn';
import { playerNames, turnText } from '../status';
import type { XiangqiGame } from '../useXiangqiGame';
import { BoardView } from './BoardView';
import { PlayerTag } from './PlayerTag';
import { ThinkingDots } from './ThinkingDots';

interface FullscreenStageProps {
  game: XiangqiGame;
  onExit: () => void;
  onOpenPanel: () => void;
  onRestart: () => void;
}

/** 棋盘宽高比：9 列 × 10 行 */
const BOARD_ASPECT = 9 / 10;

function useViewportSize() {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

export function FullscreenStage({ game, onExit, onOpenPanel, onRestart }: FullscreenStageProps) {
  const { snapshot, mode, humanSide, thinking, aiStatus } = game;
  const viewport = useViewportSize();
  const landscape = viewport.width > viewport.height;
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  const names = playerNames(mode, humanSide, aiStatus);
  const playing = snapshot.status === 'playing';

  // 棋盘未旋转时宽高比是 9:10；旋转后长边（10 行）落在页面较长的一边上
  let frame: CSSProperties | null = null;
  let boardWidth = 0;
  if (area) {
    if (landscape) {
      boardWidth = Math.floor(Math.min(area.height, area.width * BOARD_ASPECT));
      frame = { width: Math.floor(boardWidth / BOARD_ASPECT), height: boardWidth };
    } else {
      boardWidth = Math.floor(Math.min(area.width, area.height * BOARD_ASPECT));
      frame = { width: boardWidth, height: Math.floor(boardWidth / BOARD_ASPECT) };
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas">
      <div className="flex min-h-[3rem] flex-shrink-0 items-center gap-2 py-1.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.375rem,env(safe-area-inset-top))]">
        {landscape && (
          <>
            <PlayerTag
              side="red"
              name={names.red}
              active={playing && snapshot.turn === 'red'}
              checked={snapshot.checkSide === 'red'}
            />
            <PlayerTag
              side="black"
              name={names.black}
              active={playing && snapshot.turn === 'black'}
              checked={snapshot.checkSide === 'black'}
            />
          </>
        )}
        <p
          role="status"
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs text-subtle"
        >
          {thinking && <ThinkingDots />}
          {turnText(snapshot, mode, humanSide, thinking)}
        </p>
        <button type="button" className="btn-secondary" onClick={onExit}>
          <Minimize2 className="h-4 w-4" aria-hidden="true" />
          退出全屏
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={onOpenPanel}
          aria-haspopup="dialog"
        >
          <Settings2 className="h-4 w-4" aria-hidden="true" />
          对局设置
        </button>
      </div>

      <div
        className={cn(
          'flex min-h-0 flex-1 items-center justify-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
          landscape ? 'flex-row' : 'flex-col',
        )}
      >
        {!landscape && (
          <PlayerTag
            side="black"
            name={names.black}
            active={playing && snapshot.turn === 'black'}
            checked={snapshot.checkSide === 'black'}
          />
        )}
        {/* self-stretch：纵向排布时撑满宽度，否则可用宽度会跟着棋盘内容走，量不出真实空间 */}
        <div
          ref={areaRef}
          className="flex min-h-0 min-w-0 flex-1 self-stretch items-center justify-center"
        >
          {frame && (
            <BoardView
              game={game}
              onRestart={onRestart}
              frameStyle={frame}
              boardWidth={boardWidth}
              rotated={landscape}
            />
          )}
        </div>
        {!landscape && (
          <PlayerTag
            side="red"
            name={names.red}
            active={playing && snapshot.turn === 'red'}
            checked={snapshot.checkSide === 'red'}
          />
        )}
      </div>
    </div>
  );
}
