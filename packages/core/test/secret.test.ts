import { describe, expect, it } from "vitest";
import { inspect } from "node:util";
import { Secret, redact } from "../src/index.js";

describe("Secret", () => {
  const token = "github_pat_SUPER_SECRET_VALUE";

  it("reveals the value only through reveal()", () => {
    expect(new Secret(token).reveal()).toBe(token);
  });

  it("never leaks through string conversion, JSON, or inspection", () => {
    const secret = new Secret(token);
    expect(String(secret)).not.toContain(token);
    expect(`${secret}`).not.toContain(token);
    expect(JSON.stringify({ secret })).not.toContain(token);
    expect(inspect(secret)).not.toContain(token);
  });

  it("rejects an empty value", () => {
    expect(() => new Secret("")).toThrow();
  });
});

describe("redact", () => {
  it("removes every secret value from a log line", () => {
    const secret = new Secret("ghp_abc123");
    const line = "GET https://api.github.com with token ghp_abc123 failed (ghp_abc123)";
    const out = redact(line, [secret]);
    expect(out).not.toContain("ghp_abc123");
    expect(out).toContain("[REDACTED]");
  });
});
