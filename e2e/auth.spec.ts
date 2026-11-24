// WO-010 AC-7, AC-8, AC-9 (e2e part): login screen, sign-in flow, sign-out, expired session, second user can't edit.
// PR 15 is the auth-flow e2e fixture; PR 16 has a comment by fake-reviewer for the second-user test.
import { APP_ORIGIN, expect, test } from "./hermetic";

const PR15 = "https://github.com/octo/handbook/pull/15";
const PR16 = "https://github.com/octo/handbook/pull/16";

const openPr = (pr: string) => `/?pr=${encodeURIComponent(pr)}`;
const openFile = (pr: string, file: string) =>
  `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;

test.describe("AC-7 / AC-8 — login screen (signed out)", () => {
  test.use({ signedOut: true });

  test("signed-out user sees the login screen", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("login-screen")).toBeVisible();
    await expect(page.getByTestId("sign-in-link")).toBeVisible();
  });

  test("sign-in link goes to /api/auth/login with the current path as next", async ({ page }) => {
    await page.goto(openPr(PR15));
    const link = page.getByTestId("sign-in-link");
    const href = await link.getAttribute("href");
    expect(href).toMatch(/\/api\/auth\/login\?next=/);
    expect(decodeURIComponent(href ?? "")).toContain("pr=");
  });

  test("AC-8: sign in with fake provider returns to the PR page", async ({ page, context }) => {
    const target = openFile(PR15, "README.md");
    // Navigate to target as signed-out user — login screen appears
    await page.goto(target);
    await expect(page.getByTestId("login-screen")).toBeVisible();

    // Click Sign in — fake provider creates session and redirects to target
    await page.getByTestId("sign-in-link").click();
    await page.waitForURL(`${APP_ORIGIN}${target}`, { timeout: 5000 });

    // After sign-in the app renders the PR (title visible)
    await expect(page.getByTestId("pr-title")).toBeVisible();
    await expect(page.getByTestId("pr-title")).toContainText("Auth flow");
    // Signed-in user is shown in the header
    await expect(page.getByTestId("user-login")).toHaveText("fake-reviewer");
    void context;
  });

  test("AC-8: ?auth_error=oauth_not_configured shows the not-configured message", async ({ page }) => {
    await page.goto("/?auth_error=oauth_not_configured");
    await expect(page.getByTestId("login-error")).toBeVisible();
    await expect(page.getByTestId("login-error")).toContainText("not configured");
  });

  test("AC-8: ?auth_error=access_denied shows an error message", async ({ page }) => {
    await page.goto("/?auth_error=access_denied");
    await expect(page.getByTestId("login-error")).toContainText("declined");
  });
});

test.describe("AC-8 — sign out", () => {
  test("Sign out returns to the login screen", async ({ page }) => {
    await page.goto("/");
    // Confirm we are signed in
    await expect(page.getByTestId("user-login")).toBeVisible();
    await page.getByTestId("sign-out").click();
    await expect(page.getByTestId("login-screen")).toBeVisible();
  });
});

test.describe("AC-8 — expired session", () => {
  test("a 401 from /api/auth/me shows the login screen with the PR link kept", async ({ page }) => {
    // Intercept the me endpoint to simulate an expired session
    await page.route(`${APP_ORIGIN}/api/auth/me`, (route) => {
      return route.fulfill({ status: 401, json: { error: { code: "not_signed_in", message: "Not signed in." } } });
    });
    const target = openFile(PR15, "README.md");
    await page.goto(target);
    await expect(page.getByTestId("login-screen")).toBeVisible();
    // The sign-in link must keep the PR path so the user returns there after signing in
    const href = await page.getByTestId("sign-in-link").getAttribute("href");
    expect(decodeURIComponent(href ?? "")).toContain("pr=");
  });
});

test.describe("AC-9 (e2e) — second user can't edit another user's comment", () => {
  test("a second fake user does not see Edit on a comment posted by the first user", async ({ page, context }) => {
    // Sign out fake-reviewer and sign in as fake-reviewer-2
    await context.request.post(`${APP_ORIGIN}/api/auth/logout`);
    await context.request.get(`${APP_ORIGIN}/api/auth/login?as=fake-reviewer-2&next=/`, { maxRedirects: 0 });

    await page.goto(openFile(PR16, "README.md"));
    // Wait for the thread card with comment 601 (by fake-reviewer)
    const card = page.locator(`[data-testid="thread-card"][data-comment-id="601"]`);
    await expect(card).toBeVisible();
    // fake-reviewer-2 must NOT see an Edit button on fake-reviewer's comment
    await expect(card.getByTestId("edit-comment")).toHaveCount(0);
  });
});
