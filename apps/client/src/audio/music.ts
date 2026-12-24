import { CTF, livingSides, TEAMS, unsafeRings, zoneOf, zoneTime } from "@tank/core";
import type { GameView } from "../game/view.ts";
import { hiss, tone, type Voice } from "./voice.ts";

/** Three notes as semitones, see `hz`. */
type Chord = readonly [number, number, number];

interface Track {
  /** The track joins in from this tension on. */
  readonly from: number;
  /**
   * One character per step, repeated for ever: `.` = rest, `0`-`2` = note of the chord of this bar,
   * `3`-`5` = the same an octave higher.
   */
  readonly pattern: string;
  readonly play: (hz: number) => Voice;
}

export interface Song {
  readonly bpm: number;
  /** One chord per bar. */
  readonly chords: readonly Chord[];
  readonly tracks: readonly Track[];
}

/** A bar has four beats of four steps. */
export const STEPS = 16;
export const stepSeconds = (song: Song): number => 60 / song.bpm / 4;

/** Semitones are counted like piano keys in MIDI: 69 is the A at 440 Hz. */
const hz = (semitone: number) => 440 * 2 ** ((semitone - 69) / 12);

const C: Chord = [60, 64, 67];
const Dm: Chord = [62, 65, 69];
const Em: Chord = [59, 64, 67];
const E: Chord = [59, 64, 68];
const F: Chord = [60, 65, 69];
const G: Chord = [59, 62, 67];
const Am: Chord = [60, 64, 69];

/** Lowest note of each chord, for the bass. */
const ROOTS = new Map<Chord, number>([
  ...([
    [C, 48],
    [Dm, 50],
    [Em, 52],
    [E, 52],
    [F, 53],
    [G, 43],
    [Am, 45],
  ] as const),
]);

/** The bass plays the root of the chord whatever digit is written. */
type Bass = Track & { readonly bass: true };
const bass = (from: number, pattern: string, play: Track["play"]): Bass => ({
  ...{ from, pattern, play },
  bass: true,
});

const kick = () => tone("sine", 140, 45, 0.14, 0.3);
const snare = () => hiss("bandpass", 1900, 1300, 0.11, 0.17);
const hat = () => hiss("highpass", 7500, 7000, 0.035, 0.06);

export const SONGS = {
  /** Calm and friendly, for the menu and the lobby. */
  menu: {
    bpm: 92,
    chords: [C, Am, F, G, C, Em, F, G],
    tracks: [
      bass(0, "0.......0.....0.", (f) => tone("triangle", f, f, 0.45, 0.17)),
      { from: 0, pattern: "0.1.2.1.3.2.1.2.", play: (f) => tone("triangle", f, f, 0.3, 0.07) },
      {
        from: 0,
        pattern: "5.....4...3.............4.3.2...3.....4...5...........4...3.....",
        play: (f) => tone("sine", f, f, 0.5, 0.11),
      },
      { from: 0, pattern: "....x.......x...", play: hat },
    ],
  },
  /** Minor key and a driving bass; gets fuller as the round comes to a head. */
  battle: {
    bpm: 132,
    chords: [Am, Am, F, G, Am, C, Dm, E],
    tracks: [
      bass(0, "0..0..0.0..0..0.", (f) => tone("square", f, f, 0.13, 0.065)),
      { from: 1, pattern: "x.......x.......", play: kick },
      { from: 1, pattern: "..x...x...x...x.", play: hat },
      {
        from: 1,
        pattern: "3...5...4..3....2.3.4...3.......3..4..5...4.3...5...4...2.......",
        play: (f) => tone("triangle", f, f, 0.22, 0.1),
      },
      { from: 2, pattern: "....x.......x...", play: snare },
      { from: 2, pattern: "0.1.2.1.0.1.2.3.", play: (f) => tone("square", f, f, 0.08, 0.03) },
      { from: 3, pattern: "....x.......x..x", play: kick },
      { from: 3, pattern: "x...x...x...x.xx", play: hat },
      { from: 3, pattern: "5.4.3.4.", play: (f) => tone("sawtooth", f, f, 0.07, 0.022) },
    ],
  },
} satisfies Record<string, Song>;
export type SongId = keyof typeof SONGS;

/** What sounds at `step`, counted from the start of the song. */
export function notesAt(song: Song, step: number, tension: number): Voice[] {
  const chord = song.chords[Math.floor(step / STEPS) % song.chords.length] ?? C;
  return song.tracks.flatMap((track) => {
    const mark = track.pattern[step % track.pattern.length] ?? ".";
    if (track.from > tension || mark === ".") return [];
    if ("bass" in track) return [track.play(hz(ROOTS.get(chord) ?? 48))];
    const digit = Number(mark);
    // Drums are written as `x` and have no pitch.
    if (Number.isNaN(digit)) return [track.play(0)];
    return [track.play(hz((chord[digit % 3] ?? 60) + (digit >= 3 ? 12 : 0)))];
  });
}

/** Waves of survival at which the music gets fuller. */
const WAVES = [4, 8];
/** With flags: how long before the end of the time it gets exciting. */
const LAST_SECONDS = 30;

/** How tense the game is, from 0 (nothing is happening) to 3. */
export function tensionOf(view: Pick<GameView, "state" | "phase">): number {
  const { state, phase } = view;
  if (phase !== "play") return 0;
  const { survival, ctf, config } = state;
  if (survival) return 1 + WAVES.filter((w) => survival.wave >= w).length;
  if (ctf) {
    const stolen = TEAMS.some((side) => ctf.flags[side].carrier !== null);
    const late = state.time > CTF.timeLimit - LAST_SECONDS;
    const close = TEAMS.some((side) => ctf.score[side] === CTF.goal - 1);
    return 1 + Number(stolen) + Number(late || close);
  }
  const shrinking = unsafeRings(zoneOf(config), zoneTime(state)) > 0;
  const sides = new Set(state.tanks.map((t) => t.side)).size;
  // A duel is one from the beginning: that alone does not make it the end.
  const duel = sides > 2 && livingSides(state).size <= 2;
  return 1 + Number(shrinking) + Number(duel);
}
