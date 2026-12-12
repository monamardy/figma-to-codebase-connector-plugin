import type { FigmaReader, RawPage, RawVariable } from "../src/index.js";

/**
 * Synthetic Figma file. Names are generic on purpose: this is test data,
 * not a product-specific design system.
 */
export const SAMPLE_PAGES: Record<string, RawPage> = {
  Components: {
    name: "Components",
    componentSets: [
      {
        id: "set-button",
        name: "Button",
        description: "Primary action control",
        variantGroups: [
          { name: "size", values: ["sm", "md"] },
          { name: "state", values: ["default", "disabled"] },
        ],
        properties: [{ name: "Label", type: "TEXT", defaultValue: "Label" }],
      },
    ],
    components: [
      {
        id: "btn-sm-default",
        name: "size=sm, state=default",
        description: "",
        componentSetId: "set-button",
        variantValues: { size: "sm", state: "default" },
        properties: [],
      },
      {
        id: "btn-md-default",
        name: "size=md, state=default",
        description: "",
        componentSetId: "set-button",
        variantValues: { size: "md", state: "default" },
        properties: [],
      },
      {
        id: "card",
        name: "Card",
        description: "Container with optional header",
        variantValues: {},
        properties: [{ name: "Show header", type: "BOOLEAN", defaultValue: "true" }],
      },
    ],
    instanceMainComponentIds: ["btn-md-default", "btn-md-default", "card"],
  },
  Archive: {
    name: "Archive",
    componentSets: [],
    components: [
      {
        id: "old-badge",
        name: "Badge",
        description: "",
        variantValues: {},
        properties: [],
      },
    ],
    instanceMainComponentIds: ["old-badge"],
  },
  Icons: {
    name: "Icons",
    componentSets: [],
    components: [
      {
        id: "icon-arrow",
        name: "Icon/Arrow",
        description: "",
        variantValues: {},
        properties: [],
      },
    ],
    instanceMainComponentIds: ["icon-arrow", "icon-arrow", "icon-arrow"],
  },
};

export const SAMPLE_VARIABLES: RawVariable[] = [
  { id: "var-brand", name: "color/brand/primary", collectionId: "col-color", resolvedType: "COLOR" },
  { id: "var-space", name: "space/4", collectionId: "col-space", resolvedType: "FLOAT" },
];

/** Reader that records which pages were read, so tests can prove scope is respected. */
export class FakeReader implements FigmaReader {
  readonly fileKey = "fixture-key";
  readonly fileName = "Sample Design System";
  readonly currentPageName = "Components";
  readonly pagesRead: string[] = [];
  allPagesLoaded = false;
  readonly #pages: Record<string, RawPage>;

  constructor(pages: Record<string, RawPage> = SAMPLE_PAGES) {
    this.#pages = pages;
  }

  listPageNames(): string[] {
    return Object.keys(this.#pages);
  }

  async loadAllPages(): Promise<void> {
    this.allPagesLoaded = true;
  }

  async readPage(pageName: string): Promise<RawPage> {
    const page = this.#pages[pageName];
    if (!page) throw new Error(`no page ${pageName}`);
    this.pagesRead.push(pageName);
    return page;
  }

  async readVariables(): Promise<RawVariable[]> {
    return SAMPLE_VARIABLES;
  }
}
