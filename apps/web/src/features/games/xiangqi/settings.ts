/**
 * 对局设置：模式、难度、执子与音效开关，存在浏览器本地，刷新后保留。
 *
 * 读写都收在这里，纯函数、不直接碰 window，单元测试可以传入内存存储。
 */
import type { Difficulty, GameMode, Side } from './types';

export interface GameSettings {
  mode: GameMode;
  difficulty: Difficulty;
  humanSide: Side;
  /** 走子音效，默认开启 */
  moveSound: boolean;
  /** 对局背景音效，默认关闭 */
  ambience: boolean;
  /** 将军语音提示，默认开启 */
  checkVoice: boolean;
}

export const SETTINGS_KEY = 'xtool_xiangqi_settings';

export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'ai',
  difficulty: 'medium',
  humanSide: 'red',
  moveSound: true,
  ambience: false,
  checkVoice: true,
};

/** localStorage 的最小能力面，测试用内存对象顶替 */
export interface SettingsStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** 隐私模式等场景下访问 localStorage 本身就会抛错，取不到就按无存档处理 */
function browserStore(): SettingsStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readSettings(store: SettingsStore | null = browserStore()): GameSettings {
  if (!store) return DEFAULT_SETTINGS;
  try {
    const raw = store.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      mode: parsed.mode === 'pvp' ? 'pvp' : 'ai',
      difficulty:
        parsed.difficulty === 'low' || parsed.difficulty === 'high' ? parsed.difficulty : 'medium',
      humanSide: parsed.humanSide === 'black' ? 'black' : 'red',
      // 老存档里没有音效字段，按默认值处理
      moveSound:
        typeof parsed.moveSound === 'boolean' ? parsed.moveSound : DEFAULT_SETTINGS.moveSound,
      ambience: typeof parsed.ambience === 'boolean' ? parsed.ambience : DEFAULT_SETTINGS.ambience,
      checkVoice:
        typeof parsed.checkVoice === 'boolean' ? parsed.checkVoice : DEFAULT_SETTINGS.checkVoice,
    };
  } catch {
    // 存档损坏时不阻断对局，直接用默认值
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(
  settings: GameSettings,
  store: SettingsStore | null = browserStore(),
): void {
  if (!store) return;
  try {
    store.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 存不下（如存储已满）就只在本次会话内生效
  }
}
