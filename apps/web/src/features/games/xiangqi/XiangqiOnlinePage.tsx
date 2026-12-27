/**
 * 在线对弈页面：大厅（建房 / 输房码）与对局两态。
 *
 * 对局态复用本地的棋盘、战果、外套与全屏布局，差异都在 useOnlineXiangqi 里；
 * 邀请链接形如 /games/xiangqi/online?room=ABC123，点开即进房。
 */
import { Copy, Loader2, Maximize2, Play, Settings2, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';

import { confirm } from '../../../shared/store/feedback';
import { Drawer } from '../../../shared/ui/Overlay';
import { Page, PageHeader } from '../../../shared/ui/Page';
import { useCapturedTrays } from './captureFlight';
import { CaptureFlight } from './components/CaptureFlight';
import { CapturedTray } from './components/CapturedTray';
import { FullscreenStage } from './components/FullscreenStage';
import { OnlinePanel } from './components/OnlinePanel';
import { PlayerTag } from './components/PlayerTag';
import { BoardView } from './components/BoardView';
import { fetchMyMatches, type OnlineMatchSummary } from './online/api';
import { useOnlineXiangqi } from './online/useOnlineXiangqi';
import { playerNamesOf } from './online/labels';
import { endReasonText } from './status';
import { SIDE_LABELS, type Side } from './types';
import type { MatchView } from '@xtool/shared';
import { useFullscreen } from './useFullscreen';

const PAGE_FRAME_3D = {
  width: '100%',
  maxWidth: 'min(640px, calc(62vh * 1.15))',
  aspectRatio: '1.15',
} as const;
const PAGE_FRAME_2D = {
  width: '100%',
  maxWidth: 'min(600px, calc(62vh - 56px))',
  aspectRatio: '9 / 10',
} as const;
const TRAY_PIECE = 28;

/** 状态行文案：全屏和页面共用一套判断，谁先谁后都不含糊 */
function onlineStatusText(args: {
  view: MatchView;
  mySide: Side;
  isMember: boolean;
  connected: boolean;
  turn: Side;
  withRoom: boolean;
}): string {
  const { view, mySide, isMember, connected, turn, withRoom } = args;
  if (!connected) return '连接已断开，正在重连…';
  if (!isMember) return '你现在不是这局的棋手';
  const opponent = mySide === 'red' ? 'black' : 'red';
  if (!view.players[opponent]) {
    return withRoom ? `等对手进房 · 房间码 ${view.roomCode}` : '等对手进房';
  }
  if (view.status === 'draw') return '和棋';
  if (view.status === 'red-win' || view.status === 'black-win') {
    return (view.status === 'red-win' ? 'red' : 'black') === mySide ? '你赢了' : '对方赢了';
  }
  return turn === mySide ? '轮到你走' : '等对方走';
}

/** 终局说明：站在当前玩家视角，把服务端/规则层的终局原因说成一句人话 */
function endNote(view: MatchView, mySide: Side): string {
  const opponent = mySide === 'red' ? 'black' : 'red';
  const won = view.status === `${mySide}-win`;
  switch (view.endReason) {
    case 'resign':
      return won ? '对方认输。' : '你认输了。';
    case 'draw-agreed':
      return '双方同意和棋。';
    case 'abandoned':
      return won ? '对方掉线，判你赢。' : '掉线太久，这一局判负。';
    case 'checkmate':
      return won ? '将死，你赢了。' : `被将死，${SIDE_LABELS[opponent]}赢了。`;
    case 'stalemate':
      return won ? '困毙，你赢了。' : `被困毙，${SIDE_LABELS[opponent]}赢了。`;
    case 'long-check':
      return won ? '对方长将违例，判你赢。' : '你长将违例，这一局判负。';
    case 'repetition':
      return '循环不变，本局作和。';
    case 'no-capture':
      return '六十回合无吃子，本局作和。';
    case 'insufficient':
      return '双方无进攻子力，本局作和。';
    default:
      return endReasonText(view.endReason) ?? '对局结束，点「再来一局」在这个房间重开。';
  }
}

/** 复制邀请链接；成功与否都返回，交给调用方做「已复制」反馈 */
async function copyInvite(roomCode: string): Promise<boolean> {
  const link = `${window.location.origin}/games/xiangqi/online?room=${roomCode}`;
  try {
    await navigator.clipboard?.writeText(link);
    return true;
  } catch {
    return false;
  }
}

function readQuery(key: string): string {
  return new URLSearchParams(window.location.search).get(key) ?? '';
}

function clearQuery(key: string): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(key)) return;
  url.searchParams.delete(key);
  window.history.replaceState(null, '', url.toString());
}

