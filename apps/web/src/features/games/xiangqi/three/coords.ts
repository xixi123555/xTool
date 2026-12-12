/**
 * 立体棋盘的坐标换算：棋盘格坐标（x 0-8、y 0-9）与三维世界坐标互转。
 *
 * 世界坐标以棋盘中心为原点、一格一个单位、y 轴朝上，红方在 +z 一侧；
 * 棋盘木板、棋子、小狗都按这一套换算摆放，改比例只需要动这里。
 */

/** 木板尺寸：格线区 8 格宽、9 格深，四周各留 0.5 个单位的边 */
export const PLATE = { width: 9, depth: 10 } as const;

/** 格线区中心相对棋盘中心的偏移 */
const HALF_FILES = 4;
const HALF_RANKS = 4.5;

export interface WorldPoint {
  x: number;
  z: number;
}

/** 棋盘格坐标 → 世界坐标（水平方向） */
export function boardToWorld(x: number, y: number): WorldPoint {
  return { x: x - HALF_FILES, z: y - HALF_RANKS };
}

/**
 * 世界坐标 → 最近的棋盘格交点；离交点超过半格或落在棋盘外返回 null。
 * 点击棋盘时用它把射线落点换成棋子坐标。
 */
export function worldToBoard(x: number, z: number): { x: number; y: number } | null {
  const gridX = Math.round(x + HALF_FILES);
  const gridY = Math.round(z + HALF_RANKS);
  if (gridX < 0 || gridX > 8 || gridY < 0 || gridY > 9) return null;
  if (Math.abs(x + HALF_FILES - gridX) > 0.5) return null;
  if (Math.abs(z + HALF_RANKS - gridY) > 0.5) return null;
  return { x: gridX, y: gridY };
}

/** 棋子与热区共用的键 */
export function squareKey(x: number, y: number): string {
  return `${x},${y}`;
}
