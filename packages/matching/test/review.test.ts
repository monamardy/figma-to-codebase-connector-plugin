import { describe, expect, it } from "vitest";
import { MatchSchema, type Match } from "@fcc/contracts";
import { applyReview, summarizeReview } from "../src/index.js";

const base: Match = MatchSchema.parse({
  figmaId: "set-button",
  codeId: "code-button",
  score: 0.8,
  tier: "likely",
  evidence: [
    { signal: "name", weight: 0.6, detail: "name equal" },
    { signal: "property", weight: 0.2, detail: "props" },
  ],
  missing: [],
  status: "unreviewed",
});

describe("applyReview", () => {
  it("confirm sets status and reviewedBy", () => {
    const next = applyReview(base, { kind: "confirm" });
    expect(next.status).toBe("confirmed");
    expect(next.reviewedBy).toBe("user");
    expect(base.status).toBe("unreviewed");
  });

  it("reject sets status and reviewedBy", () => {
    expect(applyReview(base, { kind: "reject" }).status).toBe("rejected");
  });

  it("override points the match at another code component and records the user", () => {
    const next = applyReview(base, { kind: "override", codeId: "code-other" });
    expect(next).toMatchObject({ codeId: "code-other", status: "overridden", reviewedBy: "user" });
  });

  it("reset clears the decision and reviewedBy", () => {
    const reviewed = applyReview(base, { kind: "confirm" });
    const reset = applyReview(reviewed, { kind: "reset" });
    expect(reset.status).toBe("unreviewed");
    expect(reset.reviewedBy).toBeUndefined();
  });
});

describe("summarizeReview", () => {
  it("counts tiers, statuses and unmatched Figma targets", () => {
    const confirmed = applyReview(base, { kind: "confirm" });
    const suggested = MatchSchema.parse({ ...base, figmaId: "set-badge", tier: "suggested", evidence: [{ signal: "name", weight: 0.25, detail: "partial" }] });
    const summary = summarizeReview([confirmed, suggested], ["tooltip"]);
    expect(summary).toMatchObject({
      figmaTargets: 3,
      matched: 2,
      likely: 1,
      suggested: 1,
      unmatched: 1,
      confirmed: 1,
      unreviewed: 1,
    });
  });
});
