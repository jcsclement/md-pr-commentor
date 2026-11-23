// Unit tests: thread utilities for the right pane (WO-006, AC-4, AC-5).
import { describe, expect, it } from "vitest";
import type { ThreadOut } from "../api";
import { groupThreads, threadRange } from "./threadUtils";

function makeThread(overrides: Partial<ThreadOut>): ThreadOut {
  return {
    id: 1,
    path: "README.md",
    subject_type: "line",
    start_line: null,
    line: 3,
    original_line: 3,
    outdated: false,
    author: "alice",
    author_avatar_url: "https://avatars.githubusercontent.com/u/1",
    body: "A comment.",
    created_at: "2026-11-20T09:00:00Z",
    updated_at: "2026-11-20T09:00:00Z",
    html_url: "https://github.com/octo/handbook/pull/7#discussion_r1",
    is_own: false,
    replies: [],
    ...overrides,
  };
}

describe("threadRange (AC-4: anchor → block mapping)", () => {
  it("active single-line thread → start equals end equals line", () => {
    const t = makeThread({ subject_type: "line", start_line: null, line: 5, outdated: false });
    expect(threadRange(t)).toEqual({ start: 5, end: 5 });
  });

  it("active multi-line thread → uses start_line as start and line as end", () => {
    const t = makeThread({ subject_type: "line", start_line: 2, line: 5, outdated: false });
    expect(threadRange(t)).toEqual({ start: 2, end: 5 });
  });

  it("file-level thread → no range (null)", () => {
    const t = makeThread({ subject_type: "file", start_line: null, line: null });
    expect(threadRange(t)).toBeNull();
  });

  it("outdated thread → no range even if original_line is set", () => {
    const t = makeThread({ subject_type: "line", line: null, original_line: 3, outdated: true });
    expect(threadRange(t)).toBeNull();
  });

  it("active thread with line null → no range", () => {
    const t = makeThread({ subject_type: "line", line: null, outdated: false });
    expect(threadRange(t)).toBeNull();
  });
});

describe("groupThreads (AC-4: document-order grouping)", () => {
  it("separates file-level, active line, and outdated threads into their groups", () => {
    const fileThread = makeThread({ id: 10, subject_type: "file", line: null });
    const activeThread = makeThread({ id: 20, subject_type: "line", line: 3, outdated: false });
    const outdatedThread = makeThread({ id: 30, subject_type: "line", line: null, original_line: 2, outdated: true });

    const { fileLevel, active, outdated } = groupThreads([activeThread, outdatedThread, fileThread]);

    expect(fileLevel).toEqual([fileThread]);
    expect(active).toEqual([activeThread]);
    expect(outdated).toEqual([outdatedThread]);
  });

  it("empty input returns all empty groups", () => {
    const { fileLevel, active, outdated } = groupThreads([]);
    expect(fileLevel).toHaveLength(0);
    expect(active).toHaveLength(0);
    expect(outdated).toHaveLength(0);
  });

  it("multi-line active thread (start_line set) goes into active group, not outdated", () => {
    const t = makeThread({ id: 1, subject_type: "line", start_line: 1, line: 3, outdated: false });
    const { active, outdated } = groupThreads([t]);
    expect(active).toHaveLength(1);
    expect(outdated).toHaveLength(0);
  });

  it("preserves the original order of threads within each group", () => {
    const t1 = makeThread({ id: 1, line: 10 });
    const t2 = makeThread({ id: 2, line: 5 });
    const t3 = makeThread({ id: 3, line: 15 });
    const { active } = groupThreads([t1, t2, t3]);
    expect(active.map((t) => t.id)).toEqual([1, 2, 3]);
  });
});
