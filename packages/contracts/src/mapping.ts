import { z } from "zod";

export const MatchTierSchema = z.enum(["likely", "suggested", "uncertain"]);
export const MatchStatusSchema = z.enum(["unreviewed", "confirmed", "rejected", "overridden"]);

export const EvidenceSignalSchema = z.enum([
  "name",
  "property",
  "variant",
  "value",
  "structure",
  "token",
  "metadata",
]);

export const EvidenceSchema = z.object({
  signal: EvidenceSignalSchema,
  weight: z.number().min(0).max(1),
  detail: z.string().min(1),
});

/**
 * A suggested or reviewed link between a Figma component and a code component.
 *
 * Invariants enforced here, not in the UI:
 *  - "likely" needs at least two independent signals.
 *  - "confirmed" and "overridden" can only be set by a user review.
 *    The engine never sets them.
 */
export const MatchSchema = z
  .object({
    figmaId: z.string().min(1),
    codeId: z.string().min(1),
    score: z.number().min(0).max(1),
    tier: MatchTierSchema,
    evidence: z.array(EvidenceSchema),
    missing: z.array(z.string()),
    status: MatchStatusSchema,
    reviewedBy: z.literal("user").optional(),
  })
  .superRefine((match, ctx) => {
    if (match.tier === "likely") {
      const signals = new Set(match.evidence.map((e) => e.signal));
      if (signals.size < 2) {
        ctx.addIssue({
          code: "custom",
          path: ["tier"],
          message: 'A "likely" match needs at least two independent evidence signals',
        });
      }
    }
    if ((match.status === "confirmed" || match.status === "overridden") && match.reviewedBy !== "user") {
      ctx.addIssue({
        code: "custom",
        path: ["reviewedBy"],
        message: `A "${match.status}" match requires a user review`,
      });
    }
  });

export type MatchTier = z.infer<typeof MatchTierSchema>;
export type MatchStatus = z.infer<typeof MatchStatusSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type Match = z.infer<typeof MatchSchema>;
