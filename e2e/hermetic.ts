// Hermetic end-to-end tests (AGENTS.md rule 3). Every spec imports `test` and `expect` from here, never from
// "@playwright/test" directly (scripts/e2e.ps1 enforces it). The browser may only talk to the app under test on
// 127.0.0.1:8020 (backend with PROVIDER=fake, no token); any other request is aborted and fails the test.
import { test as base, expect, type BrowserContext } from "@playwright/test";

export const APP_ORIGIN = "http://127.0.0.1:8020";

const ALLOWED = [/^http:\/\/127\.0\.0\.1:8020\//, /^data:/, /^blob:/, /^about:/];

/** Aborts every request from `context` that isn't to the app under test; records the blocked URLs in `blocked`. */
export async function installNetworkGuard(context: BrowserContext, blocked: string[]): Promise<void> {
  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (ALLOWED.some((re) => re.test(url))) return route.continue();
    blocked.push(url);
    return route.abort("blockedbyclient");
  });
}

export const test = base.extend<{ blockedRequests: string[]; signedOut: boolean }>({
  // WO-010: tests start signed in as fake-reviewer; `test.use({ signedOut: true })` starts at the login screen.
  signedOut: [false, { option: true }],
  blockedRequests: async ({ context }, use) => {
    const blocked: string[] = [];
    await installNetworkGuard(context, blocked);
    await use(blocked);
    expect(blocked, `requests left the test environment: ${blocked.join(", ")}`).toEqual([]);
  },
  // Every test gets the guard, even if it never mentions blockedRequests.
  page: async ({ page, context, blockedRequests, signedOut }, use) => {
    void blockedRequests;
    if (!signedOut) {
      // Fake sign-in (no GitHub). The request context shares the browser context's cookies. Before WO-010 the route
      // doesn't exist and this is a harmless 404.
      await context.request.get(`${APP_ORIGIN}/api/auth/login?next=/`, { maxRedirects: 0 });
    }
    await use(page);
  },
});

export { expect };
export type { Locator, Page } from "@playwright/test";
