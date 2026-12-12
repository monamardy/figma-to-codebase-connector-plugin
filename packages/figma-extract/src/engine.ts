import {
  FigmaIndexSchema,
  SCHEMA_VERSION,
  type FigmaComponent,
  type FigmaComponentSet,
  type FigmaIndex,
  type ScanScope,
} from "@fcc/contracts";
import type { FigmaReader, RawPage } from "./reader.js";

export interface ScanOptions {
  scope: ScanScope;
  /** Required when scope is "selected-pages". */
  selectedPages?: string[];
}

/**
 * Figma "divider" pages are used only as visual separators in the page list
 * (names such as "----" or "———"). They hold no design content, so scans skip them.
 */
export function isDividerPage(name: string): boolean {
  return /^[\s\-–—_=*·•.]*$/.test(name);
}

/**
 * Resolves which pages a scan reads. Pages outside the scope are never read,
 * which keeps large files fast.
 */
export function resolveScanPages(reader: FigmaReader, options: ScanOptions): string[] {
  const allPages = reader.listPageNames();

  switch (options.scope) {
    case "current-page":
      return [reader.currentPageName];

    case "selected-pages": {
      const selected = [...new Set(options.selectedPages ?? [])];
      if (selected.length === 0) {
        throw new Error('Scope "selected-pages" needs at least one page name');
      }
      const unknown = selected.filter((name) => !allPages.includes(name));
      if (unknown.length > 0) {
        throw new Error(`Unknown page(s): ${unknown.join(", ")}`);
      }
      return selected;
    }

    case "all-pages":
      return allPages.filter((name) => !isDividerPage(name));
  }
}

/**
 * Scans a Figma file through a reader and returns a validated, plain-JSON index.
 *
 * Counting rule: instanceCount counts instances on the pages that were scanned.
 * Instances on unscanned pages are not counted, and the index records which pages were scanned.
 */
export async function scanFigmaFile(reader: FigmaReader, options: ScanOptions): Promise<FigmaIndex> {
  const pageNames = resolveScanPages(reader, options);

  if (options.scope === "all-pages") {
    await reader.loadAllPages();
  }

  const pages: RawPage[] = [];
  for (const name of pageNames) {
    pages.push(await reader.readPage(name));
  }

  const instanceCounts = new Map<string, number>();
  for (const page of pages) {
    for (const mainId of page.instanceMainComponentIds) {
      instanceCounts.set(mainId, (instanceCounts.get(mainId) ?? 0) + 1);
    }
  }

  const components: FigmaComponent[] = [];
  const componentSets: FigmaComponentSet[] = [];

  for (const page of pages) {
    for (const set of page.componentSets) {
      componentSets.push({
        id: set.id,
        name: set.name,
        pageName: page.name,
        description: set.description,
        variantGroups: set.variantGroups,
        properties: set.properties,
        instanceCount: 0, // filled in below from its variants
      });
    }
    for (const component of page.components) {
      components.push({
        id: component.id,
        name: component.name,
        pageName: page.name,
        description: component.description,
        componentSetId: component.componentSetId,
        variantValues: component.variantValues,
        properties: component.properties,
        instanceCount: instanceCounts.get(component.id) ?? 0,
      });
    }
  }

  for (const set of componentSets) {
    set.instanceCount = components
      .filter((c) => c.componentSetId === set.id)
      .reduce((sum, c) => sum + c.instanceCount, 0);
  }

  const variables = await reader.readVariables();

  // Parsing guarantees the output is plain JSON that matches the shared contract.
  return FigmaIndexSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    fileKey: reader.fileKey,
    fileName: reader.fileName,
    scanScope: options.scope,
    pagesScanned: pageNames,
    componentSets,
    components,
    variables,
  });
}
