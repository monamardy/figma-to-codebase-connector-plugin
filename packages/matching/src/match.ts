import {
  CodeIndexSchema,
  FigmaIndexSchema,
  MatchSchema,
  type CodeComponent,
  type CodeIndex,
  type Evidence,
  type FigmaComponent,
  type FigmaComponentSet,
  type FigmaIndex,
  type Match,
} from "@fcc/contracts";
import { normalizeName } from "./normalize.js";

/**
 * Matching is framework-neutral: it compares the two normalized indexes only.
 * It never looks at React, file contents, or Nuzul-specific names.
 */

export const WEIGHTS = {
  nameExact: 0.6,
  namePartial: 0.25,
  properties: 0.2,
  variants: 0.25,
  /** The Figma name is one of the values of a code prop, such as an icon name in a union. */
  value: 0.3,
} as const;

/** A candidate below this score is not reported at all. */
export const MIN_SCORE = 0.25;

type FigmaTarget = {
  id: string;
  name: string;
  properties: { name: string }[];
  variantGroups: { name: string; values: string[] }[];
};

export interface MatchResult {
  matches: Match[];
  /** Figma components and sets that found no candidate at or above MIN_SCORE. */
  unmatchedFigmaIds: string[];
}

/** Standalone Figma components (not variants) and whole component sets are the match targets. */
function figmaTargets(figma: FigmaIndex): FigmaTarget[] {
  const sets: FigmaTarget[] = figma.componentSets.map((set: FigmaComponentSet) => ({
    id: set.id,
    name: set.name,
    properties: set.properties,
    variantGroups: set.variantGroups,
  }));
  const standalone: FigmaTarget[] = figma.components
    .filter((c: FigmaComponent) => c.componentSetId === undefined)
    .map((c) => ({ id: c.id, name: c.name, properties: c.properties, variantGroups: [] }));
  return [...sets, ...standalone];
}

/** Splits a name into lowercase words: "NuzulStayCard", "Stay Card", "stay-card" → stay, card. */
export function nameWords(raw: string): string[] {
  const lastSegment = raw.split("/").pop() ?? raw;
  return lastSegment
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w.length > 0)
    .map((w) => w.toLowerCase());
}

/** True when the Figma name has at least one word and every one of its words appears in the code name. */
export function isWordSubset(figmaName: string, codeName: string): boolean {
  const figmaWords = nameWords(figmaName);
  if (figmaWords.length === 0) return false;
  const codeWords = new Set(nameWords(codeName));
  return figmaWords.every((w) => codeWords.has(w));
}

