import { describe, expect, it } from "vitest";
import { CodeIndexSchema, FigmaIndexSchema } from "@fcc/contracts";
import { matchTokens, normalizeTokenName } from "../src/index.js";

const figma = FigmaIndexSchema.parse({
  schemaVersion: 1,
  fileKey: "fixture",
  fileName: "Sample",
  scanScope: "all-pages",
  pagesScanned: ["Tokens"],
  componentSets: [],
  components: [],
  variables: [
    { id: "var-brand", name: "color/brand/primary", collectionId: "c", resolvedType: "COLOR" },
    { id: "var-space", name: "space/4", collectionId: "c", resolvedType: "FLOAT" },
    { id: "var-only-figma", name: "radius/lg", collectionId: "c", resolvedType: "FLOAT" },
  ],
});

const code = CodeIndexSchema.parse({
  schemaVersion: 1,
  connectorId: "fixture",
  location: "fixture",
  ref: "main",
  framework: { adapterId: "fixture", name: "Fixture", confidence: 1 },
  filesScanned: 1,
  components: [],
  tokens: [
    { name: "--color-brand-primary", value: "#0055ff", source: "css-variable src/tokens.css" },
    { name: "spaceFour", value: "16px", source: "ts-object src/tokens.ts" },
    { name: "--shadow-card", source: "css-variable src/tokens.css" },
  ],
});

describe("normalizeTokenName", () => {
  it("treats separators and camelCase as the same name", () => {
    expect(normalizeTokenName("color/brand/primary")).toBe("color-brand-primary");
    expect(normalizeTokenName("--color-brand-primary")).toBe("color-brand-primary");
    expect(normalizeTokenName("colorBrandPrimary")).toBe("color-brand-primary");
  });
});

describe("matchTokens", () => {
  it("matches Figma variables and code tokens by normalized name", () => {
    const result = matchTokens(figma, code);
    expect(result.matches).toEqual([
      {
        figmaVariableId: "var-brand",
        figmaName: "color/brand/primary",
        codeToken: "--color-brand-primary",
        codeSource: "css-variable src/tokens.css",
      },
    ]);
  });

  it("reports unmatched variables and tokens on both sides", () => {
    const result = matchTokens(figma, code);
    expect(result.unmatchedFigmaVariables).toEqual(["var-space", "var-only-figma"]);
    expect(result.unmatchedCodeTokens).toEqual(expect.arrayContaining(["spaceFour", "--shadow-card"]));
  });

  it("is deterministic", () => {
    expect(matchTokens(figma, code)).toEqual(matchTokens(figma, code));
  });
});
