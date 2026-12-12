import { describe, expect, it } from "vitest";
import { CodeIndexSchema } from "@fcc/contracts";
import { buildCodeIndex } from "@fcc/code-analysis";
import { AdapterRegistry, analyzeCodebase, Secret } from "@fcc/core";
import { GitHubPatConnector, type HttpGet } from "@fcc/connector-github";
import { reactAdapter } from "@fcc/framework-react";
import { CODE_FILTER } from "../src/ui/GitHubPanel.js";

const SHA = "b".repeat(40);
const TOKEN = "github_pat_TEST_ONLY_panel_0123456789";
const FILES: Record<string, string> = {
  "package.json": JSON.stringify({ dependencies: { react: "18.3.1" } }),
  "src/Button.tsx":
    'export function Button({ label }: { label: string }) {\n  return <button>{label}</button>;\n}\n',
  "node_modules/x/index.tsx": "export const Nope = 1;\n",
};

/** A fake GitHub that serves one repository at one commit, read-only GET routes only. */
const http: HttpGet = async (url) => {
  const parsed = new URL(url);
  const path = parsed.pathname;
  const json = (body: unknown) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
  const text = (body: string) => ({ status: 200, ok: true, headers: { get: () => null }, json: async () => ({}), text: async () => body });
  if (path === "/repos/acme/ds/commits/main") return json({ sha: SHA });
  if (path === `/repos/acme/ds/git/trees/${SHA}`) {
    return json({
      truncated: false,
      tree: Object.keys(FILES).map((p) => ({ path: p, type: "blob", size: 100 })),
    });
  }
  if (path.startsWith("/repos/acme/ds/contents/")) {
    const file = decodeURIComponent(path.slice("/repos/acme/ds/contents/".length));
    const body = FILES[file];
    if (body === undefined) return { status: 404, ok: false, headers: { get: () => null }, json: async () => ({}), text: async () => "" };
    return text(body);
  }
  throw new Error(`unexpected request ${path}`);
};

describe("GitHub → CodeIndex path used by the plugin panel", () => {
  it("loads a React component from a repository and produces a valid CodeIndex", async () => {
    const connector = new GitHubPatConnector(new Secret(TOKEN), { http });
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeCodebase({
      connector,
      ref: { location: "acme/ds", ref: "main" },
      filter: CODE_FILTER,
      adapters,
    });
    const index = buildCodeIndex(result, { connectorId: "github", location: "acme/ds", ref: "main" });
    expect(() => CodeIndexSchema.parse(index)).not.toThrow();
    expect(index.components.map((c) => c.name)).toContain("Button");
    expect(index.components.some((c) => c.filePath.includes("node_modules"))).toBe(false);
    expect(JSON.stringify(index)).not.toContain(TOKEN);
  });
});
