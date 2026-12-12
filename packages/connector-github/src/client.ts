import { Secret } from "@fcc/core";

export const API_BASE = "https://api.github.com";
const API_VERSION = "2022-11-28";

export type GitHubErrorCode =
  | "invalid_input"
  | "auth"
  | "forbidden"
  | "not_found"
  | "rate_limit"
  | "network"
  | "too_large"
  | "unexpected";

/**
 * Errors carry a fixed, human-readable message. They never include the token,
 * the response body, or the raw error from fetch.
 */
export class GitHubError extends Error {
  readonly code: GitHubErrorCode;
  readonly status: number | undefined;

  constructor(code: GitHubErrorCode, message: string, status?: number) {
    super(message);
    this.name = "GitHubError";
    this.code = code;
    this.status = status;
  }
}

export interface HttpResponse {
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
  text(): Promise<string>;
}

/** The only HTTP operation the connector needs. GET only, by design. */
export type HttpGet = (url: string, headers: Record<string, string>) => Promise<HttpResponse>;

export const defaultHttpGet: HttpGet = (url, headers) => fetch(url, { method: "GET", headers });

export interface RepoLocation {
  owner: string;
  repo: string;
}

const LOCATION_RE = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/;

export function parseLocation(location: string): RepoLocation {
  const match = LOCATION_RE.exec(location.trim());
  const owner = match?.[1];
  const repo = match?.[2];
  if (!owner || !repo || owner === "." || owner === ".." || repo === "." || repo === "..") {
    throw new GitHubError("invalid_input", 'The repository must be written as "owner/repo".');
  }
  return { owner, repo };
}

/** Branch, tag or commit name. Rejects whitespace, control characters and "..". */
export function assertRef(ref: string): void {
  // eslint-disable-next-line no-control-regex
  if (ref.length === 0 || /[\s\u0000-\u001f\u007f]/.test(ref) || ref.includes("..") || ref.startsWith("-")) {
    throw new GitHubError("invalid_input", "The branch or ref name is not valid.");
  }
}

/** Repository-relative file path. Rejects absolute paths, backslashes and "." or ".." segments. */
export function assertRepoPath(path: string): void {
  const segments = path.split("/");
  const bad =
    path.length === 0 ||
    path.startsWith("/") ||
    path.includes("\\") ||
    segments.some((s) => s === "" || s === "." || s === "..");
  if (bad) throw new GitHubError("invalid_input", "The file path is not valid.");
}

export function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

/** Maps an HTTP response that is not OK to a GitHubError with a safe message. */
export function errorForStatus(res: HttpResponse): GitHubError {
  const status = res.status;
  if (status === 401) {
    return new GitHubError("auth", "GitHub rejected the token (401). Check that it is valid and not expired.", status);
  }
  if (status === 404) {
    return new GitHubError(
      "not_found",
      "GitHub could not find the repository, branch or file, or the token cannot see it (404).",
      status,
    );
  }
  if (status === 429 || (status === 403 && res.headers.get("x-ratelimit-remaining") === "0")) {
    return new GitHubError("rate_limit", "GitHub rate limit reached. Try again later.", status);
  }
  if (status === 403) {
    return new GitHubError("forbidden", "The token does not have read access to this repository (403).", status);
  }
  return new GitHubError("unexpected", `GitHub returned an unexpected status (${status}).`, status);
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new GitHubError("unexpected", "GitHub returned a response in an unexpected shape.");
  }
  return value as Record<string, unknown>;
}

/**
 * Read-only GitHub REST client. The token is revealed only when a request header
 * is built, and nothing is logged.
 */
export class GitHubClient {
  readonly #token: Secret;
  readonly #http: HttpGet;

  constructor(token: Secret, http: HttpGet = defaultHttpGet) {
    this.#token = token;
    this.#http = http;
  }

  async getJson(path: string): Promise<unknown> {
    const res = await this.#send(path, "application/vnd.github+json");
    return res.json();
  }

  async getText(path: string): Promise<string> {
    const res = await this.#send(path, "application/vnd.github.raw");
    return res.text();
  }

  /** Returns the response for a successful request, or throws a GitHubError. */
  async #send(path: string, accept: string): Promise<HttpResponse> {
    let res: HttpResponse;
    try {
      res = await this.#http(`${API_BASE}${path}`, {
        Accept: accept,
        "X-GitHub-Api-Version": API_VERSION,
        Authorization: `Bearer ${this.#token.reveal()}`,
      });
    } catch {
      throw new GitHubError("network", "Could not reach api.github.com. Check the network connection.");
    }
    if (!res.ok) throw errorForStatus(res);
    return res;
  }
}
