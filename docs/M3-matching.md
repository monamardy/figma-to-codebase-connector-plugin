# Milestone 3: matching (status)

Status: **implemented, tested on synthetic fixtures. Not yet run on real code.**

Package: `packages/matching` (`@fcc/matching`). It compares a normalized `FigmaIndex` with a normalized `CodeIndex` and does not read React, file contents, or any product-specific names.

## Components

- Targets: each Figma component set, plus each standalone component. Variant children are not separate targets.
- Signals and weights (`WEIGHTS` in `src/match.ts`):
  - `name`: exact normalized name = 0.6; one name contains the other (4+ chars) = 0.25.
  - `property`: share of Figma properties found in code props, times 0.2.
  - `variant`: share of Figma variant axes that map to a code variant prop with a shared value, times 0.25.
- Tier: `likely` needs score ≥ 0.8 and two or more signals; `suggested` needs ≥ 0.5; otherwise `uncertain`. Candidates below `MIN_SCORE` (0.25) are not reported.
- Every match is `status: "unreviewed"`. The engine never sets `confirmed` or `overridden`.
- Figma targets with no candidate are returned as `unmatchedFigmaIds`, not guessed.

## Tokens

- `matchTokens` compares Figma variable names with code token names after normalization (`color/brand/primary` = `--color-brand-primary` = `colorBrandPrimary`).
- Values are not compared yet. The Figma index holds names and types, not resolved values.

## Known limits

- Numbers written as words do not match: `space/4` does not match `spaceFour`.
- Only one candidate per Figma target is reported (the best one).
- Structure and metadata signals are not used yet.
- Nothing has been run on the real Nuzul code or on a real Figma file through the matcher.

## Tests

`packages/matching/test/match.test.ts` (9 tests) and `packages/matching/test/tokens.test.ts` (3 tests). Full suite: 143 tests pass, `tsc --noEmit` passes.

## First run on the synthetic React fixture

`packages/matching/test/react-fixture.test.ts` runs the real React adapter on `fixtures/synthetic-react-app`, then matches the result against a hand-written Figma index. The Figma index mirrors the React components; it was not read from a Figma file, so this shows the matcher's behavior, not real agreement.

| Figma | Code | Score | Tier | Notes |
|---|---|---|---|---|
| Button (set) | Button | 1.00 | likely | name, 2/2 props, 2/2 variant axes |
| Icon (set) | Icon | 0.85 | likely | name, variant `Name` ↔ prop `name` |
| Card | Card | 0.80 | likely | name, 3/3 props |
| Avatar (set) | AvatarBase | 0.50 | suggested | partial name; `Image` ↔ `src` not matched |
| Badge (set) | BadgeList | 0.50 | suggested | partial name; `Label` not in code |
| Tooltip | none | — | unmatched | reported, not guessed |

Code components with no Figma counterpart (`CardHeader`, `Dynamic`, `LegacyInput`) are not reported by the matcher. That is expected for now.
