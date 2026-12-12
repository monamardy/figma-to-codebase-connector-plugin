# Milestone 6: Nuzul validation (report)

Status: **run on real data, two rounds. Four generic rules changed. The open items are listed below and are not yet fixed.**

Nuzul is only the validation dataset. No Nuzul names are in the code or the tests. Names appear here only because this is the report of that run.

## What was run

- **Code:** a shallow clone of the public Nuzul repository (React 19, TypeScript, Vite, CSS next to components, DTCG token files in `tokens/`, Storybook stories). Read with the plugin's file rules: no `node_modules`, `dist` or `build`; no `.d.ts`, tests or specs; 300 KB cap. Analysed with the React adapter and `buildCodeIndex`. The clone and the index are in the session scratchpad, not in the project.
- **Figma:** the Nuzul Figma file ("my file", 8 pages), scanned with **Whole file (loads all pages)** and exported with **Export scan (JSON)** to `~/Downloads/figma-scan.json`.
- **Matching:** `matchIndexes` and `matchTokens` from `@fcc/matching`, run offline on those two indexes.

## Numbers

| Item | Code | Figma |
|---|---|---|
| Files / pages | 71 files | 8 pages |
| Components | 24 (16 in `src/components`, 8 in `src/pages`, plus `App`) | 104 (11 component sets, 93 components) |
| Stories | 49 | - |
| Tokens / variables | 330 entries | 238 variables |
| Component matches | 25 (14 suggested, 11 uncertain) | 16 unmatched |
| Token matches | 238 variables matched by normalized name, 0 unmatched on either side | |

Token matching compares **names** only. Values are not compared yet.

## Rules changed

Round 1 (before the component rules):

1. **Token references in stylesheets were missed.** A component's `var(--token)` in its imported CSS is now linked (`linkStylesheetTokens`, `packages/framework-react`). Components with token references: 1 → 16 of 24.
2. **DTCG metadata was read as tokens.** `$type` and `$description` became tokens (990 entries). Now one token per `$value` node, metadata skipped (`packages/code-analysis/src/tokens.ts`). Entries: 990 → 330.

Round 2 (component matching):

3. **Icon names were not read.** `keyof typeof paths`, where `paths` is an object literal in the same file, now gives the prop's values. `Icon.name` has 40+ values. Test: `packages/framework-react/test/keyof-values.test.ts`.
4. **New "value" signal (weight 0.3).** A Figma component whose name is a value of a code prop matches that component. For icons this gives `bell-01 → Icon`. The tier is "uncertain" because it is one signal, so the reviewer still decides. Tests: `packages/matching/test/name-rules.test.ts`.
5. **Partial names are word-based.** A Figma name matches a code name when every one of its words is in the code name ("Stay Card" → "NuzulStayCard"). The old rule was a substring check, which let "Card" match "Discard". Helpers: `nameWords`, `isWordSubset`.
6. **An exact name claim is exclusive.** A code component that is the exact name of one Figma component does not also take a partial match from another Figma component. "Map Stay Card" keeps `MapStayCard`, so "Stay Card" no longer takes it.

Effect of round 2: 15 → 25 matches, and 26 → 16 unmatched Figma components. Before/after reports are in the scratchpad (`match-report-before.json`, `match-report.json`).

## Open items

**Matching**
- **Still name-only for most components.** 14 are "suggested" at 0.60 with just the name. Property and variant signals are weak on this file, and the reviewer will see the missing items on each match.
- **"Stay Card" is still "uncertain" (0.25).** The word rule matches, but only as a partial name, so the score is low. Fine for now; the reviewer confirms it.

**Code extraction**
- **Props from imported types are not read.** Components whose props extend `ButtonHTMLAttributes`, `HTMLAttributes`, `Omit<...>`, or a type from another file: 14 diagnostics. Native props are missing.
- **Spread props** (`...rest`, 14 diagnostics) make the props list incomplete by design. The matcher should not count "property not found" against a component that spreads.
- **Dynamic class names.** 19 `className` expressions are not analysed.
- **No props type.** 8 components have none.
- **Pages and `App`** count as components (9 of 24). They have no Figma match, which is correct, but they inflate the count. Fix to consider: a configurable folder rule for screens.
- **`App` inherits page-wide tokens.** It imports a page stylesheet and gets 40 token references. Fix to consider: count only stylesheets a component imports directly.

**Figma side (the 16 unmatched)**
- **3 are not icons and have no code counterpart:** "Tab Item", "Page Indicator", "Home Indicator". The code has `TabBar` but no tab item.
- **10 are icons that the code's icon set does not contain:** `chevron-right`, `share-06`, `droplets-01`, `wifi`, `car-01`, `key-01`, `minus`, `plus`, `check-circle`, `mail-01`. Expected: a gap between the two icon sets.
- **3 are logos and a colour swatch**, excluded by the spec: "Mark / Apple logo, white", "Mark / Apple logo, black", "Mark / Google G, four colour".

**Not checked**
- **Token values.** Figma values are not in the scan, so value mismatches cannot be reported.
- **Review of the 25 matches.** Nobody has confirmed or rejected them yet on this data.

## Next steps

1. Review the 25 matches in the plugin (Confirm or Reject) and record each false positive with its evidence.
2. Decide what to do with the icon gap (10 icons missing from the code set) and the screen-folder rule.
3. Add token value comparison once the scan includes resolved values.
