import { describe, expect, it } from "vitest";
import type { CodeComponent } from "@fcc/contracts";
import {
  AdapterRegistry,
  analyzeCodebase,
  loadProjectSnapshot,
  type CodeSourceConnector,
  type FileFilter,
  type FrameworkAdapter,
  type FrameworkExtraction,
  type SourceRef,
} from "../src/index.js";

const filter: FileFilter = { include: ["**/*"], exclude: [], maxFileBytes: 1_000_000 };
const ref: SourceRef = { location: "acme/ds", ref: "main" };

/** In-memory connector: proves the pipeline works for any connector, not only GitHub. */
function memoryConnector(files: Record<string, string>): CodeSourceConnector {
  return {
    id: "memory",
    kind: "local",
    async check() {
      return { ok: true, message: "ok" };
    },
    async listBranches() {
      return ["main"];
    },
    async listFiles() {
      return Object.keys(files);
    },
    async readFile(_ref, path) {
      const content = files[path];
      if (content === undefined) throw new Error(`missing ${path}`);
      return content;
    },
  };
}

function stubAdapter(id: string, dependency: string): FrameworkAdapter {
  return {
    id,
    displayName: id,
    detect(project) {
      const deps = (project.packageJson?.dependencies ?? {}) as Record<string, string>;
      const matched = dependency in deps;
      return { adapterId: id, matched, confidence: 0.9, reason: dependency };
    },
    async extract(project): Promise<FrameworkExtraction> {
      const components: CodeComponent[] = project.files
        .filter((f) => f.path.endsWith(`.${id}`))
        .map((f) => ({
          id: `${id}:${f.path}`,
          name: f.path,
          adapterId: id,
          filePath: f.path,
          line: 1,
          exported: true,
          exportNames: [],
          declaration: "other" as const,
          wrappers: [],
          props: [],
          variants: [],
          styling: { approaches: [], styleFiles: [], cssModuleClasses: [], classNames: [] },
          usesComponents: [],
          tokenRefs: [],
          evidence: [],
          confidence: 0.9,
        }));
      return { components, stories: [], diagnostics: [] };
    },
  };
}

describe("loadProjectSnapshot", () => {
  it("reads every listed file and parses package.json", async () => {
    const connector = memoryConnector({
      "package.json": '{"dependencies":{"react":"18.3.0"}}',
      "src/Button.tsx": "export const Button = () => null;",
    });
    const snapshot = await loadProjectSnapshot(connector, ref, filter);
    expect(snapshot.files).toHaveLength(2);
    expect(snapshot.packageJson).toEqual({ dependencies: { react: "18.3.0" } });
  });

  it("does not fail when package.json is invalid", async () => {
    const connector = memoryConnector({ "package.json": "{not json" });
    const snapshot = await loadProjectSnapshot(connector, ref, filter);
    expect(snapshot.packageJson).toBeUndefined();
  });
});

describe("analyzeCodebase", () => {
  it("detects the framework and delegates extraction to the matching adapter", async () => {
    const connector = memoryConnector({
      "package.json": '{"dependencies":{"vue":"3.4.0"}}',
      "src/Card.vue": "<template />",
      "src/Button.react": "x",
    });
    const adapters = new AdapterRegistry()
      .register(stubAdapter("react", "react"))
      .register(stubAdapter("vue", "vue"));

    const result = await analyzeCodebase({ connector, ref, filter, adapters });
    expect(result.detection?.adapterId).toBe("vue");
    expect(result.extraction.components.map((c) => c.filePath)).toEqual(["src/Card.vue"]);
    expect(result.snapshot.files).toHaveLength(3);
  });

  it("returns no detection when nothing matches, without calling any adapter", async () => {
    const connector = memoryConnector({ "package.json": '{"dependencies":{}}' });
    const adapters = new AdapterRegistry().register(stubAdapter("react", "react"));

    const result = await analyzeCodebase({ connector, ref, filter, adapters });
    expect(result.detection).toBeNull();
    expect(result.extraction.components).toEqual([]);
  });
});
