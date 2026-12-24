import {
  BOTS,
  CTF,
  isTeamId,
  maxLives,
  otherTeam,
  timeLimitOf,
  POWERUPS,
  TEAMS,
  powerup,
  type CtfState,
  type ItemId,
  type KillCause,
  type Tank,
} from "@tank/core";
import type { SessionEvent } from "../game/session.ts";
import type { Highlight } from "../game/highlights.ts";
import { Feats, standingsOf } from "../game/standings.ts";
import type { GameView } from "../game/view.ts";
import { formatTime, summarize } from "../game/summary.ts";
import { isBetter, loadBest, noteRun, runOf, type Run } from "../game/survival-record.ts";
import { vi } from "../i18n/vi.ts";
import { isCalm } from "../motion.ts";
import { CONFETTI } from "../theme.ts";
import {
  boomPicture,
  flagPicture,
  giftPicture,
  powerupPicture,
  starPicture,
  tankPicture,
  teamPicture,
} from "../render/art.ts";
import { byId, el, img, key } from "./dom.ts";
import type { Handing } from "./daily.ts";
import type { Lesson } from "./first-time.ts";
import { keyHints, tipFor, type ModeAndControl } from "./help.ts";
import { ICONS } from "./icons.ts";
import { Vitals } from "./vitals.ts";
import { hideTurnTip, turnTipHidden } from "./turn-tip.ts";

const FEED_LIMIT = 4;
const FEED_TIME = 4500;
/** Milliseconds. */
const HURT_TIME = 500;
const LESSON_TIME = 3500;
const BOT_TAGS = new Map(BOTS.map((b) => [b.id, b.tag]));
/** Same condition as the desktop layout in style.css. */
const DESKTOP = "(min-width:900px) and (min-height:501px) and (pointer:fine)";

/** Phones held upright with room to spare, also as in style.css. */
const TALL = "(max-width:599px) and (min-height:760px) and (orientation:portrait)";

/** Everything around the canvas during a match: clock, team list, feed, overlays. */
export class Hud {
  private readonly chips = new Map<string, { node: HTMLElement; signature: string }>();
  private readonly wide = matchMedia(DESKTOP);
  private readonly tall = matchMedia(TALL);
  private readonly vitals = new Vitals();
  private readonly feats = new Feats();
  private heldSignature = "";
  /** Captures on display. */
  private score = "";
  private online = false;
  private lessonTimer: ReturnType<typeof setTimeout> | undefined;
  private session: GameView | null = null;
  /** The record in survival before this run. */
  private best: Run | null = null;
  private livesNode = el("div", { class: "chip lives" });

  constructor() {
    byId("hStar").replaceWith(img(starPicture(), "", vi.roundWins));
    byId("hBoom").replaceWith(img(boomPicture(), "", vi.kills));
    byId("bBack").innerHTML = ICONS.menu;
    byId("bGear").innerHTML = ICONS.gear;
    byId("conf").replaceChildren(
      ...Array.from({ length: 26 }, (_, i) => {
        const piece = el("i");
        piece.style.left = `${(i * 37) % 100}%`;
        piece.style.background = CONFETTI[i % CONFETTI.length] ?? "";
        piece.style.animationDelay = `${-(i * 0.41) % 2.6}s`;
        return piece;
      }),
    );
    byId("turnText").textContent = vi.tip.turn;
    byId("bTurn").addEventListener("click", () => {
      hideTurnTip();
      byId("turn").hidden = true;
    });
    this.placeFeed();
    for (const query of [this.wide, this.tall])
      query.addEventListener("change", () => {
        this.placeFeed();
      });
  }

