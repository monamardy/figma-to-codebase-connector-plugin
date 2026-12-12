import { describe, expect, it } from "vitest";
import { CodeIndexSchema, FigmaIndexSchema, type CodeIndex } from "@fcc/contracts";
import { isWordSubset, matchIndexes, nameWords } from "../src/index.js";

const base = (name: string) => ({
  id: `code-${name}`,
  name,
  adapterId: "fixture",
  filePath: `src/${name}.tsx`,
  line: 1,
  exported: true,
  exportNames: [name],
  declaration: "function" as const,
  wrappers: [],
  props: [],
  variants: [],
  styling: { approaches: [], styleFiles: [], cssModuleClasses: [], classNames: [] },
  usesComponents: [],
  tokenRefs: [],
  evidence: [],
  confidence: 1,
});

function code(components: unknown[]): CodeIndex {
  return CodeIndexSchema.parse({
    schemaVersion: 1,
    connectorId: "fixture",
    location: "fixture",
    ref: "main",
    framework: { adapterId: "fixture", name: "Fixture", confidence: 1 },
    filesScanned: 1,
    components,
    tokens: [],
  });
}

function figma(components: { id: string; name: string }[]) {
  return FigmaIndexSchema.parse({
    schemaVersion: 1,
    fileKey: "fixture",
    fileName: "Sample",
    scanScope: "all-pages",
    pagesScanned: ["Components"],
    componentSets: [],
    components: components.map((c) => ({ ...c, pageName: "Components", variantValues: {}, properties: [] })),
    variables: [],
  });
}

describe("word-based partial names", () => {
  it("splits camel case, spaces and hyphens into words", () => {
    expect(nameWords("NuzulStayCard")).toEqual(["nuzul", "stay", "card"]);
    expect(nameWords("Stay Card")).toEqual(["stay", "card"]);
    expect(nameWords("bell-01")).toEqual(["bell", "01"]);
  });

  it("matches when every Figma word is in the code name, not on a loose substring", () => {
    expect(isWordSubset("Stay Card", "NuzulStayCard")).toBe(true);
    expect(isWordSubset("Card", "Discard")).toBe(false);
  });

  it("gives an exact name match to the exact component, not a partial one to a second component", () => {
    const result = matchIndexes(
      figma([
        { id: "f-map", name: "Map Stay Card" },
        { id: "f-stay", name: "Stay Card" },
      ]),
      code([base("MapStayCard"), base("NuzulStayCard")]),
    );
    const stay = result.matches.find((m) => m.figmaId === "f-stay");
    expect(stay?.codeId).toBe("code-NuzulStayCard");
    const map = result.matches.find((m) => m.figmaId === "f-map");
    expect(map?.codeId).toBe("code-MapStayCard");
  });
});

describe("value signal", () => {
  it("matches a Figma icon name to the code component whose prop takes that name", () => {
    const icon = {
      ...base("Icon"),
      props: [{ name: "name", type: "IconName", optional: false }],
      variants: [{ prop: "name", values: ["bell-01", "heart", "search-md"] }],
    };
    const result = matchIndexes(figma([{ id: "f-bell", name: "bell-01" }]), code([icon]));
    const match = result.matches[0];
    expect(match?.codeId).toBe("code-Icon");
    expect(match?.evidence.map((e) => e.signal)).toEqual(["value"]);
    expect(match?.tier).toBe("uncertain"); // one signal at 0.3: shown, but not suggested
  });
});
