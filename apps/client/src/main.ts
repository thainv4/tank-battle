import "@fontsource/nunito/latin-700.css";
import "@fontsource/nunito/latin-800.css";
import "@fontsource/nunito/vietnamese-700.css";
import "@fontsource/nunito/vietnamese-800.css";
import "@fontsource/paytone-one/latin-400.css";
import "@fontsource/paytone-one/vietnamese-400.css";
import "./style.css";
import { Sound } from "./audio/sound.ts";
import { Highlights } from "./game/highlights.ts";
import { Session } from "./game/session.ts";
import { Showcase } from "./game/showcase.ts";
import { parseRoomCode } from "@tank/protocol";
import { vibrate } from "./haptics.ts";
import { bindKeyboard, bindTouch, blockZoom } from "./input/bind.ts";
import { Controls } from "./input/controls.ts";
import { loadLook } from "./look-store.ts";
import { AccountClient } from "./net/account.ts";
import { API_URL } from "./net/endpoints.ts";
import { OnlineSession } from "./net/online-session.ts";
import { MAPS } from "./render/maps/index.ts";
import { Renderer } from "./render/renderer.ts";
import { effective, loadSettings, pickColor, saveSettings, type Settings } from "./settings.ts";
import { isCalm, setMotion } from "./motion.ts";
import { isDialogOpen, setUpDialog } from "./ui/dialog.ts";
import { byId } from "./ui/dom.ts";
import { FirstTimes } from "./ui/first-time.ts";
import { Hud } from "./ui/hud.ts";
import { wearMap } from "./ui/map-colors.ts";
import { Menu } from "./ui/menu.ts";
import { Online } from "./ui/online.ts";
import { Progress } from "./ui/progress.ts";
import { Ranking } from "./ui/ranking.ts";
import { onScreen, showScreen, type Screen } from "./ui/screens.ts";
import { SettingsDialog } from "./ui/settings-dialog.ts";
import { vi } from "./i18n/vi.ts";

const MAX_SPEED = 3;

const params = new URLSearchParams(location.search);
let settings = loadSettings();
/** What the running match is played with. */
let playing = settings;
let session: Session | OnlineSession | null = null;
/** Bots at war behind every screen but the match. */
let showcase: Showcase | null = null;
let screen: Screen = "menu";
let speed = 1;
let highlights = new Highlights();
/** Size of the touch buttons per level of the settings. */
const BUTTON_SIZES = [0.85, 1, 1.15];

const controls = new Controls();
const firstTimes = new FirstTimes(localStorage);
const sound = new Sound(settings);
const renderer = new Renderer(byId("cv") as HTMLCanvasElement, settings.scene);
const hud = new Hud();
const menu = new Menu(settings, changeSettings, startMatch);
const helpDialog = setUpDialog("help");
const settingsDialog = new SettingsDialog(settings, changeSettings);
showSettings();
for (const node of document.querySelectorAll(".version"))
  node.textContent = vi.version(__APP_VERSION__);
const accounts = new AccountClient(API_URL, localStorage);
const progress = new Progress(accounts);
const online = new Online({
  identify: async (name) => ({
    ...(await accounts.identify(name, loadLook().model)),
    color: settings.colors[0],
  }),
  onColor: (color) => {
    if (color !== settings.colors[0]) applySettings(pickColor(settings, 0, color));
  },
  onSession: startOnline,
  onPing: (ms) => {
    hud.setPing(ms);
  },
});
new Ranking({
  accounts,
  onExit: (to) => {
    if (to === "menu") backToMenu();
    else online.enter();
  },
  onAccount: (account) => {
    online.setName(account?.name ?? "");
  },
});

function applySettings(next: Settings): void {
  settings = next;
  saveSettings(next);
  sound.configure(next);
  showSettings();
}

/** Somebody pressed something, which is also a chance to start the sound. */
function changeSettings(next: Settings): void {
  const { map } = settings;
  applySettings(next);
  if (showcase && next.map !== map) startShowcase();
  sound.unlock();
}

