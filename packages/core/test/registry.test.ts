import { describe, expect, it } from "vitest";
import {
  AdapterRegistry,
  type FrameworkAdapter,
  type ProjectSnapshot,
  Registry,
} from "../src/index.js";

/** Minimal adapter used to test the core without any real framework code. */
function fakeAdapter(id: string, dependency: string, confidence: number): FrameworkAdapter {
  return {
    id,
    displayName: id,
    detect(project: ProjectSnapshot) {
      const deps = (project.packageJson?.dependencies ?? {}) as Record<string, string>;
      const matched = dependency in deps;
      return { adapterId: id, matched, confidence: matched ? confidence : 0, reason: dependency };
    },
    async extract() {
      return { components: [], stories: [], diagnostics: [] };
    },
  };
}

describe("Registry", () => {
  it("rejects duplicate ids", () => {
    const registry = new Registry<{ id: string }>();
    registry.register({ id: "a" });
    expect(() => registry.register({ id: "a" })).toThrow(/Duplicate/);
  });

  it("throws a clear error for unknown ids", () => {
    expect(() => new Registry<{ id: string }>().get("missing")).toThrow(/missing/);
  });
});

describe("AdapterRegistry.detect", () => {
  it("returns null when no adapter matches", () => {
    const registry = new AdapterRegistry().register(fakeAdapter("react", "react", 0.9));
    expect(registry.detect({ files: [], packageJson: { dependencies: {} } })).toBeNull();
  });

  it("picks the matched adapter with the highest confidence", () => {
    const registry = new AdapterRegistry()
      .register(fakeAdapter("low", "shared", 0.3))
      .register(fakeAdapter("high", "shared", 0.8));
    const result = registry.detect({ files: [], packageJson: { dependencies: { shared: "1" } } });
    expect(result?.adapterId).toBe("high");
  });

  it("supports a new framework added later without changing the core", () => {
    // Extensibility check: a Vue-style adapter is registered alongside React
    // through the public API only. No core file is edited for it.
    const registry = new AdapterRegistry()
      .register(fakeAdapter("react", "react", 0.9))
      .register(fakeAdapter("vue", "vue", 0.9));

    const result = registry.detect({ files: [], packageJson: { dependencies: { vue: "3.4.0" } } });
    expect(result?.adapterId).toBe("vue");
    expect(registry.list().map((a) => a.id)).toEqual(["react", "vue"]);
  });
});
