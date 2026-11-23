// Thread grouping and anchor-range utilities (WO-006, AC-4, AC-5).
import type { ThreadOut } from "../api";

export interface ThreadGroup {
  fileLevel: ThreadOut[];
  active: ThreadOut[];
  outdated: ThreadOut[];
}

/** Returns the document line range a thread covers, or null for file-level / outdated threads. */
export function threadRange(t: ThreadOut): { start: number; end: number } | null {
  if (t.subject_type === "file" || t.outdated || t.line === null) return null;
  return { start: t.start_line ?? t.line, end: t.line };
}

/** Splits a pre-sorted thread list into the three display groups. */
export function groupThreads(threads: readonly ThreadOut[]): ThreadGroup {
  return {
    fileLevel: threads.filter((t) => t.subject_type === "file"),
    active: threads.filter((t) => t.subject_type === "line" && !t.outdated),
    outdated: threads.filter((t) => t.subject_type === "line" && t.outdated),
  };
}
