// Typed client for the backend. Every request carries a correlation id (X-Request-ID) for observability.

export interface Health {
  status: string;
  version: string;
  provider: string;
  token_configured: boolean;
}

export interface ChangedFileOut {
  path: string;
  previous_path: string | null;
  status: string;
  additions: number;
  deletions: number;
  comment_count: number;
}

export interface PrOut {
  number: number;
  title: string;
  state: string;
  author: string;
  base_sha: string;
  head_sha: string;
  html_url: string;
  markdown_files: ChangedFileOut[];
  truncated: boolean;
}

export interface FileOut {
  path: string;
  sha: string;
  text: string;
  changed_lines: number[];
  commentable_lines: number[];
  has_patch: boolean;
}

export interface CommentIn {
  path: string;
  start_line: number;
  end_line: number;
  quote: string;
  kind: "text" | "image";
  body: string;
  head_sha: string;
  /** 1-based inclusive start column in Unicode code points (WO-009). */
  start_col?: number;
  /** 1-based exclusive end column in Unicode code points (WO-009). */
  end_col?: number;
}

export interface CommentOut {
  /** WO-009: exact words, when the selection had columns. */
  range?: WordRangeOut | null;
  id: number;
  author: string;
  body: string;
  created_at: string;
  html_url: string;
  path: string;
  start_line: number | null;
  line: number | null;
  subject_type: "line" | "file";
  requested_start: number;
  requested_end: number;
  anchor_label: string;
  clamped: boolean;
  quote: string;
  kind: "text" | "image";
}

export interface WordRangeOut {
  start: [number, number];
  end: [number, number];
}

export interface ReplyOut {
  id: number;
  author: string;
  author_avatar_url: string;
  body: string;
  created_at: string;
  updated_at: string;
  html_url: string;
  is_own: boolean;
  range?: WordRangeOut | null;
}

export interface ThreadStatusOut {
  resolved: boolean;
  outdated: boolean;
  replies: number;
  last_activity: string | null;
}

export interface ThreadOut {
  id: number;
  path: string;
  subject_type: "line" | "file";
  start_line: number | null;
  line: number | null;
  original_line: number | null;
  outdated: boolean;
  author: string;
  author_avatar_url: string;
  body: string;
  created_at: string;
  updated_at: string;
  html_url: string;
  is_own: boolean;
  replies: ReplyOut[];
  status?: ThreadStatusOut | null;
  range?: WordRangeOut | null;
}

export interface ThreadsResponse {
  threads: ThreadOut[];
  status_unavailable: string | null;
}

export interface MeOut {
  login: string;
  name: string;
  avatar_url: string;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function newRequestId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Request-ID", newRequestId());
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const err = body?.error ?? { code: "http_error", message: `${res.status} ${res.statusText}` };
    throw new ApiError(res.status, err.code, err.message);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export const api = {
  health: () => request<Health>("/api/health"),
  me: () => request<MeOut>("/api/auth/me"),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  getPr: (url: string) => request<PrOut>(`/api/prs?url=${encodeURIComponent(url)}`),
  createComment: (owner: string, repo: string, number: number, comment: CommentIn) =>
    request<CommentOut>(`/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/comments`, {
      method: "POST",
      body: JSON.stringify(comment),
    }),
  getFile: (owner: string, repo: string, number: number, path: string) =>
    request<FileOut>(
      `/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/file?path=${encodeURIComponent(path)}`,
    ),
  replyToThread: (owner: string, repo: string, number: number, threadId: number, body: string) =>
    request<ReplyOut>(
      `/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/comments/${threadId}/replies`,
      { method: "POST", body: JSON.stringify({ body }) },
    ),
  editComment: (owner: string, repo: string, number: number, commentId: number, body: string, range?: WordRangeOut | null) =>
    request<ReplyOut>(`/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/comments/${commentId}`, {
      method: "PATCH",
      body: JSON.stringify(range != null ? { body, range } : { body }),
    }),
  deleteComment: (owner: string, repo: string, number: number, commentId: number) =>
    request<void>(`/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/comments/${commentId}`, {
      method: "DELETE",
    }),
  getThreads: (owner: string, repo: string, number: number, path: string) =>
    request<ThreadsResponse>(
      `/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/comments?path=${encodeURIComponent(path)}`,
    ),
};
