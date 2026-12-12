import { describe, expect, it } from "vitest";
import { globMatches } from "../src/index.js";

describe("globMatches", () => {
  it.each([
    ["**/*.tsx", "src/a/Button.tsx", true],
    ["**/*.tsx", "Button.tsx", true],
    ["**/*.tsx", "Button.ts", false],
    ["src/*.ts", "src/a/b.ts", false],
    ["src/*.ts", "src/b.ts", true],
    ["src/?.ts", "src/ab.ts", false],
    ["src/?.ts", "src/a.ts", true],
    ["**/node_modules/**", "app/node_modules/react/index.js", true],
    ["**/node_modules/**", "app/src/index.js", false],
    ["package.json", "packages/x/package.json", false],
    ["file.v1.ts", "file.v1.ts", true],
    ["file.v1.ts", "fileXv1ts", false],
  ])("%s vs %s → %s", (glob, path, expected) => {
    expect(globMatches(glob, path)).toBe(expected);
  });
});
