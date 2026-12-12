import { describe, expect, it } from "vitest";
import { CodeComponentSchema } from "@fcc/contracts";
import { reactAdapter } from "../src/index.js";
import { snapshotFromDirectory, SYNTHETIC_APP } from "./helpers.js";

/** End-to-end extraction over the synthetic React project (realistic mix of patterns). */
const extraction = reactAdapter.extract(snapshotFromDirectory(SYNTHETIC_APP));

async function component(name: string) {
  const { components } = await extraction;
  const found = components.find((c) => c.name === name);
  if (!found) throw new Error(`component ${name} not extracted`);
  return found;
}

describe("synthetic React project: components and exports", () => {
  it("finds every real component and nothing that is not one", async () => {
    const { components } = await extraction;
    expect(components.map((c) => c.name).sort()).toEqual(
      ["AvatarBase", "BadgeList", "Button", "Card", "CardHeader", "Dynamic", "Icon", "LegacyInput"].sort(),
    );
  });

  it("does not record an uppercase object with no JSX as a component", async () => {
    const { components } = await extraction;
    expect(components.some((c) => c.name === "Config")).toBe(false);
  });

  it("records the export names of a named export and a default export", async () => {
    const icon = await component("Icon");
    expect(icon.exported).toBe(true);
    expect(icon.exportNames).toEqual(["Icon", "default"]);
    expect(icon.declaration).toBe("function");
  });

  it("records an arrow component typed with React.FC", async () => {
    const card = await component("Card");
    expect(card.declaration).toBe("arrow");
    expect(card.exportNames).toEqual(["Card"]);
  });

  it("records a memo-wrapped component under its base name, with the wrapper and the exported alias", async () => {
    const avatar = await component("AvatarBase");
    expect(avatar.wrappers).toEqual(["memo"]);
    expect(avatar.exported).toBe(true);
    expect(avatar.exportNames).toContain("Avatar");
  });

  it("records a plain JavaScript class component with a render method", async () => {
    const input = await component("LegacyInput");
    expect(input.declaration).toBe("class");
    expect(input.filePath.endsWith(".jsx")).toBe(true);
  });

  it("gives every record a valid shape and a confidence between 0 and 1", async () => {
    const { components } = await extraction;
    for (const c of components) {
      expect(CodeComponentSchema.safeParse(c).success).toBe(true);
      expect(c.confidence).toBeGreaterThan(0);
      expect(c.confidence).toBeLessThanOrEqual(1);
      expect(c.evidence.length).toBeGreaterThan(0);
    }
  });
});

describe("synthetic React project: props and variants", () => {
  it("merges props from a local interface that extends another local interface", async () => {
    const button = await component("Button");
    expect(button.props.map((p) => p.name)).toEqual(
      expect.arrayContaining(["label", "disabled", "variant", "size", "iconLeft", "onPress"]),
    );
  });

  it("reads destructuring defaults as defaults and marks them optional", async () => {
    const button = await component("Button");
    const size = button.props.find((p) => p.name === "size");
    expect(size).toMatchObject({ optional: true, defaultValue: '"md"' });
    const label = button.props.find((p) => p.name === "label");
    expect(label?.optional).toBe(false);
  });

  it("resolves a variant union through a local type alias", async () => {
    const button = await component("Button");
    expect(button.variants).toEqual(
      expect.arrayContaining([
        { prop: "variant", values: ["primary", "secondary"] },
        { prop: "size", values: ["sm", "md", "lg"] },
      ]),
    );
  });

  it("does not treat a boolean prop as a variant", async () => {
    const button = await component("Button");
    expect(button.variants.some((v) => v.prop === "disabled" || v.prop === "iconLeft")).toBe(false);
  });

  it("reads props from a typed literal union in an inline type", async () => {
    const badge = await component("BadgeList");
    expect(badge.variants).toEqual([{ prop: "tone", values: ["neutral", "success", "warning"] }]);
  });

  it("does not resolve a props type imported from another file, and says so", async () => {
    const card = await component("Card");
    expect(card.evidence).toContain("props type unresolved");
    expect(card.confidence).toBeLessThan(0.95);
    const { diagnostics } = await extraction;
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        filePath: "src/components/Card/Card.tsx",
        severity: "warning",
        message: expect.stringContaining('"CardProps" is not declared in this file'),
      }),
    );
  });

  it("reports a class component with no props type as having no extractable props", async () => {
    const { diagnostics } = await extraction;
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        filePath: "src/components/LegacyInput/LegacyInput.jsx",
        message: expect.stringContaining('"LegacyInput" declares no props type'),
      }),
    );
  });
});

