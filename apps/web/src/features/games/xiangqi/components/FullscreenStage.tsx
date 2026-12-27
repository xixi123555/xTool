/**
 * 全屏对局：铺满视口（盖住左侧菜单），棋盘长边顺着页面较长的一边。
 *
 * 页面宽大于高时棋盘整体旋转 90°，楚河汉界变成竖向；否则保持常规朝向。
 * 纵向时上下放双方的名牌与战果；横向时名牌收进顶部操作条，战果竖着排在棋盘两侧。
 */
import { Lightbulb, Minimize2, RotateCcw, Settings2, Undo2 } from 'lucide-react';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

import { useElementSize } from '../../../../shared/hooks/useElementSize';
import { cn } from '../../../../shared/lib/cn';
import { useCaptureFlight, useCapturedTrays } from '../captureFlight';
import { playerNames, turnText } from '../status';
import type { GameEndReason } from '../types';
import type { XiangqiGame } from '../useXiangqiGame';
import { BoardView } from './BoardView';
import { CaptureFlight } from './CaptureFlight';
import { CapturedTray } from './CapturedTray';
import { PlayerTag } from './PlayerTag';
import { ThinkingDots } from './ThinkingDots';

interface FullscreenStageProps {
  game: XiangqiGame;
  onExit: () => void;
  onOpenPanel: () => void;
  onRestart: () => void;
  /** 执黑时棋盘与战果都翻过来，自己的棋子在下方 */
  flipped?: boolean;
  /** 在线对局传真实玩家名，默认按本机对局的「红方/黑方」 */
  names?: { red: string; black: string };
  /** 在线对局的状态文案（等对手进房、掉线等），默认按本机对局推 */
  statusText?: string;
  /** 顶栏额外的操作（在线对局放「邀请」） */
  actions?: ReactNode;
  /** 在线对局的终局原因（认输、和棋协商、掉线等棋谱推不出来） */
  endReason?: GameEndReason | null;
}

/** 棋盘宽高比：9 列 × 10 行 */
const BOARD_ASPECT = 9 / 10;
/** 棋盘棋子直径占棋盘宽度的比例，与 CSS 里 .xq-piece 一致 */
const PIECE_RATIO = 0.096;
/** 战果棋子取棋盘棋子的 0.7 倍 */
const TRAY_RATIO = 0.7;
const TRAY_GAP = 3;
/** 竖排战果两列，每列最多 8 枚（一方最多吃 15 子） */
const TRAY_ROWS = 8;
/** 棋盘与两侧战果的间距，和容器的 gap-3 一致 */
const SIDE_GAP = 12;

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

/** 战果棋子直径：跟着棋盘棋子走，并保证竖排 8 枚能排进棋盘高度 */
function trayPieceSize(boardWidth: number): number {
  const byBoard = Math.round(boardWidth * PIECE_RATIO * TRAY_RATIO);
  const byHeight = Math.floor((boardWidth - 8) / TRAY_ROWS - TRAY_GAP);
  return Math.max(12, Math.min(byBoard, byHeight));
}

