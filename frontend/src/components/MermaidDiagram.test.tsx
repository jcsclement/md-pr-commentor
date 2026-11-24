// @vitest-environment jsdom
// Unit tests for MermaidDiagram component (WO-011 AC-3..AC-5).
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MermaidDiagram, type MermaidDiagramProps } from "./MermaidDiagram";
import { setMermaidRenderer } from "../markdown/mermaid";

const HIGHLIGHTED_PRE = '<pre class="md-block" data-line-start="1" data-line-end="5"><code class="hljs language-mermaid">flowchart LR\n    A --&gt; B</code></pre>';

function makeProps(source = "flowchart LR\n    A --> B"): MermaidDiagramProps {
  return { id: "test-diagram", source, lineStart: 1, lineEnd: 5, highlightedSourceHtml: HIGHLIGHTED_PRE };
}

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  setMermaidRenderer((_id, _src) => Promise.resolve("<svg><text>flowchart</text></svg>"));
});

afterEach(() => {
  act(() => { root.unmount(); });
  container.remove();
  setMermaidRenderer(null);
});

async function mount(props: MermaidDiagramProps) {
  await act(async () => { root.render(<MermaidDiagram {...props} />); });
}

describe("MermaidDiagram — toggle (AC-3)", () => {
  it("starts in Diagram view and shows the rendered SVG", async () => {
    await mount(makeProps());
    expect(container.querySelector('[data-testid="mermaid-diagram"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mermaid-source-view"]')).toBeNull();
    expect(container.querySelector('[data-testid="mermaid-diagram"] svg')).not.toBeNull();
  });

  it("switches to Source view showing the highlighted pre", async () => {
    await mount(makeProps());
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-source"]')!;
    await act(async () => { btn.click(); });
    expect(container.querySelector('[data-testid="mermaid-source-view"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mermaid-source-view"] pre')).not.toBeNull();
    expect(container.querySelector('[data-testid="mermaid-diagram"]')).toBeNull();
  });

  it("switches back to Diagram view and shows the same SVG", async () => {
    await mount(makeProps());
    const srcBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-source"]')!;
    await act(async () => { srcBtn.click(); });
    const diagBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-diagram"]')!;
    await act(async () => { diagBtn.click(); });
    expect(container.querySelector('[data-testid="mermaid-diagram"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mermaid-source-view"]')).toBeNull();
  });

  it("Source view pre carries data-line-start for block anchoring", async () => {
    await mount(makeProps());
    const srcBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-source"]')!;
    await act(async () => { srcBtn.click(); });
    const pre = container.querySelector('[data-testid="mermaid-source-view"] pre');
    expect(pre?.getAttribute("data-line-start")).toBe("1");
    expect(pre?.getAttribute("data-line-end")).toBe("5");
  });
});

describe("MermaidDiagram — error fallback (AC-4)", () => {
  it("shows error message and source when rendering fails", async () => {
    setMermaidRenderer(() => Promise.reject(new Error("Parse error\nextra detail")));
    await mount(makeProps("broken mermaid"));
    const errEl = container.querySelector('[data-testid="mermaid-error"]');
    expect(errEl).not.toBeNull();
    expect(errEl?.textContent).toContain("Parse error");
    expect(errEl?.textContent).not.toContain("extra detail");
    expect(container.querySelector('[data-testid="mermaid-source-view"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mermaid-diagram"]')).toBeNull();
  });

  it("a failed diagram does not throw or crash the component tree", async () => {
    setMermaidRenderer(() => Promise.reject(new Error("Oops")));
    await expect(mount(makeProps("bad"))).resolves.toBeUndefined();
  });
});

describe("MermaidDiagram — zoom controls (AC-5)", () => {
  it("starts at 100% and shows the zoom level", async () => {
    await mount(makeProps());
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("100%");
  });

  it("zoom in increases by 25% per click", async () => {
    await mount(makeProps());
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-in"]')!;
    await act(async () => { btn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("125%");
    await act(async () => { btn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("150%");
  });

  it("zoom out decreases by 25% per click", async () => {
    await mount(makeProps());
    // zoom in first
    const inBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-in"]')!;
    await act(async () => { inBtn.click(); });
    const outBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-out"]')!;
    await act(async () => { outBtn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("100%");
  });

  it("Fit button resets to 100%", async () => {
    await mount(makeProps());
    const inBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-in"]')!;
    await act(async () => { inBtn.click(); inBtn.click(); inBtn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("175%");
    const fitBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-fit"]')!;
    await act(async () => { fitBtn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("100%");
  });

  it("zoom is clamped to minimum 50%", async () => {
    await mount(makeProps());
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-out"]')!;
    for (let i = 0; i < 10; i++) await act(async () => { btn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("50%");
    expect(btn.disabled).toBe(true);
  });

  it("zoom is clamped to maximum 400%", async () => {
    await mount(makeProps());
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-zoom-in"]')!;
    for (let i = 0; i < 20; i++) await act(async () => { btn.click(); });
    expect(container.querySelector('[data-testid="mermaid-zoom-level"]')?.textContent).toBe("400%");
    expect(btn.disabled).toBe(true);
  });
});

describe("MermaidDiagram — review fixes", () => {
  it("tells the page after the diagram is shown and after each view switch, so marks are re-applied (AC-3, AC-9)", async () => {
    let calls = 0;
    await mount({ ...makeProps(), onViewChange: () => { calls += 1; } });
    const afterRender = calls;
    expect(afterRender).toBeGreaterThan(0);
    const srcBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-source"]')!;
    await act(async () => { srcBtn.click(); });
    expect(calls).toBe(afterRender + 1);
    const diagBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-diagram"]')!;
    await act(async () => { diagBtn.click(); });
    expect(calls).toBe(afterRender + 2);
  });

  it("re-tags the SVG nodes when switching back from Source (node clicks keep working, AC-8)", async () => {
    setMermaidRenderer(() => Promise.resolve('<svg><g class="node" id="x-flowchart-A-0"><text>A</text></g></svg>'));
    await mount(makeProps("flowchart LR\n    A[Alpha] --> B"));
    expect(container.querySelector("[data-mdprc-node]")).not.toBeNull();
    const srcBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-source"]')!;
    await act(async () => { srcBtn.click(); });
    const diagBtn = container.querySelector<HTMLButtonElement>('[data-testid="mermaid-btn-diagram"]')!;
    await act(async () => { diagBtn.click(); });
    expect(container.querySelector("[data-mdprc-node]")?.getAttribute("data-mdprc-node")).toBe("Alpha");
  });
});

