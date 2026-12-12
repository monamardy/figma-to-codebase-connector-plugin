import { describe, expect, it } from "vitest";
import { inspect } from "node:util";
import { Secret } from "@fcc/core";
import { GitHubPatConnector, GitHubError, isSelected, parseLocation } from "../src/index.js";
import { SHA, TOKEN, fakeHttp, type Canned } from "./helpers.js";

const REPO = "/repos/acme/ds";
const FILTER = { include: ["src/**/*.tsx", "package.json"], exclude: ["**/*.test.tsx"], maxFileBytes: 1000 };

function connectorWith(routes: Parameters<typeof fakeHttp>[0]) {
  const fake = fakeHttp(routes);
  const connector = new GitHubPatConnector(new Secret(TOKEN), { http: fake.http });
  return { connector, calls: fake.calls };
}

describe("parseLocation", () => {
  it("accepts owner/repo", () => {
    expect(parseLocation("acme/ds-web.v2")).toEqual({ owner: "acme", repo: "ds-web.v2" });
  });

  it.each(["acme", "acme/", "a/b/c", "a/../b", "./x", "acme/ds;rm", ""])("rejects %j", (value) => {
    expect(() => parseLocation(value)).toThrow(GitHubError);
  });
});

describe("check", () => {
  it("reports read access and the default branch", async () => {
    const { connector, calls } = connectorWith({
      [REPO]: { body: { default_branch: "main", permissions: { pull: true } } },
    });
    const result = await connector.check("acme/ds");
    expect(result).toEqual({ ok: true, message: "Connected to acme/ds (default branch: main)." });
    expect(calls[0]?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("fails when the token has no read permission", async () => {
    const { connector } = connectorWith({ [REPO]: { body: { permissions: { pull: false } } } });
    expect((await connector.check("acme/ds")).ok).toBe(false);
  });

  it.each([
    [401, /rejected the token/],
    [404, /could not find/],
    [403, /read access/],
    [429, /rate limit/],
  ])("explains HTTP %i in plain words", async (status, pattern) => {
    const { connector } = connectorWith({ [REPO]: { status } });
    const result = await connector.check("acme/ds");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(pattern);
  });

  it("treats a 403 with zero remaining quota as a rate limit", async () => {
    const { connector } = connectorWith({
      [REPO]: { status: 403, headers: { "x-ratelimit-remaining": "0" } },
    });
    expect((await connector.check("acme/ds")).message).toMatch(/rate limit/);
  });

  it("returns a safe message when the network fails, even if the error text contains the token", async () => {
    const connector = new GitHubPatConnector(new Secret(TOKEN), {
      http: async () => {
        throw new Error(`socket hang up, Authorization: Bearer ${TOKEN}`);
      },
    });
    const result = await connector.check("acme/ds");
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Could not reach api.github.com/);
    expect(result.message).not.toContain(TOKEN);
  });

  it("rejects an invalid location without any request", async () => {
    const { connector, calls } = connectorWith({});
    const result = await connector.check("not a repo");
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe("listBranches", () => {
  it("follows pages until a short page and returns sorted names", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ name: `feature-${String(i).padStart(3, "0")}` }));
    const page2 = [{ name: "main" }, { name: "develop" }, { name: "beta" }];
    const { connector, calls } = connectorWith({
      [`${REPO}/branches?per_page=100&page=1`]: { body: page1 },
      [`${REPO}/branches?per_page=100&page=2`]: { body: page2 },
    });
    const names = await connector.listBranches("acme/ds");
    expect(names).toHaveLength(103);
    expect(names.slice(0, 3)).toEqual(["beta", "develop", "feature-000"]);
    expect(calls).toHaveLength(2);
  });
});

describe("listFiles", () => {
  const tree = {
    truncated: false,
    tree: [
      { path: "src/Button.tsx", type: "blob", size: 200 },
      { path: "src/Button.test.tsx", type: "blob", size: 200 },
      { path: "src/huge.tsx", type: "blob", size: 5000 },
      { path: "src/Card", type: "tree" },
      { path: "src/icons/Icon.png", type: "blob", size: 10 },
      { path: "package.json", type: "blob", size: 80 },
      { path: "docs/Guide.tsx", type: "blob", size: 10 },
    ],
  };

  it("resolves the commit once, then filters by include, exclude and size", async () => {
    const { connector, calls } = connectorWith({
      [`${REPO}/commits/main`]: { body: { sha: SHA } },
      [`${REPO}/git/trees/${SHA}?recursive=1`]: { body: tree },
    });
    const paths = await connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER);
    expect(paths).toEqual(["package.json", "src/Button.tsx"]);
    expect(calls.filter((c) => c.url.includes("/commits/"))).toHaveLength(1);
  });

  it("refuses a truncated tree", async () => {
    const { connector } = connectorWith({
      [`${REPO}/commits/main`]: { body: { sha: SHA } },
      [`${REPO}/git/trees/${SHA}?recursive=1`]: { body: { truncated: true, tree: [] } },
    });
    await expect(connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER)).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("rejects a commit response without a valid sha", async () => {
    const { connector } = connectorWith({ [`${REPO}/commits/main`]: { body: { sha: "not-a-sha" } } });
    await expect(connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER)).rejects.toMatchObject({
      code: "unexpected",
    });
  });
});

describe("readFile", () => {
  it("reads the raw file at the resolved commit", async () => {
    const { connector, calls } = connectorWith({
      [`${REPO}/commits/main`]: { body: { sha: SHA } },
      [`${REPO}/contents/src/Button.tsx?ref=${SHA}`]: { text: "export const Button = 1;" },
    });
    const text = await connector.readFile({ location: "acme/ds", ref: "main" }, "src/Button.tsx");
    expect(text).toBe("export const Button = 1;");
    const read = calls.find((c) => c.url.includes("/contents/"));
    expect(read?.headers.Accept).toBe("application/vnd.github.raw");
  });

  it.each(["../secrets.env", "/etc/passwd", "src/../../x.ts", "src\\x.ts", ""])("rejects path %j", async (path) => {
    const { connector, calls } = connectorWith({});
    await expect(connector.readFile({ location: "acme/ds", ref: "main" }, path)).rejects.toThrow(GitHubError);
    expect(calls).toHaveLength(0);
  });

  it("does not cache a failed commit lookup", async () => {
    let online = false;
    const routes = fakeHttp({
      [`${REPO}/commits/main`]: { body: { sha: SHA } },
      [`${REPO}/git/trees/${SHA}?recursive=1`]: { body: { truncated: false, tree: [] } },
    });
    const connector = new GitHubPatConnector(new Secret(TOKEN), {
      http: async (url, headers) => {
        if (!online) throw new Error("offline");
        return routes.http(url, headers);
      },
    });
    await expect(connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER)).rejects.toMatchObject({
      code: "network",
    });
    online = true;
    await expect(connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER)).resolves.toEqual([]);
  });
});

