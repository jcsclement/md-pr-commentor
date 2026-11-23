// Guards the guard: the browser can't reach anything but the app under test, and the app runs on the fake provider.
import { APP_ORIGIN, expect, installNetworkGuard, test } from "./hermetic";

test("the app under test uses the fake provider", async ({ request }) => {
  const health = await (await request.get(`${APP_ORIGIN}/api/health`)).json();
  expect(health.provider).toBe("fake");
});

test("a request to another host is aborted by the network guard", async ({ browser }) => {
  // A separate context, so the blocked request is inspected here instead of failing this test's own guard.
  const context = await browser.newContext({ baseURL: APP_ORIGIN });
  const blocked: string[] = [];
  await installNetworkGuard(context, blocked);
  const page = await context.newPage();
  await page.goto("/");
  const outcome = await page.evaluate(() =>
    fetch("https://api.github.com/").then(
      () => "reached",
      () => "blocked",
    ),
  );
  expect(outcome).toBe("blocked");
  expect(blocked).toContain("https://api.github.com/");
  await context.close();
});
