/**
 * 在线对局的状态机：只做规则与状态流转，不碰网络、数据库与时钟。
 *
 * 每个函数都返回新的状态（不原地改），服务端拿到结果后负责广播与落库，
 * 这样同一套逻辑可以单独跑单元测试。
 */
import { boardKey, cloneBoard, pieceAt } from './board.js';
import { buildSnapshot, replayBoard, turnAt } from './gameState.js';
import { moveNotation } from './notation.js';
import { isLegalMove, legalMovesFrom } from './rules.js';
import type { GameStatus, Move, MoveRecord, Position, Side } from './types.js';

export type MatchStatus = 'waiting' | 'playing' | 'red-win' | 'black-win' | 'draw';
export type EndReason = 'checkmate' | 'resign' | 'draw-agreed' | 'abandoned';
export type MatchErrorCode =
  | 'match-not-found'
  | 'match-ended'
  | 'not-waiting'
  | 'not-member'
  | 'not-your-turn'
  | 'illegal-move'
  | 'nothing-to-undo'
  | 'not-a-request'
  | 'match-not-ended';

export interface MatchPlayer {
  id: string;
  name: string;
}

export interface MatchState {
  id: string;
  /** 房间码：6 位大写字母数字，房主告诉朋友用 */
  roomCode: string;
  status: MatchStatus;
  endReason: EndReason | null;
  moves: MoveRecord[];
  players: { red: MatchPlayer; black: MatchPlayer | null };
  /** 谁提了悔棋，等对方答复 */
  undoRequest: Side | null;
  /** 谁提了和棋，等对方答复 */
  drawOffer: Side | null;
  createdAt: string;
  updatedAt: string;
}

export type MatchResult = { ok: true; state: MatchState } | { ok: false; error: MatchErrorCode };

