/**
 * 棋盘里的毛笔字提示：终局题字、杀法提示、长将警告。
 *
 * 只有文字与水墨晕染，没有卡片、遮罩或按钮；整个元素 pointer-events: none，
 * 不会挡住棋盘点击。按钮仍在棋盘外的状态栏里。
 */
import { brushResultTitle, endReasonCaption } from '../status';
import type { GameEndReason, GameMode, GameStatus, Side, TacticalCue } from '../types';

const BRUSH_SIDE: Record<Side, string> = { red: '紅方', black: '黑方' };

function InkCalligraphy({
  variant,
  title,
  detail,
  seal,
  label,
}: {
  variant: 'result' | 'cue' | 'warning';
  title: string;
  detail: string;
  seal?: string;
  label?: string;
}) {
  return (
    <div
      className={`xq-brush xq-brush--${variant}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <span className="xq-brush__wash" aria-hidden="true" />
      <span className="xq-brush__line">
        <strong className="xq-brush__title">{title}</strong>
        {seal && (
          <span className="xq-brush__seal" aria-hidden="true">
            {seal}
          </span>
        )}
      </span>
      <span className="xq-brush__detail">{detail}</span>
    </div>
  );
}

export function BrushResult({
  status,
  mode,
  humanSide,
  reason,
  tactic,
}: {
  status: GameStatus;
  mode: GameMode;
  humanSide: Side;
  /** 在线对局优先用服务端记录的终局原因（认输、和棋协商等棋谱推不出来） */
  reason: GameEndReason | null;
  tactic: TacticalCue | null;
}) {
  const title = brushResultTitle(status, mode, humanSide);
  const detail =
    reason === 'checkmate' && tactic
      ? `${tactic.label} · ${tactic.detail}`
      : endReasonCaption(reason);
  const seal = status === 'draw' ? '和' : '勝';
  return (
    <div className="xq-brush-layer xq-brush-layer--result">
      <InkCalligraphy variant="result" title={title} detail={detail} seal={seal} />
    </div>
  );
}

export function BrushCue({ cue }: { cue: TacticalCue }) {
  return (
    <div className="xq-brush-layer xq-brush-layer--cue">
      <InkCalligraphy
        variant="cue"
        title={cue.label}
        detail={cue.detail}
        seal="妙"
        label={`棋局提示：${cue.label}，${cue.detail}`}
      />
    </div>
  );
}

export function BrushLongCheck({ side }: { side: Side }) {
  return (
    <div className="xq-brush-layer xq-brush-layer--warning">
      <InkCalligraphy
        variant="warning"
        title="長將"
        detail={`${BRUSH_SIDE[side]}違例 · 須變著`}
        label={`${BRUSH_SIDE[side]}长将违例，必须变着`}
      />
    </div>
  );
}
