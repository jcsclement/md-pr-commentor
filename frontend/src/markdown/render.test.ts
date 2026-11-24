// @vitest-environment jsdom
// Unit tests for the Markdown renderer (WO-003 AC-4, AC-5, AC-6). DOMPurify needs a DOM, hence jsdom.
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./render";

function dom(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  return el;
}

const SAMPLE = [
  "# Title", // 1
  "", // 2
  "First paragraph", // 3
  "spans two lines.", // 4
  "", // 5
  "- one", // 6
  "- two", // 7
  "", // 8
  "```js", // 9
  "const a = 1;", // 10
  "```", // 11
  "", // 12
  "| A | B |", // 13
  "|---|---|", // 14
  "| 1 | 2 |", // 15
].join("\n");

describe("renderMarkdown — GitHub-flavoured features (AC-4)", () => {
  it("renders headings, emphasis, strikethrough, lists, tables, quotes and autolinks", () => {
    const el = dom(
      renderMarkdown("# H\n\n**b** *i* ~~s~~\n\n- a\n\n1. n\n\n| x |\n|---|\n| y |\n\n> q\n\nhttps://example.com"),
    );
    expect(el.querySelector("h1")?.textContent).toBe("H");
    expect(el.querySelector("strong")?.textContent).toBe("b");
    expect(el.querySelector("em")?.textContent).toBe("i");
    expect(el.querySelector("s")?.textContent).toBe("s");
    expect(el.querySelector("ul li")?.textContent).toBe("a");
    expect(el.querySelector("ol li")?.textContent).toBe("n");
    expect(el.querySelector("table td")?.textContent).toBe("y");
    expect(el.querySelector("blockquote")?.textContent?.trim()).toBe("q");
    expect(el.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
  });

  it("renders task lists as disabled checkboxes", () => {
    const el = dom(renderMarkdown("- [x] done\n- [ ] todo"));
    const boxes = el.querySelectorAll<HTMLInputElement>("input.task-list-item-checkbox");
    expect(boxes).toHaveLength(2);
    expect(boxes[0].checked).toBe(true);
    expect(boxes[1].checked).toBe(false);
    expect(boxes[0].disabled).toBe(true);
    expect(el.querySelectorAll("li.task-list-item")[1].textContent?.trim()).toBe("todo");
  });

  it("highlights fenced code", () => {
    const el = dom(renderMarkdown("```python\ndef f(): pass\n```"));
    const code = el.querySelector("pre code.language-python");
    expect(code).not.toBeNull();
    expect(code?.querySelector(".hljs-keyword")?.textContent).toBe("def");
  });

  it("renders footnotes", () => {
    const el = dom(renderMarkdown("Claim.[^1]\n\n[^1]: Source."));
    expect(el.querySelector("sup a")).not.toBeNull();
    expect(el.querySelector("section.footnotes li")?.textContent).toContain("Source.");
  });

  it("keeps safe inline HTML", () => {
    const el = dom(renderMarkdown("<details><summary>More</summary>Body</details>"));
    expect(el.querySelector("details summary")?.textContent).toBe("More");
  });

  it("sanitises: no scripts, no event handlers, no javascript: URLs", () => {
    const html = renderMarkdown(
      '<script>alert(1)</script>\n\n<img src="x.png" onerror="alert(2)">\n\n[x](javascript:alert(3))\n\n<a href="javascript:alert(4)">y</a>',
    );
    const el = dom(html);
    expect(el.querySelector("script")).toBeNull();
    expect(el.querySelector("img")?.hasAttribute("onerror")).toBe(false);
    for (const a of el.querySelectorAll("a")) expect(a.getAttribute("href") ?? "").not.toMatch(/^\s*javascript:/i);
    expect(el.querySelectorAll("[href^='javascript:' i], [src^='javascript:' i]")).toHaveLength(0);
    expect(html).not.toMatch(/onerror=/i);
  });
});

describe("renderMarkdown — source-line mapping (AC-5)", () => {
  const el = dom(renderMarkdown(SAMPLE));
  const range = (selector: string) => {
    const node = el.querySelector(selector)!;
    return [Number(node.getAttribute("data-line-start")), Number(node.getAttribute("data-line-end"))];
  };

  it("maps headings and multi-line paragraphs to their lines", () => {
    expect(range("h1")).toEqual([1, 1]);
    expect(range("p")).toEqual([3, 4]);
  });

  it("maps list items, code blocks and table rows to their own lines", () => {
    const items = el.querySelectorAll("li");
    expect([items[0].getAttribute("data-line-start"), items[1].getAttribute("data-line-start")]).toEqual(["6", "7"]);
    expect(range("pre")).toEqual([9, 11]);
    const rows = el.querySelectorAll("tr");
    expect(rows[0].getAttribute("data-line-start")).toBe("13");
    expect(rows[rows.length - 1].getAttribute("data-line-start")).toBe("15");
  });

  it("gives every block element a line range", () => {
    for (const node of el.querySelectorAll("h1, p, ul, li, pre, table, tr")) {
      expect(node.hasAttribute("data-line-start"), node.tagName).toBe(true);
      expect(Number(node.getAttribute("data-line-end"))).toBeGreaterThanOrEqual(
        Number(node.getAttribute("data-line-start")),
      );
    }
  });
});

describe("renderMarkdown — mermaid fences (AC-1)", () => {
  const MERMAID_SRC = "```mermaid\nflowchart LR\n    A --> B\n```";

  it("renders a mermaid fence as div.md-mermaid containing a source <pre>", () => {
    const el = dom(renderMarkdown(MERMAID_SRC));
    const wrapper = el.querySelector("div.md-mermaid");
    expect(wrapper).not.toBeNull();
    const pre = wrapper?.querySelector("pre");
    expect(pre).not.toBeNull();
    expect(pre?.querySelector("code.language-mermaid")).not.toBeNull();
  });

  it("stores the raw mermaid source in code.textContent (recoverable without a data attribute)", () => {
    const el = dom(renderMarkdown(MERMAID_SRC));
    const wrapper = el.querySelector("div.md-mermaid");
    expect(wrapper?.querySelector("code")?.textContent).toBe("flowchart LR\n    A --> B\n");
  });

  it("carries data-line-start and data-line-end on the wrapper div", () => {
    const el = dom(renderMarkdown(MERMAID_SRC));
    const wrapper = el.querySelector("div.md-mermaid");
    expect(wrapper?.getAttribute("data-line-start")).toBe("1");
    expect(wrapper?.getAttribute("data-line-end")).toBe("4");
  });

  it("includes md-block on the wrapper div for block anchoring", () => {
    const el = dom(renderMarkdown(MERMAID_SRC));
    const wrapper = el.querySelector("div.md-mermaid");
    expect(wrapper?.classList.contains("md-block")).toBe(true);
  });

  it("marks the wrapper div md-changed when it contains a changed line", () => {
    const el = dom(renderMarkdown(MERMAID_SRC, { changedLines: [2] }));
    const wrapper = el.querySelector("div.md-mermaid");
    expect(wrapper?.classList.contains("md-changed")).toBe(true);
  });

  it("does not affect non-mermaid fences", () => {
    const el = dom(renderMarkdown("```python\nprint('x')\n```"));
    expect(el.querySelector("div.md-mermaid")).toBeNull();
    expect(el.querySelector("pre code.language-python")).not.toBeNull();
  });

  it("preserves changed-line marks on non-mermaid fences beside a mermaid block", () => {
    const src = "```python\nprint('x')\n```\n\n```mermaid\nA --> B\n```";
    const el = dom(renderMarkdown(src, { changedLines: [2] }));
    const pyPre = el.querySelector("pre code.language-python")?.closest("pre");
    expect(pyPre?.classList.contains("md-changed")).toBe(true);
    const mermaidDiv = el.querySelector("div.md-mermaid");
    expect(mermaidDiv?.classList.contains("md-changed")).toBe(false);
  });
});

describe("renderMarkdown — changed blocks (AC-6)", () => {
  it("marks only the leaf blocks that contain a changed line", () => {
    const el = dom(renderMarkdown(SAMPLE, { changedLines: [4, 7] }));
    expect(el.querySelector("h1")?.classList.contains("md-changed")).toBe(false);
    expect(el.querySelector("p")?.classList.contains("md-changed")).toBe(true);
    const items = el.querySelectorAll("li");
    expect(items[0].classList.contains("md-changed")).toBe(false);
    expect(items[1].classList.contains("md-changed")).toBe(true);
    expect(el.querySelector("ul")?.classList.contains("md-changed")).toBe(false);
  });

  it("marks nothing without changed lines (no patch)", () => {
    const el = dom(renderMarkdown(SAMPLE));
    expect(el.querySelectorAll(".md-changed")).toHaveLength(0);
    expect(el.querySelectorAll(".md-block").length).toBeGreaterThan(0);
  });
});
