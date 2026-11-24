// @vitest-environment jsdom
// Unit tests for the mermaid renderer (WO-011 AC-2). DOMPurify needs a DOM, hence jsdom.
// The real mermaid library is never loaded — a fake renderer is injected for all tests.
import { afterEach, describe, expect, it } from "vitest";
import { renderMermaid, setMermaidRenderer } from "./mermaid";

afterEach(() => {
  setMermaidRenderer(null);
});

describe("renderMermaid — fake renderer (AC-2)", () => {
  it("calls the injected renderer with the diagram id and source", async () => {
    const calls: Array<[string, string]> = [];
    setMermaidRenderer((id, src) => {
      calls.push([id, src]);
      return Promise.resolve("<svg><text>ok</text></svg>");
    });
    await renderMermaid("my-id", "flowchart LR\nA --> B");
    expect(calls).toEqual([["my-id", "flowchart LR\nA --> B"]]);
  });

  it("returns sanitised SVG from the injected renderer", async () => {
    setMermaidRenderer(() => Promise.resolve("<svg><text>hello</text></svg>"));
    const result = await renderMermaid("d1", "");
    expect(result).toContain("<text");
    expect(result).toContain("hello");
  });

  it("propagates a rejection from the injected renderer", async () => {
    setMermaidRenderer(() => Promise.reject(new Error("parse error")));
    await expect(renderMermaid("d1", "broken")).rejects.toThrow("parse error");
  });
});

describe("renderMermaid — DOMPurify sanitisation (AC-2)", () => {
  it("strips <script> tags from SVG output", async () => {
    setMermaidRenderer(() =>
      Promise.resolve('<svg><script>alert(1)</script><text>safe</text></svg>'),
    );
    const result = await renderMermaid("d1", "");
    expect(result).not.toContain("<script");
    expect(result).not.toContain("alert(1)");
    expect(result).toContain("safe");
  });

  it("strips <foreignObject> from SVG output", async () => {
    setMermaidRenderer(() =>
      Promise.resolve('<svg><foreignObject><div onclick="bad()">evil</div></foreignObject><text>ok</text></svg>'),
    );
    const result = await renderMermaid("d1", "");
    expect(result).not.toMatch(/foreignObject/i);
    expect(result).not.toContain("onclick");
    expect(result).not.toContain("evil");
  });

  it("strips onerror handlers from SVG elements", async () => {
    setMermaidRenderer(() =>
      Promise.resolve('<svg><image onerror="alert(2)" href="x.png"/><text>fine</text></svg>'),
    );
    const result = await renderMermaid("d1", "");
    expect(result).not.toMatch(/onerror/i);
    expect(result).toContain("fine");
  });

  it("strips onload handlers", async () => {
    setMermaidRenderer(() =>
      Promise.resolve('<svg onload="alert(3)"><text>safe</text></svg>'),
    );
    const result = await renderMermaid("d1", "");
    expect(result).not.toMatch(/onload/i);
  });
});
