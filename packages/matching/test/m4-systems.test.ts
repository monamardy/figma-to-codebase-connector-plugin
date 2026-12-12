import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CodeIndexSchema, FigmaIndexSchema } from "@fcc/contracts";
import { matchIndexes, matchTokens } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const DIR = resolve(here, "../../../fixtures/m4-validation");
const load = (name: string) => JSON.parse(readFileSync(resolve(DIR, name), "utf8")) as unknown;

describe("M4 validation fixtures", () => {
  for (const system of ["system-a", "system-b"]) {
    it(`${system}: both indexes pass their contracts and match without guessing`, () => {
      const figma = FigmaIndexSchema.parse(load(`${system}.figma-index.json`));
      const code = CodeIndexSchema.parse(load(`${system}.code-index.json`));
      const result = matchIndexes(figma, code);
      const tokens = matchTokens(figma, code);
      expect(result.matches.every((m) => m.status === "unreviewed")).toBe(true);
      expect(result.matches.length + result.unmatchedFigmaIds.length).toBe(figma.componentSets.length + figma.components.length);
      expect(tokens.matches.length + tokens.unmatchedFigmaVariables.length).toBe(figma.variables.length);
    });
  }

  it("system-b: Banner has no code counterpart and is reported as unmatched", () => {
    const figma = FigmaIndexSchema.parse(load("system-b.figma-index.json"));
    const code = CodeIndexSchema.parse(load("system-b.code-index.json"));
    const result = matchIndexes(figma, code);
    expect(result.unmatchedFigmaIds).toContain("banner");
  });
});
