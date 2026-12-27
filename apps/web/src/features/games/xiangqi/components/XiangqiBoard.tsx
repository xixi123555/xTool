/**
 * 平面棋盘视图：SVG 画线，棋子与可落子提示用绝对定位按钮叠在上面。
 * 选中棋子后由父组件传入 targets，空位画圆点、可吃子画红圈。
 * 棋子文字朝向各自的对弈者：红方正向，黑方转 180°，两方都面朝楚河汉界。
 * 走子时棋子从起点快速飞到落点；立体棋盘见 three/XiangqiScene。
 */
import { cn } from '../../../../shared/lib/cn';
import { PIECE_LABELS, pieceAt } from '../board';
import { flyStyle, spotStyle } from '../geometry';
import { BOARD_PX, CHECK_MARGIN, CHECK_WIDTH } from '../layout';
import { SIDE_LABELS } from '../types';
import type { Board, Move, Position, Side } from '../types';

interface XiangqiBoardProps {
  board: Board;
  selected: Position | null;
  targets: Move[];
  lastMove: Move | null;
  /** 本机「支招」推荐的一手：用金色箭头叠在上一步之上 */
  hint?: Move | null;
  checkSide: Side | null;
  interactive: boolean;
  onSquareClick: (position: Position) => void;
  /** 棋盘整体顺时针转了 90°（横向全屏） */
  rotated?: boolean;
}

const RIVER_LABELS = [
  { chars: ['楚', '河'], x: 150 },
  { chars: ['漢', '界'], x: 390 },
];
const RIVER_Y = CHECK_MARGIN + 4.5 * CHECK_WIDTH;
/** 棋子半径，与 CSS 里 .xq-piece 的 9.6% 宽度保持一致 */
const PIECE_RADIUS = (BOARD_PX.width * 0.096) / 2;

function center(position: Position) {
  return { x: CHECK_MARGIN + position.x * CHECK_WIDTH, y: CHECK_MARGIN + position.y * CHECK_WIDTH };
}

