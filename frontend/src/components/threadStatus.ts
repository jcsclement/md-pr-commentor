// Status badge utilities for WO-008-2 (AC-4, AC-5).
import type { ThreadOut, ThreadStatusOut } from "../api";

/** Relative-time formatter. `now` defaults to `Date.now()`; inject for testing. */
export function formatRelativeTime(iso: string, now = Date.now()): string {
  const ms = now - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export type BadgeKind = "open" | "resolved" | "outdated";

export interface ThreadBadge {
  kind: BadgeKind;
  label: string;
}

/** Returns the status badges to display for a thread card. */
export function statusBadges(
  status: ThreadStatusOut | null | undefined,
  threadOutdated: boolean,
): ThreadBadge[] {
  if (status == null) {
    return threadOutdated ? [{ kind: "outdated", label: "Outdated" }] : [];
  }
  const badges: ThreadBadge[] = [
    { kind: status.resolved ? "resolved" : "open", label: status.resolved ? "Resolved" : "Open" },
  ];
  if (status.outdated || threadOutdated) badges.push({ kind: "outdated", label: "Outdated" });
  return badges;
}

/** Summary counts for the status filter bar (AC-5). */
export function summaryCounts(
  threads: readonly ThreadOut[],
): { open: number; resolved: number; outdated: number } {
  return {
    open: threads.filter((t) => t.status?.resolved !== true).length,
    resolved: threads.filter((t) => t.status?.resolved === true).length,
    outdated: threads.filter((t) => t.outdated).length,
  };
}

/** Applies a status filter to the thread list; null means no filter (all threads returned). */
export function applyFilter(
  threads: readonly ThreadOut[],
  filter: "open" | "resolved" | "outdated" | null,
): ThreadOut[] {
  if (filter === null) return [...threads];
  if (filter === "open") return threads.filter((t) => t.status?.resolved !== true);
  if (filter === "resolved") return threads.filter((t) => t.status?.resolved === true);
  return threads.filter((t) => t.outdated);
}
