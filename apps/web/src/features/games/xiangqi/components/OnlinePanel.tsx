/**
 * 在线对局面板：房间码与邀请链接、双方状态、棋谱与在线专属动作。
 *
 * 走子由棋盘完成，这里只放「等待对方」「同意悔棋」这类必须显式确认的操作。
 */
import { Check, Copy, LogOut, RotateCcw, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { confirm } from '../../../../shared/store/feedback';

import { Badge, SegmentedControl } from '../../../../shared/ui/Controls';
import type { OnlineGame } from '../online/useOnlineXiangqi';
import { SIDE_LABELS, type MoveRecord } from '../types';

interface OnlinePanelProps {
  game: OnlineGame;
  onLeave: () => void;
}

function HistoryRow({ index, record }: { index: number; record?: MoveRecord }) {
  if (!record) return <span className="px-1.5 text-xs text-subtle">—</span>;
  return (
    <span className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-sm">
      <span className="text-[11px] tabular-nums text-subtle">{index}.</span>
      <span className="truncate">{record.notation}</span>
    </span>
  );
}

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

export function OnlinePanel({ game, onLeave }: OnlinePanelProps) {
  const { view, mySide } = game;
  const [copied, setCopied] = useState(false);
  if (!view) return null;

  const roomUrl = `${window.location.origin}/games/xiangqi/online?room=${view.roomCode}`;
  const history = view.moves;
  const opponentSide = mySide === 'red' ? 'black' : 'red';
  const undoByOpponent = view.undoRequest === opponentSide;
  const undoByMe = view.undoRequest === mySide;
  const drawByOpponent = view.drawOffer === opponentSide;
  const drawByMe = view.drawOffer === mySide;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="divide-y divide-line">
      <section className="pb-5">
        <p className="section-title mb-3">房间</p>
        <div className="flex items-center gap-2">
          <span className="rounded-xl bg-muted px-3 py-2 font-mono text-lg tracking-[0.3em] text-fg">
            {view.roomCode}
          </span>
          <button
            type="button"
            className="btn-secondary h-9 px-3 text-xs"
            onClick={() => void copy()}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? '已复制' : '邀请链接'}
          </button>
        </div>
        <p className="mt-2 text-xs leading-5 text-subtle">
          把房间码或邀请链接发给对手，对方进来就开局；你执
          {SIDE_LABELS[mySide]}。
        </p>

        <div className="mt-4 space-y-2">
          {(['red', 'black'] as const).map((side) => {
            const player = view.players[side];
            const online = view.online[side];
            return (
              <div
                key={side}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-muted/60 px-3 py-2"
              >
                <span className="flex items-center gap-2 text-sm text-fg">
                  {SIDE_LABELS[side]}
                  {player ? `：${side === mySide ? '你' : player.name}` : '：等对手'}
                </span>
                {player ? (
                  <Badge tone={online ? 'success' : 'warning'}>{online ? '在线' : '掉线'}</Badge>
                ) : (
                  <Badge>等对手</Badge>
                )}
              </div>
            );
          })}
        </div>

        {view.status === 'playing' ? (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={game.requestUndo}
              disabled={game.busy || view.moves.length === 0 || view.undoRequest !== null}
            >
              <Undo2 className="h-4 w-4" />
              悔棋
            </button>
            <button
              type="button"
              className="btn-secondary flex-1"
              onClick={game.offerDraw}
              disabled={game.busy || view.drawOffer !== null}
            >
              和棋
            </button>
            <button
              type="button"
              className="btn-secondary flex-1 text-danger"
              onClick={() => {
                void confirm({
                  title: '认输',
                  message: '认输后这一局就结束了。',
                  confirmText: '认输',
                }).then((accepted) => {
                  if (accepted) game.resign();
                });
              }}
              disabled={game.busy}
            >
              认输
            </button>
          </div>
        ) : (
          <div className="mt-4 flex gap-2">
            {/* 没有对手时无从重开，只留返回大厅 */}
            {view.players.black && (
              <button
                type="button"
                className="btn-primary flex-1"
                onClick={game.rematch}
                disabled={game.busy}
              >
                <RotateCcw className="h-4 w-4" />
                再来一局
              </button>
            )}
            <button type="button" className="btn-secondary flex-1" onClick={onLeave}>
              <LogOut className="h-4 w-4" />
              返回大厅
            </button>
          </div>
        )}

        {(undoByOpponent || drawByOpponent) && (
          <div className="mt-4 rounded-xl border border-line bg-accent-soft/70 px-3 py-2.5">
            <p className="text-xs leading-5 text-accent">
              对方{undoByOpponent ? '请求悔棋' : '请求和棋'}，等你答复。
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                className="btn-primary h-8 flex-1 text-xs"
                onClick={() => (undoByOpponent ? game.answerUndo(true) : game.answerDraw(true))}
                disabled={game.busy}
              >
                同意
              </button>
              <button
                type="button"
                className="btn-secondary h-8 flex-1 text-xs"
                onClick={() => (undoByOpponent ? game.answerUndo(false) : game.answerDraw(false))}
                disabled={game.busy}
              >
                拒绝
              </button>
            </div>
          </div>
        )}

        {(undoByMe || drawByMe) && (
          <p className="mt-4 rounded-xl bg-muted px-3 py-2 text-xs leading-5 text-subtle">
            已{undoByMe ? '请求悔棋' : '提和'}，等对方答复。
          </p>
        )}
      </section>

      <section className="py-5">
        <p className="section-title mb-3">棋盘与声音</p>
        <div className="space-y-3">
          <ToggleRow label="立体棋盘" on={game.board3d} onChange={game.changeBoard3d} />
          {game.board3d && (
            <div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-fg">走子速度</span>
                <span className="text-xs tabular-nums text-subtle">{game.carrySpeed}</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={game.carrySpeed}
                onChange={(event) => game.changeCarrySpeed(Number(event.target.value))}
                aria-label="走子速度"
                className="mt-2 w-full cursor-pointer accent-accent"
              />
            </div>
          )}
          {game.board3d && (
            <ToggleRow
              label="每格用时相同"
              on={game.uniformStep}
              onChange={game.changeUniformStep}
            />
          )}
          <ToggleRow label="走子音效" on={game.moveSound} onChange={game.changeMoveSound} />
          <ToggleRow label="语音提示" on={game.voiceCue} onChange={game.changeVoiceCue} />
        </div>
      </section>

      <section className="pt-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="section-title">棋谱</p>
          <span className="text-xs text-subtle">{history.length} 手</span>
        </div>
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-subtle">
            还没有落子。
          </p>
        ) : (
          <ol className="scrollbar-thin max-h-64 space-y-0.5 overflow-y-auto pr-1">
            {Array.from({ length: Math.ceil(history.length / 2) }, (_, index) => (
              <li
                key={index}
                className="grid grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-1"
              >
                <span className="text-[11px] tabular-nums text-subtle">{index + 1}.</span>
                <HistoryRow index={index * 2 + 1} record={history[index * 2]} />
                <HistoryRow index={index * 2 + 2} record={history[index * 2 + 1]} />
              </li>
            ))}
          </ol>
        )}
        <button type="button" className="btn-secondary mt-4 w-full" onClick={onLeave}>
          <LogOut className="h-4 w-4" />
          离开房间
        </button>
      </section>
    </div>
  );
}
