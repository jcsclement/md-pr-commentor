import { describe, expect, it } from "vitest";
import { parsePrUrl } from "./prUrl";

describe("parsePrUrl", () => {
  it.each([
    "https://github.com/octo/docs/pull/42",
    "https://github.com/octo/docs/pull/42/files",
    "  https://github.com/octo/docs/pull/42#discussion_r1 ",
  ])("accepts %s", (url) => {
    expect(parsePrUrl(url)).toEqual({ owner: "octo", repo: "docs", number: 42 });
  });

  it.each(["https://github.com/octo/docs/issues/42", "https://gitlab.com/o/r/pull/1", ""])("rejects %s", (url) => {
    expect(parsePrUrl(url)).toBeNull();
  });
});