/** Bring everything that depends on the settings up to date. */
function showSettings(): void {
  menu.update(settings);
  settingsDialog.update(settings);
  hud.setSound(settings.sound);
  renderer.setMap(settings.scene);
  wearMap(MAPS[settings.scene].colors);
  renderer.configure(settings);
  setMotion(settings.motion);
  const own = local();
  if (own) own.slowMotion = !isCalm();
  const root = document.documentElement;
  root.dataset.hand = settings.hand;
  root.style.setProperty("--k", String(BUTTON_SIZES[settings.buttons] ?? 1));
}

function openSettings(): void {
  controls.reset();
  settingsDialog.open();
}

/** `?seed=5` replays the same match (all rounds); otherwise every match gets a fresh seed. */
function matchSeed(): number {
  const fixed = params.get("seed");
  return fixed === null ? Math.floor(Math.random() * 2 ** 32) : Number(fixed);
}

function startMatch(): void {
  playing = effective(settings);
  begin(new Session(playing, matchSeed()));
}

function begin(next: Session): void {
  controls.reset();
  showcase = null;
  session = next;
  // The first person at this device is the one with the account.
  session.looks = { p1: loadLook() };
  session.speed = speed;
  session.slowMotion = !isCalm();
  highlights = new Highlights();
  renderer.attach(session);
  hud.attach(session, playing);
  showScreen("game");
}

/** A match on the server begins, or (null) is over: `Online` then shows the lobby. */
function startOnline(next: OnlineSession | null): void {
  controls.reset();
  showcase = null;
  session = next;
  highlights = new Highlights();
  renderer.attach(next);
  if (!next) {
    void progress.end();
    return;
  }
  progress.begin();
  hud.attach(next, { mode: "solo", control: next.state.config.control }, true);
  showScreen("game");
}

/** A page that finds its way back into a match has this many milliseconds for it. */
const RESUME_TIME = 3000;
let resuming = false;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Where each screen has its arena. */
const frameOf = (screen: Screen) =>
  byId(screen === "game" ? "arena" : screen === "menu" ? "preview" : "backdrop");

onScreen((next) => {
  screen = next;
  // Little can be seen behind the other pages: the picture that is there already will do.
  const keep = showcase !== null && screen !== "menu" && screen !== "game";
  if (!resuming) showScenery();
  if (!keep) renderer.setFrame(frameOf(screen));
});

/** What the pages other than the game are decorated with. */
function showScenery(): void {
  if (screen !== "game" && !showcase) startShowcase();
  if (screen === "menu") menu.paintMaps();
}

function startShowcase(): void {
  showcase = new Showcase(settings.map, matchSeed());
  renderer.attach(showcase.session);
  renderer.handle(showcase.start());
  renderer.draw(); // the other pages do it only once
}

function backToMenu(): void {
  if (online.active) {
    online.leave();
    return;
  }
  session = null;
  menu.update(settings);
  showScreen("menu");
}

function setPaused(paused: boolean): void {
  controls.reset();
  local()?.setPaused(paused);
}

/** The session if it runs in this page: only those can pause, speed up and go on by hand. */
function local(): Session | null {
  return session instanceof Session ? session : null;
}

const click = (id: string, action: () => void) => {
  byId(id).addEventListener("click", action);
};
for (const id of ["bMenu", "bMenu2", "bBack"]) click(id, backToMenu);
click("bNext", () => {
  local()?.nextRound();
});
click("bOnline", () => {
  online.enter();
});
click("bOnlineBack", backToMenu);
click("bResume", () => {
  setPaused(false);
});
click("bPause", () => {
  setPaused(!session?.paused);
});
click("bSkip", () => {
  local()?.skip();
});
click("bSpeed", () => {
  speed = (speed % MAX_SPEED) + 1;
  const own = local();
  if (own) own.speed = speed;
  hud.setSpeed(speed);
});
click("bSnd", () => {
  changeSettings({ ...settings, sound: !settings.sound });
});
click("bHelp", () => {
  helpDialog.showModal();
});
for (const id of ["bSettings", "bSettings2", "bGear"]) click(id, openSettings);
// A focused toolbar button would swallow Space and Enter, which are fire keys.
for (const button of document.querySelectorAll<HTMLElement>(".tools button"))
  button.addEventListener("click", () => {
    button.blur();
  });

