import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CodeIndexSchema } from "@fcc/contracts";
import { AdapterRegistry, analyzeSnapshot, type ProjectSnapshot } from "@fcc/core";
import { reactAdapter } from "@fcc/framework-react";
import { buildCodeIndex } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../../fixtures/synthetic-react-app");

function readProject(root: string): ProjectSnapshot {
  const files: { path: string; content: string }[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.push({ path: relative(root, full).split("\\").join("/"), content: readFileSync(full, "utf8") });
    }
  };
  walk(root);
  const pkg = files.find((f) => f.path === "package.json");
  return { files, packageJson: pkg ? (JSON.parse(pkg.content) as Record<string, unknown>) : undefined };
}

describe("buildCodeIndex over the synthetic React project", () => {
  it("produces a CodeIndex that passes the shared contract", async () => {
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot(readProject(FIXTURE), adapters);
    const index = buildCodeIndex(result, { connectorId: "local-fixture", location: "synthetic-react-app", ref: "working-tree" });

    expect(CodeIndexSchema.safeParse(index).success).toBe(true);
    expect(index.framework).toMatchObject({ adapterId: "react", version: "18.3.1" });
    expect(index.filesScanned).toBeGreaterThan(10);
  });

  it("includes tokens from CSS, JSON and TS token files", async () => {
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot(readProject(FIXTURE), adapters);
    const index = buildCodeIndex(result, { connectorId: "local-fixture", location: "x", ref: "y" });

    const names = index.tokens.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(["color-brand", "radius.md", "color.brand"]));
  });

  it("reports an 'unknown' framework with no components when no adapter matches", async () => {
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot({ files: [{ path: "a.css", content: ":root{--x:1px}" }] }, adapters);
    const index = buildCodeIndex(result, { connectorId: "local-fixture", location: "x", ref: "y" });

    expect(index.framework).toMatchObject({ adapterId: "none", name: "Unknown", confidence: 0 });
    expect(index.components).toEqual([]);
    expect(index.tokens.map((t) => t.name)).toEqual(["x"]);
  });

  it("never puts file contents or credentials into the index", async () => {
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot(readProject(FIXTURE), adapters);
    const json = JSON.stringify(buildCodeIndex(result, { connectorId: "c", location: "l", ref: "r" }));
    expect(json).not.toContain("export function Button");
    expect(json).not.toMatch(/github_pat_|ghp_/);
  });
});
