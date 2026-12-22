import type { HighlightKind } from "../game/highlights.ts";
import type { SessionEvent } from "../game/session.ts";
import type { GameView } from "../game/view.ts";
import type { Settings } from "../settings.ts";
import { CUES, cuesFor, MIN_GAP, VARIED, type PlacedCue } from "./cues.ts";
import { Engine } from "./engine.ts";
import { Jukebox } from "./jukebox.ts";
import { tensionOf } from "./music.ts";
import { playVoice } from "./voice.ts";

export type SoundSettings = Pick<Settings, "sound" | "effects" | "music">;

/** Volume per level of the settings. */
const LEVELS = [0, 0.45, 1];
/** The music steps back while the game is paused. */
const PAUSED = 0.3;
/** Seconds in which volumes change: at once would click. */
const FADE = 0.08;
/** Most a pitch strays for sounds that come often. */
const VARIATION = 0.05;
/** Engines: people at one device. */
const DRIVERS = 2;

interface Desk {
  ctx: AudioContext;
  effects: GainNode;
  music: GainNode;
  jukebox: Jukebox;
  engines: Engine[];
}

/** Everything one can hear, synthesised (WebAudio, no files). */
export class Sound {
  private settings: SoundSettings;
  private desk: Desk | null = null;
  private hidden = false;
  private readonly lastAt = new Map<string, number>();

  constructor(settings: SoundSettings) {
    this.settings = settings;
  }

  /** Take over changed settings. */
  configure(settings: SoundSettings): void {
    this.settings = settings;
  }

  /** Browsers only allow audio after a gesture: call this from a click or key handler. */
  unlock(): void {
    if (!this.settings.sound || this.hidden) return;
    try {
      this.desk ??= openDesk();
      if (this.desk.ctx.state !== "running") this.desk.ctx.resume().catch(() => undefined);
    } catch {
      this.desk = null; // no audio device
    }
  }

  /** Nobody wants music from a tab they cannot see. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) this.desk?.ctx.suspend().catch(() => undefined);
    else if (this.desk) this.unlock();
  }

  /** Once per frame: what happened, and the game on screen (null = menu). */
  update(events: readonly SessionEvent[], view: GameView | null): void {
    const desk = this.running();
    if (!desk) return;
    const { ctx, jukebox, engines } = desk;
    const { sound, effects, music } = this.settings;
    const volume = (level: number) => (sound ? (LEVELS[level] ?? 0) : 0);
    const now = ctx.currentTime;
    desk.effects.gain.setTargetAtTime(volume(effects), now, FADE);
    desk.music.gain.setTargetAtTime(volume(music) * (view?.paused ? PAUSED : 1), now, FADE);
    if (volume(music)) jukebox.update(view ? "battle" : "menu", view ? tensionOf(view) : 0);

    const audible = view?.phase === "play" && !view.paused;
    engines.forEach((engine, i) => {
      const tank = view?.state.tanks.find((t) => t.id === view.localIds[i]);
      engine.follow((audible && tank) || null);
    });
    if (view) for (const cue of cuesFor(events, view)) this.play(cue);
  }

  highlight(kind: HighlightKind): void {
    this.play({ id: `highlight:${kind}`, pan: 0, gain: 1 });
  }

  /** A button was pressed. */
  click(): void {
    this.play({ id: "click", pan: 0, gain: 1 });
  }

  private running(): Desk | null {
    return this.desk?.ctx.state === "running" ? this.desk : null;
  }

  private play({ id, pan, gain }: PlacedCue): void {
    const desk = this.running();
    if (!desk || !this.settings.sound || !this.settings.effects) return;
    const { ctx } = desk;
    const now = ctx.currentTime;
    if (now - (this.lastAt.get(id) ?? -Infinity) < (MIN_GAP[id] ?? 0)) return;
    this.lastAt.set(id, now);
    const out = ctx.createGain();
    out.gain.value = gain;
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    out.connect(panner).connect(desk.effects);
    const pitch = VARIED.has(id) ? 1 + (Math.random() * 2 - 1) * VARIATION : 1;
    for (const voice of CUES[id]) playVoice(ctx, out, voice, now, pitch);
  }
}

function openDesk(): Desk {
  const ctx = new AudioContext();
  const master = limiter(ctx);
  const bus = () => {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(master);
    return gain;
  };
  const effects = bus();
  const music = bus();
  return {
    ...{ ctx, effects, music },
    jukebox: new Jukebox(ctx, music),
    engines: Array.from({ length: DRIVERS }, () => new Engine(ctx, effects)),
  };
}

/** Holds back the peaks when several tanks explode at once. */
export function limiter(ctx: BaseAudioContext): AudioNode {
  const node = ctx.createDynamicsCompressor();
  node.threshold.value = -12;
  node.knee.value = 6;
  node.ratio.value = 12;
  node.attack.value = 0.002;
  node.release.value = 0.15;
  node.connect(ctx.destination);
  return node;
}
