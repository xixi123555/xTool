/**
 * 中国象棋页面：整页只放一块棋盘，对局状态、设置与棋谱收进右侧抽屉。
 */
import { Crown, Settings2 } from 'lucide-react';
import { useCallback, useState } from 'react';

import { cn } from '../../../shared/lib/cn';
import { confirm } from '../../../shared/store/feedback';
import { Drawer } from '../../../shared/ui/Overlay';
import { Page, PageHeader } from '../../../shared/ui/Page';
import { XiangqiBoard } from './components/XiangqiBoard';
import { XiangqiPanel } from './components/XiangqiPanel';
import { resultTitle } from './status';
import { SIDE_LABELS, type Side } from './types';
import { useXiangqiGame } from './useXiangqiGame';
import './xiangqi.css';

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

export function XiangqiPage() {
  const game = useXiangqiGame();
  const { snapshot, moves, selected, targets, mode, humanSide, thinking, aiStatus } = game;
  const [panelOpen, setPanelOpen] = useState(false);
  const closePanel = useCallback(() => setPanelOpen(false), []);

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

  return (
    <Page>
      <div className="mx-auto w-full max-w-[640px]">
        <PageHeader
          title="中国象棋"
          description="双人对弈，或与 AI 过招。"
          actions={
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setPanelOpen(true)}
              aria-haspopup="dialog"
            >
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              对局设置
            </button>
          }
        />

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

          <div className="relative mx-auto w-full" style={{ maxWidth: 'min(600px, 62vh)' }}>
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

        <Drawer open={panelOpen} onClose={closePanel} title="对局">
          <XiangqiPanel game={game} onRestart={handleRestart} />
        </Drawer>
      </div>
    </Page>
  );
}