  /** `online`: the match runs on a server, which does not pause, speed up or wait. */
  attach(session: GameView | null, settings: ModeAndControl, online = false): void {
    this.session = session;
    this.online = online;
    for (const id of ["bPause", "bSpeed", "bNext", "bMenu"]) byId(id).hidden = online;
    // Elsewhere the pause screen leads there.
    byId("ping").hidden = byId("bGear").hidden = !online;
    byId("over").hidden = true;
    const solo = settings.mode === "solo";
    const free = settings.control === "free";
    byId("ctrl").hidden = !solo;
    byId("joy").hidden = !free;
    byId("moveBtn").hidden = free;
    byId("hint").textContent = tipFor(settings);
    byId("turn").hidden = !solo || turnTipHidden();
    byId("deskKeys").replaceChildren(...keyHints(settings, online).flat());
  }

  setSound(on: boolean): void {
    byId("bSnd").innerHTML = on ? ICONS.sound : ICONS.mute;
  }

  /** Round trip in ms; null while the connection is gone. */
  setPing(ms: number | null): void {
    const text = ms === null ? vi.online.reconnecting : vi.online.ping(Math.round(ms));
    if (byId("ping").textContent !== text) byId("ping").textContent = text;
  }

  setSpeed(speed: number): void {
    byId("bSpeed").textContent = `×${speed}`;
  }

  handle(events: readonly SessionEvent[]): void {
    const { session } = this;
    if (!session) return;
    for (const e of events) {
      if ((e.type === "tankHit" || e.type === "tankKilled") && session.localIds.includes(e.tank))
        flashHurt();
      if (e.type === "roundStarted") this.resetRound(session);
      else if (e.type === "waveStarted") {
        byId("round").textContent = String(e.wave);
        this.keepRun(session);
      } else if (e.type === "tankKilled") {
        this.addFeed(session, e.by, e.tank, e.cause);
        const { ctf, tanks } = session.state;
        if (!ctf && session.humansDown && tanks.some((t) => t.alive)) this.showNote(session);
      } else if (e.type === "tankArrived" && !session.humansDown) byId("note").hidden = true;
      else if (e.type === "roundOver") this.showResult(session, e.outcome, e.winner);
      // Decided without a round result, because nobody was left to play against.
      else if (e.type === "matchOver" && byId("over").hidden)
        this.showResult(session, "win", e.winner);
    }
  }

  /** Cheap to call every frame: only touches what changed. */
  update(): void {
    const { session } = this;
    if (!session) return;
    const { ctf, config, time } = session.state;
    // With flags the clock runs down, as time decides many a round.
    byId("time").textContent = formatTime(ctf ? Math.max(0, timeLimitOf(config) - time) : time);
    if (ctf) this.updateScore(session, ctf);
    byId("pause").hidden = !session.paused;
    const icon = session.paused ? "play" : "pause";
    const button = byId("bPause");
    if (button.dataset.icon !== icon) {
      button.dataset.icon = icon;
      button.innerHTML = ICONS[icon];
    }
    for (const t of session.state.tanks) this.updateChip(session, t);
    this.vitals.update(session);
    byId("bSkip").hidden = !session.canSkip;
    const { survival } = session.state;
    if (survival) {
      const hearts = "♥".repeat(Math.max(0, survival.lives));
      if (this.livesNode.textContent !== hearts) this.livesNode.textContent = hearts;
    }
    const [first, second] = session.localIds;
    const own = session.state.tanks.find((t) => t.id === first);
    if (own?.ghost && second === undefined) this.updateGhost(own.cooldown);
    else this.updateHeld(own?.alive && second === undefined ? own.item : null);
  }

  /** Say what a power-up does. Nothing stops for it: the round goes on. */
  explain(lesson: Lesson): void {
    const id = lesson === "reversed" ? "reverse" : lesson;
    const def = powerup(id);
    const help = [
      lesson === "reversed" ? vi.reversed : vi.powerupHelp[id],
      ...(def.kind === "item" ? [vi.lessonItem] : []),
    ].join(", ");
    const box = byId("lesson");
    box.replaceChildren(img(powerupPicture(id)), vi.lesson(def.label, help));
    box.hidden = false;
    clearTimeout(this.lessonTimer);
    this.lessonTimer = setTimeout(() => (box.hidden = true), LESSON_TIME);
  }

