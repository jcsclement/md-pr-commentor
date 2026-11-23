// WO-003: the middle pane renders the selected Markdown file at PR head (AC-4, AC-6, AC-7).
import { expect, test } from "./hermetic";

const PR7 = "https://github.com/octo/handbook/pull/7";
const PR9 = "https://github.com/octo/handbook/pull/9";
const open = (pr: string, file: string) => `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;

test.describe("AC-4 — rendered Markdown", () => {
  test("renders headings, lists, tasks, tables, code, quotes, footnotes and inline HTML", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const doc = page.getByTestId("rendered-doc");
    await expect(doc.locator("h1")).toHaveText("Guide");
    await expect(doc.locator("h2", { hasText: "Lists" })).toBeVisible();
    // Document headings keep their own style, not the pane title's uppercase grey.
    await expect(doc.locator("h2", { hasText: "Lists" })).toHaveCSS("text-transform", "none");
    await expect(doc.locator("ul li ul li")).toHaveText("Nested item");
    await expect(doc.locator("input.task-list-item-checkbox")).toHaveCount(2);
    await expect(doc.locator("input.task-list-item-checkbox").first()).toBeChecked();
    await expect(doc.locator("table td").first()).toHaveText("Ada");
    await expect(doc.locator("pre code.language-python .hljs-keyword").first()).toHaveText("def");
    await expect(doc.locator("blockquote")).toContainText("A block quote with a note.");
    await expect(doc.locator("section.footnotes")).toContainText("The footnote text.");
    await expect(doc.locator("details summary")).toHaveText("Inline HTML");
    await expect(doc.locator("a[href='https://example.com/docs']")).toBeVisible();
  });

  test("sanitises unsafe HTML: no scripts, handlers or javascript: links run", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const doc = page.getByTestId("rendered-doc");
    await expect(doc.locator("h1")).toHaveText("Guide");
    await expect(doc.locator("script")).toHaveCount(0);
    await expect(doc.locator("[onerror]")).toHaveCount(0);
    await expect(doc.locator("a[href^='javascript:']")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
  });

  test("every rendered block carries its source lines", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const h1 = page.getByTestId("rendered-doc").locator("h1");
    await expect(h1).toHaveAttribute("data-line-start", "1");
    await expect(h1).toHaveAttribute("data-line-end", "1");
    const unmapped = await page
      .getByTestId("rendered-doc")
      // footnote list items are containers; the paragraph inside them carries the lines
      .locator("h1, h2, p, li:not(.footnote-item), pre, table, tr, blockquote")
      .evaluateAll((nodes) => nodes.filter((n) => !n.hasAttribute("data-line-start")).length);
    expect(unmapped).toBe(0);
  });
});

test.describe("AC-6 — changed blocks", () => {
  test("blocks with changed lines are marked; the toggle dims the rest", async ({ page }) => {
    await page.goto(open(PR7, "README.md"));
    const doc = page.getByTestId("rendered-doc");
    await expect(doc.locator("h1")).toHaveText("Handbook");
    await expect(doc.locator("h1")).not.toHaveClass(/md-changed/);
    await expect(doc.locator("p", { hasText: "New intro." })).toHaveClass(/md-changed/);
    await expect(doc.locator("p", { hasText: "More content." })).toHaveClass(/md-changed/);

    await page.getByTestId("changed-only-toggle").check();
    await expect(doc).toHaveClass(/dim-unchanged/);
    await expect(doc.locator("h1")).toHaveCSS("opacity", "0.35");
    await expect(doc.locator("p", { hasText: "New intro." })).toHaveCSS("opacity", "1");
  });

  test("a file without a diff shows the note and no markers", async ({ page }) => {
    await page.goto(open(PR9, "docs/reference.md"));
    await expect(page.getByTestId("no-patch-note")).toContainText("comments will be file-level");
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Reference");
    await expect(page.getByTestId("rendered-doc").locator(".md-changed")).toHaveCount(0);
    await expect(page.getByTestId("changed-only-toggle")).toHaveCount(0);
  });
});

test.describe("AC-7 — loading, errors and scroll position", () => {
  test("shows a loading state, then the file", async ({ page }) => {
    await page.route("**/api/prs/octo/handbook/7/file*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      await route.continue();
    });
    await page.goto(open(PR7, "README.md"));
    await expect(page.getByTestId("doc-loading")).toBeVisible();
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Handbook");
  });

  test("shows the error from the API in the pane", async ({ page }) => {
    await page.route("**/api/prs/octo/handbook/7/file*", (route) =>
      route.fulfill({
        status: 502,
        json: { error: { code: "github_unreachable", message: "Could not reach GitHub: ConnectError." } },
      }),
    );
    await page.goto(open(PR7, "README.md"));
    await expect(page.getByTestId("doc-error")).toHaveText("Could not reach GitHub: ConnectError.");
  });

  test("switching files keeps each file's scroll position", async ({ page }) => {
    await page.goto(open(PR7, "docs/guide.md"));
    const pane = page.getByTestId("doc-pane");
    await expect(pane.locator("h1")).toHaveText("Guide");
    await pane.evaluate((el) => {
      el.scrollTop = 1200;
      el.dispatchEvent(new Event("scroll"));
    });

    await page.getByRole("button", { name: "README.md" }).click();
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Handbook");
    await page.getByRole("button", { name: "docs/guide.md" }).click();
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Guide");
    await expect.poll(() => pane.evaluate((el) => el.scrollTop)).toBeGreaterThan(1100);
  });
});
