import { describe, expect, it } from "vitest";
import type { ProjectSnapshot } from "@fcc/core";
import { reactAdapter } from "../src/index.js";

const snapshot = (packageJson?: Record<string, unknown>): ProjectSnapshot => ({
  files: [],
  packageJson,
});

describe("reactAdapter.detect", () => {
  it("matches a project with react in dependencies", () => {
    const result = reactAdapter.detect(snapshot({ dependencies: { react: "18.3.0" } }));
    expect(result.matched).toBe(true);
    expect(result.version).toBe("18.3.0");
  });

  it("matches react declared in devDependencies", () => {
    const result = reactAdapter.detect(snapshot({ devDependencies: { react: "^19.0.0" } }));
    expect(result.matched).toBe(true);
  });

  it("does not match a project without react", () => {
    const result = reactAdapter.detect(snapshot({ dependencies: { vue: "3.4.0" } }));
    expect(result.matched).toBe(false);
    expect(result.confidence).toBe(0);
  });

  it("does not match when there is no package.json", () => {
    expect(reactAdapter.detect(snapshot()).matched).toBe(false);
  });
});

describe("reactAdapter.extract", () => {
  it("returns an empty extraction for a project with no source files", async () => {
    const result = await reactAdapter.extract(snapshot({ dependencies: { react: "18.3.0" } }));
    expect(result).toEqual({ components: [], stories: [], diagnostics: [] });
  });
});
