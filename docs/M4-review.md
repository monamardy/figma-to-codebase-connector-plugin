# Milestone 4: review UI (status)

Status: **built and checked by rendering and tests. Not yet run inside Figma or a browser.**

## What it does

The plugin window now has three screens (React 18 + TypeScript, `apps/plugin/src/ui`):

- **Overview:** the Figma file, the loaded code index, match counts by tier, and the user's decision counts.
- **Component Mapping:** each match with its Figma name, code name and file, score, tier, evidence, and missing items. Buttons: Confirm, Reject, Change code (pick another code component), Reset. A filter shows all, unreviewed, confirmed, rejected, or overridden.
- **Design Tokens:** matched variables and tokens, Figma variables with no token, and code tokens with no variable.

Scan Figma and loading a code index (JSON file picker) feed the same matching engine as the tests. Decisions are made only from clicks, and each one sets `reviewedBy: "user"` (`packages/matching/src/review.ts`).

## Checks done

- `packages/matching/test/review.test.ts`: confirm, reject, override, reset, and the summary counts.
- `apps/plugin/test/ui-screens.test.tsx`: the three screens render with real results for both synthetic systems (server-side render, no browser).
- `packages/matching/test/m4-systems.test.ts`: both systems' indexes pass their contracts and every match starts as `unreviewed`.
- Full suite: 152 tests pass, `tsc --noEmit` passes, `apps/plugin` builds to `dist/code.js` and `dist/ui.html` with no `import(` text.

## Two synthetic systems

Code indexes are in `fixtures/m4-validation/` (generated from the React projects). Figma indexes there are hand-written, not read from a Figma file.

| | System A (`fixtures/synthetic-react-app`) | System B (`fixtures/synthetic-react-app-b`) |
|---|---|---|
| Matches | Card → Card (likely, 0.80), Button → Button (likely, 1.00), Icon → Icon (likely, 0.85), Avatar → AvatarBase (suggested, 0.50), Badge → BadgeList (suggested, 0.50) | Chip → Chip (likely, 1.00), Switch → Toggle (uncertain, 0.45) |
| No candidate | Tooltip | Banner |
| Tokens matched | space/4 → space-4 | color/info → color-info, space/compact → space-compact |
| Figma-only variables | color/brand/primary | radius/lg |

Notes:
- System B's "Switch" matches "Toggle" only through properties and variants (name differs). The tier is `uncertain`, which is the honest answer.
- System A's `color/brand/primary` does not match the code token `color-brand`, because the normalized names differ. Known limit.

## Not done yet

- **Persistence:** decisions are kept in memory only. They are lost on reload. Planned: `figma.clientStorage` per file (ARCHITECTURE §5).
- **Export:** no JSON export of decisions yet (planned in the spec). Figma may block browser downloads from the plugin window, so this needs a check.
- **Manual run:** not run in Figma or in a browser. Needs the user to load the plugin and try both systems (the code index is loaded from `fixtures/m4-validation/*.code-index.json`).
- **Source:** the code index comes from a file for now. GitHub source is M5.

## Save and export (added after the first M4 run)

- **Save:** decisions are saved per Figma file name and code source (`location` and `ref`) in the plugin storage of the user (`figma.clientStorage`), not in the Figma file. They are restored when the same file and code index are loaded again. A saved decision only applies if the matcher still picks the same code component; otherwise it is reported as skipped.
- **Export:** "Export decisions" downloads `codebase-connector-mappings.json` with only the reviewed mappings (confirmed, rejected, overridden), with names, scores and the code source. The JSON is also shown in the window in case the download is blocked. Not yet checked inside Figma.
- Tests: `packages/matching/test/persist.test.ts` (save, restore, skip, corrupt data, export). Full suite: 157 tests pass.
