/**
 * 吃子飞行：被吃的棋子从棋盘上飞到吃子一方的战果托盘里，落进托盘后才出现在战果里。
 *
 * 托盘是页面元素、画布到不了那儿，所以飞行用页面上的临时元素做：
 * 立体棋盘报出被吃位置在屏幕上的坐标，这里按飞行弧线把它送进托盘。
 */
import { create } from 'zustand';

import { capturedFrom } from './captured';
import type { MoveRecord, Piece, Side } from './types';

export interface CaptureFlight {
  id: number;
  /** 被吃掉的棋子 */
  piece: Piece;
  /** 吃子的一方：飞到它的托盘 */
  owner: Side;
  /** 起点：被吃位置在页面上的坐标与棋子直径（px） */
  from: { x: number; y: number; size: number };
  /** 终点：托盘中心（px） */
  to: { x: number; y: number };
  /** 落地时的旋转角度，与托盘里的棋子朝向一致 */
  rotate: number;
}

interface CaptureFlightState {
  flight: CaptureFlight | null;
  request: (input: Omit<CaptureFlight, 'id' | 'to'>) => void;
  clear: () => void;
}

let nextId = 1;

/** 托盘在页面上的中心位置；托盘还没渲染时不飞，棋子直接出现在战果里 */
function trayCenter(owner: Side): { x: number; y: number } | null {
  const element = document.querySelector<HTMLElement>(`[data-captured-tray="${owner}"]`);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export const useCaptureFlight = create<CaptureFlightState>((set) => ({
  flight: null,
  request: (input) => {
    const to = trayCenter(input.owner);
    if (!to) return;
    set({ flight: { ...input, to, id: nextId++ } });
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
  return capturedFrom(moves, pending);
}