describe("isSelected", () => {
  it("treats an empty include list as everything", () => {
    expect(isSelected("anything/at/all.md", { include: [], exclude: [], maxFileBytes: 1 })).toBe(true);
  });

  it("lets exclude win over include", () => {
    expect(isSelected("src/a.test.tsx", FILTER)).toBe(false);
    expect(isSelected("src/a.tsx", FILTER)).toBe(true);
  });
});

describe("token handling and read-only shape", () => {
  it("never exposes the token through JSON, string or inspection", () => {
    const connector = new GitHubPatConnector(new Secret(TOKEN));
    expect(JSON.stringify(connector)).not.toContain(TOKEN);
    expect(String(connector)).not.toContain(TOKEN);
    expect(inspect(connector)).not.toContain(TOKEN);
  });

  it("has no write methods", () => {
    const names = Object.getOwnPropertyNames(GitHubPatConnector.prototype);
    expect(names.some((m) => /write|push|commit|create|update|delete|put|post|patch/i.test(m))).toBe(false);
  });

  it("keeps the token out of every error message across a failing run", async () => {
    const leaky: Canned = { status: 500, text: `token ${TOKEN}`, body: { message: TOKEN } };
    const { connector } = connectorWith({ [REPO]: leaky, [`${REPO}/commits/main`]: leaky });
    const messages: string[] = [];
    for (const attempt of [
      () => connector.check("acme/ds"),
      () => connector.listBranches("acme/ds"),
      () => connector.listFiles({ location: "acme/ds", ref: "main" }, FILTER),
    ]) {
      try {
        const result = await attempt();
        messages.push(JSON.stringify(result));
      } catch (error) {
        messages.push(String((error as Error).message));
      }
    }
    for (const message of messages) expect(message).not.toContain(TOKEN);
  });
});