  private updateScore(session: GameView, { score, respawns }: CtfState): void {
    const text = `${score.A}–${score.B}`;
    if (this.score !== text) {
      this.score = text;
      byId("round").replaceChildren(
        img(teamPicture("A"), "", vi.teams.A),
        text,
        img(teamPicture("B"), "", vi.teams.B),
      );
    }
    // Not by events: online they are up to a snapshot ahead of the state.
    const waiting = session.humansDown && session.phase === "play";
    byId("note").hidden = !waiting;
    if (!waiting) return;
    const left = respawns.filter((r) => session.localIds.includes(r.id)).map((r) => r.left);
    byId("note").textContent = vi.ctf.back(Math.max(1, Math.ceil(Math.min(...left, CTF.respawn))));
  }

  private resetRound(session: GameView): void {
    const { survival, config } = session.state;
    const ctf = config.mode === "ctf";
    this.score = "";
    byId("game").classList.toggle("ctf", ctf);
    byId("game").classList.toggle("survival", !!survival);
    byId("roundLabel").parentElement?.classList.toggle("of", !!session.roundLimit);
    byId("roundLabel").textContent = survival ? vi.survival.wave : ctf ? vi.ctf.score : vi.round;
    byId("round").textContent = survival
      ? "1"
      : session.roundLimit
        ? `${session.match.round}/${session.roundLimit}`
        : String(session.match.round);
    byId("feed").replaceChildren();
    byId("lesson").hidden = true;
    this.vitals.reset();
    this.feats.clear();
    // By then everybody knows.
    byId("hint").hidden = session.match.round > 1;
    byId("note").hidden = true;
    byId("over").hidden = true;
    this.chips.clear();
    // Side by side in a team game, and whoever holds this device before the others.
    const order = (t: Tank) =>
      (TEAMS as readonly string[]).indexOf(t.side) * 2 - Number(session.localIds.includes(t.id));
    for (const t of session.state.tanks.toSorted((a, b) => order(a) - order(b)))
      this.chips.set(t.id, {
        node: el("div", {
          class: session.localIds.includes(t.id) ? "chip me" : "chip",
          title: tagOf(t),
        }),
        signature: "",
      });
    byId("chips").replaceChildren(...[...this.chips.values()].map((c) => c.node));
    if (!survival) return;
    // The bots come and go too fast for a list: lives and the record are what counts.
    this.best = loadBest(session.state.config.control);
    this.livesNode.title = vi.survival.lives;
    const best = this.best ? vi.survival.best(this.best.wave) : vi.survival.noBest;
    byId("chips").append(this.livesNode, el("div", { class: "chip best" }, best));
  }

  private updateChip(session: GameView, t: Tank): void {
    const chip = this.chips.get(t.id);
    if (!chip) return;
    const wins = session.match.wins[t.side] ?? 0;
    const effects = !t.alive
      ? []
      : POWERUPS.filter((p) => (p.kind === "buff" ? t.buffs[p.id] > 0 : t.item?.type === p.id));
    const max = maxLives(session.state.config);
    const { ctf } = session.state;
    const flag = isTeamId(t.side) ? otherTeam(t.side) : null;
    const carried = flag && ctf?.flags[flag].carrier === t.id ? [flag] : [];
    const signature = [
      ...[wins, t.kills, t.alive, t.lives, ...carried],
      ...effects.map((p) => p.id),
    ].join("|");
    if (signature === chip.signature) return;
    chip.signature = signature;
    chip.node.classList.toggle("dead", !t.alive);
    chip.node.replaceChildren(
      img(tankPicture(t.color, !t.alive, 4, session.looks[t.id]), "av"),
      ...(isTeamId(t.side) ? [img(teamPicture(t.side), "tm", vi.teams[t.side])] : []),
      el("span", { class: "nm" }, t.name),
      ...(max > 1
        ? [
            el(
              "span",
              { class: "hp", title: vi.livesLeft(t.lives) },
              "♥".repeat(t.lives),
              el("i", {}, "♥".repeat(max - t.lives)),
            ),
          ]
        : []),
      el(
        "span",
        { class: "ef" },
        ...carried.map((side) => img(flagPicture(side), "", vi.ctf.flag(side))),
        ...effects.map((p) => img(powerupPicture(p.id), "", p.label)),
      ),
      // One long round: only the tanks destroyed count, on every screen size.
      ...(session.state.survival || ctf
        ? [img(boomPicture(), "st", vi.kills), el("b", { title: vi.kills }, String(t.kills))]
        : [
            img(starPicture(), "st"),
            el("b", { title: vi.roundWins }, String(wins)),
            el("b", { class: "kl", title: vi.kills }, String(t.kills)),
          ]),
    );
  }

