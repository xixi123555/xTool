/**
 * 在线对局的控制器：socket 收对局视图，本地只做选子与提示，走子交给服务端。
 *
 * 返回的对象与本地对局（useXiangqiGame）同形，棋盘、战果、外套这些组件不用改；
 * 另外多出大厅、对手在线状态与「请求悔棋 / 和棋 / 认输」这些在线专属动作。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

import {
  buildSnapshot,
  legalMovesFrom,
  pieceAt,
  type MatchErrorCode,
  type MatchView,
  type Position,
  type Side,
} from '@xtool/shared';

import { useCaptureFlight } from '../captureFlight';
import { playMoveSound, speakCapture, speakCheck } from '../sound';
import { readSettings, saveSettings, type GameSettings } from '../settings';
import type { XiangqiGame } from '../useXiangqiGame';
import { fetchMatchView } from './api';
import { connectChessSocket } from './socket';

type AckResult =
  | { ok: true; view: MatchView; side?: Side | null }
  | { ok: false; error: MatchErrorCode | 'timeout' };

const ERROR_TEXT: Record<string, string> = {
  'match-not-found': '没有找到这个对局，房间码可能输错了',
  'match-ended': '这一局已经结束了',
  'not-member': '你不在这局里',
  'not-waiting': '这个房间已经满员了',
  'not-your-turn': '还没轮到你走',
  'illegal-move': '这一步走不了',
  'nothing-to-undo': '现在没有可以悔的棋',
  'not-a-request': '没有待答复的请求',
  'match-not-ended': '这一局还没结束',
  timeout: '网络有点慢，请稍后再试',
};

function messageOf(code: string): string {
  return ERROR_TEXT[code] ?? '操作没成功，请重试';
}

function emitWithAck(socket: Socket, event: string, payload: unknown): Promise<AckResult> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve({ ok: false, error: 'timeout' }), 8000);
    socket.emit(event, payload, (result: AckResult) => {
      window.clearTimeout(timer);
      resolve(result);
    });
  });
}

export type OnlinePhase = 'connecting' | 'lobby' | 'playing';

export interface OnlineGame extends XiangqiGame {
  /** 当前对局；null 表示还在大厅 */
  view: MatchView | null;
  mySide: Side;
  /** 自己是否坐在这局的某一方；用同一个账号在两个窗口打开时会是 false */
  isMember: boolean;
  onlinePhase: OnlinePhase;
  connected: boolean;
  notice: string | null;
  busy: boolean;
  /** 对手掉线但还没判负 */
  opponentOffline: boolean;
  createMatch: () => Promise<void>;
  joinMatch: (roomCode: string) => Promise<void>;
  /** 在当前房间重开一局：棋谱清空、座位不变，对方跟着重置 */
  rematch: () => void;
  leaveMatch: () => void;
  requestUndo: () => void;
  answerUndo: (accept: boolean) => void;
  offerDraw: () => void;
  answerDraw: (accept: boolean) => void;
  resign: () => void;
  clearNotice: () => void;
}

