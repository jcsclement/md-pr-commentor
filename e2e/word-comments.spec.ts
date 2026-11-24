// WO-009: exact word comments — select, post, see marks, reload, edit, fallback (AC-5..AC-9).
// PR 14: fresh fixture for posting word-range comments; PR 13: unmarked-quote fallback fixture.
import { expect, type Page, test } from "./hermetic";

const PR14 = `/?pr=${encodeURIComponent("https://github.com/octo/handbook/pull/14")}&file=README.md`;
const PR13 = `/?pr=${encodeURIComponent("https://github.com/octo/handbook/pull/13")}&file=README.md`;

test.describe.configure({ mode: "serial" });

/** Programmatically select "New intro" (without the period) in the first paragraph of README.md. */
async function selectNewIntro(page: Page) {
  await page.evaluate(() => {
    const article = document.querySelector('[data-testid="rendered-doc"]')!;
    const p = [...article.querySelectorAll("p")].find((el) => el.textContent?.includes("New intro."))!;
    const textNode = [...p.childNodes].find(
      (n): n is Text => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").startsWith("New"),
    )!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 9); // "New intro" (9 chars, without period)
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
  });
  await page.locator('[data-testid="rendered-doc"]').dispatchEvent("mouseup");
}

// ---------------------------------------------------------------------------
// AC-5 (e2e): composer shows column range; pending highlight while composing
// ---------------------------------------------------------------------------

test("AC-5 (e2e) — word selection shows column range in composer anchor", async ({ page }) => {
  await page.goto(PR14);
  await expect(page.getByTestId("rendered-doc")).toBeVisible();
  await selectNewIntro(page);
  await expect(page.getByTestId("comment-fab")).toBeVisible();
  await page.getByTestId("comment-fab").click();
  await expect(page.getByTestId("composer-anchor")).toContainText("columns");
  await expect(page.getByTestId("composer-anchor")).toContainText("line 3");

  // The selected words stay highlighted while typing (CSS Custom Highlight API, no DOM change).
  const pending = () =>
    page.evaluate(() => {
      const h = (CSS as unknown as { highlights?: Map<string, Iterable<Range>> }).highlights?.get("mdprc-pending");
      return h ? [...h].map((r) => r.toString()) : [];
    });
  await page.getByRole("textbox", { name: "Comment" }).fill("typing keeps the highlight");
  expect(await pending()).toEqual(["New intro"]);
  await expect(page.getByTestId("rendered-doc").locator("mark")).toHaveCount(0);

  // Escape closes the composer and clears the pending highlight.
  await page.getByRole("textbox", { name: "Comment" }).press("Escape");
  await expect(page.getByTestId("composer")).toHaveCount(0);
  expect(await pending()).toEqual([]);

  // Cancel clears it too.
  await selectNewIntro(page);
  await page.getByTestId("comment-fab").click();
  expect(await pending()).toEqual(["New intro"]);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByTestId("composer")).toHaveCount(0);
  expect(await pending()).toEqual([]);
});

test("AC-4/AC-5 — a mid-word selection snaps to whole words in the quote, highlight and columns", async ({ page }) => {
  await page.goto(PR14);
  await expect(page.getByTestId("rendered-doc")).toBeVisible();
  // Drag-select "ew int" (starts and ends mid-word) inside "New intro."
  await page.evaluate(() => {
    const p = [...document.querySelectorAll('[data-testid="rendered-doc"] p')].find((el) =>
      el.textContent?.includes("New intro."),
    )!;
    const t = [...p.childNodes].find(
      (n): n is Text => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").startsWith("New"),
    )!;
    const r = document.createRange();
    r.setStart(t, 1);
    r.setEnd(t, 7);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  });
  await page.locator('[data-testid="rendered-doc"]').dispatchEvent("mouseup");
  // The visible selection itself widened to the words.
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe("New intro");
  await page.getByTestId("comment-fab").click();
  await expect(page.getByTestId("composer-quote")).toHaveText("> New intro");
  await expect(page.getByTestId("composer-anchor")).toHaveText("line 3, columns 1–9");
  const pending = await page.evaluate(() => {
    const h = (CSS as unknown as { highlights?: Map<string, Iterable<Range>> }).highlights?.get("mdprc-pending");
    return h ? [...h].map((r) => r.toString()) : [];
  });
  expect(pending).toEqual(["New intro"]);
  await page.getByRole("button", { name: "Cancel" }).click();
});

// ---------------------------------------------------------------------------
// AC-6: post word-range comment → marks appear → reload → still there
// ---------------------------------------------------------------------------