  /** The end of a daily challenge: what became of it, and what the button does. */
  setVerdict(text: string, state: Handing): void {
    byId("overTitle").textContent = vi.daily.title;
    byId("overSub").textContent = text;
    byId("bNext").textContent = state === "retry" ? vi.daily.retry : vi.daily.board;
    this.lockNext(state === "sending");
  }

  private lockNext(locked: boolean): void {
    (byId("bNext") as HTMLButtonElement).disabled = locked;
  }

  private keepRun(session: GameView): Run {
    const run = runOf(session.state, session.localIds[0] ?? "");
    noteRun(session.state.config.control, run);
    return run;
  }

  private showNote(session: GameView): void {
    const lives = session.state.survival?.lives;
    if (lives !== undefined) {
      byId("note").textContent = vi.survival.back(lives);
      byId("note").hidden = lives <= 0;
      return;
    }
    const ghost = session.state.tanks.some((t) => t.ghost && session.localIds.includes(t.id));
    byId("note").textContent = ghost
      ? vi.ghost.note
      : this.online
        ? vi.online.watching
        : vi.allHumansDown;
    byId("note").hidden = false;
  }

  /** What the item button does for a ghost. */
  private updateGhost(cooldown: number): void {
    const wait = Math.max(0, Math.ceil(cooldown));
    const signature = `ghost${wait}`;
    if (signature === this.heldSignature) return;
    this.heldSignature = signature;
    const button = byId("itemBtn");
    button.hidden = byId("held").hidden = false;
    button.classList.toggle("wait", wait > 0);
    button.replaceChildren(
      img(giftPicture(), "", vi.ghost.drop),
      ...(wait ? [el("b", {}, String(wait))] : []),
    );
    byId("held").replaceChildren(
      img(giftPicture()),
      el("span", {}, wait ? vi.ghost.wait(wait) : vi.ghost.drop),
      key("G"),
    );
  }

  private updateHeld(item: { type: ItemId; count: number } | null): void {
    const signature = item ? `${item.type}${item.count}` : "";
    if (signature === this.heldSignature) return;
    this.heldSignature = signature;
    byId("itemBtn").classList.remove("wait");
    byId("itemBtn").hidden = byId("held").hidden = !item;
    if (!item) return;
    const count = item.count > 1 ? ` ×${item.count}` : "";
    byId("itemBtn").replaceChildren(img(powerupPicture(item.type), "", powerup(item.type).label));
    byId("held").replaceChildren(
      img(powerupPicture(item.type)),
      el("span", {}, vi.held[item.type] + count),
      key("G"),
    );
  }