function scoreCandidate(target: FigmaTarget, code: CodeComponent): { score: number; evidence: Evidence[]; missing: string[] } {
  const evidence: Evidence[] = [];
  const missing: string[] = [];

  // Name: exact match on the normalized name, or every word of the Figma name appears in the code name.
  const figmaName = normalizeName(target.name);
  const codeName = normalizeName(code.name);
  if (figmaName.length > 0 && figmaName === codeName) {
    evidence.push({ signal: "name", weight: WEIGHTS.nameExact, detail: `Same name: "${target.name}"` });
  } else if (isWordSubset(target.name, code.name)) {
    evidence.push({ signal: "name", weight: WEIGHTS.namePartial, detail: `Similar name: "${target.name}" and "${code.name}"` });
  }

  // Value: the Figma name is one of the values of a code prop (for example an icon name in a union).
  const valueProp = code.variants.find((v) => v.values.some((value) => normalizeName(value) === figmaName))?.prop;
  if (figmaName.length > 0 && valueProp !== undefined) {
    evidence.push({
      signal: "value",
      weight: WEIGHTS.value,
      detail: `Figma name "${target.name}" is a value of "${valueProp}" in the code component`,
    });
  }

  // Properties: share of Figma properties that the code component also declares.
  if (target.properties.length > 0) {
    const codeProps = new Set(code.props.map((p) => normalizeName(p.name)));
    const found = target.properties.filter((p) => codeProps.has(normalizeName(p.name)));
    for (const p of target.properties) {
      if (!codeProps.has(normalizeName(p.name))) missing.push(`Figma property "${p.name}" is not in the code component`);
    }
    if (found.length > 0) {
      const fraction = found.length / target.properties.length;
      evidence.push({
        signal: "property",
        weight: WEIGHTS.properties * fraction,
        detail: `${found.length} of ${target.properties.length} Figma properties found in the code component`,
      });
    }
  }

  // Variants: share of Figma variant axes that map to a code variant prop with a shared value.
  if (target.variantGroups.length > 0) {
    let matchedAxes = 0;
    for (const axis of target.variantGroups) {
      const codeVariant = code.variants.find((v) => normalizeName(v.prop) === normalizeName(axis.name));
      const sharedValue = codeVariant?.values.some((cv) =>
        axis.values.some((fv) => normalizeName(fv) === normalizeName(cv)),
      );
      if (codeVariant && sharedValue) matchedAxes += 1;
      else missing.push(`Figma variant "${axis.name}" has no matching prop or value in the code component`);
    }
    if (matchedAxes > 0) {
      const fraction = matchedAxes / target.variantGroups.length;
      evidence.push({
        signal: "variant",
        weight: WEIGHTS.variants * fraction,
        detail: `${matchedAxes} of ${target.variantGroups.length} Figma variants found in the code component`,
      });
    }
  }

  const score = Math.min(1, evidence.reduce((sum, e) => sum + e.weight, 0));
  return { score, evidence, missing };
}

function tierFor(score: number, signalCount: number): Match["tier"] {
  if (score >= 0.8 && signalCount >= 2) return "likely";
  if (score >= 0.5) return "suggested";
  return "uncertain";
}

/**
 * Matches each Figma component or component set to its best code component.
 * Output is unreviewed: the engine never sets "confirmed" or "overridden".
 */
export function matchIndexes(figmaInput: FigmaIndex, codeInput: CodeIndex): MatchResult {
  const figma = FigmaIndexSchema.parse(figmaInput);
  const code = CodeIndexSchema.parse(codeInput);

  const matches: Match[] = [];
  const unmatchedFigmaIds: string[] = [];

  const targets = figmaTargets(figma);

  // A code component that is the exact-name match of one Figma target is not also a partial-name match for another.
  const exactClaim = new Map<string, string>();
  for (const target of targets) {
    const figmaName = normalizeName(target.name);
    const exact = code.components.find((c) => figmaName.length > 0 && normalizeName(c.name) === figmaName);
    if (exact && !exactClaim.has(exact.id)) exactClaim.set(exact.id, target.id);
  }

  for (const target of targets) {
    let best: { component: CodeComponent; score: number; evidence: Evidence[]; missing: string[] } | undefined;
    for (const component of code.components) {
      const result = scoreCandidate(target, component);
      const claimedBy = exactClaim.get(component.id);
      if (claimedBy !== undefined && claimedBy !== target.id) {
        const partial = result.evidence.filter((e) => !(e.signal === "name" && e.weight === WEIGHTS.namePartial));
        if (partial.length !== result.evidence.length) {
          result.evidence = partial;
          result.score = Math.min(1, partial.reduce((sum, e) => sum + e.weight, 0));
        }
      }
      if (result.score < MIN_SCORE) continue;
      if (!best || result.score > best.score) best = { component, ...result };
    }

    if (!best) {
      unmatchedFigmaIds.push(target.id);
      continue;
    }

    matches.push(
      MatchSchema.parse({
        figmaId: target.id,
        codeId: best.component.id,
        score: Number(best.score.toFixed(3)),
        tier: tierFor(best.score, new Set(best.evidence.map((e) => e.signal)).size),
        evidence: best.evidence,
        missing: best.missing,
        status: "unreviewed",
      }),
    );
  }

  matches.sort((a, b) => a.figmaId.localeCompare(b.figmaId));
  return { matches, unmatchedFigmaIds };
}
