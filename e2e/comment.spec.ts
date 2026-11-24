// WO-005: select text or an image in the rendered file, write a comment, post it (AC-6, AC-7).
import { expect, type Locator, type Page, test } from "./hermetic";

// PR 11 has PR 7's files but its own comment store: posting here never changes the threads other specs count.
const PR7 = "https://github.com/octo/handbook/pull/11";
const PR9 = "https://github.com/octo/handbook/pull/9";
const open = (pr: string, file: string) => `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;

/** Select a block's text with a real mouse drag, like a reviewer would. */
async function dragSelect(page: Page, block: Locator) {
  await block.scrollIntoViewIfNeeded();
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}

test.describe("AC-6 — Comment button and composer", () => {
  test("selecting text shows Comment; the composer shows the quote and the anchor", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await expect(page.getByTestId("composer-quote")).toHaveText("> New intro.");
    await expect(page.getByTestId("composer-anchor")).toHaveText("line 3");
    await expect(page.getByRole("textbox", { name: "Comment" })).toBeFocused();
  });

  test("clicking an image offers Comment on the image", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const img = page.getByTestId("rendered-doc").locator("img[alt='Flow chart']");
    await img.scrollIntoViewIfNeeded();
    await img.click();
    await page.getByTestId("comment-fab").click();
    await expect(page.getByTestId("composer-quote")).toHaveText("> 🖼 Flow chart");
    await expect(page.getByTestId("composer-anchor")).toHaveText(/^line \d+$/);
  });

  test("a file without a diff gets a file-level anchor", async ({ page }) => {
    await page.goto(open(PR9, "docs/reference.md"));
    await dragSelect(page, page.getByTestId("rendered-doc").locator("p").first());
    await page.getByTestId("comment-fab").click();
    await expect(page.getByTestId("composer-anchor")).toHaveText("file-level: line 3 is outside the diff");
  });

  test("Cancel and Escape close the composer; selecting outside the document offers nothing", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByTestId("composer")).toHaveCount(0);

    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).press("Escape");
    await expect(page.getByTestId("composer")).toHaveCount(0);

    await dragSelect(page, page.getByTestId("pr-header"));
    await expect(page.getByTestId("comment-fab")).toHaveCount(0);
  });
});

test.describe("AC-7 — posting", () => {
  test("Ctrl+Enter posts; the comment appears in the right pane and its block is highlighted", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    const box = page.getByRole("textbox", { name: "Comment" });
    await box.fill("Please make the intro friendlier.");
    await box.press("Control+Enter");

    const card = page.getByTestId("comment-card").last();
    await expect(card).toContainText("Please make the intro friendlier.");
    await expect(card).toContainText("New intro.");
    await expect(card).toContainText("line 3");
    await expect(card.getByRole("link", { name: "View on GitHub" })).toHaveAttribute(
      "href",
      /^https:\/\/github\.com\/octo\/handbook\/pull\/11#discussion_r\d+$/,
    );
    await expect(page.getByTestId("composer")).toHaveCount(0);
    // WO-009: the commented words are marked (the whole-line selection's quote), not the whole block.
    const mark = intro.locator("mark.md-comment-mark");
    await expect(mark).toHaveText("New intro.");

    // Clicking either side shows the other.
    await page.getByTestId("rendered-doc").locator("h1").click();
    await mark.click();
    await expect(card).toHaveClass(/is-focused/);
  });

  test("an image comment is posted with the image quote", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const img = page.getByTestId("rendered-doc").locator("img[alt='Flow chart']");
    await img.scrollIntoViewIfNeeded();
    await img.click();
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Add a legend to this chart.");
    await page.getByTestId("post-comment").click();
    const card = page.getByTestId("comment-card").last();
    await expect(card).toContainText("🖼 Flow chart");
    await expect(card).toContainText("Add a legend to this chart.");
  });

  test("a failure shows a Failed card in the list with the error reason", async ({ page }) => {
    await page.route("**/api/prs/octo/handbook/11/comments", (route) =>
      route.fulfill({
        status: 422,
        json: { error: { code: "github_rejected", message: "GitHub rejected the comment: Validation Failed" } },
      }),
    );
    await page.goto(open(PR7, "README.md"));
    await dragSelect(page, page.getByTestId("rendered-doc").locator("p", { hasText: "More content." }));
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("This text must survive.");
    await page.getByTestId("post-comment").click();
    // Composer closes immediately; the failed card carries the text and reason
    await expect(page.getByTestId("composer")).toHaveCount(0);
    const pendingCard = page.getByTestId("pending-card");
    await expect(pendingCard).toContainText("Failed");
    await expect(pendingCard).toContainText("GitHub rejected the comment: Validation Failed");
    await expect(pendingCard).toContainText("This text must survive.");
    await expect(page.getByTestId("comment-card")).toHaveCount(0);
  });
});
