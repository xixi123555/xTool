/**
 * 中国象棋页面：左侧棋盘，右侧对局状态、设置与棋谱。
 */
import { Bot, Crown, RotateCcw, Sparkles, Undo2, Users } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { cn } from '../../../shared/lib/cn';
import { confirm } from '../../../shared/store/feedback';
import { Badge, SegmentedControl } from '../../../shared/ui/Controls';
import { Page, PageHeader, SectionCard } from '../../../shared/ui/Page';
import { XiangqiBoard } from './components/XiangqiBoard';
import {
  DIFFICULTY_LABELS,
  MODE_LABELS,
  SIDE_LABELS,
  type Difficulty,
  type GameMode,
  type GameStatus,
  type MoveRecord,
  type Side,
} from './types';
import { useXiangqiGame } from './useXiangqiGame';
import './xiangqi.css';

function resultTitle(status: GameStatus, mode: GameMode, humanSide: Side): string {
  if (status === 'draw') return '和棋';
  const winner: Side = status === 'red-win' ? 'red' : 'black';
  if (mode === 'ai') return winner === humanSide ? '你赢了' : 'AI 取胜';
  return winner === 'red' ? '红方胜' : '黑方胜';
}

function statusTone(status: GameStatus): 'accent' | 'success' | 'danger' {
  if (status === 'playing') return 'accent';
  if (status === 'draw') return 'accent';
  return 'success';
}

function PlayerTag({
  side,
  name,
  active,
  checked,
}: {
  side: Side;
  name: string;
  active: boolean;
  checked: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-full border px-2.5 py-1.5 transition',
        active
          ? 'border-accent/40 bg-accent-soft text-accent'
          : 'border-line bg-surface text-subtle',
      )}
    >
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full border text-[13px] font-bold',
          side === 'red'
            ? 'border-[#b0844c] bg-[#f7e3bd] text-[#a51c1c]'
            : 'border-[#9aa2ae] bg-[#eef0f3] text-[#1c2733]',
        )}
        aria-hidden="true"
      >
        {side === 'red' ? '帅' : '将'}
      </span>
      <span className="max-w-28 truncate text-xs font-medium">{name}</span>
      {checked && <span className="text-[10px] font-semibold text-danger">将军</span>}
    </div>
  );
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

export function XiangqiPage() {
  const game = useXiangqiGame();
  const {
    snapshot,
    moves,
    selected,
    targets,
    mode,
    difficulty,
    humanSide,
    thinking,
    aiStatus,
    aiNotice,
  } = game;
  const historyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = historyRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [moves.length]);

  const aiProvider = aiStatus?.provider ?? 'AI';
  const aiName = aiStatus?.configured ? aiProvider : '本地引擎';
  const redName = mode === 'ai' && humanSide === 'red' ? '你' : mode === 'ai' ? aiName : '红方';
  const blackName = mode === 'ai' && humanSide === 'black' ? '你' : mode === 'ai' ? aiName : '黑方';

  const inCheck = snapshot.checkSide === snapshot.turn;
  const statusText =
    snapshot.status !== 'playing'
      ? resultTitle(snapshot.status, mode, humanSide)
      : thinking
        ? '对手思考中'
        : inCheck
          ? `${SIDE_LABELS[snapshot.turn]}被将军`
          : `${SIDE_LABELS[snapshot.turn]}行棋`;

  const handleRestart = async () => {
    if (moves.length === 0) {
      game.restart();
      return;
    }
    const accepted = await confirm({
      title: '重新开始',
      message: '当前棋局会被清空。',
      confirmText: '重新开始',
    });
    if (accepted) game.restart();
  };

  const historyRows = Array.from({ length: Math.ceil(moves.length / 2) }, (_, index) => ({
    number: index + 1,
    red: moves[index * 2],
    black: moves[index * 2 + 1],
  }));

  const lastIndex = moves.length - 1;
  const lastMoveRecord = lastIndex >= 0 ? moves[lastIndex] : undefined;

  return (
    <Page className="max-w-7xl">
      <PageHeader title="中国象棋" description="双人对弈，或与 AI 过招。" />

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_350px]">
        <section className="card p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <PlayerTag
              side="red"
              name={redName}
              active={snapshot.status === 'playing' && snapshot.turn === 'red'}
              checked={snapshot.checkSide === 'red'}
            />
            <PlayerTag
              side="black"
              name={blackName}
              active={snapshot.status === 'playing' && snapshot.turn === 'black'}
              checked={snapshot.checkSide === 'black'}
            />
          </div>

          <div className="relative mx-auto w-full" style={{ maxWidth: 'min(560px, 62vh)' }}>
            <XiangqiBoard
              board={snapshot.board}
              selected={selected}
              targets={targets}
              lastMove={snapshot.lastMove}
              checkSide={snapshot.checkSide}
              interactive={game.interactive}
              onSquareClick={game.selectSquare}
            />

            {snapshot.status !== 'playing' && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[20px] bg-canvas/70 p-5 backdrop-blur-sm">
                <div className="w-full max-w-[280px] rounded-2xl border border-line bg-surface p-5 text-center shadow-pop">
                  <span
                    className={cn(
                      'mx-auto flex h-12 w-12 items-center justify-center rounded-full',
                      snapshot.status === 'draw'
                        ? 'bg-muted text-subtle'
                        : 'bg-accent-soft text-accent',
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
                    <button type="button" className="btn-primary flex-1" onClick={handleRestart}>
                      再来一局
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="mt-3 flex min-h-5 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-subtle">
            <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5">
              {thinking && (
                <span className="xq-thinking-dots text-accent" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </span>
              )}
              {statusText}
            </span>
            <span className="text-line" aria-hidden="true">
              ·
            </span>
            <span>
              {selected
                ? targets.length > 0
                  ? `可选 ${targets.length} 个落点`
                  : '该棋子暂无合法落点'
                : '点选棋子查看可落子位置'}
            </span>
          </div>
        </section>

        <div className="space-y-4">
          <SectionCard title="对局状态">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-lg font-semibold text-fg">
                  {snapshot.status !== 'playing'
                    ? resultTitle(snapshot.status, mode, humanSide)
                    : thinking
                      ? 'AI 正在思考'
                      : inCheck
                        ? '将军'
                        : `${SIDE_LABELS[snapshot.turn]}行棋`}
                </p>
                <p className="mt-1 text-xs text-subtle">
                  {snapshot.status !== 'playing'
                    ? `共 ${moves.length} 手`
                    : inCheck
                      ? `${SIDE_LABELS[snapshot.turn]}需要应将`
                      : `第 ${moves.length + 1} 手`}
                </p>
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
              <button type="button" className="btn-secondary flex-1" onClick={handleRestart}>
                <RotateCcw className="h-4 w-4" />
                重开
              </button>
            </div>
          </SectionCard>

          <SectionCard title="对局设置">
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
                      在「设置 → AI
                      服务密钥」添加中国象棋密钥后由大模型应战，未配置时由本地引擎代下。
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
            </div>
          </SectionCard>

          <SectionCard
            title="棋谱"
            actions={<span className="text-xs text-subtle">{moves.length} 手</span>}
          >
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
                      <HistoryCell
                        record={row.black}
                        isLast={lastIndex === (row.number - 1) * 2 + 1}
                      />
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </Page>
  );
}
