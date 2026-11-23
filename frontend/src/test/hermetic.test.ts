// Guards the guard: unit tests can't reach the network unless a test stubs fetch on purpose.
import { describe, expect, it, vi } from "vitest";
import { api } from "../api";
import { NetworkBlockedError } from "./hermetic";

describe("hermetic unit tests", () => {
  it("blocks a real fetch", async () => {
    await expect(fetch("https://api.github.com/")).rejects.toBeInstanceOf(NetworkBlockedError);
  });

  it("blocks the app's API client unless fetch is stubbed", async () => {
    await expect(api.health()).rejects.toBeInstanceOf(NetworkBlockedError);
  });

  it("lets a test stub fetch explicitly", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ status: "ok" }), { status: 200 }));
    await expect(api.health()).resolves.toEqual({ status: "ok" });
  });

  it("runs in UTC", () => {
    expect(new Date(0).getHours()).toBe(0);
  });
});
