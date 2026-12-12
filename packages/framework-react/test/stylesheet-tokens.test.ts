import { describe, expect, it } from "vitest";
import { AdapterRegistry, analyzeSnapshot, type ProjectSnapshot } from "@fcc/core";
import { reactAdapter } from "../src/index.js";

const project: ProjectSnapshot = {
  packageJson: { dependencies: { react: "18.3.1" } },
  files: [
    {
      path: "src/Badge.tsx",
      content: "import './Badge.css';\nexport function Badge({ label }: { label: string }) {\n  return <span className=\"badge\">{label}</span>;\n}\n",
    },
    { path: "src/Badge.css", content: ".badge { color: var(--color-info); padding: var(--space-compact, 4px); }\n" },
  ],
};

describe("token references from stylesheets", () => {
  it("adds var(--x) used in a component's own stylesheet to tokenRefs", async () => {
    const registry = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot(project, registry);
    const badge = result.extraction.components.find((c) => c.name === "Badge");
    expect(badge?.tokenRefs).toEqual(["--color-info", "--space-compact"]);
  });

  it("does not add tokens from a stylesheet the component does not import", async () => {
    const other: ProjectSnapshot = {
      packageJson: { dependencies: { react: "18.3.1" } },
      files: [
        { path: "src/Badge.tsx", content: "export function Badge() {\n  return <span>x</span>;\n}\n" },
        { path: "src/Other.css", content: ".x { color: var(--color-danger); }\n" },
      ],
    };
    const result = await analyzeSnapshot(other, new AdapterRegistry().register(reactAdapter));
    expect(result.extraction.components[0]?.tokenRefs).toEqual([]);
  });
});
