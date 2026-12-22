/** A pitched sound that slides from one frequency (Hz) to another. */
interface ToneVoice {
  readonly wave: OscillatorType;
  readonly from: number;
  readonly to: number;
}
/** Hiss through a filter that slides from one frequency (Hz) to another. */
interface NoiseVoice {
  readonly filter: "lowpass" | "highpass" | "bandpass";
  readonly from: number;
  readonly to: number;
}
/** One layer of a sound: starts after `delay` seconds and fades out over `time`. */
export type Voice = (ToneVoice | NoiseVoice) & {
  readonly time: number;
  readonly volume: number;
  readonly delay: number;
};

/** Seconds a voice takes to swell: starting at full volume would click. */
const ATTACK = 0.004;
const SILENCE = 0.0001;
const NOISE_SECONDS = 2;
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

export const tone = (
  wave: OscillatorType,
  from: number,
  to: number,
  time: number,
  volume: number,
  delay = 0,
): Voice => ({ wave, from, to, time, volume, delay });

export const hiss = (
  filter: NoiseVoice["filter"],
  from: number,
  to: number,
  time: number,
  volume: number,
  delay = 0,
): Voice => ({ filter, from, to, time, volume, delay });

/** Play `voice` into `out`, counting from `at` on the clock of `ctx`. `pitch`: factor on all Hz. */
export function playVoice(
  ctx: BaseAudioContext,
  out: AudioNode,
  voice: Voice,
  at: number,
  pitch = 1,
): void {
  const start = at + voice.delay;
  const end = start + ATTACK + voice.time;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(SILENCE, start);
  gain.gain.linearRampToValueAtTime(voice.volume, start + ATTACK);
  gain.gain.exponentialRampToValueAtTime(SILENCE, end);
  gain.connect(out);
  const slide = (param: AudioParam) => {
    param.setValueAtTime(voice.from * pitch, start);
    param.exponentialRampToValueAtTime(voice.to * pitch, end);
  };
  if ("wave" in voice) {
    const osc = ctx.createOscillator();
    osc.type = voice.wave;
    slide(osc.frequency);
    osc.connect(gain);
    osc.start(start);
    osc.stop(end);
    return;
  }
  const source = ctx.createBufferSource();
  source.buffer = noiseOf(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = voice.filter;
  slide(filter.frequency);
  source.connect(filter).connect(gain);
  source.start(start, Math.random() * NOISE_SECONDS);
  source.stop(end);
}

/** The same two seconds of noise serve every sound; each one starts somewhere else in it. */
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  const known = noises.get(ctx);
  if (known) return known;
  const length = Math.floor(ctx.sampleRate * NOISE_SECONDS);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noises.set(ctx, buffer);
  return buffer;
}
