import { describe, expect, it } from "vitest";
import { uniquePageKeys } from "../src/page-keys.js";

describe("uniquePageKeys", () => {
  it("keeps names that are already unique", () => {
    expect(uniquePageKeys(["Cover", "Components"])).toEqual(["Cover", "Components"]);
  });

  it("suffixes repeated names in document order", () => {
    expect(uniquePageKeys(["Icons", "Cover", "Icons", "Icons"])).toEqual([
      "Icons",
      "Cover",
      "Icons (2)",
      "Icons (3)",
    ]);
  });

  it("never collides with a real page named like a suffix", () => {
    expect(uniquePageKeys(["Icons", "Icons (2)", "Icons"])).toEqual(["Icons", "Icons (2)", "Icons (3)"]);
  });

  it("returns one key per page, all distinct", () => {
    const keys = uniquePageKeys(["A", "A", "A", "B", "B"]);
    expect(keys).toHaveLength(5);
    expect(new Set(keys).size).toBe(5);
  });
});
