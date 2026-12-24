import {
  ACHIEVEMENTS,
  type Account,
  type HistoryMatch,
  type LeaderboardRow,
  type PlayerTotals,
  type Profile,
} from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { ApiError, type AccountClient } from "../net/account.ts";
import { loadLook, saveLook } from "../look-store.ts";
import { tankPicture } from "../render/art.ts";
import { byId, el, img } from "./dom.ts";
import { googleButton } from "./google.ts";
import { showScreen } from "./screens.ts";
import { showWardrobe } from "./wardrobe.ts";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

export interface RankingHost {
  accounts: AccountClient;
  /** Leave these pages. */
  onExit: () => void;
  /** This device now belongs to another account, or (null) to none. */
  onAccount: (account: Account | null) => void;
}

/** The pages around the rating: leaderboard, a player's profile and their matches. */
export class Ranking {
  private readonly host: RankingHost;
  /** Counts the pages opened, so that a late answer cannot fill the wrong one. */
  private visit = 0;
  private me: string | null = null;
  private fromBoard = false;

  constructor(host: RankingHost) {
    this.host = host;
    byId("bRanking").addEventListener("click", () => void this.leaderboard());
    byId("bProfile").addEventListener("click", () => void this.profile(null));
    byId("bRankingBack").addEventListener("click", () => {
      this.exit();
    });
    byId("bProfileBack").addEventListener("click", () => {
      if (this.fromBoard) void this.leaderboard();
      else this.exit();
    });
    byId("bSignOut").addEventListener("click", () => void this.signOut());
  }

  private exit(): void {
    this.visit++;
    this.host.onExit();
  }

  private async leaderboard(): Promise<void> {
    byId("board").replaceChildren();
    showScreen("ranking");
    await this.load("rankingNote", async (current) => {
      const { accounts } = this.host;
      const [rows, me] = await Promise.all([accounts.leaderboard(), accounts.current()]);
      if (!current()) return;
      this.me = me?.id ?? null;
      byId("rankingNote").textContent = rows.length ? "" : vi.ranking.empty;
      byId("board").replaceChildren(...rows.map((row) => this.boardRow(row)));
    });
  }

  private boardRow(row: LeaderboardRow): HTMLElement {
    const button = el(
      "button",
      { class: row.id === this.me ? "me" : "" },
      el("b", { class: "rk" }, String(row.rank)),
      el(
        "span",
        { class: "nm" },
        row.name,
        el("small", {}, vi.ranking.record(row.wins, row.games)),
      ),
      el("b", { class: "tag" }, `★ ${row.rating}`),
    );
    button.addEventListener("click", () => void this.profile(row.id));
    return el("li", {}, button);
  }

  /** `id` null: the person at this device. */
  private async profile(id: string | null): Promise<void> {
    this.fromBoard = id !== null;
    for (const part of [
      "profileCard",
      "achievementsCard",
      "looksCard",
      "accountCard",
      "historyCard",
    ])
      byId(part).hidden = true;
    byId("history").replaceChildren();
    showScreen("profile");
    await this.load("profileNote", async (current) => {
      const { accounts } = this.host;
      const own = id === null ? (await accounts.signIn()).account : null;
      const who = own?.id ?? id ?? "";
      const [profile, page, totals] = await Promise.all([
        accounts.profile(who),
        accounts.history(who),
        accounts.totals(who),
      ]);
      if (!current()) return;
      byId("profileNote").textContent = "";
      this.showProfile(profile);
      byId("achievementsCard").hidden = false;
      byId("achievements").replaceChildren(...ACHIEVEMENTS.map((a) => goalRow(a, totals)));
      if (own) {
        this.showAccount(own);
        // The menu of this device decides on the model.
        const worn = { ...own.look, model: loadLook().model };
        saveLook(worn);
        byId("looksCard").hidden = false;
        showWardrobe(worn, totals, async (look) => {
          saveLook((await accounts.dress(look)).look);
        });
      }
      byId("historyCard").hidden = false;
      byId("historyEmpty").hidden = page.matches.length > 0;
      this.addMatches(who, page.matches, page.next);
    });
  }

