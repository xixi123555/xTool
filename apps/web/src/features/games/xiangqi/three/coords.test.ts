import { describe, expect, it } from 'vitest';

import { boardToWorld, squareKey } from './coords';

describe('立体棋盘坐标换算', () => {
  it('棋盘四角落在木板范围内', () => {
    expect(boardToWorld(0, 0)).toEqual({ x: -4, z: -4.5 });
    expect(boardToWorld(8, 9)).toEqual({ x: 4, z: 4.5 });
  });

  it('相邻交叉点在横竖方向都正好差一格', () => {
    const left = boardToWorld(3, 5);
    const right = boardToWorld(4, 5);
    const down = boardToWorld(3, 6);
    expect(right.x - left.x).toBe(1);
    expect(right.z).toBe(left.z);
    expect(down.z - left.z).toBe(1);
    expect(down.x).toBe(left.x);
  });

  it('棋盘关于中心对称，红方在 +z 一侧', () => {
    const corner = boardToWorld(0, 9);
    expect(corner.x).toBe(-4);
    expect(corner.z).toBe(4.5);
    expect(boardToWorld(0, 0).z).toBe(-4.5);
  });

  it('每个交叉点的键互不相同', () => {
    const keys = new Set<string>();
    for (let y = 0; y < 10; y += 1) {
      for (let x = 0; x < 9; x += 1) keys.add(squareKey(x, y));
    }
    expect(keys.size).toBe(90);
    expect(keys.has('0,0')).toBe(true);
    expect(keys.has('8,9')).toBe(true);
  });
});
