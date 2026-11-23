// Loaded before every vitest file (vitest.config.ts → setupFiles). Unit tests never reach the network: a real `fetch`
// or `WebSocket` throws. A test that needs a response stubs it explicitly with `vi.stubGlobal("fetch", ...)`;
// `unstubGlobals` puts this guard back after each test.
import { beforeEach, vi } from "vitest";

export class NetworkBlockedError extends Error {}

function blockedFetch(input: unknown): Promise<never> {
  const url = typeof input === "string" ? input : String((input as { url?: string })?.url ?? input);
  return Promise.reject(new NetworkBlockedError(`Network access in unit tests is not allowed (fetch ${url}); stub it.`));
}

class BlockedWebSocket {
  constructor(url: string) {
    throw new NetworkBlockedError(`Network access in unit tests is not allowed (WebSocket ${url}); stub it.`);
  }
}

beforeEach(() => {
  vi.stubGlobal("fetch", blockedFetch);
  vi.stubGlobal("WebSocket", BlockedWebSocket);
});
