import {
  ACHIEVEMENTS,
  type Account,
  type HistoryMatch,
  type LeaderboardRow,
  type Look,
  type PlayerTotals,
  type Profile,
} from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { ApiError, type AccountClient } from "../net/account.ts";
import { loadLook, saveLook } from "../look-store.ts";
import { heroPicture, tankPicture } from "../render/art.ts";
import { loadSettings } from "../settings.ts";
import { byId, el, img } from "./dom.ts";
import { AuthDialog, type AuthMode } from "./auth-dialog.ts";
import { GOOGLE_CLIENT_ID, googleButton } from "./google.ts";
import { ICONS } from "./icons.ts";
import { showScreen } from "./screens.ts";
import { showWardrobe } from "./wardrobe.ts";

type Home = "menu" | "online";

/** How many of the leaderboard stand on the podium. */
const PODIUM = 3;

export interface RankingHost {
  accounts: AccountClient;
  /** Leave these pages, for where they were opened. */
  onExit: (to: Home) => void;
  /** This device now belongs to another account, or (null) to none. */
  onAccount: (account: Account | null) => void;
}

/** The pages around the rating: leaderboard, a player's profile and their matches. */
export class Ranking {
  private readonly host: RankingHost;
  private readonly auth: AuthDialog;
  /** Counts the pages opened, so that a late answer cannot fill the wrong one. */
  private visit = 0;
  private me: string | null = null;
  private fromBoard = false;
  private home: Home = "online";

  constructor(host: RankingHost) {
    this.host = host;
    this.auth = new AuthDialog(host.accounts, (account, note) => {
      host.onAccount(account);
      void this.profile(null, note);
    });
    for (const id of ["bRankingBack", "bProfileBack"]) byId(id).innerHTML = ICONS.back;
    byId("bMe").innerHTML = ICONS.person;
    byId("bRanking").insertAdjacentHTML("afterbegin", ICONS.cup);
    byId("bProfile").insertAdjacentHTML("afterbegin", ICONS.person);
    byId("bRanking").addEventListener("click", () => {
      this.home = "online";
      void this.leaderboard();
    });
    byId("bProfile").addEventListener("click", () => {
      this.home = "online";
      void this.profile(null);
    });
    byId("bMe").addEventListener("click", () => {
      this.home = "menu";
      void this.profile(null);
    });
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
    this.host.onExit(this.home);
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
      const items = rows.map((row) => this.boardRow(row));
      byId("board").replaceChildren(
        ...(rows.length
          ? [
              el(
                "div",
                { class: "panel" },
                el("ol", { class: "podium" }, ...items.slice(0, PODIUM)),
              ),
            ]
          : []),
        ...(rows.length > PODIUM ? [el("ol", { class: "board" }, ...items.slice(PODIUM))] : []),
      );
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
      el("b", { class: "pt" }, `★ ${row.rating}`),
    );
    button.addEventListener("click", () => void this.profile(row.id));
    return el("li", {}, button);
  }

  /** `id` null: the person at this device. `note`: what to tell them once it is there. */
  private async profile(id: string | null, note = ""): Promise<void> {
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
      byId("profileNote").textContent = note;
      this.showProfile(profile);
      const picture = byId("profilePic");
      picture.hidden = !own; // how others dress is not part of their profile
      if (own) this.showOwn({ ...own.look, model: loadLook().model });
      byId("achievementsCard").hidden = false;
      byId("achievements").replaceChildren(...ACHIEVEMENTS.map((a) => goalRow(a, totals)));
      if (own) {
        this.showAccount(own, totals);
        // The menu of this device decides on the model.
        const worn = { ...own.look, model: loadLook().model };
        saveLook(worn);
        byId("looksCard").hidden = false;
        showWardrobe(worn, totals, async (look) => {
          const { look: now } = await accounts.dress(look);
          saveLook(now);
          this.showOwn(now);
        });
      }
      byId("historyCard").hidden = false;
      byId("historyEmpty").hidden = page.matches.length > 0;
      this.addMatches(who, page.matches, page.next);
    });
  }

  /** The tank of the person at this device. */
  private showOwn(look: Look): void {
    byId("profilePic").replaceChildren(img(heroPicture(loadSettings().colors[0], look)));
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

  private showAccount(account: Account, { matches }: PlayerTotals): void {
    const { username, linked } = account;
    const isGuest = username === null && !linked;
    byId("accountCard").hidden = false;
    byId("accountInfo").textContent =
      username !== null ? vi.auth.signedIn(username) : linked ? vi.auth.onlyGoogle : vi.auth.guest;
    const opens = (id: string, mode: AuthMode, wanted: boolean) => {
      const button = byId(id);
      button.hidden = !wanted;
      button.textContent = vi.auth[mode].title;
      button.onclick = () => {
        this.auth.open(mode, account, isGuest && matches > 0);
      };
    };
    opens("bRegister", isGuest ? "register" : "secure", username === null);
    opens("bLogin", "login", isGuest);
    opens("bPassword", "change", username !== null);
    // A guest who signs out could never come back.
    byId("bSignOut").hidden = isGuest;

    const mayLink = username !== null && !linked && GOOGLE_CLIENT_ID !== "";
    const info = byId("googleInfo");
    info.hidden = username === null || !(linked || mayLink);
    info.textContent = linked ? vi.auth.linked : vi.auth.mayLink;
    const place = byId("google");
    place.replaceChildren();
    if (!mayLink) return;
    googleButton(place, "continue_with", (credential) => void this.link(credential)).catch(() => {
      byId("profileNote").textContent = vi.auth.linkFailed;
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
      await this.host.accounts.linkGoogle(credential);
    } catch (error) {
      const taken = error instanceof ApiError && error.status === 409;
      byId("profileNote").textContent = taken ? vi.auth.linkTaken : vi.auth.linkFailed;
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
