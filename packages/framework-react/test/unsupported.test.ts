import { describe, expect, it } from "vitest";
import { reactAdapter } from "../src/index.js";
import { snapshotOf } from "./helpers.js";

const react = { dependencies: { react: "18.3.1" } };

describe("unsupported or unusual syntax", () => {
  it("does not throw on a malformed file, and still returns an extraction", async () => {
    const result = await reactAdapter.extract(
      snapshotOf("src/Broken.tsx", "export function Broken( { return <div", react),
    );
    expect(Array.isArray(result.components)).toBe(true);
    expect(Array.isArray(result.diagnostics)).toBe(true);
  });

  it("does not throw on an empty file", async () => {
    const result = await reactAdapter.extract(snapshotOf("src/Empty.tsx", "", react));
    expect(result).toEqual({ components: [], stories: [], diagnostics: [] });
  });

  it("does not crash on a story file with no default export, and warns", async () => {
    const result = await reactAdapter.extract(
      snapshotOf("src/Lone.stories.tsx", "export const Solo = { args: { a: 1 } };", react),
    );
    expect(result.stories.map((s) => s.exportName)).toEqual(["Solo"]);
    expect(result.diagnostics).toContainEqual(
      expect.objectContaining({ severity: "warning", message: expect.stringContaining("no recognisable default export") }),
    );
  });

  it("reports a higher-order component factory it cannot follow, without inventing a component", async () => {
    const result = await reactAdapter.extract(
      snapshotOf(
        "src/Hoc.tsx",
        `export const WithTheme = (C: any) => (props: any) => <C {...props} theme="dark" />;`,
        react,
      ),
    );
    // WithTheme returns a function, not JSX at the top level: it is not recorded as a component.
    expect(result.components.map((c) => c.name)).not.toContain("WithTheme");
  });

  it("ignores a require() call without failing", async () => {
    const result = await reactAdapter.extract(
      snapshotOf(
        "src/Legacy.jsx",
        `const Legacy = require("./Other"); export function Wrap() { return <Legacy.Item />; }`,
        react,
      ),
    );
    expect(result.components.map((c) => c.name)).toEqual(["Wrap"]);
    expect(result.components[0]?.usesComponents).toEqual(["Legacy.Item"]);
  });

  it("does not analyse a file without react in the project as React (detection gate)", () => {
    const detection = reactAdapter.detect(snapshotOf("src/x.tsx", "", { dependencies: { vue: "3" } }));
    expect(detection.matched).toBe(false);
  });
});
