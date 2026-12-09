/**
 * 棋盘视图：SVG 画线，棋子与可落子提示用绝对定位按钮叠在上面。
 * 选中棋子后由父组件传入 targets，空位画圆点、可吃子画红圈。
 */
import type { CSSProperties } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { PIECE_LABELS, pieceAt } from '../board';
import { BOARD_PX, CHECK_MARGIN, CHECK_WIDTH } from '../layout';
import { SIDE_LABELS } from '../types';
import type { Board, Move, Position, Side } from '../types';

interface XiangqiBoardProps {
  board: Board;
  selected: Position | null;
  targets: Move[];
  lastMove: Move | null;
  checkSide: Side | null;
  interactive: boolean;
  onSquareClick: (position: Position) => void;
}

const RIVER_LABELS = [
  { text: '楚 河', x: 150 },
  { text: '漢 界', x: 390 },
];

/** 棋子与标记用百分比定位，棋盘缩放时自动跟随 */
function spotStyle(x: number, y: number): CSSProperties {
  return {
    left: `${((CHECK_MARGIN + x * CHECK_WIDTH) / BOARD_PX.width) * 100}%`,
    top: `${((CHECK_MARGIN + y * CHECK_WIDTH) / BOARD_PX.height) * 100}%`,
  };
}

function PositionMark({ x, y }: { x: number; y: number }) {
  const cx = CHECK_MARGIN + x * CHECK_WIDTH;
  const cy = CHECK_MARGIN + y * CHECK_WIDTH;
  const gap = 4;
  const length = 10;
  const sidesX = x === 0 ? [1] : x === 8 ? [-1] : [1, -1];
  const paths = sidesX.flatMap((sx) =>
    [1, -1].map(
      (sy) =>
        `M${cx + sx * gap} ${cy + sy * (gap + length)} V${cy + sy * gap} H${cx + sx * (gap + length)}`,
    ),
  );
  return <path d={paths.join(' ')} className="xq-mark" />;
}

function BoardArt() {
  const left = CHECK_MARGIN;
  const right = CHECK_MARGIN + 8 * CHECK_WIDTH;
  const top = CHECK_MARGIN;
  const bottom = CHECK_MARGIN + 9 * CHECK_WIDTH;

  const horizontals = Array.from({ length: 10 }, (_, y) => {
    const cy = CHECK_MARGIN + y * CHECK_WIDTH;
    return <line key={`h-${y}`} x1={left} y1={cy} x2={right} y2={cy} />;
  });

  const verticals = Array.from({ length: 9 }, (_, x) => {
    const cx = CHECK_MARGIN + x * CHECK_WIDTH;
    const edge = x === 0 || x === 8;
    // 中间七条纵线在楚河汉界处断开，边线贯通
    return (
      <g key={`v-${x}`}>
        <line x1={cx} y1={top} x2={cx} y2={edge ? bottom : top + 4 * CHECK_WIDTH} />
        {!edge && <line x1={cx} y1={top + 5 * CHECK_WIDTH} x2={cx} y2={bottom} />}
      </g>
    );
  });

  const marks: Array<[number, number]> = [
    [1, 2],
    [7, 2],
    [0, 3],
    [2, 3],
    [4, 3],
    [6, 3],
    [8, 3],
    [1, 7],
    [7, 7],
    [0, 6],
    [2, 6],
    [4, 6],
    [6, 6],
    [8, 6],
  ];

  return (
    <svg viewBox={`0 0 ${BOARD_PX.width} ${BOARD_PX.height}`} className="xq-art" aria-hidden="true">
      <rect
        x={CHECK_MARGIN - 12}
        y={CHECK_MARGIN - 12}
        width={8 * CHECK_WIDTH + 24}
        height={9 * CHECK_WIDTH + 24}
        rx={6}
        className="xq-frame"
      />
      <rect
        x={CHECK_MARGIN - 6}
        y={CHECK_MARGIN - 6}
        width={8 * CHECK_WIDTH + 12}
        height={9 * CHECK_WIDTH + 12}
        rx={3}
        className="xq-frame-inner"
      />
      <g className="xq-grid">
        {horizontals}
        {verticals}
        <line
          x1={CHECK_MARGIN + 3 * CHECK_WIDTH}
          y1={CHECK_MARGIN}
          x2={CHECK_MARGIN + 5 * CHECK_WIDTH}
          y2={CHECK_MARGIN + 2 * CHECK_WIDTH}
        />
        <line
          x1={CHECK_MARGIN + 5 * CHECK_WIDTH}
          y1={CHECK_MARGIN}
          x2={CHECK_MARGIN + 3 * CHECK_WIDTH}
          y2={CHECK_MARGIN + 2 * CHECK_WIDTH}
        />
        <line
          x1={CHECK_MARGIN + 3 * CHECK_WIDTH}
          y1={CHECK_MARGIN + 7 * CHECK_WIDTH}
          x2={CHECK_MARGIN + 5 * CHECK_WIDTH}
          y2={CHECK_MARGIN + 9 * CHECK_WIDTH}
        />
        <line
          x1={CHECK_MARGIN + 5 * CHECK_WIDTH}
          y1={CHECK_MARGIN + 7 * CHECK_WIDTH}
          x2={CHECK_MARGIN + 3 * CHECK_WIDTH}
          y2={CHECK_MARGIN + 9 * CHECK_WIDTH}
        />
      </g>
      <g className="xq-marks">
        {marks.map(([x, y]) => (
          <PositionMark key={`${x},${y}`} x={x} y={y} />
        ))}
      </g>
      {RIVER_LABELS.map((label) => (
        <text
          key={label.text}
          x={label.x}
          y={CHECK_MARGIN + 4.5 * CHECK_WIDTH + 2}
          textAnchor="middle"
          className="xq-river"
        >
          {label.text}
        </text>
      ))}
    </svg>
  );
}

