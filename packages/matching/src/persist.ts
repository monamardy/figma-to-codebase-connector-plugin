import { z } from "zod";
import { MatchSchema, type Match } from "@fcc/contracts";
import { applyReview } from "./review.js";

/**
 * What is saved for one reviewed match. "suggestedCodeId" is the matcher's original pick,
 * so a saved decision only applies if the matcher still makes the same pick.
 */
export const SavedDecisionSchema = z.object({
  figmaId: z.string().min(1),
  suggestedCodeId: z.string().min(1),
  codeId: z.string().min(1),
  status: z.enum(["confirmed", "rejected", "overridden"]),
});
export const SavedDecisionsSchema = z.array(SavedDecisionSchema);
export type SavedDecision = z.infer<typeof SavedDecisionSchema>;

/** Keeps only decisions the user made. Unreviewed matches are not saved. */
export function decisionsToSave(matches: readonly Match[], suggested: ReadonlyMap<string, string>): SavedDecision[] {
  return matches
    .filter((m) => m.status !== "unreviewed")
    .map((m) => ({
      figmaId: m.figmaId,
      suggestedCodeId: suggested.get(m.figmaId) ?? m.codeId,
      codeId: m.codeId,
      status: m.status as SavedDecision["status"],
    }));
}

export interface RestoreResult {
  matches: Match[];
  restored: number;
  /** Saved decisions that no longer apply (the matcher now picks something else, or the code changed). */
  skipped: number;
}

/** Applies saved decisions to fresh matches. Decisions that no longer fit are skipped, not forced. */
export function restoreDecisions(matches: readonly Match[], saved: unknown): RestoreResult {
  const parsed = SavedDecisionsSchema.safeParse(saved);
  if (!parsed.success) return { matches: [...matches], restored: 0, skipped: 0 };

  const byFigma = new Map(parsed.data.map((d) => [d.figmaId, d]));
  let restored = 0;
  let skipped = 0;
  const next = matches.map((m) => {
    const d = byFigma.get(m.figmaId);
    if (!d) return m;
    if (d.suggestedCodeId !== m.codeId) {
      skipped += 1;
      return m;
    }
    restored += 1;
    if (d.status === "overridden") return applyReview(m, { kind: "override", codeId: d.codeId });
    return applyReview(m, { kind: d.status === "confirmed" ? "confirm" : "reject" });
  });
  return { matches: next.map((m) => MatchSchema.parse(m)), restored, skipped };
}

export interface ExportInput {
  figmaFile: string;
  codeSource: { location: string; ref: string };
  matches: readonly Match[];
  figmaName: (id: string) => string;
  codeName: (id: string) => string;
  now: Date;
}

/** The JSON file the user can save. Only decisions the user made are included. */
export function buildExport(input: ExportInput) {
  return {
    schemaVersion: 1,
    exportedAt: input.now.toISOString(),
    figmaFile: input.figmaFile,
    codeSource: input.codeSource,
    mappings: input.matches
      .filter((m) => m.status !== "unreviewed")
      .map((m) => ({
        figma: { id: m.figmaId, name: input.figmaName(m.figmaId) },
        code: { id: m.codeId, name: input.codeName(m.codeId) },
        status: m.status,
        score: m.score,
        tier: m.tier,
      })),
  };
}