// Any gesture will do to start the sound: a reloaded page may be back in a match without a click.
for (const type of ["pointerdown", "pointerup", "click", "keydown"])
  document.addEventListener(type, () => {
    sound.unlock();
  });
document.addEventListener("click", (e) => {
  const button = e.target instanceof Element ? e.target.closest("button") : null;
  // The buttons that drive the tank have sounds of their own.
  if (button && !button.closest("#ctrl")) sound.click();
});

bindKeyboard(
  controls,
  () => session !== null && !session.paused && session.phase !== "over",
  isDialogOpen,
  () => {
    setPaused(!session?.paused);
  },
);
bindTouch(controls, {
  move: byId("moveBtn"),
  fire: byId("fire"),
  item: byId("itemBtn"),
  joy: byId("joy"),
  knob: byId("knob"),
});
blockZoom(() => !byId("game").hidden);
byId("stage").addEventListener("contextmenu", (e) => {
  e.preventDefault();
});
byId("ctrl").addEventListener("contextmenu", (e) => {
  e.preventDefault();
});
document.addEventListener("visibilitychange", () => {
  sound.setHidden(document.hidden);
  if (document.hidden) setPaused(true);
});

const IDLE = { move: false, fire: false, item: false };
function advance(game: Session | OnlineSession, now: number, dt: number) {
  controls.turn = renderer.turn;
  if (game instanceof OnlineSession) {
    const { control } = game.state.config;
    return game.advance(now, dt, () => controls.read("solo", control).p1 ?? IDLE);
  }
  const { mode, control } = playing;
  return game.advance(dt, () => controls.read(mode, control));
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.max(0, (now - last) / 1000);
  last = now;
  if (session) {
    const own = local();
    if (own) own.waiting = !renderer.isReady;
    const events = advance(session, now, dt);
    renderer.handle(events);
    hud.handle(events);
    sound.update(events, session);
    const lesson = firstTimes.watch(events, session);
    if (lesson) hud.explain(lesson);
    if (settings.vibration) vibrate(events, session.localIds);
    for (const h of highlights.watch(events, session.state, session.localIds)) {
      renderer.highlight(h);
      sound.highlight(h.kind);
      hud.addFeat(h);
    }
    renderer.update(dt);
    renderer.draw();
    hud.update();
  } else {
    sound.update([], null);
    // Behind the other pages it is a picture, drawn once: little of it can be seen there.
    if (showcase && screen === "menu") show(showcase, dt);
  }
  requestAnimationFrame(frame);
}

function show(bots: Showcase, dt: number): void {
  // For people who want less movement it is a picture.
  if (!isCalm()) {
    renderer.handle(bots.advance(dt));
    renderer.update(dt);
  }
  renderer.draw();
}
requestAnimationFrame(frame);

const invitation = params.get("room");
if (invitation !== null) {
  online.enter(parseRoomCode(invitation));
  history.replaceState(null, "", location.pathname);
} else {
  // After a reload in the middle of a match, getting back into it comes before the scenery.
  resuming = true;
  showScreen("menu");
  void Promise.race([online.resume(), wait(RESUME_TIME)]).then(() => {
    resuming = false;
    if (screen !== "menu" || !online.active) showScenery();
  });
}

// Read-only window into the game for end-to-end tests and debugging.
if (params.has("debug")) Object.assign(window, { tankDebug: () => session });
