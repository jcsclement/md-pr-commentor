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
  getPr: (url: string) => request<PrOut>(`/api/prs?url=${encodeURIComponent(url)}`),
  getFile: (owner: string, repo: string, number: number, path: string) =>
    request<FileOut>(
      `/api/prs/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${number}/file?path=${encodeURIComponent(path)}`,
    ),
};
