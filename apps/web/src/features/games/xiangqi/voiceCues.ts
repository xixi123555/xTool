/**
 * 中国象棋的棋局语音文案与选择规则。
 *
 * 这里只放纯数据与纯函数：每句语音保存为一条预合成的 mp3，播放层在 announcer.ts。
 * 诗句的「车」按象棋读 jū、「重炮」读 chóng pào，TTS 文本里用同音字写，避免机器读成
 * 道路的车、轻重的重；棋盘文案仍由 tactics.ts 提供，不用这些同音字。
 */
import type { GameEndReason, GameMode, GameStatus, Side, TacticKind, TacticalCue } from './types';

export type VoiceGroup =
  | 'double-rook-mate'
  | 'double-cannon-check'
  | 'double-cannon-mate'
  | 'sleeping-horse-check'
  | 'sleeping-horse-mate'
  | 'corner-horse-check'
  | 'corner-horse-mate'
  | 'hunt-rook-capture'
  | 'hunt-rook-force'
  | 'check'
  | 'checkmate'
  | 'capture'
  | 'long-check-warning'
  | 'long-check-loss'
  | 'stalemate'
  | 'hint'
  | 'voice-enabled'
  | 'win-red'
  | 'win-black'
  | 'you-win'
  | 'ai-win'
  | 'draw'
  | 'draw-no-capture'
  | 'draw-repetition'
  | 'draw-insufficient';

export interface VoiceVariant {
  /** assets/voice 下的文件名 */
  file: string;
  /** 送去在线 TTS 的文本；同音字只影响读音，不展示在界面上 */
  say: string;
}

/** 所有语音文件都由 edge-tts 的 zh-CN-YunjianNeural 在线语音预合成 */
export const VOICE_VARIANTS: Record<VoiceGroup, readonly VoiceVariant[]> = {
  'double-rook-mate': [
    { file: 'double-rook-mate-1.mp3', say: '双驹错，绝杀！' },
    { file: 'double-rook-mate-2.mp3', say: '双驹错，漂亮！' },
  ],
  'double-cannon-check': [
    { file: 'double-cannon-check-1.mp3', say: '虫炮，将军！' },
    { file: 'double-cannon-check-2.mp3', say: '虫炮轰门，将军！' },
  ],
  'double-cannon-mate': [
    { file: 'double-cannon-mate-1.mp3', say: '虫炮，绝杀！' },
    { file: 'double-cannon-mate-2.mp3', say: '双重炮发威，绝杀！' },
  ],
  'sleeping-horse-check': [
    { file: 'sleeping-horse-check-1.mp3', say: '卧槽马，将军！' },
    { file: 'sleeping-horse-check-2.mp3', say: '卧槽马，好棋！' },
  ],
  'sleeping-horse-mate': [{ file: 'sleeping-horse-mate-1.mp3', say: '卧槽马，绝杀！' }],
  'corner-horse-check': [
    { file: 'corner-horse-check-1.mp3', say: '挂角马，将军！' },
    { file: 'corner-horse-check-2.mp3', say: '挂角马，好棋！' },
  ],
  'corner-horse-mate': [{ file: 'corner-horse-mate-1.mp3', say: '挂角马，绝杀！' }],
  'hunt-rook-capture': [
    { file: 'hunt-rook-capture-1.mp3', say: '打死驹，得子！' },
    { file: 'hunt-rook-capture-2.mp3', say: '好棋，打死驹！' },
  ],
  'hunt-rook-force': [
    { file: 'hunt-rook-force-1.mp3', say: '打死驹，跑不掉！' },
    { file: 'hunt-rook-force-2.mp3', say: '这驹，死定了！' },
  ],
  check: [
    { file: 'check-1.mp3', say: '将军！' },
    { file: 'check-2.mp3', say: '将你一军！' },
  ],
  checkmate: [
    { file: 'checkmate-1.mp3', say: '绝杀！' },
    { file: 'checkmate-2.mp3', say: '漂亮，绝杀！' },
  ],
  capture: [
    { file: 'capture-1.mp3', say: '吃！' },
    { file: 'capture-2.mp3', say: '拿下了！' },
  ],
  'long-check-warning': [{ file: 'long-check-warning-1.mp3', say: '长将违例，快变着！' }],
  'long-check-loss': [{ file: 'long-check-loss-1.mp3', say: '长将违例，本局判负！' }],
  stalemate: [{ file: 'stalemate-1.mp3', say: '困毙，胜负已分！' }],
  hint: [{ file: 'hint-1.mp3', say: '支招！看好了！' }],
  'voice-enabled': [{ file: 'voice-enabled-1.mp3', say: '语音提示已开启！' }],
  'win-red': [{ file: 'win-red-1.mp3', say: '红方胜！' }],
  'win-black': [{ file: 'win-black-1.mp3', say: '黑方胜！' }],
  'you-win': [
    { file: 'you-win-1.mp3', say: '漂亮，你赢了！' },
    { file: 'you-win-2.mp3', say: '好棋，拿下！' },
  ],
  'ai-win': [
    { file: 'ai-win-1.mp3', say: '这一局，电脑赢了！' },
    { file: 'ai-win-2.mp3', say: '别灰心，再来一局！' },
  ],
  draw: [
    { file: 'draw-1.mp3', say: '握手言和！' },
    { file: 'draw-2.mp3', say: '和棋！' },
  ],
  'draw-no-capture': [{ file: 'draw-no-capture-1.mp3', say: '六十回合，握手言和！' }],
  'draw-repetition': [{ file: 'draw-repetition-1.mp3', say: '循环不变，握手言和！' }],
  'draw-insufficient': [{ file: 'draw-insufficient-1.mp3', say: '双方无力再战，握手言和！' }],
};