export function XiangqiBoard({
  board,
  selected,
  targets,
  lastMove,
  checkSide,
  interactive,
  onSquareClick,
}: XiangqiBoardProps) {
  const selectedKey = selected ? `${selected.x},${selected.y}` : '';
  const lastToKey = lastMove ? `${lastMove.to.x},${lastMove.to.y}` : '';

  return (
    <div className="xq-board relative w-full select-none" style={{ aspectRatio: '9 / 10' }}>
      <BoardArt />

      {lastMove && (
        <>
          <span
            className="xq-last xq-last--from"
            style={spotStyle(lastMove.from.x, lastMove.from.y)}
          />
          <span className="xq-last xq-last--to" style={spotStyle(lastMove.to.x, lastMove.to.y)} />
        </>
      )}

      {board.map((row, y) =>
        row.map((piece, x) => {
          if (!piece) return null;
          const key = `${x},${y}`;
          const label = PIECE_LABELS[piece.side][piece.kind];
          const active = selectedKey === key;
          const checked = checkSide === piece.side && piece.kind === 'king';
          return (
            <button
              key={`piece-${key}`}
              type="button"
              className={cn(
                'xq-piece',
                piece.side === 'black' && 'xq-piece--black',
                active && 'xq-piece--selected',
                checked && 'xq-piece--check',
                !active && lastToKey === key && 'xq-piece--moved',
              )}
              style={spotStyle(x, y)}
              onClick={() => onSquareClick({ x, y })}
              disabled={!interactive}
              aria-label={`${SIDE_LABELS[piece.side]}${label}，第 ${x + 1} 列第 ${y + 1} 行${active ? '，已选中' : ''}${checked ? '，被将军' : ''}`}
            >
              <span>{label}</span>
            </button>
          );
        }),
      )}

      {interactive &&
        targets.map((move) => {
          const occupied = pieceAt(board, move.to.x, move.to.y);
          const targetLabel = occupied
            ? `吃子：${SIDE_LABELS[occupied.side]}${PIECE_LABELS[occupied.side][occupied.kind]}`
            : '落子';
          return (
            <button
              key={`target-${move.to.x}-${move.to.y}`}
              type="button"
              className={cn('xq-target', occupied ? 'xq-target--capture' : 'xq-target--empty')}
              style={spotStyle(move.to.x, move.to.y)}
              onClick={() => onSquareClick(move.to)}
              aria-label={`${targetLabel}，第 ${move.to.x + 1} 列第 ${move.to.y + 1} 行`}
            >
              {!occupied && <span className="xq-target__dot" />}
            </button>
          );
        })}
    </div>
  );
}
