import { describe, expect, it } from 'vitest';

import { hitVoice, nextScaleIndex } from './sound';

/** 固定种子的伪随机数，测试结果可复现 */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** 按顺序吐出给定的随机数 */
function sequence(...values: number[]): () => number {
  let index = 0;
  return () => {
    const value = values[index % values.length] ?? 0;
    index += 1;
    return value;
  };
}

describe('背景音的旋律', () => {
  it('每次最多跨两个音，且不出五声音阶（7 个音）', () => {
    const random = seeded(7);
    for (let previous = 0; previous < 7; previous += 1) {
      for (let round = 0; round < 200; round += 1) {
        const next = nextScaleIndex(previous, random);
        expect(Number.isInteger(next)).toBe(true);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThanOrEqual(6);
        expect(Math.abs(next - previous)).toBeLessThanOrEqual(2);
      }
    }
  });

  it('走到两端时折返', () => {
    // 依次给出两个随机数：第一个决定方向（<0.5 向下），第二个决定跨一步还是两步（<0.3 跨两步）
    expect(nextScaleIndex(0, sequence(0.4, 0.9))).toBe(1);
    expect(nextScaleIndex(6, sequence(0.6, 0.9))).toBe(5);
    expect(nextScaleIndex(0, sequence(0.4, 0.1))).toBe(2);
    expect(nextScaleIndex(6, sequence(0.6, 0.1))).toBe(4);
  });
});

describe('走子声的力度', () => {
  it('吃子比普通落子重，并且多一下轻碰', () => {
    const move = hitVoice('move', () => 0.5);
    const capture = hitVoice('capture', () => 0.5);
    expect(move.gain).toBeLessThan(capture.gain);
    expect(move.bounce).toBe(0);
    expect(capture.bounce).toBeGreaterThan(0);
  });

  it('音高只在很小范围内浮动，力度不超过 1，避免忽大忽小', () => {
    const random = seeded(3);
    for (let round = 0; round < 200; round += 1) {
      const voice = hitVoice('capture', random);
      expect(voice.pitch).toBeGreaterThanOrEqual(0.96);
      expect(voice.pitch).toBeLessThanOrEqual(1.04);
      expect(voice.gain).toBeLessThanOrEqual(1);
    }
  });
});
