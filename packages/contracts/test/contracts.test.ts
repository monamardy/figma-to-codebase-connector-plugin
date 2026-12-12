import { describe, expect, it } from "vitest";
import {
  FigmaIndexSchema,
  CodeIndexSchema,
  MatchSchema,
  parseUiToMainMessage,
  parseMainToUiMessage,
  type Match,
} from "../src/index.js";

const validFigmaIndex = {
  schemaVersion: 1,
  fileKey: "abc123",
  fileName: "Sample DS",
  scanScope: "current-page",
  pagesScanned: ["Components"],
  componentSets: [
    {
      id: "1:1",
      name: "Button",
      pageName: "Components",
      variantGroups: [{ name: "size", values: ["sm", "md"] }],
    },
  ],
  components: [
    {
      id: "1:2",
      name: "size=sm",
      pageName: "Components",
      componentSetId: "1:1",
      variantValues: { size: "sm" },
    },
  ],
  variables: [{ id: "v1", name: "color/brand", collectionId: "c1", resolvedType: "COLOR" }],
};

const baseMatch = {
  figmaId: "1:2",
  codeId: "src/Button.tsx#Button",
  score: 0.8,
  status: "unreviewed" as const,
  missing: [] as string[],
};

describe("FigmaIndexSchema", () => {
  it("accepts a valid index and fills defaults", () => {
    const parsed = FigmaIndexSchema.parse(validFigmaIndex);
    expect(parsed.components[0]?.instanceCount).toBe(0);
    expect(parsed.components[0]?.variantValues).toEqual({ size: "sm" });
    expect(parsed.components[0]?.description).toBe("");
  });

  it("rejects an unknown schema version", () => {
    expect(() => FigmaIndexSchema.parse({ ...validFigmaIndex, schemaVersion: 2 })).toThrow();
  });
});

describe("CodeIndexSchema", () => {
  it("accepts a framework-neutral index produced by any adapter", () => {
    const index = {
      schemaVersion: 1,
      connectorId: "github",
      location: "acme/design-system",
      ref: "main",
      framework: { adapterId: "vue", name: "Vue", confidence: 0.9 },
      filesScanned: 12,
      components: [
        {
          id: "src/Button.vue#Button",
          name: "Button",
          adapterId: "vue",
          filePath: "src/Button.vue",
          line: 1,
          exported: true,
          declaration: "other",
          confidence: 0.9,
        },
      ],
      tokens: [],
    };
    expect(CodeIndexSchema.parse(index).components[0]?.props).toEqual([]);
  });
});

describe("MatchSchema invariants", () => {
  it("rejects a 'likely' match backed by only one signal", () => {
    const match = {
      ...baseMatch,
      tier: "likely",
      evidence: [{ signal: "name", weight: 0.9, detail: "Button == Button" }],
    };
    expect(MatchSchema.safeParse(match).success).toBe(false);
  });

  it("accepts a 'likely' match backed by two independent signals", () => {
    const match = {
      ...baseMatch,
      tier: "likely",
      evidence: [
        { signal: "name", weight: 0.9, detail: "Button == Button" },
        { signal: "variant", weight: 0.6, detail: "size: sm, md" },
      ],
    };
    expect(MatchSchema.safeParse(match).success).toBe(true);
  });

  it("rejects 'confirmed' unless a user reviewed it", () => {
    const match: Match = {
      ...baseMatch,
      tier: "suggested",
      evidence: [{ signal: "name", weight: 0.9, detail: "Button == Button" }],
      status: "confirmed",
    };
    expect(MatchSchema.safeParse(match).success).toBe(false);
    expect(MatchSchema.safeParse({ ...match, reviewedBy: "user" }).success).toBe(true);
  });
});

describe("message contracts", () => {
  it("accepts a known UI message", () => {
    expect(parseUiToMainMessage({ type: "figma/scan", scope: "current-page" })).toEqual({
      type: "figma/scan",
      scope: "current-page",
    });
  });

  it("rejects an unknown or malformed UI message", () => {
    expect(() => parseUiToMainMessage({ type: "figma/delete-everything" })).toThrow();
    expect(() => parseUiToMainMessage({ type: "figma/scan", scope: "whole-universe" })).toThrow();
  });

  it("validates a scan-complete payload coming back from the main thread", () => {
    const msg = { type: "figma/scan-complete", index: validFigmaIndex };
    expect(parseMainToUiMessage(msg).type).toBe("figma/scan-complete");
  });
});
