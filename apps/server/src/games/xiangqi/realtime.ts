/**
 * 在线对弈的实时层：socket.io 握手鉴权、按对局房间收发、掉线宽限。
 *
 * 客户端只发「想走哪一步」，这里用共享规则判合法后再广播；
 * 断线重连回来发 match:resume 就能拿到完整局面。
 */
import type { Server, Socket } from 'socket.io';
import {
  sideOf,
  viewOf,
  type MatchErrorCode,
  type MatchState,
  type MatchView,
  type Move,
  type Side,
} from '@xtool/shared';

import { User } from '../../models/User.js';
import { getSessionFromCookieHeader, xtoolUserType } from '../../auth/client.js';
import * as store from './store.js';

/**
 * 掉线宽限：这段时间内重连回来还能接着下，超时判负。
 * 环境变量只在联调时用来缩短等待。
 */
const DISCONNECT_GRACE_MS = Number(process.env.XIANGQI_DISCONNECT_GRACE_MS ?? 90_000);

interface SessionUser {
  id: string;
  name: string;
}

type Ack<T> = (result: T) => void;
type ActionResult =
  { ok: true; view: MatchView; side: Side | null } | { ok: false; error: MatchErrorCode };

/** 这个连接坐哪一边：以服务端记录为准，客户端不再自己猜 */
function seatOf(state: MatchState, userId: string): Side | null {
  return sideOf(state, userId);
}

/** 每个对局里各方的 socket 集合：判断谁在线、掉线宽限用 */
const presence = new Map<string, { red: Set<string>; black: Set<string> }>();
/** 掉线宽限计时器：matchId → side → timer */
const abandonTimers = new Map<string, Map<'red' | 'black', NodeJS.Timeout>>();

function presenceOf(matchId: string): { red: Set<string>; black: Set<string> } {
  let entry = presence.get(matchId);
  if (!entry) {
    entry = { red: new Set(), black: new Set() };
    presence.set(matchId, entry);
  }
  return entry;
}

function onlineOf(state: MatchState): { red: boolean; black: boolean } {
  const entry = presence.get(state.id);
  return { red: (entry?.red.size ?? 0) > 0, black: (entry?.black.size ?? 0) > 0 };
}

function clearAbandonTimer(matchId: string, side: 'red' | 'black'): void {
  const entry = abandonTimers.get(matchId);
  const timer = entry?.get(side);
  if (!timer) return;
  clearTimeout(timer);
  entry?.delete(side);
  if (entry && entry.size === 0) abandonTimers.delete(matchId);
}

function trackSocket(state: MatchState, socket: Socket, user: SessionUser): void {
  const side = sideOf(state, user.id);
  if (!side) return;
  presenceOf(state.id)[side].add(socket.id);
  clearAbandonTimer(state.id, side);
}

function untrackSocket(state: MatchState, socket: Socket): void {
  const entry = presence.get(state.id);
  if (!entry) return;
  entry.red.delete(socket.id);
  entry.black.delete(socket.id);
}

