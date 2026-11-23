// WO-008-2: status badges, resolved collapse, summary filters, local delivery state (AC-4, AC-5, AC-6).
import { expect, type Locator, type Page, test } from "./hermetic";

// PR10 is a dedicated fixture for comment-status tests, isolated from comment.spec.ts (which uses PR7)
// to prevent shared in-memory FakeProvider state from affecting thread counts.
const PR10 = "https://github.com/octo/handbook/pull/10";
const open = (pr: string, file: string) => `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;

async function waitForThreads(page: Page, count: number): Promise<void> {
  await expect(
    page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
  ).toHaveCount(count);
}

/** Wait for threads to load without asserting exact count (used after in-memory state may have grown). */
async function waitForAnyThreads(page: Page): Promise<void> {
  await expect(
    page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
  ).not.toHaveCount(0);
}

async function dragSelect(page: Page, block: Locator): Promise<void> {
  await block.scrollIntoViewIfNeeded();
  const box = (await block.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}

test.describe("AC-4 — thread status badges and resolved collapse", () => {
  test("resolved thread shows Resolved badge and is dimmed", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const resolvedCard = page
      .locator(".pane-comments > ul.comment-list")
      .getByTestId("thread-card")
      .filter({ hasText: "These lines span a range." });
    await expect(resolvedCard.getByTestId("badge-resolved")).toHaveText("Resolved");
    await expect(resolvedCard).toHaveClass(/is-resolved/);
  });

  test("open thread shows Open badge", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const openCard = page
      .locator(".pane-comments > ul.comment-list")
      .getByTestId("thread-card")
      .filter({ hasText: "This intro could be clearer." });
    await expect(openCard.getByTestId("badge-open")).toHaveText("Open");
  });

  test("thread with replies shows replies badge", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const replyCard = page
      .locator(".pane-comments > ul.comment-list")
      .getByTestId("thread-card")
      .filter({ hasText: "This intro could be clearer." });
    await expect(replyCard.getByTestId("badge-replies")).toContainText("reply");
  });

  test("outdated thread in the outdated section shows Outdated badge", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const outdatedSection = page.locator(".outdated-section");
    await outdatedSection.locator("summary").click();
    const outdatedCard = outdatedSection.getByTestId("thread-card");
    await expect(outdatedCard.getByTestId("badge-outdated")).toHaveText("Outdated");
  });

  test("resolved thread is collapsed and can be expanded", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const resolvedCard = page
      .locator(".pane-comments > ul.comment-list")
      .getByTestId("thread-card")
      .filter({ hasText: "These lines span a range." });
    // Collapsed: preview shown, full body hidden
    await expect(resolvedCard.getByTestId("thread-body-collapsed")).toBeVisible();
    await expect(resolvedCard.locator(".comment-body")).not.toBeVisible();

    // Click Expand → full body visible, Collapse button appears
    await resolvedCard.getByTestId("expand-thread").click();
    await expect(resolvedCard.locator(".comment-body")).toBeVisible();
    await expect(resolvedCard.getByTestId("collapse-thread")).toBeVisible();

    // Click Collapse → back to collapsed
    await resolvedCard.getByTestId("collapse-thread").click();
    await expect(resolvedCard.getByTestId("thread-body-collapsed")).toBeVisible();
    await expect(resolvedCard.locator(".comment-body")).not.toBeVisible();
  });
});

test.describe("AC-5 — summary filter bar", () => {
  test("summary shows open/resolved/outdated counts for the file", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const summary = page.getByTestId("thread-summary");
    await expect(summary).toContainText("3 open");
    await expect(summary).toContainText("1 resolved");
    await expect(summary).toContainText("1 outdated");
  });

  test("clicking resolved filter shows only resolved threads; clicking again clears it", async ({
    page,
  }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const summary = page.getByTestId("thread-summary");
    await summary.getByRole("button", { name: /resolved/ }).click();

    // Only Bob's resolved thread visible in the main list
    await expect(
      page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
    ).toHaveCount(1);
    await expect(
      page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").first(),
    ).toContainText("These lines span a range.");

    // Click again → clear filter, all 3 threads show
    await summary.getByRole("button", { name: /resolved/ }).click();
    await waitForThreads(page, 3);
  });

  test("clicking outdated filter shows outdated threads in the main list", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const summary = page.getByTestId("thread-summary");
    await summary.getByRole("button", { name: /outdated/ }).click();

    // Thread 5 (Alice "This line was removed...") shown in main list
    await expect(
      page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
    ).toHaveCount(1);
    await expect(
      page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card").first(),
    ).toContainText("This line was removed by a later commit.");

    // Separate outdated section hidden when filter is active
    await expect(page.locator(".outdated-section")).not.toBeVisible();
  });

  test("clicking open filter shows only unresolved threads", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const summary = page.getByTestId("thread-summary");
    await summary.getByRole("button", { name: /open/ }).click();

    // 3 unresolved threads (threads 1, 4, 5)
    await expect(
      page.locator(".pane-comments > ul.comment-list").getByTestId("thread-card"),
    ).toHaveCount(3);
  });
});

test.describe("AC-6 — local delivery state", () => {
  test("posting a comment shows Posting… then the posted comment on success", async ({ page }) => {
    await page.goto(open(PR10, "README.md"));
    await waitForThreads(page, 3);

    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Status badge test comment.");
    await page.getByTestId("post-comment").click();

    // Composer closes immediately
    await expect(page.getByTestId("composer")).toHaveCount(0);

    // Posted comment appears as comment-card
    const card = page.getByTestId("comment-card").last();
    await expect(card).toContainText("Status badge test comment.");
    // No failed pending card remains
    await expect(page.getByTestId("pending-card")).toHaveCount(0);
  });

  test("a posting failure shows a Failed card with error, Retry and Discard", async ({ page }) => {
    await page.route("**/api/prs/octo/handbook/10/comments", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      return route.fulfill({
        status: 422,
        json: {
          error: { code: "github_rejected", message: "GitHub rejected the comment: Validation Failed" },
        },
      });
    });
    await page.goto(open(PR10, "README.md"));
    await waitForAnyThreads(page);

    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("This text must survive.");
    await page.getByTestId("post-comment").click();

    // Composer closes; pending card shows Failed state
    await expect(page.getByTestId("composer")).toHaveCount(0);
    const pendingCard = page.getByTestId("pending-card");
    await expect(pendingCard).toContainText("Failed");
    await expect(pendingCard).toContainText("GitHub rejected the comment: Validation Failed");
    await expect(pendingCard).toContainText("This text must survive.");
    await expect(pendingCard.getByTestId("retry-comment")).toBeVisible();
    await expect(pendingCard.getByTestId("discard-comment")).toBeVisible();
    // No comment-card was created
    await expect(page.getByTestId("comment-card")).toHaveCount(0);
  });

  test("Discard removes the failed pending card", async ({ page }) => {
    await page.route("**/api/prs/octo/handbook/10/comments", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      return route.fulfill({
        status: 422,
        json: { error: { code: "github_rejected", message: "Validation Failed" } },
      });
    });
    await page.goto(open(PR10, "README.md"));
    await waitForAnyThreads(page);

    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Will be discarded.");
    await page.getByTestId("post-comment").click();

    const pendingCard = page.getByTestId("pending-card");
    await expect(pendingCard).toContainText("Failed");
    await pendingCard.getByTestId("discard-comment").click();
    await expect(page.getByTestId("pending-card")).toHaveCount(0);
  });

  test("Retry re-submits the comment and succeeds on the second attempt", async ({ page }) => {
    let callCount = 0;
    await page.route("**/api/prs/octo/handbook/10/comments", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      callCount++;
      if (callCount === 1) {
        return route.fulfill({
          status: 422,
          json: { error: { code: "github_rejected", message: "Validation Failed" } },
        });
      }
      return route.continue();
    });
    await page.goto(open(PR10, "README.md"));
    await waitForAnyThreads(page);

    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Will retry once.");
    await page.getByTestId("post-comment").click();

    const pendingCard = page.getByTestId("pending-card");
    await expect(pendingCard).toContainText("Failed");

    // Click Retry → succeeds on second call
    await pendingCard.getByTestId("retry-comment").click();
    const card = page.getByTestId("comment-card").last();
    await expect(card).toContainText("Will retry once.");
    await expect(page.getByTestId("pending-card")).toHaveCount(0);
  });

  test("failed drafts survive switching files but not beyond their source file", async ({
    page,
  }) => {
    await page.route("**/api/prs/octo/handbook/10/comments", (route) => {
      if (route.request().method() !== "POST") return route.continue();
      return route.fulfill({
        status: 422,
        json: { error: { code: "github_rejected", message: "Validation Failed" } },
      });
    });
    await page.goto(open(PR10, "README.md"));
    await waitForAnyThreads(page);

    const intro = page.getByTestId("rendered-doc").locator("p", { hasText: "New intro." });
    await dragSelect(page, intro);
    await page.getByTestId("comment-fab").click();
    await page.getByRole("textbox", { name: "Comment" }).fill("Surviving draft.");
    await page.getByTestId("post-comment").click();

    const pendingCard = page.getByTestId("pending-card");
    await expect(pendingCard).toContainText("Failed");

    // Switch to a different file — pending card for README.md is gone from view
    await page.getByRole("button", { name: /docs\/guide\.md/ }).click();
    await expect(page.getByTestId("pending-card")).toHaveCount(0);

    // Switch back to README.md — pending card reappears
    await page.getByRole("button", { name: /README\.md/ }).click();
    await expect(page.getByTestId("pending-card")).toContainText("Failed");
    await expect(page.getByTestId("pending-card")).toContainText("Surviving draft.");
  });
});