function BarButton({
  icon,
  label,
  onClick,
  disabled,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="btn-secondary px-2.5 sm:px-4"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

export function FullscreenStage({
  game,
  onExit,
  onOpenPanel,
  onRestart,
  flipped = false,
  names: namesProp,
  statusText,
  actions,
  endReason,
}: FullscreenStageProps) {
  const { snapshot, moves, mode, humanSide, thinking, aiStatus } = game;
  const viewport = useViewportSize();
  const landscape = viewport.width > viewport.height;
  const [areaRef, area] = useElementSize<HTMLDivElement>();
  const names = namesProp ?? playerNames(mode, humanSide, aiStatus);
  const playing = snapshot.status === 'playing';
  // 纵向时上下的名牌、横向时左右两侧的战果，执黑时整体对调
  const topSide = flipped ? 'red' : 'black';
  const bottomSide = flipped ? 'black' : 'red';
  const leftSide = flipped ? 'black' : 'red';
  const rightSide = flipped ? 'red' : 'black';
  const captured = useCapturedTrays(moves, game.carrying);
  const clearCaptureFlight = useCaptureFlight((state) => state.clear);
  useEffect(() => {
    clearCaptureFlight();
  }, [clearCaptureFlight, moves.length]);

  // 棋盘未旋转时宽高比是 9:10；旋转后长边（10 行）落在页面较长的一边上
  let frame: CSSProperties | null = null;
  let boardWidth = 0;
  if (area) {
    if (landscape) {
      // 两侧各留一条战果区（两枚棋子宽），棋盘宽度按比例让出这部分空间
      const trayWidth = 2 * TRAY_RATIO * PIECE_RATIO;
      boardWidth = Math.max(
        160,
        Math.floor(
          Math.min(
            area.height,
            (area.width - 2 * SIDE_GAP - 6) / (1 / BOARD_ASPECT + 2 * trayWidth),
          ),
        ),
      );
      frame = { width: Math.floor(boardWidth / BOARD_ASPECT), height: boardWidth };
    } else {
      boardWidth = Math.floor(Math.min(area.width, area.height * BOARD_ASPECT));
      frame = { width: boardWidth, height: Math.floor(boardWidth / BOARD_ASPECT) };
    }
  }
  const frameHeight = frame ? Number(frame.height) : 0;
  const trayPiece = trayPieceSize(boardWidth);
  const displayStatus =
    statusText ??
    `${turnText(snapshot, mode, humanSide, thinking)}${
      game.hinting
        ? ' · 正在支招…'
        : game.hint
          ? ` · 支招：${game.hint.notation}`
          : game.hintError
            ? ` · ${game.hintError}`
            : ''
    }`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-canvas">
      <CaptureFlight />
      <div className="flex min-h-[3rem] flex-shrink-0 items-center gap-2 py-1.5 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-[max(0.375rem,env(safe-area-inset-top))]">
        {landscape && (
          <>
            <PlayerTag
              side={leftSide}
              name={names[leftSide]}
              active={playing && snapshot.turn === leftSide}
              checked={snapshot.checkSide === leftSide}
            />
            <PlayerTag
              side={rightSide}
              name={names[rightSide]}
              active={playing && snapshot.turn === rightSide}
              checked={snapshot.checkSide === rightSide}
            />
          </>
        )}
        <p
          role="status"
          aria-live="polite"
          className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-xs text-subtle"
        >
          {thinking && <ThinkingDots />}
          {displayStatus}
        </p>
        {actions}
        {snapshot.status !== 'playing' && (
          <BarButton
            icon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
            label="再来一局"
            onClick={onRestart}
          />
        )}
        {playing && game.requestHint && (
          <BarButton
            icon={<Lightbulb className="h-4 w-4" aria-hidden="true" />}
            label={game.hinting ? '支招中' : '支招'}
            onClick={game.requestHint}
            disabled={!game.interactive || game.hinting}
          />
        )}
        <BarButton
          icon={<Undo2 className="h-4 w-4" aria-hidden="true" />}
          label="悔棋"
          onClick={game.undo}
          disabled={!game.canUndo}
        />
        <BarButton
          icon={<Minimize2 className="h-4 w-4" aria-hidden="true" />}
          label="退出全屏"
          onClick={onExit}
        />
        <BarButton
          icon={<Settings2 className="h-4 w-4" aria-hidden="true" />}
          label="对局设置"
          onClick={onOpenPanel}
        />
      </div>

      <div
        className={cn(
          'flex min-h-0 flex-1 items-center justify-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
          landscape ? 'flex-row' : 'flex-col',
        )}
      >
        {!landscape && (
          <div className="flex min-w-0 items-center gap-2">
            <PlayerTag
              side={topSide}
              name={names[topSide]}
              active={playing && snapshot.turn === topSide}
              checked={snapshot.checkSide === topSide}
            />
            <CapturedTray
              owner={topSide}
              pieces={captured[topSide].pieces}
              pendingIndex={captured[topSide].pendingIndex}
              pieceSize={trayPiece}
            />
          </div>
        )}
        {/* self-stretch：纵向排布时撑满宽度，否则可用宽度会跟着棋盘内容走，量不出真实空间 */}
        <div
          ref={areaRef}
          className="flex min-h-0 min-w-0 flex-1 self-stretch items-center justify-center gap-3"
        >
          {landscape && frame && (
            <CapturedTray
              owner={leftSide}
              pieces={captured[leftSide].pieces}
              pendingIndex={captured[leftSide].pendingIndex}
              pieceSize={trayPiece}
              rotated
              columnHeight={frameHeight}
            />
          )}
          {frame && (
            <BoardView
              game={game}
              frameStyle={frame}
              boardWidth={boardWidth}
              rotated={landscape}
              flipped={flipped}
              endReason={endReason}
              className="flex-none"
            />
          )}
          {landscape && frame && (
            <CapturedTray
              owner={rightSide}
              pieces={captured[rightSide].pieces}
              pendingIndex={captured[rightSide].pendingIndex}
              pieceSize={trayPiece}
              rotated
              columnHeight={frameHeight}
            />
          )}
        </div>
        {!landscape && (
          <div className="flex min-w-0 items-center gap-2">
            <PlayerTag
              side={bottomSide}
              name={names[bottomSide]}
              active={playing && snapshot.turn === bottomSide}
              checked={snapshot.checkSide === bottomSide}
            />
            <CapturedTray
              owner={bottomSide}
              pieces={captured[bottomSide].pieces}
              pendingIndex={captured[bottomSide].pendingIndex}
              pieceSize={trayPiece}
            />
          </div>
        )}
      </div>
    </div>
  );
}