  private showProfile({ name, rating, rank, games, wins }: Profile): void {
    byId("profileCard").hidden = false;
    byId("profileName").textContent = name;
    const stats: [string, string][] = [
      [vi.ranking.rating, `★ ${rating}`],
      [vi.ranking.rank, rank === null ? "–" : `#${rank}`],
      [vi.ranking.games, String(games)],
      [vi.ranking.winRate, games ? `${Math.round((100 * wins) / games)}%` : "–"],
    ];
    byId("stats").replaceChildren(
      ...stats.map(([label, value]) => el("div", {}, el("dt", {}, label), el("dd", {}, value))),
    );
  }

  private showAccount({ linked }: Account): void {
    byId("accountCard").hidden = false;
    byId("accountInfo").textContent = linked
      ? vi.ranking.linked
      : GOOGLE_CLIENT_ID
        ? vi.ranking.guest
        : vi.ranking.guestOnly;
    // A guest who signs out could never come back.
    byId("bSignOut").hidden = !linked;
    const place = byId("google");
    place.replaceChildren();
    if (linked || !GOOGLE_CLIENT_ID) return;
    googleButton(place, GOOGLE_CLIENT_ID, (credential) => void this.link(credential)).catch(() => {
      byId("profileNote").textContent = vi.ranking.googleFailed;
    });
  }

  private addMatches(who: string, matches: HistoryMatch[], next: string | null): void {
    byId("history").append(...matches.map((match) => matchRow(who, match)));
    const more = byId("bMore") as HTMLButtonElement;
    more.hidden = next === null;
    more.disabled = false;
    more.onclick = () => {
      more.disabled = true;
      const { visit } = this;
      this.host.accounts.history(who, next).then(
        (page) => {
          if (visit === this.visit) this.addMatches(who, page.matches, page.next);
        },
        () => {
          more.disabled = false;
        },
      );
    };
  }

  private async link(credential: string): Promise<void> {
    try {
      this.host.onAccount(await this.host.accounts.google(credential));
    } catch {
      byId("profileNote").textContent = vi.ranking.googleFailed;
      return;
    }
    await this.profile(null);
  }

  private async signOut(): Promise<void> {
    // Without the service the session stays open there, but this device has forgotten it.
    await this.host.accounts.signOut().catch(() => undefined);
    this.host.onAccount(null);
    this.exit();
  }

  /** Run `work` for a page that has just been opened, telling the reader how it goes. */
  private async load(note: string, work: (current: () => boolean) => Promise<void>) {
    const visit = ++this.visit;
    const current = () => visit === this.visit;
    byId(note).textContent = vi.ranking.loading;
    try {
      await work(current);
    } catch (error) {
      if (!current()) return;
      const gone = error instanceof ApiError && error.status === 404;
      byId(note).textContent = gone ? vi.ranking.gone : vi.ranking.unreachable;
    }
  }
}

/** An achievement with how far along it is. */
export function goalRow({ id, stat, goal }: (typeof ACHIEVEMENTS)[number], totals: PlayerTotals) {
  const now = Math.min(totals[stat], goal);
  const bar = el("progress");
  bar.max = goal;
  bar.value = now;
  bar.setAttribute("aria-label", vi.achievements[id]);
  return el(
    "li",
    { class: now >= goal ? "done" : "" },
    el("span", {}, vi.achievements[id]),
    el("small", {}, now >= goal ? `✓ ${vi.earned}` : `${now}/${goal}`),
    bar,
  );
}

const DATE = new Intl.DateTimeFormat("vi", { dateStyle: "short", timeStyle: "short" });

function matchRow(who: string, match: HistoryMatch): HTMLElement {
  const { players, ratingChange: change } = match;
  const place = players.find((p) => p.userId === who)?.place ?? players.length;
  const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
  return el(
    "li",
    {},
    el(
      "div",
      { class: "line" },
      el("b", {}, place === 1 ? vi.ranking.won : vi.ranking.place(place, players.length)),
      ...(change === null
        ? []
        : [el("span", { class: change < 0 ? "tag down" : "tag up" }, signed(change))]),
      el("small", {}, DATE.format(new Date(match.endedAt))),
    ),
    el(
      "small",
      {},
      [vi.control[match.control], vi.map[match.map], vi.ranking.length(match.seconds)].join(" · "),
    ),
    el(
      "div",
      { class: "crew" },
      ...players.map((p) =>
        el(
          "span",
          { class: p.userId === who ? "me" : "" },
          img(tankPicture(p.color)),
          p.name,
          el("small", {}, vi.rounds(p.wins)),
        ),
      ),
    ),
  );
}