interface TacticSpeech {
  kind: TacticKind;
  /** 「將軍」「將死」「得車」「必得車」 */
  detail: string;
}

/** 把棋盘上出现的战术提示映射到语音组；将死时换成更燃的夸奖 */
export function voiceGroupForTactic(tactic: TacticSpeech): VoiceGroup {
  switch (tactic.kind) {
    case 'double-rook':
      return 'double-rook-mate';
    case 'double-cannon':
      return tactic.detail === '將死' ? 'double-cannon-mate' : 'double-cannon-check';
    case 'sleeping-horse':
      return tactic.detail === '將死' ? 'sleeping-horse-mate' : 'sleeping-horse-check';
    case 'corner-horse':
      return tactic.detail === '將死' ? 'corner-horse-mate' : 'corner-horse-check';
    case 'hunt-rook':
      return tactic.detail === '必得車' ? 'hunt-rook-force' : 'hunt-rook-capture';
  }
}

function voiceGroupForOutcome(
  status: Exclude<GameStatus, 'playing'>,
  reason: GameEndReason | null,
  mode: GameMode,
  humanSide: Side,
): VoiceGroup {
  if (status === 'draw') {
    if (reason === 'no-capture') return 'draw-no-capture';
    if (reason === 'repetition') return 'draw-repetition';
    if (reason === 'insufficient') return 'draw-insufficient';
    return 'draw';
  }
  if (reason === 'long-check') return 'long-check-loss';
  if (reason === 'stalemate') return 'stalemate';
  if (reason === 'checkmate') return 'checkmate';

  const winner: Side = status === 'red-win' ? 'red' : 'black';
  if (mode === 'ai') return winner === humanSide ? 'you-win' : 'ai-win';
  return winner === 'red' ? 'win-red' : 'win-black';
}

/**
 * 一手棋走完之后该播哪一句。
 * 杀法优先于普通将军/吃子；终局优先于长将警告；安静的一手不播报。
 */
export function voiceGroupForMove(input: {
  tactic: Pick<TacticalCue, 'kind' | 'detail'> | null;
  status: GameStatus;
  endReason: GameEndReason | null;
  longCheckSide: Side | null;
  checkSide: Side | null;
  captured: boolean;
  mode: GameMode;
  humanSide: Side;
}): VoiceGroup | null {
  if (input.tactic) return voiceGroupForTactic(input.tactic);
  if (input.status !== 'playing') {
    return voiceGroupForOutcome(input.status, input.endReason, input.mode, input.humanSide);
  }
  if (input.longCheckSide) return 'long-check-warning';
  if (input.checkSide) return 'check';
  if (input.captured) return 'capture';
  return null;
}

/** 认输、和棋协商、掉线等不是走子触发的终局，也要有语音结果 */
export function voiceGroupForEnd(
  status: Exclude<GameStatus, 'playing'>,
  reason: GameEndReason | null,
  mode: GameMode,
  humanSide: Side,
): VoiceGroup {
  return voiceGroupForOutcome(status, reason, mode, humanSide);
}

/**
 * 从同组里挑一句，尽量不要连续两次同一句。
 * 传入上一句文件名便于纯函数测试与播放层轮转。
 */
export function pickVoiceVariant(
  group: VoiceGroup,
  previousFile: string | null,
  random: () => number = Math.random,
): VoiceVariant {
  const variants = VOICE_VARIANTS[group];
  const pool =
    variants.length > 1 && previousFile
      ? variants.filter((variant) => variant.file !== previousFile)
      : variants;
  const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
  return pool[index] ?? variants[0]!;
}
