// WO-011 AC-2..AC-5: mermaid diagrams render as SVG, Diagram/Source toggle, error fallback,
// zoom controls, and no mermaid chunk loaded for files without mermaid blocks.
import { expect, test } from "./hermetic";

const PR17_URL = "https://github.com/octo/handbook/pull/17";
const PR7_URL = "https://github.com/octo/handbook/pull/7";

function open(pr: string, file: string) {
  return `/?pr=${encodeURIComponent(pr)}&file=${encodeURIComponent(file)}`;
}

test.describe("AC-2 — mermaid renders as SVG (not code)", () => {
  test("flowchart renders as an SVG diagram", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    // First .md-mermaid block is the flowchart
    const wrapper = page.locator(".md-mermaid").first();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });
    // No raw <pre> visible at top level in diagram mode
    await expect(wrapper.locator("> pre")).toBeHidden();
  });

  test("sequenceDiagram renders as an SVG diagram", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrappers = page.locator(".md-mermaid");
    await expect(wrappers.nth(1).locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });
  });

  test("file without mermaid blocks does not load the mermaid JS chunk", async ({ page }) => {
    const mermaidChunks: string[] = [];
    page.on("request", (req) => {
      if (/\/assets\/[^/]*mermaid[^/]*\.js/.test(req.url())) mermaidChunks.push(req.url());
    });
    await page.goto(open(PR7_URL, "docs/guide.md"));
    await expect(page.getByTestId("rendered-doc").locator("h1")).toHaveText("Guide");
    // Wait a moment to let any lazy chunk requests fire
    await page.waitForTimeout(500);
    expect(mermaidChunks).toHaveLength(0);
  });
});

test.describe("AC-3 — Diagram / Source toggle", () => {
  test("Source button shows the highlighted code, Diagram button shows the SVG", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrapper = page.locator(".md-mermaid").first();
    // Wait for initial render
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });

    // Switch to Source
    await wrapper.locator('[data-testid="mermaid-btn-source"]').click();
    await expect(wrapper.locator('[data-testid="mermaid-source-view"] pre')).toBeVisible();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"]')).toBeHidden();

    // Switch back to Diagram
    await wrapper.locator('[data-testid="mermaid-btn-diagram"]').click();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible();
    await expect(wrapper.locator('[data-testid="mermaid-source-view"]')).toBeHidden();
  });

  test("Source view shows highlighted mermaid code, selectable", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrapper = page.locator(".md-mermaid").first();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"]')).toBeVisible({ timeout: 15000 });
    await wrapper.locator('[data-testid="mermaid-btn-source"]').click();
    const pre = wrapper.locator('[data-testid="mermaid-source-view"] pre');
    await expect(pre).toBeVisible();
    await expect(pre).toContainText("flowchart");
  });

  test("each diagram keeps its own toggle state independently", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const first = page.locator(".md-mermaid").first();
    const second = page.locator(".md-mermaid").nth(1);
    await expect(first.locator('[data-testid="mermaid-diagram"]')).toBeVisible({ timeout: 15000 });
    await expect(second.locator('[data-testid="mermaid-diagram"]')).toBeVisible({ timeout: 15000 });

    // Toggle first to Source — second remains in Diagram
    await first.locator('[data-testid="mermaid-btn-source"]').click();
    await expect(first.locator('[data-testid="mermaid-source-view"]')).toBeVisible();
    await expect(second.locator('[data-testid="mermaid-diagram"]')).toBeVisible();
  });
});

test.describe("AC-4 — syntax error fallback", () => {
  test("broken mermaid shows error message and highlighted source", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    // 4th .md-mermaid block is the broken flowchart
    const broken = page.locator(".md-mermaid").nth(3);
    await expect(broken.locator('[data-testid="mermaid-error"]')).toBeVisible({ timeout: 15000 });
    await expect(broken.locator('[data-testid="mermaid-error"]')).toContainText(
      "Diagram could not be rendered:",
    );
    await expect(broken.locator('[data-testid="mermaid-source-view"] pre')).toBeVisible();
  });

  test("other diagrams still render after one diagram errors", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    // First diagram (flowchart) renders ok
    await expect(
      page.locator(".md-mermaid").first().locator('[data-testid="mermaid-diagram"] svg'),
    ).toBeVisible({ timeout: 15000 });
    // 4th (broken) shows error
    await expect(
      page.locator(".md-mermaid").nth(3).locator('[data-testid="mermaid-error"]'),
    ).toBeVisible({ timeout: 15000 });
  });
});

test.describe("AC-5 — zoom and pan controls", () => {
  test("zoom controls are present and change the zoom level", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrapper = page.locator(".md-mermaid").first();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });

    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("100%");

    await wrapper.locator('[data-testid="mermaid-zoom-in"]').click();
    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("125%");

    await wrapper.locator('[data-testid="mermaid-zoom-in"]').click();
    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("150%");

    await wrapper.locator('[data-testid="mermaid-zoom-out"]').click();
    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("125%");

    await wrapper.locator('[data-testid="mermaid-zoom-fit"]').click();
    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("100%");
  });

  test("zoom out button is disabled at 50%", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrapper = page.locator(".md-mermaid").first();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });

    const outBtn = wrapper.locator('[data-testid="mermaid-zoom-out"]');
    // 100 → 75 → 50 (minimum)
    await outBtn.click();
    await outBtn.click();
    expect(await wrapper.locator('[data-testid="mermaid-zoom-level"]').textContent()).toBe("50%");
    await expect(outBtn).toBeDisabled();
  });

  test("drag on a zoomed-in diagram pans and does not open the comment composer", async ({ page }) => {
    await page.goto(open(PR17_URL, "docs/diagrams.md"));
    const wrapper = page.locator(".md-mermaid").first();
    await expect(wrapper.locator('[data-testid="mermaid-diagram"] svg')).toBeVisible({ timeout: 15000 });

    // Zoom in enough that the diagram needs panning
    for (let i = 0; i < 4; i++) {
      await wrapper.locator('[data-testid="mermaid-zoom-in"]').click();
    }

    const diagram = wrapper.locator('[data-testid="mermaid-diagram"]');
    const box = await diagram.boundingBox();
    if (!box) throw new Error("diagram not found");

    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    // Drag more than 4px
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 10);
    await page.mouse.up();

    // The comment fab must NOT appear after a drag
    await expect(page.getByTestId("comment-fab")).toBeHidden();
  });
});
