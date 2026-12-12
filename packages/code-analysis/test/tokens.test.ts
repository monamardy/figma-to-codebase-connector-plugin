import { describe, expect, it } from "vitest";
import { extractTokens, fromCssCustomProperties, fromJsonTokens, fromTsTokens } from "../src/index.js";

describe("CSS custom property tokens", () => {
  it("reads custom properties from :root and nested selectors", () => {
    const tokens = fromCssCustomProperties({
      path: "src/styles/tokens.css",
      content: ":root {\n  --color-brand: #0a7cff;\n  --space-2: 8px;\n}\n.dark { --color-brand: #000; }",
    });
    expect(tokens.map((t) => [t.name, t.value])).toEqual([
      ["color-brand", "#0a7cff"],
      ["space-2", "8px"],
      ["color-brand", "#000"],
    ]);
    expect(tokens[0]?.source).toBe("css-variable:src/styles/tokens.css");
  });

  it("ignores var() references, which are usages not definitions", () => {
    const tokens = fromCssCustomProperties({
      path: "a.css",
      content: ".x { color: var(--color-brand); }",
    });
    expect(tokens).toEqual([]);
  });

  it("keeps a value that contains a comma or a function", () => {
    const tokens = fromCssCustomProperties({
      path: "a.css",
      content: ":root { --shadow: 0 1px 2px rgba(0, 0, 0, 0.2); }",
    });
    expect(tokens[0]?.value).toBe("0 1px 2px rgba(0, 0, 0, 0.2)");
  });
});

describe("JSON token files", () => {
  it("flattens nested objects into dotted names and keeps numbers as strings", () => {
    const tokens = fromJsonTokens({
      path: "src/tokens/radius.tokens.json",
      content: JSON.stringify({ radius: { sm: "4px", pill: 999 }, elevation: { raised: { shadow: "0 1px" } } }),
    });
    expect(tokens.map((t) => [t.name, t.value])).toEqual([
      ["radius.sm", "4px"],
      ["radius.pill", "999"],
      ["elevation.raised.shadow", "0 1px"],
    ]);
  });

  it("skips arrays and booleans", () => {
    const tokens = fromJsonTokens({
      path: "tokens.json",
      content: JSON.stringify({ list: [1, 2], flag: true, name: "ok" }),
    });
    expect(tokens.map((t) => t.name)).toEqual(["name"]);
  });

  it("returns no tokens for invalid JSON instead of throwing", () => {
    expect(fromJsonTokens({ path: "tokens.json", content: "{ nope" })).toEqual([]);
  });
});

describe("TypeScript token objects", () => {
  it("reads an exported object literal, including as const", () => {
    const tokens = fromTsTokens({
      path: "src/tokens/tokens.ts",
      content: `export const tokens = { color: { brand: "#0a7cff" }, spacing: { 2: "8px" }, fontSize: 14 } as const;`,
    });
    expect(tokens.map((t) => [t.name, t.value])).toEqual([
      ["color.brand", "#0a7cff"],
      ["spacing.2", "8px"],
      ["fontSize", "14"],
    ]);
  });

  it("ignores a non-exported object and computed values", () => {
    const tokens = fromTsTokens({
      path: "src/tokens/tokens.ts",
      content: `const hidden = { a: "1" }; export const t = { b: hidden.a, c: "2" };`,
    });
    expect(tokens.map((t) => t.name)).toEqual(["c"]);
  });
});

describe("token file routing", () => {
  it("routes files by name and ignores unrelated files", () => {
    const tokens = extractTokens([
      { path: "src/styles/app.css", content: ":root { --a: 1px; }" },
      { path: "src/tokens/radius.tokens.json", content: '{"r":"4px"}' },
      { path: "src/tokens/tokens.ts", content: 'export const t = { c: "#fff" };' },
      { path: "src/components/Button.tsx", content: 'export const k = { notAToken: "x" };' },
    ]);
    expect(tokens.map((t) => t.name).sort()).toEqual(["a", "c", "r"]);
  });
});

describe("DTCG token files", () => {
  it("reads each $value leaf once, without its $type or $description metadata", () => {
    const file = {
      path: "tokens/semantic/color.tokens.json",
      content: JSON.stringify({
        button: { color: { background: { primary: { default: { $value: "#0a0", $type: "color", $description: "Use for primary" } } } } },
        space: { xs: { $value: 4, $type: "dimension" } },
        shadow: { $value: { x: 0 } },
      }),
    };
    const tokens = fromJsonTokens(file);
    expect(tokens.map((t) => t.name)).toEqual(["button.color.background.primary.default", "space.xs"]);
    expect(tokens.map((t) => t.value)).toEqual(["#0a0", "4"]);
  });
});
