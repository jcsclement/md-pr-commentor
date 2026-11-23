// Unit tests: resolving paths written in Markdown against the repository (WO-004, AC-3, AC-4).
import { describe, expect, it } from "vitest";
import { isAbsoluteUrl, resolveRepoPath } from "./paths";

describe("resolveRepoPath", () => {
  it.each([
    ["docs/guide.md", "images/flow.png", "docs/images/flow.png"],
    ["docs/guide.md", "./images/flow.png", "docs/images/flow.png"],
    ["docs/guide.md", "../README.md", "README.md"],
    ["docs/guide.md", "/assets/logo.png", "assets/logo.png"],
    ["README.md", "docs/guide.md#tasks", "docs/guide.md"],
    ["README.md", "docs/a%20b.md?plain=1", "docs/a b.md"],
    ["a/b/c.md", "../../x.md", "x.md"],
  ])("from %s, %s → %s", (file, ref, expected) => {
    expect(resolveRepoPath(file, ref)).toBe(expected);
  });

  it.each([
    ["README.md", "../outside.png"],
    ["docs/guide.md", "../../etc/passwd"],
    ["docs/guide.md", "https://example.com/x.png"],
    ["docs/guide.md", "//cdn.example.com/x.png"],
    ["docs/guide.md", ""],
    ["docs/guide.md", "#only-anchor"],
  ])("from %s, %s → null", (file, ref) => {
    expect(resolveRepoPath(file, ref)).toBeNull();
  });
});

describe("isAbsoluteUrl", () => {
  it.each(["https://a.b", "http://a", "mailto:x@y.z", "data:image/png;base64,AA", "//cdn.example.com/x"])(
    "%s is absolute",
    (ref) => expect(isAbsoluteUrl(ref)).toBe(true),
  );
  it.each(["images/a.png", "./a", "../a", "/a", "#x"])("%s is relative", (ref) =>
    expect(isAbsoluteUrl(ref)).toBe(false),
  );
});
