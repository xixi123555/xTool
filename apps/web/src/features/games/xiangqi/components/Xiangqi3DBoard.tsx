/**
 * 立体棋盘：three.js 画木板、棋子、落点与走子的小狗。
 *
 * 画布只负责画面，点击、键盘和读屏靠叠在画布上的透明按钮完成，
 * 按钮位置由场景把每个交叉点投影成屏幕坐标给出，因此永远和 3D 棋子对齐。
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { PIECE_LABELS, pieceAt } from '../board';
import { carrySeconds } from '../settings';
import type { Board, Move, Piece, Position, Side } from '../types';
import { SIDE_LABELS } from '../types';
import { XiangqiScene, type SquareScreen } from '../three/XiangqiScene';

interface Xiangqi3DBoardProps {
  board: Board;
  selected: Position | null;
  targets: Move[];
  lastMove: Move | null;
  /** 上一手被吃掉的棋子：先留在原地，等吃子的棋子落地再飞走 */
  captured?: Piece | null;
  checkSide: Side | null;
  interactive: boolean;
  onSquareClick: (position: Position) => void;
  /** 棋盘整体转了 90°，长边顺着页面较长的一边 */
  landscape?: boolean;
  /** 执黑时棋盘再转 180°，黑方显示在自己这一侧 */
  flipped?: boolean;
  /** 手数：比上一次多才播走子动画，悔棋与重开直接落位 */
  ply: number;
  /** 走子速度档位（0-100），换算成这一程的秒数 */
  carrySpeed: number;
  /** 每格用时是否相同：开启后按走子距离放大时长 */
  uniformStep: boolean;
  /** WebGL 起不来时通知上层退回平面棋盘 */
  onUnavailable: () => void;
  /** 小狗开始驮棋子 / 棋子到站：走子动画期间锁住下一步 */
  onCarryChange?: (running: boolean) => void;
  /** 吃子落地：被吃的棋子该从棋盘飞向战果托盘了 */
  onCaptureArrive?: (info: {
    owner: Side;
    piece: Piece;
    from: { x: number; y: number; size: number };
  }) => void;
}

const BOARD_FILES = 9;

