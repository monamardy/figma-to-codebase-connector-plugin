import { describe, expect, it } from "vitest";
import { Secret } from "@fcc/core";
import { GitHubPatConnector } from "../src/index.js";

/**
 * Optional live check against a real repository, read-only.
 * Runs only when both variables are set in the shell, for example:
 *   FCC_GITHUB_TOKEN=... FCC_GITHUB_REPO=owner/repo npx vitest run packages/connector-github
 * The token is never printed. Nothing runs in CI unless these are set.
 */
const token = process.env.FCC_GITHUB_TOKEN;
const repo = process.env.FCC_GITHUB_REPO;
const live = Boolean(token && repo);

describe.skipIf(!live)("live GitHub read-only check", () => {
  it("connects, lists branches and reads one file", async () => {
    const connector = new GitHubPatConnector(new Secret(token ?? "unset"));
    const check = await connector.check(repo ?? "");
    expect(check.message).not.toContain(token ?? "");
    expect(check.ok).toBe(true);

    const branches = await connector.listBranches(repo ?? "");
    expect(branches.length).toBeGreaterThan(0);

    const files = await connector.listFiles(
      { location: repo ?? "", ref: branches[0] ?? "" },
      { include: ["package.json"], exclude: [], maxFileBytes: 200_000 },
    );
    if (files.includes("package.json")) {
      const text = await connector.readFile({ location: repo ?? "", ref: branches[0] ?? "" }, "package.json");
      expect(text.length).toBeGreaterThan(0);
    }
  });
});
