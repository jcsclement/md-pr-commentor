// Resolving paths written inside a Markdown file against the repository (WO-004). Pure functions.

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/** True for URLs with a scheme (https:, mailto:, data:) or protocol-relative URLs (//host). */
export function isAbsoluteUrl(ref: string): boolean {
  return SCHEME.test(ref) || ref.startsWith("//");
}

/**
 * The repository path that `ref` points to from the file at `filePath`, like GitHub resolves it:
 * relative to the file's folder, or to the repository root when it starts with "/". Query and fragment are dropped,
 * percent-escapes are decoded. Returns null for absolute URLs, empty refs, and paths that climb above the root.
 */
export function resolveRepoPath(filePath: string, ref: string): string | null {
  if (!ref || isAbsoluteUrl(ref)) return null;
  const bare = ref.split("#")[0].split("?")[0];
  if (!bare) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(bare);
  } catch {
    decoded = bare;
  }
  const parts = decoded.startsWith("/") ? [] : filePath.split("/").slice(0, -1);
  for (const segment of decoded.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.length ? parts.join("/") : null;
}
