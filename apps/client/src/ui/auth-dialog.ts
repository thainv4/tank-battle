import { PASSWORD_MAX, PASSWORD_MIN, parseUsername, type Account } from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { ApiError, type AccountClient } from "../net/account.ts";
import { setUpDialog } from "./dialog.ts";
import { byId } from "./dom.ts";
import { GOOGLE_CLIENT_ID, googleButton } from "./google.ts";

type Field = "username" | "current" | "password" | "repeat";

/** What each form asks for. */
const FIELDS = {
  login: ["username", "password"],
  register: ["username", "password", "repeat"],
  /** Somebody who so far only has Google adds a username and a password. */
  secure: ["username", "password", "repeat"],
  change: ["current", "password", "repeat"],
  /** Only Google's button: whoever it lets in goes on to `reset`. */
  forgot: [],
  reset: ["password", "repeat"],
} as const satisfies Record<string, readonly Field[]>;
export type AuthMode = keyof typeof FIELDS;

const input = (id: Field) => byId(id) as HTMLInputElement;

/** The forms for signing in, for registering and for a new password. */
export class AuthDialog {
  private readonly dialog = setUpDialog("auth");
  private readonly fields = {
    ...{ username: input("username"), current: input("current") },
    ...{ password: input("password"), repeat: input("repeat") },
  };
  private readonly submit = byId("bAuth") as HTMLButtonElement;
  private readonly accounts: AccountClient;
  private readonly onAccount: (account: Account, note: string) => void;
  private mode: AuthMode = "login";
  /** Where the way back from `forgot` leads. */
  private before: AuthMode = "login";
  private account: Account | null = null;
  /** Google's word for who is setting a new password. */
  private credential = "";
  /** The guest on this device has played, which signing in to another account leaves behind. */
  private guestHasPlayed = false;

