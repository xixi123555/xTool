/**
 * 主线程访问引擎 Worker 的薄封装：一次只发一个请求，用 id 对应结果。
 */
import EngineWorker from './engine.worker?worker';
import type { EngineResult } from './engine';
import type { Board, Difficulty, Side } from './types';

interface PendingRequest {
  resolve: (result: EngineResult) => void;
  reject: (error: Error) => void;
  timer: number;
}

let worker: Worker | null = null;
let sequence = 0;
const pending = new Map<number, PendingRequest>();

function failAll(error: Error): void {
  for (const request of pending.values()) {
    window.clearTimeout(request.timer);
    request.reject(error);
  }
  pending.clear();
}

function getWorker(): Worker {
  if (worker) return worker;
  const instance = new EngineWorker();
  instance.onmessage = (event: MessageEvent<{ id: number; result: EngineResult }>) => {
    const request = pending.get(event.data.id);
    if (!request) return;
    pending.delete(event.data.id);
    window.clearTimeout(request.timer);
    request.resolve(event.data.result);
  };
  instance.onerror = () => {
    if (worker === instance) worker = null;
    instance.terminate();
    failAll(new Error('棋力引擎启动失败'));
  };
  worker = instance;
  return instance;
}

/** 让 Worker 搜索一手棋；返回候选着法与推荐着法 */
export function requestEngineMove(
  board: Board,
  side: Side,
  difficulty: Difficulty,
): Promise<EngineResult> {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error('引擎思考超时'));
    }, 15_000);
    pending.set(id, { resolve, reject, timer });
    try {
      getWorker().postMessage({ id, board, side, difficulty });
    } catch {
      pending.delete(id);
      window.clearTimeout(timer);
      reject(new Error('棋力引擎不可用'));
    }
  });
}
