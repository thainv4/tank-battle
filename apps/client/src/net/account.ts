import type {
  Account,
  HistoryPage,
  LeaderboardRow,
  Look,
  NewSession,
  PlayerTotals,
  Profile,
  SignedIn,
} from "@tank/protocol";

const DEVICE_KEY = "tank.device.v1";
/** Playing must not wait longer than this for an account. */
const TIMEOUT = 6000;

/** The account service answered, but not with what was asked for. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * This device's account. There is none until something needs it; then a guest account is opened.
 * All methods reject when the service cannot be reached, except for `identify`.
 */
export class AccountClient {
  private readonly url: string;
  private readonly store: Store;
  private entering: Promise<SignedIn> | null = null;

  constructor(url: string, store: Store) {
    this.url = url;
    this.store = store;
  }

  /** Who to join a room as, with which model; anonymous when there is no account to be had. */
  async identify(name: string, model?: Look["model"]): Promise<{ name: string; token?: string }> {
    try {
      let me = await this.signIn(name);
      if (name && me.account.name !== name)
        me = await this.request<SignedIn>("PATCH", "me", { name }, me.access);
      const { look } = me.account;
      if (model && look.model !== model)
        // Rather the old model than no account.
        me = await this.wear({ ...look, model }, me.access).catch(() => me);
      return { name: me.account.name, token: me.access };
    } catch {
      return { name };
    }
  }

  /** Come back as this device's account, or open one for a guest called `name`. */
  signIn(name = ""): Promise<SignedIn> {
    // Two callers at once must not open two accounts.
    this.entering ??= this.enter(name).finally(() => {
      this.entering = null;
    });
    return this.entering;
  }

  /** The account of this device, if it has one. */
  async current(): Promise<Account | null> {
    return this.load() === null ? null : (await this.signIn()).account;
  }

  /** Give this device's account a username and password; status 409 when the name is taken. */
  async register(username: string, password: string): Promise<Account> {
    const { access } = await this.signIn();
    const body = { username, password };
    return (await this.request<SignedIn>("POST", "auth/register", body, access)).account;
  }

  /** Change to another account; status 401 when username or password are wrong. */
  async login(username: string, password: string): Promise<Account> {
    return this.adopt(await this.request("POST", "auth/login", { username, password })).account;
  }

  /**
   * Change to the account linked to a Google account; status 404 when there is none.
   * `credential`: the ID token from Google's button.
   */
  async google(credential: string): Promise<Account> {
    return this.adopt(await this.request("POST", "auth/google", { credential })).account;
  }

  /** Status 403 when `current` is wrong. Every other device is signed out. */
  async changePassword(current: string, password: string): Promise<Account> {
    const { access } = await this.signIn();
    const body = { current, password };
    return this.adopt(await this.request("PUT", "me/password", body, access)).account;
  }

  /** Set a new password with the word of the linked Google account instead of the old one. */
  async resetPassword(credential: string, password: string): Promise<Account> {
    const body = { credential, password };
    return this.adopt(await this.request("POST", "auth/reset", body)).account;
  }

  /** Let a Google account open this device's account; status 409 when it opens another one. */
  async linkGoogle(credential: string): Promise<Account> {
    const { access } = await this.signIn();
    return (await this.request<SignedIn>("PUT", "me/google", { credential }, access)).account;
  }

  /** Forget the account on this device. */
  async signOut(): Promise<void> {
    const refresh = this.load();
    this.save(null);
    if (refresh) await this.request("DELETE", "auth/session", { refresh });
  }

  leaderboard(): Promise<LeaderboardRow[]> {
    return this.request("GET", "leaderboard");
  }

  profile(id: string): Promise<Profile> {
    return this.request("GET", `players/${id}`);
  }

  totals(id: string): Promise<PlayerTotals> {
    return this.request("GET", `players/${id}/totals`);
  }

  /** Put on a look; rejects with status 403 when something in it is still locked. */
  async dress(look: Look): Promise<Account> {
    const { access } = await this.signIn();
    return (await this.wear(look, access)).account;
  }

  private wear(look: Look, access: string): Promise<SignedIn> {
    return this.request("PUT", "me/look", look, access);
  }

  history(id: string, before: string | null = null): Promise<HistoryPage> {
    return this.request("GET", `players/${id}/matches${before ? `?before=${before}` : ""}`);
  }

  private async enter(name: string): Promise<SignedIn> {
    const refresh = this.load();
    if (refresh)
      try {
        return await this.request<SignedIn>("POST", "auth/refresh", { refresh });
      } catch (error) {
        // Only a session that has ended makes room for a new account.
        if (!(error instanceof ApiError && error.status === 401)) throw error;
      }
    return this.adopt(await this.request("POST", "auth/guest", name ? { name } : {}));
  }

  private adopt(session: NewSession): NewSession {
    this.save(session.refresh);
    return session;
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    access?: string,
  ): Promise<T> {
    const response = await fetch(`${this.url}/${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(access === undefined ? {} : { authorization: `Bearer ${access}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!response.ok) throw new ApiError(response.status, `${method} ${path}`);
    return (response.status === 204 ? undefined : await response.json()) as T;
  }

  private load(): string | null {
    try {
      return this.store.getItem(DEVICE_KEY);
    } catch {
      return null; // storage blocked
    }
  }

  private save(refresh: string | null): void {
    try {
      if (refresh === null) this.store.removeItem(DEVICE_KEY);
      else this.store.setItem(DEVICE_KEY, refresh);
    } catch {
      // Then the account lasts as long as nobody asks for it again.
    }
  }
}
