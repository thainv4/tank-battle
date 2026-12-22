import { hashState, RULES_VERSION } from "@tank/core";
import {
  DAILY,
  packRun,
  type DailyChallenge,
  type DailyRow,
  type DailyRun,
  type DailyScore,
} from "@tank/protocol";
import type { Session } from "../game/session.ts";
import { formatTime } from "../game/summary.ts";
import { vi } from "../i18n/vi.ts";
import { ApiError, type AccountClient } from "../net/account.ts";
import { byId, el } from "./dom.ts";
import { showScreen } from "./screens.ts";

/** `retry`: handing in failed, but may work later. */
export type Handing = "sending" | "retry" | "done";

export interface DailyHost {
  accounts: AccountClient;
  onStart: (challenge: DailyChallenge) => void;
  onExit: () => void;
  /** News for the result panel. */
  onVerdict: (text: string, state: Handing) => void;
}

/** The page of the daily challenge, and handing in what was played. */
export class DailyPage {
  private readonly host: DailyHost;
  private challenge: DailyChallenge | null = null;
  /** Played, but not handed in yet. */
  private run: DailyRun | null = null;
  /** On its way: sending it twice would cost two attempts. */
  private sending: DailyRun | null = null;
  /** Counts the visits, so that a late answer cannot fill a page left meanwhile. */
  private visit = 0;

  constructor(host: DailyHost) {
    this.host = host;
    byId("bDaily").addEventListener("click", () => void this.open());
    byId("bDailyBack").addEventListener("click", () => {
      this.visit++;
      host.onExit();
    });
    byId("bDailyStart").addEventListener("click", () => {
      if (this.challenge) host.onStart(this.challenge);
    });
  }

  async open(): Promise<void> {
    const visit = ++this.visit;
    this.challenge = null;
    byId("dailyCard").hidden = true;
    byId("dailyBoard").replaceChildren();
    byId("dailyNote").textContent = vi.ranking.loading;
    showScreen("daily");
    const { accounts } = this.host;
    try {
      const [challenge, board, me] = await Promise.all([
        accounts.daily(),
        accounts.dailyBoard(),
        accounts.current(),
      ]);
      if (visit !== this.visit) return;
      if (challenge.rules !== RULES_VERSION) {
        byId("dailyNote").textContent = vi.online.errors.version;
        return;
      }
      this.challenge = challenge;
      byId("dailyCard").hidden = false;
      byId("dailyInfo").textContent = vi.daily.info(
        challenge.day.split("-").reverse().join("/"),
        vi.map[challenge.config.map],
      );
      byId("dailyNote").textContent = board.rows.length ? "" : vi.daily.empty;
      byId("dailyBoard").replaceChildren(...board.rows.map((r) => boardRow(r, r.id === me?.id)));
    } catch {
      if (visit === this.visit) byId("dailyNote").textContent = vi.ranking.unreachable;
    }
  }

  /** Hand in a finished session. */
  finish(session: Session): void {
    const { challenge } = this;
    if (!challenge) return;
    this.run = packRun(challenge.day, session.record, hashState(session.state));
    void this.submit();
  }

  /** Send the run that is waiting; again, if the first time did not work. */
  async submit(): Promise<void> {
    const { run } = this;
    if (!run || run === this.sending) return;
    this.sending = run;
    this.host.onVerdict(vi.daily.sending, "sending");
    try {
      const { score, best, rank, attemptsLeft } = await this.host.accounts.submitDaily(run);
      if (run !== this.run) return; // the next one has been played meanwhile
      const record = score.points === best.points && score.ticks === best.ticks;
      this.run = null;
      this.host.onVerdict(
        [
          describe(score),
          record ? vi.daily.rank(rank) : vi.daily.best(best.points, rank),
          vi.daily.left(attemptsLeft),
        ].join(" "),
        "done",
      );
    } catch (error) {
      if (run !== this.run) return;
      const status = error instanceof ApiError ? error.status : 0;
      const text = REFUSALS[status];
      if (text) this.run = null;
      this.host.onVerdict(text ?? vi.daily.failed, text ? "done" : "retry");
    } finally {
      if (this.sending === run) this.sending = null;
    }
  }

  get waiting(): boolean {
    return this.run !== null;
  }
}

/** Answers that will not change by asking again. */
const REFUSALS: Partial<Record<number, string>> = {
  403: vi.daily.noneLeft,
  409: vi.online.errors.version,
  422: vi.daily.refused,
};

const describe = (s: DailyScore) => vi.daily.detail(s.points, s.wins, s.kills);

function boardRow(row: DailyRow, me: boolean): HTMLElement {
  return el(
    "li",
    { class: me ? "row me" : "row" },
    el("b", { class: "rk" }, String(row.rank)),
    el(
      "span",
      { class: "nm" },
      row.name,
      el("small", {}, vi.daily.row(row.wins, DAILY.rounds, row.kills, formatTime(row.ticks / 60))),
    ),
    el("b", { class: "tag" }, vi.daily.points(row.points)),
  );
}
