/**
 * 中国象棋页面：整页只放一块棋盘，对局状态、设置与棋谱收进右侧抽屉。
 * 点「全屏」后铺满视口，棋盘长边顺着页面较长的一边。
 */
import { Maximize2, Settings2 } from 'lucide-react';
import { useCallback, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';

import { confirm } from '../../../shared/store/feedback';
import { Drawer } from '../../../shared/ui/Overlay';
import { Page, PageHeader } from '../../../shared/ui/Page';
import { BoardView } from './components/BoardView';
import { FullscreenStage } from './components/FullscreenStage';
import { PlayerTag } from './components/PlayerTag';
import { ThinkingDots } from './components/ThinkingDots';
import { XiangqiPanel } from './components/XiangqiPanel';
import { playerNames, turnText } from './status';
import { SIDE_LABELS } from './types';
import { useFullscreen } from './useFullscreen';
import { useXiangqiGame } from './useXiangqiGame';
import './xiangqi.css';

/** 普通页面下棋盘外框：随卡片宽度收缩，同时不超过一屏高度的 62% */
const PAGE_FRAME: CSSProperties = {
  width: '100%',
  maxWidth: 'min(600px, 62vh)',
  aspectRatio: '9 / 10',
};

export function XiangqiPage() {
  const game = useXiangqiGame();
  const { snapshot, moves, selected, targets, mode, humanSide, thinking, aiStatus } = game;
  const [panelOpen, setPanelOpen] = useState(false);
  const closePanel = useCallback(() => setPanelOpen(false), []);
  const { fullscreen, toggle } = useFullscreen(panelOpen);

  const names = playerNames(mode, humanSide, aiStatus);
  const playing = snapshot.status === 'playing';
  const lastRecord = moves.at(-1);
  const hint = selected
    ? targets.length > 0
      ? `可选 ${targets.length} 个落点`
      : '该棋子暂无合法落点'
    : lastRecord
      ? `上一步 ${SIDE_LABELS[lastRecord.side]} ${lastRecord.notation}`
      : '点选棋子查看可落子位置';

  const handleRestart = async () => {
    if (moves.length === 0) {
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
              <div className="mb-3 flex items-center justify-between gap-2">
                <PlayerTag
                  side="red"
                  name={names.red}
                  active={playing && snapshot.turn === 'red'}
                  checked={snapshot.checkSide === 'red'}
                />
                <PlayerTag
                  side="black"
                  name={names.black}
                  active={playing && snapshot.turn === 'black'}
                  checked={snapshot.checkSide === 'black'}
                />
              </div>

              <BoardView game={game} onRestart={handleRestart} frameStyle={PAGE_FRAME} />

              <div className="mt-3 flex min-h-5 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-subtle">
                <span role="status" aria-live="polite" className="inline-flex items-center gap-1.5">
                  {thinking && <ThinkingDots />}
                  {turnText(snapshot, mode, humanSide, thinking)}
                </span>
                <span className="text-line" aria-hidden="true">
                  ·
                </span>
                <span>{hint}</span>
              </div>
            </section>
          </div>
        </Page>
      )}

      <Drawer open={panelOpen} onClose={closePanel} title="对局">
        <XiangqiPanel game={game} onRestart={handleRestart} />
      </Drawer>
    </>
  );
}