export function attachXiangqiRealtime(io: Server): void {
  // 握手鉴权：浏览器同源握手会自动带上账号中心 BFF 的 HttpOnly 会话 Cookie
  io.use(async (socket, next) => {
    try {
      const session = getSessionFromCookieHeader(socket.handshake.headers.cookie);
      if (!session) {
        next(new Error('未登录'));
        return;
      }
      const userType = xtoolUserType(session);
      if (!userType) {
        next(new Error('没有权限'));
        return;
      }
      // 正式账号首次连接也补建资料镜像；路人同样在这里落成 guest。
      const user = await User.ensureFromAuth(session.user, userType);
      socket.data.user = { id: user.id, name: user.username } satisfies SessionUser;
      next();
    } catch {
      next(new Error('登录已失效'));
    }
  });

  const broadcast = (state: MatchState): void => {
    io.to(state.id).emit('match:view', viewOf(state, onlineOf(state)));
  };

  const joinRoom = (socket: Socket, state: MatchState): void => {
    // 一个连接只跟一局：先离开旧的房间
    for (const room of socket.rooms) {
      if (room !== socket.id) socket.leave(room);
    }
    socket.join(state.id);
    // 掉线时 socket.rooms 已经没有对局房间了，这里记一份
    socket.data.matchId = state.id;
    trackSocket(state, socket, socket.data.user as SessionUser);
  };

  io.on('connection', (socket) => {
    const user = socket.data.user as SessionUser;
    // 告诉客户端服务端认定的身份：本地缓存的用户信息可能过期或串号
    socket.emit('session', { userId: user.id, name: user.name });

    /** 确认这份对局属于当前用户 */
    const memberState = (matchId: string): MatchState | null => {
      const state = store.getMatch(matchId);
      if (!state) return null;
      return sideOf(state, user.id) ? state : null;
    };

    socket.on('match:create', (_payload: unknown, ack?: Ack<ActionResult>) => {
      const state = store.createOnlineMatch({ id: user.id, name: user.name });
      joinRoom(socket, state);
      const view = viewOf(state, onlineOf(state));
      socket.emit('match:view', view);
      ack?.({ ok: true, view, side: 'red' });
    });

    socket.on(
      'match:join',
      (payload: { roomCode?: string } | undefined, ack?: Ack<ActionResult>) => {
        const roomCode = payload?.roomCode?.trim().toUpperCase() ?? '';
        if (!roomCode) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        const result = store.joinOnlineMatch(roomCode, { id: user.id, name: user.name });
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        joinRoom(socket, result.state);
        broadcast(result.state);
        ack?.({
          ok: true,
          view: viewOf(result.state, onlineOf(result.state)),
          side: seatOf(result.state, user.id),
        });
      },
    );

    socket.on(
      'match:resume',
      (payload: { matchId?: string } | undefined, ack?: Ack<ActionResult>) => {
        const state = payload?.matchId ? memberState(payload.matchId) : null;
        if (!state) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        joinRoom(socket, state);
        broadcast(state);
        ack?.({ ok: true, view: viewOf(state, onlineOf(state)), side: seatOf(state, user.id) });
      },
    );

    socket.on(
      'match:move',
      (payload: { matchId?: string; move?: Move } | undefined, ack?: Ack<ActionResult>) => {
        const state = payload?.matchId ? memberState(payload.matchId) : null;
        if (!state || !payload?.move) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        const result = store.playOnlineMove(state.id, user.id, payload.move);
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        broadcast(result.state);
        ack?.({
          ok: true,
          view: viewOf(result.state, onlineOf(result.state)),
          side: seatOf(result.state, user.id),
        });
      },
    );

    const simpleAction = (
      event: string,
      run: (matchId: string, userId: string) => ReturnType<typeof store.resignOnlineMatch>,
    ): void => {
      socket.on(event, (payload: { matchId?: string } | undefined, ack?: Ack<ActionResult>) => {
        const state = payload?.matchId ? memberState(payload.matchId) : null;
        if (!state) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        const result = run(state.id, user.id);
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        broadcast(result.state);
        ack?.({
          ok: true,
          view: viewOf(result.state, onlineOf(result.state)),
          side: seatOf(result.state, user.id),
        });
      });
    };

    simpleAction('match:resign', (matchId, userId) => store.resignOnlineMatch(matchId, userId));
    simpleAction('match:rematch', (matchId, userId) => store.rematchOnlineMatch(matchId, userId));
    simpleAction('match:draw:offer', (matchId, userId) => store.offerOnlineDraw(matchId, userId));
    simpleAction('match:undo:request', (matchId, userId) =>
      store.requestOnlineUndo(matchId, userId),
    );

    socket.on(
      'match:draw:answer',
      (payload: { matchId?: string; accept?: boolean } | undefined, ack?: Ack<ActionResult>) => {
        const state = payload?.matchId ? memberState(payload.matchId) : null;
        if (!state) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        const result = store.answerOnlineDraw(state.id, user.id, Boolean(payload?.accept));
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        broadcast(result.state);
        ack?.({
          ok: true,
          view: viewOf(result.state, onlineOf(result.state)),
          side: seatOf(result.state, user.id),
        });
      },
    );

    socket.on(
      'match:undo:answer',
      (payload: { matchId?: string; accept?: boolean } | undefined, ack?: Ack<ActionResult>) => {
        const state = payload?.matchId ? memberState(payload.matchId) : null;
        if (!state) {
          ack?.({ ok: false, error: 'match-not-found' });
          return;
        }
        const result = store.answerOnlineUndo(state.id, user.id, Boolean(payload?.accept));
        if (!result.ok) {
          ack?.({ ok: false, error: result.error });
          return;
        }
        broadcast(result.state);
        ack?.({
          ok: true,
          view: viewOf(result.state, onlineOf(result.state)),
          side: seatOf(result.state, user.id),
        });
      },
    );

    socket.on('disconnect', () => {
      const matchId = socket.data.matchId as string | undefined;
      if (!matchId) return;
      const state = store.getMatch(matchId);
      if (!state) return;
      untrackSocket(state, socket);
      broadcast(state);
      if (state.status !== 'playing') return;
      const side = sideOf(state, user.id);
      if (!side) return;
      // 自己这边已经没人连着了：给一段宽限，超时判对方赢
      if (presenceOf(state.id)[side].size > 0) return;
      clearAbandonTimer(state.id, side);
      const entry = abandonTimers.get(state.id) ?? new Map<'red' | 'black', NodeJS.Timeout>();
      const timer = setTimeout(() => {
        const latest = store.getMatch(state.id);
        if (!latest || latest.status !== 'playing') return;
        if (presenceOf(state.id)[side].size > 0) return;
        const result = store.abandonOnlineMatch(state.id, side === 'red' ? 'black' : 'red');
        if (result.ok) broadcast(result.state);
      }, DISCONNECT_GRACE_MS);
      entry.set(side, timer);
      abandonTimers.set(state.id, entry);
    });
  });
}
