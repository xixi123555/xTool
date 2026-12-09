/// <reference lib="webworker" />
/**
 * 象棋引擎 Worker：把 Alpha-Beta 搜索放到后台线程，思考时不卡界面。
 */
import { ENGINE_CONFIG, searchBestMove } from './engine';
import type { Board, Difficulty, Side } from './types';

interface EngineRequest {
  id: number;
  board: Board;
  side: Side;
  difficulty: Difficulty;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = (event: MessageEvent<EngineRequest>) => {
  const { id, board, side, difficulty } = event.data;
  const result = searchBestMove(board, side, ENGINE_CONFIG[difficulty]);
  scope.postMessage({ id, result });
};
