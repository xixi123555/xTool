/**
 * 中国象棋对局面板：对局状态、对局设置与棋谱。
 *
 * 页面本身只留棋盘，这三块信息放进右侧抽屉；
 * 数据都来自 useXiangqiGame，面板不自己维护对局状态。
 */
import { Bot, RotateCcw, Sparkles, Undo2, Users } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { cn } from '../../../../shared/lib/cn';
import { Badge, SegmentedControl } from '../../../../shared/ui/Controls';
import { endReasonText, resultTitle, statusTone } from '../status';
import {
  DIFFICULTY_LABELS,
  MODE_LABELS,
  SIDE_LABELS,
  type Difficulty,
  type GameMode,
  type MoveRecord,
  type Side,
} from '../types';
import type { XiangqiGame } from '../useXiangqiGame';

interface XiangqiPanelProps {
  game: XiangqiGame;
  onRestart: () => void;
}

function HistoryCell({ record, isLast }: { record?: MoveRecord; isLast: boolean }) {
  if (!record) return <span className="px-1.5 text-xs text-subtle">—</span>;
  return (
    <span
      className={cn(
        'flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-sm',
        isLast && 'bg-accent-soft font-medium text-accent',
      )}
      title={record.reason ? `AI：${record.reason}` : record.notation}
    >
      <span className="truncate">{record.notation}</span>
      {record.source !== 'human' && (
        <Bot className="h-3 w-3 flex-shrink-0 opacity-50" aria-label="AI 落子" />
      )}
    </span>
  );
}

/** 设置项的一行：标签在左，开启/关闭在右 */
function ToggleRow({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-fg">{label}</span>
      <SegmentedControl<'on' | 'off'>
        size="sm"
        value={on ? 'on' : 'off'}
        options={[
          { value: 'on', label: '开启' },
          { value: 'off', label: '关闭' },
        ]}
        onChange={(value) => onChange(value === 'on')}
      />
    </div>
  );
}

/** 走子速度：0 最慢、100 最快，50 是原来的手感 */
function SpeedRow({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-fg">走子速度</span>
        <span className="text-xs tabular-nums text-subtle">{value}</span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label="走子速度"
        className="mt-2 w-full cursor-pointer accent-accent"
      />
    </div>
  );
}

