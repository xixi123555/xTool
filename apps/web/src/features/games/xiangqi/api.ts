/**
 * 象棋服务端接口：查询大模型是否就绪，以及让大模型从候选着法里选一手。
 */
import { get, post } from '../../../shared/lib/http';
import type { CandidateMove } from './engine';
import type { Difficulty, Side } from './types';

export interface ChessAiStatus {
  configured: boolean;
  /** 实际使用的大模型厂商：DeepSeek / Claude */
  provider?: string | null;
  model: string;
}

export interface ChessAiMovePayload {
  fen: string;
  side: Side;
  difficulty: Difficulty;
  candidates: Array<Pick<CandidateMove, 'id' | 'notation'> & { score: number }>;
  history: string[];
}

export interface ChessAiMoveResponse {
  move: string;
  model?: string;
  reason?: string;
}

export async function fetchChessAiStatus(): Promise<ChessAiStatus> {
  return get<ChessAiStatus>('/chess/status');
}

export async function requestChessModelMove(
  payload: ChessAiMovePayload,
  signal?: AbortSignal,
): Promise<ChessAiMoveResponse> {
  return post<ChessAiMoveResponse>('/chess/move', payload, { signal, timeout: 30_000 });
}
