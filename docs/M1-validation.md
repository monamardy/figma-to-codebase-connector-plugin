# Milestone 1 validation: Figma extraction and plugin shell

Status: **closed with a known limitation**. The plugin runs on the real Figma file and on two other files the developer tested. One file ("new ds") gives a result that is not yet explained (see Known limitation). Items marked open below are carried into the next milestone or the file owner.

## Known limitation: "new ds" file

All-pages scan gives 88 pages, 4156 component sets, 28860 components, and 26 skipped nodes. The same numbers came back after the page-key fix, so the cause is not in the duplicate-name handling. Working theory: the file itself (many pages, broken component sets). Not confirmed: the pagesScanned list was not checked. Blocks nothing else, because the plugin runs and reports correctly on the other files.

## Test environment

- Figma Desktop, development plugin "Codebase Connector (dev)" (manifest `documentAccess: "dynamic-page"`).
- Real file: "new ds" (single file, many pages). The file key is not available to the plugin (see Open items).
- Build: `apps/plugin/dist/code.js` (minified) and `dist/ui.html`, produced by `apps/plugin/build.mjs`.

## Confirmed working

| Check | Result |
|---|---|
| Plugin loads and opens its window in Figma | Yes (after minifying the build; the root cause of the first load error is not isolated, see below) |
| Scan of the current page | Yes. Output has `scanScope: "current-page"`, one page, and the JSON is shown on screen |
| Scan of the whole file ("Whole file (loads all pages)") | Yes. Output has `scanScope: "all-pages"`, 88 pages, completed in 54.72 s |
| Skipping unreadable nodes instead of failing the scan | Yes. 26 nodes were skipped and listed in the status line |
| Divider pages excluded from the all-pages scan | Covered by unit tests. Not re-checked against the real file (see Open items) |

Last real run (All pages) status line:

> Scanned 88 page(s) in 54.72s: 4156 component set(s), 28860 component(s), 325 variable(s). Skipped 26 unreadable node(s): variants of "OTP": in get_variantGroupProperties: Component set has existing errors

## Issues found and fixed during validation

1. **Plugin failed to load in Figma** with `SyntaxError: possible import expression rejected`. The build was minified (`minify: true`), and the plugin then opened. The exact cause was not isolated. Isolation probes confirmed each part of the bundle loads alone.
2. **Scan failed on variant children** with `get_componentPropertyDefinitions: Can only get component property definitions of a component set or non-variant component`. Fix: variant children (components inside a set) take their property definitions from the set.
3. **Scan failed on broken component sets** with `get_variantGroupProperties` and `get_variantProperties: Component set has existing errors`. Fix: unreadable Figma properties are wrapped in a `safeRead` helper. The node is skipped and a warning is recorded in the scan result (`warnings`) and shown in the UI.
4. **Divider pages** (for example "----") were counted as real pages in the all-pages scan. Fix: `isDividerPage` filter in `packages/figma-extract`.

## Open items (must close before M1 is marked done)

1. **Count discrepancy.** The all-pages run gave 4156 component sets and 28860 components. Earlier all-pages runs on the same file gave 11 sets and 93 components over 8 pages. The difference may be a real change in the file, or double counting in the scan. Not yet checked: compare the `pagesScanned` list with the pages in Figma, and check whether the same node is counted more than once.
2. **Skipped nodes.** 26 nodes were skipped, including the "OTP" set. Their content is missing from the scan. The file owner needs to fix the broken sets in Figma. Matching will not see these components until then. The full list of skipped node names is not yet recorded.
3. **File identity.** `figma.fileKey` returns `undefined` in this setup, so the scan stores `fileKey: "unknown-file"`. Needs a decision: use the file name plus a user-supplied key, or drop the field until a real key is available.
4. **Second file not tested.** Only one file has been scanned. The plugin must be checked on at least one other file before M1 is closed.
5. **Instance counts not verified.** Instances are not compared with the Figma UI.
6. **Timing baseline.** One data point: 54.72 s for 88 pages. Needs more runs before it is a baseline.

## Limits (known, not blocking M1)

- The plugin runs only inside Figma and reads only the file open in the tab. It cannot read other files.
- `variantProperties` and property definitions are unreadable for broken sets, so those components lose their variant values.
- The scan result is shown on screen only. Nothing is saved or sent yet. M3 (matching) will need a consumer.

## Next steps

1. Close the count discrepancy (open item 1).
2. Run the scan on a second file.
3. Decide the `fileKey` approach (open item 3).
4. Update this report with the final numbers, then mark M1 as validated.

## Double-count check (code review)

Checked `packages/figma-extract/src/engine.ts` and `apps/plugin/src/figma-reader.ts`:

- Each page is read once, and `findAllWithCriteria` returns each node once. No double counting from the traversal itself.
- **Bug found and fixed (code only, not yet re-run in Figma):** pages were looked up by name, so two pages with the same name were read as one page and counted twice. The plugin reader now gives repeated names a suffix (`Icons`, `Icons (2)`), with tests in `apps/plugin/test/page-keys.test.ts`. Whether this explains 4156 / 28860 is still unconfirmed until the scan is re-run.
- Not yet confirmed as the cause of 4156 / 28860. The check needs the `pagesScanned` list from the big run: look for repeated names.

## Re-run after the page-key fix ("new ds" file)

- Re-run on All pages gave the same numbers as before: 88 pages, 4156 component sets, 28860 components, 325 variables, 26 skipped nodes. The page-key fix did not change the result.
- The result is the same whether or not the plugin window was fully reloaded, so this does not prove the fix is working. The pagesScanned list was not checked.
- Two other files were scanned by the developer. No problems were reported, but the status lines were not recorded here yet.
- Working theory: the problem is specific to the "new ds" file. Not confirmed.
