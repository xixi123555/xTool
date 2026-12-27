/**
 * 中国象棋页面：整页只放一块棋盘，对局状态、设置与棋谱收进右侧抽屉。
 * 双方的名牌和战果分列棋盘上下，棋盘下方是行棋提示与悔棋。
 * 点「全屏」后铺满视口，棋盘长边顺着页面较长的一边。
 */
import { Lightbulb, Maximize2, Settings2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';

import { confirm } from '../../../shared/store/feedback';
import { Drawer } from '../../../shared/ui/Overlay';
import { Page, PageHeader } from '../../../shared/ui/Page';
import { useCaptureFlight, useCapturedTrays } from './captureFlight';
import { BoardView } from './components/BoardView';
import { CaptureFlight } from './components/CaptureFlight';
import { CapturedTray } from './components/CapturedTray';
import { FullscreenStage } from './components/FullscreenStage';
import { PlayerTag } from './components/PlayerTag';
import { ThinkingDots } from './components/ThinkingDots';
import { XiangqiPanel } from './components/XiangqiPanel';
import { endReasonText, playerNames, turnText } from './status';
import { SIDE_LABELS } from './types';
import { useFullscreen } from './useFullscreen';
import { useXiangqiGame } from './useXiangqiGame';

/** 平面棋盘的外框：9:10，随卡片宽度收缩，给上下两条名牌与战果留出位置 */
const PAGE_FRAME_2D: CSSProperties = {
  width: '100%',
  maxWidth: 'min(600px, calc(62vh - 56px))',
  aspectRatio: '9 / 10',
};
/** 立体棋盘斜看着更宽矮，外框按投影比例放宽，棋盘能占满卡片宽度 */
const PAGE_FRAME_3D: CSSProperties = {
  width: '100%',
  maxWidth: 'min(640px, calc(62vh * 1.15))',
  aspectRatio: '1.15',
};
/** 普通页面的战果棋子直径 */
const TRAY_PIECE = 28;

export function XiangqiPage() {
  const navigate = useNavigate();
  const game = useXiangqiGame();
  const { snapshot, moves, selected, targets, mode, humanSide, thinking, aiStatus } = game;
  const [panelOpen, setPanelOpen] = useState(false);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const { fullscreen, toggle } = useFullscreen(panelOpen);

  const names = playerNames(mode, humanSide, aiStatus);
  const playing = snapshot.status === 'playing';
  // 被吃的棋子还在飞的时候，托盘先不显示，等它落下来再出现
  const captured = useCapturedTrays(moves, game.carrying);
  const clearCaptureFlight = useCaptureFlight((state) => state.clear);
  useEffect(() => {
    // 悔棋、重开或走了新的一手，之前那一颗还在飞的棋子就别飞了
    clearCaptureFlight();
  }, [clearCaptureFlight, moves.length]);
  const lastRecord = moves.at(-1);
  const lastMoveHint = lastRecord
    ? `上一步 ${SIDE_LABELS[lastRecord.side]} ${lastRecord.notation}${
        game.tactic ? ` · ${game.tactic.label}` : ''
      }`
    : '点选棋子查看可落子位置';
  let hint = lastMoveHint;
  if (!playing) hint = endReasonText(snapshot.endReason) ?? lastMoveHint;
  else if (game.hinting) hint = '正在支招…';
  else if (game.hintError) hint = game.hintError;
  else if (game.hint) hint = `支招：${game.hint.notation}`;
  else if (selected) {
    hint = targets.length > 0 ? `可选 ${targets.length} 个落点` : '该棋子暂无合法落点';
  }

  const handleRestart = async () => {
    // 对局已经结束时不必再确认「当前棋局会被清空」
    if (moves.length === 0 || snapshot.status !== 'playing') {
      game.restart();
      return;
    }
    const accepted = await confirm({
      title: '重新开始',
      message: '当前棋局会被清空。',
      confirmText: '重新开始',
    });
    if (accepted) game.restart();
  };

  return (
    <>
      {fullscreen ? (
        createPortal(
          <FullscreenStage
            game={game}
            onExit={toggle}
            onOpenPanel={() => setPanelOpen(true)}
            onRestart={handleRestart}
          />,
          document.body,
        )
      ) : (
        <Page>
          <div className="mx-auto w-full max-w-[640px]">
            <PageHeader
              title="中国象棋"
              description="双人对弈，或与 AI 过招。"
              actions={
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => navigate('/games/xiangqi/online')}
                  >
                    在线对弈
                  </button>
                  <button type="button" className="btn-secondary" onClick={toggle}>
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                    全屏
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setPanelOpen(true)}
                    aria-haspopup="dialog"
                  >
                    <Settings2 className="h-4 w-4" aria-hidden="true" />
                    对局设置
                  </button>
                </>
              }
            />

            <section className="card p-3 sm:p-4">
              {/* 黑方在上：名牌后面是黑方已经吃掉的棋子 */}
              <div className="mb-3 flex min-w-0 items-center gap-2">
                <PlayerTag
                  side="black"
                  name={names.black}
                  active={playing && snapshot.turn === 'black'}
                  checked={snapshot.checkSide === 'black'}
                />
                <CapturedTray
                  owner="black"
                  pieces={captured.black.pieces}
                  pendingIndex={captured.black.pendingIndex}
                  pieceSize={TRAY_PIECE}
                />
              </div>

              <BoardView game={game} frameStyle={game.board3d ? PAGE_FRAME_3D : PAGE_FRAME_2D} />

              {/* 红方在下：名牌后面是红方已经吃掉的棋子 */}
              <div className="mt-3 flex min-w-0 items-center gap-2">
                <PlayerTag
                  side="red"
                  name={names.red}
                  active={playing && snapshot.turn === 'red'}
                  checked={snapshot.checkSide === 'red'}
                />
                <CapturedTray
                  owner="red"
                  pieces={captured.red.pieces}
                  pendingIndex={captured.red.pendingIndex}
                  pieceSize={TRAY_PIECE}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p className="flex min-h-5 min-w-0 flex-1 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-subtle">
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1.5"
                  >
                    {thinking && <ThinkingDots />}
                    {turnText(snapshot, mode, humanSide, thinking)}
                  </span>
                  <span className="text-line" aria-hidden="true">
                    ·
                  </span>
                  <span>{hint}</span>
                </p>
                {!playing && (
                  <button
                    type="button"
                    className="btn-primary h-8 flex-shrink-0 px-3 text-xs"
                    onClick={() => void handleRestart()}
                  >
                    再来一局
                  </button>
                )}
                {playing && game.requestHint && (
                  <button
                    type="button"
                    className="btn-secondary h-8 flex-shrink-0 px-3 text-xs"
                    onClick={game.requestHint}
                    disabled={!game.interactive || game.hinting}
                  >
                    <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                    {game.hinting ? '支招中' : '支招'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary h-8 flex-shrink-0 px-3 text-xs"
                  onClick={game.undo}
                  disabled={!game.canUndo}
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  悔棋
                </button>
              </div>
            </section>
          </div>
        </Page>
      )}

      <CaptureFlight />

      <Drawer open={panelOpen} onClose={closePanel} title="对局">
        <XiangqiPanel game={game} onRestart={handleRestart} />
      </Drawer>
    </>
  );
}