describe("synthetic React project: styling and token references", () => {
  it("detects CSS Modules, reads class names, and records the stylesheet path", async () => {
    const button = await component("Button");
    expect(button.styling.approaches).toEqual(expect.arrayContaining(["css-modules", "inline-style"]));
    expect(button.styling.styleFiles).toEqual(["src/components/Button/Button.module.css"]);
    expect(button.styling.cssModuleClasses).toEqual(["root"]);
  });

  it("detects Tailwind utilities from className strings when Tailwind is a project dependency", async () => {
    const badge = await component("BadgeList");
    expect(badge.styling.approaches).toEqual(["tailwind"]);
    expect(badge.styling.classNames).toEqual(
      expect.arrayContaining(["flex", "gap-2", "rounded-full", "bg-gray-100"]),
    );
  });

  it("lists token references, outermost access only, and CSS variables used in inline styles", async () => {
    const button = await component("Button");
    // --color-brand and --radius-md come from the imported Button.module.css, linked by linkStylesheetTokens.
    expect(button.tokenRefs).toEqual(["--color-brand", "--radius-md", "--space-2", "tokens.color.brand"]);
  });

  it("does not report a dynamic CSS Modules key as a resolved class", async () => {
    const dynamic = await component("Dynamic");
    expect(dynamic.styling.cssModuleClasses).toEqual([]);
    expect(dynamic.styling.approaches).toContain("css-modules");
    const { diagnostics } = await extraction;
    const messages = diagnostics.filter((d) => d.filePath.endsWith("Dynamic.tsx")).map((d) => d.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringContaining('"dynamicKey" cannot be resolved statically'),
        expect.stringContaining('"weight" cannot be resolved statically'),
      ]),
    );
  });
});

describe("synthetic React project: nested components and exports", () => {
  it("records which components a component renders", async () => {
    expect((await component("Button")).usesComponents).toEqual(["Icon"]);
    expect((await component("Card")).usesComponents).toEqual(["Button"]);
  });

  it("records a named export that is not the declaration name", async () => {
    const { components } = await extraction;
    const header = components.find((c) => c.name === "CardHeader");
    expect(header?.exportNames).toEqual(["CardHeader"]);
  });

  it("reports an anonymous default export of JSX instead of guessing a name", async () => {
    const { diagnostics } = await extraction;
    expect(diagnostics).toContainEqual(
      expect.objectContaining({
        filePath: "src/components/Dynamic/Dynamic.tsx",
        message: expect.stringContaining("Anonymous default export of JSX"),
      }),
    );
  });
});

describe("synthetic React project: Storybook stories", () => {
  it("reads titles, linked components and args from object stories", async () => {
    const { stories } = await extraction;
    const primary = stories.find((s) => s.exportName === "Primary");
    expect(primary).toMatchObject({
      filePath: "src/components/Button/Button.stories.tsx",
      title: "Components/Button",
      componentName: "Button",
      args: ["label", "variant"],
    });
  });

  it("reads args assigned after declaration", async () => {
    const { stories } = await extraction;
    expect(stories.find((s) => s.exportName === "Legacy")?.args).toEqual(["label"]);
  });

  it("records a legacy Template.bind story without args and says why", async () => {
    const { stories, diagnostics } = await extraction;
    expect(stories.find((s) => s.exportName === "Legacy")).toBeDefined();
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ severity: "info", message: expect.stringContaining("Template.bind") }),
    );
  });

  it("finds stories in every story file", async () => {
    const { stories } = await extraction;
    expect(new Set(stories.map((s) => s.title))).toEqual(new Set(["Components/Button", "Components/Card"]));
  });
});

describe("synthetic React project: file selection", () => {
  it("skips test and declaration files, and never reads node_modules", async () => {
    const snapshot = snapshotFromDirectory(SYNTHETIC_APP);
    snapshot.files.push(
      { path: "src/components/Button/Button.test.tsx", content: "export function ButtonTest() { return <div/>; }" },
      { path: "src/types.d.ts", content: "export declare function Ghost(): JSX.Element;" },
      { path: "node_modules/x/index.tsx", content: "export function Vendor() { return <div/>; }" },
    );
    const { components } = await reactAdapter.extract(snapshot);
    const names = components.map((c) => c.name);
    expect(names).not.toContain("ButtonTest");
    expect(names).not.toContain("Ghost");
    expect(names).not.toContain("Vendor");
  });
});
