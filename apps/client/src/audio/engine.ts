import type { Tank } from "@tank/core";

/** Pitch in Hz and volume of the engine while it stands (or turns), and while it drives. */
const IDLE = { hz: 46, volume: 0.035 };
const DRIVE = { hz: 74, volume: 0.085 };
/** Factor on the pitch with the power-up for speed. */
const BOOST = 1.35;
/** Cuts the sharp edge off the sawtooth, in Hz. */
const MUFFLER = 420;
/** Seconds in which the engine follows the tank. */
const FOLLOW = 0.06;

/** What the engine of a tank sounds like; null or a wreck = silence. */
export function engineOf(t: Pick<Tank, "alive" | "moving" | "buffs"> | null): {
  hz: number;
  volume: number;
} {
  if (!t?.alive) return { ...IDLE, volume: 0 };
  const { hz, volume } = t.moving ? DRIVE : IDLE;
  return { hz: t.buffs.speed > 0 ? hz * BOOST : hz, volume };
}

/** The humming engine of one tank at this device. */
export class Engine {
  private readonly ctx: AudioContext;
  private readonly oscillators: OscillatorNode[];
  private readonly gain: GainNode;

  constructor(ctx: AudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = MUFFLER;
    filter.connect(this.gain).connect(out);
    // Two that are slightly apart beat against each other, which makes it rattle.
    this.oscillators = [-14, 14].map((cents) => {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.detune.value = cents;
      osc.frequency.value = IDLE.hz;
      osc.connect(filter);
      osc.start();
      return osc;
    });
  }

  follow(tank: Tank | null): void {
    const { hz, volume } = engineOf(tank);
    const now = this.ctx.currentTime;
    this.gain.gain.setTargetAtTime(volume, now, FOLLOW);
    for (const osc of this.oscillators) osc.frequency.setTargetAtTime(hz, now, FOLLOW);
  }
}
