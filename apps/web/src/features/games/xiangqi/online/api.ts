/**
 * 在线对弈的 HTTP 接口：大厅列表与刷新后先拿一次局面。
 */
import type { MatchView } from '@xtool/shared';

import { get } from '../../../../shared/lib/http';

export interface OnlineMatchSummary {
  id: string;
  roomCode: string;
  status: MatchView['status'];
  endReason: MatchView['endReason'];
  players: MatchView['players'];
  turn: 'red' | 'black';
  moveCount: number;
  mySide: 'red' | 'black' | null;
  updatedAt: string;
}

export async function fetchMyMatches(): Promise<OnlineMatchSummary[]> {
  const data = await get<{ matches: OnlineMatchSummary[] }>('/chess/online/matches');
  return data.matches;
}

export async function fetchMatchView(matchId: string): Promise<MatchView> {
  const data = await get<{ view: MatchView }>(`/chess/online/matches/${matchId}`);
  return data.view;
}
