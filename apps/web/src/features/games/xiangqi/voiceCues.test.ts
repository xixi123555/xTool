import { existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  pickVoiceVariant,
  VOICE_VARIANTS,
  voiceGroupForEnd,
  voiceGroupForMove,
  voiceGroupForTactic,
  type VoiceGroup,
} from './voiceCues';

describe('棋局语音分组', () => {
  it('五种杀法各有对应的游戏语音，将死用更燃的一句', () => {
    expect(voiceGroupForTactic({ kind: 'double-rook', detail: '將死' })).toBe('double-rook-mate');
    expect(voiceGroupForTactic({ kind: 'double-cannon', detail: '將軍' })).toBe(
      'double-cannon-check',
    );
    expect(voiceGroupForTactic({ kind: 'double-cannon', detail: '將死' })).toBe(
      'double-cannon-mate',
    );
    expect(voiceGroupForTactic({ kind: 'sleeping-horse', detail: '將軍' })).toBe(
      'sleeping-horse-check',
    );
    expect(voiceGroupForTactic({ kind: 'sleeping-horse', detail: '將死' })).toBe(
      'sleeping-horse-mate',
    );
    expect(voiceGroupForTactic({ kind: 'corner-horse', detail: '將軍' })).toBe(
      'corner-horse-check',
    );
    expect(voiceGroupForTactic({ kind: 'corner-horse', detail: '將死' })).toBe('corner-horse-mate');
    expect(voiceGroupForTactic({ kind: 'hunt-rook', detail: '得車' })).toBe('hunt-rook-capture');
    expect(voiceGroupForTactic({ kind: 'hunt-rook', detail: '必得車' })).toBe('hunt-rook-force');
  });

  it('刚走完一手：杀法 > 终局 > 长将警告 > 将军 > 吃子，安静着法不播报', () => {
    const base = {
      tactic: null,
      status: 'playing' as const,
      endReason: null,
      longCheckSide: null,
      checkSide: null,
      captured: false,
      mode: 'pvp' as const,
      humanSide: 'red' as const,
    };
    expect(voiceGroupForMove(base)).toBeNull();
    expect(voiceGroupForMove({ ...base, captured: true })).toBe('capture');
    expect(voiceGroupForMove({ ...base, captured: true, checkSide: 'black' })).toBe('check');
    expect(voiceGroupForMove({ ...base, checkSide: 'black', longCheckSide: 'red' })).toBe(
      'long-check-warning',
    );
    expect(
      voiceGroupForMove({
        ...base,
        tactic: { kind: 'double-cannon', detail: '將軍' },
        status: 'black-win',
        endReason: 'checkmate',
      }),
    ).toBe('double-cannon-check');
    expect(voiceGroupForMove({ ...base, status: 'red-win', endReason: 'checkmate' })).toBe(
      'checkmate',
    );
  });

  it('终局原因决定和棋/长将/胜负的播报', () => {
    expect(voiceGroupForEnd('draw', 'no-capture', 'pvp', 'red')).toBe('draw-no-capture');
    expect(voiceGroupForEnd('draw', 'repetition', 'pvp', 'red')).toBe('draw-repetition');
    expect(voiceGroupForEnd('draw', 'insufficient', 'pvp', 'red')).toBe('draw-insufficient');
    expect(voiceGroupForEnd('draw', 'draw-agreed', 'pvp', 'red')).toBe('draw');
    expect(voiceGroupForEnd('black-win', 'long-check', 'pvp', 'red')).toBe('long-check-loss');
    expect(voiceGroupForEnd('red-win', 'stalemate', 'pvp', 'red')).toBe('stalemate');
    expect(voiceGroupForEnd('red-win', null, 'pvp', 'red')).toBe('win-red');
    expect(voiceGroupForEnd('black-win', null, 'pvp', 'red')).toBe('win-black');
    expect(voiceGroupForEnd('red-win', null, 'ai', 'red')).toBe('you-win');
    expect(voiceGroupForEnd('red-win', null, 'ai', 'black')).toBe('ai-win');
  });

  it('同组内不会连续两次挑到同一句，随机数越界也能落回有效句', () => {
    const first = pickVoiceVariant('double-rook-mate', null, () => 0);
    const second = pickVoiceVariant('double-rook-mate', first.file, () => 0);
    expect(second.file).not.toBe(first.file);
    expect(pickVoiceVariant('double-rook-mate', 'double-rook-mate-1.mp3', () => 1).file).toBe(
      'double-rook-mate-2.mp3',
    );
    expect(pickVoiceVariant('hint', null, () => 0.99).file).toBe('hint-1.mp3');
  });

  it('每个语音组都有不重复的音频文件，且文件确实随仓库发布', () => {
    const files = new Set<string>();
    for (const group of Object.keys(VOICE_VARIANTS) as VoiceGroup[]) {
      const variants = VOICE_VARIANTS[group];
      expect(variants.length, group).toBeGreaterThan(0);
      for (const variant of variants) {
        expect(files.has(variant.file), `重复文件名 ${variant.file}`).toBe(false);
        files.add(variant.file);
        const path = fileURLToPath(new URL(`./assets/voice/${variant.file}`, import.meta.url));
        expect(existsSync(path), `缺少 ${variant.file}`).toBe(true);
        expect(statSync(path).size, `${variant.file} 太小`).toBeGreaterThan(1500);
      }
    }
    expect(files.size).toBe(38);
  });
});