/** 客户端看到的对局视图：不含任何服务端内部字段 */
export interface MatchView {
  id: string;
  roomCode: string;
  status: MatchStatus;
  endReason: EndReason | null;
  moves: MoveRecord[];
  players: { red: MatchPlayer; black: MatchPlayer | null };
  /** 轮到谁走 */
  turn: Side;
  undoRequest: Side | null;
  drawOffer: Side | null;
  /** 双方是否在线（有 socket 连着） */
  online: { red: boolean; black: boolean };
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 生成房间码：去掉了容易看错的 I/O/0/1 */
export function createRoomCode(random: () => number = Math.random): string {
  let code = '';
  for (let index = 0; index < 6; index += 1) {
    const position = Math.floor(random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[position] ?? 'A';
  }
  return code;
}

export function sideOf(state: MatchState, userId: string): Side | null {
  if (state.players.red.id === userId) return 'red';
  if (state.players.black?.id === userId) return 'black';
  return null;
}

export function turnOf(state: MatchState): Side {
  return turnAt(state.moves.length);
}

/** 建一个新房：创建者执红，等对方进来 */
export function createMatch(input: {
  id: string;
  roomCode: string;
  creator: MatchPlayer;
  now?: string;
}): MatchState {
  const now = input.now ?? new Date().toISOString();
  return {
    id: input.id,
    roomCode: input.roomCode,
    status: 'waiting',
    endReason: null,
    moves: [],
    players: { red: input.creator, black: null },
    undoRequest: null,
    drawOffer: null,
    createdAt: now,
    updatedAt: now,
  };
}

/** 对方用房间码进来：进来即刻开局（红方先走） */
export function joinMatch(
  state: MatchState,
  player: MatchPlayer,
  now = new Date().toISOString(),
): MatchResult {
  if (sideOf(state, player.id)) return { ok: true, state };
  if (state.players.black) return { ok: false, error: 'not-waiting' };
  return {
    ok: true,
    state: {
      ...state,
      status: 'playing',
      players: { red: state.players.red, black: player },
      updatedAt: now,
    },
  };
}

/** 走一手：只允许本人回合的合法着法 */
export function playMove(
  state: MatchState,
  actorId: string,
  move: Move,
  now = new Date().toISOString(),
): MatchResult & { record?: MoveRecord } {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (state.status !== 'playing') return { ok: false, error: 'match-ended' };
  if (turnOf(state) !== side) return { ok: false, error: 'not-your-turn' };

  const board = replayBoard(state.moves);
  const piece = pieceAt(board, move.from.x, move.from.y);
  if (!piece || piece.side !== side) return { ok: false, error: 'illegal-move' };
  if (!isLegalMove(board, move)) return { ok: false, error: 'illegal-move' };

  const record: MoveRecord = {
    move,
    piece,
    captured: pieceAt(board, move.to.x, move.to.y),
    notation: moveNotation(board, move),
    side,
    source: 'human',
  };
  const moves = [...state.moves, record];
  const snapshot = buildSnapshot(moves);
  const finished = snapshot.status !== 'playing';
  return {
    ok: true,
    record,
    state: {
      ...state,
      moves,
      status: finished ? toMatchStatus(snapshot.status) : 'playing',
      endReason: finished ? 'checkmate' : null,
      undoRequest: null,
      drawOffer: null,
      updatedAt: now,
    },
  };
}

function toMatchStatus(status: GameStatus): MatchStatus {
  if (status === 'red-win') return 'red-win';
  if (status === 'black-win') return 'black-win';
  if (status === 'draw') return 'draw';
  return 'playing';
}

/** 认输：对手赢 */
export function resignMatch(
  state: MatchState,
  actorId: string,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (state.status !== 'playing') return { ok: false, error: 'match-ended' };
  return {
    ok: true,
    state: {
      ...state,
      status: side === 'red' ? 'black-win' : 'red-win',
      endReason: 'resign',
      undoRequest: null,
      drawOffer: null,
      updatedAt: now,
    },
  };
}

/** 提和 */
export function offerDraw(
  state: MatchState,
  actorId: string,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (state.status !== 'playing') return { ok: false, error: 'match-ended' };
  return { ok: true, state: { ...state, drawOffer: side, updatedAt: now } };
}

/** 答复和棋 */
export function answerDraw(
  state: MatchState,
  actorId: string,
  accept: boolean,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (!state.drawOffer) return { ok: false, error: 'not-a-request' };
  if (state.drawOffer === side) return { ok: false, error: 'not-a-request' };
  if (!accept) return { ok: true, state: { ...state, drawOffer: null, updatedAt: now } };
  return {
    ok: true,
    state: {
      ...state,
      status: 'draw',
      endReason: 'draw-agreed',
      drawOffer: null,
      undoRequest: null,
      updatedAt: now,
    },
  };
}

/** 请求悔棋：由对方决定是否同意 */
export function requestUndo(
  state: MatchState,
  actorId: string,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (state.status !== 'playing') return { ok: false, error: 'match-ended' };
  if (state.moves.length === 0) return { ok: false, error: 'nothing-to-undo' };
  return { ok: true, state: { ...state, undoRequest: side, updatedAt: now } };
}

/**
 * 答复悔棋。同意后一直退回请求方该走的局面：
 * 刚走完一手就请求，退 1 手；对方也走了一手再请求，退 2 手。
 */
export function answerUndo(
  state: MatchState,
  actorId: string,
  accept: boolean,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (!state.undoRequest) return { ok: false, error: 'not-a-request' };
  if (state.undoRequest === side) return { ok: false, error: 'not-a-request' };
  if (!accept) return { ok: true, state: { ...state, undoRequest: null, updatedAt: now } };

  const requester = state.undoRequest;
  let moves = state.moves.slice(0, -1);
  while (moves.length > 0 && turnAt(moves.length) !== requester) moves = moves.slice(0, -1);
  return {
    ok: true,
    state: { ...state, moves, undoRequest: null, drawOffer: null, updatedAt: now },
  };
}

/**
 * 再来一局：房间、房间码和双方座位都不变，只把棋谱清空重新开局。
 *
 * 不做「双方都要同意」的协商：终局后任何一方点下就走起，另一方跟着重置，
 * 省掉一个来回；想换对手可以直接离开房间。
 */
export function rematch(
  state: MatchState,
  actorId: string,
  now = new Date().toISOString(),
): MatchResult {
  const side = sideOf(state, actorId);
  if (!side) return { ok: false, error: 'not-member' };
  if (!state.players.black) return { ok: false, error: 'not-waiting' };
  if (state.status === 'playing') return { ok: false, error: 'match-not-ended' };
  return {
    ok: true,
    state: {
      ...state,
      status: 'playing',
      endReason: null,
      moves: [],
      undoRequest: null,
      drawOffer: null,
      updatedAt: now,
    },
  };
}

/** 对方掉线超时：把胜利判给留下来的一方 */
export function abandonMatch(
  state: MatchState,
  winner: Side,
  now = new Date().toISOString(),
): MatchState {
  return {
    ...state,
    status: winner === 'red' ? 'red-win' : 'black-win',
    endReason: 'abandoned',
    undoRequest: null,
    drawOffer: null,
    updatedAt: now,
  };
}

/** 生成给客户端的视图；online 由服务端按连接情况填 */
export function viewOf(state: MatchState, online: { red: boolean; black: boolean }): MatchView {
  return {
    id: state.id,
    roomCode: state.roomCode,
    status: state.status,
    endReason: state.endReason,
    moves: state.moves,
    players: state.players,
    turn: turnOf(state),
    undoRequest: state.undoRequest,
    drawOffer: state.drawOffer,
    online,
  };
}

/** 当前局面的重复局面计数：给“三次重复判和”留的钩子 */
export function positionKey(state: MatchState): string {
  return boardKey(replayBoard(state.moves), turnOf(state));
}

/** 当前轮次可走的所有着法，服务端用于辅助校验与提示 */
export function legalMovesFor(state: MatchState, from: Position): Move[] {
  return legalMovesFrom(replayBoard(state.moves), from);
}

/** 棋盘只读副本：复盘、测试用 */
export function boardOf(state: MatchState) {
  return cloneBoard(replayBoard(state.moves));
}
