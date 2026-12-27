import { PLAIN_LOOK } from "@tank/protocol";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AccountClient } from "./account.ts";

/** A tiny account service: answers by "METHOD path". */
let answers: Record<string, () => { status: number; body?: unknown }>;
let calls: string[];
const stored = new Map<string, string>();
const store = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
};
const me = (name: string) => ({
  access: `token of ${name}`,
  account: { id: "1", name, username: null, linked: false, rating: 1000, look: PLAIN_LOOK },
});

beforeEach(() => {
  stored.clear();
  calls = [];
  answers = {
    "POST auth/guest": () => ({ status: 201, body: { ...me("An"), refresh: "secret" } }),
    "POST auth/refresh": () => ({ status: 200, body: me("An") }),
    "PATCH me": () => ({ status: 200, body: me("Bình") }),
  };
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const what = `${init.method ?? ""} ${url.replace("http://api/", "")}`;
    calls.push(what);
    const answer = answers[what]?.();
    if (!answer) return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(Response.json(answer.body ?? null, { status: answer.status }));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const client = () => new AccountClient("http://api", store);

it("opens one guest account and comes back to it", async () => {
  const account = client();
  const both = await Promise.all([account.identify("An"), account.signIn()]);
  expect(both[0]).toEqual({ name: "An", token: "token of An" });
  expect(calls).toEqual(["POST auth/guest"]);

  expect(await client().identify("")).toEqual({ name: "An", token: "token of An" });
  expect(calls).toEqual(["POST auth/guest", "POST auth/refresh"]);
});

it("renames the account when another name was typed", async () => {
  expect(await client().identify("Bình")).toEqual({ name: "Bình", token: "token of Bình" });
});

it("takes the model chosen on this device along, and plays on without it", async () => {
  const token = async (model: "cat" | "plain") => (await client().identify("An", model)).token;
  expect(await token("plain")).toBe("token of An");
  expect(calls).not.toContain("PUT me/look");
  expect(await token("cat")).toBe("token of An"); // the service does not know the way there
  answers["PUT me/look"] = () => ({ status: 200, body: me("An in a cat") });
  expect(await token("cat")).toBe("token of An in a cat");
});

it("plays anonymously without the service, and keeps the account for later", async () => {
  stored.set("tank.device.v1", "secret");
  answers = {};
  expect(await client().identify("An")).toEqual({ name: "An" });
  answers = { "POST auth/refresh": () => ({ status: 503 }) };
  expect(await client().identify("An")).toEqual({ name: "An" });
  expect(calls).not.toContain("POST auth/guest");
  expect(stored.get("tank.device.v1")).toBe("secret");
});

it("registers this device's guest, who stays signed in here", async () => {
  answers["POST auth/register"] = () => ({ status: 201, body: me("An, registered") });
  expect((await client().register("an_99", "password")).name).toBe("An, registered");
  expect(calls).toEqual(["POST auth/guest", "POST auth/register"]);
  expect(stored.get("tank.device.v1")).toBe("secret");
});

it("changes to another account only with the right password, without opening a guest", async () => {
  stored.set("tank.device.v1", "guest");
  answers["POST auth/login"] = () => ({ status: 401 });
  await expect(client().login("an_99", "wrong")).rejects.toMatchObject({ status: 401 });
  expect(stored.get("tank.device.v1")).toBe("guest");
  answers["POST auth/login"] = () => ({ status: 201, body: { ...me("An"), refresh: "other" } });
  expect((await client().login("an_99", "password")).name).toBe("An");
  expect(stored.get("tank.device.v1")).toBe("other");
  expect(calls).toEqual(["POST auth/login", "POST auth/login"]);
});

it("stays signed in here after changing or resetting the password", async () => {
  stored.set("tank.device.v1", "old");
  answers["PUT me/password"] = () => ({ status: 403 });
  await expect(client().changePassword("wrong", "password")).rejects.toMatchObject({ status: 403 });
  expect(stored.get("tank.device.v1")).toBe("old");
  answers["PUT me/password"] = () => ({ status: 200, body: { ...me("An"), refresh: "changed" } });
  await client().changePassword("right", "password");
  expect(stored.get("tank.device.v1")).toBe("changed");
  answers["POST auth/reset"] = () => ({ status: 201, body: { ...me("An"), refresh: "reset" } });
  await client().resetPassword("from Google", "password");
  expect(stored.get("tank.device.v1")).toBe("reset");
});

it("starts over when the session has ended", async () => {
  stored.set("tank.device.v1", "old");
  answers["POST auth/refresh"] = () => ({ status: 401 });
  expect((await client().signIn()).account.name).toBe("An");
  expect(stored.get("tank.device.v1")).toBe("secret");
});
