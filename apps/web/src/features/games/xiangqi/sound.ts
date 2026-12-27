/**
 * 中国象棋音效：走子声与对局背景音，全部用 Web Audio 实时合成，不依赖音频文件。
 *
 * 走子声是短促的木质敲击：下滑正弦做棋盘受击的本体，三角波加一点带通噪声做棋子相碰的脆响。
 * 背景音是极轻的长音铺底，加稀疏的五声音阶单音和一点回声。
 * 两者都缓起缓收、电平留足余量，避免突然出声。
 */
export type MoveSoundKind = 'move' | 'capture';
/** 棋局提示的短促强调音，与语音一起构成「游戏语音」 */
export type CueAccentKind =
  'tactic' | 'check' | 'checkmate' | 'result' | 'warning' | 'hint' | 'select' | 'invalid';

/** 走子声主音量 */
const MOVE_GAIN = 0.4;
/** 背景音主音量 */
const AMBIENCE_GAIN = 0.6;
const AMBIENCE_FADE_IN = 3;
const AMBIENCE_FADE_OUT = 0.8;
/** 一次排好未来这么多秒的单音，到点补排即可，不必逐个定时 */
const NOTE_HORIZON = 60;
const NOTE_REFILL_MS = 20_000;

/** D 宫五声音阶（D E F# A B），与铺底长音 D、A 协和 */
const SCALE = [293.66, 329.63, 369.99, 440, 493.88, 587.33, 659.25];

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

/** 每个上下文缓存一段一秒白噪声，敲击声与气息声共用 */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const cached = noiseCache.get(ctx);
  if (cached) return cached;
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  noiseCache.set(ctx, buffer);
  return buffer;
}

/** 缓起再指数衰减的音量包络：起音留几毫秒，避免爆音 */
function envelope(
  param: AudioParam,
  when: number,
  peak: number,
  attack: number,
  decay: number,
): void {
  param.value = 0;
  param.setValueAtTime(0, when);
  param.linearRampToValueAtTime(peak, when + attack);
  param.exponentialRampToValueAtTime(0.0001, when + attack + decay);
}

interface ToneOptions {
  type: OscillatorType;
  from: number;
  to: number;
  glide: number;
  peak: number;
  attack: number;
  decay: number;
}

/** 一个带下滑音高的短音，结束时已经衰减到听不见 */
function tone(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  options: ToneOptions,
): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = options.type;
  osc.frequency.setValueAtTime(options.from, when);
  osc.frequency.exponentialRampToValueAtTime(options.to, when + options.glide);
  const amp = ctx.createGain();
  envelope(amp.gain, when, options.peak, options.attack, options.decay);
  osc.connect(amp).connect(out);
  osc.start(when);
  osc.stop(when + options.attack + options.decay + 0.02);
  return osc;
}

/** 一下木质敲击；brightness 越高越清脆 */
function knock(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  pitch: number,
  gain: number,
  brightness: number,
): void {
  // 棋盘受击的本体
  tone(ctx, out, when, {
    type: 'sine',
    from: 640 * pitch,
    to: 300 * pitch,
    glide: 0.045,
    peak: 0.5 * gain,
    attack: 0.003,
    decay: 0.12,
  });
  // 棋子相碰的泛音
  tone(ctx, out, when, {
    type: 'triangle',
    from: 1500 * pitch * brightness,
    to: 1150 * pitch * brightness,
    glide: 0.03,
    peak: 0.14 * gain,
    attack: 0.002,
    decay: 0.045,
  });
  // 落到底的"咚"
  tone(ctx, out, when, {
    type: 'sine',
    from: 170 * pitch,
    to: 92 * pitch,
    glide: 0.06,
    peak: 0.3 * gain,
    attack: 0.004,
    decay: 0.1,
  });
  // 接触瞬间的一小段噪声
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 2300 * pitch * brightness;
  band.Q.value = 0.8;
  const amp = ctx.createGain();
  envelope(amp.gain, when, 0.2 * gain, 0.002, 0.02);
  source.connect(band).connect(amp).connect(out);
  source.start(when, Math.random() * 0.5);
  source.stop(when + 0.05);
}

export interface HitVoice {
  /** 音高系数，每次落子略有差异，避免机械感 */
  pitch: number;
  /** 力度 */
  gain: number;
  /** 吃子时先轻碰一下再落下；0 表示只有一下 */
  bounce: number;
}

export function hitVoice(kind: MoveSoundKind, random: () => number = Math.random): HitVoice {
  const pitch = 0.96 + random() * 0.08;
  return kind === 'capture' ? { pitch, gain: 1, bounce: 0.05 } : { pitch, gain: 0.8, bounce: 0 };
}

