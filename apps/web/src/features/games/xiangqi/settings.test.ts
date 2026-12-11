import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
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
  it('默认走子音效与将军语音开启、背景音效关闭', () => {
    const settings = readSettings(memoryStore());
    expect(settings.moveSound).toBe(true);
    expect(settings.ambience).toBe(false);
    expect(settings.checkVoice).toBe(true);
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
    expect(settings.checkVoice).toBe(true);
  });

  it('保存后原样读回', () => {
    const store = memoryStore();
    const saved = {
      ...DEFAULT_SETTINGS,
      mode: 'pvp' as const,
      moveSound: false,
      ambience: true,
      checkVoice: false,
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
