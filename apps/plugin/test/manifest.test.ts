import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const manifest = JSON.parse(
  readFileSync(resolve(here, "../manifest.json"), "utf8"),
) as {
  documentAccess?: string;
  networkAccess?: { allowedDomains?: string[]; reasoning?: string };
  editorType?: string[];
};

describe("plugin manifest", () => {
  it("uses dynamic page loading so the whole file is never loaded by default", () => {
    expect(manifest.documentAccess).toBe("dynamic-page");
  });

  it("declares only the GitHub API as a network destination", () => {
    expect(manifest.networkAccess?.allowedDomains).toEqual(["https://api.github.com"]);
  });

  it("never allows wildcard network access", () => {
    expect(manifest.networkAccess?.allowedDomains).not.toContain("*");
  });

  it("explains the network access to reviewers", () => {
    expect(manifest.networkAccess?.reasoning?.length ?? 0).toBeGreaterThan(20);
  });

  it("targets Figma", () => {
    expect(manifest.editorType).toEqual(["figma"]);
  });
});
