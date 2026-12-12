import { describe, expect, it } from "vitest";
import { FigmaIndexSchema } from "@fcc/contracts";
import { scanFigmaFile, resolveScanPages, isDividerPage } from "../src/index.js";
import { FakeReader, SAMPLE_PAGES } from "./fixtures.js";

describe("scope handling", () => {
  it("current-page reads only the current page and never loads all pages", async () => {
    const reader = new FakeReader();
    const index = await scanFigmaFile(reader, { scope: "current-page" });

    expect(reader.pagesRead).toEqual(["Components"]);
    expect(reader.allPagesLoaded).toBe(false);
    expect(index.pagesScanned).toEqual(["Components"]);
  });

  it("selected-pages reads only the chosen pages", async () => {
    const reader = new FakeReader();
    const index = await scanFigmaFile(reader, {
      scope: "selected-pages",
      selectedPages: ["Icons"],
    });

    expect(reader.pagesRead).toEqual(["Icons"]);
    expect(index.components.map((c) => c.name)).toEqual(["Icon/Arrow"]);
  });

  it("all-pages loads every page and reads each one", async () => {
    const reader = new FakeReader();
    const index = await scanFigmaFile(reader, { scope: "all-pages" });

    expect(reader.allPagesLoaded).toBe(true);
    expect(reader.pagesRead).toEqual(["Components", "Archive", "Icons"]);
    expect(index.pagesScanned).toEqual(["Components", "Archive", "Icons"]);
  });

  it("rejects selected-pages without a page list", () => {
    expect(() => resolveScanPages(new FakeReader(), { scope: "selected-pages" })).toThrow(
      /at least one page/,
    );
  });

  it("rejects unknown page names before reading anything", async () => {
    const reader = new FakeReader();
    await expect(
      scanFigmaFile(reader, { scope: "selected-pages", selectedPages: ["Nope"] }),
    ).rejects.toThrow(/Unknown page\(s\): Nope/);
    expect(reader.pagesRead).toEqual([]);
  });
});

describe("component sets and variants", () => {
  it("groups variants under their component set with variant values per component", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });

    const set = index.componentSets.find((s) => s.id === "set-button");
    expect(set?.variantGroups).toEqual([
      { name: "size", values: ["sm", "md"] },
      { name: "state", values: ["default", "disabled"] },
    ]);

    const sm = index.components.find((c) => c.id === "btn-sm-default");
    expect(sm?.componentSetId).toBe("set-button");
    expect(sm?.variantValues).toEqual({ size: "sm", state: "default" });
  });

  it("keeps standalone components and their boolean properties", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });

    const card = index.components.find((c) => c.name === "Card");
    expect(card?.componentSetId).toBeUndefined();
    expect(card?.properties).toEqual([{ name: "Show header", type: "BOOLEAN", defaultValue: "true" }]);
  });
});

describe("instance counts", () => {
  it("counts instances per component on the scanned pages", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });

    expect(index.components.find((c) => c.id === "btn-md-default")?.instanceCount).toBe(2);
    expect(index.components.find((c) => c.id === "card")?.instanceCount).toBe(1);
    expect(index.components.find((c) => c.id === "btn-sm-default")?.instanceCount).toBe(0);
  });

  it("rolls variant instance counts up to the component set", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });
    expect(index.componentSets.find((s) => s.id === "set-button")?.instanceCount).toBe(2);
  });

  it("does not count instances on pages outside the scope", async () => {
    const index = await scanFigmaFile(new FakeReader(), {
      scope: "selected-pages",
      selectedPages: ["Components"],
    });
    // "old-badge" is used only on the Archive page, which was not scanned.
    expect(index.components.some((c) => c.id === "old-badge")).toBe(false);
  });
});

describe("variables", () => {
  it("returns local variables with their resolved types", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });
    expect(index.variables.map((v) => [v.name, v.resolvedType])).toEqual([
      ["color/brand/primary", "COLOR"],
      ["space/4", "FLOAT"],
    ]);
  });
});

describe("serialization", () => {
  it("returns plain JSON that round-trips through the shared contract", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "all-pages" });

    const roundTripped = JSON.parse(JSON.stringify(index));
    expect(FigmaIndexSchema.parse(roundTripped)).toEqual(index);
  });

  it("contains no functions or Figma node-like handles", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "all-pages" });
    const json = JSON.stringify(index);
    expect(json).not.toMatch(/"type":"(FRAME|INSTANCE|COMPONENT)"/);
    expect(json).not.toContain("function");
  });

  it("records the file identity and scope", async () => {
    const index = await scanFigmaFile(new FakeReader(), { scope: "current-page" });
    expect(index).toMatchObject({
      schemaVersion: 1,
      fileKey: "fixture-key",
      fileName: "Sample Design System",
      scanScope: "current-page",
    });
  });
});

describe("divider pages", () => {
  it("recognises separator-only page names as dividers", () => {
    expect(isDividerPage("----")).toBe(true);
    expect(isDividerPage("— — —")).toBe(true);
    expect(isDividerPage("___")).toBe(true);
    expect(isDividerPage("")).toBe(true);
  });

  it("does not treat real page names as dividers", () => {
    expect(isDividerPage("Components")).toBe(false);
    expect(isDividerPage("👉 Guide (Start here)")).toBe(false);
    expect(isDividerPage("Icons v2")).toBe(false);
  });

  it("all-pages scope skips divider pages entirely", async () => {
    const reader = new FakeReader({
      Cover: SAMPLE_PAGES.Components!,
      "----": SAMPLE_PAGES.Components!,
      Components: SAMPLE_PAGES.Components!,
      "— — —": SAMPLE_PAGES.Icons!,
    });
    const index = await scanFigmaFile(reader, { scope: "all-pages" });
    expect(index.pagesScanned).toEqual(["Cover", "Components"]);
    expect(reader.pagesRead).toEqual(["Cover", "Components"]);
  });
});