export function XiangqiPanel({ game, onRestart }: XiangqiPanelProps) {
  const { snapshot, moves, thinking, aiStatus, aiNotice, mode, difficulty, humanSide } = game;
  const historyRef = useRef<HTMLDivElement>(null);

  // 新落子后把棋谱滚到底，最新一手始终可见
  useEffect(() => {
    const element = historyRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [moves.length]);

  const aiProvider = aiStatus?.provider ?? 'AI';
  const inCheck = snapshot.checkSide === snapshot.turn;
  const statusLabel =
    snapshot.status !== 'playing'
      ? resultTitle(snapshot.status, mode, humanSide)
      : thinking
        ? 'AI 正在思考'
        : inCheck
          ? '将军'
          : `${SIDE_LABELS[snapshot.turn]}行棋`;
  const statusDetail =
    snapshot.status !== 'playing'
      ? (endReasonText(snapshot.endReason) ?? `共 ${moves.length} 手`)
      : inCheck
        ? `${SIDE_LABELS[snapshot.turn]}需要应将`
        : `第 ${moves.length + 1} 手`;

  const historyRows = Array.from({ length: Math.ceil(moves.length / 2) }, (_, index) => ({
    number: index + 1,
    red: moves[index * 2],
    black: moves[index * 2 + 1],
  }));
  const lastIndex = moves.length - 1;
  const lastMoveRecord = lastIndex >= 0 ? moves[lastIndex] : undefined;

  return (
    <div className="divide-y divide-line">
      <section className="pb-5">
        <p className="section-title mb-3">对局状态</p>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-lg font-semibold text-fg">{statusLabel}</p>
            <p className="mt-1 text-xs text-subtle">{statusDetail}</p>
          </div>
          <Badge tone={statusTone(snapshot.status)}>
            {snapshot.status === 'playing' ? (thinking ? '思考中' : '进行中') : '已结束'}
          </Badge>
        </div>

        {aiNotice && (
          <p className="mt-3 rounded-xl bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
            {aiNotice}
          </p>
        )}

        {lastMoveRecord?.reason && (
          <p className="mt-3 rounded-xl bg-accent-soft px-3 py-2 text-xs leading-5 text-accent">
            AI：{lastMoveRecord.reason}
          </p>
        )}

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className="btn-secondary flex-1"
            onClick={game.undo}
            disabled={!game.canUndo}
          >
            <Undo2 className="h-4 w-4" />
            悔棋
          </button>
          <button type="button" className="btn-secondary flex-1" onClick={onRestart}>
            <RotateCcw className="h-4 w-4" />
            重开
          </button>
        </div>
      </section>

      <section className="py-5">
        <p className="section-title mb-3">对局设置</p>
        <div className="space-y-4">
          <div>
            <p className="label">对局模式</p>
            <SegmentedControl<GameMode>
              value={mode}
              className="flex w-full [&>button]:flex-1"
              options={[
                { value: 'pvp', label: MODE_LABELS.pvp },
                { value: 'ai', label: MODE_LABELS.ai },
              ]}
              onChange={(value) => void game.changeMode(value)}
            />
          </div>

          {mode === 'ai' && (
            <>
              <div>
                <p className="label">执子</p>
                <SegmentedControl<Side>
                  value={humanSide}
                  className="flex w-full [&>button]:flex-1"
                  options={[
                    { value: 'red', label: '执红先行' },
                    { value: 'black', label: '执黑后行' },
                  ]}
                  onChange={(value) => void game.changeHumanSide(value)}
                />
              </div>

              <div>
                <p className="label">难度</p>
                <SegmentedControl<Difficulty>
                  value={difficulty}
                  className="flex w-full [&>button]:flex-1"
                  options={(['low', 'medium', 'high'] as const).map((value) => ({
                    value,
                    label: DIFFICULTY_LABELS[value],
                  }))}
                  onChange={game.changeDifficulty}
                />
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-muted/60 px-3 py-2.5">
                <span className="flex items-center gap-2 text-sm text-fg">
                  <Sparkles className="h-4 w-4 text-accent" />
                  {aiStatus?.configured ? `${aiProvider} 大模型` : '大模型对手'}
                </span>
                {aiStatus === null ? (
                  <Badge>检测中</Badge>
                ) : (
                  <Badge tone={aiStatus.configured ? 'success' : 'warning'}>
                    {aiStatus.configured ? '已就绪' : '未配置'}
                  </Badge>
                )}
              </div>

              {aiStatus && !aiStatus.configured && (
                <p className="text-xs leading-5 text-subtle">
                  在「设置 → AI 服务密钥」添加中国象棋密钥后由大模型应战，未配置时由本地引擎代下。
                </p>
              )}
            </>
          )}

          {mode === 'pvp' && (
            <p className="flex items-center gap-2 rounded-xl border border-line bg-muted/60 px-3 py-2.5 text-sm text-fg">
              <Users className="h-4 w-4 text-accent" />
              红黑双方共用一块棋盘轮流落子
            </p>
          )}

          <ToggleRow label="立体棋盘" on={game.board3d} onChange={game.changeBoard3d} />
          {game.board3d && (
            <>
              <SpeedRow value={game.carrySpeed} onChange={game.changeCarrySpeed} />
              <ToggleRow
                label="每格用时相同"
                on={game.uniformStep}
                onChange={game.changeUniformStep}
              />
            </>
          )}

          <div className="space-y-3 border-t border-line pt-4">
            <ToggleRow label="走子音效" on={game.moveSound} onChange={game.changeMoveSound} />
            <ToggleRow label="语音提示" on={game.voiceCue} onChange={game.changeVoiceCue} />
            <ToggleRow label="背景音效" on={game.ambience} onChange={game.changeAmbience} />
          </div>
        </div>
      </section>

      <section className="pt-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="section-title">棋谱</p>
          <span className="text-xs text-subtle">{moves.length} 手</span>
        </div>
        {moves.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-subtle">
            还没有落子。
          </p>
        ) : (
          <div ref={historyRef} className="scrollbar-thin max-h-64 overflow-y-auto pr-1">
            <ol className="space-y-0.5">
              {historyRows.map((row) => (
                <li
                  key={row.number}
                  className="grid grid-cols-[1.75rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1"
                >
                  <span className="text-[11px] tabular-nums text-subtle">{row.number}.</span>
                  <HistoryCell record={row.red} isLast={lastIndex === (row.number - 1) * 2} />
                  <HistoryCell record={row.black} isLast={lastIndex === (row.number - 1) * 2 + 1} />
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>
    </div>
  );
}
