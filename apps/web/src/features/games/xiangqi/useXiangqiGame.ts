/**
 * 中国象棋对局状态：棋谱、选中格、可落子提示、悔棋与人机回合调度。
 *
 * 规则计算都在纯函数里，这里只维护「棋谱记录」这一个真源；
 * 局面、轮次、胜负由 gameState 推导，避免多处状态不同步。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { confirm } from '../../../shared/store/feedback';
import { fetchChessAiStatus, requestChessModelMove, type ChessAiStatus } from './api';
import { boardToFen, pieceAt } from './board';
import { requestEngineMove } from './engineClient';
import { buildSnapshot, replayBoard } from './gameState';
import { moveNotation } from './notation';
import { isLegalMove, legalMovesFrom } from './rules';
import type { Difficulty, GameMode, Move, MoveRecord, Position, Side } from './types';

interface GameSettings {
  mode: GameMode;
  difficulty: Difficulty;
  humanSide: Side;
}

const SETTINGS_KEY = 'xtool_xiangqi_settings';
const DEFAULT_SETTINGS: GameSettings = { mode: 'ai', difficulty: 'medium', humanSide: 'red' };

function readSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      mode: parsed.mode === 'pvp' ? 'pvp' : 'ai',
      difficulty:
        parsed.difficulty === 'low' || parsed.difficulty === 'high' ? parsed.difficulty : 'medium',
      humanSide: parsed.humanSide === 'black' ? 'black' : 'red',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export interface XiangqiGame {
  snapshot: ReturnType<typeof buildSnapshot>;
  moves: MoveRecord[];
  selected: Position | null;
  targets: Move[];
  mode: GameMode;
  difficulty: Difficulty;
  humanSide: Side;
  thinking: boolean;
  aiStatus: ChessAiStatus | null;
  aiNotice: string | null;
  interactive: boolean;
  canUndo: boolean;
  selectSquare: (position: Position) => void;
  undo: () => void;
  restart: () => void;
  changeMode: (mode: GameMode) => Promise<void>;
  changeDifficulty: (difficulty: Difficulty) => void;
  changeHumanSide: (side: Side) => Promise<void>;
}

export function useXiangqiGame(): XiangqiGame {
  const initial = useMemo(readSettings, []);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [selected, setSelected] = useState<Position | null>(null);
  const [mode, setMode] = useState<GameMode>(initial.mode);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [humanSide, setHumanSide] = useState<Side>(initial.humanSide);
  const [thinking, setThinking] = useState(false);
  const [aiStatus, setAiStatus] = useState<ChessAiStatus | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const aiRunId = useRef(0);

  const snapshot = useMemo(() => buildSnapshot(moves), [moves]);
  const targets = useMemo(
    () => (selected ? legalMovesFrom(snapshot.board, selected) : []),
    [snapshot.board, selected],
  );
  const humanTurn = mode === 'pvp' || snapshot.turn === humanSide;
  const interactive = snapshot.status === 'playing' && humanTurn && !thinking;
  // 人机模式至少要走出一手自己的棋，否则「悔棋」只会让 AI 重开同一手
  const canUndo = moves.length > 0 && (mode === 'pvp' || moves.some((m) => m.source === 'human'));

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ mode, difficulty, humanSide }));
  }, [mode, difficulty, humanSide]);

  useEffect(() => {
    let cancelled = false;
    fetchChessAiStatus()
      .then((status) => {
        if (!cancelled) setAiStatus(status);
      })
      .catch(() => {
        if (!cancelled) setAiStatus({ configured: false, provider: null, model: '本地引擎' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const commitMove = useCallback((move: Move, source: MoveRecord['source'], reason?: string) => {
    setMoves((previous) => {
      const board = replayBoard(previous);
      const turn: Side = previous.length % 2 === 0 ? 'red' : 'black';
      const piece = pieceAt(board, move.from.x, move.from.y);
      if (!piece || piece.side !== turn || !isLegalMove(board, move)) return previous;
      const captured = pieceAt(board, move.to.x, move.to.y);
      const record: MoveRecord = {
        move,
        piece,
        captured,
        notation: moveNotation(board, move),
        side: turn,
        source,
        reason,
      };
      return [...previous, record];
    });
    setSelected(null);
  }, []);

  const restart = useCallback(() => {
    aiRunId.current += 1;
    setMoves([]);
    setSelected(null);
    setThinking(false);
    setAiNotice(null);
  }, []);

  const selectSquare = useCallback(
    (position: Position) => {
      if (!interactive) return;
      const piece = pieceAt(snapshot.board, position.x, position.y);
      if (piece && piece.side === snapshot.turn) {
        // 再次点击同一颗棋子取消选中，换棋子则直接改选
        setSelected((current) =>
          current && current.x === position.x && current.y === position.y ? null : position,
        );
        return;
      }
      const move = targets.find(
        (candidate) => candidate.to.x === position.x && candidate.to.y === position.y,
      );
      if (move) {
        commitMove(move, 'human');
        return;
      }
      setSelected(null);
    },
    [commitMove, interactive, snapshot.board, snapshot.turn, targets],
  );

  const undo = useCallback(() => {
    aiRunId.current += 1;
    setMoves((previous) => {
      if (previous.length === 0) return previous;
      let next = previous.slice(0, -1);
      // 人机对弈退回到自己该走的位置：上一手是 AI 时连它一起退
      if (mode === 'ai') {
        while (next.length > 0 && (next.length % 2 === 0 ? 'red' : 'black') !== humanSide) {
          next = next.slice(0, -1);
        }
      }
      return next;
    });
    setSelected(null);
    setThinking(false);
    setAiNotice(null);
  }, [humanSide, mode]);

  const changeMode = useCallback(
    async (next: GameMode) => {
      if (next === mode) return;
      if (moves.length > 0) {
        const accepted = await confirm({
          title: '切换对局模式',
          message: '切换后当前棋局会重新开始。',
          confirmText: '重新开始',
        });
        if (!accepted) return;
      }
      setMode(next);
      restart();
    },
    [mode, moves.length, restart],
  );

  const changeHumanSide = useCallback(
    async (next: Side) => {
      if (next === humanSide) return;
      if (moves.length > 0) {
        const accepted = await confirm({
          title: '换边',
          message: '换边后当前棋局会重新开始。',
          confirmText: '重新开始',
        });
        if (!accepted) return;
      }
      setHumanSide(next);
      restart();
    },
    [humanSide, moves.length, restart],
  );

  const changeDifficulty = useCallback((next: Difficulty) => {
    setDifficulty(next);
  }, []);

  // 轮到 AI 时自动走棋：先让 Worker 算候选，再让大模型选一手；失败则本地引擎兜底
  useEffect(() => {
    const aiTurn = mode === 'ai' && snapshot.status === 'playing' && snapshot.turn !== humanSide;
    if (!aiTurn) {
      setThinking(false);
      return;
    }

    const runId = aiRunId.current + 1;
    aiRunId.current = runId;
    let cancelled = false;
    const controller = new AbortController();
    setThinking(true);
    setAiNotice(null);

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await requestEngineMove(snapshot.board, snapshot.turn, difficulty);
          if (cancelled || aiRunId.current !== runId) return;
          if (!result.move) {
            setThinking(false);
            return;
          }

          let chosen = result.move;
          let source: MoveRecord['source'] = 'engine';
          let reason: string | undefined;

          if (aiStatus?.configured) {
            try {
              const response = await requestChessModelMove(
                {
                  fen: boardToFen(snapshot.board, snapshot.turn, snapshot.ply),
                  side: snapshot.turn,
                  difficulty,
                  candidates: result.candidates.map((candidate) => ({
                    id: candidate.id,
                    notation: candidate.notation,
                    score: Math.round(candidate.score),
                  })),
                  history: moves.slice(-12).map((record) => record.notation),
                },
                controller.signal,
              );
              const matched = result.candidates.find((candidate) => candidate.id === response.move);
              if (matched) {
                chosen = matched.move;
                source = 'model';
                reason = response.reason;
              }
            } catch {
              if (!cancelled && aiRunId.current === runId) {
                setAiNotice('大模型这一手没有接上，已交给本地引擎。');
              }
            }
          }

          if (cancelled || aiRunId.current !== runId) return;
          setThinking(false);
          commitMove(chosen, source, reason);
        } catch {
          if (!cancelled && aiRunId.current === runId) {
            setThinking(false);
            setAiNotice('这一手没有算出来，请稍后重试或重新开局。');
          }
        }
      })();
    }, 420);

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    aiStatus,
    commitMove,
    difficulty,
    humanSide,
    mode,
    moves,
    snapshot.board,
    snapshot.ply,
    snapshot.status,
    snapshot.turn,
  ]);

  return {
    snapshot,
    moves,
    selected,
    targets,
    mode,
    difficulty,
    humanSide,
    thinking,
    aiStatus,
    aiNotice,
    interactive,
    canUndo,
    selectSquare,
    undo,
    restart,
    changeMode,
    changeDifficulty,
    changeHumanSide,
  };
}
