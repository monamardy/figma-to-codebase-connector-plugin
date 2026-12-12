import type { CodeSourceConnector, ConnectionCheck, FileFilter, SourceRef } from "@fcc/core";
import { Secret } from "@fcc/core";
import {
  GitHubClient,
  GitHubError,
  asRecord,
  assertRef,
  assertRepoPath,
  encodePath,
  parseLocation,
  type HttpGet,
  type RepoLocation,
} from "./client.js";
import { globMatches } from "./glob.js";

export { GitHubError, parseLocation } from "./client.js";
export type { GitHubErrorCode, HttpGet, HttpResponse, RepoLocation } from "./client.js";
export { globMatches, globToRegExp } from "./glob.js";

const PAGE_SIZE = 100;
const MAX_PAGES = 20;
/** Upper bound on files read for one analysis. Narrow the include globs if reached. */
export const MAX_SELECTED_FILES = 2000;

const SHA_RE = /^[0-9a-f]{40}$/;

export interface GitHubConnectorOptions {
  /** Replaces the network call. Used by tests; the default is fetch. */
  http?: HttpGet;
}

/** Turns any thrown value into a message that is safe to show. */
function describeError(error: unknown): string {
  if (error instanceof GitHubError) return error.message;
  return "Unexpected error while contacting GitHub.";
}

/**
 * Read-only GitHub connector authenticated with a fine-grained Personal Access Token.
 *
 * Only GET requests are made. The token is held as a Secret and never appears in
 * JSON, string conversion, inspection, or any error message this class produces.
 */
export class GitHubPatConnector implements CodeSourceConnector {
  readonly id = "github";
  readonly kind = "remote" as const;
  readonly #client: GitHubClient;
  /** Resolved commit SHA per "owner/repo@ref", so one analysis reads one consistent commit. */
  readonly #commits = new Map<string, Promise<string>>();

  constructor(token: Secret, options: GitHubConnectorOptions = {}) {
    this.#client = new GitHubClient(token, options.http);
  }

  toJSON(): { id: string; kind: string; token: string } {
    return { id: this.id, kind: this.kind, token: "[REDACTED]" };
  }

  async check(location: string): Promise<ConnectionCheck> {
    try {
      const { owner, repo } = parseLocation(location);
      const data = asRecord(await this.#client.getJson(`/repos/${owner}/${repo}`));
      const permissions = data.permissions;
      if (typeof permissions === "object" && permissions !== null && (permissions as { pull?: unknown }).pull === false) {
        return { ok: false, message: `The token can see ${owner}/${repo} but has no read permission.` };
      }
      const branch = typeof data.default_branch === "string" ? data.default_branch : "unknown";
      return { ok: true, message: `Connected to ${owner}/${repo} (default branch: ${branch}).` };
    } catch (error) {
      return { ok: false, message: describeError(error) };
    }
  }

  async listBranches(location: string): Promise<string[]> {
    const { owner, repo } = parseLocation(location);
    const names: string[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const data = await this.#client.getJson(
        `/repos/${owner}/${repo}/branches?per_page=${PAGE_SIZE}&page=${page}`,
      );
      if (!Array.isArray(data)) {
        throw new GitHubError("unexpected", "GitHub returned a response in an unexpected shape.");
      }
      for (const item of data) {
        const name = asRecord(item).name;
        if (typeof name === "string") names.push(name);
      }
      if (data.length < PAGE_SIZE) break;
    }
    return names.sort();
  }

  async listFiles(ref: SourceRef, filter: FileFilter): Promise<string[]> {
    const { owner, repo } = parseLocation(ref.location);
    const sha = await this.#resolveCommit(ref);
    const tree = asRecord(await this.#client.getJson(`/repos/${owner}/${repo}/git/trees/${sha}?recursive=1`));
    if (tree.truncated === true) {
      throw new GitHubError(
        "too_large",
        "GitHub could not list the whole repository tree. Narrow the scope or the include patterns.",
      );
    }
    const entries = Array.isArray(tree.tree) ? tree.tree : [];
    const paths: string[] = [];
    for (const entry of entries) {
      const item = asRecord(entry);
      if (item.type !== "blob" || typeof item.path !== "string") continue;
      if (!isSelected(item.path, filter)) continue;
      if (typeof item.size === "number" && item.size > filter.maxFileBytes) continue;
      paths.push(item.path);
    }
    if (paths.length > MAX_SELECTED_FILES) {
      throw new GitHubError(
        "too_large",
        `${paths.length} files match the include patterns (limit ${MAX_SELECTED_FILES}). Narrow the include patterns.`,
      );
    }
    return paths.sort();
  }

  async readFile(ref: SourceRef, path: string): Promise<string> {
    assertRepoPath(path);
    const { owner, repo } = parseLocation(ref.location);
    const sha = await this.#resolveCommit(ref);
    return this.#client.getText(`/repos/${owner}/${repo}/contents/${encodePath(path)}?ref=${sha}`);
  }

  #resolveCommit(ref: SourceRef): Promise<string> {
    const key = `${ref.location}@${ref.ref}`;
    const cached = this.#commits.get(key);
    if (cached) return cached;
    const pending = this.#fetchCommit(ref).catch((error: unknown) => {
      this.#commits.delete(key); // Do not cache failures.
      throw error;
    });
    this.#commits.set(key, pending);
    return pending;
  }

  async #fetchCommit(ref: SourceRef): Promise<string> {
    const { owner, repo }: RepoLocation = parseLocation(ref.location);
    assertRef(ref.ref);
    const data = asRecord(
      await this.#client.getJson(`/repos/${owner}/${repo}/commits/${encodePath(ref.ref)}`),
    );
    if (typeof data.sha !== "string" || !SHA_RE.test(data.sha)) {
      throw new GitHubError("unexpected", "GitHub did not return a commit for this ref.");
    }
    return data.sha;
  }
}

/** Include patterns are required to match (empty list = everything); exclude patterns always win. */
export function isSelected(path: string, filter: FileFilter): boolean {
  const included = filter.include.length === 0 || filter.include.some((g) => globMatches(g, path));
  if (!included) return false;
  return !filter.exclude.some((g) => globMatches(g, path));
}
