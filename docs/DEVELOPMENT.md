# Development guide

## Requirements
- Node.js 20 or newer (tested on Node 26)
- npm 10 or newer
- Figma desktop app, for loading the plugin locally (from Milestone 1)

## Setup
```bash
npm install
npm test          # run all tests once
npm run test:watch
npm run typecheck # TypeScript check across all packages
npm run build    # bundles the plugin into apps/plugin/dist (code.js, ui.html)
```

## Loading the plugin in Figma (development)
1. Run `npm run build`.
2. In the Figma desktop app: Plugins → Development → Import plugin from manifest…, and choose `apps/plugin/manifest.json`.
3. Set the `id` in the manifest to the id Figma returns for your development plugin before testing networking.
4. Run the plugin on a file, pick a scope, and press Scan.

## Repository layout
```
packages/
  contracts/        JSON contracts (zod schemas + types). Depends on nothing internal.
  core/             Extension points: FrameworkAdapter, CodeSourceConnector, registries,
                    Secret, analysis pipeline. Knows no framework and no provider.
  figma-extract/    Figma extraction engine. Reads through the FigmaReader port (Milestone 1).
  code-analysis/    Framework-neutral codebase analysis: design tokens and CodeIndex assembly.
  framework-react/  React adapter: components, props, variants, styling, nested usage, Storybook (Milestone 2)
  connector-github/ GitHub PAT connector (read-only, stubs until Milestone 5)
apps/
  plugin/           Figma manifest, main thread, and UI (Milestone 1)
fixtures/
  synthetic-react-app/  Synthetic React project used as the analysis test fixture. Not product data.
docs/
  DEVELOPMENT.md    this file
  ARCHITECTURE.md   (at repo root) design and milestones
```

## Dependency rules
These rules keep the core reusable. Enforce them in review.

1. `contracts` imports nothing from this repo.
2. `core` imports only `contracts`. It must not import a framework package or a connector package.
3. Framework packages (`framework-*`) import `core` and `contracts`, never another framework package.
4. Connector packages (`connector-*`) import `core` and `contracts`, never a framework package.
5. `apps/*` may import anything, but business logic stays in packages, not in apps.
6. No package may contain a product-specific name (for example a validation project's component names). Validation data lives in `fixtures/` and in tests only.

## Adding a framework (for example Vue)
1. Create `packages/framework-vue/` with `package.json` (depends on `@fcc/core` and `@fcc/contracts`).
2. Export a `FrameworkAdapter` with `id: "vue"`, `detect()`, and `extractComponents()`.
3. Add a test file under `packages/framework-vue/test/`.
4. Register it where the plugin wires adapters. No change to `core` is needed.

## Adding a connector (for example a local CLI)
1. Create `packages/connector-local/` and implement `CodeSourceConnector`.
2. The connector must stay read-only: do not add write methods to the interface.
3. Register it where the plugin wires connectors. No change to `core` is needed.

## Credentials
- Wrap every token in `Secret` (from `@fcc/core`).
- Call `reveal()` only where an HTTP header is built.
- Never log, serialize, or show a token. Use `redact()` on any text that might contain one.
- Tests in `packages/core/test/secret.test.ts` and `packages/connector-github/test/credentials.test.ts` guard this.

## Figma sandbox notes
- The manifest uses `documentAccess: "dynamic-page"`. Use async APIs such as `getLocalVariablesAsync`.
- Call `figma.loadAllPagesAsync()` only on an explicit "whole file" scan.
- Network access is declared in `apps/plugin/manifest.json`. Only the domains listed there can be called.
- Main-thread code and UI code talk only through the typed messages in `packages/contracts/src/messages.ts`. Every incoming message is parsed with those schemas.

## Tests
- Test runner: Vitest. Test files live in `packages/*/test/` and `apps/*/test/`.
- Engines that must stay well tested: extraction, matching, and token comparison (from Milestone 1 onward).
- Use small synthetic fixtures. Do not use real product data in fixtures.

## Security checklist before a release
- [ ] `npm audit` shows no high or critical findings
- [ ] Manifest `networkAccess` lists only needed domains, with a clear `reasoning`
- [ ] No token appears in logs, UI, or exported reports
- [ ] Connectors are read-only
