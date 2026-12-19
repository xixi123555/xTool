/**
 * 在线对弈的 HTTP 接口：大厅里「我还在下哪几局」，以及重开页面时先拿一次局面。
 *
 * 走子这类实时动作走 socket，不走这里，避免两套状态源。
 */
import express, { Request, Response } from 'express';
import { sideOf, viewOf } from '@xtool/shared';

import { authenticate } from '../middleware/auth.js';
import { getMatch, matchesForUser } from '../games/xiangqi/store.js';
import { AuthenticatedRequest } from '../types/index.js';

const router = express.Router();

router.use((req, res, next) => {
  authenticate(req as unknown as AuthenticatedRequest, res, next);
});

function userIdOf(req: Request): string {
  return (req as unknown as AuthenticatedRequest).user?.id ?? '';
}

/** 我参与的对局（先给还在下的） */
router.get('/matches', (req: Request, res: Response) => {
  const userId = userIdOf(req);
  const list = matchesForUser(userId).map((state) => ({
    id: state.id,
    roomCode: state.roomCode,
    status: state.status,
    endReason: state.endReason,
    players: state.players,
    turn: state.moves.length % 2 === 0 ? 'red' : 'black',
    moveCount: state.moves.length,
    mySide: sideOf(state, userId),
    updatedAt: state.updatedAt,
  }));
  res.json({ matches: list });
});

/** 单局明细：刷新页面后先用它渲染，再让 socket 接上实时 */
router.get('/matches/:id', (req: Request, res: Response) => {
  const state = getMatch(req.params.id);
  if (!state) {
    res.status(404).json({ error: '对局不存在' });
    return;
  }
  if (!sideOf(state, userIdOf(req))) {
    res.status(403).json({ error: '这局不关你的事' });
    return;
  }
  // 这里的在线状态以 socket 为准，HTTP 只给一个初值
  res.json({ view: viewOf(state, { red: false, black: false }) });
});

export default router;
