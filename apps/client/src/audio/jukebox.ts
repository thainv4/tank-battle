import { notesAt, SONGS, stepSeconds, type SongId } from "./music.ts";
import { playVoice } from "./voice.ts";

/** Seconds of music handed to the browser in advance, so that a slow frame leaves no hole. */
const AHEAD = 0.25;
/** Pause before another song begins, and where to go on after a long hitch. */
const PAUSE = { song: 0.3, hitch: 0.05 };

/** Plays a song in a loop, note by note; `update` has to be called every frame. */
export class Jukebox {
  private readonly ctx: BaseAudioContext;
  private readonly out: AudioNode;
  private song: SongId | null = null;
  private step = 0;
  /** When `step` is due. */
  private next = 0;

  constructor(ctx: BaseAudioContext, out: AudioNode) {
    this.ctx = ctx;
    this.out = out;
  }

  /** `tension`: see `tensionOf`. */
  update(song: SongId, tension: number, now = this.ctx.currentTime): void {
    if (song !== this.song) {
      this.song = song;
      this.step = 0;
      this.next = now + PAUSE.song;
    }
    if (this.next < now) this.next = now + PAUSE.hitch;
    for (; this.next < now + AHEAD; this.next += stepSeconds(SONGS[song])) {
      for (const voice of notesAt(SONGS[song], this.step, tension))
        playVoice(this.ctx, this.out, voice, this.next);
      this.step++;
    }
  }
}
