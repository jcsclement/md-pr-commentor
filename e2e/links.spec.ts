// WO-004: relative images and links in the rendered file (AC-4), through the real app on the fake provider.
import { expect, test } from "./hermetic";

const PR7 = "https://github.com/octo/handbook/pull/7";
const GUIDE = `/?pr=${encodeURIComponent(PR7)}&file=${encodeURIComponent("docs/guide.md")}`;
const HEAD = "abc0002000000000000000000000000000000000";

test.describe("AC-4 — relative images", () => {
  test("Markdown and HTML images load from the repository through the backend", async ({ page }) => {
    await page.goto(GUIDE);
    const doc = page.getByTestId("rendered-doc");
    const flow = doc.locator("img[alt='Flow chart']");
    await expect(flow).toHaveAttribute("src", "/api/prs/octo/handbook/7/raw?path=docs%2Fimages%2Fflow.png");
    await flow.scrollIntoViewIfNeeded();
    await expect.poll(() => flow.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(320);

    const badge = doc.locator("img[alt='Handbook badge']");
    await badge.scrollIntoViewIfNeeded();
    await expect.poll(() => badge.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // The SVG's own <script> never runs: it's loaded as an image under a no-script policy.
    expect(await page.evaluate(() => (window as unknown as { __svg_xss?: number }).__svg_xss)).toBeUndefined();
  });
});

test.describe("AC-4 — links", () => {
  test("a link to another Markdown file in the PR opens it in the middle pane", async ({ page }) => {
    await page.goto(GUIDE);
    await page.getByRole("link", { name: "Setup guide" }).click();
    await expect(page.getByTestId("doc-path")).toHaveText("docs/setup.markdown");
    await expect(page).toHaveURL(/file=docs%2Fsetup\.markdown/);
    await expect(page.getByRole("button", { name: "docs/setup.markdown" })).toHaveAttribute("aria-current", "page");

    await page.goto(GUIDE);
    await page.getByRole("link", { name: "Back to the README" }).click();
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Handbook");
  });

  test("other relative files open on GitHub at the head commit, in a new tab", async ({ page }) => {
    await page.goto(GUIDE);
    const app = page.getByRole("link", { name: "The app source" });
    await expect(app).toHaveAttribute("href", `https://github.com/octo/handbook/blob/${HEAD}/src/app.py`);
    await expect(app).toHaveAttribute("target", "_blank");
    await expect(app).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("absolute links open in a new tab without an opener", async ({ page }) => {
    await page.goto(GUIDE);
    const site = page.getByRole("link", { name: "Example site" });
    await expect(site).toHaveAttribute("href", "https://example.com/");
    await expect(site).toHaveAttribute("target", "_blank");
    await expect(site).toHaveAttribute("rel", "noopener noreferrer");
  });

  test("an #anchor scrolls to the heading inside the document", async ({ page }) => {
    await page.goto(GUIDE);
    const pane = page.getByTestId("doc-pane");
    const jump = page.getByRole("link", { name: "Jump to Tasks" });
    await jump.scrollIntoViewIfNeeded();
    const before = await pane.evaluate((el) => el.scrollTop);
    await jump.click();
    await expect(page.locator("h2#tasks")).toBeInViewport();
    expect(await pane.evaluate((el) => el.scrollTop)).toBeLessThan(before);
    await expect(page.getByTestId("doc-path")).toHaveText("docs/guide.md");
  });
});
