import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { ProjectSnapshot, SourceFile } from "@fcc/core";

const here = dirname(fileURLToPath(import.meta.url));

/** Absolute path of the synthetic React project used as the M2 validation fixture. */
export const SYNTHETIC_APP = resolve(here, "../../../fixtures/synthetic-react-app");

/** Reads a directory into a ProjectSnapshot, the same shape a connector would produce. */
export function snapshotFromDirectory(root: string): ProjectSnapshot {
  const files: SourceFile[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.push({ path: relative(root, full).split("\\").join("/"), content: readFileSync(full, "utf8") });
    }
  };
  walk(root);
  files.sort((a, b) => a.path.localeCompare(b.path));
  const pkg = files.find((f) => f.path === "package.json");
  return { files, packageJson: pkg ? (JSON.parse(pkg.content) as Record<string, unknown>) : undefined };
}

/** Builds a one-file snapshot, for focused pattern tests. */
export function snapshotOf(path: string, content: string, packageJson?: Record<string, unknown>): ProjectSnapshot {
  return { files: [{ path, content }], packageJson };
}