export function useOnlineXiangqi(initialMatchId?: string): OnlineGame {
  const initial = useMemo(readSettings, []);
  const [settings, setSettings] = useState<GameSettings>(initial);
  const [view, setView] = useState<MatchView | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Position | null>(null);
  const [carrying, setCarrying] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const matchIdRef = useRef<string | null>(initialMatchId ?? null);
  const soundedRef = useRef(0);
  // 声音开关随时可能改，用 ref 读，别让 socket 因为改设置重连
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [cachedId] = useState(readMyId);
  const [sessionId, setSessionId] = useState<number | null>(null);
  // 服务端认的身份优先：本地缓存的用户信息可能过期或串号
  const myId = sessionId ?? cachedId;
  // 座位以服务端每次操作的返回为准，重连时也会重新确认
  const [seat, setSeat] = useState<Side | null>(null);

  // 自己执红还是执黑：拿视图里的玩家和自己比对；两边都不是说明这局没有自己的座位
  const mySide: Side = seat ?? (view?.players.black?.id === myId ? 'black' : 'red');
  const isMember =
    seat !== null ||
    Boolean(view && (view.players.red.id === myId || view.players.black?.id === myId));
  const moves = useMemo(() => view?.moves ?? [], [view]);
  // 认输、和棋、掉线判负这些终局从棋谱推不出来，要以服务端给的状态为准
  const snapshot = useMemo(() => {
    const built = buildSnapshot(moves);
    if (
      !view ||
      view.status === 'playing' ||
      view.status === 'waiting' ||
      built.status !== 'playing'
    ) {
      return built;
    }
    return { ...built, status: view.status };
  }, [moves, view]);
  const targets = useMemo(
    () => (selected ? legalMovesFrom(snapshot.board, selected) : []),
    [selected, snapshot.board],
  );
  const playing = snapshot.status === 'playing';
  const interactive =
    Boolean(view) &&
    playing &&
    view?.status === 'playing' &&
    view.turn === mySide &&
    connected &&
    !carrying;
  const opponentSide: Side = mySide === 'red' ? 'black' : 'red';
  const opponentOffline = Boolean(view && view.players[opponentSide] && !view.online[opponentSide]);

  // 对局更新：换局面、清选中、按需要播声音
  const applyView = useCallback((next: MatchView) => {
    matchIdRef.current = next.id;
    setView(next);
    setSelected(null);
    const count = next.moves.length;
    const sounded = soundedRef.current;
    soundedRef.current = count;
    // 重开一局：还在飞的吃子元素一并清掉，免得它落到已经空了的托盘上
    if (count === 0) useCaptureFlight.getState().clear();
    // 只给「刚多出来一手」配音，重连拿到的全量视图不响
    if (count !== sounded + 1) return;
    const latest = next.moves.at(-1);
    if (!latest) return;
    const { moveSound, voiceCue } = settingsRef.current;
    const check = next.status === 'playing' ? buildSnapshot(next.moves).checkSide : null;
    if (moveSound) playMoveSound(latest.captured ? 'capture' : 'move');
    if (voiceCue) {
      if (check) speakCheck();
      else if (latest.captured) speakCapture();
    }
  }, []);

  // 连接与重连
  useEffect(() => {
    const token = localStorage.getItem('xtool_token');
    if (!token) return;
    const socket = connectChessSocket(token);
    socketRef.current = socket;

    const resume = (matchId: string) => {
      void emitWithAck(socket, 'match:resume', { matchId }).then((result) => {
        if (result.ok) {
          setSeat(result.side ?? null);
          applyView(result.view);
        } else {
          matchIdRef.current = null;
          setNotice(messageOf(result.error));
        }
      });
    };

    const onConnect = () => {
      setConnected(true);
      if (matchIdRef.current) resume(matchIdRef.current);
    };
    const onDisconnect = () => setConnected(false);
    const onView = (next: MatchView) => applyView(next);
    const onSession = (payload: { userId?: number }) => {
      if (typeof payload?.userId === 'number') setSessionId(payload.userId);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('match:view', onView);
    socket.on('session', onSession);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('match:view', onView);
      socket.off('session', onSession);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [applyView]);

  // 兜底：动画回调万一没回来（切后台、显卡掉帧），最多锁 3 秒就放行
  useEffect(() => {
    if (!carrying) return;
    const timer = window.setTimeout(() => setCarrying(false), 3000);
    return () => window.clearTimeout(timer);
  }, [carrying]);

  // 刷新后先按 URL 里的对局 id 拉一次局面，socket 连上后再 resume
  useEffect(() => {
    if (!initialMatchId) return;
    let cancelled = false;
    void fetchMatchView(initialMatchId)
      .then((next) => {
        if (!cancelled) applyView(next);
      })
      .catch(() => {
        if (!cancelled) setNotice('这局已经找不到了');
      });
    return () => {
      cancelled = true;
    };
  }, [applyView, initialMatchId]);

  const runAction = useCallback(
    async (event: string, payload: Record<string, unknown> = {}) => {
      const socket = socketRef.current;
      const matchId = matchIdRef.current;
      if (!socket || !matchId) return;
      setBusy(true);
      const result = await emitWithAck(socket, event, { matchId, ...payload });
      setBusy(false);
      if (result.ok) {
        setSeat(result.side ?? null);
        applyView(result.view);
      } else setNotice(messageOf(result.error));
    },
    [applyView],
  );

  const createMatch = useCallback(async () => {
    const socket = socketRef.current;
    if (!socket) {
      setNotice('还没连上服务器，请稍等再试');
      return;
    }
    setBusy(true);
    const result = await emitWithAck(socket, 'match:create', {});
    setBusy(false);
    if (!result.ok) {
      setNotice(messageOf(result.error));
      return;
    }
    setSeat(result.side ?? null);
    applyView(result.view);
    const url = new URL(window.location.href);
    url.searchParams.set('match', result.view.id);
    window.history.replaceState(null, '', url.toString());
  }, [applyView]);

  const joinMatch = useCallback(
    async (roomCode: string) => {
      const socket = socketRef.current;
      if (!socket) {
        setNotice('还没连上服务器，请稍等再试');
        return;
      }
      const code = roomCode.trim().toUpperCase();
      if (!code) return;
      setBusy(true);
      const result = await emitWithAck(socket, 'match:join', { roomCode: code });
      setBusy(false);
      if (!result.ok) {
        setNotice(messageOf(result.error));
        return;
      }
      setSeat(result.side ?? null);
      applyView(result.view);
      const url = new URL(window.location.href);
      url.searchParams.set('match', result.view.id);
      window.history.replaceState(null, '', url.toString());
    },
    [applyView],
  );

  // 终局后重开：留在同一房间，服务端清空棋谱并广播，两边棋盘一起复位
  const rematch = useCallback(() => void runAction('match:rematch'), [runAction]);

  const leaveMatch = useCallback(() => {
    matchIdRef.current = null;
    setSeat(null);
    setView(null);
    setSelected(null);
    setCarrying(false);
    const url = new URL(window.location.href);
    url.searchParams.delete('match');
    window.history.replaceState(null, '', url.toString());
  }, []);

  const selectSquare = useCallback(
    (position: Position) => {
      if (!interactive) return;
      const piece = pieceAt(snapshot.board, position.x, position.y);
      if (piece && piece.side === mySide) {
        setSelected((current) =>
          current && current.x === position.x && current.y === position.y ? null : position,
        );
        return;
      }
      const move = targets.find(
        (candidate) => candidate.to.x === position.x && candidate.to.y === position.y,
      );
      if (move) {
        setSelected(null);
        void runAction('match:move', { move: { from: move.from, to: move.to } });
        return;
      }
      setSelected(null);
    },
    [interactive, mySide, runAction, snapshot.board, targets],
  );

  const changeSetting = useCallback((patch: Partial<GameSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  const canUndo = Boolean(view) && moves.length > 0 && view?.status === 'playing';

  const game: OnlineGame = {
    view,
    mySide,
    isMember,
    onlinePhase: view ? 'playing' : connected ? 'lobby' : 'connecting',
    connected,
    notice,
    busy,
    opponentOffline,
    snapshot,
    moves,
    selected,
    targets,
    mode: 'pvp',
    difficulty: settings.difficulty,
    humanSide: mySide,
    moveSound: settings.moveSound,
    ambience: settings.ambience,
    voiceCue: settings.voiceCue,
    board3d: settings.board3d,
    carrySpeed: settings.carrySpeed,
    uniformStep: settings.uniformStep,
    carrying,
    thinking: false,
    aiStatus: null,
    aiNotice: null,
    interactive,
    canUndo,
    selectSquare,
    undo: () => void runAction('match:undo:request'),
    restart: rematch,
    changeMode: async () => {},
    changeDifficulty: (value) => changeSetting({ difficulty: value }),
    changeHumanSide: async () => {},
    changeMoveSound: (on) => changeSetting({ moveSound: on }),
    changeAmbience: (on) => changeSetting({ ambience: on }),
    changeVoiceCue: (on) => changeSetting({ voiceCue: on }),
    changeBoard3d: (on) => changeSetting({ board3d: on }),
    changeCarrySpeed: (value) => changeSetting({ carrySpeed: value }),
    changeUniformStep: (on) => changeSetting({ uniformStep: on }),
    setCarrying,
    createMatch,
    joinMatch,
    rematch,
    leaveMatch,
    requestUndo: () => void runAction('match:undo:request'),
    answerUndo: (accept) => void runAction('match:undo:answer', { accept }),
    offerDraw: () => void runAction('match:draw:offer'),
    answerDraw: (accept) => void runAction('match:draw:answer', { accept }),
    resign: () => void runAction('match:resign'),
    clearNotice: () => setNotice(null),
  };

  return game;
}

/** 当前登录用户的 id：视图里的玩家 id 用它比对，判断自己执红还是执黑 */
function readMyId(): number {
  try {
    const raw = localStorage.getItem('xtool_user');
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { id?: number };
    return typeof parsed.id === 'number' ? parsed.id : 0;
  } catch {
    return 0;
  }
}