  private addFeed(
    { state: { tanks }, looks }: GameView,
    by: string,
    victimId: string,
    cause: KillCause,
  ): void {
    const victim = tanks.find((t) => t.id === victimId);
    const killer = tanks.find((t) => t.id === by) ?? victim;
    if (!victim || !killer) return;
    const self = killer === victim;
    const entry = el(
      "div",
      {},
      img(tankPicture(killer.color, self, 4, looks[killer.id])),
      el(
        "span",
        {},
        killer.name,
        el("br"),
        " ",
        el(
          "small",
          {},
          cause === "forfeit"
            ? vi.leftMatch
            : cause === "zone"
              ? vi.fellOff
              : self
                ? vi.killedSelf
                : vi.killed(victim.name),
        ),
      ),
      img(boomPicture(), "bm"),
    );
    const feed = byId("feed");
    feed.append(entry);
    while (feed.children.length > FEED_LIMIT) feed.firstElementChild?.remove();
    setTimeout(() => {
      entry.remove();
    }, FEED_TIME);
  }

  /** Somebody did something that may earn them a word at the end of the round. */
  addFeat(feat: Highlight): void {
    this.feats.add(feat);
  }

  /** Everybody in the round; `survival` has just the one player, and the title says it all. */
  private showStandings(session: GameView, winner: string | null): void {
    const { state, match, looks, localIds } = session;
    const rows = state.survival ? [] : standingsOf(state, match.wins, winner, this.feats);
    byId("overRows").hidden = !rows.length;
    byId("overRows").replaceChildren(
      ...rows.map((r) =>
        el(
          "li",
          { class: localIds.includes(r.id) ? "me" : "" },
          img(tankPicture(r.color, !r.alive, 4, looks[r.id]), "av"),
          ...(isTeamId(r.side) ? [img(teamPicture(r.side), "tm", vi.teams[r.side])] : []),
          el("span", { class: "nm" }, r.name),
          ...(r.award ? [el("span", { class: "tag" }, vi.awards[r.award])] : []),
          // One long round decides with flags: there are no others to have won.
          ...(state.ctf ? [] : count(starPicture(), vi.roundWins, r.wins)),
          ...count(boomPicture(), vi.kills, r.kills),
        ),
      ),
    );
  }

  private showResult(
    session: GameView,
    outcome: Parameters<typeof summarize>[2],
    winningSide: string | null,
  ): void {
    const { title, detail, color } = summarize(
      session.state,
      session.match,
      outcome,
      session.champion,
    );
    const run = session.state.survival ? this.keepRun(session) : null;
    const champion = run ? isBetter(run, this.best) : session.champion !== null;
    const winner = session.state.tanks.find((t) => t.color === color);
    byId("overPic").replaceChildren(
      img(color ? tankPicture(color, false, 8, session.looks[winner?.id ?? ""]) : boomPicture()),
    );
    this.showStandings(session, winningSide);
    byId("overTitle").textContent = title;
    // Online nobody has to press anything; say so instead of showing buttons.
    const next = champion ? vi.online.toLobby : vi.online.nextRound;
    byId("overSub").textContent = [detail, ...(this.online ? [next] : [])]
      .filter(Boolean)
      .join(" · ");
    this.lockNext(false);
    byId("bNext").textContent = run
      ? vi.survival.again
      : champion
        ? vi.over.newMatch
        : vi.over.next;
    if (run && champion) byId("overSub").textContent = `${vi.survival.newBest} ${detail}`;
    byId("over").classList.toggle("champ", champion);
    byId("conf").hidden = !champion;
    byId("note").hidden = true;
    byId("over").hidden = false;
  }

  /** The feed sits in the side column on desktop, below a tall phone's arena, or on its frame. */
  private placeFeed(): void {
    if (this.wide.matches) byId("feedDesk").append(byId("feed"));
    else if (this.tall.matches) byId("feedTall").append(byId("feed"));
    else byId("cv").after(byId("feed"));
  }
}

const count = (picture: string, title: string, n: number) => [
  img(picture, "st", title),
  el("b", { title }, String(n)),
];

/** The rim of the arena lights up red: the player was hit. */
function flashHurt(): void {
  if (!isCalm()) byId("hurt").animate([{ opacity: 1 }, { opacity: 0 }], HURT_TIME);
}

function tagOf(t: Tank): string {
  return BOT_TAGS.get(t.botId ?? "") ?? "";
}
