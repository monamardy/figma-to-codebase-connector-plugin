import type { FigmaComponentProperty, FigmaVariantGroup } from "@fcc/contracts";

/**
 * Plain data read from one Figma page. The Figma Plugin API adapter produces
 * these; the engine never touches Figma node objects directly.
 */
export interface RawComponentSet {
  id: string;
  name: string;
  description: string;
  variantGroups: FigmaVariantGroup[];
  properties: FigmaComponentProperty[];
}

export interface RawComponent {
  id: string;
  name: string;
  description: string;
  componentSetId?: string;
  variantValues: Record<string, string>;
  properties: FigmaComponentProperty[];
}

export interface RawPage {
  name: string;
  componentSets: RawComponentSet[];
  components: RawComponent[];
  /** Ids of the main components that INSTANCE nodes on this page point to (one entry per instance). */
  instanceMainComponentIds: string[];
}

export interface RawVariable {
  id: string;
  name: string;
  collectionId: string;
  resolvedType: "COLOR" | "FLOAT" | "STRING" | "BOOLEAN";
}

/**
 * The only thing the extraction engine needs from Figma.
 * Implemented by the plugin (Figma Plugin API) and by fixtures in tests.
 */
export interface FigmaReader {
  readonly fileKey: string;
  readonly fileName: string;
  readonly currentPageName: string;
  /** Page names in document order. Must be cheap: it must not load any page. */
  listPageNames(): string[];
  /** Loads every page. Only called for whole-file scans. */
  loadAllPages(): Promise<void>;
  /** Reads one page, loading it first if the platform requires it. */
  readPage(pageName: string): Promise<RawPage>;
  readVariables(): Promise<RawVariable[]>;
}
