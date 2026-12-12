/**
 * 吃子飞行：被吃的棋子从棋盘上飞到吃子一方的战果托盘里，落进托盘后才出现在战果里。
 *
 * 托盘是页面元素、画布到不了那儿，所以飞行用页面上的临时元素做：
 * 立体棋盘报出被吃位置在屏幕上的坐标，这里按飞行弧线把它送进托盘。
 */
import { create } from 'zustand';

import { capturedTrays } from './captured';
import type { MoveRecord, Piece, Side } from './types';

export interface CaptureFlight {
  id: number;
  /** 被吃掉的棋子 */
  piece: Piece;
  /** 吃子的一方：飞到它的托盘 */
  owner: Side;
  /** 起点：被吃位置在页面上的坐标与棋子直径（px） */
  from: { x: number; y: number; size: number };
  /** 终点：托盘里这颗棋子将要占的位置（px） */
  to: { x: number; y: number };
  /** 落到托盘时相对起飞尺寸的缩放，和托盘里的棋子一样大 */
  endScale: number;
  /** 落地时的旋转角度，与托盘里的棋子朝向一致 */
  rotate: number;
}

interface CaptureFlightState {
  flight: CaptureFlight | null;
  request: (input: Omit<CaptureFlight, 'id' | 'to' | 'endScale'>) => void;
  clear: () => void;
}

let nextId = 1;

/**
 * 托盘里这颗棋子将要占的位置：它已经在托盘里占好了位（只是隐藏着），
 * 直接量它的位置，飞过去就正是它出现的地方。
 */
function traySlot(owner: Side): { x: number; y: number; size: number } | null {
  const element = document.querySelector<HTMLElement>(
    `[data-captured-tray="${owner}"] [data-captured-slot]`,
  );
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  if (rect.width === 0) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, size: rect.width };
}

export const useCaptureFlight = create<CaptureFlightState>((set) => ({
  flight: null,
  request: (input) => {
    const slot = traySlot(input.owner);
    if (!slot) return;
    set({
      flight: {
        ...input,
        to: { x: slot.x, y: slot.y },
        // 落到托盘时缩成托盘棋子那么大，接上去看不出是两颗
        endScale: Math.min(1.2, Math.max(0.4, slot.size / input.from.size)),
        id: nextId++,
      },
    });
  },
  clear: () => set({ flight: null }),
}));

/**
 * 托盘里的战果：被吃的棋子还在小狗背上或正在飞向托盘时先不显示，
 * 落进托盘后再出现，飞行元素与托盘棋子正好接上。
 */
export function useCapturedTrays(moves: MoveRecord[], carrying: boolean) {
  const flight = useCaptureFlight((state) => state.flight);
  const last = moves.at(-1);
  const pending = last?.captured && (carrying || flight) ? last.side : null;
  return capturedTrays(moves, pending);
}
