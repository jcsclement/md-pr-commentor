// WO-006: existing review comment threads in the right pane (AC-4, AC-5).
import { expect, type Page, test } from "./hermetic";

const PR7 = "https://github.com/octo/handbook/pull/7";
const open = (pr: string, file: string) => `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;

/**
 * Wait for thread cards in the MAIN list (not the outdated section) to reach `count`.
 * Uses the direct-child selector to exclude the outdated section's inner list.
 */
async function waitForThreads(page: Page, count: number): Promise<void> {
  await expect(
    page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
  ).toHaveCount(count);
}

test.describe("AC-4 — thread list and bidirectional scroll/highlight", () => {
  test("existing threads appear in the right pane in document order: file-level first", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3); // 1 file-level + 2 active line threads

    const cards = page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card");
    await expect(cards.first()).toContainText("File-level note about this document.");
    await expect(cards.nth(1)).toContainText("This intro could be clearer.");
    await expect(cards.nth(2)).toContainText("These lines span a range.");
  });

  test("clicking an active thread card scrolls to and highlights its blocks in the document", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    // Click the second card (first active-line thread: alice's "This intro could be clearer.").
    const threadCard = page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").nth(1);
    await threadCard.click();

    // The paragraph at line 3 (which this thread covers) should have md-commented applied.
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await expect(intro).toHaveClass(/md-commented/);
    await expect(threadCard).toHaveClass(/is-focused/);
  });

  test("clicking a commented block in the document focuses the thread card in the right pane", async ({
    page,
  }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    // The paragraph at line 3 is covered by threads → has md-commented.
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await expect(intro).toHaveClass(/md-commented/);
    await intro.click();

    // Some thread card in the main list should be focused.
    await expect(
      page.locator(".pane-comments > ul.comment-list .thread-card.is-focused"),
    ).toHaveCount(1);
  });

  test("clicking a thread then clicking its block re-focuses the thread (bidirectional)", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    // Click thread card to focus it.
    const threadCard = page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").nth(1);
    await threadCard.click();
    await expect(threadCard).toHaveClass(/is-focused/);

    // Click the file-level card to change focus.
    const fileLevelCard = page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").first();
    await fileLevelCard.click();
    await expect(threadCard).not.toHaveClass(/is-focused/);

    // Click the document block — the last thread covering that block gets focused.
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await intro.click();
    await expect(
      page.locator(".pane-comments > ul.comment-list .thread-card.is-focused"),
    ).toHaveCount(1);
  });
});

test.describe("AC-5 — outdated and file-level threads, Markdown bodies", () => {
  test("file-level thread has the file-level label and appears first", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    const firstCard = page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").first();
    await expect(firstCard).toContainText("file-level");
    await expect(firstCard).toContainText("carol");
    await expect(firstCard).toContainText("File-level note about this document.");
  });

  test("outdated threads appear in a collapsible Outdated section with original_line", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    const outdatedSection = page.locator(".outdated-section");
    await expect(outdatedSection).toBeVisible();
    await expect(outdatedSection.locator("summary")).toContainText("Outdated (1)");

    // Expand the section and verify the outdated thread body and label.
    await outdatedSection.locator("summary").click();
    const outdatedCard = outdatedSection.getByTestId("thread-card");
    await expect(outdatedCard).toContainText("This line was removed by a later commit.");
    await expect(outdatedCard).toContainText("outdated · was line 2");
  });

  test("thread with replies shows the reply body below the root comment", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    // Thread 1 (alice, "This intro could be clearer.") has a reply from fake-reviewer.
    const threadWithReply = page
      .locator(".pane-comments > ul.comment-list")
      .getByTestId("thread-card")
      .filter({ hasText: "This intro could be clearer." });
    await expect(threadWithReply).toContainText("Agreed, will rephrase.");
    await expect(threadWithReply).toContainText("fake-reviewer");
  });

  test("refresh button re-fetches threads without a full page reload", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    await waitForThreads(page, 3);

    // The refresh button should be present and enabled after initial load.
    const refreshBtn = page.getByTestId("refresh-threads");
    await expect(refreshBtn).toBeVisible();
    await refreshBtn.click();

    // After refresh the same threads are shown again.
    await waitForThreads(page, 3);
    await expect(page.locator(".outdated-section")).toBeVisible();
  });
});
