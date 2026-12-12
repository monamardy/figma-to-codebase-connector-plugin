import { Registry } from "./registry.js";

/**
 * Which code to read. `location` identifies the source (for GitHub "owner/repo",
 * for a local CLI a folder name). `ref` is a branch, tag or commit.
 */
export interface SourceRef {
  location: string;
  ref: string;
}

export interface FileFilter {
  include: string[];
  exclude: string[];
  /** Files larger than this are skipped. */
  maxFileBytes: number;
}

export interface ConnectionCheck {
  ok: boolean;
  message: string;
}

/**
 * A code source (GitHub, local CLI, ...). Connectors are read-only by contract:
 * there is deliberately no write method.
 */
export interface CodeSourceConnector {
  readonly id: string;
  readonly kind: "remote" | "local";
  check(location: string): Promise<ConnectionCheck>;
  listBranches(location: string): Promise<string[]>;
  listFiles(ref: SourceRef, filter: FileFilter): Promise<string[]>;
  readFile(ref: SourceRef, path: string): Promise<string>;
}

export class ConnectorRegistry extends Registry<CodeSourceConnector> {}
