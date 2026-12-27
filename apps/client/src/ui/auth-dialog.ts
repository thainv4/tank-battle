import { PASSWORD_MAX, PASSWORD_MIN, parseUsername, type Account } from "@tank/protocol";
import { vi } from "../i18n/vi.ts";
import { ApiError, type AccountClient } from "../net/account.ts";
import { setUpDialog } from "./dialog.ts";
import { byId } from "./dom.ts";
import { GOOGLE_CLIENT_ID, googleButton } from "./google.ts";

/** `secure`: somebody who so far only has Google adds a username and a password. */
export type AuthMode = "login" | "register" | "secure";

const input = (id: string) => byId(id) as HTMLInputElement;

/** The form for signing in and for registering. */
export class AuthDialog {
  private readonly dialog = setUpDialog("auth");
  private readonly username = input("username");
  private readonly password = input("password");
  private readonly repeat = input("repeat");
  private readonly submit = byId("bAuth") as HTMLButtonElement;
  private readonly accounts: AccountClient;
  private readonly onAccount: (account: Account) => void;
  private mode: AuthMode = "login";
  /** The guest on this device has played, which signing in to another account leaves behind. */
  private guestHasPlayed = false;

  constructor(accounts: AccountClient, onAccount: (account: Account) => void) {
    this.accounts = accounts;
    this.onAccount = onAccount;
    this.password.maxLength = this.repeat.maxLength = PASSWORD_MAX;
    byId("authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      void this.send();
    });
    byId("bAuthSwitch").addEventListener("click", () => {
      this.show(this.mode === "login" ? "register" : "login");
    });
    this.dialog.addEventListener("close", () => {
      this.password.value = this.repeat.value = "";
    });
  }

  open(mode: AuthMode, guestHasPlayed = false): void {
    this.guestHasPlayed = guestHasPlayed;
    this.show(mode);
    this.dialog.showModal();
    this.username.focus();
  }

  private show(mode: AuthMode): void {
    this.mode = mode;
    const isLogin = mode === "login";
    const text = vi.auth[mode];
    byId("authTitle").textContent = text.title;
    byId("authHint").textContent = isLogin
      ? this.guestHasPlayed
        ? vi.auth.leavesGuest
        : ""
      : vi.auth[mode].hint;
    this.submit.textContent = text.submit;
    byId("usernameHint").hidden = isLogin;
    byId("passwordHint").hidden = isLogin;
    byId("repeatRow").hidden = isLogin;
    this.repeat.disabled = isLogin;
    // Lets password managers offer the saved password here and a new one there.
    this.password.autocomplete = isLogin ? "current-password" : "new-password";
    const other = byId("bAuthSwitch");
    other.hidden = mode === "secure";
    other.textContent = isLogin ? vi.auth.toRegister : vi.auth.toLogin;
    this.say("");
    this.showGoogle(isLogin);
  }

  private showGoogle(wanted: boolean): void {
    const place = byId("authGoogle");
    place.replaceChildren();
    if (!wanted || !GOOGLE_CLIENT_ID) return;
    googleButton(place, "signin_with", (credential) => {
      void this.finish(this.accounts.google(credential), {
        401: vi.auth.googleFailed,
        404: vi.auth.googleUnknown,
      });
    }).catch(() => {
      if (this.mode === "login") this.say(vi.auth.googleFailed);
    });
  }

  private async send(): Promise<void> {
    if (this.submit.disabled) return;
    const username = parseUsername(this.username.value);
    const password = this.password.value;
    if (this.mode === "login") {
      // What cannot be a username or password is not worth asking about.
      if (!username || password.length < PASSWORD_MIN) this.say(vi.auth.wrong);
      else await this.finish(this.accounts.login(username, password), { 401: vi.auth.wrong });
      return;
    }
    if (!username) this.refuse(this.username, vi.auth.badUsername);
    else if (password.length < PASSWORD_MIN) this.refuse(this.password, vi.auth.shortPassword);
    else if (password !== this.repeat.value) this.refuse(this.repeat, vi.auth.unequal);
    else await this.finish(this.accounts.register(username, password), { 409: vi.auth.taken });
  }

  /** Wait for the service; `failures`: what its answers mean here, by status. */
  private async finish(
    answer: Promise<Account>,
    failures: Partial<Record<number, string>>,
  ): Promise<void> {
    this.submit.disabled = true;
    this.say(vi.auth.sending);
    try {
      const account = await answer;
      this.dialog.close();
      this.onAccount(account);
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
