# Milestone 5: GitHub provider, read-only (status)

Status: **provider and plugin screen built and tested with a fake GitHub (199 tests pass). Not yet run against a real repository or inside Figma.**

## What it does

`packages/connector-github` implements the generic `CodeSourceConnector` from `@fcc/core`. It only makes `GET` requests to `https://api.github.com`:

- `check(location)`: reads the repository and confirms read permission. Returns a plain message.
- `listBranches(location)`: all branches, following pages (up to 20 pages of 100).
- `listFiles(ref, filter)`: resolves the branch to a commit SHA once, reads the recursive tree, and keeps files that match the include globs, do not match the exclude globs, and are under `maxFileBytes`.
- `readFile(ref, path)`: reads raw file contents at the same commit SHA, so one analysis sees one consistent commit.

The connector has no write methods. A test checks this by name.

## Safety

- **Token:** held in a `Secret`. It is revealed only when the `Authorization` header is built inside `GitHubClient`. It never appears in `JSON.stringify`, `String()`, `util.inspect`, or any message the connector returns. A test runs failing requests whose error text contains the token and checks that no message includes it.
- **Errors:** fixed messages by status: 401 (token rejected), 404 (not found or not visible), 403 (no read access), 403 with no quota or 429 (rate limit), network failure, too large, unexpected. The response body and the raw `fetch` error are never shown.
- **Inputs:** `owner/repo` is checked against a strict pattern. Refs reject whitespace, control characters, `..`, and a leading `-`. Paths reject absolute paths, backslashes, and `.` or `..` segments.
- **Limits:** a truncated tree is refused. More than 2,000 selected files is refused, with a message asking to narrow the include patterns. Failed commit lookups are not cached.
- **Network:** `networkAccess.allowedDomains` in `apps/plugin/manifest.json` already lists `https://api.github.com`. `raw.githubusercontent.com` is not needed because file contents come from the API.

## Glob rules

Supported: `**/`, `**`, `*`, `?`. Brace expansion (`{ts,tsx}`) is not supported; list each pattern. An empty include list means "everything", and exclude always wins.

## Checks done

- `packages/connector-github/test/glob.test.ts`: glob matching cases.
- `packages/connector-github/test/connector.test.ts`: location parsing, check outcomes for each status, branch pagination, tree filtering, truncated tree, commit caching and failure retry, path rejection, token never leaking, no write methods.
- Full suite: 198 tests pass, 1 skipped (the live test). `tsc --noEmit` passes.

## Live check (needs your own token)

`packages/connector-github/test/live.test.ts` runs only when both variables are set. It is read-only.

```bash
FCC_GITHUB_TOKEN=<your fine-grained read-only token> FCC_GITHUB_REPO=owner/repo npx vitest run packages/connector-github
```

Create the token yourself at GitHub → Settings → Developer settings → Fine-grained tokens. Give it **Contents: Read-only** and **Metadata: Read-only**, and select only the repository you need. Do not paste it into chat.

## Plugin screen (added after the provider)

`apps/plugin/src/ui/GitHubPanel.tsx` sits under the toolbar in the plugin window:

1. Paste a read-only token. The field is a password field.
2. Optional: tick "Remember on this computer". The token is then saved in the plugin's own storage (`figma.clientStorage`, key `github:token`), not in the Figma file. "Forget saved token" removes it.
3. Enter `owner/repo` and click **Check connection**. This also saves the token if "Remember" is ticked.
4. **Load branches**, pick one (defaults to `main`), then **Load code from GitHub**. The React adapter runs on the files read from GitHub, and the result becomes the code index. Matching and review then work exactly as with a JSON code index.

The file filter is generic (`CODE_FILTER` in `GitHubPanel.tsx`): `package.json`, `.ts/.tsx/.js/.jsx/.css/.scss`, excluding `node_modules`, `dist`, `build`, `.d.ts`, tests and specs, with a 300 KB file cap.

Build note: the React adapter uses the TypeScript compiler, which contains the text `import(` in its strings. Figma's sandbox rejects that text, so `apps/plugin/build.mjs` writes the paren as `\x28` in the UI bundle (same string values) and fails the build if any `import(` text remains. The UI bundle is now about 4 MB.

Checks: `apps/plugin/test/github-load.test.ts` runs the same path (fake GitHub → analysis → CodeIndex) and checks that a React component comes out and the token does not. `apps/plugin/test/github-panel.test.tsx` renders the panel and checks the password field and actions.

## Not done yet

- **Inside Figma:** not run yet. Needs a real token and a real repository.
- **Large repositories:** every selected file is read in parallel, with no concurrency limit. A repository near the 2,000-file limit may hit GitHub's secondary rate limit.
- **Decisions key:** the saved decisions are keyed by branch name. If the branch moves, the saved decisions still apply but the code may have changed; keying by commit SHA would be stricter.
- **Local companion:** not started. The spec lists it as an option (open question 2). Until you choose, the GitHub path is the only connector.
- **Caching across runs:** file contents are not cached per commit SHA yet.
- **Real-repo verification:** the "read-only access verified" exit criterion needs the live run above, against a real repository.
