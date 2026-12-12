# Figma-to-Codebase Connector — Phase 1: Research & Architecture

Status: Milestone 0 scaffold in place (contracts, core extension points, tests). See [README.md](README.md) and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Decisions (confirmed)
1. **Framework:** React first, fully supported in the MVP (components, props, variants, styling, Storybook). The core stays framework-neutral; Vue, Angular and others arrive as new adapters. Nothing in `core` changes to add one.
2. **Connector:** GitHub with a read-only fine-grained PAT first. The connector interface is generic so a Local CLI connector can be added later.
3. **UI:** React + TypeScript, with lightweight dependencies. The Figma Plugin API layer is kept separate from the UI and talks to it through typed messages (`packages/contracts/src/messages.ts`).
4. **Distribution:** private team plugin first, designed for later public Figma Community release (manifest permissions, network declarations, onboarding, security).
5. **Credentials:** never exposed or logged. Tokens are wrapped in `Secret` and covered by tests.
Scope: a standalone, reusable Figma plugin that maps Figma design-system components and tokens to their code implementations. Nuzul is a validation dataset only.

---

## 1. Research findings (Figma side)

Sources: [Making network requests](https://developers.figma.com/docs/plugins/making-network-requests), [Plugin manifest](https://developers.figma.com/docs/plugins/manifest), [Migrating to dynamic page loading](https://developers.figma.com/docs/plugins/migrating-to-dynamic-loading), [Figma variables API](https://developers.figma.com/docs/plugins/api/figma-variables), [Figma help: local network access](https://help.figma.com/hc/en-us/articles/34458998159511-Local-network-access-in-Figma), [REST rate limits (help center)](https://help.figma.com/hc/en-us/articles/34963238552855-What-if-I-m-rate-limited).

| Capability | What we learned | Consequence for design |
|---|---|---|
| Manifest `documentAccess` | Must be `"dynamic-page"` for new plugins. Sync calls such as `getLocalVariables` and `getMainComponent` throw in this mode; use the async variants. | Use `getLocalVariablesAsync`, `getMainComponentAsync`, etc. |
| Page loading | `figma.loadAllPagesAsync()` is required before several document-wide calls and the `documentchange` event. Variables and styles can be read without it. | Scan only the current page or user-selected pages by default. Call `loadAllPagesAsync` only on explicit "scan whole file". |
| Network access | Declared in `manifest.json` under `networkAccess`. `allowedDomains` is required; `["none"]` blocks everything. Blocked calls fail with a CSP error. Local dev servers go in `devAllowedDomains`. | Only the GitHub API host and the local companion are listed. Production use of a localhost companion is a risk; see §6. |
| CORS | Separate from `networkAccess`. The remote server must allow the plugin origin to read responses. | Companion and any proxy must send CORS headers. |
| Sandbox | Plugin main thread (`code.js`) has the document API but no DOM. The UI runs in an iframe. Messages cross via `postMessage`. | Extraction runs in main; all network I/O and matching run in the UI iframe. |
| Figma REST API | Rate limits depend on endpoint tier, plan, seat type and where the file lives. Official help table: Tier 1 (file/node/image reads) is 6/month for View and Collab seats; Dev and Full seats get 10–20/min depending on plan. Enterprise and Tier 2/3 numbers could not be confirmed. | Do **not** use the REST API as the main Figma data source. Read the open file through the Plugin API, which runs in the user's session and avoids these limits. REST can be an optional later add-on for library files. |

Unverified and to be checked during Milestone 1: whether `findAllWithCriteria` works in dynamic-page mode without `loadAllPagesAsync`.

## 2. What runs where

| Concern | Runs in | Why |
|---|---|---|
| Read components, variants, properties, instances, variables, styles, descriptions | Plugin main thread (`code.js`) | Only place with Plugin API access |
| Serialize Figma data to a JSON `FigmaIndex` | Plugin main thread | Plain-object output, no Figma node references leave the sandbox |
| Connect to GitHub, talk to local companion, store settings | Plugin UI (iframe) | Only place with network access |
| Read repository files (GitHub) | GitHub provider, called from UI | Uses GitHub REST API via a user-authorised token |
| Read local files | Local companion CLI (Node) on `localhost` | The plugin cannot touch the filesystem |
| Parse code into a `CodeIndex` | Analysis engine; in companion (local) or UI worker (GitHub) | Same pure-TypeScript module in both places |
| Match Figma ↔ code, compare tokens, score confidence | Matching engine, pure TypeScript in the UI | No I/O, fully unit-testable |
| Persist mappings and decisions | UI → `figma.clientStorage` (per-user, per-file key) | Survives reloads; nothing stored in the Figma file itself |

Key decision: **Figma data never leaves the user's machine unless the user connects a GitHub repository**, and then only the Figma index is sent nowhere; the matcher runs locally in the UI.

## 3. Connection options

### A. GitHub provider (recommended first)
- Authentication: a GitHub App or OAuth flow needs a client secret, which a plugin cannot hold. Plan: **Phase 2 uses a fine-grained personal access token** entered by the user, stored only in `clientStorage`, never displayed or logged. **Phase 5 adds OAuth through a small hosted token-exchange service** (no secrets in the plugin).
- Access: list repos the token can read; user picks repo and branch; read tree via the git-trees API and file contents on demand.
- Network: `networkAccess.allowedDomains: ["api.github.com", "raw.githubusercontent.com"]` with a `reasoning` string.
- Read-only: no write scopes requested.

### B. Local companion (CLI, `npx figma-codebase-connector serve <dir>`)
- A Node process that binds to `127.0.0.1` only, with a random session token printed at startup and required in every request.
- Exposes only: a file list filtered by include/exclude globs and a size cap, and file contents for those paths. No write endpoints. Rejects paths that resolve outside the chosen root (symlink-safe).
- The user picks the folder in the terminal command, not in the plugin UI.
- Plugin connects via `fetch` to `http://127.0.0.1:<port>` with the token.

Option C (later): any other provider (GitLab, Bitbucket, a zip upload) implements the same `CodeSourceProvider` interface.

## 4. Architecture (monorepo, TypeScript)

```
figma-codebase-connector/
  packages/
    contracts/        Shared types + runtime validation (zod): FigmaIndex, CodeIndex, Mapping, Report
    figma-extract/    Plugin main-thread extraction (components, sets, variants, variables, styles)
    code-analysis/    Framework detection, parsers, token extraction, Storybook metadata
      detectors/      react, vue, angular, svelte, web-components (plug-in registry)
      styles/         css, scss, css-modules, tailwind, styled, vanilla-extract
    matching/         Name/property/variant/structure/token scoring, evidence, uncertainty
    tokens/           Token comparison (value, naming, missing, mismatch)
    persistence/      Mapping store, manual confirm/reject/override, audit log
    report/           JSON/CSV export, summary of inconsistencies
    providers/
      github/         CodeSourceProvider implementation
      local/          Companion server + client
  apps/
    plugin/           manifest.json, code.ts (main), ui/ (React or Preact UI)
    cli/              companion CLI entry point
  fixtures/           Small synthetic Figma JSON + small synthetic codebases (no Nuzul)
  docs/
```

Contracts first: `packages/contracts` defines the data shapes below, and every other package depends only on them.

### Data contracts (summary)

- **FigmaIndex**: `{ fileKey, fileName, pagesScanned[], components[], componentSets[], variables[], collections[], styles[], scanScope }`
  - Component: `{ id, name, key?, pageName, path[] (ancestor names), description, componentSetId?, variantProperties: {name: values[]}, properties: {name, type, defaultValue}[], instanceCount, usedTokens: TokenRef[], structure: {childTypes, childNames} }`
- **CodeIndex**: `{ provider, root, framework: {name, version, confidence}, components[], tokens[], stories[], docs[], styling[] }`
  - Code component: `{ id, name, exports[], filePath, line, props: {name, type, optional, literalUnion?}[], variants?: {prop, values[]}[], styleFiles[], tokenRefs[], storyPaths[], docPaths[] }`
- **Match**: `{ figmaId, codeId, score (0–1), tier: "suggested"|"likely"|"uncertain", evidence: Evidence[], missing: string[], status: "unreviewed"|"confirmed"|"rejected"|"overridden" }`
  - Rule: only `status === "confirmed"` is ever shown as a confirmed relationship. Everything else is labelled as a suggestion.

## 5. Matching engine (design, not implementation)

Signals, each producing evidence with a weight:
1. Name similarity (normalised tokens, case/separator-insensitive, optional synonyms config; no hardcoded product names).
2. Property overlap (Figma property names vs code prop names, with type compatibility).
3. Variant overlap (values like `primary`, `small` matched against literal unions and prop values).
4. Structure (child names/types vs JSX children or exported sub-components).
5. Token references (Figma variables used vs token names/values referenced in code styles).
6. Source metadata (Storybook title/story names, doc descriptions, file path segments).

Scoring: weighted sum, with penalties for missing evidence. Thresholds decide tier: `likely` ≥ 0.75 with at least two independent signals, `suggested` otherwise, `uncertain` when signals conflict. The UI always shows the evidence list and the missing-information list next to the score.

Token comparison: match Figma variables to code tokens by normalised value first (hex/RGB equality, px equality), then by name. Report: matched, missing in code, missing in Figma, value mismatch, naming inconsistency.

Each match must show evidence and uncertainty; the engine never promotes a match to confirmed on its own.

## 6. Risks and open questions

| Risk | Mitigation |
|---|---|
| Plugin network rules for a localhost companion in production may need a different declaration than `devAllowedDomains`. | Verify with a test plugin in Milestone 2 before depending on it. Fallback: the GitHub path only, or a local-file import (upload a zip/folder export). |
| `findAllWithCriteria` behaviour in dynamic-page mode is unconfirmed. | Test in Milestone 1; fall back to per-page traversal. |
| Rate limits for REST are unclear for Enterprise and Tier 2/3. | Avoid REST for the core flow. Confirm limits on the official rate-limits page before any REST feature. |
| Large Figma files: extraction time and payload size. | Scope selector (current page / selected frames / whole file); chunked messages; cap instances counted per component. |
| Large repos: GitHub API quota and browser memory for parsing. | Filter by framework-relevant paths first; fetch lazily; cache per commit SHA. |
| Parsing in the browser UI (TypeScript AST is large). | Start with lightweight parsers; evaluate a WASM parser only if needed. |
| Token leakage in logs or UI. | Redact in one shared logger; tokens stored only in `clientStorage`; never sent to the companion. |
| Overfitting to Nuzul. | Test set includes at least two synthetic fixtures with different frameworks and naming before Nuzul is used. |

Open questions for you:
1. Which first framework to support fully: React only (recommended for MVP), or React + Vue?
2. Is the MVP GitHub-only with a PAT, with the local companion in Phase 2 (as proposed), or do you want the local companion first?
3. Plugin UI stack: React/Preact, or plain TypeScript with a small component kit?
4. Distribution target: private (team) first, or Figma Community publication later? This affects the network declaration and review.

## 7. MVP scope (Phase 2 target)

In:
- Plugin with dashboard shell (Overview, Component Mapping, Design Tokens tabs; other tabs present but marked "coming next").
- Figma extraction of components, component sets, variant properties, variables, and collections on the current page or selected pages.
- One provider: GitHub via PAT, read-only, repo and branch picker.
- React codebase detection (TSX/JSX exports, props from TypeScript types, CSS Modules and Tailwind token detection, Storybook CSF titles).
- Basic matching with name + property + variant signals, confidence, evidence, and confirm/reject.
- Token comparison by name and value.
- JSON export of mappings.
- Tests for extraction (fixtures), matching, and token comparison.

Out of MVP: write-back to Figma or code, REST API for libraries, Vue/Angular, OAuth, full Storybook docs, local companion (Phase 2b).

## 8. Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Repo scaffold, TypeScript, lint, test runner, contracts with zod schemas | `npm test` runs with contract tests |
| M1 | Plugin shell with `documentAccess: dynamic-page`; extraction of components/variants/variables from a fixture file | Extraction runs in Figma on a synthetic file; tests on the JSON serializer pass; `findAllWithCriteria` question answered |
| M2 | Code analysis for a synthetic React project (exports, props, Storybook, token refs) | Snapshot tests on fixtures; framework detection tested |
| M3 | Matching engine + token comparison | Unit tests for each signal; scoring tests; no match marked confirmed without user action |
| M4 | UI: Overview, Component Mapping, Design Tokens, confirm/reject | Manual run against two different synthetic systems |
| M5 | GitHub provider (PAT) + Local companion (decision from open question 2) | Read-only access verified; token never appears in logs or UI |
| M6 | Nuzul validation: document false positives and misses, feed back into generic rules | Written evaluation report; no Nuzul names in code |
| M7 | Product readiness: reports, onboarding, error states, security review, distribution | Release checklist |

Recommended next step: confirm the open questions above, then start M0.
