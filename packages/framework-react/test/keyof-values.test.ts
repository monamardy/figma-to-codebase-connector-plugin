import { describe, expect, it } from "vitest";
import { AdapterRegistry, analyzeSnapshot, type ProjectSnapshot } from "@fcc/core";
import { reactAdapter } from "../src/index.js";

const project: ProjectSnapshot = {
  packageJson: { dependencies: { react: "18.3.1" } },
  files: [
    {
      path: "src/Icon.tsx",
      content: [
        "const paths = { heart: 'M0 0', 'bell-01': 'M1 1' };",
        "export type IconName = keyof typeof paths;",
        "export function Icon({ name }: { name: IconName }) {",
        "  return <svg><path d={paths[name]} /></svg>;",
        "}",
        "",
      ].join("\n"),
    },
  ],
};

describe("keyof typeof object literal", () => {
  it("reads the keys of a local object literal as the prop's values", async () => {
    const result = await analyzeSnapshot(project, new AdapterRegistry().register(reactAdapter));
    const icon = result.extraction.components.find((c) => c.name === "Icon");
    expect(icon?.variants).toEqual([{ prop: "name", values: ["heart", "bell-01"] }]);
  });
});