export function XiangqiOnlinePage() {
  const navigate = useNavigate();
  const initialMatchId = useMemo(() => readQuery('match') || undefined, []);
  const inviteRoom = useMemo(() => readQuery('room'), []);
  const game = useOnlineXiangqi(initialMatchId);
  const { snapshot, view, mySide, moves } = game;
  const [panelOpen, setPanelOpen] = useState(false);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const { fullscreen, toggle } = useFullscreen(panelOpen);
  const [roomCode, setRoomCode] = useState('');
  const [invited, setInvited] = useState(false);
  const [lobbyMatches, setLobbyMatches] = useState<OnlineMatchSummary[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const captured = useCapturedTrays(moves, game.carrying);
  const playing = snapshot.status === 'playing';
  const names = playerNamesOf(view, mySide);
  // 执黑时整盘翻过来：自己的棋子在下方，对手在对面
  const flipped = mySide === 'black';
  const topSide: Side = flipped ? 'red' : 'black';
  const bottomSide: Side = flipped ? 'black' : 'red';
  const lastRecord = moves.at(-1);
  const opponentSide = mySide === 'red' ? 'black' : 'red';
  const opponentOnline = view?.online[opponentSide] ?? false;

  const hint = !view
    ? ''
    : !view.players[opponentSide]
      ? '把房间码发给对手，等他进来'
      : game.selected
        ? game.targets.length > 0
          ? `可选 ${game.targets.length} 个落点`
          : '该棋子暂无合法落点'
        : lastRecord
          ? `上一步 ${SIDE_LABELS[lastRecord.side]} ${lastRecord.notation}${
              game.tactic ? ` · ${game.tactic.label}` : ''
            }`
          : '点选棋子开始对局';

  // 邀请链接进来：等连上服务器后自动用房间码进房
  useEffect(() => {
    if (!inviteRoom || !game.connected || view || game.busy) return;
    void game.joinMatch(inviteRoom).finally(() => clearQuery('room'));
  }, [game, inviteRoom, view]);

  // 回到大厅时刷新「进行中的对局」
  useEffect(() => {
    if (view) return;
    let cancelled = false;
    setRefreshing(true);
    void fetchMyMatches()
      .then((list) => {
        if (!cancelled) setLobbyMatches(list);
      })
      .catch(() => {
        if (!cancelled) setLobbyMatches([]);
      })
      .finally(() => {
        if (!cancelled) setRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view]);

  const handleResign = async () => {
    const accepted = await confirm({
      title: '认输',
      message: '认输后这一局就结束了。',
      confirmText: '认输',
    });
    if (accepted) game.resign();
  };

  const handleLeave = () => {
    game.leaveMatch();
    setPanelOpen(false);
  };

  const headerActions = (
    <>
      <button type="button" className="btn-secondary" onClick={toggle}>
        <Maximize2 className="h-4 w-4" aria-hidden="true" />
        全屏
      </button>
      <button
        type="button"
        className="btn-secondary"
        onClick={() => setPanelOpen(true)}
        aria-haspopup="dialog"
      >
        <Settings2 className="h-4 w-4" aria-hidden="true" />
        对局设置
      </button>
    </>
  );

  // ── 大厅 ─────────────────────────────────────────────
  if (!view) {
    return (
      <>
        <Page>
          <div className="mx-auto w-full max-w-[640px]">
            <PageHeader
              title="在线对弈"
              description="建个房间，把房间码发给对手就能开始。"
              actions={
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => navigate('/games/xiangqi')}
                >
                  本机对弈
                </button>
              }
            />

            <section className="card space-y-5 p-5">
              {game.notice && (
                <div className="flex items-start justify-between gap-3 rounded-xl bg-warning-soft px-3 py-2 text-xs leading-5 text-warning">
                  <span>{game.notice}</span>
                  <button type="button" onClick={game.clearNotice} aria-label="关闭提示">
                    ✕
                  </button>
                </div>
              )}

              <div>
                <p className="section-title mb-3">开一局</p>
                <button
                  type="button"
                  className="btn-primary w-full"
                  onClick={() => void game.createMatch()}
                  disabled={!game.connected || game.busy}
                >
                  {game.busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  创建房间
                </button>
                <p className="mt-2 text-xs leading-5 text-subtle">
                  {game.connected ? '建好后把房间码发给朋友。' : '正在连接服务器…'}
                </p>
              </div>

              <div className="border-t border-line pt-4">
                <p className="section-title mb-3">加入房间</p>
                <div className="flex gap-2">
                  <input
                    className="field flex-1 font-mono uppercase tracking-[0.2em]"
                    id="xiangqi-room-code"
                    placeholder="房间码"
                    maxLength={6}
                    value={roomCode}
                    onChange={(event) => setRoomCode(event.target.value.toUpperCase())}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void game.joinMatch(roomCode);
                    }}
                  />
                  <button
                    type="button"
                    className="btn-secondary px-4"
                    onClick={() => void game.joinMatch(roomCode)}
                    disabled={!roomCode.trim() || !game.connected || game.busy}
                  >
                    加入
                  </button>
                </div>
              </div>

              <div className="border-t border-line pt-4">
                <p className="section-title mb-3">进行中的对局</p>
                {refreshing ? (
                  <p className="text-xs text-subtle">读取中…</p>
                ) : lobbyMatches.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-subtle">
                    还没有对局，先建一个房间。
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {lobbyMatches.map((match) => (
                      <li
                        key={match.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2"
                      >
                        <span className="min-w-0 text-sm text-fg">
                          <span className="font-mono tracking-[0.2em]">{match.roomCode}</span>
                          <span className="ml-2 text-xs text-subtle">
                            {match.status === 'waiting'
                              ? '等对手'
                              : match.status === 'playing'
                                ? `${match.moveCount} 手`
                                : '已结束'}
                          </span>
                        </span>
                        {match.status === 'waiting' || match.status === 'playing' ? (
                          <button
                            type="button"
                            className="btn-secondary h-8 px-3 text-xs"
                            onClick={() => {
                              window.history.replaceState(
                                null,
                                '',
                                `${window.location.pathname}?match=${match.id}`,
                              );
                              window.location.reload();
                            }}
                          >
                            继续
                          </button>
                        ) : (
                          <span className="text-xs text-subtle">
                            {match.endReason === 'abandoned' ? '掉线判负' : '已结束'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </Page>
        <CaptureFlight />
      </>
    );
  }

  // ── 对局 ─────────────────────────────────────────────
  return (
    <>
      {fullscreen ? (
        createPortal(
          <FullscreenStage
            game={game}
            onExit={toggle}
            onOpenPanel={() => setPanelOpen(true)}
            onRestart={game.rematch}
            flipped={flipped}
            names={names}
            endReason={view.endReason}
            statusText={onlineStatusText({
              view,
              mySide,
              isMember: game.isMember,
              connected: game.connected,
              turn: snapshot.turn,
              withRoom: true,
            })}
            actions={
              !view.players[opponentSide] ? (
                <button
                  type="button"
                  className="btn-secondary px-2.5 sm:px-4"
                  onClick={() => {
                    void copyInvite(view.roomCode).then((ok) => {
                      if (!ok) return;
                      setInvited(true);
                      window.setTimeout(() => setInvited(false), 1600);
                    });
                  }}
                  aria-label="邀请对手"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">{invited ? '已复制' : '邀请'}</span>
                </button>
              ) : null
            }
          />,
          document.body,
        )
      ) : (
        <Page>
          <div className="mx-auto w-full max-w-[640px]">
            <PageHeader
              title="在线对弈"
              description={`房间 ${view.roomCode} · 你执${SIDE_LABELS[mySide]}`}
              actions={
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      void copyInvite(view.roomCode).then((ok) => {
                        if (!ok) return;
                        setInvited(true);
                        window.setTimeout(() => setInvited(false), 1600);
                      });
                    }}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    邀请
                  </button>
                  {headerActions}
                </>
              }
            />

            <section className="card p-3 sm:p-4">
              <div className="mb-3 flex min-w-0 items-center gap-2">
                <PlayerTag
                  side={topSide}
                  name={names[topSide]}
                  active={playing && snapshot.turn === topSide}
                  checked={snapshot.checkSide === topSide}
                />
                <CapturedTray
                  owner={topSide}
                  pieces={captured[topSide].pieces}
                  pendingIndex={captured[topSide].pendingIndex}
                  pieceSize={TRAY_PIECE}
                />
              </div>

              <BoardView
                game={game}
                frameStyle={game.board3d ? PAGE_FRAME_3D : PAGE_FRAME_2D}
                flipped={flipped}
                endReason={view.endReason}
              />

              <div className="mt-3 flex min-w-0 items-center gap-2">
                <PlayerTag
                  side={bottomSide}
                  name={names[bottomSide]}
                  active={playing && snapshot.turn === bottomSide}
                  checked={snapshot.checkSide === bottomSide}
                />
                <CapturedTray
                  owner={bottomSide}
                  pieces={captured[bottomSide].pieces}
                  pendingIndex={captured[bottomSide].pendingIndex}
                  pieceSize={TRAY_PIECE}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-subtle">
                <span role="status" aria-live="polite">
                  {onlineStatusText({
                    view,
                    mySide,
                    isMember: game.isMember,
                    connected: game.connected,
                    turn: snapshot.turn,
                    withRoom: false,
                  })}
                </span>
                {view.players[opponentSide] && !opponentOnline && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-warning">对方掉线，等他回来</span>
                  </>
                )}
                {hint && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{hint}</span>
                  </>
                )}
                {view.status !== 'playing' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{endNote(view, mySide)}</span>
                  </>
                )}
              </div>

              <div className="mt-3 flex items-center justify-center gap-2">
                {view.status !== 'playing' && view.players.black && (
                  <button
                    type="button"
                    className="btn-primary h-8 px-3 text-xs"
                    onClick={game.rematch}
                    disabled={game.busy}
                  >
                    再来一局
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary h-8 px-3 text-xs"
                  onClick={() => setPanelOpen(true)}
                  disabled={!view.players[opponentSide]}
                >
                  <Users className="h-3.5 w-3.5" aria-hidden="true" />
                  {view.status === 'playing' ? '悔棋 / 和棋 / 认输' : '对局面板'}
                </button>
                {view.status === 'playing' && (
                  <button
                    type="button"
                    className="btn-secondary h-8 px-3 text-xs text-danger"
                    onClick={() => void handleResign()}
                  >
                    认输
                  </button>
                )}
              </div>
            </section>
          </div>
        </Page>
      )}

      <CaptureFlight />

      <Drawer open={panelOpen} onClose={closePanel} title="在线对局">
        <OnlinePanel game={game} onLeave={handleLeave} />
      </Drawer>
    </>
  );
}
