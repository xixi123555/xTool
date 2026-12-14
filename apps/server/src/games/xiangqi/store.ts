/**
 * 在线对局的内存状态 + MySQL 持久化。
 *
 * 部署是单进程（pm2 instances=1），进行中的对局放内存最快；
 * 每次状态变化都写一次库，进程重启后能把还在下的对局捡回来。
 */
import crypto from 'node:crypto';

import {
  abandonMatch,
  answerDraw,
  answerUndo,
  createMatch,
  createRoomCode,
  joinMatch,
  offerDraw,
  playMove,
  rematch,
  requestUndo,
  resignMatch,
  type MatchPlayer,
  type MatchResult,
  type MatchState,
  type Move,
} from '@xtool/shared';
import type { RowDataPacket } from 'mysql2';

import pool from '../../config/database.js';

/** 内存里的对局表：id → 状态 */
const matches = new Map<string, MatchState>();
/** 房间码 → 对局 id，进房时 O(1) 查找 */
const rooms = new Map<string, string>();

interface MatchRow extends RowDataPacket {
  id: string;
  room_code: string;
  red_user_id: number;
  red_name: string;
  black_user_id: number | null;
  black_name: string | null;
  status: string;
  end_reason: string | null;
  moves_json: string;
  undo_request: string | null;
  draw_offer: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function fromRow(row: MatchRow): MatchState {
  return {
    id: row.id,
    roomCode: row.room_code,
    status: row.status as MatchState['status'],
    endReason: (row.end_reason as MatchState['endReason']) ?? null,
    moves: JSON.parse(row.moves_json) as MatchState['moves'],
    players: {
      red: { id: row.red_user_id, name: row.red_name },
      black:
        row.black_user_id !== null && row.black_name !== null
          ? { id: row.black_user_id, name: row.black_name }
          : null,
    },
    undoRequest: (row.undo_request as MatchState['undoRequest']) ?? null,
    drawOffer: (row.draw_offer as MatchState['drawOffer']) ?? null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

/** 落库：整局覆盖写，一手棋的体量很小，不值得拆表 */
async function persist(state: MatchState): Promise<void> {
  await pool.execute(
    `INSERT INTO xiangqi_matches
       (id, room_code, red_user_id, red_name, black_user_id, black_name, status, end_reason, moves_json, undo_request, draw_offer)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       status = VALUES(status),
       end_reason = VALUES(end_reason),
       moves_json = VALUES(moves_json),
       undo_request = VALUES(undo_request),
       draw_offer = VALUES(draw_offer),
       black_user_id = VALUES(black_user_id),
       black_name = VALUES(black_name)`,
    [
      state.id,
      state.roomCode,
      state.players.red.id,
      state.players.red.name,
      state.players.black?.id ?? null,
      state.players.black?.name ?? null,
      state.status,
      state.endReason,
      JSON.stringify(state.moves),
      state.undoRequest,
      state.drawOffer,
    ],
  );
}

/** 内存 + 磁盘一起更新；写库失败不阻塞对局，只记日志 */
function remember(state: MatchState): MatchState {
  matches.set(state.id, state);
  rooms.set(state.roomCode, state.id);
  void persist(state).catch((error: unknown) => {
    console.error('对局落库失败:', error);
  });
  return state;
}

/** 启动时把还没下完的对局读回内存 */
export async function restoreMatches(): Promise<void> {
  const [rows] = await pool.query<MatchRow[]>(
    `SELECT * FROM xiangqi_matches WHERE status IN ('waiting', 'playing')`,
  );
  for (const row of rows) {
    const state = fromRow(row);
    matches.set(state.id, state);
    rooms.set(state.roomCode, state.id);
  }
  if (rows.length > 0) console.log(`已恢复 ${rows.length} 局进行中的在线对弈`);
}

export function getMatch(id: string): MatchState | null {
  return matches.get(id) ?? null;
}

export function getMatchByRoomCode(code: string): MatchState | null {
  const id = rooms.get(code.trim().toUpperCase());
  return id ? (matches.get(id) ?? null) : null;
}

/** 建房：创建者执红，等对方用房间码进来 */
export function createOnlineMatch(creator: MatchPlayer): MatchState {
  let roomCode = createRoomCode();
  // 房间码只用 6 位，理论上可能撞上，撞了就换一个
  for (let attempt = 0; attempt < 20 && rooms.has(roomCode); attempt += 1) {
    roomCode = createRoomCode();
  }
  const state = createMatch({ id: crypto.randomUUID(), roomCode, creator });
  return remember(state);
}

function apply(id: string, update: (state: MatchState) => MatchResult): MatchResult {
  const state = matches.get(id);
  if (!state) return { ok: false, error: 'match-not-found' };
  const result = update(state);
  if (result.ok) remember(result.state);
  return result;
}

export function joinOnlineMatch(roomCode: string, player: MatchPlayer): MatchResult {
  const state = getMatchByRoomCode(roomCode);
  if (!state) return { ok: false, error: 'match-not-found' };
  const result = joinMatch(state, player);
  if (result.ok) remember(result.state);
  return result;
}

export function playOnlineMove(
  id: string,
  userId: number,
  move: Move,
): MatchResult & { record?: MatchState['moves'][number] } {
  const state = matches.get(id);
  if (!state) return { ok: false, error: 'match-not-found' };
  const result = playMove(state, userId, move);
  if (result.ok) remember(result.state);
  return result;
}

export function resignOnlineMatch(id: string, userId: number): MatchResult {
  return apply(id, (state) => resignMatch(state, userId));
}

export function offerOnlineDraw(id: string, userId: number): MatchResult {
  return apply(id, (state) => offerDraw(state, userId));
}

export function answerOnlineDraw(id: string, userId: number, accept: boolean): MatchResult {
  return apply(id, (state) => answerDraw(state, userId, accept));
}

export function requestOnlineUndo(id: string, userId: number): MatchResult {
  return apply(id, (state) => requestUndo(state, userId));
}

export function answerOnlineUndo(id: string, userId: number, accept: boolean): MatchResult {
  return apply(id, (state) => answerUndo(state, userId, accept));
}

/** 同一房间开下一局：棋谱清空，房间码与座位不变 */
export function rematchOnlineMatch(id: string, userId: number): MatchResult {
  return apply(id, (state) => rematch(state, userId));
}

/** 一方掉线太久：把胜利判给留下来的那位 */
export function abandonOnlineMatch(id: string, winner: 'red' | 'black'): MatchResult {
  return apply(id, (state) => ({ ok: true, state: abandonMatch(state, winner) }));
}

/** 我的对局：先给还在下的，再给最近结束的 */
export function matchesForUser(userId: number, limit = 20): MatchState[] {
  return [...matches.values()]
    .filter((state) => state.players.red.id === userId || state.players.black?.id === userId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit);
}
