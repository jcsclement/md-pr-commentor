// @vitest-environment jsdom
// Unit tests: the renderer rewrites relative images and links (WO-004, AC-3, AC-4).
import { describe, expect, it } from "vitest";
import { renderMarkdown, slugify, type LinkContext } from "./render";

const links: LinkContext = {
  filePath: "docs/guide.md",
  isPrFile: (p) => ["docs/setup.markdown", "README.md"].includes(p),
  rawUrl: (p) => `/api/prs/octo/handbook/7/raw?path=${encodeURIComponent(p)}`,
  blobUrl: (p) => `https://github.com/octo/handbook/blob/head1/${p}`,
};

function dom(source: string, withLinks = true): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = renderMarkdown(source, withLinks ? { links } : {});
  return el;
}

describe("images (AC-3)", () => {
  it("loads relative Markdown images through the backend, resolved against the file's folder", () => {
    const img = dom("![Flow](images/flow.png)").querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/prs/octo/handbook/7/raw?path=docs%2Fimages%2Fflow.png");
    expect(img.getAttribute("alt")).toBe("Flow");
  });

  it("rewrites inline HTML <img> too, and root-relative paths", () => {
    const el = dom('<img src="./images/badge.svg" alt="b">\n\n![l](/assets/logo.png)');
    const [html, root] = el.querySelectorAll("img");
    expect(html.getAttribute("src")).toBe("/api/prs/octo/handbook/7/raw?path=docs%2Fimages%2Fbadge.svg");
    expect(root.getAttribute("src")).toBe("/api/prs/octo/handbook/7/raw?path=assets%2Flogo.png");
  });

  it("leaves absolute images alone and drops paths that leave the repository", () => {
    const el = dom("![a](https://example.com/a.png)\n\n![b](../../../etc/passwd.png)");
    const [abs, escaped] = el.querySelectorAll("img");
    expect(abs.getAttribute("src")).toBe("https://example.com/a.png");
    expect(escaped.hasAttribute("src")).toBe(false);
  });

  it("does nothing without a link context", () => {
    expect(dom("![x](images/flow.png)", false).querySelector("img")?.getAttribute("src")).toBe("images/flow.png");
  });
});

describe("links (AC-4)", () => {
  it("keeps #anchors in the document and gives headings GitHub-style ids", () => {
    const el = dom("## Images and links\n\n## Tasks\n\n## Tasks\n\n[go](#tasks)");
    expect([...el.querySelectorAll("h2")].map((h) => h.id)).toEqual(["images-and-links", "tasks", "tasks-1"]);
    const a = el.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("#tasks");
    expect(a.hasAttribute("target")).toBe(false);
  });

  it("marks Markdown files in the PR to open in the middle pane", () => {
    const a = dom("[setup](setup.markdown)").querySelector("a")!;
    expect(a.getAttribute("data-pr-file")).toBe("docs/setup.markdown");
    expect(a.hasAttribute("target")).toBe(false);
  });

  it("opens other relative files on GitHub at the head commit, in a new tab", () => {
    const a = dom("[app](../src/app.py#L3)").querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://github.com/octo/handbook/blob/head1/src/app.py");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a.hasAttribute("data-pr-file")).toBe(false);
  });

  it("opens absolute links in a new tab without an opener", () => {
    const a = dom("[site](https://example.com/)").querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://example.com/");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("still strips javascript: links", () => {
    expect(dom('<a href="javascript:alert(1)">x</a>').querySelector("a")?.hasAttribute("href")).toBe(false);
  });
});

describe("slugify", () => {
  it.each([
    ["Images and links", "images-and-links"],
    ["What's new?", "whats-new"],
    ["API: v2 (beta)", "api-v2-beta"],
    ["  Spaces  ", "spaces"],
  ])("%s → %s", (text, slug) => expect(slugify(text)).toBe(slug));
});
