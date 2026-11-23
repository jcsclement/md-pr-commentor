import { test, expect } from "@playwright/test";

const PR7 = "https://github.com/octo/handbook/pull/7";
const PR8 = "https://github.com/octo/handbook/pull/8";

test.describe("AC-6 — left pane loads PR and file list", () => {
  test("shows PR header with title, number and state for PR 7", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill(PR7);
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("pr-header")).toBeVisible();
    await expect(page.getByTestId("pr-title")).toContainText("Update documentation");
    await expect(page.getByTestId("pr-title")).toContainText("#7");
    await expect(page.getByTestId("pr-state")).toHaveText("open");
  });

  test("lists markdown files with status badges; removed file not a button", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill(PR7);
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("pr-header")).toBeVisible();

    // Clickable files
    await expect(page.getByRole("button", { name: "README.md" })).toBeVisible();
    await expect(page.getByRole("button", { name: "docs/guide.md" })).toBeVisible();
    await expect(page.getByRole("button", { name: "docs/setup.markdown" })).toBeVisible();

    // Removed file is shown but not a button
    await expect(page.getByTestId("file-removed")).toBeVisible();
    await expect(page.getByRole("button", { name: "docs/old.md" })).toHaveCount(0);
  });

  test("shows no-markdown empty state for PR 8", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill(PR8);
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("no-markdown")).toBeVisible();
    await expect(page.getByTestId("no-markdown")).toContainText("No Markdown");
  });

  test("shows form error in alert bar for invalid URL", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill("https://github.com/not-a-pr");
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("form-error")).toBeVisible();
    await expect(page.getByTestId("form-error")).toContainText("Not a GitHub pull request link");
  });

  test("shows API error in alert bar for a PR not in the fake provider", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill("https://github.com/octo/handbook/pull/999");
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("pr-error")).toBeVisible();
  });
});

test.describe("AC-7 — URL state", () => {
  test("PR link goes into the URL immediately on submit", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill(PR7);
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page).toHaveURL(/pr=/);
    await expect(page.getByTestId("pr-header")).toBeVisible();
  });

  test("selected file goes into the URL; reload restores PR and selection", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Pull request link").fill(PR7);
    await page.getByRole("button", { name: "Open" }).click();

    await expect(page.getByTestId("pr-header")).toBeVisible();

    // Select README.md
    await page.getByRole("button", { name: "README.md" }).click();

    // File param appears in URL
    await expect(page).toHaveURL(/file=README\.md/);

    // Reload — PR and file should be restored
    await page.reload();

    await expect(page.getByTestId("pr-header")).toBeVisible();
    await expect(page.getByTestId("pr-title")).toContainText("Update documentation");
    await expect(page.getByRole("button", { name: "README.md" })).toHaveAttribute("aria-current", "page");
  });

  test("direct URL with ?pr= opens the PR without submitting the form", async ({ page }) => {
    await page.goto(`/?pr=${encodeURIComponent(PR7)}`);

    await expect(page.getByTestId("pr-header")).toBeVisible();
    await expect(page.getByTestId("pr-title")).toContainText("Update documentation");
  });
});
