// WO-007: reply in a thread, edit or delete your own comments (AC-3, AC-4). Fake PR 12 has threads by the token's user
// (fake-reviewer: 301, 304, 305) and by alice (302, 303). Tests run in order because they change PR 12's comments.
import { expect, type Page, test } from "./hermetic";

const PR12 = `/?pr=${encodeURIComponent("https://github.com/octo/handbook/pull/12")}&file=README.md`;

test.describe.configure({ mode: "serial" });

async function open(page: Page) {
  await page.goto(PR12);
  await expect(page.locator(".pane-comments").getByTestId("thread-card").first()).toBeVisible();
  // Marker that a full page reload would wipe (AC-4: the pane updates without one).
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
}

const card = (page: Page, id: number) => page.locator(`.pane-comments [data-testid="thread-card"][data-comment-id="${id}"]`);
const stillSamePage = (page: Page) =>
  page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload === true);

test("Edit and Delete appear only on your own comments", async ({ page }) => {
  await open(page);
  // 301: own root, alice's reply → one Edit (the root).
  await expect(card(page, 301).getByTestId("edit-comment")).toHaveCount(1);
  // 303: alice's root, own reply 304 → one Edit (the reply), none for alice's root.
  await expect(card(page, 303).getByTestId("edit-comment")).toHaveCount(1);
  await expect(card(page, 303).locator(".thread-reply").getByTestId("edit-comment")).toHaveCount(1);
  // Every thread can be replied to.
  await expect(card(page, 303).getByTestId("reply-open")).toBeVisible();
});

test("a reply is posted and appears in the thread without a reload", async ({ page }) => {
  await open(page);
  await card(page, 303).getByTestId("reply-open").click();
  await page.getByRole("textbox", { name: "Reply" }).fill("Thanks Alice, done.");
  await page.getByTestId("reply-editor-submit").click();
  await expect(card(page, 303).locator(".thread-reply").last()).toContainText("Thanks Alice, done.");
  expect(await stillSamePage(page)).toBe(true);
});

test("editing your own comment replaces its text", async ({ page }) => {
  await open(page);
  await card(page, 301).getByTestId("edit-comment").click();
  const box = page.getByRole("textbox", { name: "Edit comment" });
  await expect(box).toHaveValue("My own note on the intro.");
  await box.fill("My reworded note on the intro.");
  await box.press("Control+Enter");
  await expect(card(page, 301)).toContainText("My reworded note on the intro.");
  await expect(page.getByTestId("edit-editor")).toHaveCount(0);
  expect(await stillSamePage(page)).toBe(true);
});

test("deleting your own comment asks first, then removes it", async ({ page }) => {
  await open(page);
  await expect(card(page, 305)).toBeVisible();
  await card(page, 305).getByTestId("delete-comment").click();
  await expect(card(page, 305).getByTestId("confirm-delete")).toContainText("Delete this comment on GitHub?");
  await card(page, 305).getByRole("button", { name: "Cancel" }).click();
  await expect(card(page, 305).getByTestId("confirm-delete")).toHaveCount(0);

  await card(page, 305).getByTestId("delete-comment").click();
  await card(page, 305).getByTestId("confirm-delete-yes").click();
  await expect(card(page, 305)).toHaveCount(0);
  expect(await stillSamePage(page)).toBe(true);
});

test("a failed edit keeps the text and shows the reason", async ({ page }) => {
  await page.route("**/api/prs/octo/handbook/12/comments/301", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 422,
          json: { error: { code: "github_rejected", message: "GitHub rejected the change: Validation Failed" } },
        })
      : route.continue(),
  );
  await open(page);
  await card(page, 301).getByTestId("edit-comment").click();
  const box = page.getByRole("textbox", { name: "Edit comment" });
  await box.fill("This text must survive.");
  await page.getByTestId("edit-editor-submit").click();
  await expect(page.getByTestId("edit-editor-error")).toHaveText("GitHub rejected the change: Validation Failed");
  await expect(box).toHaveValue("This text must survive.");
});
