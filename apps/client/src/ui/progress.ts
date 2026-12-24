import { ACHIEVEMENTS, hasEarned, type PlayerTotals } from "@tank/protocol";
import type { AccountClient } from "../net/account.ts";
import { byId } from "./dom.ts";
import { goalRow } from "./ranking.ts";

type Goal = (typeof ACHIEVEMENTS)[number];
type Accounts = Pick<AccountClient, "current" | "totals">;

/** Milliseconds before each look at the totals: the match is saved a moment after its end. */
const WAITS = [800, 1500, 3000];

/** What a match brought: goals reached with it, and the one that is closest now. */
export function newsOf(before: PlayerTotals, after: PlayerTotals): Goal[] {
  const reached = ACHIEVEMENTS.filter((a) => hasEarned(a.id, after) && !hasEarned(a.id, before));
  const share = (a: Goal) => after[a.stat] / a.goal;
  const next = ACHIEVEMENTS.filter((a) => !hasEarned(a.id, after)).toSorted(
    (a, b) => share(b) - share(a),
  );
  return [...reached, ...next.slice(0, 1)];
}

/** Shows in the lobby how far a match has brought its player. Silent without an account. */
export class Progress {
  private readonly accounts: Accounts;
  private readonly show: (goals: Goal[], totals: PlayerTotals) => void;
  private readonly waits: readonly number[];
  private start: Promise<{ id: string; totals: PlayerTotals } | null> = Promise.resolve(null);
  /** Counts the matches, so that a late answer does not show up in the next one. */
  private turn = 0;

  constructor(accounts: Accounts, show = showGoals, waits = WAITS) {
    this.accounts = accounts;
    this.show = show;
    this.waits = waits;
  }

  /** A match begins: remember what there was before it. */
  begin(): void {
    this.turn++;
    this.show([], { matches: 0, wins: 0, kills: 0, days: 0 });
    this.start = this.look();
  }

  /** It is over, or was left; then there is nothing new to show. */
  async end(): Promise<void> {
    const { turn } = this;
    const before = await this.start;
    if (!before) return;
    for (const wait of this.waits) {
      await new Promise((done) => setTimeout(done, wait));
      if (turn !== this.turn) return;
      const totals = await this.accounts.totals(before.id).catch(() => null);
      if (turn !== this.turn || !totals) return;
      if (totals.matches === before.totals.matches) continue;
      this.show(newsOf(before.totals, totals), totals);
      return;
    }
  }

  private async look() {
    try {
      const id = (await this.accounts.current())?.id;
      return id === undefined ? null : { id, totals: await this.accounts.totals(id) };
    } catch {
      return null; // no account service: playing works without it
    }
  }
}

function showGoals(goals: Goal[], totals: PlayerTotals): void {
  byId("progressCard").hidden = !goals.length;
  byId("progress").replaceChildren(...goals.map((goal) => goalRow(goal, totals)));
}