export function Xiangqi3DBoard({
  board,
  selected,
  targets,
  lastMove,
  captured = null,
  checkSide,
  interactive,
  onSquareClick,
  landscape = false,
  flipped = false,
  ply,
  carrySpeed,
  uniformStep,
  onUnavailable,
  onCarryChange,
  onCaptureArrive,
}: Xiangqi3DBoardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<XiangqiScene | null>(null);
  const plyRef = useRef(ply);
  // 速度只影响下一程动画，改设置时不要重放上一手
  const carryRef = useRef(carrySpeed);
  const uniformRef = useRef(uniformStep);
  const carryChangeRef = useRef(onCarryChange);
  const captureArriveRef = useRef(onCaptureArrive);
  // 场景回调里要用最新的投影坐标，用 ref 存一份
  const squaresRef = useRef<SquareScreen[] | null>(null);
  const [squares, setSquares] = useState<SquareScreen[] | null>(null);
  // 场景里的射线拾取用的是挂载时创建的回调，用 ref 拿到最新的点击处理
  const squareClickRef = useRef(onSquareClick);
  squareClickRef.current = onSquareClick;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scene: XiangqiScene;
    try {
      scene = new XiangqiScene(container, {
        reducedMotion,
        onLayout: setSquares,
        onSquarePick: (position) => squareClickRef.current(position),
        onFlightChange: (running) => carryChangeRef.current?.(running),
        onCaptureArrive: ({ capturer, square, piece }) => {
          const spot = squaresRef.current?.[square.y * BOARD_FILES + square.x];
          const canvas = container.querySelector('canvas');
          if (!spot || !canvas) return;
          const rect = canvas.getBoundingClientRect();
          captureArriveRef.current?.({
            owner: capturer,
            piece,
            from: { x: rect.left + spot.left, y: rect.top + spot.top, size: spot.size },
          });
        },
      });
    } catch (error) {
      console.warn('立体棋盘初始化失败，改用平面棋盘', error);
      onUnavailable();
      return;
    }
    sceneRef.current = scene;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const box = entry.contentRect;
      scene.resize(box.width, box.height);
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      scene.dispose();
      sceneRef.current = null;
      // 场景销毁时可能正跑到一半，别把下一步一直锁着
      carryChangeRef.current?.(false);
    };
  }, [onUnavailable]);

  useEffect(() => {
    carryRef.current = carrySpeed;
  }, [carrySpeed]);

  useEffect(() => {
    carryChangeRef.current = onCarryChange;
  }, [onCarryChange]);

  useEffect(() => {
    captureArriveRef.current = onCaptureArrive;
  }, [onCaptureArrive]);

  useEffect(() => {
    squaresRef.current = squares;
  }, [squares]);

  useEffect(() => {
    uniformRef.current = uniformStep;
  }, [uniformStep]);

  useEffect(() => {
    sceneRef.current?.setBoard(board);
  }, [board]);

  useEffect(() => {
    sceneRef.current?.setSelection(selected, targets);
  }, [selected, targets]);

  useEffect(() => {
    const animate = ply > plyRef.current;
    plyRef.current = ply;
    // 每格用时相同：走两格就是两倍时长；否则这一手固定时长
    const steps = lastMove
      ? Math.hypot(lastMove.to.x - lastMove.from.x, lastMove.to.y - lastMove.from.y)
      : 1;
    const seconds = carrySeconds(carryRef.current, uniformRef.current ? steps : 1);
    sceneRef.current?.setLastMove(lastMove, animate, seconds, captured);
  }, [captured, lastMove, ply]);

  useEffect(() => {
    sceneRef.current?.setCheck(checkSide);
  }, [checkSide]);

  useEffect(() => {
    sceneRef.current?.setLandscape(landscape);
  }, [landscape]);

  useEffect(() => {
    sceneRef.current?.setFlipped(flipped);
  }, [flipped]);

  useEffect(() => {
    sceneRef.current?.setInteractive(interactive);
  }, [interactive]);

  const positionOf = useCallback(
    (x: number, y: number) => squares?.[y * BOARD_FILES + x] ?? null,
    [squares],
  );

  return (
    <div ref={containerRef} className="xq-3d relative h-full w-full select-none">
      {squares && (
        <div className="xq-3d__hits absolute inset-0">
          {board.map((row, y) =>
            row.map((piece, x) => {
              const spot = positionOf(x, y);
              if (!piece || !spot) return null;
              const label = PIECE_LABELS[piece.side][piece.kind];
              const active = selected?.x === x && selected.y === y;
              const checked = checkSide === piece.side && piece.kind === 'king';
              return (
                <button
                  key={`piece-${x}-${y}`}
                  type="button"
                  className="xq-3d__hit"
                  style={{
                    left: `${spot.left}px`,
                    top: `${spot.top}px`,
                    width: `${spot.size}px`,
                    height: `${spot.size}px`,
                  }}
                  onClick={() => onSquareClick({ x, y })}
                  disabled={!interactive}
                  aria-label={`${SIDE_LABELS[piece.side]}${label}，第 ${x + 1} 列第 ${y + 1} 行${active ? '，已选中' : ''}${checked ? '，被将军' : ''}`}
                />
              );
            }),
          )}

          {interactive &&
            targets.map((move) => {
              const spot = positionOf(move.to.x, move.to.y);
              if (!spot) return null;
              const occupied = pieceAt(board, move.to.x, move.to.y);
              const targetLabel = occupied
                ? `吃子：${SIDE_LABELS[occupied.side]}${PIECE_LABELS[occupied.side][occupied.kind]}`
                : '落子';
              return (
                <button
                  key={`target-${move.to.x}-${move.to.y}`}
                  type="button"
                  className={cn('xq-3d__hit', 'xq-3d__hit--target')}
                  style={{
                    left: `${spot.left}px`,
                    top: `${spot.top}px`,
                    width: `${spot.size * 1.16}px`,
                    height: `${spot.size * 1.16}px`,
                  }}
                  onClick={() => onSquareClick(move.to)}
                  aria-label={`${targetLabel}，第 ${move.to.x + 1} 列第 ${move.to.y + 1} 行`}
                />
              );
            })}
        </div>
      )}
    </div>
  );
}
