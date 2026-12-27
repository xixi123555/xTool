/**
 * 棋盘外框：棋盘本体加上棋盘内的毛笔提示。
 *
 * 棋盘默认是平面视图；立体棋盘（设置里手动打开）由 three.js 画，长边朝向在场景内部旋转；
 * 平面棋盘旋转本体，提示文字始终留在外框上，全屏横放时依然正向。
 * 浏览器建不出 WebGL 或立体棋盘加载失败时自动退回平面棋盘。
 */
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
import type { GameEndReason, Piece, Side, TacticalCue } from '../types';
import { useCaptureFlight } from '../captureFlight';
import { supportsWebGL } from '../three/support';
import type { XiangqiGame } from '../useXiangqiGame';
import { BrushCue, BrushLongCheck, BrushResult } from './BrushCallout';
import { XiangqiBoard } from './XiangqiBoard';

/** three.js 只在用到立体棋盘时才加载，不拖慢其它页面 */
const Xiangqi3DBoard = lazy(() =>
  import('./Xiangqi3DBoard').then((module) => ({ default: module.Xiangqi3DBoard })),
);

interface BoardViewProps {
  game: XiangqiGame;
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
  /** 在线对局的终局原因由服务端给；认输、和棋协商这些棋谱推不出来 */
  endReason?: GameEndReason | null;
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
        hint={game.hint?.move ?? null}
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
  frameStyle,
  boardWidth,
  rotated = false,
  flipped = false,
  className = 'mx-auto',
  endReason,
}: BoardViewProps) {
  const { snapshot, mode, humanSide, tactic } = game;
  const requestCaptureFlight = useCaptureFlight((state) => state.request);
  const [webgl] = useState(supportsWebGL);
  const [unavailable, setUnavailable] = useState(false);
  const onUnavailable = useCallback(() => setUnavailable(true), []);
  const [announcement, setAnnouncement] = useState<TacticalCue | null>(null);
  const previousPlyRef = useRef(snapshot.ply);
  // 在线对局的房间状态可能在不走子时刷新，提示只跟着手数与胜负变化
  const tacticRef = useRef(tactic);
  tacticRef.current = tactic;

  useEffect(() => {
    const previousPly = previousPlyRef.current;
    previousPlyRef.current = snapshot.ply;
    const nextTactic = tacticRef.current;
    // 只给「刚刚新增的一手」出提示；刷新、悔棋与重开都不重播
    if (snapshot.ply !== previousPly + 1 || snapshot.status !== 'playing' || !nextTactic) {
      setAnnouncement(null);
      return;
    }
    setAnnouncement(nextTactic);
    const timer = window.setTimeout(() => setAnnouncement(null), 3600);
    return () => window.clearTimeout(timer);
  }, [snapshot.ply, snapshot.status]);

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
  const finalReason = snapshot.status === 'playing' ? null : (endReason ?? snapshot.endReason);

  return (
    <div className={cn('xq-stage relative', className)} style={frameStyle}>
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

      {/* 提示直接写在棋盘上；只是一层不接收点击的毛笔字，不再用弹窗遮住局面 */}
      {snapshot.status !== 'playing' ? (
        <BrushResult
          status={snapshot.status}
          mode={mode}
          humanSide={humanSide}
          reason={finalReason}
          tactic={tactic}
        />
      ) : /* 长将警告与杀法提示共用棋盘中央，先让刚出现的杀法字停一会儿 */
      announcement ? (
        <BrushCue
          key={`${announcement.ply}-${announcement.kind}-${announcement.detail}`}
          cue={announcement}
        />
      ) : snapshot.longCheckSide ? (
        <BrushLongCheck side={snapshot.longCheckSide} />
      ) : null}
    </div>
  );
}
