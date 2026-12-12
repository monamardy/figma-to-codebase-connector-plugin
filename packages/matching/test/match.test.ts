import { describe, expect, it } from "vitest";
import { CodeIndexSchema, FigmaIndexSchema, type CodeIndex, type FigmaIndex } from "@fcc/contracts";
import { matchIndexes, normalizeName } from "../src/index.js";

/** Synthetic indexes. Names are generic: no product or Nuzul names here. */
function figma(overrides: Record<string, unknown> = {}): FigmaIndex {
  return FigmaIndexSchema.parse({
    schemaVersion: 1,
    fileKey: "fixture",
    fileName: "Sample",
    scanScope: "all-pages",
    pagesScanned: ["Components"],
    componentSets: [
      {
        id: "set-button",
        name: "Button",
        pageName: "Components",
        variantGroups: [
          { name: "Size", values: ["sm", "md"] },
          { name: "State", values: ["default", "disabled"] },
        ],
        properties: [{ name: "Label", type: "TEXT" }],
      },
    ],
    components: [
      { id: "card", name: "Card", pageName: "Components", variantValues: {}, properties: [] },
    ],
    variables: [],
    ...overrides,
  });
}

function code(components: CodeIndex["components"]): CodeIndex {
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

const buttonCode = {
  id: "code-button",
  name: "Button",
  adapterId: "fixture",
  filePath: "src/Button.tsx",
  line: 3,
  exported: true,
  exportNames: ["Button"],
  declaration: "function" as const,
  wrappers: [],
  props: [
    { name: "label", optional: false },
    { name: "size", type: "'sm' | 'md'", optional: true },
    { name: "state", type: "'default' | 'disabled'", optional: true },
  ],
  variants: [
    { prop: "size", values: ["sm", "md"] },
    { prop: "state", values: ["default", "disabled"] },
  ],
  styling: { approaches: [], styleFiles: [], cssModuleClasses: [], classNames: [] },
  usesComponents: [],
  tokenRefs: [],
  evidence: [],
  confidence: 1,
};

describe("normalizeName", () => {
  it("compares case, separators and Figma group paths", () => {
    expect(normalizeName("Primary Button")).toBe("primarybutton");
    expect(normalizeName("Icon/Arrow")).toBe("arrow");
    expect(normalizeName("size")).toBe(normalizeName("Size"));
  });
});

describe("matchIndexes", () => {
  it("returns a likely match when name, properties and variants all agree", () => {
    const result = matchIndexes(figma(), code([buttonCode]));
    const button = result.matches.find((m) => m.figmaId === "set-button");
    expect(button?.codeId).toBe("code-button");
    expect(button?.tier).toBe("likely");
    expect(button?.score).toBeCloseTo(1, 2);
    expect(button?.missing).toEqual([]);
    expect(button?.status).toBe("unreviewed");
    expect(button?.reviewedBy).toBeUndefined();
  });

  it("caps a name-only match at suggested, because likely needs two signals", () => {
    const bare = { ...buttonCode, props: [], variants: [] };
    const result = matchIndexes(figma(), code([bare]));
    const button = result.matches.find((m) => m.figmaId === "set-button");
    expect(button?.evidence.map((e) => e.signal)).toEqual(["name"]);
    expect(button?.tier).toBe("suggested");
  });

  it("lists Figma properties and variant axes that code does not have", () => {
    const partial = { ...buttonCode, props: [{ name: "size", optional: true }], variants: [{ prop: "size", values: ["sm"] }] };
    const result = matchIndexes(figma(), code([partial]));
    const button = result.matches.find((m) => m.figmaId === "set-button");
    expect(button?.missing).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`Figma property "Label"`),
        expect.stringContaining(`Figma variant "State"`),
      ]),
    );
  });

  it("reports Figma components with no candidate as unmatched, not as a guess", () => {
    const unrelated = { ...buttonCode, id: "code-x", name: "Tooltip", props: [], variants: [] };
    const result = matchIndexes(figma(), code([unrelated]));
    expect(result.matches).toEqual([]);
    expect(result.unmatchedFigmaIds).toEqual(["set-button", "card"]);
  });

  it("matches standalone components but not variant children", () => {
    const withVariant = figma({
      components: [
        { id: "btn-sm", name: "size=sm", pageName: "Components", componentSetId: "set-button", variantValues: { Size: "sm" }, properties: [] },
        { id: "card", name: "Card", pageName: "Components", variantValues: {}, properties: [] },
      ],
    });
    const cardCode = { ...buttonCode, id: "code-card", name: "Card", props: [], variants: [] };
    const result = matchIndexes(withVariant, code([buttonCode, cardCode]));
    expect(result.matches.map((m) => m.figmaId)).not.toContain("btn-sm");
    expect(result.matches.find((m) => m.figmaId === "card")?.codeId).toBe("code-card");
  });

  it("picks the candidate with the highest score", () => {
    const decoy = { ...buttonCode, id: "code-decoy", name: "Badge", props: [], variants: [] };
    const result = matchIndexes(figma(), code([decoy, buttonCode]));
    expect(result.matches.find((m) => m.figmaId === "set-button")?.codeId).toBe("code-button");
  });

  it("is deterministic: the same inputs give the same output", () => {
    const a = matchIndexes(figma(), code([buttonCode]));
    const b = matchIndexes(figma(), code([buttonCode]));
    expect(a).toEqual(b);
  });

  it("every match passes the shared Match contract", () => {
    const result = matchIndexes(figma(), code([buttonCode]));
    expect(result.matches.length).toBeGreaterThan(0);
    for (const m of result.matches) {
      expect(m.score).toBeGreaterThanOrEqual(0);
      expect(m.score).toBeLessThanOrEqual(1);
    }
  });
});
