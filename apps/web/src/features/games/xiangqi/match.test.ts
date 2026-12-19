/**
 * 在线对局状态机的单元测试：走子合法性、悔棋流程、和棋与认输的终局。
 */
import { describe, expect, it } from 'vitest';

import {
  answerDraw,
  answerUndo,
  createMatch,
  createRoomCode,
  joinMatch,
  offerDraw,
  playMove,
  rematch,
  resignMatch,
  requestUndo,
  sideOf,
  turnOf,
  viewOf,
  type MatchState,
} from '@xtool/shared';

const ALICE = { id: 'alice-1', name: 'alice' };
const BOB = { id: 'bob-2', name: 'bob' };

function newMatch(): MatchState {
  return createMatch({ id: 'm1', roomCode: 'ABC123', creator: ALICE });
}

function started(): MatchState {
  const joined = joinMatch(newMatch(), BOB);
  if (!joined.ok) throw new Error('加入失败');
  return joined.state;
}

function play(state: MatchState, userId: string, from: [number, number], to: [number, number]) {
  const result = playMove(state, userId, {
    from: { x: from[0], y: from[1] },
    to: { x: to[0], y: to[1] },
  });
  if (!result.ok) throw new Error(`走子失败：${result.error}`);
  return result.state;
}

describe('在线对局状态机', () => {
  it('房间码可用于进房，去掉易混字符', () => {
    const code = createRoomCode();
    expect(code).toHaveLength(6);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(code).not.toMatch(/[IO01]/);
  });

  it('建房后等人，对方进来即开局，红方先走', () => {
    const waiting = newMatch();
    expect(waiting.status).toBe('waiting');
    expect(sideOf(waiting, ALICE.id)).toBe('red');
    expect(sideOf(waiting, BOB.id)).toBeNull();

    const joined = joinMatch(waiting, BOB);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;
    expect(joined.state.status).toBe('playing');
    expect(sideOf(joined.state, BOB.id)).toBe('black');
    expect(turnOf(joined.state)).toBe('red');
  });

  it('第三个人进不来', () => {
    const state = started();
    expect(joinMatch(state, { id: 'carol-3', name: 'carol' })).toEqual({
      ok: false,
      error: 'not-waiting',
    });
  });

  it('不是自己回合不能走，非法着法被拒', () => {
    const state = started();
    // 黑方先动
    expect(playMove(state, BOB.id, { from: { x: 0, y: 3 }, to: { x: 0, y: 4 } })).toEqual({
      ok: false,
      error: 'not-your-turn',
    });
    // 红方把车斜着走
    expect(playMove(state, ALICE.id, { from: { x: 0, y: 9 }, to: { x: 1, y: 8 } })).toEqual({
      ok: false,
      error: 'illegal-move',
    });
  });

  it('合法走子记录棋谱并接力到下一位', () => {
    let state = started();
    state = play(state, ALICE.id, [0, 6], [0, 5]);
    expect(state.moves).toHaveLength(1);
    expect(turnOf(state)).toBe('black');
    expect(state.moves[0]?.notation).toBe('兵九進一');
    state = play(state, BOB.id, [0, 3], [0, 4]);
    expect(state.moves).toHaveLength(2);
    expect(turnOf(state)).toBe('red');
  });

  it('悔棋要对方同意，同意后退回请求方该走的局面', () => {
    let state = started();
    state = play(state, ALICE.id, [0, 6], [0, 5]);
    // 红方刚走完就请求：对方同意后退 1 手，又轮到红方
    const requested = requestUndo(state, ALICE.id);
    expect(requested.ok).toBe(true);
    if (!requested.ok) return;
    expect(requested.state.undoRequest).toBe('red');
    // 自己不能答复自己
    expect(answerUndo(requested.state, ALICE.id, true)).toEqual({
      ok: false,
      error: 'not-a-request',
    });
    const accepted = answerUndo(requested.state, BOB.id, true);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.state.moves).toHaveLength(0);
    expect(turnOf(accepted.state)).toBe('red');
    expect(accepted.state.undoRequest).toBeNull();
  });

  it('对方也走了一手再请求，退 2 手回到请求方', () => {
    let state = started();
    state = play(state, ALICE.id, [0, 6], [0, 5]);
    state = play(state, BOB.id, [0, 3], [0, 4]);
    const requested = requestUndo(state, ALICE.id);
    if (!requested.ok) throw new Error(requested.error);
    const accepted = answerUndo(requested.state, BOB.id, true);
    if (!accepted.ok) throw new Error(accepted.error);
    expect(accepted.state.moves).toHaveLength(0);
    expect(turnOf(accepted.state)).toBe('red');
  });

  it('拒绝悔棋就继续下，棋谱不变', () => {
    let state = started();
    state = play(state, ALICE.id, [0, 6], [0, 5]);
    const requested = requestUndo(state, ALICE.id);
    if (!requested.ok) throw new Error(requested.error);
    const rejected = answerUndo(requested.state, BOB.id, false);
    if (!rejected.ok) throw new Error(rejected.error);
    expect(rejected.state.moves).toHaveLength(1);
    expect(rejected.state.undoRequest).toBeNull();
  });

  it('没有棋谱时不能请求悔棋', () => {
    expect(requestUndo(started(), ALICE.id)).toEqual({ ok: false, error: 'nothing-to-undo' });
  });

  it('提和要对方接受才作和，拒绝就继续', () => {
    const state = started();
    const offered = offerDraw(state, ALICE.id);
    if (!offered.ok) throw new Error(offered.error);
    expect(offered.state.drawOffer).toBe('red');
    const rejected = answerDraw(offered.state, BOB.id, false);
    if (!rejected.ok) throw new Error(rejected.error);
    expect(rejected.state.status).toBe('playing');
    expect(rejected.state.drawOffer).toBeNull();

    const accepted = answerDraw(offered.state, BOB.id, true);
    if (!accepted.ok) throw new Error(accepted.error);
    expect(accepted.state.status).toBe('draw');
    expect(accepted.state.endReason).toBe('draw-agreed');
  });

  it('认输判对手赢，结束后不能再走', () => {
    const state = started();
    const resigned = resignMatch(state, ALICE.id);
    if (!resigned.ok) throw new Error(resigned.error);
    expect(resigned.state.status).toBe('black-win');
    expect(resigned.state.endReason).toBe('resign');
    expect(playMove(resigned.state, BOB.id, { from: { x: 0, y: 3 }, to: { x: 0, y: 4 } })).toEqual({
      ok: false,
      error: 'match-ended',
    });
  });

  it('走子会清掉待答复的悔棋与和棋请求', () => {
    let state = play(started(), ALICE.id, [0, 6], [0, 5]);
    const offered = offerDraw(state, ALICE.id);
    if (!offered.ok) throw new Error(offered.error);
    state = offered.state;
    const requested = requestUndo(state, ALICE.id);
    if (!requested.ok) throw new Error(requested.error);
    const after = play(requested.state, BOB.id, [0, 3], [0, 4]);
    expect(after.drawOffer).toBeNull();
    expect(after.undoRequest).toBeNull();
  });

  it('终局重开：留在同一房间清盘，座位不变，红方先走', () => {
    const moved = play(started(), ALICE.id, [0, 6], [0, 5]);
    const resigned = resignMatch(moved, ALICE.id);
    if (!resigned.ok) throw new Error(resigned.error);

    const next = rematch(resigned.state, BOB.id);
    expect(next.ok).toBe(true);
    if (!next.ok) return;
    expect(next.state.id).toBe('m1');
    expect(next.state.roomCode).toBe('ABC123');
    expect(next.state.status).toBe('playing');
    expect(next.state.endReason).toBeNull();
    expect(next.state.moves).toHaveLength(0);
    expect(next.state.undoRequest).toBeNull();
    expect(next.state.drawOffer).toBeNull();
    expect(sideOf(next.state, ALICE.id)).toBe('red');
    expect(sideOf(next.state, BOB.id)).toBe('black');
    expect(turnOf(next.state)).toBe('red');

    // 重开后照常能走
    const again = play(next.state, ALICE.id, [0, 6], [0, 5]);
    expect(again.moves).toHaveLength(1);
  });

  it('对局没结束、没有对手、不是棋手都不能重开', () => {
    expect(rematch(started(), ALICE.id)).toEqual({ ok: false, error: 'match-not-ended' });
    expect(rematch(newMatch(), ALICE.id)).toEqual({ ok: false, error: 'not-waiting' });
    const over = resignMatch(started(), ALICE.id);
    if (!over.ok) throw new Error(over.error);
    expect(rematch(over.state, 'nobody-999')).toEqual({ ok: false, error: 'not-member' });
  });

  it('视图只暴露对局需要的信息', () => {
    const state = started();
    const view = viewOf(state, { red: true, black: false });
    expect(view.id).toBe('m1');
    expect(view.roomCode).toBe('ABC123');
    expect(view.turn).toBe('red');
    expect(view.online).toEqual({ red: true, black: false });
    expect(view.players.black?.name).toBe('bob');
  });
});
