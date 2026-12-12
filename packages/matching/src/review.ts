import { MatchSchema, type Match } from "@fcc/contracts";

/**
 * User decisions on a match. Only a user can make a decision, so every decision sets reviewedBy.
 * The engine never calls these; the UI does, after a click.
 */
export type ReviewDecision =
  | { kind: "confirm" }
  | { kind: "reject" }
  | { kind: "override"; codeId: string }
  | { kind: "reset" };

/** Returns a new match with the decision applied. The input is not changed. */
export function applyReview(match: Match, decision: ReviewDecision): Match {
  switch (decision.kind) {
    case "confirm":
      return MatchSchema.parse({ ...match, status: "confirmed", reviewedBy: "user" });
    case "reject":
      return MatchSchema.parse({ ...match, status: "rejected", reviewedBy: "user" });
    case "override":
      return MatchSchema.parse({ ...match, codeId: decision.codeId, status: "overridden", reviewedBy: "user" });
    case "reset": {
      const { reviewedBy: _ignored, ...rest } = match;
      return MatchSchema.parse({ ...rest, status: "unreviewed" });
    }
  }
}

export interface ReviewSummary {
  figmaTargets: number;
  matched: number;
  likely: number;
  suggested: number;
  uncertain: number;
  unmatched: number;
  confirmed: number;
  rejected: number;
  overridden: number;
  unreviewed: number;
}

/** Counts for the Overview tab. "unmatched" covers Figma targets with no candidate at all. */
export function summarizeReview(matches: readonly Match[], unmatchedFigmaIds: readonly string[]): ReviewSummary {
  const count = (pred: (m: Match) => boolean) => matches.filter(pred).length;
  return {
    figmaTargets: matches.length + unmatchedFigmaIds.length,
    matched: matches.length,
    likely: count((m) => m.tier === "likely"),
    suggested: count((m) => m.tier === "suggested"),
    uncertain: count((m) => m.tier === "uncertain"),
    unmatched: unmatchedFigmaIds.length,
    confirmed: count((m) => m.status === "confirmed"),
    rejected: count((m) => m.status === "rejected"),
    overridden: count((m) => m.status === "overridden"),
    unreviewed: count((m) => m.status === "unreviewed"),
  };
}
