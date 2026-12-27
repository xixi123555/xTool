/**
 * 中国象棋对局状态：棋谱、选中格、可落子提示、悔棋与人机回合调度。
 *
 * 规则计算都在纯函数里，这里只维护「棋谱记录」这一个真源；
 * 局面、轮次、胜负由 gameState 推导，避免多处状态不同步。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { confirm } from '../../../shared/store/feedback';
import { playGameVoice, stopAnnouncer } from './announcer';
import { fetchChessAiStatus, requestChessModelMove, type ChessAiStatus } from './api';
import { boardToFen, pieceAt } from './board';
import { requestEngineMove } from './engineClient';
import { buildSnapshot, replayBoard } from './gameState';
import { moveNotation } from './notation';
import { isLegalMove, legalMovesFrom } from './rules';
import { readSettings, saveSettings } from './settings';
import { playCueAccent, playMoveSound, setAmbience as applyAmbience } from './sound';
import { detectLastTactic, type TacticalCue } from './tactics';
import type { Difficulty, GameMode, Move, MoveRecord, Position, Side } from './types';
import { voiceGroupForMove } from './voiceCues';

export interface HintMove {
  move: Move;
  notation: string;
}

export interface XiangqiGame {
  snapshot: ReturnType<typeof buildSnapshot>;
  moves: MoveRecord[];
  selected: Position | null;
  targets: Move[];
  mode: GameMode;
  difficulty: Difficulty;
  humanSide: Side;
  moveSound: boolean;
  ambience: boolean;
  voiceCue: boolean;
  board3d: boolean;
  carrySpeed: number;
  uniformStep: boolean;
  /** 走子动画进行中：棋子还没到目标格，不能走下一步 */
  carrying: boolean;
  thinking: boolean;
  aiStatus: ChessAiStatus | null;
  aiNotice: string | null;
  /** 最后一手形成的杀法/得子提示；没有则为 null */
  tactic: TacticalCue | null;
  /** 本机支招：高亮推荐的一手并自动选中起点；在线对局为 null */
  hint: HintMove | null;
  hinting: boolean;
  hintError: string | null;
  requestHint: (() => void) | null;
  interactive: boolean;
  canUndo: boolean;
  selectSquare: (position: Position) => void;
  undo: () => void;
  restart: () => void;
  changeMode: (mode: GameMode) => Promise<void>;
  changeDifficulty: (difficulty: Difficulty) => void;
  changeHumanSide: (side: Side) => Promise<void>;
  changeMoveSound: (on: boolean) => void;
  changeAmbience: (on: boolean) => void;
  changeVoiceCue: (on: boolean) => void;
  changeBoard3d: (on: boolean) => void;
  changeCarrySpeed: (value: number) => void;
  changeUniformStep: (on: boolean) => void;
  setCarrying: (running: boolean) => void;
}