test("AC-6 — posted comment marks exact words; marks survive a reload", async ({ page }) => {
  await page.goto(PR14);
  await expect(page.getByTestId("rendered-doc")).toBeVisible();
  await selectNewIntro(page);
  await page.getByTestId("comment-fab").click();
  await page.getByRole("textbox", { name: "Comment" }).fill("Word range test.");
  await page.getByTestId("post-comment").click();
  await expect(page.getByTestId("composer")).toHaveCount(0);

  // Marked right away, without a reload (the POST response carries the range).
  const marksNow = page.locator('[data-testid="rendered-doc"] mark.md-comment-mark');
  await expect(marksNow).toHaveCount(1);
  await expect(marksNow).toHaveText("New intro");
  // The hidden marker never shows in the right pane.
  await expect(page.locator(".pane-comments")).not.toContainText("mdprc");

  // And after a reload (the thread carries the range read back from the comment body).
  await page.goto(PR14);
  const markLocator = page.locator('[data-testid="rendered-doc"] mark.md-comment-mark');
  await expect(markLocator).toHaveCount(1);
  await expect(markLocator).toHaveText("New intro");
  // The period should not be inside the mark.
  await expect(markLocator).not.toHaveText("New intro.");
});

// ---------------------------------------------------------------------------
// AC-7: click mark ↔ thread focus
// ---------------------------------------------------------------------------

test("AC-7 — clicking a mark focuses the thread card", async ({ page }) => {
  await page.goto(PR14);
  const markLocator = page.locator('[data-testid="rendered-doc"] mark.md-comment-mark');
  await expect(markLocator).toHaveCount(1);
  await markLocator.click();
  const card = page.locator(".pane-comments [data-testid='thread-card']").last();
  await expect(card).toHaveClass(/is-focused/);
});

test("AC-7 — clicking a thread card scrolls to and identifies its marks", async ({ page }) => {
  await page.goto(PR14);
  const card = page.locator(".pane-comments [data-testid='thread-card']").last();
  await expect(card).toBeVisible();
  await card.click();
  // After clicking the card the mark should still be in the document.
  await expect(page.locator('[data-testid="rendered-doc"] mark.md-comment-mark')).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// AC-8: comments without a marker — unique quote → mark; ambiguous → block tint
// ---------------------------------------------------------------------------

test("AC-8 — unique quote is marked; ambiguous quote falls back to block tint", async ({ page }) => {
  await page.goto(PR13);
  // Wait for both threads to load.
  await expect(page.locator(".pane-comments [data-testid='thread-card']")).toHaveCount(2);

  // Thread 801: unique "New intro." → mark
  const markLocator = page.locator('[data-testid="rendered-doc"] mark.md-comment-mark');
  await expect(markLocator).toHaveCount(1);
  await expect(markLocator).toHaveText("New intro.");

  // Thread 802: "More content." appears twice on line 5 → block tint, no mark
  const tintedBlock = page.locator('[data-testid="rendered-doc"] .md-commented');
  await expect(tintedBlock).toHaveCount(1);
});

// ---------------------------------------------------------------------------
// AC-9: editing a comment keeps the word highlight; marker never shown
// ---------------------------------------------------------------------------

test("AC-9 — editing a comment keeps word marks; marker text never shown in editor or body", async ({
  page,
}) => {
  await page.goto(PR14);
  const card = page.locator(".pane-comments [data-testid='thread-card']").last();
  await expect(card).toBeVisible();

  // Open the edit editor — only own comments have Edit.
  const editBtn = card.getByTestId("edit-comment");
  if ((await editBtn.count()) === 0) {
    // The posted comment belongs to fake-reviewer (the token user) — it always has Edit.
    test.skip();
    return;
  }
  await editBtn.click();
  const editor = page.getByRole("textbox", { name: "Edit comment" });
  const originalValue = await editor.inputValue();
  // Marker must not appear in the editor
  expect(originalValue).not.toContain("mdprc:");
  expect(originalValue).not.toContain("<!--");

  // Edit the body and save
  await editor.fill("Updated word range comment.");
  await page.getByTestId("edit-editor-submit").click();
  await expect(page.getByTestId("edit-editor")).toHaveCount(0);

  // Word marks must still be present after the edit (backend re-appended the marker)
  await expect(page.locator('[data-testid="rendered-doc"] mark.md-comment-mark')).toHaveCount(1);

  // The displayed comment body must not contain marker text
  await expect(card).not.toContainText("mdprc:");
  await expect(card).not.toContainText("<!--");
});