/** 在指定时刻排一下走子声；接收任意 BaseAudioContext，便于离线渲染核对 */
export function scheduleMoveHit(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  kind: MoveSoundKind,
  random: () => number = Math.random,
): void {
  const voice = hitVoice(kind, random);
  if (voice.bounce > 0) knock(ctx, out, when, voice.pitch, voice.gain * 0.6, 1.15);
  knock(ctx, out, when + voice.bounce, voice.pitch * (voice.bounce > 0 ? 0.94 : 1), voice.gain, 1);
}

/** 五声音阶上的随机游走：每次最多跨两个音，走到两端折返，听起来像缓慢的旋律而不是乱跳 */
export function nextScaleIndex(previous: number, random: () => number = Math.random): number {
  const last = SCALE.length - 1;
  const step = (random() < 0.5 ? -1 : 1) * (random() < 0.3 ? 2 : 1);
  const next = previous + step;
  if (next < 0) return Math.min(last, -next);
  if (next > last) return Math.max(0, 2 * last - next);
  return next;
}

/** 一个柔和的单音：缓起后指数衰减，约三秒后听不见 */
function note(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  frequency: number,
  peak: number,
  sources: AudioScheduledSourceNode[],
): void {
  const amp = ctx.createGain();
  amp.gain.value = 0;
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(peak, when + 0.06);
  amp.gain.setTargetAtTime(0, when + 0.06, 1.1);
  amp.connect(out);
  for (const [ratio, level] of [
    [1, 1],
    [2, 0.22],
    [3, 0.06],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.frequency.value = frequency * ratio;
    const part = ctx.createGain();
    part.gain.value = level;
    osc.connect(part).connect(amp);
    osc.start(when);
    osc.stop(when + 7);
    // 记下来，背景音停掉时连同还没响的音一起收掉
    sources.push(osc);
  }
}

export interface AmbienceGraph {
  /** 淡出后断开全部节点 */
  stop: (fadeSeconds: number) => void;
}

/** 背景音：两个相差五度的长音铺底，加很轻的气息声和稀疏的五声音阶单音 */
export function createAmbience(ctx: BaseAudioContext, out: AudioNode): AmbienceGraph {
  const now = ctx.currentTime;
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.gain.setValueAtTime(0, now);
  bus.gain.linearRampToValueAtTime(1, now + AMBIENCE_FADE_IN);
  bus.connect(out);

  const sources: AudioScheduledSourceNode[] = [];
  const start = (node: AudioScheduledSourceNode) => {
    node.start();
    sources.push(node);
  };

  // 铺底：长音各自缓慢起伏，不会像持续的长鸣
  const pad = ctx.createBiquadFilter();
  pad.type = 'lowpass';
  pad.frequency.value = 500;
  pad.Q.value = 0.5;
  pad.connect(bus);
  for (const [frequency, level, rate] of [
    [146.83, 0.05, 0.07],
    [220, 0.04, 0.11],
  ] as const) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    const amp = ctx.createGain();
    amp.gain.value = level * 0.65;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = rate;
    const depth = ctx.createGain();
    depth.gain.value = level * 0.35;
    lfo.connect(depth).connect(amp.gain);
    osc.connect(amp).connect(pad);
    start(osc);
    start(lfo);
  }

  // 气息：很轻的带通噪声，频率缓慢漂移
  const air = ctx.createBufferSource();
  air.buffer = noiseBuffer(ctx);
  air.loop = true;
  const airBand = ctx.createBiquadFilter();
  airBand.type = 'bandpass';
  airBand.frequency.value = 520;
  airBand.Q.value = 0.5;
  const airAmp = ctx.createGain();
  airAmp.gain.value = 0.012;
  const airLfo = ctx.createOscillator();
  airLfo.frequency.value = 0.06;
  const airDepth = ctx.createGain();
  airDepth.gain.value = 160;
  airLfo.connect(airDepth).connect(airBand.frequency);
  air.connect(airBand).connect(airAmp).connect(bus);
  start(air);
  start(airLfo);

  // 单音：干声直出，另接一路低通回声
  const notes = ctx.createGain();
  notes.connect(bus);
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.42;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;
  const echoTone = ctx.createBiquadFilter();
  echoTone.type = 'lowpass';
  echoTone.frequency.value = 1800;
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  notes.connect(delay);
  delay.connect(feedback).connect(delay);
  delay.connect(echoTone).connect(wet).connect(bus);

  let scheduledUntil = now;
  let index = Math.floor(Math.random() * SCALE.length);
  const fill = () => {
    const horizon = ctx.currentTime + NOTE_HORIZON;
    while (scheduledUntil < horizon) {
      scheduledUntil += 5 + Math.random() * 6;
      index = nextScaleIndex(index);
      const frequency = SCALE[index];
      if (frequency !== undefined) {
        note(ctx, notes, scheduledUntil, frequency, 0.08 + Math.random() * 0.04, sources);
      }
    }
  };
  fill();
  const refill = setInterval(fill, NOTE_REFILL_MS);

  return {
    stop(fadeSeconds) {
      clearInterval(refill);
      const dispose = () => {
        for (const node of sources) {
          try {
            node.stop();
          } catch {
            // 已经停掉的节点再停会抛错，忽略即可
          }
        }
        bus.disconnect();
      };
      if (ctx.state !== 'running') {
        // 上下文没在走，淡出不会推进，直接收掉
        dispose();
        return;
      }
      const at = ctx.currentTime;
      bus.gain.cancelScheduledValues(at);
      bus.gain.setValueAtTime(bus.gain.value, at);
      bus.gain.linearRampToValueAtTime(0, at + fadeSeconds);
      setTimeout(dispose, fadeSeconds * 1000 + 100);
    },
  };
}

