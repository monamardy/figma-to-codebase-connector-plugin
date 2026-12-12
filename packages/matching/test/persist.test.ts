import { describe, expect, it } from "vitest";
import { MatchSchema, type Match } from "@fcc/contracts";
import { applyReview, buildExport, decisionsToSave, restoreDecisions } from "../src/index.js";

const fresh = (figmaId: string, codeId: string): Match =>
  MatchSchema.parse({
    figmaId,
    codeId,
    score: 0.8,
    tier: "likely",
    evidence: [
      { signal: "name", weight: 0.6, detail: "Same name" },
      { signal: "property", weight: 0.2, detail: "props" },
    ],
    missing: [],
    status: "unreviewed",
  });

describe("decisions round trip", () => {
  it("saves only reviewed matches, with the matcher's original pick", () => {
    const a = applyReview(fresh("set-a", "code-a"), { kind: "confirm" });
    const b = fresh("set-b", "code-b");
    const saved = decisionsToSave([a, b], new Map([["set-a", "code-a"]]));
    expect(saved).toEqual([{ figmaId: "set-a", suggestedCodeId: "code-a", codeId: "code-a", status: "confirmed" }]);
  });

  it("restores confirm, reject and override onto fresh matches", () => {
    const saved = [
      { figmaId: "set-a", suggestedCodeId: "code-a", codeId: "code-a", status: "confirmed" },
      { figmaId: "set-b", suggestedCodeId: "code-b", codeId: "code-b", status: "rejected" },
      { figmaId: "set-c", suggestedCodeId: "code-c", codeId: "code-other", status: "overridden" },
    ];
    const result = restoreDecisions([fresh("set-a", "code-a"), fresh("set-b", "code-b"), fresh("set-c", "code-c")], saved);
    expect(result.restored).toBe(3);
    expect(result.skipped).toBe(0);
    expect(result.matches.map((m) => m.status)).toEqual(["confirmed", "rejected", "overridden"]);
    expect(result.matches[2]?.codeId).toBe("code-other");
  });

  it("skips a saved decision when the matcher now picks something else", () => {
    const saved = [{ figmaId: "set-a", suggestedCodeId: "code-old", codeId: "code-old", status: "confirmed" }];
    const result = restoreDecisions([fresh("set-a", "code-a")], saved);
    expect(result.skipped).toBe(1);
    expect(result.matches[0]?.status).toBe("unreviewed");
  });

  it("treats corrupt saved data as no decisions", () => {
    expect(restoreDecisions([fresh("set-a", "code-a")], { nonsense: true }).restored).toBe(0);
    expect(restoreDecisions([fresh("set-a", "code-a")], "not json at all").restored).toBe(0);
  });
});

describe("buildExport", () => {
  it("includes only reviewed matches, with names and the code source", () => {
    const a = applyReview(fresh("set-a", "code-a"), { kind: "confirm" });
    const exported = buildExport({
      figmaFile: "Sample",
      codeSource: { location: "synthetic-react-app", ref: "working-tree" },
      matches: [a, fresh("set-b", "code-b")],
      figmaName: (id) => (id === "set-a" ? "Button" : id),
      codeName: (id) => (id === "code-a" ? "Button" : id),
      now: new Date("2026-12-11T10:00:00Z"),
    });
    expect(exported.schemaVersion).toBe(1);
    expect(exported.exportedAt).toBe("2026-12-11T10:00:00.000Z");
    expect(exported.mappings).toEqual([
      { figma: { id: "set-a", name: "Button" }, code: { id: "code-a", name: "Button" }, status: "confirmed", score: 0.8, tier: "likely" },
    ]);
  });
});
