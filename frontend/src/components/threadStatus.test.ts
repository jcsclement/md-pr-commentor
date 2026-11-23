// Unit tests: status badge utilities (WO-008-2, AC-4, AC-5).
import { describe, expect, it } from "vitest";
import type { ThreadOut } from "../api";
import { applyFilter, formatRelativeTime, statusBadges, summaryCounts } from "./threadStatus";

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
    author_avatar_url: "",
    body: "A comment.",
    created_at: "2026-11-20T09:00:00Z",
    updated_at: "2026-11-20T09:00:00Z",
    html_url: "https://github.com/octo/handbook/pull/7#discussion_r1",
    is_own: false,
    replies: [],
    status: undefined,
    ...overrides,
  };
}

describe("formatRelativeTime (AC-4: injected clock)", () => {
  const base = new Date("2026-11-20T12:00:00Z").getTime();

  it("returns 'just now' for < 1 minute ago", () => {
    const iso = new Date(base - 30_000).toISOString();
    expect(formatRelativeTime(iso, base)).toBe("just now");
  });

  it("returns 'Nm ago' for < 1 hour ago", () => {
    const iso = new Date(base - 5 * 60_000).toISOString();
    expect(formatRelativeTime(iso, base)).toBe("5m ago");
  });

  it("returns 'Nh ago' for < 24 hours ago", () => {
    const iso = new Date(base - 2 * 3_600_000).toISOString();
    expect(formatRelativeTime(iso, base)).toBe("2h ago");
  });

  it("returns 'Nd ago' for ≥ 24 hours ago", () => {
    const iso = new Date(base - 3 * 86_400_000).toISOString();
    expect(formatRelativeTime(iso, base)).toBe("3d ago");
  });
});

describe("statusBadges (AC-4: badge mapping)", () => {
  it("returns Open badge for unresolved thread with status", () => {
    const badges = statusBadges(
      { resolved: false, outdated: false, replies: 0, last_activity: null },
      false,
    );
    expect(badges).toEqual([{ kind: "open", label: "Open" }]);
  });

  it("returns Resolved badge for resolved thread", () => {
    const badges = statusBadges(
      { resolved: true, outdated: false, replies: 0, last_activity: null },
      false,
    );
    expect(badges).toEqual([{ kind: "resolved", label: "Resolved" }]);
  });

  it("returns Open + Outdated badges for unresolved outdated thread", () => {
    const badges = statusBadges(
      { resolved: false, outdated: true, replies: 0, last_activity: null },
      true,
    );
    expect(badges).toHaveLength(2);
    expect(badges[0]).toEqual({ kind: "open", label: "Open" });
    expect(badges[1]).toEqual({ kind: "outdated", label: "Outdated" });
  });

  it("returns Resolved + Outdated badges for resolved outdated thread", () => {
    const badges = statusBadges(
      { resolved: true, outdated: true, replies: 0, last_activity: null },
      true,
    );
    expect(badges).toHaveLength(2);
    expect(badges[0]).toEqual({ kind: "resolved", label: "Resolved" });
    expect(badges[1]).toEqual({ kind: "outdated", label: "Outdated" });
  });

  it("returns Outdated badge when no status but thread has outdated REST flag", () => {
    const badges = statusBadges(null, true);
    expect(badges).toEqual([{ kind: "outdated", label: "Outdated" }]);
  });

  it("returns empty array when no status and not outdated", () => {
    const badges = statusBadges(null, false);
    expect(badges).toEqual([]);
  });
});

describe("summaryCounts (AC-5: summary line counts)", () => {
  it("counts open, resolved, and outdated threads from fixture-like data", () => {
    const threads = [
      makeThread({ id: 1, status: { resolved: false, outdated: false, replies: 1, last_activity: "2026-11-20T09:30:00Z" } }),
      makeThread({ id: 3, status: { resolved: true, outdated: false, replies: 0, last_activity: "2026-11-20T10:00:00Z" } }),
      makeThread({ id: 4, subject_type: "file", line: null, status: { resolved: false, outdated: false, replies: 0, last_activity: null } }),
      makeThread({ id: 5, outdated: true, status: { resolved: false, outdated: true, replies: 0, last_activity: null } }),
    ];
    const counts = summaryCounts(threads);
    expect(counts.open).toBe(3);
    expect(counts.resolved).toBe(1);
    expect(counts.outdated).toBe(1);
  });

  it("treats threads without status as open", () => {
    const threads = [makeThread({ id: 1, status: undefined })];
    expect(summaryCounts(threads)).toEqual({ open: 1, resolved: 0, outdated: 0 });
  });

  it("returns all zero for empty thread list", () => {
    expect(summaryCounts([])).toEqual({ open: 0, resolved: 0, outdated: 0 });
  });
});

describe("applyFilter (AC-5: filter behavior)", () => {
  const openThread = makeThread({
    id: 1,
    status: { resolved: false, outdated: false, replies: 0, last_activity: null },
  });
  const resolvedThread = makeThread({
    id: 2,
    status: { resolved: true, outdated: false, replies: 0, last_activity: null },
  });
  const outdatedThread = makeThread({
    id: 3,
    outdated: true,
    status: { resolved: false, outdated: true, replies: 0, last_activity: null },
  });
  const all = [openThread, resolvedThread, outdatedThread];

  it("null filter returns all threads", () => {
    expect(applyFilter(all, null)).toHaveLength(3);
  });

  it("'open' filter returns only unresolved threads", () => {
    const result = applyFilter(all, "open");
    expect(result.map((t) => t.id)).toEqual([1, 3]);
  });

  it("'resolved' filter returns only resolved threads", () => {
    const result = applyFilter(all, "resolved");
    expect(result.map((t) => t.id)).toEqual([2]);
  });

  it("'outdated' filter returns only outdated threads", () => {
    const result = applyFilter(all, "outdated");
    expect(result.map((t) => t.id)).toEqual([3]);
  });

  it("applying the same filter twice returns the same result (idempotent)", () => {
    const r1 = applyFilter(all, "open");
    const r2 = applyFilter(all, "open");
    expect(r1.map((t) => t.id)).toEqual(r2.map((t) => t.id));
  });
});