export interface OutputChain {
  /** 走子声总线 */
  move: GainNode;
  /** 背景音总线 */
  ambience: GainNode;
  /** 预合成人声总线，不加低通，保证咬字清楚 */
  voice: GainNode;
  /** 提示强调音总线 */
  accent: GainNode;
}

/** 输出链路：两条总线汇入一个低通；高频略微压低，听感更接近木头而不是电子声 */
export function createOutputChain(ctx: BaseAudioContext): OutputChain {
  const soften = ctx.createBiquadFilter();
  soften.type = 'lowpass';
  soften.frequency.value = 7000;
  soften.connect(ctx.destination);
  const move = ctx.createGain();
  move.gain.value = MOVE_GAIN;
  move.connect(soften);
  const ambience = ctx.createGain();
  ambience.gain.value = AMBIENCE_GAIN;
  ambience.connect(soften);
  const voice = ctx.createGain();
  voice.gain.value = 0.9;
  voice.connect(ctx.destination);
  const accent = ctx.createGain();
  accent.gain.value = 0.5;
  accent.connect(ctx.destination);
  return { move, ambience, voice, accent };
}

/** 语音与强调音：短促的鼓点、金属泛音和提示铃声，全部现场合成 */
function scheduleCueAccent(
  ctx: BaseAudioContext,
  out: AudioNode,
  when: number,
  kind: CueAccentKind,
): void {
  const chime = (frequency: number, at: number, peak: number, decay: number) => {
    tone(ctx, out, at, {
      type: 'triangle',
      from: frequency,
      to: frequency * 0.996,
      glide: decay * 0.8,
      peak,
      attack: 0.004,
      decay,
    });
  };

  switch (kind) {
    case 'select':
      knock(ctx, out, when, 1.55, 0.12, 1.35);
      break;
    case 'invalid':
      knock(ctx, out, when, 0.55, 0.24, 0.6);
      break;
    case 'check':
      chime(880, when, 0.2, 0.18);
      chime(1320, when + 0.055, 0.11, 0.26);
      break;
    case 'warning':
      knock(ctx, out, when, 0.72, 0.5, 0.8);
      knock(ctx, out, when + 0.18, 0.6, 0.58, 0.8);
      break;
    case 'hint':
      chime(523.25, when, 0.13, 0.24);
      chime(659.25, when + 0.075, 0.12, 0.24);
      chime(783.99, when + 0.15, 0.13, 0.3);
      break;
    case 'tactic':
      knock(ctx, out, when, 0.82, 0.72, 1.15);
      tone(ctx, out, when, {
        type: 'sine',
        from: 130,
        to: 55,
        glide: 0.22,
        peak: 0.4,
        attack: 0.004,
        decay: 0.26,
      });
      chime(990, when + 0.03, 0.16, 0.36);
      chime(1320, when + 0.12, 0.11, 0.42);
      break;
    case 'checkmate':
      knock(ctx, out, when, 0.72, 0.88, 1.15);
      knock(ctx, out, when + 0.12, 0.56, 0.68, 1.05);
      tone(ctx, out, when, {
        type: 'sine',
        from: 150,
        to: 45,
        glide: 0.28,
        peak: 0.48,
        attack: 0.004,
        decay: 0.32,
      });
      chime(660, when + 0.04, 0.17, 0.42);
      chime(990, when + 0.09, 0.14, 0.42);
      chime(1320, when + 0.14, 0.11, 0.48);
      break;
    case 'result':
      chime(440, when, 0.11, 0.45);
      chime(554.37, when + 0.1, 0.09, 0.45);
      chime(659.25, when + 0.2, 0.1, 0.5);
      break;
  }
}

type AudioContextCtor = typeof AudioContext;

let context: AudioContext | null = null;
let moveBus: GainNode | null = null;
let ambienceBus: GainNode | null = null;
let voiceBus: GainNode | null = null;
let accentBus: GainNode | null = null;
let gestureSeen = false;
let speechPrimed = false;
let ambienceWanted = false;
let ambienceGraph: AmbienceGraph | null = null;

