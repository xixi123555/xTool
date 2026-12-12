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
  /** 语音提示（将军、吃子），默认开启 */
  voiceCue: boolean;
  /** 立体棋盘，默认开启；关掉回到平面棋盘 */
  board3d: boolean;
}

export const SETTINGS_KEY = 'xtool_xiangqi_settings';

export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'ai',
  difficulty: 'medium',
  humanSide: 'red',
  moveSound: true,
  ambience: false,
  voiceCue: true,
  board3d: true,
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
    const parsed = JSON.parse(raw) as Partial<GameSettings> & { checkVoice?: unknown };
    return {
      mode: parsed.mode === 'pvp' ? 'pvp' : 'ai',
      difficulty:
        parsed.difficulty === 'low' || parsed.difficulty === 'high' ? parsed.difficulty : 'medium',
      humanSide: parsed.humanSide === 'black' ? 'black' : 'red',
      // 老存档里没有音效字段，按默认值处理
      moveSound:
        typeof parsed.moveSound === 'boolean' ? parsed.moveSound : DEFAULT_SETTINGS.moveSound,
      ambience: typeof parsed.ambience === 'boolean' ? parsed.ambience : DEFAULT_SETTINGS.ambience,
      // 旧存档里这一项叫 checkVoice，改名后仍按原值读回
      voiceCue:
        typeof parsed.voiceCue === 'boolean'
          ? parsed.voiceCue
          : typeof parsed.checkVoice === 'boolean'
            ? parsed.checkVoice
            : DEFAULT_SETTINGS.voiceCue,
      board3d: typeof parsed.board3d === 'boolean' ? parsed.board3d : DEFAULT_SETTINGS.board3d,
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
