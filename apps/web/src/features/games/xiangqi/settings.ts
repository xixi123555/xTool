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
  /** 语音播报（杀法、将军、终局与吃子），默认开启 */
  voiceCue: boolean;
  /** 立体棋盘，默认关闭；想在设置里体验立体效果时再手动打开 */
  board3d: boolean;
  /** 走子速度档位：0 最慢、100 最快、50 是原来的手感 */
  carrySpeed: number;
  /** 每格用时是否相同：开启后走两格用的时间是走一格的两倍，默认关闭 */
  uniformStep: boolean;
}

export const SETTINGS_KEY = 'xtool_xiangqi_settings';
/** 2 起记录用户对立体棋盘的显式选择，旧版本缺省的 true 不再沿用 */
const SETTINGS_SCHEMA_VERSION = 2;

export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'ai',
  difficulty: 'medium',
  humanSide: 'red',
  moveSound: true,
  ambience: false,
  voiceCue: true,
  board3d: false,
  carrySpeed: 50,
  uniformStep: false,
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
    const parsed = JSON.parse(raw) as Partial<GameSettings> & {
      checkVoice?: unknown;
      settingsVersion?: unknown;
    };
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
      // 旧版默认把立体棋盘存成 true；只有新版本里用户亲手改过的选择才保留
      board3d:
        parsed.settingsVersion === SETTINGS_SCHEMA_VERSION && typeof parsed.board3d === 'boolean'
          ? parsed.board3d
          : DEFAULT_SETTINGS.board3d,
      carrySpeed:
        typeof parsed.carrySpeed === 'number' && Number.isFinite(parsed.carrySpeed)
          ? Math.min(100, Math.max(0, Math.round(parsed.carrySpeed)))
          : DEFAULT_SETTINGS.carrySpeed,
      uniformStep:
        typeof parsed.uniformStep === 'boolean' ? parsed.uniformStep : DEFAULT_SETTINGS.uniformStep,
    };
  } catch {
    // 存档损坏时不阻断对局，直接用默认值
    return DEFAULT_SETTINGS;
  }
}

/** 基准档位（50）下一次走子的时长，其余档位按倍率换算 */
const CARRY_SECONDS_AT_BASE = 0.36;

/**
 * 走子速度档位（0 最慢、100 最快、50 是基准）换算成这一程用的秒数。
 *
 * 用 2 的指数曲线：档位每差 28 速度翻一倍，0 档约 1.2 秒、100 档约 0.1 秒，
 * 中间段手感均匀，不会出现调两格跨度就翻倍的情况。
 * steps 是这一程的距离（格），默认按一格算；开启「每格用时相同」时按实际距离放大。
 */
export function carrySeconds(carrySpeed: number, steps = 1): number {
  const level = Number.isFinite(carrySpeed) ? Math.min(100, Math.max(0, carrySpeed)) : 50;
  const distance = Number.isFinite(steps) && steps > 0 ? steps : 1;
  return CARRY_SECONDS_AT_BASE * 2 ** ((50 - level) / 28) * distance;
}

export function saveSettings(
  settings: GameSettings,
  store: SettingsStore | null = browserStore(),
): void {
  if (!store) return;
  try {
    store.setItem(
      SETTINGS_KEY,
      JSON.stringify({ ...settings, settingsVersion: SETTINGS_SCHEMA_VERSION }),
    );
  } catch {
    // 存不下（如存储已满）就只在本次会话内生效
  }
}
