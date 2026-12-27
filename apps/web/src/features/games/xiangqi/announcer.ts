/**
 * 棋局语音播放层：选一句口语化的预合成语音，配一层短促强调音。
 *
 * 语音来自 edge-tts 的在线模型、随应用一起发布；这里复用 sound.ts 里已经由用户手势
 * 解锁的 AudioContext。同一时刻只播最新一句，切后台/失败时不会阻塞对局。
 */
import { getVoiceOutput, playCueAccent, speakFallback, type CueAccentKind } from './sound';
import { pickVoiceVariant, type VoiceGroup } from './voiceCues';

const CTOR_PATH = './assets/voice/';
const voiceUrls = import.meta.glob('./assets/voice/*.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const buffers = new WeakMap<BaseAudioContext, Map<string, Promise<AudioBuffer>>>();
const previousByGroup = new Map<VoiceGroup, string>();
let activeSource: AudioBufferSourceNode | null = null;
let generation = 0;

function urlOf(file: string): string | null {
  return voiceUrls[`${CTOR_PATH}${file}`] ?? null;
}

function stopActiveSource(): void {
  if (!activeSource) return;
  try {
    activeSource.stop();
  } catch {
    // 已经在播完或停止的节点再 stop 会抛错，忽略即可
  }
  activeSource = null;
}

function loadBuffer(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  let cache = buffers.get(ctx);
  if (!cache) {
    cache = new Map();
    buffers.set(ctx, cache);
  }
  const existing = cache.get(url);
  if (existing) return existing;

  const loading = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`voice clip ${response.status}`);
      return response.arrayBuffer();
    })
    .then((data) => ctx.decodeAudioData(data));
  cache.set(url, loading);
  // 解码失败不缓存，下次还有机会重新请求
  void loading.catch(() => cache?.delete(url));
  return loading;
}

function accentForGroup(group: VoiceGroup): CueAccentKind | null {
  if (group === 'hint' || group === 'voice-enabled') return 'hint';
  if (group === 'check' || group.endsWith('-check')) return 'check';
  if (group === 'checkmate' || group.endsWith('-mate')) return 'checkmate';
  if (group.startsWith('hunt-rook')) return 'tactic';
  if (group.startsWith('long-check')) return 'warning';
  // 吃子的一手已经有更厚的落子声，不再叠一层强调音
  if (group === 'capture') return null;
  return 'result';
}

/**
 * 播报一个语音组。调用方只在 voiceCue 开关打开时调用。
 * 先停掉上一句再解码新句；若期间又来了新的一句，旧结果会被 generation 丢弃。
 */
export function playGameVoice(group: VoiceGroup): void {
  const output = getVoiceOutput();
  if (!output) return;

  const accent = accentForGroup(group);
  if (accent) playCueAccent(accent);

  const variant = pickVoiceVariant(group, previousByGroup.get(group) ?? null);
  previousByGroup.set(group, variant.file);
  const url = urlOf(variant.file);

  const token = ++generation;
  stopActiveSource();
  if (!url) {
    speakFallback(variant.say);
    return;
  }

  void loadBuffer(output.ctx, url)
    .then((buffer) => {
      if (token !== generation) return;
      const current = getVoiceOutput();
      if (!current || current.ctx !== output.ctx || current.ctx.state !== 'running') return;
      const source = current.ctx.createBufferSource();
      source.buffer = buffer;
      const gain = current.ctx.createGain();
      gain.gain.value = 0.92;
      source.connect(gain).connect(current.bus);
      source.onended = () => {
        if (activeSource === source) activeSource = null;
      };
      activeSource = source;
      source.start();
    })
    .catch(() => {
      // 语音资源拿不到时退回系统语音，至少把这次提示说出来
      if (token === generation) speakFallback(variant.say);
    });
}

/** 关掉语音开关、悔棋、重开或离开页面时，把正在播的半句话收掉 */
export function stopAnnouncer(): void {
  generation += 1;
  stopActiveSource();
}
