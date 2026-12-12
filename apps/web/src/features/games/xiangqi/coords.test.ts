import { describe, expect, it } from 'vitest';

import { boardToWorld, worldToBoard } from './three/coords';

describe('棋盘坐标与三维世界坐标互转', () => {
  it('每个交点来回转换都回到自己', () => {
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 9; x += 1) {
        const world = boardToWorld(x, y);
        expect(worldToBoard(world.x, world.z)).toEqual({ x, y });
      }
    }
  });

  it('格内偏移不超过半格仍吸附到最近交点', () => {
    const spot = boardToWorld(3, 5);
    expect(worldToBoard(spot.x + 0.3, spot.z - 0.4)).toEqual({ x: 3, y: 5 });
  });

  it('棋盘外的点不返回落点', () => {
    expect(worldToBoard(-5.2, 0)).toBeNull();
    expect(worldToBoard(5.2, 0)).toBeNull();
    expect(worldToBoard(0, 5.2)).toBeNull();
    expect(worldToBoard(0, -5.4)).toBeNull();
  });
});
