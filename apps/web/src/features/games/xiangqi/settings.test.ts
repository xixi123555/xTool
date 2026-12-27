import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  carrySeconds,
  readSettings,
  saveSettings,
  type SettingsStore,
} from './settings';

function memoryStore(initial?: string): SettingsStore & { value: string | null } {
  return {
    value: initial ?? null,
    getItem(key) {
      return key === SETTINGS_KEY ? this.value : null;
    },
    setItem(key, value) {
      if (key === SETTINGS_KEY) this.value = value;
    },
  };
}

describe('对局设置', () => {
  it('默认走子音效与语音提示开启、背景音效关闭', () => {
    const settings = readSettings(memoryStore());
    expect(settings.moveSound).toBe(true);
    expect(settings.ambience).toBe(false);
    expect(settings.voiceCue).toBe(true);
    expect(settings.board3d).toBe(false);
    expect(settings).toEqual(DEFAULT_SETTINGS);
  });

  it('没有本地存储时用默认值且不报错', () => {
    expect(readSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS, null)).not.toThrow();
  });

  it('老存档没有音效字段时沿用默认值', () => {
    const store = memoryStore(JSON.stringify({ mode: 'pvp', humanSide: 'black' }));
    const settings = readSettings(store);
    expect(settings.mode).toBe('pvp');
    expect(settings.humanSide).toBe('black');
    expect(settings.moveSound).toBe(true);
    expect(settings.ambience).toBe(false);
    expect(settings.voiceCue).toBe(true);
    expect(settings.board3d).toBe(false);
  });

  it('旧版本存档里的默认立体棋盘自动回到新的平面默认值', () => {
    const legacy = memoryStore(
      JSON.stringify({ board3d: true, moveSound: true, voiceCue: true, mode: 'ai' }),
    );
    expect(readSettings(legacy).board3d).toBe(false);
  });

  it('新版本里手动打开立体棋盘后，刷新仍能读回', () => {
    const store = memoryStore();
    saveSettings({ ...DEFAULT_SETTINGS, board3d: true }, store);
    expect(readSettings(store).board3d).toBe(true);
    saveSettings({ ...DEFAULT_SETTINGS, board3d: false }, store);
    expect(readSettings(store).board3d).toBe(false);
  });

  it('走子速度默认 50，越界或非数字时回落到默认值', () => {
    expect(readSettings(memoryStore()).carrySpeed).toBe(50);
    expect(readSettings(memoryStore(JSON.stringify({ carrySpeed: 180 }))).carrySpeed).toBe(100);
    expect(readSettings(memoryStore(JSON.stringify({ carrySpeed: -20 }))).carrySpeed).toBe(0);
    expect(readSettings(memoryStore(JSON.stringify({ carrySpeed: 'fast' }))).carrySpeed).toBe(50);
  });

  it('速度档位换算成时长：50 是基准，越大越快', () => {
    expect(carrySeconds(50)).toBeCloseTo(0.36);
    const fast = carrySeconds(100);
    const slow = carrySeconds(0);
    expect(fast).toBeLessThan(0.2);
    expect(slow).toBeGreaterThan(1);
    expect(carrySeconds(75)).toBeLessThan(carrySeconds(50));
    expect(carrySeconds(25)).toBeGreaterThan(carrySeconds(50));
  });

  it('每格用时相同时，走两格的时间是一格的两倍', () => {
    expect(carrySeconds(50, 2)).toBeCloseTo(carrySeconds(50, 1) * 2);
    expect(carrySeconds(50, Math.SQRT2)).toBeCloseTo(carrySeconds(50, 1) * Math.SQRT2);
    // 距离非法时按一格算
    expect(carrySeconds(50, 0)).toBeCloseTo(carrySeconds(50, 1));
    expect(carrySeconds(50, Number.NaN)).toBeCloseTo(carrySeconds(50, 1));
  });

  it('每格用时是否相同的开关默认关闭、能存能读', () => {
    expect(readSettings(memoryStore()).uniformStep).toBe(false);
    const store = memoryStore();
    saveSettings({ ...DEFAULT_SETTINGS, uniformStep: true }, store);
    expect(readSettings(store).uniformStep).toBe(true);
    expect(readSettings(memoryStore(JSON.stringify({ uniformStep: 'yes' }))).uniformStep).toBe(
      false,
    );
  });

  it('非法档位按基准处理', () => {
    expect(carrySeconds(Number.NaN)).toBeCloseTo(0.36);
    expect(carrySeconds(200)).toBeCloseTo(carrySeconds(100));
  });

  it('旧存档里的 checkVoice 改名后仍按原值读回', () => {
    const store = memoryStore(JSON.stringify({ checkVoice: false }));
    expect(readSettings(store).voiceCue).toBe(false);
  });

  it('保存后原样读回', () => {
    const store = memoryStore();
    const saved = {
      ...DEFAULT_SETTINGS,
      mode: 'pvp' as const,
      moveSound: false,
      ambience: true,
      voiceCue: false,
    };
    saveSettings(saved, store);
    expect(readSettings(store)).toEqual(saved);
  });

  it('存档损坏时回退到默认值', () => {
    expect(readSettings(memoryStore('{不是 JSON'))).toEqual(DEFAULT_SETTINGS);
  });

  it('字段值非法时逐项回退', () => {
    const store = memoryStore(
      JSON.stringify({ mode: 'other', difficulty: 'extreme', humanSide: 1, moveSound: 'yes' }),
    );
    expect(readSettings(store)).toEqual(DEFAULT_SETTINGS);
  });
});
