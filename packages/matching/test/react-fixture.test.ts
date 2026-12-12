import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FigmaIndexSchema, type FigmaIndex } from "@fcc/contracts";
import { AdapterRegistry, analyzeSnapshot, type ProjectSnapshot } from "@fcc/core";
import { reactAdapter } from "@fcc/framework-react";
import { buildCodeIndex } from "@fcc/code-analysis";
import { matchIndexes } from "../src/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const FIXTURE = resolve(here, "../../../fixtures/synthetic-react-app");

function readProject(root: string): ProjectSnapshot {
  const files: { path: string; content: string }[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files.push({ path: relative(root, full).split("\\").join("/"), content: readFileSync(full, "utf8") });
    }
  };
  walk(root);
  const pkg = files.find((f) => f.path === "package.json");
  return { files, packageJson: pkg ? (JSON.parse(pkg.content) as Record<string, unknown>) : undefined };
}

/**
 * Hand-written Figma index that mirrors the synthetic React components.
 * It is NOT read from a real Figma file: it shows how the matcher behaves on
 * a plausible design system, not whether the two sides really agree.
 */
const FIGMA: FigmaIndex = FigmaIndexSchema.parse({
  schemaVersion: 1,
  fileKey: "fixture",
  fileName: "Synthetic design system",
  scanScope: "all-pages",
  pagesScanned: ["Components"],
  componentSets: [
    {
      id: "set-button",
      name: "Button",
      pageName: "Components",
      variantGroups: [
        { name: "Variant", values: ["primary", "secondary"] },
        { name: "Size", values: ["sm", "md", "lg"] },
      ],
      properties: [
        { name: "Label", type: "TEXT" },
        { name: "Icon left", type: "BOOLEAN" },
      ],
    },
    {
      id: "set-avatar",
      name: "Avatar",
      pageName: "Components",
      variantGroups: [{ name: "Size", values: ["small", "large"] }],
      properties: [{ name: "Image", type: "INSTANCE_SWAP" }],
    },
    {
      id: "set-badge",
      name: "Badge",
      pageName: "Components",
      variantGroups: [{ name: "Tone", values: ["neutral", "success", "warning"] }],
      properties: [{ name: "Label", type: "TEXT" }],
    },
    {
      id: "set-icon",
      name: "Icon",
      pageName: "Components",
      variantGroups: [{ name: "Name", values: ["arrow", "close", "check"] }],
      properties: [],
    },
  ],
  components: [
    {
      id: "card",
      name: "Card",
      pageName: "Components",
      variantValues: {},
      properties: [
        { name: "Title", type: "TEXT" },
        { name: "Elevated", type: "BOOLEAN" },
        { name: "Footer", type: "BOOLEAN" },
      ],
    },
    { id: "tooltip", name: "Tooltip", pageName: "Components", variantValues: {}, properties: [] },
  ],
  variables: [],
});

describe("matching the synthetic React fixture against a Figma index", () => {
  it("matches the React components and reports the rest honestly", async () => {
    const adapters = new AdapterRegistry().register(reactAdapter);
    const result = await analyzeSnapshot(readProject(FIXTURE), adapters);
    const code = buildCodeIndex(result, { connectorId: "local-fixture", location: "synthetic-react-app", ref: "working-tree" });

    const { matches, unmatchedFigmaIds } = matchIndexes(FIGMA, code);
    const byFigma = Object.fromEntries(matches.map((m) => [m.figmaId, m]));
    const codeName = (id: string) => code.components.find((c) => c.id === id)?.name;

    // Button: name, label/icon properties and both variant axes agree.
    expect(codeName(byFigma["set-button"]!.codeId)).toBe("Button");
    expect(byFigma["set-button"]!.tier).toBe("likely");

    // Card: name and properties agree, no variants on either side.
    expect(codeName(byFigma["card"]!.codeId)).toBe("Card");

    // Icon: the "name" variant axis maps to the code's name prop.
    expect(codeName(byFigma["set-icon"]!.codeId)).toBe("Icon");

    // Avatar and Badge: only partial name matches, so not "likely".
    expect(codeName(byFigma["set-avatar"]!.codeId)).toBe("AvatarBase");
    expect(byFigma["set-avatar"]!.tier).not.toBe("likely");
    expect(codeName(byFigma["set-badge"]!.codeId)).toBe("BadgeList");
    expect(byFigma["set-badge"]!.tier).not.toBe("likely");

    // Tooltip has no code counterpart: reported, not guessed.
    expect(unmatchedFigmaIds).toEqual(["tooltip"]);
    expect(matches.every((m) => m.status === "unreviewed")).toBe(true);
  });
});