/** 上一步的走向：从起点画到落点棋子的外沿，短距离时自动收短 */
function LastMoveArrow({ move }: { move: Move }) {
  const from = center(move.from);
  const to = center(move.to);
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const ux = (to.x - from.x) / distance;
  const uy = (to.y - from.y) / distance;
  // 紧邻的一步没有空间从起点圆环外出发，直接从圆心画起
  const start = distance <= CHECK_WIDTH * 1.1 ? 0 : PIECE_RADIUS + 4;
  const end = Math.min(PIECE_RADIUS + 5, distance * 0.55);
  const tip = { x: to.x - ux * end, y: to.y - uy * end };
  const tail = { x: from.x + ux * start, y: from.y + uy * start };
  const head = Math.min(18, Math.max(9, (distance - start - end) * 0.6));
  const base = { x: tip.x - ux * head, y: tip.y - uy * head };
  const wing = head * 0.55;
  const points = [
    tip,
    { x: base.x - uy * wing, y: base.y + ux * wing },
    { x: base.x + uy * wing, y: base.y - ux * wing },
  ]
    .map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`)
    .join(' ');
  return (
    <g className="xq-arrow__shape">
      <line x1={tail.x} y1={tail.y} x2={base.x} y2={base.y} className="xq-arrow__halo" />
      <line x1={tail.x} y1={tail.y} x2={base.x} y2={base.y} className="xq-arrow__line" />
      <polygon points={points} className="xq-arrow__head" />
    </g>
  );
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

function BoardArt({ rotated }: { rotated: boolean }) {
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
      {RIVER_LABELS.map((label) =>
        rotated ? (
          // 棋盘转了 90° 后楚河汉界竖着走：每个字单独反向转回来，位置仍沿河界排列
          label.chars.map((char, index) => {
            const x = label.x + (index === 0 ? -17 : 17);
            return (
              <text
                key={char}
                x={x}
                y={RIVER_Y}
                textAnchor="middle"
                dominantBaseline="central"
                transform={`rotate(-90 ${x} ${RIVER_Y})`}
                className="xq-river xq-river--upright"
              >
                {char}
              </text>
            );
          })
        ) : (
          <text
            key={label.chars.join('')}
            x={label.x}
            y={RIVER_Y + 2}
            textAnchor="middle"
            className="xq-river"
          >
            {label.chars.join(' ')}
          </text>
        ),
      )}
    </svg>
  );
}

export function XiangqiBoard({
  board,
  selected,
  targets,
  lastMove,
  hint = null,
  checkSide,
  interactive,
  onSquareClick,
  rotated = false,
}: XiangqiBoardProps) {
  const selectedKey = selected ? `${selected.x},${selected.y}` : '';
  const lastToKey = lastMove ? `${lastMove.to.x},${lastMove.to.y}` : '';
  // key 随每一手变化，箭头与起点圆环的入场动画才会重新播放
  const lastMoveKey = lastMove
    ? `${lastMove.from.x},${lastMove.from.y}-${lastMove.to.x},${lastMove.to.y}`
    : '';

  return (
    <div className="xq-board relative w-full select-none" style={{ aspectRatio: '9 / 10' }}>
      <BoardArt rotated={rotated} />

      {lastMove && (
        <>
          <span
            key={`from-${lastMoveKey}`}
            className="xq-last xq-last--from"
            style={spotStyle(lastMove.from.x, lastMove.from.y)}
          />
          <span
            key={`to-${lastMoveKey}`}
            className="xq-last xq-last--to"
            style={spotStyle(lastMove.to.x, lastMove.to.y)}
          />
          <svg
            viewBox={`0 0 ${BOARD_PX.width} ${BOARD_PX.height}`}
            className="xq-arrow"
            aria-hidden="true"
          >
            <LastMoveArrow key={lastMoveKey} move={lastMove} />
          </svg>
        </>
      )}

      {hint && (
        <>
          <span
            className="xq-last xq-last--from xq-last--hint"
            style={spotStyle(hint.from.x, hint.from.y)}
          />
          <span
            className="xq-last xq-last--to xq-last--hint"
            style={spotStyle(hint.to.x, hint.to.y)}
          />
          <svg
            viewBox={`0 0 ${BOARD_PX.width} ${BOARD_PX.height}`}
            className="xq-arrow xq-arrow--hint"
            aria-hidden="true"
          >
            <LastMoveArrow
              key={`hint-${hint.from.x},${hint.from.y}-${hint.to.x},${hint.to.y}`}
              move={hint}
            />
          </svg>
        </>
      )}

      {board.map((row, y) =>
        row.map((piece, x) => {
          if (!piece) return null;
          const key = `${x},${y}`;
          const label = PIECE_LABELS[piece.side][piece.kind];
          const active = selectedKey === key;
          const checked = checkSide === piece.side && piece.kind === 'king';
          const moved = !active && lastToKey === key;
          return (
            <button
              key={`piece-${key}`}
              type="button"
              className={cn(
                'xq-piece',
                piece.side === 'black' && 'xq-piece--black',
                active && 'xq-piece--selected',
                checked && 'xq-piece--check',
                moved && 'xq-piece--moved',
              )}
              style={
                moved && lastMove
                  ? { ...spotStyle(x, y), ...flyStyle(lastMove.from, lastMove.to) }
                  : spotStyle(x, y)
              }
              onClick={() => onSquareClick({ x, y })}
              disabled={!interactive}
              aria-label={`${SIDE_LABELS[piece.side]}${label}，第 ${x + 1} 列第 ${y + 1} 行${active ? '，已选中' : ''}${checked ? '，被将军' : ''}`}
            >
              <span style={piece.side === 'black' ? { transform: 'rotate(180deg)' } : undefined}>
                {label}
              </span>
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