export function useXiangqiGame(): XiangqiGame {
  const initial = useMemo(readSettings, []);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [selected, setSelected] = useState<Position | null>(null);
  const [mode, setMode] = useState<GameMode>(initial.mode);
  const [difficulty, setDifficulty] = useState<Difficulty>(initial.difficulty);
  const [humanSide, setHumanSide] = useState<Side>(initial.humanSide);
  const [moveSound, setMoveSound] = useState(initial.moveSound);
  const [ambience, setAmbience] = useState(initial.ambience);
  const [voiceCue, setVoiceCue] = useState(initial.voiceCue);
  const [board3d, setBoard3d] = useState(initial.board3d);
  const [carrySpeed, setCarrySpeed] = useState(initial.carrySpeed);
  const [uniformStep, setUniformStep] = useState(initial.uniformStep);
  const [carrying, setCarrying] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [aiStatus, setAiStatus] = useState<ChessAiStatus | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [hint, setHint] = useState<HintMove | null>(null);
  const [hinting, setHinting] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);
  const aiRunId = useRef(0);
  const hintRunId = useRef(0);
  const voiceCueRef = useRef(voiceCue);
  voiceCueRef.current = voiceCue;

  const snapshot = useMemo(() => buildSnapshot(moves), [moves]);
  const tactic = useMemo(() => detectLastTactic(moves), [moves]);
  const targets = useMemo(
    () => (selected ? legalMovesFrom(snapshot.board, selected) : []),
    [snapshot.board, selected],
  );
  const humanTurn = mode === 'pvp' || snapshot.turn === humanSide;
  // 小狗还在驮棋子的路上时，双方都不能走下一步，等棋子落格再放行
  const interactive =
    snapshot.status === 'playing' && humanTurn && !thinking && !carrying && !hinting;
  // 人机模式至少要走出一手自己的棋，否则「悔棋」只会让 AI 重开同一手
  const canUndo = moves.length > 0 && (mode === 'pvp' || moves.some((m) => m.source === 'human'));

  useEffect(() => {
    saveSettings({
      mode,
      difficulty,
      humanSide,
      moveSound,
      ambience,
      voiceCue,
      board3d,
      carrySpeed,
      uniformStep,
    });
  }, [
    mode,
    difficulty,
    humanSide,
    moveSound,
    ambience,
    voiceCue,
    board3d,
    carrySpeed,
    uniformStep,
  ]);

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
    hintRunId.current += 1;
    setHint(null);
    setHinting(false);
    setHintError(null);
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
    hintRunId.current += 1;
    setMoves([]);
    setSelected(null);
    setThinking(false);
    setAiNotice(null);
    setHint(null);
    setHinting(false);
    setHintError(null);
    setCarrying(false);
    stopAnnouncer();
  }, []);

  const selectSquare = useCallback(
    (position: Position) => {
      if (!interactive) return;
      hintRunId.current += 1;
      setHint(null);
      setHintError(null);
      const piece = pieceAt(snapshot.board, position.x, position.y);
      if (piece && piece.side === snapshot.turn) {
        if (moveSound) playCueAccent('select');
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
    [commitMove, interactive, moveSound, snapshot.board, snapshot.turn, targets],
  );

  const undo = useCallback(() => {
    aiRunId.current += 1;
    hintRunId.current += 1;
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
    setHint(null);
    setHinting(false);
    setHintError(null);
    setCarrying(false);
    stopAnnouncer();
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

  const changeMoveSound = useCallback((on: boolean) => {
    setMoveSound(on);
    // 打开时响一下试听，确认音量合适
    if (on) playMoveSound('move');
  }, []);

  const changeAmbience = useCallback((on: boolean) => {
    setAmbience(on);
  }, []);

  const changeVoiceCue = useCallback((on: boolean) => {
    setVoiceCue(on);
    // 打开时用新语音播报一次试听，让玩家马上知道这是什么声音
    if (on) playGameVoice('voice-enabled');
    else stopAnnouncer();
  }, []);

  const changeBoard3d = useCallback((on: boolean) => {
    setBoard3d(on);
  }, []);

  const changeCarrySpeed = useCallback((value: number) => {
    setCarrySpeed(Math.min(100, Math.max(0, Math.round(value))));
  }, []);

  const changeUniformStep = useCallback((on: boolean) => {
    setUniformStep(on);
  }, []);

  // 只有新增一手时响，悔棋与重开不响
  const soundedCount = useRef(0);
  useEffect(() => {
    if (moves.length <= soundedCount.current) {
      soundedCount.current = moves.length;
      return;
    }
    soundedCount.current = moves.length;
    const latest = moves.at(-1);
    if (moveSound && latest) playMoveSound(latest.captured ? 'capture' : 'move');
    if (voiceCue && latest) {
      const group = voiceGroupForMove({
        tactic,
        status: snapshot.status,
        endReason: snapshot.endReason,
        longCheckSide: snapshot.longCheckSide,
        checkSide: snapshot.checkSide,
        captured: Boolean(latest.captured),
        mode,
        humanSide,
      });
      if (group) playGameVoice(group);
    }
  }, [
    humanSide,
    mode,
    moveSound,
    moves,
    snapshot.checkSide,
    snapshot.endReason,
    snapshot.longCheckSide,
    snapshot.status,
    tactic,
    voiceCue,
  ]);

  const requestHint = useCallback(() => {
    if (!interactive || hinting) return;
    hintRunId.current += 1;
    const runId = hintRunId.current;
    setHinting(true);
    setHint(null);
    setHintError(null);
    setAiNotice(null);
    setSelected(null);

    void (async () => {
      try {
        const result = await requestEngineMove(snapshot.board, snapshot.turn, difficulty);
        if (hintRunId.current !== runId) return;
        if (!result.move) {
          setHinting(false);
          setHintError('这个局面没有可走的棋了。');
          return;
        }
        setHint({ move: result.move, notation: moveNotation(snapshot.board, result.move) });
        setSelected(result.move.from);
        setHinting(false);
        if (voiceCueRef.current) playGameVoice('hint');
      } catch {
        if (hintRunId.current !== runId) return;
        setHinting(false);
        setHintError('支招没有算出来，请再试一次。');
      }
    })();
  }, [difficulty, hinting, interactive, snapshot.board, snapshot.turn]);

  useEffect(() => {
    applyAmbience(ambience);
  }, [ambience]);

  // 离开页面时把背景音停掉，别带到别的页面
  useEffect(
    () => () => {
      applyAmbience(false);
      stopAnnouncer();
    },
    [],
  );

  // 轮到 AI 时自动走棋：先让 Worker 算候选，再让大模型选一手；失败则本地引擎兜底
  useEffect(() => {
    const aiTurn =
      mode === 'ai' && snapshot.status === 'playing' && snapshot.turn !== humanSide && !carrying;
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
    carrying,
  ]);

  return {
    snapshot,
    moves,
    selected,
    targets,
    mode,
    difficulty,
    humanSide,
    moveSound,
    ambience,
    voiceCue,
    board3d,
    carrySpeed,
    uniformStep,
    carrying,
    thinking,
    aiStatus,
    aiNotice,
    tactic,
    hint,
    hinting,
    hintError,
    requestHint,
    interactive,
    canUndo,
    selectSquare,
    undo,
    restart,
    changeMode,
    changeDifficulty,
    changeHumanSide,
    changeMoveSound,
    changeAmbience,
    changeVoiceCue,
    changeBoard3d,
    changeCarrySpeed,
    changeUniformStep,
    setCarrying,
  };
}