/** 优先大陆普通话，其次任意中文音色（繁体、粤语也能读「将军」） */
function pickChineseVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const voices = synth.getVoices();
  return (
    voices.find((voice) => /^zh[-_]cn/i.test(voice.lang)) ??
    voices.find((voice) => /^zh/i.test(voice.lang)) ??
    null
  );
}

interface CueOptions {
  rate?: number;
  pitch?: number;
  volume?: number;
}

/**
 * 语音提示：借用浏览器的语音合成，一次只播一句。
 * 没有中文音色时不出声，避免用别的语种硬读；切到后台时也不播报。
 */
export function speakFallback(text: string, options: CueOptions = {}): void {
  if (!gestureSeen || document.hidden || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  const voice = pickChineseVoice(synth);
  if (!voice) return;
  try {
    if (synth.speaking || synth.pending) synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = options.rate ?? 0.9;
    utterance.pitch = options.pitch ?? 1.1;
    utterance.volume = options.volume ?? 0.9;
    synth.speak(utterance);
  } catch {
    // 语音只是提示，合成器出错时静默跳过，不能因此打断对局
  }
}

function ensureContext(): AudioContext | null {
  if (context) return context;
  const Ctor: AudioContextCtor | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) return null;
  context = new Ctor();
  const chain = createOutputChain(context);
  moveBus = chain.move;
  ambienceBus = chain.ambience;
  voiceBus = chain.voice;
  accentBus = chain.accent;
  return context;
}

export interface VoiceOutput {
  ctx: AudioContext;
  bus: GainNode;
}

/** 语音播放层取同一套已解锁的 Web Audio 上下文，后台标签页里不出声 */
export function getVoiceOutput(): VoiceOutput | null {
  if (!gestureSeen) return null;
  const ctx = ensureContext();
  if (!ctx || !voiceBus) return null;
  if (ctx.state !== 'running') {
    void ctx.resume().catch(() => undefined);
    return null;
  }
  return { ctx, bus: voiceBus };
}

/** 提示强调音跟随语音，放在独立总线，不压低人声清晰度 */
export function playCueAccent(kind: CueAccentKind): void {
  if (!gestureSeen) return;
  const ctx = ensureContext();
  if (!ctx || !accentBus || ctx.state !== 'running') return;
  scheduleCueAccent(ctx, accentBus, ctx.currentTime + 0.008, kind);
}

/** 背景音只在上下文真正出声时才启动，暂停、挂起期间不空转 */
function syncAmbience(): void {
  const ctx = context;
  if (!ctx || !ambienceBus || ctx.state !== 'running') return;
  if (ambienceWanted && !ambienceGraph) {
    ambienceGraph = createAmbience(ctx, ambienceBus);
  } else if (!ambienceWanted && ambienceGraph) {
    ambienceGraph.stop(AMBIENCE_FADE_OUT);
    ambienceGraph = null;
  }
}

export function playMoveSound(kind: MoveSoundKind): void {
  // 浏览器要求先有用户操作才允许出声，对局刚开始时对手的棋不响
  if (!gestureSeen) return;
  const ctx = ensureContext();
  if (!ctx || !moveBus || ctx.state !== 'running') return;
  scheduleMoveHit(ctx, moveBus, ctx.currentTime + 0.01, kind);
}

export function setAmbience(on: boolean): void {
  ambienceWanted = on;
  syncAmbience();
}

if (typeof window !== 'undefined') {
  const onGesture = () => {
    gestureSeen = true;
    // 移动端要求第一次发声必须发生在用户操作里：先空读一句解锁，之后才能在非操作时机播报
    if (!speechPrimed && 'speechSynthesis' in window) {
      speechPrimed = true;
      try {
        const primer = new SpeechSynthesisUtterance('');
        primer.volume = 0;
        window.speechSynthesis.speak(primer);
      } catch {
        // 解锁失败就按「不能播报」处理，后续语音会被浏览器拦掉，不影响对局
      }
    }
    const ctx = ensureContext();
    if (!ctx) return;
    if (ctx.state === 'running') syncAmbience();
    else
      void ctx
        .resume()
        .then(syncAmbience)
        .catch(() => undefined);
  };
  // 监听一直保留：页面切到后台再回来时上下文可能被挂起，需要重新唤醒
  for (const type of ['pointerdown', 'keydown', 'touchend'] as const) {
    window.addEventListener(type, onGesture, { passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    const ctx = context;
    if (!ctx) return;
    // 切到后台时静默，回来后再接着放
    if (document.hidden) void ctx.suspend().catch(() => undefined);
    else if (gestureSeen)
      void ctx
        .resume()
        .then(syncAmbience)
        .catch(() => undefined);
  });
}
