/**
 * 棋盘外框：棋盘本体加上终局结算浮层。
 *
 * 立体棋盘（默认）由 three.js 画，长边朝向在场景内部旋转；
 * 平面棋盘旋转本体，结算浮层始终留在外框上，全屏横放时文字依然正向。
 * 浏览器建不出 WebGL 或立体棋盘加载失败时自动退回平面棋盘。
 */
import { Crown } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';

import { cn } from '../../../../shared/lib/cn';
// 棋盘、战果、飞行棋子的样式都在这份文件里，跟着棋盘组件一起加载，
// 免得只访问在线对弈页时缺样式（热区错位、点击被挡）
import '../xiangqi.css';
import type { Piece, Side } from '../types';
import { useCaptureFlight } from '../captureFlight';
import { resultTitle } from '../status';
import { supportsWebGL } from '../three/support';
import type { XiangqiGame } from '../useXiangqiGame';
import { XiangqiBoard } from './XiangqiBoard';

/** three.js 只在用到立体棋盘时才加载，不拖慢其它页面 */
const Xiangqi3DBoard = lazy(() =>
  import('./Xiangqi3DBoard').then((module) => ({ default: module.Xiangqi3DBoard })),
);

interface BoardViewProps {
  game: XiangqiGame;
  onRestart: () => void;
  /** 外框尺寸：普通页面给宽度上限，全屏给算好的宽高 */
  frameStyle: CSSProperties;
  /** 平面棋盘的宽度（未旋转时）；不传则撑满外框宽度 */
  boardWidth?: number;
  /** 外框的附加类名；普通页面靠 mx-auto 居中，全屏由外层弹性布局负责 */
  className?: string;
  /** 棋盘整体顺时针转 90°，楚河汉界变成竖向 */
  rotated?: boolean;
  /** 执黑时整盘再转 180°，自己的棋子在下方（平面与立体一致） */
  flipped?: boolean;
  /** 终局说明文字；在线对局按结束原因换一句 */
  resultNote?: string;
  /** 终局浮层是否给「悔棋」按钮；在线对局结束不能再悔 */
  showResultUndo?: boolean;
}

/**
 * 平面棋盘：按未旋转的 9:10 定尺寸，横放时整体转 90° 正好铺满外框。
 * 走子后棋子飞 0.3 秒才落格（css 里 .xq-piece--moved 的时长），这段时间同样锁住下一步。
 */
const FLAT_FLY_MS = 300;

function FlatBoard({
  game,
  rotated,
  boardWidth,
  onCarryChange,
  flipped = false,
}: {
  game: XiangqiGame;
  rotated: boolean;
  boardWidth?: number;
  onCarryChange: (running: boolean) => void;
  flipped?: boolean;
}) {
  const { snapshot, selected, targets } = game;
  const ply = snapshot.ply;
  const plyRef = useRef(ply);

  useEffect(() => {
    if (ply <= plyRef.current) {
      plyRef.current = ply;
      return;
    }
    plyRef.current = ply;
    // 系统要求减少动效时不做飞行动画，也就不需要等
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    onCarryChange(true);
    const timer = window.setTimeout(() => onCarryChange(false), FLAT_FLY_MS);
    return () => {
      window.clearTimeout(timer);
      onCarryChange(false);
    };
  }, [onCarryChange, ply]);
  return (
    <div
      className="absolute left-1/2 top-1/2"
      style={{
        // 不给宽度时按外框高度适配（立体棋盘的外框更宽，平面棋盘不会溢出）
        width: boardWidth,
        height: boardWidth ? undefined : '100%',
        maxWidth: '100%',
        aspectRatio: '9 / 10',
        transform: `translate(-50%, -50%) rotate(${(rotated ? 90 : 0) + (flipped ? 180 : 0)}deg)`,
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
    </div>
  );
}

export function BoardView({
  game,
  onRestart,
  frameStyle,
  boardWidth,
  rotated = false,
  flipped = false,
  className = 'mx-auto',
  resultNote,
  showResultUndo = true,
}: BoardViewProps) {
  const { snapshot, mode, humanSide } = game;
  const requestCaptureFlight = useCaptureFlight((state) => state.request);
  const [webgl] = useState(supportsWebGL);
  const [unavailable, setUnavailable] = useState(false);
  const onUnavailable = useCallback(() => setUnavailable(true), []);
  const handleCaptureArrive = useCallback(
    (info: { owner: Side; piece: Piece; from: { x: number; y: number; size: number } }) => {
      requestCaptureFlight({
        owner: info.owner,
        piece: info.piece,
        from: info.from,
        rotate: (info.owner === 'black' ? 180 : 0) + (rotated ? 90 : 0),
      });
    },
    [requestCaptureFlight, rotated],
  );
  const solid = game.board3d && webgl && !unavailable;

  return (
    <div className={cn('relative', className)} style={frameStyle}>
      {solid ? (
        <Suspense
          fallback={
            <FlatBoard
              game={game}
              rotated={rotated}
              boardWidth={boardWidth}
              flipped={flipped}
              onCarryChange={game.setCarrying}
            />
          }
        >
          <Xiangqi3DBoard
            board={snapshot.board}
            selected={game.selected}
            targets={game.targets}
            lastMove={snapshot.lastMove}
            captured={game.moves.at(-1)?.captured ?? null}
            checkSide={snapshot.checkSide}
            interactive={game.interactive}
            onSquareClick={game.selectSquare}
            landscape={rotated}
            flipped={flipped}
            ply={snapshot.ply}
            carrySpeed={game.carrySpeed}
            uniformStep={game.uniformStep}
            onCarryChange={game.setCarrying}
            onCaptureArrive={handleCaptureArrive}
            onUnavailable={onUnavailable}
          />
        </Suspense>
      ) : (
        <FlatBoard
          game={game}
          rotated={rotated}
          boardWidth={boardWidth}
          flipped={flipped}
          onCarryChange={game.setCarrying}
        />
      )}

      {/* 终局提示只占棋盘中间一小块：不压暗、不模糊整盘，能看清最后的局面再点「再来一局」 */}
      {snapshot.status !== 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-3">
          <div className="pointer-events-auto w-full max-w-[272px] rounded-2xl border border-line/80 bg-surface/85 px-4 py-3 text-center shadow-pop backdrop-blur-[2px]">
            <p className="flex items-center justify-center gap-1.5 text-base font-semibold text-fg">
              <Crown
                className={cn(
                  'h-4 w-4',
                  snapshot.status === 'draw' ? 'text-subtle' : 'text-accent',
                )}
                aria-hidden="true"
              />
              {resultTitle(snapshot.status, mode, humanSide)}
            </p>
            <p className="mt-1 text-xs leading-5 text-subtle">
              {resultNote ??
                (snapshot.status === 'draw'
                  ? '同一局面出现三次，本局作和。'
                  : '对局结束，可以再来一局。')}
            </p>
            <div className="mt-3 flex gap-2">
              {showResultUndo && (
                <button type="button" className="btn-secondary h-9 flex-1" onClick={game.undo}>
                  悔棋
                </button>
              )}
              <button type="button" className="btn-primary h-9 flex-1" onClick={onRestart}>
                再来一局
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
