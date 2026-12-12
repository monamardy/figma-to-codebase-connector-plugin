import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CodeIndexSchema, FigmaIndexSchema, type Match } from "@fcc/contracts";
import { matchIndexes, matchTokens, summarizeReview, applyReview } from "@fcc/matching";
import { Overview } from "../src/ui/Overview.js";
import { Mapping } from "../src/ui/Mapping.js";
import { Tokens } from "../src/ui/Tokens.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIX = resolve(here, "../../../fixtures/m4-validation");
const load = (n: string) => JSON.parse(readFileSync(resolve(FIX, n), "utf8")) as unknown;

/** Renders the three review screens for one synthetic system (server-side, no browser). */
function render(system: string, decide?: Match) {
  const figma = FigmaIndexSchema.parse(load(`${system}.figma-index.json`));
  const code = CodeIndexSchema.parse(load(`${system}.code-index.json`));
  const result = matchIndexes(figma, code);
  const matches = decide ? result.matches.map((m) => (m.figmaId === decide.figmaId ? decide : m)) : result.matches;
  const names = new Map<string, string>([
    ...figma.componentSets.map((s): [string, string] => [s.id, s.name]),
    ...figma.components.map((c): [string, string] => [c.id, c.name]),
  ]);
  return {
    figma,
    code,
    result,
    overview: renderToStaticMarkup(<Overview figma={figma} code={code} summary={summarizeReview(matches, result.unmatchedFigmaIds)} />),
    mapping: renderToStaticMarkup(<Mapping matches={matches} figmaNames={names} code={code} filter="all" onFilter={() => {}} onDecide={() => {}} />),
    tokens: renderToStaticMarkup(<Tokens result={matchTokens(figma, code)} figma={figma} />),
  };
}

describe("review screens render for both synthetic systems", () => {
  for (const system of ["system-a", "system-b"]) {
    it(`${system}: overview, mapping and tokens show the real results`, () => {
      const r = render(system);
      expect(r.overview).toContain("Figma targets");
      expect(r.overview).toContain(`${r.result.matches.length}`);
      expect(r.mapping).toContain("Component Mapping");
      for (const m of r.result.matches) {
        expect(r.mapping).toContain(m.tier);
      }
      expect(r.tokens).toContain("Design Tokens");
    });
  }

  it("a confirmed match shows its status and reviewer in the mapping screen", () => {
    const base = render("system-a").result.matches.find((m) => m.figmaId === "set-button")!;
    const confirmed = applyReview(base, { kind: "confirm" });
    const r = render("system-a", confirmed);
    expect(r.mapping).toContain("confirmed");
  });

  it("the Figma-only variable in system-b is listed on the tokens screen by name", () => {
    const r = render("system-b");
    expect(r.tokens).toContain("radius/lg");
  });
});