  /** `onAccount`: this is the account of this device now; `note` says what has been done. */
  constructor(accounts: AccountClient, onAccount: (account: Account, note: string) => void) {
    this.accounts = accounts;
    this.onAccount = onAccount;
    const { current, password, repeat } = this.fields;
    for (const field of [current, password, repeat]) field.maxLength = PASSWORD_MAX;
    byId("authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      void this.send();
    });
    byId("bAuthSwitch").addEventListener("click", () => {
      if (this.mode === "forgot") this.show(this.before);
      else this.show(this.mode === "login" ? "register" : "login");
    });
    byId("bForgot").addEventListener("click", () => {
      this.before = this.mode;
      this.show("forgot");
    });
    this.dialog.addEventListener("close", () => {
      current.value = password.value = repeat.value = this.credential = "";
    });
  }

  open(mode: AuthMode, account: Account, guestHasPlayed: boolean): void {
    this.account = account;
    this.guestHasPlayed = guestHasPlayed;
    this.show(mode);
    this.dialog.showModal();
    this.focusFirst();
  }

  private show(mode: AuthMode): void {
    this.mode = mode;
    const asked: readonly Field[] = FIELDS[mode];
    for (const id of Object.keys(this.fields))
      byId(`${id}Row`).hidden = !asked.includes(id as Field);
    // Also where it is not asked for: password managers save the new password under this name.
    if (this.account?.username) this.fields.username.value = this.account.username;

    byId("authTitle").textContent = vi.auth[mode].title;
    byId("authHint").textContent = this.hint();
    this.submit.hidden = mode === "forgot";
    if (mode !== "forgot") this.submit.textContent = vi.auth[mode].submit;

    const isLogin = mode === "login";
    byId("usernameHint").hidden = byId("passwordHint").hidden = isLogin;
    // Lets password managers offer the saved password here and a new one there.
    this.fields.password.autocomplete = isLogin ? "current-password" : "new-password";
    const replaces = mode === "change" || mode === "reset";
    byId("passwordLabel").textContent = replaces ? vi.auth.newPassword : vi.auth.password;

    // Only a linked Google account can vouch for somebody without the password.
    const mayReset = isLogin || (mode === "change" && this.account?.linked === true);
    byId("bForgot").hidden = !mayReset || !GOOGLE_CLIENT_ID;
    const other = byId("bAuthSwitch");
    other.hidden = replaces || mode === "secure";
    other.textContent =
      mode === "forgot" ? vi.auth.back : isLogin ? vi.auth.toRegister : vi.auth.toLogin;
    this.say("");
    this.showGoogle();
  }

  private hint(): string {
    if (this.mode === "login") return this.guestHasPlayed ? vi.auth.leavesGuest : "";
    if (this.mode === "reset") return vi.auth.reset.hint(this.account?.username ?? "");
    return vi.auth[this.mode].hint;
  }

  private focusFirst(): void {
    const [first] = FIELDS[this.mode];
    if (first) this.fields[first].focus();
  }

  private showGoogle(): void {
    const { mode } = this;
    const place = byId("authGoogle");
    place.replaceChildren();
    if ((mode !== "login" && mode !== "forgot") || !GOOGLE_CLIENT_ID) return;
    googleButton(place, "signin_with", (credential) => {
      const answer = this.accounts.google(credential);
      if (mode === "login")
        void this.finish(answer, { 401: vi.auth.googleFailed, 404: vi.auth.googleUnknown });
      else
        void this.finish(
          answer,
          { 401: vi.auth.googleFailed, 404: vi.auth.googleUnlinked },
          (account) => {
            this.vouched(account, credential);
          },
        );
    }).catch(() => {
      if (this.mode === mode) this.say(vi.auth.googleFailed);
    });
  }

  /** Google has let in somebody who forgot the password; next comes the new one. */
  private vouched(account: Account, credential: string): void {
    this.account = account;
    this.onAccount(account, "");
    if (!this.dialog.open) return; // closed while waiting: signed in is all they are
    this.credential = credential;
    this.show(account.username === null ? "secure" : "reset");
    this.focusFirst();
  }

  private async send(): Promise<void> {
    if (this.submit.disabled || this.mode === "forgot") return;
    const { accounts, mode, fields } = this;
    const username = parseUsername(fields.username.value);
    const password = fields.password.value;
    if (mode === "login") {
      // What cannot be a username or password is not worth asking about.
      if (!username || password.length < PASSWORD_MIN) this.say(vi.auth.wrong);
      else await this.finish(accounts.login(username, password), { 401: vi.auth.wrong });
      return;
    }
    const current = fields.current.value;
    if (mode === "change" && !current) {
      this.refuse(fields.current, vi.auth.wrongCurrent);
      return;
    }
    if ((mode === "register" || mode === "secure") && !username) {
      this.refuse(fields.username, vi.auth.badUsername);
      return;
    }
    if (password.length < PASSWORD_MIN) this.refuse(fields.password, vi.auth.shortPassword);
    else if (password !== fields.repeat.value) this.refuse(fields.repeat, vi.auth.unequal);
    else if (mode === "change")
      await this.finish(accounts.changePassword(current, password), { 403: vi.auth.wrongCurrent });
    else if (mode === "reset")
      await this.finish(accounts.resetPassword(this.credential, password), {
        401: vi.auth.googleExpired,
      });
    else if (username)
      await this.finish(accounts.register(username, password), { 409: vi.auth.taken });
  }

  /** Wait for the service; `failures`: what its answers mean here, by status. */
  private async finish(
    answer: Promise<Account>,
    failures: Partial<Record<number, string>>,
    then?: (account: Account) => void,
  ): Promise<void> {
    const { mode } = this;
    this.submit.disabled = true;
    this.say(vi.auth.sending);
    try {
      const account = await answer;
      if (then) then(account);
      else {
        this.dialog.close();
        this.onAccount(account, mode === "forgot" ? "" : vi.auth[mode].done);
      }
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      this.say(failures[status] ?? (status === 429 ? vi.auth.tooFast : vi.ranking.unreachable));
    } finally {
      this.submit.disabled = false;
    }
  }

  private refuse(field: HTMLInputElement, why: string): void {
    this.say(why);
    field.focus();
  }

  private say(text: string): void {
    byId("authNote").textContent = text;
  }
}
